(() => {
"use strict";
const API_BASE = "https://seymari-cloudflare-inspector.seymari1994.workers.dev";
const $ = id => document.getElementById(id);
let latestReport = null;
async function request(path, options = {}) {
 const response = await fetch(API_BASE + path, {credentials:"include",...options,headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const payload = await response.json().catch(()=>({}));
 if (!response.ok) throw new Error(payload.error || ("HTTP " + response.status));
 return payload;
}
function showDashboard(visible){$("loginPanel").hidden=visible;$("dashboard").hidden=!visible;}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function tile(label,value){return '<article class="tile"><span>'+label+'</span><strong>'+value+'</strong></article>';}
function render(report){
 latestReport=report;const s=report.summary||{};
 $("summary").innerHTML=[tile("دامنه‌ها",s.zones??"—"),tile("رکوردهای DNS",s.dns_records??"—"),tile("Workerها",s.workers??"—"),tile("پایگاه‌های D1",s.d1_databases??"—")].join("");
 const tests=report.connectivity||[];$("testCount").textContent=tests.length+" بررسی";
 $("tests").innerHTML=tests.map(t=>'<div class="test-row"><span>'+escapeHtml(t.label)+'</span><strong class="'+(t.ok?"pass":(t.warning?"warn":"fail"))+'">'+escapeHtml(t.status||(t.ok?"موفق":"ناموفق"))+'</strong></div>').join("")||'<p class="muted">بررسی‌ای ثبت نشده است.</p>';
 const labels={zones:"Zoneها",dns_records:"رکوردهای DNS",workers:"اسکریپت‌های Worker",routes:"مسیرهای Worker",custom_domains:"دامنه‌های اختصاصی Worker",d1_databases:"پایگاه‌های D1"};
 $("resources").innerHTML=Object.entries(labels).map(([k,v])=>'<div class="resource"><strong>'+((report.resources||{})[k]?.count??"—")+'</strong><span>'+v+'</span></div>').join("");
 $("details").textContent=JSON.stringify(report,null,2);$("lastUpdated").textContent="آخرین بررسی: "+new Date(report.generated_at||Date.now()).toLocaleString("fa-IR");$("connectionState").textContent="متصل";
}
async function refresh(){
 $("refreshButton").disabled=true;$("refreshButton").textContent="در حال بررسی…";
 try{render(await request("/api/report"));}catch(e){$("connectionState").textContent="خطا";$("details").textContent="دریافت گزارش ناموفق بود: "+e.message;}
 finally{$("refreshButton").disabled=false;$("refreshButton").textContent="بررسی مجدد";}
}
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();$("loginError").textContent="";try{await request("/api/login",{method:"POST",body:JSON.stringify({password:$("password").value})});$("password").value="";showDashboard(true);await refresh();}catch(err){$("loginError").textContent="ورود ناموفق بود: "+err.message;}});
$("refreshButton").addEventListener("click",refresh);
$("logoutButton").addEventListener("click",async()=>{try{await request("/api/logout",{method:"POST",body:"{}"});}catch(_){}showDashboard(false);$("connectionState").textContent="خارج‌شده";});
$("downloadButton").addEventListener("click",()=>{if(!latestReport)return;const blob=new Blob([JSON.stringify(latestReport,null,2)],{type:"application/json;charset=utf-8"});const u=URL.createObjectURL(blob);const a=document.createElement("a");a.href=u;a.download="cloudflare-report-"+new Date().toISOString().slice(0,10)+".json";a.click();URL.revokeObjectURL(u);});
request("/api/session").then(()=>{showDashboard(true);refresh();}).catch(()=>showDashboard(false));
})();