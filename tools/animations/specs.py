import json
V = []
def v(file, tag, title, scenes, end="You've got it!", nxt=""):
    V.append({"file": file, "tag": tag, "title": title, "scenes": scenes, "end": end, "next": nxt})
T = lambda cap, lines, prompt=None: dict(type="terminal", caption=cap, lines=lines, **({"prompt": prompt} if prompt else {}))
A = lambda cap, mode, **k: dict(type="arm", caption=cap, mode=mode, **k)
X = lambda typ, cap, **k: dict(type=typ, caption=cap, **k)

# ---------- Home ----------
v("00-home/01-meet-the-so101.mp4", "Home", "Meet the SO-101 robot arm", [
  A("The SO-101 comes as two arms: a leader and a follower", "twoarms"),
  A("You move the leader by hand; the follower copies every move", "mirror"),
  A("Six motors, one in each joint, make it move", "buildall")],
  "Ready to build yours?", "Start with step 1: Installation")
G = [("02-glossary-terminal", "Terminal", [X("search","The Terminal is a text window for commands", query="Terminal"),
        T("You type a command and press Enter", [{"cmd":"echo hello"},{"out":"hello"}]),
        X("check","The computer answers right below", text="Commands in, answers out")]),
     ("03-glossary-environment", "Environment", [X("sort","Programs get sorted into separate boxes"),
        X("env","LeRobot gets its own box with Python inside"),
        X("check","Nothing mixes with your other programs", text="Clean and separate")]),
     ("04-glossary-servo-motor", "Servo motor", [A("Each joint has a servo motor", "buildall"),
        A("A servo always knows its own position", "swing", joint=2, angle=True),
        X("motors","Six servos share one cable, each with its own number", mode="done")]),
     ("05-glossary-port", "Port", [X("board","Plug the motor board into your computer", mode="one"),
        X("ports","The computer gives the connection a name", mode="scan"),
        X("ports","That name is the port LeRobot uses", mode="unplug")]),
     ("06-glossary-calibration", "Calibration", [A("Move the arm to its middle pose", "middle"),
        A("Sweep every joint end to end", "sweep"),
        X("check","Now LeRobot knows each joint's range", text="Calibrated!")])]
for f, word, sc in G:
    v(f"00-home/{f}.mp4", "Home · Five words", word, sc, f"That's a {word.lower()}!" if word not in ("Calibration","Environment") else ("That's calibration!" if word=="Calibration" else "That's an environment!"))

# ---------- Installation ----------
v("01-installation/00-installing-lerobot.mp4", "Step 1 · Installation", "Installing LeRobot, start to finish", [
  T("Create your LeRobot box", [{"cmd":"conda create -y -n lerobot python=3.10"},{"out":"Executing transaction: done"},{"cmd":"conda activate lerobot"}]),
  T("Download and install LeRobot", [{"cmd":"git clone https://github.com/huggingface/lerobot.git"},{"cmd":"cd lerobot"},{"cmd":"pip install -e \".[feetech]\""},{"out":"Successfully installed lerobot","ok":True}], prompt="(lerobot) $"),
  X("check","That's it: LeRobot is ready", text="LeRobot installed")], "LeRobot is ready!", "Next: Find the USB port")
