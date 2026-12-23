# Implementation guide

Steps 1–3 get everything running on the robot computer (Windows, macOS or Linux). 4–5 are for putting a
copy online. 6–10 are for growing and maintaining it.

| # | Step | Time |
|---|------|------|
| 1 | [Install the tools](#1-install-the-tools) | 10 min |
| 2 | [Start the website with Run buttons](#2-start-the-website) | 5 min |
| 3 | [Windows: what to check](#3-windows) | 15 min |
| 4 | [Videos on a CDN (optional)](#4-videos-on-a-cdn-optional) | 20 min |
| 5 | [Put a copy online (optional)](#5-put-a-copy-online-optional) | 15 min |
| 6 | [Test matrix](#6-test-matrix) | 1–2 h |
| 7 | [Edit text, commands and videos](#7-editing-content) | — |
| 8 | [Add pages](#8-adding-pages) | — |
| 9 | [Security checklist](#9-security-checklist) | — |
| 10 | [Simple tasks: how they work and how to edit them](#10-simple-tasks) | — |

---

## 1. Install the tools

| Tool | Version | Used for |
|------|---------|----------|
| Node.js | 22 or newer (LTS from nodejs.org) | The website and its Run buttons |
| Miniforge | latest | conda + the `lerobot` environment (the guide's Installation page installs it) |
| ffmpeg + Python 3 | optional | Only to re-render videos or posters |

```bash
node --version   # v22.x or newer
```

The terminal library (`@lydell/node-pty`) comes **prebuilt** for Windows, macOS and Linux (x64 and
arm64), so `npm install` needs no compiler. If it can't load on some computer, Run still works in a
simpler mode (no colours or progress bars; the console prints `simple output mode`).

## 2. Start the website

```bash
cd site
npm install        # first time only
npm start          # builds, then serves http://localhost:4321 with Run buttons
```

Open **http://localhost:4321** on the same computer. The header pill says **Run button ready**.
Keep the window open; Ctrl+C stops the website (and any command it is running).

Other commands:

```bash
npm run dev       # live reload while editing pages; Run buttons work here too
npm run build     # build into site/dist
npm run serve     # serve an existing build (skips the build step of npm start)
npm test          # safety tests of the runner (allow-list, value checks)
npm run check     # type-check the .ts/.tsx files
```

The runner prints one line per command it runs (`[so101] running [teleoperate]: lerobot-teleoperate …`)
and its exit code, so the window doubles as a log.

**What is where**

| File | What it does |
|------|--------------|
| `runner/commands.json` | Every command the pages show and the runner may run, with value patterns |
| `runner/runner.mjs` | WebSocket `/__so101/ws`: origin/host checks, start in a terminal, stream, Stop |
| `runner/shell.mjs` | Finds conda; wraps each command so the right environment is active |
| `runner/serve.mjs` | The `npm start` server: static files from `dist/` + the runner, on 127.0.0.1 only |
| `astro.config.mjs` | Adds the runner to `npm run dev` |
| `src/lib/bridge.ts` | The page side: connects to the runner when the page is opened from localhost |
| `src/components/islands/CommandBlock.tsx` | Pen (edit ports/names), Copy, Run, live terminal output |
| `src/components/islands/SetupSettings.tsx` | The "write your port here" boxes; saved in the browser |
| `src/components/islands/HelperStatus.tsx` | The *Run button ready* pill in the header |
| `src/lib/settings.ts` | Ports and arm names in `localStorage`, shared by every command box |
| `src/layouts/*`, `src/components/*.astro` | Page frame, hero, steps, videos |

## 3. Windows

Pick **Windows** in the switch at the top of any page: commands, ports and instructions change to the
Windows version (Miniforge installer, Miniforge Prompt, Git step, `COM` ports, `^` line endings). When the
website runs on the Windows PC, the switch follows that computer by itself.

Everything above works the same in a **Command Prompt** or **PowerShell** opened in `so101-starter\site`
(in File Explorer: click the address bar, type `cmd`, Enter).

How a Run works on Windows: the runner starts
`cmd.exe /d /s /c "call "<Miniforge>\condabin\conda.bat" activate lerobot && <command>"` in a ConPTY
terminal. It finds Miniforge in `%USERPROFILE%`, `%LOCALAPPDATA%` or `%ProgramData%`
(`miniforge3`, `mambaforge`, `miniconda3` or `anaconda3`), or through `CONDA_EXE`.

Check once on your Windows PC, with the arm plugged in:

1. Installation page → *Create the environment*: Run shows `Python 3.12.x`.
2. USB port page → the port finder lists `COM…` ports; type the follower and leader ports (e.g. `COM3`, `COM4`).
3. Teleoperate: Run, move the leader, then **Stop** (Ctrl+C reaches LeRobot and it disconnects cleanly).
4. Simple tasks → Task 1 → *Read where the arm is*, then Run a 15° slow move.

Copy also works on Windows: lines ending in `\` are joined into one line when copied, so the command
pastes correctly into cmd or PowerShell.

Not yet run on a real Windows PC: the runner's Windows path was written from the old helper's
reviewed Windows code and is built and tested on Windows in CI (`npm test`, build, terminal library
loads), but a real Run on Windows with an arm has not been done. Do steps 1–4 above first.

## 4. Videos on a CDN (optional)

By default the 35 videos (12 MB) and posters are served from `site/public`, which is fine. To serve them
from Cloudflare R2 or Bunny instead:

1. Upload `site/public/videos` and `site/public/posters` keeping the folder structure.
2. Set `PUBLIC_MEDIA_BASE=https://media.yourdomain.com` (in `site/.env`, or the host's env vars).
3. Delete the two folders from `site/public` so they aren't deployed twice.

## 5. Put a copy online (optional)

`npm run build` makes a static site in `site/dist` that any static host can serve (Cloudflare Pages,
Vercel, Netlify, GitHub Pages: root directory `site`, build `npm run build`, output `dist`,
`NODE_VERSION=22`, `SITE_URL`). An online copy is for reading and copying: **Run only works on the copy
started with `npm start` on the arm's computer**, because a website on the internet must never be able to
run commands on a visitor's computer.

## 6. Test matrix

Run through the guide once on each, with a real SO-101 where marked ★.

| | Ubuntu 22/24 | macOS | Windows 11 |
|---|---|---|---|
| `npm install` + `npm start`, pill turns green | ✔ | ✔ | ✔ |
| Install steps on a fresh machine | ✔ | ✔ | ✔ (Miniforge via installer) |
| `lerobot-find-port` + Enter in the output box ★ | ✔ | ✔ | ✔ |
| `sudo chmod` asks for the password in the output box | ✔ | – | – |
| Motor setup, calibration, teleoperation ★ | ✔ | ✔ | ✔ |
| Stop ends teleoperation cleanly ★ | ✔ | ✔ | ✔ |
| Simple tasks 1, 2, 7 and Stop motors ★ | ✔ | ✔ | ✔ |
| Phone layout (390 px) | ✔ | | |

Already verified in a Linux container while building this (no real arm):

* site builds, every page renders, no browser errors, no sideways scrolling at 390 px
* `npm start` and `npm run dev`: Run → conda activation → live output → "Finished ✓"
* teleoperate (with a stand-in program) runs and **Stop** sends Ctrl+C → it exits cleanly (code 130)
* another website's origin and a forged Host get 403; an injected value (`/dev/x;echo injected`),
  an angle of 181 and an unlisted command are refused (also in `npm test`)
* Simple tasks on a simulated arm (fake LeRobot bus with ±110° ranges): moves past a limit refused,
  "Read where the arm is" locks the right directions, tasks 1, 2 and 7 finish and update the arm state,
  Stop motors mid-move → "Stopped" with the arm held, no torque-on jumps

**Not tested on a real SO-101 yet (★ do these first):** the Simple tasks. Slowly, with a hand near the
power plug, check that 0° is the middle of each joint, which way "clockwise" turns each joint, that
`reach --direction=up` really goes up (swap the signs in `t_reach` if not), and copy-me with both arms.

## 7. Editing content

* **Text:** edit `site/src/pages/*.mdx`. It is Markdown with a few components:
  ```mdx
  <Step n={2} title="Run the port finder" video={{ name: "02-find-usb-port/02-run-port-finder", label: "Running the port finder", scenes: ["…", "…", "…"] }}>

  Make sure you see **(lerobot)** in your Terminal, then type:

  <CommandBlock client:visible command="find-port" />

  </Step>
  ```
  Keep a blank line after the opening tag and before the closing tag so the Markdown inside is formatted.
* **Commands:** edit `site/runner/commands.json`, then restart `npm start`. Fields:
  * `display`: the lines people see (end a line with ` \` to continue it; Copy joins those)
  * `run`: the single line actually run (defaults to the display lines joined with ` && `)
  * `platforms`: which systems it runs on (`linux`, `darwin`, `windows`)
  * `conda`: `none`, `base` or `lerobot` (activated before running)
  * `cwd`: the folder it runs in (`~` or `~/lerobot`)
  * `example`: the sample output shown before Run
  * `windows`: optional Windows wording, e.g. `"windows": {"example": ["… 'COM3'"]}`; it replaces
    `display`, `run` or `example` when the guide is set to Windows (and when the runner runs on Windows)
  * `{variable}` placeholders must be defined in `variables`, each with a strict `pattern` (`^…$`);
    `default_windows` gives a Windows example value (ports: `COM3`, `COM4`)
* **Ubuntu / Windows text:** the switch at the top of every page sets `<html data-os>`. In a page, wrap
  text for one system in `class="only-ubuntu"` or `class="only-windows"`. Command boxes switch by
  themselves: Windows shows `^` at line ends instead of `\`, `COM` ports, and hides Linux-only commands.
  Ports are saved separately for each system.
* **Videos:** replace the MP4 in `site/public/videos/<folder>/<name>.mp4` (same name), then make
  a poster: `ffmpeg -ss 4 -i video.mp4 -frames:v 1 -vf scale=960:-2 -q:v 4 ../posters/<folder>/<name>.jpg`.
  To re-render all animations: edit `tools/animations/specs.py`, then
  `python3 specs.py && node render.js video 0 1` (needs Playwright + ffmpeg).

## 8. Adding pages

1. Copy `site/src/pages/find-port.mdx` to e.g. `cameras.mdx` and change the frontmatter: `title`,
   `active`, `badge`, `intro`, `video`, `prev`, `next`.
2. Add it to `nav` in `site/src/data/site.ts`.
3. Add any new commands to `site/runner/commands.json`.
4. Update the previous page's `next` link.

Suggested next pages, following LeRobot's flow: Cameras · Record a dataset · Visualize the dataset ·
Replay an episode · Train a policy · Run the policy · Troubleshooting · Glossary · FAQ.

## 9. Security checklist

* [x] `npm start` listens on `127.0.0.1` only, never on the network.
* [x] The runner accepts a connection only if `Host` is `localhost`/`127.0.0.1`/`[::1]` and `Origin` is that
      same address (blocks other websites and DNS rebinding). Also true under `npm run dev`, even with `--host`.
* [x] The page sends a command **id** plus values; free text is impossible.
* [x] Every value must match its pattern before anything runs, so no spaces, `;`, `&`, `|`, `$` or backticks
      (`npm test`).
* [x] One command at a time per page; Stop and closing the page send Ctrl+C, then end it (whole process
      tree on Windows) after 1.5 s.
* [x] Messages are capped at 64 KB; typed input at 4 KB per message.
* [ ] If you add commands that take free-form values (file paths, URLs), give them the tightest possible pattern.
* [ ] Only start the website on computers where the people using that browser may run these commands.

## 10. Simple tasks

| What | Where |
|---|---|
| Task text, choices, which command each step runs | `site/src/data/tasks.ts` |
| Hub page / task page template | `site/src/pages/tasks/index.astro`, `site/src/pages/tasks/[slug].astro` |
| Task 1 and 2 builders (dial, direction locks, timeline) | `site/src/components/islands/RotateBuilder.tsx`, `TwoMotorBuilder.tsx`, `task-ui.tsx` |
| The commands and their allowed values | `site/runner/commands.json` (`task-*` ids; variables like `angle`, `direction`, `speed`) |
| The Python tool | `tasks/so101_task.py` (download copy: `site/public/downloads/`, refreshed by `npm start`/`dev`/`build`) |

How a Run works: the runner copies `tasks/so101_task.py` to the user's cache folder at start-up, replaces
`@SO101_TASK@` in the command with `python "<that path>"`, runs it in the `lerobot` environment and sets
`SO101_STATE_FILE`; the tool writes the arm's final positions and limits there, and the runner sends them
to the page as a `state` message.

Without Run: `conda activate lerobot`, `pip install ./tasks`, then paste a copied command.

**Add a task:** add a `task-…` command (and any new variables, with a strict `pattern`) to
`commands.json`, a subcommand to `so101_task.py`, and an entry to `TASKS` in `tasks.ts`. Run `npm test`
and `npm run check` in `site/`.

**Task videos:** the pages show an "Animation coming soon" cover (`TaskCover.astro`). When videos exist,
swap it for `VideoPlayer` the same way the guide pages do.
