/* Run: node --test tests/contracts.test.cjs
   Offline contract tests do NOT require a live Cloudflare D1 connection. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const api = read('functions/api.js'), ui = read('app.js'), html = read('index.html'), schema = read('schema.sql');
const helpers = new Function(api.replace(/export async function onRequest(Get|Post)/g, 'async function onRequest$1') +
  '; return { planData, taskData, dateField, positiveId, textField };')();

test('01 API syntax is valid in standard JavaScript', () => {
  assert.doesNotThrow(() => new vm.Script(api.replace(/export async function onRequest(Get|Post)/g, 'async function onRequest$1')));
});
test('02 browser controller syntax is valid', () => assert.doesNotThrow(() => new vm.Script(ui)));
test('03 five planned D1 tables match declared schema', () => {
  const names = [...schema.matchAll(/CREATE TABLE IF NOT EXISTS ([a-z_]+)/g)].map(m => m[1]);
  assert.deepEqual(names, ['plans', 'plan_revisions', 'tasks', 'executions', 'retrospectives']);
});
test('04 SQL schema is non-destructive and names the idempotency token', () => {
  assert.doesNotMatch(schema, /\bDROP\s+TABLE\b|\bDELETE\s+FROM\b/i);
  assert.match(schema, /finish_token TEXT UNIQUE/);
  assert.match(schema, /deviation_seconds = actual_seconds - estimated_seconds/);
});
test('05 plan validates title, deadline, estimated minutes and completion criteria', () => {
  const p = helpers.planData({title:' 연습 ',planned_start:'2026-11-29T08:00:00.000Z',estimated_minutes:60,priority:1,done_criteria:'실습 3건'});
  assert.deepEqual(p,{title:'연습',planned_start:'2026-11-29T08:00:00.000Z',estimated_minutes:60,priority:1,done_criteria:'실습 3건'});
});
test('06 invalid plan fields are rejected before database write', () => {
  assert.throws(() => helpers.planData({title:'',planned_start:'2026-11-29T08:00:00Z',estimated_minutes:60,priority:1,done_criteria:'완료'}));
  assert.throws(() => helpers.planData({title:'연습',planned_start:'no-date',estimated_minutes:60,priority:1,done_criteria:'완료'}));
  assert.throws(() => helpers.planData({title:'연습',planned_start:'2026-11-29T08:00:00Z',estimated_minutes:-2,priority:1,done_criteria:'완료'}));
});
test('07 todo/doing/done status only; task priority and duration validated', () => {
  const task = {title:'해보기', status:'todo',priority:2,estimated_minutes:30,due_at:null};
  assert.deepEqual(helpers.taskData(task),task);
  assert.throws(() => helpers.taskData({...task,status:'deleted'}));
  assert.throws(() => helpers.taskData({...task,priority:8}));
});
test('08 SQL statements use D1 prepared bindings', () => {
  assert.match(api, /db\.prepare\("INSERT INTO plans/);
  assert.match(api, /\.bind\(v\.title, v\.planned_start/);
  assert.match(api, /db\.prepare\("UPDATE tasks/);
});
test('09 server stores initial revision and updates histories', () => {
  assert.match(api, /revision_number,title,planned_start/);
  assert.match(api, /VALUES\(\?,0,/);
  assert.match(api, /COALESCE\(MAX\(revision_number\),0\)\+1/);
  assert.match(api, /db\.batch\(\[/);
});
test('10 execution completion is idempotent', () => {
  assert.match(api, /if \(row\.ended_at !== null\) return/);
  assert.match(api, /"finish:" \+ id/);
  assert.match(api, /WHERE id=\? AND ended_at IS NULL/);
});
test('11 actual runtime is computed from server timestamps', () => {
  assert.match(api, /Math\.floor\(\(Date\.parse\(at\) - Date\.parse\(row\.started_at\)\) \/ 1000\)/);
  assert.match(api, /const estimatedSeconds = plan\.estimated_minutes \* 60/);
});
test('12 reflection creates next plan from stored top improvement', () => {
  assert.match(api, /action === "plan\.seed_next"/);
  assert.match(api, /old\.top_improvement/);
  assert.match(api, /old\.next_plan_action/);
});
test('13 task filtering and sorting have deterministic tie-breaking', () => {
  assert.match(ui, /const comparator = \(a, b\) =>/);
  assert.match(ui, /return value \|\| a\.id - b\.id/);
});
test('14 user data is rendered with textContent rather than HTML injection', () => {
  const uncommented = ui.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
  assert.doesNotMatch(uncommented, /\.innerHTML\s*=/);
  assert.match(uncommented, /\.textContent = /);
});
test('15 UI has all required Plan Do See forms', () => {
  for (const id of ['planForm','taskForm','retroForm','revisionList','taskSearch','taskFilter','taskSort','runTasks','runHistory','retroEstimated','retroActual','retroDeviation','seedNextPlan','exportData']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
});
test('16 UI references are all present as HTML ids', () => {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
  const refs = [...ui.matchAll(/\$\("([^"]+)"\)/g)].map(m=>m[1]);
  assert.deepEqual([...new Set(refs.filter(v=>!ids.has(v)))],[]);
});
test('17 public no-auth risks are disclosed', () => {
  assert.match(html, /로그인이 없어 다른 방문자도/);
  assert.match(html, /실명·개인정보·비밀번호/);
});
test('18 API restricts request type and payload size', () => {
  assert.match(api, /application\\\/json/);
  assert.match(api, /source\.length > 16000/);
  assert.match(api, /origin !== new URL\(request\.url\)\.origin/);
});
