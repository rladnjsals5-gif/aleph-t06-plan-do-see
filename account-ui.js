(()=>{
 const el=id=>document.getElementById(id);
 async function api(body){const r=await fetch(body?"/api":"/api?view=snapshot",body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store"});const data=await r.json();if(!r.ok){if(r.status===401)location.replace("/");throw Error(data.error);}return data;}
 let action;
 async function render(){const d=await api(),s=d.studies[0],days=d.days;const box=el("studySummary");box.replaceChildren();
 function line(text){const n=document.createElement("p");n.textContent=text;box.append(n);}
 if(s)line("기존 규칙 · "+s.rule);if(s?.changed_rule)line("변경 규칙 · "+s.changed_rule+" / 이유 · "+s.reason+" / "+new Date(s.changed_at).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"}));
 days.forEach((d,i)=>line((i+1)+"일차 · "+d.day+" · "+d.value+"개 · "+d.note));
 const total=days.reduce((n,d)=>n+d.value,0);line(days.length+"/5일 · 합계 "+total+"개 · 평균 "+(days.length?(total/days.length).toFixed(1):"—")+"개");
 if(days.length>2){const mean=a=>(a.reduce((n,d)=>n+d.value,0)/a.length).toFixed(1);line("변경 전 평균 "+mean(days.slice(0,2))+"개 · 변경 후 평균 "+mean(days.slice(2))+"개");}
 action=!s?"start":days.length===2&&!s.changed_rule?"change":"day";
 el("studyRule").parentElement.hidden=action==="day";el("studyNote").parentElement.hidden=action==="start";el("studySubmit").textContent={start:"관찰 규칙 고정",change:"3일차 전 규칙 변경",day:"오늘의 실측값 기록"}[action];el("studyForm").hidden=days.length>=5;
 }
 el("studyForm").onsubmit=async e=>{e.preventDefault();try{await api({action:"study."+action,rule:el("studyRule").value,note:el("studyNote").value});el("studyForm").reset();await render();}catch(err){alert(err.message);}};
 el("claimForm").onsubmit=async e=>{e.preventDefault();try{await api({action:"auth.claim",code:el("claimCode").value.trim()});location.reload();}catch(err){alert(err.message);}};
 el("signout").onclick=async()=>{try{await api({action:"auth.logout"});location.replace("/");}catch(err){alert(err.message);}};
 el("manageForm").onsubmit=async e=>{e.preventDefault();const what=e.submitter.value;if(what==="delete"&&!confirm("계정과 모든 기록을 삭제할까요? 복구할 수 없습니다."))return;try{await api({action:"auth."+what,password:el("oldPassword").value,next:el("nextPassword").value});location.replace("/");}catch(err){alert(err.message);}};
 render().catch(err=>el("studySummary").textContent=err.message);
})();
