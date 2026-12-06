const el=id=>document.getElementById(id);let signup=false;
function mode(value){signup=value;el("heading").textContent=el("submit").textContent=value?"회원가입":"로그인";el("toggle").textContent=value?"로그인으로 돌아가기":"새 계정 만들기";el("password").autocomplete=value?"new-password":"current-password";el("password").value="";}
el("toggle").onclick=()=>mode(!signup);
el("entryForm").onsubmit=async e=>{e.preventDefault();el("submit").disabled=true;
 try{const r=await fetch("/api",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:signup?"auth.signup":"auth.login",username:el("username").value,password:el("password").value})});const data=await r.json();if(!r.ok)throw Error(data.error);
 if(signup){mode(false);el("feedback").textContent="가입했습니다. 같은 아이디로 로그인하세요.";el("password").focus();}else location.replace("/diary.html");}
 catch(err){el("feedback").textContent=err.message;}finally{el("submit").disabled=false;}};
