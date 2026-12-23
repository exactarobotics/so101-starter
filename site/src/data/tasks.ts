// The 16 Simple tasks. Each task page is built from one entry here
// (src/pages/tasks/[slug].astro). Commands come from runner/commands.json.
import type { Control } from '../components/islands/TaskOptions';

export interface TaskStep {
  title: string;
  text: string; // may contain <b>, <code>
  controls?: Control[];
  command: string;
  settings?: string[]; // show these saved values as "write it once" boxes
}

export interface Task {
  n: number;
  slug: string;
  level: 1 | 2 | 3;
  title: string;
  short: string;
  motors: string;
  minutes: number;
  learnShort: string;
  intro: string;
  learn: [string, string, string];
  cover: { label: string; caption: string };
  builder?: 'rotate' | 'two';
  steps: TaskStep[];
  tryThis: [string, string, string];
  whatHappened: string;
}

export const LEVELS = {
  1: { name: 'First moves', sub: 'One or two motors, one command at a time.' },
  2: { name: 'Movements', sub: 'Several motors together make a real movement.' },
  3: { name: 'Little robot programs', sub: 'Steps in order: the start of real robot programming.' },
} as const;

const speed: Control = {
  var: 'speed',
  type: 'choice',
  options: [
    { value: 'slow', label: '🐢 Slow' },
    { value: 'medium', label: 'Medium' },
    { value: 'fast', label: '🐇 Fast' },
  ],
};
const times: Control = { var: 'times', label: 'How many times', type: 'choice', options: ['1', '2', '3', '4', '5'].map((v) => ({ value: v, label: `${v}×` })) };
const seconds: Control = { var: 'seconds', label: 'For how long', type: 'choice', options: ['10', '20', '30', '60'].map((v) => ({ value: v, label: `${v} s` })) };
const amount = (v: string, label: string): Control => ({
  var: v,
  label,
  type: 'choice',
  options: [
    { value: 'small', label: 'Small (10°)' },
    { value: 'medium', label: 'Medium (20°)' },
    { value: 'large', label: 'Large (30°)' },
  ],
});

