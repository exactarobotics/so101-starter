#!/usr/bin/env python3
"""so101-task: small, safe experiments for the SO-101 follower arm.

Used by the "Simple tasks" pages of the SO-101 Starter guide. Every task is a
sub-command, for example:

    so101-task rotate --port=/dev/ttyACM0 --id=my_awesome_follower_arm \
        --motor=shoulder_pan --angle=90 --direction=anticlockwise --speed=slow

Angles are in degrees from the middle of each joint's calibrated range
(0° = middle). "clockwise" means the angle goes up (+), "anticlockwise" means
it goes down (-). The gripper uses 0-100 (% open) instead of degrees.

Safety:
* Nothing moves past the limits recorded during calibration (2° margin).
* Moves are smooth (eased) and speed-limited.
* Ctrl+C (or the Stop button on the website) stops the move and the arm holds
  still where it is.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import signal
import sys
import time
from pathlib import Path

__version__ = "1.0.0"

MOTORS = ["shoulder_pan", "shoulder_lift", "elbow_flex", "wrist_flex", "wrist_roll", "gripper"]
NICE = {
    "shoulder_pan": "Motor 1 · Base",
    "shoulder_lift": "Motor 2 · Shoulder",
    "elbow_flex": "Motor 3 · Elbow",
    "wrist_flex": "Motor 4 · Wrist bend",
    "wrist_roll": "Motor 5 · Wrist twist",
    "gripper": "Motor 6 · Gripper",
}
SPEEDS = {"slow": 30.0, "medium": 60.0, "fast": 120.0}  # degrees (or % for the gripper) per second
RESOLUTION = 4095  # STS3215: 4096 steps per turn
MARGIN = 2.0       # stay this far inside the calibrated limits
HZ = 50            # goal updates per second while moving
POSES_FILE = Path.home() / ".so101-starter" / "poses.json"
PATHS_FILE = Path.home() / ".so101-starter" / "paths.json"


class Fail(Exception):
    """A problem explained in plain words; printed without a traceback."""


def say(msg: str = "") -> None:
    print(msg, flush=True)


def fmt(value: float, motor: str = "") -> str:
    if motor == "gripper":
        return f"{value:.0f}%"
    s = f"{value:+.1f}°"
    return s.replace("-", "−")


def unit(motor: str) -> str:
    return "%" if motor == "gripper" else "°"


# --------------------------------------------------------------------------
# LeRobot classes (import paths moved between LeRobot versions)
# --------------------------------------------------------------------------
def _import(candidates):
    errors = []
    for module, robot_cls, cfg_cls in candidates:
        try:
            mod = __import__(module, fromlist=[robot_cls, cfg_cls])
            return getattr(mod, robot_cls), getattr(mod, cfg_cls)
        except (ImportError, AttributeError) as e:
            errors.append(f"{module}: {e}")
    # LeRobot itself is there, but a package it needs is missing (e.g. pytz for pandas)
    import re

    missing = sorted({m for e in errors for m in re.findall(r"No module named '([\w.]+)'", e)
                      if not m.startswith("lerobot")})
    if missing:
        names = " ".join(m.split(".")[0] for m in missing)
        raise Fail(
            f"LeRobot is installed, but a package it needs is missing: {names}.\n"
            f"  Fix it once, in the lerobot environment:\n"
            f"    conda activate lerobot\n    pip install {names}\n  Then press Run again.\n  "
            + "\n  ".join(e.replace("\n", " ") for e in errors)
        )
    raise Fail(
        "LeRobot was not found. Activate the environment first (conda activate lerobot) and make sure "
        "step 1 (Installation) finished.\n  " + "\n  ".join(errors)
    )


def follower_classes():
    return _import([
        ("lerobot.robots.so101_follower", "SO101Follower", "SO101FollowerConfig"),
        ("lerobot.robots.so_follower", "SO101Follower", "SO101FollowerConfig"),
        ("lerobot.common.robots.so101_follower", "SO101Follower", "SO101FollowerConfig"),
    ])


def leader_classes():
    return _import([
        ("lerobot.teleoperators.so101_leader", "SO101Leader", "SO101LeaderConfig"),
        ("lerobot.teleoperators.so_leader", "SO101Leader", "SO101LeaderConfig"),
        ("lerobot.common.teleoperators.so101_leader", "SO101Leader", "SO101LeaderConfig"),
    ])


def _make(cls, cfg_cls, port, device_id, **extra):
    try:
        cfg = cfg_cls(port=port, id=device_id, **extra)
    except TypeError:
        cfg = cfg_cls(port=port, id=device_id)
    return cls(cfg)


# --------------------------------------------------------------------------
# Joint maths: raw motor steps <-> degrees (or % for the gripper)
# --------------------------------------------------------------------------
class Joints:
    def __init__(self, calibration: dict, who: str):
        missing = [m for m in MOTORS if m not in calibration]
        if missing:
            raise Fail(
                f"No calibration found for {who} (missing: {', '.join(missing)}). "
                "Run step 5 (Calibration) first, using the same arm name."
            )
        self.cal = calibration

    def _range(self, m):
        c = self.cal[m]
        return float(c.range_min), float(c.range_max)

    def limits(self, m):
        lo, hi = self._range(m)
        if m == "gripper":
            return 0.0, 100.0
        mid = (lo + hi) / 2
        return (lo - mid) * 360 / RESOLUTION, (hi - mid) * 360 / RESOLUTION

    def to_units(self, m, raw):
        lo, hi = self._range(m)
        if m == "gripper":
            return (raw - lo) / max(1.0, hi - lo) * 100
        return (raw - (lo + hi) / 2) * 360 / RESOLUTION

    def to_raw(self, m, value):
        lo, hi = self._range(m)
        if m == "gripper":
            raw = lo + value / 100 * (hi - lo)
        else:
            raw = (lo + hi) / 2 + value * RESOLUTION / 360
        return int(round(min(hi, max(lo, raw))))


# --------------------------------------------------------------------------
# The follower arm
# --------------------------------------------------------------------------
class Arm:
    def __init__(self, port: str, robot_id: str):
        robot_cls, cfg_cls = follower_classes()
        self.port, self.id = port, robot_id
        self.robot = _make(robot_cls, cfg_cls, port, robot_id, disable_torque_on_disconnect=False)
        self.bus = self.robot.bus
        self.joints = Joints(getattr(self.robot, "calibration", None) or {}, f"the arm named '{robot_id}'")
        self.connected = False

    # -- connection ---------------------------------------------------------
    def connect(self):
        try:
            self.bus.connect()
        except Exception as e:  # noqa: BLE001 - any serial error gets the same advice
            raise Fail(
                f"Could not talk to the arm on {self.port} ({e}).\n"
                "Check: power supply on, USB cable in, and the port name from step 2."
            ) from None
        self.connected = True
        # Make the goal equal to where the arm is BEFORE torque comes on,
        # so nothing jumps when the motors wake up.
        self.bus.disable_torque()
        self._write(self.read_raw())
        try:
            calibrated = self.bus.is_calibrated
        except Exception:  # noqa: BLE001
            calibrated = True
        if not calibrated:
            raise Fail(
                "The motors' calibration doesn't match the saved file for "
                f"'{self.id}'. Run step 5 (Calibration) again for this arm."
            )
        configure = getattr(self.robot, "configure", None)
        if callable(configure):
            configure()  # LeRobot's motor settings (PID, limits); turns torque back on
        self.bus.enable_torque()

    def close(self):
        if not self.connected:
            return
        try:
            self.bus.disconnect(disable_torque=False)  # keep holding the pose
        except TypeError:
            self.bus.disconnect()
        self.connected = False

    # -- reading and writing ------------------------------------------------
    def read_raw(self, motors=None):
        motors = motors or MOTORS
        values = self.bus.sync_read("Present_Position", motors, normalize=False)
        return {m: int(values[m]) for m in motors}

    def _write(self, raw: dict):
        self.bus.sync_write("Goal_Position", raw, normalize=False)

    def positions(self):
        return {m: self.joints.to_units(m, r) for m, r in self.read_raw().items()}

    def hold(self):
        """Stop where we are."""
        self._write(self.read_raw())

    def relax(self, motors=None):
        self.bus.disable_torque(motors)

    def stiffen(self, motors=None):
        motors = motors or MOTORS
        self._write(self.read_raw(motors))
        self.bus.enable_torque(motors)

    # -- safety ---------------------------------------------------------------
    def check(self, m, target):
        lo, hi = self.joints.limits(m)
        if target < lo + MARGIN or target > hi - MARGIN:
            raise Fail(
                f"{NICE[m]} would end at {fmt(target, m)}, past its limit "
                f"({fmt(lo, m)} … {fmt(hi, m)}). Choose a smaller angle or the other direction."
            )

    # -- moving ---------------------------------------------------------------
    def move(self, targets: dict, speed: str = "slow", together: str = "finish", quiet=False):
        """Move several motors smoothly. together='finish' (same end time) or 'start'."""
        for m, t in targets.items():
            self.check(m, t)
        start = self.positions()
        rate = SPEEDS[speed]
        durations = {m: max(0.4, abs(t - start[m]) / rate) for m, t in targets.items()}
        if together == "finish":
            longest = max(durations.values())
            durations = {m: longest for m in durations}
        total = max(durations.values())
        t0 = time.monotonic()
        while True:
            t = time.monotonic() - t0
            goal = {}
            for m, target in targets.items():
                frac = min(1.0, t / durations[m])
                eased = 0.5 - 0.5 * math.cos(math.pi * frac)
                goal[m] = self.joints.to_raw(m, start[m] + (target - start[m]) * eased)
            self._write(goal)
            if t >= total:
                break
            time.sleep(1 / HZ)
        self._settle(targets)
        if not quiet:
            return self.positions(), total
        return None, total

    def _settle(self, targets, timeout=1.2):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            now = self.positions()
            if all(abs(now[m] - t) < 1.5 for m, t in targets.items()):
                return
            time.sleep(0.05)


def turned(start, angle, direction):
    return start + angle if direction == "clockwise" else start - angle


def save_state(arm: Arm) -> None:
    """When the SO-101 helper runs us, tell the website where the arm ended up.

    The helper names a file in SO101_STATE_FILE and sends its JSON to the page
    after we exit, so it never clutters the terminal. Typed by hand: nothing."""
    path = os.environ.get("SO101_STATE_FILE")
    if not path:
        return
    pos = arm.positions()
    data = {
        "positions": {m: round(v, 1) for m, v in pos.items()},
        "limits": {m: [round(x, 1) for x in arm.joints.limits(m)] for m in MOTORS},
        "margin": MARGIN,
    }
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"))


def table(pos: dict) -> str:
    return "\n".join(f"  {NICE[m]:<22} {fmt(v, m):>9}" for m, v in pos.items())


# --------------------------------------------------------------------------
# Tasks
# --------------------------------------------------------------------------
def t_positions(arm, a):
    say("Where every motor is now (0° = middle of its range):")
    say(table(arm.positions()))


def t_rotate(arm, a):
    m = a.motor
    now = arm.positions()[m]
    goal = turned(now, a.angle, a.direction)
    say(f"Connected to the follower arm on {a.port}")
    say(f"{m} is now at {fmt(now, m)}")
    arm.check(m, goal)
    say(f"Turning {a.angle}{unit(m)} {a.direction} → goal {fmt(goal, m)} ({a.speed})")
    pos, secs = arm.move({m: goal}, a.speed)
    say(f"Arrived at {fmt(pos[m], m)} in {secs:.1f} s ✓")


def parse_part(text):
    try:
        m, angle, direction = text.split(":")
        angle = float(angle)
    except ValueError:
        raise Fail(f"'{text}' should look like elbow_flex:45:clockwise") from None
    if m not in MOTORS or direction not in ("clockwise", "anticlockwise") or not 0 <= angle <= 180:
        raise Fail(f"'{text}' is not a valid motor:angle:direction")
    return m, angle, direction


def t_move_two(arm, a):
    (ma, aa, da), (mb, ab, db) = parse_part(a.a), parse_part(a.b)
    if ma == mb:
        raise Fail("Choose two different motors.")
    now = arm.positions()
    ga, gb = turned(now[ma], aa, da), turned(now[mb], ab, db)
    together = "finish" if a.timing == "finish-together" else "start"
    say(f"{ma:<14} {fmt(now[ma], ma)} → {fmt(ga, ma)}  ({aa:g}{unit(ma)} {da})")
    say(f"{mb:<14} {fmt(now[mb], mb)} → {fmt(gb, mb)}  ({ab:g}{unit(mb)} {db})")
    arm.check(ma, ga)
    arm.check(mb, gb)
    t0 = time.monotonic()
    say(f"Moving both… {'finishing' if together == 'finish' else 'starting'} together")
    pos, secs = arm.move({ma: ga, mb: gb}, a.speed, together)
    say(f"Arrived after {time.monotonic() - t0:.1f} s: {ma} {fmt(pos[ma], ma)}, {mb} {fmt(pos[mb], mb)} ✓")


def t_watch(arm, a):
    m = a.motor
    say(f"{NICE[m]} is now switched OFF. Turn it gently with your fingers.")
    say(f"Watching for {a.seconds} s… (Stop ends early)")
    arm.relax([m])
    lo, hi = arm.joints.limits(m)
    end = time.monotonic() + a.seconds
    try:
        while time.monotonic() < end:
            v = arm.positions()[m]
            frac = (v - lo) / max(1e-6, hi - lo)
            bar = "█" * int(frac * 30) + "·" * (30 - int(frac * 30))
            sys.stdout.write(f"\r  {fmt(v, m):>9}  {fmt(lo, m)} [{bar}] {fmt(hi, m)}   ")
            sys.stdout.flush()
            time.sleep(0.1)
    finally:
        say()
        arm.stiffen([m])
        say(f"{NICE[m]} is ON again and holds at {fmt(arm.positions()[m], m)} ✓")


def t_speed_test(arm, a):
    m = a.motor
    start = arm.positions()[m]
    goal = turned(start, a.angle, "clockwise")
    arm.check(m, goal)
    say(f"{NICE[m]}: {a.angle}{unit(m)} out and back at three speeds")
    rows = []
    for speed in ("slow", "medium", "fast"):
        t0 = time.monotonic()
        arm.move({m: goal}, speed, quiet=True)
        arm.move({m: start}, speed, quiet=True)
        took = time.monotonic() - t0
        rows.append((speed, took))
        say(f"  {speed:<7} {took:5.1f} s  ({SPEEDS[speed]:.0f}{unit(m)}/s)")
    say(f"Fast was {rows[0][1] / rows[2][1]:.1f}× quicker than slow ✓")


def t_gripper(arm, a):
    now = arm.positions()["gripper"]
    say(f"Gripper is {fmt(now, 'gripper')} open → going to {a.open}% ({a.speed})")
    pos, secs = arm.move({"gripper": float(a.open)}, a.speed)
    say(f"Gripper now {fmt(pos['gripper'], 'gripper')} open ✓")


def t_home(arm, a):
    now = arm.positions()
    targets = {m: 0.0 for m in MOTORS if m != "gripper"}
    say("Going to the home pose: every joint to its middle (0°)")
    say(table(now))
    pos, secs = arm.move(targets, a.speed)
    say(f"Home in {secs:.1f} s ✓")


def t_wave(arm, a):
    m = "wrist_roll"
    centre = arm.positions()[m]
    for side in (+1, -1):
        arm.check(m, centre + side * a.angle)
    say(f"Waving hello {a.times}× ({a.angle}° each way)")
    for i in range(a.times):
        arm.move({m: centre + a.angle}, a.speed, quiet=True)
        arm.move({m: centre - a.angle}, a.speed, quiet=True)
        say(f"  wave {i + 1} 👋")
    arm.move({m: centre}, a.speed, quiet=True)
    say("Done ✓")


def t_nod(arm, a):
    m, amp = ("wrist_flex", 20.0) if a.answer == "yes" else ("shoulder_pan", 25.0)
    centre = arm.positions()[m]
    for side in (+1, -1):
        arm.check(m, centre + side * amp)
    say(f"Answering “{a.answer}” with {NICE[m]}, {a.times}×")
    for _ in range(a.times):
        arm.move({m: centre + amp}, a.speed, quiet=True)
        arm.move({m: centre - amp}, a.speed, quiet=True)
    arm.move({m: centre}, a.speed, quiet=True)
    say("Done ✓")


AMOUNTS = {"small": 10.0, "medium": 20.0, "large": 30.0}


def t_reach(arm, a):
    d = AMOUNTS[a.amount] * (1 if a.direction == "up" else -1)
    now = arm.positions()
    targets = {"shoulder_lift": now["shoulder_lift"] - d, "elbow_flex": now["elbow_flex"] + d}
    say(f"Reaching {a.direction}: shoulder {fmt(-d)} and elbow {fmt(d)} together")
    pos, secs = arm.move(targets, a.speed)
    say(f"shoulder_lift {fmt(pos['shoulder_lift'])}, elbow_flex {fmt(pos['elbow_flex'])} ✓")


def load_poses():
    try:
        return json.loads(POSES_FILE.read_text())
    except (OSError, ValueError):
        return {}


def t_pose_save(arm, a):
    say("Hold the arm with one hand, then press Enter to switch the motors off.")
    input()
    arm.relax()
    say("Motors are off. Move the arm to the pose you want, then press Enter to save it.")
    input()
    pos = arm.positions()
    arm.stiffen()
    poses = load_poses()
    poses[a.name] = {m: keep(arm, m, v) for m, v in pos.items()}
    POSES_FILE.parent.mkdir(parents=True, exist_ok=True)
    POSES_FILE.write_text(json.dumps(poses, indent=1))
    say(table(pos))
    say(f"Saved as “{a.name}” ✓  (motors are on again and holding)")


def get_pose(name):
    poses = load_poses()
    if name not in poses:
        have = ", ".join(sorted(poses)) or "none yet"
        raise Fail(f"There is no saved pose called “{name}”. Saved poses: {have}. Save it first (task 10).")
    return {m: float(v) for m, v in poses[name].items() if m in MOTORS}


def t_pose_go(arm, a):
    target = near(arm, get_pose(a.name))
    say(f"Going to “{a.name}”")
    pos, secs = arm.move(target, a.speed)
    say(f"Arrived in {secs:.1f} s ✓")


def t_pose_list(arm, a):
    poses = load_poses()
    if not poses:
        say("No saved poses yet.")
    for name, p in poses.items():
        say(f"{name}: " + ", ".join(f"{m}={fmt(v, m)}" for m, v in p.items()))



def t_waypoints_teach(arm, a):
    if not 2 <= a.count <= 10:
        raise Fail("Waypoints must be between 2 and 10.")
    say(f"Teaching “{a.name}”: {a.count} waypoints")
    say("Hold the arm with one hand, then press Enter to switch the motors off.")
    input()
    arm.relax()
    points = []
    try:
        for i in range(1, a.count + 1):
            say(f"Move the arm to waypoint {i}, then press Enter to save it.")
            input()
            pos = arm.positions()
            # Keep every waypoint just inside the limits, so the path can always be played.
            points.append({m: keep(arm, m, v) for m, v in pos.items()})
            say(f"Waypoint {i} of {a.count} saved ✓  " + ", ".join(f"{m} {fmt(v, m)}" for m, v in pos.items()))
    finally:
        arm.stiffen()
    try:
        paths = json.loads(PATHS_FILE.read_text())
    except (OSError, ValueError):
        paths = {}
    paths[a.name] = points
    PATHS_FILE.parent.mkdir(parents=True, exist_ok=True)
    PATHS_FILE.write_text(json.dumps(paths, indent=1))
    say(f"Saved “{a.name}” with {a.count} waypoints ✓  (motors are on again and holding)")


def t_waypoints_run(arm, a):
    try:
        paths = json.loads(PATHS_FILE.read_text())
    except (OSError, ValueError):
        paths = {}
    if not paths.get(a.name):
        have = ", ".join(sorted(paths)) or "none yet"
        raise Fail(f"There is no path called “{a.name}”. Saved paths: {have}. Teach it first (waypoints-teach).")
    points = [near(arm, {m: float(v) for m, v in p.items() if m in MOTORS}) for p in paths[a.name]]
    for i, p in enumerate(points, 1):
        for m, v in p.items():
            try:
                arm.check(m, v)
            except Fail as e:
                raise Fail(f"Waypoint {i}: {str(e).split(' Choose')[0]} Teach the path again.") from None
    say(f"Path “{a.name}”: {len(points)} waypoints, {a.times} time{'s' if a.times > 1 else ''}, {a.speed}. All waypoints are inside the limits ✓")
    t0 = time.monotonic()
    for r in range(1, a.times + 1):
        if a.times > 1:
            say(f"Round {r} of {a.times}")
        for i, p in enumerate(points, 1):
            say(f"  → waypoint {i} of {len(points)}")
            arm.move(p, a.speed, quiet=True)
            if a.pause > 0:
                time.sleep(a.pause)
    say(f"Path finished in {time.monotonic() - t0:.1f} s ✓")


DANCES = {
    "robot": [{"shoulder_pan": 20}, {"shoulder_pan": -20}, {"wrist_flex": 25}, {"wrist_flex": -25}, {"elbow_flex": 15, "wrist_flex": 15}],
    "wave": [{"wrist_roll": 40}, {"wrist_roll": -40}, {"wrist_roll": 40, "wrist_flex": 15}, {"wrist_roll": -40, "wrist_flex": -15}, {"wrist_roll": 0}],
    "disco": [{"shoulder_pan": 25, "wrist_roll": 45}, {"shoulder_pan": -25, "wrist_roll": -45}, {"shoulder_lift": -10, "elbow_flex": 10}, {"gripper": 60}, {"gripper": 10}],
}


def t_dance(arm, a):
    base = arm.positions()
    steps = DANCES[a.dance]
    planned = []
    for step in steps:
        target = {m: (v if m == "gripper" else base[m] + v) for m, v in step.items()}
        for m, t in target.items():
            arm.check(m, t)
        planned.append(target)
    say(f"Dance “{a.dance}”: {len(planned)} moves at {a.speed} tempo 💃")
    for i, target in enumerate(planned, 1):
        arm.move(target, a.speed, quiet=True)
        say(f"  move {i}/{len(planned)}")
        time.sleep(0.2)
    arm.move({m: base[m] for m in MOTORS}, a.speed, quiet=True)
    say("Back where we started ✓")


def t_square(arm, a):
    s = AMOUNTS[a.size]
    p0 = arm.positions()
    corners = [(-s, -s), (s, -s), (s, s), (-s, s), (-s, -s)]
    targets = [{"shoulder_pan": p0["shoulder_pan"] + x, "shoulder_lift": p0["shoulder_lift"] + y} for x, y in corners]
    for t in targets:
        for m, v in t.items():
            arm.check(m, v)
    say(f"Drawing a {a.size} square ({s:.0f}° per side) with the base and shoulder")
    for i, t in enumerate(targets):
        arm.move(t, a.speed, quiet=True)
        say(f"  corner {i % 4 + 1}")
    arm.move({"shoulder_pan": p0["shoulder_pan"], "shoulder_lift": p0["shoulder_lift"]}, a.speed, quiet=True)
    say("Square done ✓")


def t_pick_place(arm, a):
    src, dst = near(arm, get_pose(a.source)), near(arm, get_pose(a.target))
    plan = [
        ("open the gripper", {"gripper": 70.0}),
        (f"go to “{a.source}”", {**{m: v for m, v in src.items() if m != "gripper"}}),
        ("close the gripper on the block", {"gripper": 5.0}),
        ("lift to home", {m: 0.0 for m in MOTORS if m != "gripper"}),
        (f"go to “{a.target}”", {**{m: v for m, v in dst.items() if m != "gripper"}}),
        ("open the gripper", {"gripper": 70.0}),
        ("back home", {m: 0.0 for m in MOTORS if m != "gripper"}),
    ]
    for _, t in plan:
        for m, v in t.items():
            arm.check(m, v)
    for i, (what, t) in enumerate(plan, 1):
        say(f"  {i}. {what}")
        arm.move(t, a.speed, quiet=True)
    say("Block moved ✓")


def t_load(arm, a):
    say(f"Reading each motor's effort for {a.seconds} s. Press gently on the gripper and watch.")
    say("  " + "  ".join(f"{m[:11]:>11}" for m in MOTORS))
    end = time.monotonic() + a.seconds
    while time.monotonic() < end:
        try:
            load = arm.bus.sync_read("Present_Load", MOTORS, normalize=False)
            temp = arm.bus.sync_read("Present_Temperature", MOTORS, normalize=False)
        except Exception as e:  # noqa: BLE001
            raise Fail(f"Could not read the load: {e}") from None
        cells = "  ".join(f"{abs(int(load[m])) / 10:>6.0f}% {int(temp[m]):>2}°C" for m in MOTORS)
        sys.stdout.write("\r  " + cells + " ")
        sys.stdout.flush()
        time.sleep(0.25)
    say()
    say("Done ✓  (load = how hard each motor pushes, 100% = its maximum)")


def t_copy_me(arm, a):
    leader_cls, cfg_cls = leader_classes()
    leader = _make(leader_cls, cfg_cls, a.leader_port, a.leader_id)
    lj = Joints(getattr(leader, "calibration", None) or {}, f"the leader arm named '{a.leader_id}'")
    try:
        leader.bus.connect()
    except Exception as e:  # noqa: BLE001
        raise Fail(f"Could not talk to the leader arm on {a.leader_port} ({e}).") from None
    locked = arm.positions()[a.lock]
    say(f"Copying the leader, except {NICE[a.lock]} which stays at {fmt(locked, a.lock)} 🔒")
    say("Move the leader arm. Press Stop (or Ctrl+C) to finish.")
    try:
        # glide to the leader's pose first so nothing jumps
        raw = leader.bus.sync_read("Present_Position", MOTORS, normalize=False)
        first = {m: lj.to_units(m, int(raw[m])) for m in MOTORS if m != a.lock}
        first = {m: clamp(arm, m, v) for m, v in first.items()}
        arm.move(first, "slow", quiet=True)
        while True:
            raw = leader.bus.sync_read("Present_Position", MOTORS, normalize=False)
            goal = {m: arm.joints.to_raw(m, clamp(arm, m, lj.to_units(m, int(raw[m])))) for m in MOTORS if m != a.lock}
            arm._write(goal)
            time.sleep(1 / HZ)
    finally:
        try:
            leader.bus.disconnect(disable_torque=True)
        except TypeError:
            leader.bus.disconnect()


def clamp(arm, m, v):
    lo, hi = arm.joints.limits(m)
    return min(hi - MARGIN, max(lo + MARGIN, v))


def keep(arm, m, v):
    """A taught angle to store: inside the safe range, rounded to 0.1 towards the middle."""
    lo, hi = arm.joints.limits(m)
    c = clamp(arm, m, v)
    r = round(c, 1)
    if r < lo + MARGIN:
        r = math.ceil(c * 10) / 10
    if r > hi - MARGIN:
        r = math.floor(c * 10) / 10
    return r


def reachable(arm, m, v):
    """A pose taught right at the end of a joint (up to 1° past the safe range) is moved just inside."""
    lo, hi = arm.joints.limits(m)
    return clamp(arm, m, v) if lo + MARGIN - 1 <= v <= hi - MARGIN + 1 else v


def near(arm, pose):
    return {m: reachable(arm, m, v) for m, v in pose.items()}


def t_relax(arm, a):
    say("Switching every motor off. Hold the arm: it will sag.")
    arm.relax()
    say("Motors are off ✓")


# --------------------------------------------------------------------------
# Command line
# --------------------------------------------------------------------------
def build_parser():
    p = argparse.ArgumentParser(prog="so101-task", description="Small, safe experiments for the SO-101 follower arm.")
    p.add_argument("--version", action="version", version=f"so101-task {__version__}")
    sub = p.add_subparsers(dest="task", required=True)

    def add(name, fn, help_):
        s = sub.add_parser(name, help=help_)
        s.add_argument("--port", required=True, help="follower arm port, e.g. /dev/ttyACM0 or COM3")
        s.add_argument("--id", default="my_awesome_follower_arm", help="follower arm name used in calibration")
        s.set_defaults(fn=fn)
        return s

    motor = dict(choices=MOTORS)
    speed = dict(choices=list(SPEEDS), default="slow")
    angle = dict(type=float)

    add("positions", t_positions, "print where every motor is")
    s = add("rotate", t_rotate, "task 1: turn one motor")
    s.add_argument("--motor", required=True, **motor)
    s.add_argument("--angle", required=True, **angle)
    s.add_argument("--direction", required=True, choices=["clockwise", "anticlockwise"])
    s.add_argument("--speed", **speed)
    s = add("move-two", t_move_two, "task 2: turn two motors together")
    s.add_argument("--a", required=True, help="motor:angle:direction")
    s.add_argument("--b", required=True, help="motor:angle:direction")
    s.add_argument("--timing", choices=["start-together", "finish-together"], default="finish-together")
    s.add_argument("--speed", **speed)
    s = add("watch", t_watch, "task 3: switch one motor off and watch its angle")
    s.add_argument("--motor", default="wrist_roll", **motor)
    s.add_argument("--seconds", type=int, default=20)
    s = add("speed-test", t_speed_test, "task 4: same move at three speeds")
    s.add_argument("--motor", default="shoulder_pan", **motor)
    s.add_argument("--angle", default=45.0, **angle)
    s = add("gripper", t_gripper, "task 5: open or close the gripper")
    s.add_argument("--open", type=int, required=True, help="0 (closed) … 100 (fully open)")
    s.add_argument("--speed", **speed)
    s = add("home", t_home, "task 6: every joint to the middle")
    s.add_argument("--speed", **speed)
    s = add("wave", t_wave, "task 7: wave hello")
    s.add_argument("--times", type=int, default=3)
    s.add_argument("--angle", default=30.0, **angle)
    s.add_argument("--speed", **speed)
    s = add("nod", t_nod, "task 8: nod yes or shake no")
    s.add_argument("--answer", choices=["yes", "no"], default="yes")
    s.add_argument("--times", type=int, default=3)
    s.add_argument("--speed", **speed)
    s = add("reach", t_reach, "task 9: reach up or down")
    s.add_argument("--direction", choices=["up", "down"], default="up")
    s.add_argument("--amount", choices=list(AMOUNTS), default="small")
    s.add_argument("--speed", **speed)
    s = add("pose-save", t_pose_save, "task 10: save the arm's pose")
    s.add_argument("--name", required=True)
    s = add("pose-go", t_pose_go, "task 10: go back to a saved pose")
    s.add_argument("--name", required=True)
    s.add_argument("--speed", **speed)
    add("pose-list", t_pose_list, "list saved poses")
    s = add("dance", t_dance, "task 11: play a dance")
    s.add_argument("--dance", choices=list(DANCES), default="robot")
    s.add_argument("--speed", **speed)
    s = add("square", t_square, "task 12: draw a square in the air")
    s.add_argument("--size", choices=list(AMOUNTS), default="small")
    s.add_argument("--speed", **speed)
    s = add("pick-place", t_pick_place, "task 13: move a block between two saved poses")
    s.add_argument("--from", dest="source", default="pick")
    s.add_argument("--to", dest="target", default="place")
    s.add_argument("--speed", **speed)
    s = add("load", t_load, "task 14: read each motor's effort")
    s.add_argument("--seconds", type=int, default=20)
    s = add("copy-me", t_copy_me, "task 15: copy the leader with one joint locked")
    s.add_argument("--leader-port", required=True)
    s.add_argument("--leader-id", default="my_awesome_leader_arm")
    s.add_argument("--lock", default="wrist_roll", **motor)
    s = add("waypoints-teach", t_waypoints_teach, "task 16: teach a path of waypoints by hand")
    s.add_argument("--name", default="path1")
    s.add_argument("--count", type=int, default=4, help="2 to 10")
    s = add("waypoints-run", t_waypoints_run, "task 16: play a taught path")
    s.add_argument("--name", default="path1")
    s.add_argument("--times", type=int, default=1)
    s.add_argument("--pause", type=float, default=0.5, help="seconds at each waypoint")
    s.add_argument("--speed", **speed)
    add("relax", t_relax, "switch every motor off")
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    # Ctrl+C (and the website's Stop button) must always reach us, even when
    # the program that started us was told to ignore it.
    signal.signal(signal.SIGINT, signal.default_int_handler)
    for name in ("angle",):
        v = getattr(args, name, None)
        if v is not None and not 0 <= v <= 180:
            say("Angle must be between 0 and 180.")
            return 2
    arm = None
    try:
        arm = Arm(args.port, args.id)
        arm.connect()
        args.fn(arm, args)
        return 0
    except Fail as e:
        say(f"✗ {e}")
        return 1
    except KeyboardInterrupt:
        if arm and arm.connected:
            try:
                arm.hold()
            except Exception:  # noqa: BLE001
                pass
        say("\n■ Stopped. The arm holds still where it is.")
        return 130
    finally:
        if arm:
            if arm.connected:
                try:
                    save_state(arm)
                except Exception:  # noqa: BLE001  (never hide the real result)
                    pass
            arm.close()


if __name__ == "__main__":
    sys.exit(main())
