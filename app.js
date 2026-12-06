/* T06 Plan·Do·See — public educational diary UI.
   Never use innerHTML with user data. All writes go to Cloudflare D1 via /api. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);

  let state = { plans: [], revisions: [], tasks: [], executions: [], retrospectives: [] };
  let selectedPlan = null, planEditMode = false, editingTaskId = null, saving = false, toastTimeout = null;
  const item = (tag, className, contents) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (contents !== undefined) n.textContent = String(contents);
    return n;
  };
  const field = id => $(id).value;
  const priority = num => ({ 1: "높음", 2: "보통", 3: "낮음" })[num] || "기타";
  const taskStatus = name => ({ todo: "할 일", doing: "진행 중", done: "완료" })[name] || name;
  const d = (text) => {
    if (!text) return null;
    const t = String(text);
    const str = /^\d{4}-\d{2}-\d{2} \d\d:\d\d:\d\d$/.test(t) ? t.replace(" ", "T") + "Z" : t;
    const date = new Date(str);
    return Number.isFinite(date.getTime()) ? date : null;
  };
  const dateLabel = text => {
    const x = d(text);
    return x ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(x) : "—";
  };
  const fullDateLabel = text => {
    const x = d(text);
    return x ? new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(x) : "—";
  };
  const dateInput = iso => {
    const date = iso ? d(iso) : new Date();
    if (!date) return "";
    const local = new Date(date.getTime() + 9 * 3600000);
    return local.toISOString().slice(0, 16);
  };
  const isoFromInput = id => {
    const date = new Date(field(id) + "+09:00");
    return Number.isFinite(date.getTime()) ? date.toISOString() : "";
  };
  function secondsLabel(value, showZero = true) {
    const sec = Math.floor(Math.abs(Number(value) || 0));
    if (sec < 60) return showZero ? sec + "초" : "1분 미만";
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + "시간 " : "") + (m ? m + "분 " : "") + (s ? s + "초" : "");
  }
  function toast(message, bad = false) {
    const n = $("toast");
    n.textContent = message;
    n.className = "toast show" + (bad ? " fail" : "");
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => { n.className = "toast"; }, 4300);
  }
  function setDbStatus(label, type) {
    $("dbChip").textContent = label;
    $("dbChip").className = "db-chip" + (type ? " " + type : "");
  }
  async function getData() {
    const res = await fetch("/api?view=snapshot", { cache: "no-store", credentials: "same-origin" });
    if (res.status === 401) { location.replace("/"); throw new Error("로그인이 필요합니다."); }
    let data;
    try { data = await res.json(); } catch (_) { throw new Error("서버가 JSON으로 응답하지 않았습니다. Pages Functions 배포 설정을 확인하세요."); }
    if (!res.ok) throw new Error(data.error || "D1 조회 오류");
    if (!["plans", "tasks", "revisions", "executions", "retrospectives"].every(key => Array.isArray(data?.[key]))) throw new Error("데이터베이스 응답 형식이 올바르지 않습니다.");
    return data;
  }
  let hasSnapshot = false;
  let latestRequest = 0;
  async function refresh() {
    const request = ++latestRequest;
    setDbStatus("● 데이터 조회 중", "loading");
    try {
      const snapshot = await getData();
      if (request !== latestRequest) return false;
      state = snapshot;
      hasSnapshot = true;
      if (!state.plans.some(p => p.id === selectedPlan)) {
        selectedPlan = state.plans[0]?.id ?? null;
        planEditMode = Boolean(selectedPlan);
        editingTaskId = null;
      }
      render();
      setDbStatus("● D1 연결 정상", "");
      return true;
    } catch (err) {
      if (request !== latestRequest) return false;
      setDbStatus(hasSnapshot ? "● 재조회 실패 · 이전 기록 표시 중" : "● 기록 조회 실패", "error");
      toast(err.message || "데이터를 불러오지 못했습니다.", true);
      return false;
    }
  }
  async function mutate(body, done) {
    if (saving) return;
    saving = true;
    try {
      const res = await fetch("/api", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "서버 저장 실패");
      if (done) done(payload);
      const updated = await refresh();
      toast(updated ? (payload.message || "저장했습니다.") : "저장했습니다. 최신 목록을 보려면 새로고침을 눌러 주세요.", !updated);
      return payload;
    } catch (err) {
      toast(err.message || "데이터를 저장하지 못했습니다.", true);
      return null;
    } finally { saving = false; }
  }
  const currentPlan = () => state.plans.find(p => p.id === selectedPlan) || null;
  const currentTasks = () => state.tasks.filter(t => t.plan_id === selectedPlan);
  const currentRuns = () => state.executions.filter(e => state.tasks.some(t => t.id === e.task_id && t.plan_id === selectedPlan));
  const currentRetro = () => state.retrospectives.find(r => r.plan_id === selectedPlan) || null;

  function resetPlanForm() {
    planEditMode = false;
    $("planForm").reset();
    $("planStart").value = dateInput();
    $("planEnd").value = dateInput(new Date(Date.now() + 60 * 60000).toISOString());
    $("planPriority").value = "2";
    $("planEstimated").value = "60";
    $("planReason").value = "";
    $("savePlanButton").textContent = "+ 새 계획 저장";
    $("planHint").textContent = "처음 저장하면 수정 이력 0차가 생성됩니다.";
    $("selectedPlanLabel").textContent = "새로운 계획을 작성하는 중입니다.";
  }
  function fillPlanForm() {
    const p = currentPlan();
    if (!p) { resetPlanForm(); return; }
    planEditMode = true;
    $("planTitle").value = p.title;
    $("planStart").value = dateInput(p.planned_start);
    $("planEnd").value = p.planned_end ? dateInput(p.planned_end) : "";
    $("planEstimated").value = p.estimated_minutes;
    $("planPriority").value = String(p.priority);
    $("planCriteria").value = p.done_criteria;
    $("planReason").value = "";
    $("savePlanButton").textContent = "계획 수정 및 이력 저장";
    $("planHint").textContent = "수정하면 1차, 2차…로 이전 내용이 남습니다. 변경 이유를 입력하세요.";
    $("selectedPlanLabel").textContent = "선택된 계획 #" + p.id + " · " + p.title;
  }
  function setPlan(id) {
    selectedPlan = id;
    editingTaskId = null;
    resetTaskForm();
    fillPlanForm();
    render();
    document.querySelector("#plan").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function renderOverview() {
    const plan = currentPlan();
    const tasks = currentTasks(), runs = currentRuns();
    const running = runs.filter(r => r.ended_at === null).length;
    const completed = runs.filter(r => r.ended_at !== null);
    const welcome = document.querySelector(".welcome");
    welcome.querySelector("h2").textContent = plan ? plan.title : "첫 학습 계획을 세워 보세요";
    const duration = completed.reduce((sum, run) => sum + Number(run.duration_seconds || 0), 0);
    welcome.querySelector(":scope > p:not(.eyebrow)").textContent = plan
      ? "선택한 계획 · 할 일 " + tasks.length + "개 · 완료한 공부 " + secondsLabel(duration) + (running ? " · 지금 실행 중 " + running + "건" : "")
      : "공부할 내용과 완료 기준을 정하면 시간을 기록하고 회고를 남길 수 있습니다.";
    const next = welcome.querySelector(".quick-actions a:last-child");
    const step = !plan ? ["#plan", "첫 계획 작성"] : !tasks.length ? ["#tasks", "첫 할 일 등록"] : running ? ["#execution", "진행 중인 공부 보기"] : !completed.length ? ["#execution", "공부 시작"] : ["#reflection", currentRetro() ? "저장한 회고 보기" : "공부 회고 작성"];
    next.href = step[0];
    next.textContent = step[1];
    $("kpiPlans").textContent = state.plans.length;
    $("kpiDone").textContent = state.tasks.filter(t => t.status === "done").length;
    $("kpiExecutions").textContent = state.executions.filter(e => e.ended_at !== null).length;
    $("kpiRetros").textContent = state.retrospectives.length;
  }
  function renderPlans() {
    const container = $("planList");
    container.replaceChildren();
    if (!state.plans.length) { container.append(item("div", "empty", "계획이 없습니다. 아래 폼에서 첫 계획을 작성하세요.")); return; }
    for (const p of state.plans) {
      const button = item("button", "plan-pill" + (p.id === selectedPlan ? " current" : ""), "#" + p.id + " " + p.title);
      button.type = "button";
      button.setAttribute("aria-pressed", String(p.id === selectedPlan));
      button.title = p.title;
      button.addEventListener("click", () => setPlan(p.id));
      container.append(button);
    }
  }
  function resetTaskForm() {
    editingTaskId = null;
    $("taskForm").reset();
    $("taskPriority").value = "2";
    $("taskStatus").value = "todo";
    $("taskEstimated").value = "30";
    $("saveTaskButton").textContent = "+ 할 일 추가";
    $("cancelTaskEdit").classList.add("hidden");
  }
  function editTask(id) {
    const task = state.tasks.find(t => t.id === id);
    if (!task) return;
    editingTaskId = id;
    $("taskTitle").value = task.title;
    $("taskStatus").value = task.status;
    $("taskPriority").value = String(task.priority);
    $("taskEstimated").value = task.estimated_minutes;
    $("taskDue").value = task.due_at ? dateInput(task.due_at) : "";
    $("taskTag").value = task.tag || "";
    $("saveTaskButton").textContent = "할 일 수정";
    $("cancelTaskEdit").classList.remove("hidden");
    $("taskTitle").focus();
  }
  function renderTasks() {
    const all = currentTasks(), box = $("taskList");
    $("taskCount").textContent = all.length + "개";
    box.replaceChildren();
    if (!currentPlan()) { box.append(item("div", "empty", "먼저 계획을 저장하세요.")); return; }
    const query = field("taskSearch").trim().toLocaleLowerCase("ko");
    const filter = field("taskFilter"), sortBy = field("taskSort");
    const list = all.filter(t => (!query || (t.title + " " + (t.tag || "")).toLocaleLowerCase("ko").includes(query)) && (filter === "all" || t.status === filter));
    const comparator = (a, b) => {
      let value = 0;
      if (sortBy === "priority") value = a.priority - b.priority;
      if (sortBy === "due") value = String(a.due_at || "9999").localeCompare(String(b.due_at || "9999"));
      if (sortBy === "created") value = String(b.created_at).localeCompare(String(a.created_at));
      if (sortBy === "title") value = a.title.localeCompare(b.title, "ko");
      return value || a.id - b.id; // deterministic tie breaker
    };
    list.sort(comparator);
    if (!list.length) { box.append(item("div", "empty", "검색 조건에 맞는 할 일이 없습니다.")); return; }
    for (const t of list) {
      const card = item("article", "task-card");
      const meta = item("div", "task-meta");
      meta.append(item("span", "status-tag " + t.status, taskStatus(t.status)));
      meta.append(item("strong", "", t.title));
      meta.append(item("small", "", "#" + t.id + " · " + priority(t.priority) + " 우선순위 · " + t.estimated_minutes + "분" + (t.due_at ? " · 마감 " + dateLabel(t.due_at) : "") + (t.tag ? " · 태그: " + t.tag : "")));
      const controls = item("div", "task-row-controls");
      const change = item("button", "small-button", "수정");
      change.type = "button"; change.addEventListener("click", () => editTask(t.id));
      const remove = item("button", "small-button delete", "삭제");
      remove.type = "button"; remove.addEventListener("click", async () => {
        if (!window.confirm("이 할 일을 삭제할까요? 실행 기록이 있으면 삭제되지 않습니다.")) return;
        await mutate({ action: "task.delete", id: t.id }, () => { if (editingTaskId === t.id) resetTaskForm(); });
      });
      controls.append(change, remove);
      card.append(meta, controls); box.append(card);
    }
  }
  function renderRuns() {
    const tasks = currentTasks();
    const runBox = $("runTasks"), history = $("runHistory");
    const runs = currentRuns();
    $("runCount").textContent = runs.filter(r => r.ended_at !== null).length + "건 완료";
    runBox.replaceChildren(); history.replaceChildren();
    if (!tasks.length) runBox.append(item("div", "empty", "할 일을 먼저 등록하세요."));
    for (const t of tasks) {
      const ongoing = runs.find(r => r.task_id === t.id && r.ended_at === null);
      const row = item("div", "run-row");
      const desc = item("div");
      desc.append(item("strong", "", t.title));
      desc.append(item("p", "", ongoing ? "진행 중 · " + fullDateLabel(ongoing.started_at) + " 시작" : "준비됨 · 시작 버튼을 누르면 실제 시각을 기록합니다."));
      const button = item("button", "button " + (ongoing ? "button-primary" : "button-outline"), ongoing ? "■ 실행 종료" : "▷ 실행 시작");
      button.type = "button";
      button.addEventListener("click", async () => {
        if (ongoing) {
          const result = await mutate({ action: "execution.finish", id: ongoing.id, change_reason: field("runReason") });
          if (result) $("runReason").value = "";
        } else await mutate({ action: "execution.start", task_id: t.id });
      });
      row.append(desc, button); runBox.append(row);
    }
    const ordered = runs.slice().sort((a, b) => b.id - a.id);
    if (!ordered.length) history.append(item("div", "empty", "실행 이력이 없습니다."));
    for (const r of ordered) {
      const task = state.tasks.find(t => t.id === r.task_id);
      const row = item("div", "run-history-item");
      const title = item("strong", "", (task?.title || "삭제된 할 일") + " · 실행 #" + r.id);
      row.append(title);
      if (r.ended_at !== null) row.append(item("span", "duration", secondsLabel(r.duration_seconds)));
      else row.append(item("span", "running-flag", " · 실행 중"));
      row.append(item("small", "", "시작: " + fullDateLabel(r.started_at) + " / 종료: " + (r.ended_at ? fullDateLabel(r.ended_at) : "진행 중")));
      if (r.change_reason) row.append(item("small", "", "변경 사유: " + r.change_reason));
      history.append(row);
    }
  }
  function renderRevision() {
    const list = state.revisions.filter(r => r.plan_id === selectedPlan).slice().sort((a, b) => b.revision_number - a.revision_number);
    const box = $("revisionList");
    $("revisionCount").textContent = Math.max(0, list.length - 1) + "회 수정";
    box.replaceChildren();
    if (!list.length) { box.append(item("div", "empty", "저장된 수정 이력이 없습니다.")); return; }
    for (const r of list) {
      const e = item("div", "revision-item");
      e.append(item("strong", "", r.revision_number + "차 · " + r.title));
      e.append(item("small", "", fullDateLabel(r.created_at) + " · " + r.estimated_minutes + "분 · 우선순위 " + priority(r.priority)));
      e.append(item("p", "", "완료 기준: " + r.done_criteria));
      e.append(item("p", "", "변경 사유: " + r.change_reason));
      e.append(item("small", "", "계획 시작: " + fullDateLabel(r.planned_start) + " / 종료: " + (r.planned_end ? fullDateLabel(r.planned_end) : "미기록(기존 이력)")));
      box.append(e);
    }
  }
  function seoulDay(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
    const get = k => parts.find(p => p.type === k)?.value;
    return get("year") + "-" + get("month") + "-" + get("day");
  }
  function calculateMetrics(tasks, allRuns, now = new Date()) {
    const ids = new Set(tasks.map(t => t.id));
    const related = allRuns.filter(r => ids.has(r.task_id));
    const runs = related.filter(r => r.ended_at !== null);
    const done = tasks.filter(t => t.status === "done");
    const late = tasks.filter(t => t.status !== "done" && t.due_at && seoulDay(t.due_at) < seoulDay(now));
    const blocked = tasks.filter(t => related.some(r => r.task_id === t.id && String(r.change_reason || "").trim()));
    const estimated = tasks.reduce((sum,t) => sum + Number(t.estimated_minutes || 0) * 60, 0);
    const actual = runs.reduce((sum,r) => sum + Number(r.duration_seconds || 0), 0);
    return {tasks, runs, related, done, late, blocked, estimated, actual, deviation:actual-estimated};
  }
  let activeMetric = null;
  function renderMetricEvidence(key, focus = false) {
    const m = calculateMetrics(currentTasks(), currentRuns());
    const names = {planned:"계획 수",done:"완료 수",late:"지연 수",blocked:"막힘 수",estimated:"예상 시간",actual:"실제 시간",deviation:"시간 차이"};
    if (!names[key]) return;
    activeMetric = key;
    $("retroEvidenceTitle").textContent = names[key] + "의 근거 기록";
    const box = $("retroEvidenceList"); box.replaceChildren();
    const ts = key === "done" ? m.done : key === "late" ? m.late : key === "blocked" ? m.blocked : key === "actual" ? m.tasks.filter(t => m.runs.some(r => r.task_id === t.id)) : m.tasks;
    if (!ts.length) box.append(item("p","empty","해당하는 기록이 없습니다."));
    for (const t of ts) {
      const row = item("div","metric-record");
      row.append(item("strong","","#" + t.id + " " + t.title));
      row.append(item("small","",taskStatus(t.status) + " · 예상 " + t.estimated_minutes + "분" + (t.due_at ? " · 마감 " + fullDateLabel(t.due_at) : "")));
      if (["actual","deviation","blocked"].includes(key)) for (const r of (key === "blocked" ? m.related.filter(r => String(r.change_reason || "").trim()) : m.runs).filter(r => r.task_id === t.id)) {
        row.append(item("small","","실행 #" + r.id + " · " + fullDateLabel(r.started_at) + " ~ " + (r.ended_at ? fullDateLabel(r.ended_at) : "진행 중") + " · " + secondsLabel(r.duration_seconds) + (r.change_reason ? " · 막힘: " + r.change_reason : "")));
      }
      box.append(row);
    }
    if (focus) { $("retroEvidence").scrollIntoView({block:"nearest"}); $("retroEvidence").focus({preventScroll:true}); }
  }
  function renderRetro() {
    const p = currentPlan(), metrics = calculateMetrics(currentTasks(), currentRuns());
    const {runs,estimated,actual,deviation} = metrics;
    $("retroPlanned").textContent = metrics.tasks.length;
    $("retroDone").textContent = metrics.done.length;
    $("retroLate").textContent = metrics.late.length;
    $("retroBlocked").textContent = metrics.blocked.length;
    if (activeMetric) renderMetricEvidence(activeMetric);
    $("retroEstimated").textContent = secondsLabel(estimated);
    $("retroActual").textContent = secondsLabel(actual);
    $("retroDeviation").textContent = (deviation > 0 ? "+" : deviation < 0 ? "−" : "") + secondsLabel(deviation);
    $("retroDeviation").className = deviation > 0 ? "over" : deviation < 0 ? "under" : "";
    $("retroTip").textContent = p ? runs.length ? "완료된 실행 " + runs.length + "건의 서버 기록을 합산했습니다. 초 단위로 비교한 뒤 화면에 읽기 쉽게 표시합니다." : "회고를 저장하려면 실행을 최소 1건 완료하세요." : "계획을 선택하세요.";
    const retro = currentRetro();
    $("retroWell").value = retro?.went_well || "";
    $("retroProblem").value = retro?.problem || "";
    $("retroImprovement").value = retro?.top_improvement || "";
    $("retroNext").value = retro?.next_plan_action || "";
    $("saveRetroButton").disabled = !p || !runs.length;
    $("seedNextPlan").disabled = !retro;
  }
  function render() {
    renderOverview();renderPlans();renderTasks();renderRuns();renderRevision();renderRetro();
    if (planEditMode && currentPlan()) fillPlanForm();
    else if (!planEditMode) $("selectedPlanLabel").textContent = "새 계획을 작성하는 중입니다. 현재 할 일과 회고는 선택된 계획을 기준으로 표시됩니다.";
  }
  function wire() {
    for (const input of document.querySelectorAll('input[type="datetime-local"]')) {
      document.querySelector('label[for="' + input.id + '"]').append(" · 한국시간");
    }
    const selectNav = () => {
      const target = location.hash || "#overview";
      for (const link of document.querySelectorAll(".side-nav a")) {
        const active = link.hash === target || (target === "#top" && link.hash === "#overview");
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    };
    window.addEventListener("hashchange", selectNav);
    selectNav();
    for (const b of document.querySelectorAll("[data-metric]")) b.addEventListener("click", () => renderMetricEvidence(b.dataset.metric, true));
    $("newPlanButton").addEventListener("click", () => { resetPlanForm(); $("planTitle").focus(); });
    $("reloadData").addEventListener("click", async () => { const ok = await refresh(); if (ok) toast("D1에서 최신 데이터를 다시 불러왔습니다."); });
    $("planForm").addEventListener("submit", async event => {
      event.preventDefault();
      if (!$("planForm").reportValidity()) return;
      const body = { action: planEditMode ? "plan.update" : "plan.create",
        title: field("planTitle"), planned_start: isoFromInput("planStart"), planned_end: isoFromInput("planEnd"),
        estimated_minutes: Number(field("planEstimated")), priority: Number(field("planPriority")),
        done_criteria: field("planCriteria") };
      if (planEditMode) {
        if (!field("planReason").trim()) { toast("기존 계획 수정 시 변경 이유가 필요합니다.", true); $("planReason").focus(); return; }
        body.id = selectedPlan; body.change_reason = field("planReason");
      }
      await mutate(body, payload => { selectedPlan = payload.id; planEditMode = true; });
    });
    $("taskForm").addEventListener("submit", async event => {
      event.preventDefault();
      if (!$("taskForm").reportValidity()) return;
      if (!currentPlan()) { toast("먼저 계획을 만들어 주세요.", true); return; }
      const body = { action: editingTaskId ? "task.update" : "task.create", title: field("taskTitle"),
        status: field("taskStatus"), priority: Number(field("taskPriority")), estimated_minutes: Number(field("taskEstimated")),
        due_at: field("taskDue") ? isoFromInput("taskDue") : null, tag: field("taskTag") };
      if (editingTaskId) body.id = editingTaskId;
      else body.plan_id = selectedPlan;
      const result = await mutate(body, () => resetTaskForm());
      if (!result) return;
    });
    $("cancelTaskEdit").addEventListener("click", resetTaskForm);
    for (const id of ["taskSearch", "taskFilter", "taskSort"]) $(id).addEventListener(id === "taskSearch" ? "input" : "change", renderTasks);
    $("retroForm").addEventListener("submit", async event => {
      event.preventDefault();
      if (!$("retroForm").reportValidity()) return;
      if (!currentPlan()) { toast("계획을 선택해 주세요.", true); return; }
      await mutate({ action: "retro.save", plan_id: selectedPlan, went_well: field("retroWell"),
        problem: field("retroProblem"), top_improvement: field("retroImprovement"), next_plan_action: field("retroNext") });
    });
    $("seedNextPlan").addEventListener("click", async () => {
      if (!currentRetro()) { toast("먼저 회고를 저장해 주세요.", true); return; }
      if (!window.confirm("저장한 회고의 우선 개선점을 바탕으로 다음 계획을 생성할까요?")) return;
      await mutate({ action: "plan.seed_next", source_plan_id: selectedPlan }, payload => {
        selectedPlan = payload.id; planEditMode = true; editingTaskId = null; resetTaskForm();
      });
    });
    $("planStart").value = dateInput();
    $("planEnd").value = dateInput(new Date(Date.now() + 60 * 60000).toISOString());
  }
  wire();
  refresh().then(() => { if (!planEditMode) resetPlanForm(); });
})();
