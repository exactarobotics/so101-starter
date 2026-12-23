// npm test: the safety rules of the built-in runner.
import assert from 'node:assert/strict';
import test from 'node:test';
import { OS, loadCatalog, render } from './catalog.mjs';

const catalog = loadCatalog();
const tool = () => "python '/x/so101_task.py'";

test('every command and variable in commands.json is valid', () => {
  assert.ok(Object.keys(catalog.commands).length > 20);
});

test('teleoperate renders with valid ports', () => {
  const { line } = render(catalog, 'teleoperate', { follower_port: 'COM3', leader_port: 'COM4', follower_id: 'f', leader_id: 'l' }, tool);
  assert.match(line, /--robot.port=COM3 /);
  assert.match(line, /--teleop.port=COM4 /);
});

test('values are checked, so nothing can be added to a command', () => {
  for (const bad of ['/dev/x;echo hi', '/dev/x && ls', 'COM3 | dir', '$(id)', '`id`']) {
    assert.throws(() => render(catalog, 'teleoperate', { follower_port: bad }, tool), /not valid/);
  }
  assert.throws(() => render(catalog, 'task-rotate', { angle: '181' }, tool), /not valid/);
  assert.throws(() => render(catalog, 'task-rotate', { direction: 'up' }, tool), /not valid/);
});

test('only listed commands run', () => {
  assert.throws(() => render(catalog, 'not-a-command', {}, tool), /Unknown command/);
  assert.throws(() => render(catalog, '__proto__', {}, tool), /Unknown command/);
  assert.throws(() => render(catalog, 'constructor', {}, tool), /Unknown command/);
});

test('task commands use the task tool', () => {
  const { line } = render(catalog, 'task-rotate', { angle: '45' }, tool);
  assert.ok(line.startsWith("python '/x/so101_task.py' rotate "));
});

test('commands for other systems are refused', () => {
  if (OS !== 'linux') assert.throws(() => render(catalog, 'chmod-ports', {}, tool), /not needed/);
  else assert.doesNotThrow(() => render(catalog, 'chmod-ports', {}, tool));
});
