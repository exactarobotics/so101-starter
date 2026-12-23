# SO-101 Starter

A beginner-friendly website that walks people through setting up the **LeRobot SO-101** robot arm:
installation, finding the USB port, motor IDs, assembly and calibration, then **16 Simple tasks**
for high school students (rotate a motor, move two at once, wave, draw a square, pick and place…).
It is styled white with light green and has an animated video for every setup step. A switch at the top
of every page shows the commands for **Ubuntu** or **Windows** (they differ: ports, installers, line endings).

Every command has a green **Run** button. When the website is started on the computer the arm is
plugged into, Run executes the command there, in the `lerobot` environment, and shows the live output
in the page, including **teleoperation**. This works on **Windows, macOS and Linux**. No extra app is needed.

```
so101-starter/
├── site/                  The website (Astro + MDX + React islands + Tailwind + xterm.js)
│   ├── runner/            ★ Runs the guide's commands on this computer (Node). Part of npm start / npm run dev
│   │   ├── commands.json  ★ The only commands that can ever be run. Shared by the pages and the runner
│   │   ├── runner.mjs     WebSocket at /__so101/ws: checks, starts, streams, stops
│   │   ├── shell.mjs      conda activation for bash (Linux/macOS) and cmd.exe (Windows)
│   │   └── serve.mjs      `npm start`: serves the built site + the runner on 127.0.0.1
│   ├── src/pages/         One file per page. The step pages are .mdx (easy to edit); tasks/ = Simple tasks
│   ├── src/components/    Header, Step, StepVideo, VideoPlayer, Callout, TaskCover…
│   │   └── islands/       Browser parts: CommandBlock, HelperStatus, SetupSettings,
│   │                      RotateBuilder, TwoMotorBuilder, TaskOptions, StopMotors
│   ├── src/data/tasks.ts  ★ Text, choices and commands of the 16 Simple tasks
│   ├── src/lib/           bridge.ts (talks to the runner), settings.ts, commands.ts, arm.ts
│   └── public/            videos/ (35 MP4s), posters/, downloads/so101_task.py
├── tasks/                 so101_task.py: the small Python tool behind every Simple task
├── tools/animations/      Source used to render the 35 animation videos
├── .github/workflows/     CI on Linux, Windows and macOS
├── README.md              This file
└── IMPLEMENTATION.md      Step by step: run it, use it on Windows, deploy it, extend it
```

## Quick start

You need **Node.js 22+** (nodejs.org, LTS) on the computer the arm is plugged into.

```bash
cd site
npm install
npm start
```

Open http://localhost:4321. The pill at the top says **Run button ready**. On Windows, run the same
three commands in a Command Prompt opened in the `site` folder.

* `npm start` builds the site and serves it with the Run buttons. Use it in class.
* `npm run dev` does the same with live reload while you edit the pages.

## Run the Simple tasks from the browser (USB, nothing to install)

On the task pages, **Connect follower arm** links the arm to the page over USB with the browser's
Web Serial API (Chrome or Edge on a computer). Every task's Run button then moves the arm straight
from the page, including the published copy on GitHub Pages: no Python, conda or `npm start` needed.

* The browser speaks the motors' own protocol (Feetech STS3215) and reads the calibration stored
  in the motors. **Calibrate in the browser** too (Calibration page, `#browser`): the same steps and
  result as `lerobot-calibrate` (middle pose → homing offsets, sweep → limits, written into the
  motors), plus a download of the LeRobot calibration file for the terminal tools.
* Same safety as `so101_task.py`: limits with a 2° margin, smooth speed-limited moves, and
  **Stop motors** makes the arm hold still where it is.
* Each task step is a **Run on arm** card (your choices, Run, Stop, what the arm reports); the
  terminal command is folded away under “Prefer the terminal?”. Task 15 also connects the leader arm.
* Task 16 (waypoints): choose how many, teach each point by hand with buttons, then play the path
  (repeat, pause, speed); every waypoint is checked against the limits first. Terminal:
  `so101-task waypoints-teach` / `waypoints-run`.
* Saved poses (tasks 10 and 13) are kept in the browser **per arm** (recognised by the calibration in
  its motors), listed in a “saved poses” panel and checked before pick-and-place runs.
* Code: `site/src/lib/usb/` (protocol, bus, arm, tasks, calibrate, session) and
  `site/src/components/islands/ConnectArm.tsx`, `CalibrateArm.tsx`.
* Installing LeRobot and teleoperation still use the terminal.

## Read it online (GitHub Pages)

Every push to `main` publishes the guide to **https://exactarobotics.github.io/so101-starter/**
(`.github/workflows/pages.yml`). One-time setup: make the repository public (or use a paid GitHub plan),
then **Settings → Pages → Source: GitHub Actions**. The online copy is for reading and copying commands;
its Run buttons copy instead of running. To run commands on the arm, start the site on the arm's
computer with `npm start`.

## How the Run button works (one paragraph)

The page never sends command text. It sends `{command: "teleoperate", vars: {follower_port: "COM3", …}}`
over a WebSocket to the website's own server (`site/runner/`). The runner looks the id up in
`commands.json`, checks every value against a strict pattern, activates conda (`lerobot` environment),
and starts the command in a real terminal (ConPTY on Windows). Output streams back into xterm.js, and keys
typed in the output box go to the program (Enter for the port finder and calibration, Ctrl+C to stop).
It only answers pages opened from this same computer (`localhost`); other websites and other computers
are refused. A copy of the site hosted on the internet has no runner, so there Run copies the command.

## Simple tasks (step 6)

`/tasks/` lists 16 tasks in three levels. Each task page builds **one command** from clicks, for example

```
so101-task rotate --port=COM3 --id=follower_arm --motor=shoulder_pan --angle=45 --direction=clockwise --speed=slow
```

`so101-task` is `tasks/so101_task.py`, a small LeRobot script. It works in **degrees from the middle of
each joint's calibrated range** (0° = middle, clockwise = angle goes up), refuses any move that would end
within 2° of a limit, moves smoothly at 30/60/120 °/s, and on Ctrl+C (or the **Stop motors** button)
stops at once and **holds the arm still**. The runner starts it with the `lerobot` environment's Python,
so Run needs no extra install. After each run the page learns where the arm ended up and locks the
directions that would go past a limit.

The task pictures are rendered from TheRobotStudio's [SO-ARM100](https://github.com/TheRobotStudio/SO-ARM100) 3D model
(Apache License 2.0). To make or change one, see `tools/arm-pictures/`.