S1 = [
 ("01-open-the-terminal","Finding the Terminal on your computer",[X("search","The search bar opens and “Terminal” is typed",query="Terminal"),
   T("A window appears with a blinking cursor",[{"cmd":""}]),
   T("A hand types a word and presses Enter",[{"cmd":"echo hello"},{"out":"hello"}])]),
 ("02-install-miniforge","What conda does",[X("sort","A messy desk of programs gets sorted into labelled boxes"),
   T("The installer downloads and asks questions",[{"cmd":"bash Miniforge3-$(uname)-$(uname -m).sh"},{"out":"Welcome to Miniforge3"},{"out":"Do you accept the license terms? [yes|no]"}]),
   T("“yes” is typed, and the Terminal restarts",[{"cmd":"yes","prompt":">>>"},{"out":"Thank you for installing Miniforge3!","ok":True}])]),
 ("03-create-environment","Your private LeRobot box",[X("env","A new box named lerobot is created"),
   T("Python 3.10 drops into it",[{"cmd":"conda create -y -n lerobot python=3.10"},{"out":"Executing transaction: done","ok":True}]),
   T("The prompt changes to (lerobot): you are inside",[{"cmd":"conda activate lerobot"},{"cmd":"","prompt":"(lerobot) $"}])]),
 ("04-install-ffmpeg","Why ffmpeg is needed",[X("camera","A camera records the robot"),
   T("ffmpeg turns the pictures into a video file",[{"cmd":"conda install ffmpeg -c conda-forge","prompt":"(lerobot) $"},{"out":"Executing transaction: done","ok":True}]),
   X("check","LeRobot can now save and replay clips",text="Videos ready")]),
 ("05-download-lerobot","Copying LeRobot from GitHub",[X("download","The GitHub project appears in a cloud"),
   T("Files fly down into a new lerobot folder",[{"cmd":"git clone https://github.com/huggingface/lerobot.git","prompt":"(lerobot) $"},{"out":"Cloning into 'lerobot'..."},{"out":"Receiving objects: 100%, done.","ok":True}]),
   T("cd steps inside the folder",[{"cmd":"cd lerobot","prompt":"(lerobot) $"},{"cmd":"","prompt":"(lerobot) ~/lerobot $"}])]),
 ("06-install-lerobot","Installing LeRobot and motor support",[X("puzzle","Puzzle pieces of LeRobot click together",labels=["LeRobot","feetech","motors"],done="Pieces connected"),
   T("The feetech piece connects to a motor",[{"cmd":"pip install -e \".[feetech]\"","prompt":"(lerobot) ~/lerobot $"},{"out":"Installing collected packages: ... lerobot"}]),
   X("check","A green check appears: no errors",text="Successfully installed")]),
]
for f, title, sc in S1:
    v(f"01-installation/{f}.mp4", "Step 1 · Installation", title, sc)

# ---------- Find port ----------
v("02-find-usb-port/00-what-is-a-port.mp4", "Step 2 · USB port", "What is a USB port name?", [
  X("board","Plug in the motor board", mode="one"),
  X("ports","The computer names the connection", mode="scan"),
  X("notes","Write the name down for each arm")], "Now you know your ports!", "Next: Motor IDs")
S2 = [
 ("01-connect-the-board","Connecting the board",[X("board","The power cable plugs into the board",mode="one"),
   X("board","A USB-C cable goes from board to computer",mode="one"),
   X("check","A small light on the board turns on",text="Board is on")]),
 ("02-run-port-finder","Running the port finder",[T("lerobot-find-port is typed",[{"cmd":"lerobot-find-port","prompt":"(lerobot) $"}]),
   X("ports","The computer lists its USB connections",mode="scan"),
   T("It asks you to unplug the cable",[{"out":"Remove the USB cable from your MotorsBus and press Enter when done."}])]),
 ("03-how-the-helper-finds-it","How the helper finds your port",[X("ports","The cable is unplugged",mode="unplug"),
   X("ports","One name disappears from the list and glows",mode="unplug"),
   T("That name is your arm's port",[{"out":"The port of this MotorsBus is '/dev/ttyACM0'","ok":True},{"out":"Reconnect the USB cable."}])]),
 ("04-two-arms-two-ports","Two arms, two ports",[X("board","The leader board plugs in",mode="two"),
   X("ports","The helper runs again and finds a second name",mode="unplug",ports=["/dev/ttyS0","/dev/ttyACM0","/dev/ttyACM1"],target=2),
   X("notes","Both names go on sticky notes")]),
]
for f, title, sc in S2:
    v(f"02-find-usb-port/{f}.mp4", "Step 2 · USB port", title, sc)

# ---------- Motor IDs ----------
v("03-motor-ids/00-why-motors-need-ids.mp4", "Step 3 · Motor IDs", "Why motors need IDs", [
  X("motors","New motors all share the same number", mode="same"),
  X("motors","We give each one its own number, 6 down to 1", mode="stamp"),
  A("Now LeRobot knows exactly which joint to move", "swing", joint=2)], "Every motor has a name!", "Next: Assembly")
S3 = [
 ("01-start-motor-setup","Starting motor setup",[T("The command is typed with the follower port",[{"cmd":"lerobot-setup-motors --robot.type=so101_follower --robot.port=/dev/ttyACM0","prompt":"(lerobot) $"}]),
   X("board","LeRobot connects to the board",mode="one"),
   T("It asks for the first motor: gripper",[{"out":"Connect the controller board to the 'gripper' motor only and press enter."}])]),
 ("02-one-motor-at-a-time","One motor at a time",[X("motors","Only the gripper motor is plugged in",mode="one"),
   X("motors","Enter is pressed and the number 6 is stamped on it",mode="one"),
   X("motors","The next motor gets 5, and so on down to 1",mode="stamp")]),
 ("03-setting-up-the-leader","Setting up the leader",[T("The leader board connects",[{"cmd":"lerobot-setup-motors --teleop.type=so101_leader --teleop.port=/dev/ttyACM1","prompt":"(lerobot) $"}]),
   X("gears","Each motor's gear label is checked"),
   X("motors","The same 6 → 1 numbering repeats",mode="stamp")]),
]
for f, title, sc in S3:
    v(f"03-motor-ids/{f}.mp4", "Step 3 · Motor IDs", title, sc)

