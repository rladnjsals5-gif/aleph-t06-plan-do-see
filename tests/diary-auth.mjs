import {DatabaseSync} from "node:sqlite";
import fs from "node:fs";
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {onRequestGet,onRequestPost} from "../functions/api.js";
const sqlite=new DatabaseSync(":memory:");
sqlite.exec(fs.readFileSync(new URL("../schema.sql",import.meta.url),"utf8"));
function prepare(sql,args=[]){
 const q=sqlite.prepare(sql);
 return {bind:(...a)=>prepare(sql,a),first:()=>q.get(...args),all:()=>({results:q.all(...args)}),run:()=>{const v=q.run(...args);return {meta:{changes:v.changes,last_row_id:Number(v.lastInsertRowid)}}}};
}
const DB={prepare,batch:xs=>{sqlite.exec("BEGIN");try{const r=xs.map(x=>x.run());sqlite.exec("COMMIT");return r;}catch(e){sqlite.exec("ROLLBACK");throw e;}}};
const pwd=randomBytes(24).toString("hex");
async function call(opts={}){
 const {action,cookie="",body={},query="view=snapshot",status=200}=opts;
 const headers={"Content-Type":"application/json",Cookie:cookie};
 const request=new Request("https://example.test/api?"+query,action?{method:"POST",headers,body:JSON.stringify({action,...body})}:{headers});
 const response=await (action?onRequestPost:onRequestGet)({env:{DB},request});
 assert.equal(response.status,status,action||query);
 return {value:await response.json(),cookie:response.headers.get("Set-Cookie")?.split(";")[0]};
}
const login=async(name,password=pwd)=>(await call({action:"auth.login",body:{username:name,password}})).cookie;
const post=async(cookie,action,body,status=200)=>(await call({cookie,action,body,status})).value;
const data={title:"연습",planned_start:"2026-12-01T00:00:00Z",planned_end:"2026-12-01T01:00:00Z",estimated_minutes:60,priority:2,done_criteria:"확인"};
for(const name of ["alpha","bravo"])await post("","auth.signup",{username:name,password:pwd},201);
await post("","auth.signup",{username:"alpha",password:pwd},409);
const bad1=await post("","auth.login",{username:"alpha",password:pwd+"x"},401);
const bad2=await post("","auth.login",{username:"unknown",password:pwd+"x"},401);assert.deepEqual(bad1,bad2);
const rows=sqlite.prepare("SELECT * FROM members").all();assert.notEqual(rows[0].verifier,rows[1].verifier);assert(!JSON.stringify(rows).includes(pwd));
const a=await login("alpha"),b=await login("bravo");const records=[];
for(const c of [a,b]){
 const p=await post(c,"plan.create",data);const t=await post(c,"task.create",{plan_id:p.id,title:"할 일",priority:2,estimated_minutes:2});records.push([p.id,t.id]);
}
for(const [i,c] of [a,b].entries()){
 const [other,task]=records[1-i];const own=records[i][0];
 await call({cookie:c,query:"view=plan&id="+other,status:404});
 await post(c,"task.update",{id:task,title:"수정",priority:2,estimated_minutes:2},404);
 await post(c,"task.delete",{id:task},404);
 const d=(await call({cookie:c,query:"view=snapshot&member_id="+rows[1-i].id})).value;
 assert.deepEqual(d.plans.map(p=>p.id),[own]);assert.equal(d.tasks.length,1);assert.equal(d.tasks[0].title,"할 일");
}
await call({status:401});await post(a,"auth.logout",{});await call({cookie:a,status:401});
const fresh=await login("alpha"),second=await login("alpha");
await post(fresh,"auth.password",{password:pwd,next:pwd+"z"});await call({cookie:second,status:401});await call({cookie:fresh,status:401});
const u=await login("alpha",pwd+"z");
const ex=await post(u,"execution.start",{task_id:records[0][1]});await post(u,"execution.finish",{id:ex.id});await post(u,"retro.save",{plan_id:records[0][0],top_improvement:"복습",next_plan_action:"응용"});
await post(u,"study.start",{rule:"시작 전에 할 일을 정한다"});await post(u,"study.day",{note:"모의 기록"});await post(u,"study.day",{note:"중복"},409);await post(u,"study.change",{rule:"하나씩",note:"시험"},409);
let d=(await call({cookie:u,query:"view=export"})).value;assert.equal(d.days[0].value,1);
// Advance only the isolated fixture's date to exercise the five-day sequence.
const today=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
const previous=n=>new Date(Date.now()+32400000-n*86400000).toISOString().slice(0,10);
sqlite.prepare("UPDATE days SET day=? WHERE day=?").run(previous(4),today());
await post(u,"study.day",{note:"테스트 둘째 날"});
await post(u,"study.change",{rule:"한 가지씩 완료",note:"범위를 좁힘"});
await post(u,"study.change",{rule:"추가 변경",note:"거부 확인"},409);
for(const n of [3,2,1]){
 sqlite.prepare("UPDATE days SET day=? WHERE day=?").run(previous(n),today());
 await post(u,"study.day",{note:"격리 검사"});
}
d=(await call({cookie:u})).value;assert.equal(d.days.length,5);
const cp=sqlite.prepare("INSERT INTO plans(title,planned_start,estimated_minutes,done_criteria) VALUES('이관','2026-12-01',2,'확인')").run();
const code=randomBytes(24).toString("hex");sqlite.prepare("INSERT INTO legacy_claim(digest) VALUES(?)").run(createHash("sha256").update(code).digest("hex"));
assert(!(await call({cookie:b})).value.plans.some(p=>p.id===cp.lastInsertRowid));
await post(u,"auth.claim",{code:"a".repeat(48)},409);await post(u,"auth.claim",{code});await post(b,"auth.claim",{code},409);
assert((await call({cookie:u})).value.plans.some(p=>p.id===cp.lastInsertRowid));
await post(u,"auth.delete",{password:pwd+"z"});await call({cookie:u,status:401});assert.equal(sqlite.prepare("SELECT count(*) n FROM days").get().n,0);assert.equal(sqlite.prepare("SELECT count(*) n FROM plans").get().n,1);
console.log("PASS · 가입/로그인/공통 거절/솔트 분리/세션 폐기/양방향 소유권/내보내기/관찰 순서/탈퇴 연쇄 삭제");
