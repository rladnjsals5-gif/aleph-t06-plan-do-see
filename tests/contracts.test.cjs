/* Run: node --test tests/contracts.test.cjs
   Offline contract tests do NOT require a live Cloudflare D1 connection. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const api = read('functions/api.js').replace(/^import .*?;$/m,''), ui = read('app.js'), html = read('diary.html'), schema = read('schema.sql');
const helpers = new Function(api.replace(/export async function onRequest(Get|Post)/g, 'async function onRequest$1') +
  '; return { planData, taskData, dateField, positiveId, textField };')();

test('01 API syntax is valid in standard JavaScript', () => {
  assert.doesNotThrow(() => new vm.Script(api.replace(/export async function onRequest(Get|Post)/g, 'async function onRequest$1')));
});
test('02 browser controller syntax is valid', () => assert.doesNotThrow(() => new vm.Script(ui)));
test('03 five planned D1 tables match declared schema', () => {
  const names = [...schema.matchAll(/CREATE TABLE IF NOT EXISTS ([a-z_]+)/g)].map(m => m[1]);
  assert.deepEqual(names, ['members','sessions','studies','days','plans', 'plan_revisions', 'tasks', 'executions', 'retrospectives','legacy_claim']);
});
test('04 SQL schema is non-destructive and names the idempotency token', () => {
  assert.doesNotMatch(schema, /\bDROP\s+TABLE\b|\bDELETE\s+FROM\b/i);
  assert.match(schema, /finish_token TEXT UNIQUE/);
  assert.match(schema, /deviation_seconds = actual_seconds - estimated_seconds/);
});
test('05 plan validates title, deadline, estimated minutes and completion criteria', () => {
  const p = helpers.planData({title:' 연습 ',planned_start:'2026-11-29T08:00:00.000Z',planned_end:'2026-11-29T09:00:00.000Z',estimated_minutes:60,priority:1,done_criteria:'실습 3건'});
  assert.deepEqual(p,{title:'연습',planned_start:'2026-11-29T08:00:00.000Z',planned_end:'2026-11-29T09:00:00.000Z',estimated_minutes:60,priority:1,done_criteria:'실습 3건'});
});
test('06 invalid plan fields are rejected before database write', () => {
  assert.throws(() => helpers.planData({title:'',planned_start:'2026-11-29T08:00:00Z',estimated_minutes:60,priority:1,done_criteria:'완료'}));
  assert.throws(() => helpers.planData({title:'연습',planned_start:'no-date',estimated_minutes:60,priority:1,done_criteria:'완료'}));
  assert.throws(() => helpers.planData({title:'연습',planned_start:'2026-11-29T08:00:00Z',estimated_minutes:-2,priority:1,done_criteria:'완료'}));
});
test('07 todo/doing/done status only; task priority and duration validated', () => {
  const task = {title:'해보기', status:'todo',priority:2,estimated_minutes:30,due_at:null,tag:''};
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
  assert.match(api, /const estimatedSeconds = Number\(taskAggregate\.estimated_minutes\) \* 60/);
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
test('17 login page and private diary account management are available', () => {
  assert.match(read("index.html"), /새 계정 만들기/);
  assert.match(html, /계정과 내 자료 삭제/);
});
test('18 API restricts request type and payload size', () => {
  assert.match(api, /application\\\/json/);
  assert.match(api, /source\.length > 16000/);
  assert.match(api, /origin !== new URL\(request\.url\)\.origin/);
});

// Regression: official C04, C16, C28–C32, C83; isolated SQLite, never live D1.
const {DatabaseSync} = require('node:sqlite');
const backend = new Function(api.replace(/export async function onRequest(Get|Post)/g,'async function onRequest$1')+'; return {processAction:(db,body)=>processAction(db,body,1)};')();
const metricSource = ui.slice(ui.indexOf('  function seoulDay('),ui.indexOf('  let activeMetric'));
const metrics = new Function(metricSource+';return calculateMetrics;')();
function dbAdapter(db){const wrap=(sql,args=[])=>({bind:(...v)=>wrap(sql,v),first:async()=>db.prepare(sql).get(...args),all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:{last_row_id:Number(db.prepare(sql).run(...args).lastInsertRowid)}})});return {prepare:wrap,batch:async stmts=>{db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}};}
test('19 migration preserves old rows and historical NULL end dates',()=>{const db=new DatabaseSync(':memory:');db.exec(schema.replace(/  planned_end TEXT,\n/g,'').replace(/  tag TEXT NOT NULL DEFAULT '',\n/g,''));db.exec("INSERT INTO plans(title,planned_start,estimated_minutes,done_criteria) VALUES('old','2026-11-01T00:00:00Z',30,'keep')");db.exec(read('migrations/002-required-fields.sql'));const r=db.prepare('SELECT * FROM plans').get();assert.equal(r.title,'old');assert.equal(r.planned_end,null);assert.equal(r.estimated_minutes,30);db.close();});
test('20 plan period required, invalid order rejected, revision and tag persist',async()=>{const db=new DatabaseSync(':memory:');db.exec(schema);db.exec("INSERT INTO members(id,username,salt,verifier) VALUES(1,'tester','fixture','fixture')");const d=dbAdapter(db);const p={title:'plan',planned_start:'2026-12-01T00:00:00Z',planned_end:'2026-12-02T00:00:00Z',estimated_minutes:90,priority:2,done_criteria:'finish'};assert.throws(()=>helpers.planData({...p,planned_end:'2026-11-30T00:00:00Z'}));const {id}=await backend.processAction(d,{action:'plan.create',...p});await backend.processAction(d,{action:'plan.update',id,...p,planned_end:'2026-12-03T00:00:00Z',change_reason:'extend'});const hist=db.prepare('SELECT * FROM plan_revisions ORDER BY revision_number').all();assert.equal(hist.length,2);assert.equal(hist[0].planned_end,'2026-12-02T00:00:00.000Z');assert.equal(hist[1].planned_end,'2026-12-03T00:00:00.000Z');const {id:tid}=await backend.processAction(d,{action:'task.create',plan_id:id,title:'task',status:'todo',priority:1,estimated_minutes:15,tag:'linux'});await backend.processAction(d,{action:'task.update',id:tid,title:'task',status:'doing',priority:1,estimated_minutes:15,tag:'network'});assert.equal(db.prepare('SELECT tag FROM tasks').get().tag,'network');const {id:rid}=await backend.processAction(d,{action:'execution.start',task_id:tid});await backend.processAction(d,{action:'execution.finish',id:rid,change_reason:'blocked'});await backend.processAction(d,{action:'execution.finish',id:rid,change_reason:'duplicate'});assert.equal(db.prepare('SELECT COUNT(*) n FROM executions WHERE ended_at IS NOT NULL').get().n,1);assert.equal(db.prepare('SELECT change_reason FROM executions').get().change_reason,'blocked');await backend.processAction(d,{action:'retro.save',plan_id:id,top_improvement:'improve',next_plan_action:'practice'});assert.equal(db.prepare('SELECT estimated_seconds FROM retrospectives').get().estimated_seconds,900);db.close();});
test('21 metrics use task sum, distinct blocked tasks, Seoul calendar, and exclude completed overdue tasks',()=>{const t=[{id:1,status:'done',due_at:'2026-11-30T00:00:00Z',estimated_minutes:10},{id:2,status:'todo',due_at:'2026-12-01T14:59:00Z',estimated_minutes:20},{id:3,status:'doing',due_at:'2026-12-01T15:00:00Z',estimated_minutes:5}];const runs=[{task_id:1,ended_at:'x',duration_seconds:40,change_reason:'a'},{task_id:1,ended_at:'x',duration_seconds:20,change_reason:'b'},{task_id:2,ended_at:null,duration_seconds:null,change_reason:''},{task_id:99,ended_at:'x',duration_seconds:999}];const m=metrics(t,runs,new Date('2026-12-01T15:01:00Z'));assert.equal(m.tasks.length,3);assert.deepEqual(m.done.map(x=>x.id),[1]);assert.deepEqual(m.late.map(x=>x.id),[2]);assert.deepEqual(m.blocked.map(x=>x.id),[1]);assert.equal(m.estimated,2100);assert.equal(m.actual,60);assert.equal(m.deviation,-2040);const z=metrics([],runs);assert.deepEqual([z.estimated,z.actual,z.deviation],[0,0,0]);});
test('22 all seven metric buttons link to evidence area; contract fields documented',()=>{for(const k of ['planned','done','late','blocked','estimated','actual','deviation'])assert.ok(html.includes('data-metric="'+k+'"'));assert.match(ui,/renderMetricEvidence\(b.dataset.metric, true\)/);const c=JSON.parse(read('contracts/pds-schema-v2.json'));assert.ok(c.tables.plans.columns.planned_end);assert.ok(c.tables.plan_revisions.columns.planned_end);assert.ok(c.tables.tasks.columns.tag);});