export const TASKS: Task[] = [
  {
    n: 1,
    slug: 'rotate-one-motor',
    level: 1,
    title: 'Rotate one motor to an angle',
    short: 'Pick a motor, an angle and a direction. Watch it turn exactly that far.',
    motors: '1 motor',
    minutes: 10,
    learnShort: 'angles & directions',
    intro: 'A servo motor can turn to an exact angle. You choose <b>which motor</b>, <b>how far</b> and <b>which way</b>. The page checks the move is safe, writes the command, and the arm does it.',
    learn: ['What an angle is, and how big 15°, 90° and 180° look', 'Clockwise and anticlockwise, and why it matters', 'Why every joint has limits it must not pass'],
    cover: { label: 'Angles and directions', caption: 'The base motor turning 45°, 90° and 180° both ways, with its limits shown in red.' },
    builder: 'rotate',
    steps: [{ title: 'Make it move', text: 'Your choices from above are listed here. Press <b>Run on arm</b> and watch the motor turn. Change a choice and run again.', command: 'task-rotate' }],
    tryThis: ['Turn the base 45° clockwise, then 45° anticlockwise. Where does it end up? Why?', 'Choose 180°. Why are <b>both</b> directions locked?', 'Pick motor 6, the gripper. Which direction opens the jaw?'],
    whatHappened:
      'Inside each servo a sensor counts <b>4096 steps</b> for one full turn, so 1° is about 11 steps. The command tells the motor a goal step, and the motor turns until its sensor reads that number, then holds still. That is why it can stop exactly where you asked.',
  },
  {
    n: 2,
    slug: 'two-motors',
    level: 1,
    title: 'Move two motors at the same time',
    short: 'Two joints move together, starting or finishing at the same moment.',
    motors: '2 motors',
    minutes: 15,
    learnShort: 'moving in sync',
    intro: 'Real robots rarely move one joint at a time. Here you set up <b>two motors</b>, each with its own angle and direction, and choose whether they <b>start together</b> or <b>finish together</b>.',
    learn: ['How two joints add up to one movement of the hand', 'Moving in sync: same start, or same finish', 'Planning a move before you run it'],
    cover: { label: 'Two motors, one movement', caption: 'The shoulder and elbow moving together, first starting together, then finishing together.' },
    builder: 'two',
    steps: [{ title: 'Make them move', text: 'Your choices for motor A and motor B are listed here. Press <b>Run on arm</b> and watch both motors.', command: 'task-move-two' }],
    tryThis: ['Run the same move with <b>Start together</b>. Which motor stops first? Why?', 'Turn the shoulder and the elbow the <b>same</b> way. Does the hand go higher or lower?', 'Find two angles that move the gripper almost straight forward.'],
    whatHappened:
      'All six motors share one cable. The tool sends both goals in <b>one message</b>, 50 times a second, so they really move at the same moment. For “finish together” it gives the shorter turn a lower speed: 30° in 2 s is 15°/s, 45° in 2 s is 22.5°/s.',
  },
  {
    n: 3,
    slug: 'read-the-angle',
    level: 1,
    title: 'Read the angle by hand',
    short: 'Switch a motor off, turn it with your fingers and watch the number change.',
    motors: '1 motor',
    minutes: 10,
    learnShort: 'sensors & feedback',
    intro: 'A servo is also a <b>sensor</b>. Switch one motor off, turn it gently by hand, and watch its angle change live on the screen.',
    learn: ['A motor can measure as well as move', 'What “feedback” means for a robot', 'How the angle number relates to the real joint'],
    cover: { label: 'A motor that feels', caption: 'The wrist twisted by hand while its number changes on screen.' },
    steps: [
      {
        title: 'Choose a motor and watch it',
        text: 'Pick a motor that won’t fall when switched off. The others keep holding.',
        controls: [{ var: 'watch_motor', label: 'Motor to switch off', type: 'motor', only: ['wrist_flex', 'wrist_roll', 'gripper'] }, seconds],
        command: 'task-watch',
      },
    ],
    tryThis: ['Turn the motor to exactly +45°. How close can you get?', 'What happens to the number at the end of the joint’s range?', 'Is the number the same when you come back to the same spot?'],
    whatHappened: 'Even with its power off, the motor’s sensor keeps counting steps. The tool asks for the position 10 times a second and turns it into degrees, using the middle and limits you recorded during calibration.',
  },
  {
    n: 4,
    slug: 'slow-medium-fast',
    level: 1,
    title: 'Slow, medium, fast',
    short: 'Do the same turn at three speeds and time each one.',
    motors: '1 motor',
    minutes: 10,
    learnShort: 'speed & time',
    intro: 'The same turn can be gentle or quick. The tool does one move <b>out and back</b> at three speeds and times each one.',
    learn: ['Speed = angle ÷ time', 'Why robots start slow and smooth', 'Measuring with the computer’s clock'],
    cover: { label: 'Three speeds', caption: 'One motor making the same turn slow, medium and fast.' },
    steps: [
      {
        title: 'Choose the motor and the angle',
        text: 'The tool turns this far out and back at 30°/s, 60°/s and 120°/s.',
        controls: [
          { var: 'test_motor', label: 'Motor', type: 'motor', only: ['shoulder_pan', 'wrist_flex', 'wrist_roll'] },
          { var: 'test_angle', label: 'Angle', type: 'choice', options: ['15', '30', '45', '60', '90'].map((v) => ({ value: v, label: `${v}°` })) },
        ],
        command: 'task-speed-test',
      },
    ],
    tryThis: ['Predict the time for 90° at 30°/s before you run it. Were you right?', 'Why isn’t fast exactly 4× quicker than slow?', 'Which speed would you choose near a person? Why?'],
    whatHappened: 'Every move speeds up gently and slows down at the end (an “eased” move), so short moves never reach full speed. That is why fast is less than 4× quicker than slow, especially for small angles.',
  },
  {
    n: 5,
    slug: 'gripper',
    level: 1,
    title: 'Open and close the gripper',
    short: 'Find how far the jaw can open, then grab a soft object.',
    motors: '1 motor',
    minutes: 10,
    learnShort: 'limits',
    intro: 'The gripper uses <b>% open</b> instead of degrees: 0% is closed, 100% is as wide as it goes. Open it, put a soft object in, and close it.',
    learn: ['Percent as a way to measure position', 'Why the gripper has a closed and an open limit', 'Grabbing without squeezing too hard'],
    cover: { label: 'Open, close, grab', caption: 'The jaw opening to 60% and closing gently on a sponge.' },
    steps: [
      {
        title: 'Choose how far to open',
        text: 'Choose 0% to close. Use a sponge or a soft ball, never your fingers.',
        controls: [{ var: 'gripper_open', label: 'Gripper opening', type: 'choice', options: ['0', '20', '40', '60', '80', '100'].map((v) => ({ value: v, label: `${v}%` })) }, speed],
        command: 'task-gripper',
      },
    ],
    tryThis: ['What is the smallest opening your object fits through?', 'Close on the object. Does the number reach 0%? Why not?', 'Try 100% slowly. What stops the jaw?'],
    whatHappened: 'When the jaw closes on an object it can’t reach its goal, so the motor pushes until its built-in force limit (set by LeRobot) stops it. That limit protects both the motor and the object.',
  },
  {
    n: 6,
    slug: 'home-pose',
    level: 2,
    title: 'Go to the home pose',
    short: 'Send all six motors to their middle (0°) at once.',
    motors: '6 motors',
    minutes: 5,
    learnShort: 'reference positions',
    intro: 'Robots use a <b>home pose</b> as a safe starting point. Here every joint goes to the middle of its range (0°), all finishing together. The gripper stays as it is.',
    learn: ['What a reference position is', 'Why every task should start from a known pose', 'Moving many motors in one command'],
    cover: { label: 'Home sweet home', caption: 'All joints gliding to 0° together.' },
    steps: [{ title: 'Go home', text: 'Make sure the space around the arm is clear: several joints move at once.', controls: [speed], command: 'task-home' }],
    tryThis: ['Draw what the arm looks like at home. Is it what you expected?', 'Move the base with task 1, then go home again. Which joints moved?', 'Why would a factory robot go home before starting work?'],
    whatHappened: '0° for each joint is the middle of the range you swept during calibration. Going home means sending six goals in one message, each with its own speed so all six arrive at the same moment.',
  },
  {
    n: 7,
    slug: 'wave-hello',
    level: 2,
    title: 'Wave hello',
    short: 'Twist the wrist left and right three times in a loop.',
    motors: '1 motor',
    minutes: 10,
    learnShort: 'repeating (loops)',
    intro: 'A wave is one small move <b>repeated</b>. This is your first loop: the same steps again and again.',
    learn: ['What a loop is', 'How size and speed change a movement’s feel', 'Coming back to where you started'],
    cover: { label: 'Hello, world!', caption: 'The wrist twisting left and right three times.' },
    steps: [
      {
        title: 'Design your wave',
        text: 'The wrist twists this far each way from where it is now, then comes back.',
        controls: [times, { var: 'wave_angle', label: 'Wave size', type: 'choice', options: ['15', '20', '30', '45'].map((v) => ({ value: v, label: `${v}°` })) }, speed],
        command: 'task-wave',
      },
    ],
    tryThis: ['Make the friendliest wave you can. Which settings did you use?', 'How long does a 3× fast wave take? A 3× slow one?', 'Write the wave as steps on paper: what repeats?'],
    whatHappened: 'The tool runs the same two moves (out to +angle, back to −angle) inside a loop, as many times as you choose, then returns to the start. Loops are how robots repeat work without new commands.',
  },
  {
    n: 8,
    slug: 'nod-and-shake',
    level: 2,
    title: 'Nod “yes”, shake “no”',
    short: 'Combine the wrist and the base to answer questions.',
    motors: '2 motors',
    minutes: 10,
    learnShort: 'combining joints',
    intro: 'People nod with their head and shake it side to side. The arm can too: <b>yes</b> tilts the wrist up and down, <b>no</b> turns the base left and right.',
    learn: ['Different joints make different gestures', 'Robots can “talk” with movement', 'Choosing the right joint for a job'],
    cover: { label: 'Yes or no?', caption: 'The wrist nodding, then the base shaking.' },
    steps: [
      {
        title: 'Answer a question',
        text: 'Ask the robot a question, then choose its answer.',
        controls: [{ var: 'answer', label: 'Answer', type: 'choice', options: [{ value: 'yes', label: '👍 Yes (wrist nods)' }, { value: 'no', label: '👎 No (base shakes)' }] }, times, speed],
        command: 'task-nod',
      },
    ],
    tryThis: ['Which looks more like a real “yes”: slow or fast?', 'Could another joint say “maybe”? Which one?', 'Play a yes/no quiz with a friend using the robot.'],
    whatHappened: 'A “yes” uses motor 4 (wrist bend) by ±20°, a “no” uses motor 1 (base) by ±25°. Same loop as the wave, but choosing the joint changes the meaning.',
  },
  {
    n: 9,
    slug: 'reach-up-down',
    level: 2,
    title: 'Reach up, reach down',
    short: 'Shoulder and elbow together change how high the hand is.',
    motors: '2 motors',
    minutes: 15,
    learnShort: 'how joints add up',
    intro: 'Moving the hand higher takes <b>two joints</b> working together: the shoulder and the elbow turn opposite ways at the same time.',
    learn: ['How two angles add up to a position', 'Why the hand moves in a curve', 'Directions depend on how the arm was calibrated'],
    cover: { label: 'Up and down', caption: 'Shoulder and elbow turning together to raise the hand.' },
    steps: [{ title: 'Choose the reach', text: 'If “up” moves your hand down, you’ve discovered how your arm was calibrated. Try “down”.', controls: [{ var: 'reach_dir', label: 'Direction', type: 'choice', options: [{ value: 'up', label: '⬆ Up' }, { value: 'down', label: '⬇ Down' }] }, amount('amount', 'How far'), speed], command: 'task-reach' }],
    tryThis: ['Measure the gripper’s height with a ruler before and after.', 'What happens if you reach up twice in a row?', 'Why do the two joints turn opposite ways?'],
    whatHappened: 'The tool turns the shoulder by −amount and the elbow by +amount, finishing together. Each joint rotates around its own axis, so the hand traces a curve, not a straight line.',
  },
  {
    n: 10,
    slug: 'save-a-pose',
    level: 2,
    title: 'Save a pose, go back to it',
    short: 'Move the arm by hand, save where it is, then return there.',
    motors: '6 motors',
    minutes: 15,
    learnShort: 'memory & positions',
    intro: 'Robots remember positions as <b>lists of angles</b>. Move the arm by hand, save the pose with a name, move the arm away, then send it back.',
    learn: ['A pose is just six numbers', 'Teaching a robot by moving it (“teach mode”)', 'Saving and loading data'],
    cover: { label: 'Remember this', caption: 'The arm moved by hand, saved, then returning by itself.' },
    steps: [
      {
        title: 'Save a pose',
        text: 'Give the pose a name and press <b>Run on arm</b>. Hold the arm, then press the buttons that appear: <b>Switch the motors off</b>, move the arm into the pose, and <b>Save</b>.',
        controls: [{ var: 'pose_name', label: 'Pose name', type: 'text', suggestions: ['pose1', 'pose2', 'pick', 'place'] }],
        command: 'task-pose-save',
      },
      { title: 'Go back to it', text: 'Move the arm somewhere else first (or run another task), then:', controls: [speed], command: 'task-pose-go' },
    ],
    tryThis: ['Save two poses and travel between them. Which joints move most?', 'Can you return to the pose exactly? Compare the numbers.', 'Where on your computer is the pose stored? (Hint: the folder .so101-starter in your home folder)'],
    whatHappened: 'With the motors off, the tool reads all six angles and writes them into a small file (poses.json) under the name you chose. “Go back” reads the file and sends those six angles as goals.',
  },
  {
    n: 11,
    slug: 'robot-dance',
    level: 3,
    title: 'Play a robot dance',
    short: 'Chain five poses with pauses to make a dance.',
    motors: '6 motors',
    minutes: 15,
    learnShort: 'sequences & timing',
    intro: 'A dance is a <b>sequence</b>: moves in a fixed order, each with its own timing. Choose a dance and a tempo.',
    learn: ['What a sequence (a program) is', 'How timing changes a performance', 'Moves relative to where you start'],
    cover: { label: 'Robot dance', caption: 'Five moves in a row, then back to the start.' },
    steps: [
      {
        title: 'Choose the dance',
        text: 'Each dance is five moves around where the arm is now, then it returns.',
        controls: [{ var: 'dance', label: 'Dance', type: 'choice', options: [{ value: 'robot', label: '🤖 Robot' }, { value: 'wave', label: '🌊 Wave' }, { value: 'disco', label: '🪩 Disco' }] }, { ...speed, label: 'Tempo' }],
        command: 'task-dance',
      },
    ],
    tryThis: ['Describe each move of the “robot” dance in words.', 'Play music and pick the tempo that matches it.', 'Design your own 5-move dance on paper using joints and angles.'],
    whatHappened: 'The tool keeps a list of five target poses (as offsets from the start) and plays them in order, pausing briefly between moves. A program is exactly this: a list of steps done in order.',
  },
  {
    n: 12,
    slug: 'draw-a-square',
    level: 3,
    title: 'Draw a square in the air',
    short: 'Hold a pen and trace four corners with the gripper.',
    motors: '4 motors',
    minutes: 15,
    learnShort: 'coordinates',
    intro: 'Tape a pen to the gripper and the arm traces four corners. Each corner is a pair of angles: the <b>base</b> for left-right and the <b>shoulder</b> for up-down.',
    learn: ['Coordinates: two numbers for one point', 'Why the “square” bends a little', 'Planning a path corner by corner'],
    cover: { label: 'Square dance', caption: 'The gripper visiting four corners, one after another.' },
    steps: [{ title: 'Choose the size', text: 'The square is drawn around where the arm is now.', controls: [amount('square_size', 'Square size'), speed], command: 'task-square' }],
    tryThis: ['Hold paper behind the pen. Is the shape really a square?', 'Which joint makes the sides go up and down?', 'How would you draw a triangle? Write the corners.'],
    whatHappened: 'Each corner is a (base, shoulder) pair of angles: (−s, −s), (+s, −s), (+s, +s), (−s, +s). Because joints rotate, straight steps in angles become slightly curved lines in the air.',
  },
  {
    n: 13,
    slug: 'pick-and-place',
    level: 3,
    title: 'Pick up a block, put it down',
    short: 'Reach, grab, lift, move and release a small block.',
    motors: '6 motors',
    minutes: 15,
    learnShort: 'pick & place',
    intro: 'The most common job for robot arms. You teach two poses, <b>pick</b> (gripper around the block) and <b>place</b> (where it should go), and the tool does the rest.',
    learn: ['Breaking a job into steps', 'Teaching positions by hand', 'Why robots go to a safe pose between moves'],
    cover: { label: 'Pick and place', caption: 'Grab, lift, move, release: a real robot job.' },
    steps: [
      {
        title: 'Teach the two poses',
        text: 'Choose <b>pick</b>, press <b>Run on arm</b>, and put the open gripper around the block when the motors are off, then save. Then choose <b>place</b> and do the same where the block should go.',
        controls: [{ var: 'pose_name', label: 'Pose name', type: 'text', suggestions: ['pick', 'place'] }],
        command: 'task-pose-save',
      },
      {
        title: 'Move the block',
        text: 'Use a light block about 3 cm wide. The arm goes home between the two poses.',
        controls: [{ var: 'pick_pose', label: 'Pick-up pose', type: 'text', suggestions: ['pick'] }, { var: 'place_pose', label: 'Put-down pose', type: 'text', suggestions: ['place'] }, speed],
        command: 'task-pick-place',
      },
    ],
    tryThis: ['Move the block to three different places. What do you change?', 'What happens if the block isn’t exactly at the pick pose?', 'Why does the arm go home between pick and place?'],
    whatHappened: 'Seven steps in order: open, go to pick, close, lift to home, go to place, open, home. Going home in the middle lifts the block clear of the table so it doesn’t drag.',
  },
  {
    n: 14,
    slug: 'feel-the-load',
    level: 3,
    title: 'Feel the load',
    short: 'Read each motor’s effort while you add weight to the gripper.',
    motors: '6 motors',
    minutes: 10,
    learnShort: 'force & load',
    intro: 'Motors work harder to hold heavier things. Watch each motor’s <b>load</b> (how hard it pushes) and temperature while you press gently on the arm.',
    learn: ['Load: how hard a motor pushes', 'Which joints carry the most weight', 'Why motors get warm'],
    cover: { label: 'Feel the force', caption: 'Pressing on the gripper while the load numbers rise.' },
    steps: [{ title: 'Watch the load', text: 'Press gently on the gripper, or hang a small bag on it, and watch the numbers.', controls: [seconds], command: 'task-load' }],
    tryThis: ['Which motor works hardest when the arm is stretched out?', 'Does the load change at the home pose? Why?', 'Leave it running 60 s: does any motor get warmer?'],
    whatHappened: 'Each motor measures how much it is pushing to hold its goal (0–100% of its strength). The shoulder usually shows the most, because it holds the weight of the whole arm on a long lever.',
  },
  {
    n: 15,
    slug: 'copy-me',
    level: 3,
    title: 'Copy me, with one joint locked',
    short: 'Move the leader arm; the follower copies all but one joint.',
    motors: '2 arms',
    minutes: 15,
    learnShort: 'teleoperation',
    intro: 'Teleoperation from step 5 with a twist: one joint of the follower is <b>locked</b> and ignores the leader. Can you still do a task?',
    learn: ['How teleoperation works', 'What each joint contributes', 'Working around a broken joint'],
    cover: { label: 'Copy me', caption: 'The follower copying the leader while one joint stays still.' },
    steps: [
      {
        title: 'Choose the locked joint and start',
        text: 'Connect both arms at the top of the page (follower and leader). The follower first glides to the leader’s pose, then copies it. Press <b>Stop</b> to finish.',
        settings: ['leader_port', 'leader_id'],
        controls: [{ var: 'lock_joint', label: 'Locked joint', type: 'motor' }],
        command: 'task-copy-me',
      },
    ],
    tryThis: ['Lock the wrist twist. Can you still pick up a block?', 'Which locked joint makes the robot most useless?', 'Lock the gripper. What can the arm still do?'],
    whatHappened: 'Fifty times a second the tool reads the leader’s angles, turns them into the follower’s angles (each arm has its own calibration), skips the locked joint, keeps everything inside the limits, and sends the goals.',
  },
  {
    n: 16,
    slug: 'waypoints',
    level: 3,
    title: 'Follow a path of waypoints',
    short: 'Teach the arm a path point by point, then let it play the path.',
    motors: '6 motors',
    minutes: 15,
    learnShort: 'waypoints',
    intro: 'Robots in factories follow <b>waypoints</b>: a list of poses visited in order. You choose how many, show the arm each one by hand, and the arm plays the whole path back, as often as you like.',
    learn: ['What a waypoint and a path are', 'Teaching a robot by demonstration', 'Why the path is checked before the arm moves'],
    cover: { label: 'Waypoints', caption: 'The arm visiting each taught point in order.' },
    steps: [
      {
        title: 'Teach the waypoints',
        text: 'Choose how many waypoints and press <b>Run on arm</b>. Hold the arm and press <b>Switch the motors off</b>. Move the arm to the first point and press <b>Save waypoint 1</b>, then the next point, and so on.',
        controls: [
          { var: 'waypoint_count', label: 'How many waypoints', type: 'choice', options: ['2', '3', '4', '5', '6', '8', '10'].map((v) => ({ value: v, label: v })) },
          { var: 'path_name', label: 'Path name', type: 'text', suggestions: ['path1', 'path2'] },
        ],
        command: 'task-waypoints-teach',
      },
      {
        title: 'Play the path',
        text: 'Clear the space around the arm. It first checks every waypoint against its limits, then glides from point to point.',
        controls: [
          { var: 'path_name', label: 'Path name', type: 'text', suggestions: ['path1'] },
          times,
          { var: 'pause', label: 'Pause at each waypoint', type: 'choice', options: [{ value: '0', label: 'none' }, { value: '0.5', label: '0.5 s' }, { value: '1', label: '1 s' }, { value: '2', label: '2 s' }] },
          speed,
        ],
        command: 'task-waypoints-run',
      },
    ],
    tryThis: ['Teach 4 waypoints that make a box shape. Does the gripper follow straight lines between them?', 'Play the same path slow and fast. What changes, and what stays the same?', 'Add a waypoint high above the table between two low ones. Why do real robots do that?'],
    whatHappened: 'While the motors were off, each button press read all six angles and stored them as one waypoint. Playing the path, the tool first checks every waypoint against the calibrated limits, then moves all joints together from one waypoint to the next, finishing at the same moment, and pauses before the next one.',
  },
];
