import { authAction, identify, studyAction } from "../lib/account.js";
/* T06 Plan·Do·See — Cloudflare Pages Function. D1 binding name: DB.
   Public coursework demo; all writers can edit shared sample records. */
const json = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers }
});
class InputError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const fail = (message, status = 400) => { throw new InputError(message, status); };
const positiveId = (v, field = "ID") => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) fail(field + "가 올바르지 않습니다.");
  return n;
};
const textField = (v, name, max = 160, allowEmpty = false) => {
  if (typeof v !== "string") fail(name + "을(를) 입력해 주세요.");
  const value = v.trim();
  if ((!allowEmpty && !value) || value.length > max) fail(name + "은(는) " + max + "자 이내여야 합니다.");
  return value;
};
const numberField = (v, name, min, max) => {
  if (v === "" || v === null || v === undefined) fail(name + "을(를) 입력해 주세요.");
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min || n > max) fail(name + "은(는) " + min + "~" + max + " 범위의 정수여야 합니다.");
  return n;
};
const dateField = (v, name, optional = false) => {
  if (optional && (v === "" || v === null || v === undefined)) return null;
  const s = textField(v, name, 42);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) || !Number.isFinite(Date.parse(s))) fail(name + "의 날짜 형식이 올바르지 않습니다.");
  return new Date(s).toISOString();
};
const planData = (body) => {
  const planned_start = dateField(body.planned_start, "계획 시작");
  const planned_end = dateField(body.planned_end, "계획 종료");
  if (Date.parse(planned_end) < Date.parse(planned_start)) fail("계획 종료는 시작보다 빠를 수 없습니다.");
  return {
  title: textField(body.title, "계획 제목", 110),
  planned_start, planned_end,
  estimated_minutes: numberField(body.estimated_minutes, "예상 시간(분)", 1, 10080),
  priority: numberField(body.priority, "우선순위", 1, 3),
  done_criteria: textField(body.done_criteria, "완료 기준", 800)
  };
};
const taskData = (body) => {
  const status = textField(body.status || "todo", "진행 상태", 12);
  if (!["todo", "doing", "done"].includes(status)) fail("진행 상태가 올바르지 않습니다.");
  return {
    title: textField(body.title, "할 일", 110),
    status,
    priority: numberField(body.priority, "우선순위", 1, 3),
    estimated_minutes: numberField(body.estimated_minutes, "예상 시간(분)", 0, 10080),
    due_at: dateField(body.due_at, "마감 일시", true),
    tag: textField(body.tag ?? "", "태그", 100, true)
  };
};
const now = () => new Date().toISOString();
const all = async (db, sql) => (await db.prepare(sql).all()).results || [];
async function snapshot(db, uid) {
  const tables = {
    plans: "SELECT * FROM plans WHERE owner=? ORDER BY id DESC",
    tasks: "SELECT t.* FROM tasks t JOIN plans p ON p.id=t.plan_id WHERE p.owner=? ORDER BY t.id",
    executions: "SELECT e.* FROM executions e JOIN tasks t ON t.id=e.task_id JOIN plans p ON p.id=t.plan_id WHERE p.owner=? ORDER BY e.id",
    revisions: "SELECT r.* FROM plan_revisions r JOIN plans p ON p.id=r.plan_id WHERE p.owner=? ORDER BY r.id",
    retrospectives: "SELECT r.* FROM retrospectives r JOIN plans p ON p.id=r.plan_id WHERE p.owner=? ORDER BY r.id DESC",
    studies: "SELECT * FROM studies WHERE member_id=?",
    days: "SELECT * FROM days WHERE member_id=? ORDER BY day"
  };
  const entries = await Promise.all(Object.entries(tables).map(async ([key,sql]) =>
    [key,(await db.prepare(sql).bind(uid).all()).results]));
  return {...Object.fromEntries(entries),server_time:now()};
}
async function owned(db, uid, kind, id) {
  const sql = {plan:"SELECT id FROM plans WHERE owner=? AND id=?",
    task:"SELECT t.id FROM tasks t JOIN plans p ON p.id=t.plan_id WHERE p.owner=? AND t.id=?",
    run:"SELECT e.id FROM executions e JOIN tasks t ON t.id=e.task_id JOIN plans p ON p.id=t.plan_id WHERE p.owner=? AND e.id=?"};
  if (!await db.prepare(sql[kind]).bind(uid,positiveId(id)).first()) fail("자료를 찾을 수 없습니다.",404);
}
async function processAction(db, body, uid) {
  const targets = {"plan.seed_next":["plan","source_plan_id"],"plan.update":["plan","id"],
    "task.create":["plan","plan_id"],"task.update":["task","id"],"task.delete":["task","id"],
    "execution.start":["task","task_id"],"execution.finish":["run","id"],"retro.save":["plan","plan_id"]};
  const target = Object.hasOwn(targets,body.action) && targets[body.action];
  if (target) await owned(db,uid,target[0],body[target[1]]);
  if (!body || typeof body !== "object" || Array.isArray(body)) fail("요청 데이터가 올바르지 않습니다.");
  const action = body.action, at = now();
  if (action === "plan.create") {
    const v = planData(body);
    const created = await db.prepare("INSERT INTO plans(owner,title,planned_start,planned_end,estimated_minutes,priority,done_criteria,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(uid,v.title, v.planned_start, v.planned_end, v.estimated_minutes, v.priority, v.done_criteria, at, at).run();
    const id = created.meta.last_row_id;
    await db.prepare("INSERT INTO plan_revisions(plan_id,revision_number,title,planned_start,planned_end,estimated_minutes,priority,done_criteria,change_reason,created_at) VALUES(?,0,?,?,?,?,?,?,?,?)")
      .bind(id, v.title, v.planned_start, v.planned_end, v.estimated_minutes, v.priority, v.done_criteria, "최초 계획", at).run();
    return { id, message: "계획과 최초 이력(0차)을 저장했습니다." };
  }
  if (action === "plan.seed_next") {
    const from = positiveId(body.source_plan_id, "이전 계획 ID");
    const old = await db.prepare("SELECT p.estimated_minutes,r.top_improvement,r.next_plan_action FROM retrospectives r JOIN plans p ON p.id=r.plan_id WHERE r.plan_id=?")
      .bind(from).first();
    if (!old) fail("먼저 회고를 저장해야 다음 계획을 생성할 수 있습니다.", 404);
    const title = ("실천: " + old.next_plan_action).slice(0, 110);
    const criteria = ("이전 회고 #" + from + "의 가장 중요한 개선점: " + old.top_improvement + " / 실천: " + old.next_plan_action).slice(0, 800);
    const plannedStart = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const duration = Math.max(1, Math.min(10080, Number(old.estimated_minutes)));
    const plannedEnd = new Date(Date.parse(plannedStart) + duration * 60000).toISOString();
    const result = await db.prepare("INSERT INTO plans(owner,title,planned_start,planned_end,estimated_minutes,priority,done_criteria,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(uid,title, plannedStart, plannedEnd, duration, 2, criteria, at, at).run();
    const id = result.meta.last_row_id;
    await db.prepare("INSERT INTO plan_revisions(plan_id,revision_number,title,planned_start,planned_end,estimated_minutes,priority,done_criteria,change_reason,created_at) VALUES(?,0,?,?,?,?,?,?,?,?)")
      .bind(id, title, plannedStart, plannedEnd, duration, 2, criteria, "회고 #" + from + "의 우선 개선점 반영", at).run();
    return { id, source_plan_id: from, message: "이전 회고의 핵심 개선점을 새 계획에 반영했습니다." };
  }
  if (action === "plan.update") {
    const id = positiveId(body.id), v = planData(body);
    const reason = textField(body.change_reason, "변경 이유", 400);
    const existing = await db.prepare("SELECT id FROM plans WHERE id=?").bind(id).first();
    if (!existing) fail("수정할 계획을 찾지 못했습니다.", 404);
    await db.batch([
      db.prepare("UPDATE plans SET title=?, planned_start=?, planned_end=?, estimated_minutes=?, priority=?, done_criteria=?, updated_at=? WHERE id=?")
        .bind(v.title, v.planned_start, v.planned_end, v.estimated_minutes, v.priority, v.done_criteria, at, id),
      db.prepare("INSERT INTO plan_revisions(plan_id,revision_number,title,planned_start,planned_end,estimated_minutes,priority,done_criteria,change_reason,created_at) VALUES(?,(SELECT COALESCE(MAX(revision_number),0)+1 FROM plan_revisions WHERE plan_id=?),?,?,?,?,?,?,?,?)")
        .bind(id, id, v.title, v.planned_start, v.planned_end, v.estimated_minutes, v.priority, v.done_criteria, reason, at)
    ]);
    return { id, message: "현재 계획과 변경 이력을 함께 저장했습니다." };
  }
  if (action === "task.create") {
    const planId = positiveId(body.plan_id, "계획 ID"), v = taskData(body);
    const exists = await db.prepare("SELECT id FROM plans WHERE id=?").bind(planId).first();
    if (!exists) fail("연결할 계획을 찾지 못했습니다.", 404);
    const result = await db.prepare("INSERT INTO tasks(plan_id,title,status,priority,estimated_minutes,due_at,tag,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(planId, v.title, v.status, v.priority, v.estimated_minutes, v.due_at, v.tag, at, at).run();
    return { id: result.meta.last_row_id, message: "할 일을 등록했습니다." };
  }
  if (action === "task.update") {
    const id = positiveId(body.id), v = taskData(body);
    const old = await db.prepare("SELECT id FROM tasks WHERE id=?").bind(id).first();
    if (!old) fail("할 일을 찾지 못했습니다.", 404);
    await db.prepare("UPDATE tasks SET title=?,status=?,priority=?,estimated_minutes=?,due_at=?,tag=?,updated_at=? WHERE id=?")
      .bind(v.title, v.status, v.priority, v.estimated_minutes, v.due_at, v.tag, at, id).run();
    return { id, message: "할 일을 수정했습니다." };
  }
  if (action === "task.delete") {
    const id = positiveId(body.id);
    const old = await db.prepare("SELECT id FROM tasks WHERE id=?").bind(id).first();
    if (!old) fail("할 일을 찾지 못했습니다.", 404);
    const related = await db.prepare("SELECT id FROM executions WHERE task_id=? LIMIT 1").bind(id).first();
    if (related) fail("실행 기록이 있는 할 일은 기록 보존을 위해 삭제할 수 없습니다.", 409);
    await db.prepare("DELETE FROM tasks WHERE id=?").bind(id).run();
    return { id, message: "할 일을 삭제했습니다." };
  }
  if (action === "execution.start") {
    const taskId = positiveId(body.task_id, "할 일 ID");
    const task = await db.prepare("SELECT id FROM tasks WHERE id=?").bind(taskId).first();
    if (!task) fail("할 일을 찾지 못했습니다.", 404);
    const existing = await db.prepare("SELECT id FROM executions WHERE task_id=? AND ended_at IS NULL LIMIT 1").bind(taskId).first();
    if (existing) return { id: existing.id, message: "이미 진행 중인 실행이 있습니다.", reused: true };
    const result = await db.prepare("INSERT INTO executions(task_id,started_at,change_reason,created_at) VALUES(?,?,?,?)")
      .bind(taskId, at, "", at).run();
    await db.prepare("UPDATE tasks SET status='doing', updated_at=? WHERE id=?").bind(at, taskId).run();
    return { id: result.meta.last_row_id, message: "실행을 시작했습니다. 서버 시각을 저장했습니다." };
  }
  if (action === "execution.finish") {
    const id = positiveId(body.id, "실행 ID");
    const row = await db.prepare("SELECT id,task_id,started_at,ended_at,duration_seconds FROM executions WHERE id=?").bind(id).first();
    if (!row) fail("실행 기록을 찾지 못했습니다.", 404);
    if (row.ended_at !== null) return { id, duration_seconds: row.duration_seconds, reused: true, message: "이미 종료된 실행입니다. 중복 저장하지 않았습니다." };
    const reason = textField(body.change_reason || "", "실행 변경 이유", 500, true);
    const seconds = Math.max(0, Math.floor((Date.parse(at) - Date.parse(row.started_at)) / 1000));
    await db.batch([
      db.prepare("UPDATE executions SET ended_at=?,duration_seconds=?,change_reason=?,finish_token=? WHERE id=? AND ended_at IS NULL")
        .bind(at, seconds, reason, "finish:" + id, id),
      db.prepare("UPDATE tasks SET status='done',updated_at=? WHERE id=?").bind(at, row.task_id)
    ]);
    return { id, duration_seconds: seconds, message: "실제 종료 시각과 소요 시간을 저장했습니다." };
  }
  if (action === "retro.save") {
    const planId = positiveId(body.plan_id, "계획 ID");
    const well = textField(body.went_well || "", "잘한 점", 900, true);
    const problem = textField(body.problem || "", "문제점", 900, true);
    const improvement = textField(body.top_improvement, "가장 중요한 개선점", 500);
    const next = textField(body.next_plan_action, "다음 계획에 반영할 행동", 500);
    const plan = await db.prepare("SELECT estimated_minutes FROM plans WHERE id=?").bind(planId).first();
    if (!plan) fail("계획을 찾지 못했습니다.", 404);
    const aggregate = await db.prepare("SELECT COALESCE(SUM(e.duration_seconds),0) AS actual_seconds,COUNT(*) AS runs FROM executions e JOIN tasks t ON t.id=e.task_id WHERE t.plan_id=? AND e.ended_at IS NOT NULL")
      .bind(planId).first();
    if (!aggregate || aggregate.runs < 1) fail("회고 전에 완료된 실행 기록이 최소 1건 있어야 합니다.");
    const taskAggregate = await db.prepare("SELECT COALESCE(SUM(estimated_minutes),0) AS estimated_minutes FROM tasks WHERE plan_id=?").bind(planId).first();
    const estimatedSeconds = Number(taskAggregate.estimated_minutes) * 60;
    const actualSeconds = Number(aggregate.actual_seconds);
    const deviation = actualSeconds - estimatedSeconds;
    await db.prepare("INSERT INTO retrospectives(plan_id,estimated_seconds,actual_seconds,deviation_seconds,went_well,problem,top_improvement,next_plan_action,created_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(plan_id) DO UPDATE SET estimated_seconds=excluded.estimated_seconds,actual_seconds=excluded.actual_seconds,deviation_seconds=excluded.deviation_seconds,went_well=excluded.went_well,problem=excluded.problem,top_improvement=excluded.top_improvement,next_plan_action=excluded.next_plan_action,created_at=excluded.created_at")
      .bind(planId, estimatedSeconds, actualSeconds, deviation, well, problem, improvement, next, at).run();
    return { plan_id: planId, estimated_seconds: estimatedSeconds, actual_seconds: actualSeconds, deviation_seconds: deviation, message: "회고를 저장하고 예상·실제 시간 차이를 계산했습니다." };
  }
  fail("지원하지 않는 작업입니다.", 400);
}
async function handle(context, method) {
  try {
    const db = context.env.DB;
    if (!db) return json({ error: "D1 데이터베이스 연결이 필요합니다. Pages 설정에서 DB 바인딩을 추가하세요." }, 503);
    const identity = await identify(db,context.request);
    if (method === "GET") {
      const url = new URL(context.request.url);
      const view = url.searchParams.get("view") || "snapshot";
      if (!identity) return json({error:"로그인이 필요합니다."},401);
      if (view === "me") return json({username:identity.username});
      if (view === "plan") {const id=url.searchParams.get("id"); await owned(db,identity.id,"plan",id); return json(await db.prepare("SELECT * FROM plans WHERE id=? AND owner=?").bind(Number(id),identity.id).first());}
      if (view === "health") {
        const row = await db.prepare("SELECT COUNT(*) AS count FROM plans WHERE owner=?").bind(identity.id).first();
        return json({ ok: true, database: "D1", plans: row.count, checked_at: now() });
      }
      if (view === "snapshot" || view === "export") {
        const data = await snapshot(db,identity.id);
        return json(data, 200, view === "export" ? { "Content-Disposition": 'attachment; filename="t07-my-diary.json"' } : {});
      }
      return json({ error: "지원하지 않는 조회입니다." }, 400);
    }
    const request = context.request;
    const origin = request.headers.get("Origin");
    if (origin && origin !== new URL(request.url).origin) return json({ error: "다른 사이트에서 보낸 요청을 허용하지 않습니다." }, 403);
    if (!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") || "")) return json({ error: "JSON 요청만 허용합니다." }, 415);
    const source = await request.text();
    if (source.length > 16000) return json({ error: "요청 데이터가 너무 큽니다." }, 413);
    let body;
    try { body = JSON.parse(source); } catch (_) { return json({ error: "JSON을 해석할 수 없습니다." }, 400); }
    if (!body || typeof body.action !== "string") fail("요청을 확인하세요.");
    if (body.action.startsWith("auth.")) {
      const result = await authAction(db,body,identity,request);
      return json(result.data,result.status || 200,result.cookie ? {"Set-Cookie":result.cookie} : {});
    }
    if (!identity) return json({error:"로그인이 필요합니다."},401);
    if (body.action.startsWith("study.")) return json(await studyAction(db,body,identity.id));
    return json({ ok: true, ...(await processAction(db, body, identity.id)) });
  } catch (err) {
    if (err instanceof InputError || err.name === "AccountError") return json({ error: err.message }, err.status);
    console.error("T06 API failure", err && err.message);
    return json({ error: "데이터 처리에 실패했습니다. D1 테이블 및 연결 설정을 확인하세요." }, 500);
  }
}
export async function onRequestGet(context) { return handle(context, "GET"); }
export async function onRequestPost(context) { return handle(context, "POST"); }
