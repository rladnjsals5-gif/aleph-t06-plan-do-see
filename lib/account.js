const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,"0")).join("");
const random = count => hex(crypto.getRandomValues(new Uint8Array(count)));
const digest = async text => hex(await crypto.subtle.digest("SHA-256",encoder.encode(text)));
function reject(message,status=400){throw Object.assign(new Error(message),{name:"AccountError",status});}
async function derive(password,salt){
  const key=await crypto.subtle.importKey("raw",encoder.encode(password),"PBKDF2",false,["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",iterations:100000,salt:encoder.encode(salt)},key,256));
}
function equals(a,b){let diff=a.length^b.length;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
const cookie=(value,seconds)=>"__Host-diary="+value+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+seconds;
export async function identify(db,request){
  const token=(request.headers.get("cookie")||"").match(/(?:^|;\s*)__Host-diary=([0-9a-f]{64})(?:;|$)/)?.[1];
  if(!token)return null;
  return db.prepare("SELECT m.id,m.username,s.digest FROM sessions s JOIN members m ON m.id=s.member_id WHERE s.digest=? AND s.expires>?").bind(await digest(token),Date.now()).first();
}
function password(value){if(typeof value!=="string"||value.length<12||value.length>128)reject("비밀번호는 12~128자로 입력하세요.");return value;}
export async function authAction(db,b,user){
  const action=b.action;
  if(action==="auth.logout"){if(user)await db.prepare("DELETE FROM sessions WHERE digest=?").bind(user.digest).run();return {data:{ok:true},cookie:cookie("",0)};}
  if(action==="auth.claim"){
    if(!user)reject("로그인이 필요합니다.",401);
    if(typeof b.code!=="string"||!/^[a-f0-9]{48}$/.test(b.code))reject("이관 코드를 확인하세요.",400);
    const key=await digest(b.code);
    const [update]=await db.batch([
      db.prepare("UPDATE plans SET owner=? WHERE owner IS NULL AND EXISTS(SELECT 1 FROM legacy_claim WHERE digest=? AND used=0)").bind(user.id,key),
      db.prepare("UPDATE legacy_claim SET claimed_by=?,used=1 WHERE digest=? AND used=0").bind(user.id,key)
    ]);
    if(!update.meta.changes)reject("사용할 수 없는 이관 코드입니다.",409);
    return {data:{ok:true}};
  }
  const pw=password(b.password);
  if(action==="auth.signup"||action==="auth.login"){
    const name=String(b.username||"").trim().toLowerCase();
    if(!/^[a-z0-9_]{4,32}$/.test(name))reject("아이디는 영문 소문자·숫자·밑줄 4~32자입니다.");
    if(action==="auth.signup"){
      const salt=random(16), verifier=await derive(pw,salt);
      const res=await db.prepare("INSERT INTO members(username,salt,verifier) VALUES(?,?,?) ON CONFLICT(username) DO NOTHING").bind(name,salt,verifier).run();
      if(!res.meta.changes)reject("이 아이디로 가입할 수 없습니다.",409);
      return {data:{ok:true},status:201};
    }
    const m=await db.prepare("SELECT * FROM members WHERE username=?").bind(name).first();
    const hash=await derive(pw,m?.salt||"0".repeat(32));
    if(!equals(hash,m?.verifier||"0".repeat(64))||!m)reject("아이디 또는 비밀번호를 확인하세요.",401);
    const token=random(32);
    const result=await db.prepare("INSERT INTO sessions(digest,member_id,expires) SELECT ?,id,? FROM members WHERE id=? AND verifier=?").bind(await digest(token),Date.now()+28800000,m.id,hash).run();
    if(!result.meta.changes)reject("다시 로그인하세요.",401);
    return {data:{ok:true},cookie:cookie(token,28800)};
  }
  if(!user)reject("로그인이 필요합니다.",401);
  const m=await db.prepare("SELECT salt,verifier FROM members WHERE id=?").bind(user.id).first();
  if(!m||!equals(await derive(pw,m.salt),m.verifier))reject("현재 비밀번호를 확인하세요.",403);
  if(action==="auth.delete")await db.prepare("DELETE FROM members WHERE id=?").bind(user.id).run();
  else if(action==="auth.password"){
    const salt=random(16), next=await derive(password(b.next),salt);
    await db.batch([db.prepare("UPDATE members SET salt=?,verifier=? WHERE id=?").bind(salt,next,user.id),db.prepare("DELETE FROM sessions WHERE member_id=?").bind(user.id)]);
  } else reject("지원하지 않는 요청입니다.");
  return {data:{ok:true},cookie:cookie("",0)};
}
export async function studyAction(db,b,uid){
  const note=String(b.note||"").trim(), rule=String(b.rule||"").trim();
  if(note.length>500||rule.length>500)reject("500자 이내로 입력하세요.");
  const at=new Date().toISOString(), day=new Date(Date.parse(at)+32400000).toISOString().slice(0,10);
  let statement;
  if(b.action==="study.start"&&rule)statement=db.prepare("INSERT OR IGNORE INTO studies(member_id,rule) VALUES(?,?)").bind(uid,rule);
  else if(b.action==="study.change"&&note&&rule)statement=db.prepare("UPDATE studies SET changed_rule=?,reason=?,changed_at=? WHERE member_id=? AND changed_rule IS NULL AND rule<>? AND (SELECT count(*) FROM days WHERE member_id=?)=2").bind(rule,note,at,uid,rule,uid);
  else if(b.action==="study.day"&&note)statement=db.prepare(`INSERT OR IGNORE INTO days(member_id,day,value,note,recorded_at)
    SELECT ?,?,(SELECT count(*) FROM tasks t JOIN plans p ON p.id=t.plan_id WHERE p.owner=? AND EXISTS
    (SELECT 1 FROM executions e WHERE e.task_id=t.id AND date(e.ended_at,'+9 hours')=?)),?,?
    FROM studies WHERE member_id=? AND ((SELECT count(*) FROM days WHERE member_id=?)<2 OR changed_rule IS NOT NULL)
    AND (SELECT count(*) FROM days WHERE member_id=?)<5`).bind(uid,day,uid,day,note,at,uid,uid,uid);
  else reject("규칙이나 관찰 내용을 입력하세요.");
  if(!(await statement.run()).meta.changes)reject("기록 순서를 확인하세요. 하루 한 번, 규칙 변경은 2일차 기록 후 한 번 가능합니다.",409);
  return {ok:true};
}
