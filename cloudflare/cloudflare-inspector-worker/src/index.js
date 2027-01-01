const enc = new TextEncoder();
const COOKIE = "cf_inspector_session";
const SESSION_SECONDS = 28800;
function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers}});}
function cors(request,env){const origin=request.headers.get("Origin")||"";const allowed=(env.ALLOWED_ORIGIN||"").split(",").map(x=>x.trim()).filter(Boolean);return allowed.includes(origin)?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Vary":"Origin"}:{};}
function b64(bytes){let s="";for(const x of bytes)s+=String.fromCharCode(x);return btoa(s).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");}
function unb64(s){const p=s.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((s.length+3)%4);return Uint8Array.from(atob(p),c=>c.charCodeAt(0));}
async function key(secret){return crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);}
async function newSession(secret){const payload=b64(enc.encode(JSON.stringify({exp:Math.floor(Date.now()/1000)+SESSION_SECONDS})));const sig=new Uint8Array(await crypto.subtle.sign("HMAC",await key(secret),enc.encode(payload)));return payload+"."+b64(sig);}
async function hasSession(req,secret){const c=req.headers.get("Cookie")||"";const item=c.split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="));if(!item)return false;const parts=item.slice(COOKIE.length+1).split(".");if(parts.length!==2)return false;try{if(!await crypto.subtle.verify("HMAC",await key(secret),unb64(parts[1]),enc.encode(parts[0])))return false;return JSON.parse(new TextDecoder().decode(unb64(parts[0]))).exp>Math.floor(Date.now()/1000);}catch{return false;}}
function cookie(value,age){return COOKIE+"="+value+"; Path=/; HttpOnly; Secure; SameSite=None; Max-Age="+age;}
function equalSecret(a,b){const x=enc.encode(a),y=enc.encode(b);let diff=x.length^y.length;for(let i=0;i<Math.max(x.length,y.length);i++)diff|=(x[i]||0)^(y[i]||0);return diff===0;}
async function cf(env,path){const r=await fetch("https://api.cloudflare.com/client/v4"+path,{headers:{Authorization:"Bearer "+env.CF_API_TOKEN}});const b=await r.json().catch(()=>({}));if(!r.ok||b.success===false)throw new Error("Cloudflare API "+r.status+": "+(b.errors||[]).map(e=>e.message).join("; "));return b.result??[];}
async function safe(task){try{const data=await task();return{ok:true,count:Array.isArray(data)?data.length:(data?1:0)};}catch(e){return{ok:false,count:null,error:e.message};}}
async function probe(label,url,method="GET"){try{const r=await fetch(url,{method,headers:method==="OPTIONS"?{Origin:"https://seymari.ir","Access-Control-Request-Method":"POST","Access-Control-Request-Headers":"content-type"}:{},redirect:"manual"});return{label,ok:r.status<500,status:"HTTP "+r.status,http_status:r.status,server:r.headers.get("server"),allow_origin:r.headers.get("access-control-allow-origin"),allow_methods:r.headers.get("access-control-allow-methods")};}catch(e){return{label,ok:false,status:"خطای اتصال: "+e.message,error:e.message};}}
export default {async fetch(request,env){
 const h=cors(request,env),u=new URL(request.url);
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(!env.DASHBOARD_PASSWORD||!env.SESSION_SECRET||!env.CF_API_TOKEN||!env.CF_ACCOUNT_ID||!env.CF_ZONE_ID)return json({error:"تنظیمات Worker کامل نیست."},503,h);
 if(u.pathname==="/api/login"&&request.method==="POST"){
  if(!h["Access-Control-Allow-Origin"])return json({error:"Origin مجاز نیست."},403);
  const body=await request.json().catch(()=>({}));
  if(!equalSecret(String(body.password||""),env.DASHBOARD_PASSWORD))return json({error:"رمز نادرست است."},401,h);
  return json({ok:true},200,{...h,"Set-Cookie":cookie(await newSession(env.SESSION_SECRET),SESSION_SECONDS)});
 }
 if(u.pathname==="/api/logout"&&request.method==="POST")return json({ok:true},200,{...h,"Set-Cookie":cookie("",0)});
 if(u.pathname==="/api/session")return await hasSession(request,env.SESSION_SECRET)?json({ok:true},200,h):json({error:"نیاز به ورود"},401,h);
 if(!await hasSession(request,env.SESSION_SECRET))return json({error:"نیاز به ورود"},401,h);
 if(u.pathname!=="/api/report"||request.method!=="GET")return json({error:"مسیر پیدا نشد"},404,h);
 const account=encodeURIComponent(env.CF_ACCOUNT_ID),zone=encodeURIComponent(env.CF_ZONE_ID);
 const endpoints={zones:"/zones/"+zone,dns_records:"/zones/"+zone+"/dns_records?per_page=100",workers:"/accounts/"+account+"/workers/scripts",routes:"/zones/"+zone+"/workers/routes",custom_domains:"/accounts/"+account+"/workers/domains",d1_databases:"/accounts/"+account+"/d1/database"};
 const pairs=await Promise.all(Object.entries(endpoints).map(async([k,p])=>[k,await safe(()=>cf(env,p))]));
 const resources=Object.fromEntries(pairs);
 const connectivity=await Promise.all([
  probe("وب‌سایت اصلی","https://seymari.ir/"),
  probe("پیش‌درخواست ورود API خصوصی","https://private-api.seymari.ir/api/admin/login","OPTIONS"),
  probe("API خصوصی","https://private-api.seymari.ir/api/admin/me"),
  probe("Worker شمارنده","https://seymari-visitor-counter.seymari1994.workers.dev/health"),
  probe("Worker تحلیل آزمون","https://seymari-assessment-ai.seymari1994.workers.dev/")
 ]);
 const count=k=>resources[k].ok?resources[k].count:null;
 return json({generated_at:new Date().toISOString(),summary:{zones:count("zones"),dns_records:count("dns_records"),workers:count("workers"),d1_databases:count("d1_databases")},resources,connectivity},200,h);
}};