# ---------- Assembly ----------
v("04-assembly/00-full-assembly-overview.mp4", "Step 4 · Assembly", "Full assembly overview", [
  A("Start at the base with motor 1", "build", upto=0),
  A("Add each joint, bottom to top", "buildall"),
  A("Finish with the gripper, then test the movement", "swing", joint=5)], "Arm assembled!", "Next: Calibration")
J = [
 (0,"Base (shoulder pan)",["Motor 1 drops into the base","Screws fix it in place","The base is clamped to the table"],"clamp"),
 (1,"Shoulder lift",["Motor 2 slides into the shoulder part","The shoulder joins motor 1's horn","The shoulder turns left and right"],"swing0"),
 (2,"Elbow flex",["The upper arm is attached","Motor 3 is fixed at the elbow","A cable links motor 2 to motor 3"],"cable"),
 (3,"Wrist flex",["The forearm connects to the elbow","Motor 4 is fixed at the wrist","The wrist tilts up and down"],"swing"),
 (4,"Wrist roll",["Motor 5 is fitted for the twist","The cable is left slightly loose","The hand twists freely"],"swing"),
 (5,"Gripper",["Motor 6 goes into the gripper","The moving jaw is screwed on","The board's cable plugs into motor 1"],"swing"),
]
for j, name, caps, last in J:
    if last == "clamp": s3 = A(caps[2], "clamp")
    elif last == "cable": s3 = A(caps[2], "cable", joint=j)
    elif last == "swing0": s3 = A(caps[2], "swing", joint=0)
    else: s3 = A(caps[2], "swing", joint=j)
    v(f"04-assembly/0{j+1}-joint-{j+1}-{name.split(' (')[0].lower().replace(' ','-')}.mp4", "Step 4 · Assembly", f"Joint {j+1} · {name}",
      [A(caps[0], "build", upto=j), A(caps[1], "screws", joint=j), s3])
v("04-assembly/07-leader-handle-and-trigger.mp4", "Step 4 · Assembly", "Leader handle and trigger", [
  A("The leader is built the same way, bottom to top", "buildall"),
  A("A handle and a trigger replace the gripper jaw", "grip"),
  A("Squeeze the trigger and the follower's gripper closes", "mirror", grip=True)])

# ---------- Calibration ----------
v("05-calibration/00-calibration-in-2-moves.mp4", "Step 5 · Calibration", "Calibration in 2 moves", [
  A("Move A: put the arm in its middle pose", "middle"),
  A("Move B: sweep every joint end to end", "sweep"),
  X("check","Press Enter and the calibration is saved", text="Calibration saved")], "Arm calibrated!", "Next: Teleoperate")
S5 = [
 ("01-calibrate-follower","Calibrating the follower",[A("The arm is moved to its middle pose","middle"),
   A("Each joint swings slowly to both ends","sweep"),
   T("Numbers on screen grow, then Enter saves them",[{"out":"Recording positions. Press ENTER to stop..."},{"out":"Calibration saved","ok":True}])]),
 ("02-calibrate-leader","Calibrating the leader",[A("The same middle pose on the leader","middle"),
   A("Each joint and the trigger move end to end","sweep"),
   X("check","The calibration file is saved",text="Leader calibrated")]),
 ("03-leader-and-follower","Leader and follower moving together",[A("You move the leader by hand","mirror"),
   A("The follower copies every move","mirror"),
   A("Squeeze the trigger and the gripper closes","grip")]),
]
for f, title, sc in S5:
    v(f"05-calibration/{f}.mp4", "Step 5 · Calibration", title, sc)
v("05-calibration/04-your-first-teleoperation.mp4", "Step 5 · Calibration", "Your first teleoperation", [
  T("Start teleoperation with both arms", [{"cmd":"lerobot-teleoperate --robot.type=so101_follower --teleop.type=so101_leader ...","prompt":"(lerobot) $"},{"out":"Teleoperating... move the leader arm.","ok":True}]),
  A("Move the leader; the follower copies you", "mirror"),
  A("Squeeze the trigger to grab", "mirror", grip=True)], "You did it!", "Your SO-101 is ready to learn")

import os
json.dump(V, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'specs.json'), 'w'), ensure_ascii=False, indent=1)
print(len(V))
