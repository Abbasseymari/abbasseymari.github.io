const ALLOWED_ORIGINS = new Set(["https://seymari.ir", "https://www.seymari.ir"]);
let schemaReady;

function corsHeaders(origin = "") {
  const h = {"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"86400","Vary":"Origin"};
  if (ALLOWED_ORIGINS.has(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
function json(data, status=200, origin="") {
  return new Response(JSON.stringify(data), {status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...corsHeaders(origin)}});
}
function tehranDate(date=new Date()) {
  const p = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tehran",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  const v = n => p.find(x=>x.type===n)?.value;
  return v("year")+"-"+v("month")+"-"+v("day");
}
function tehranTimestamp(date=new Date()) {
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Tehran",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(date);
  const v=n=>parts.find(x=>x.type===n)?.value;
  return `${v("year")}-${v("month")}-${v("day")}T${v("hour")}:${v("minute")}:${v("second")}+03:30`;
}
function safePath(v) {
  if(typeof v!=="string") return "/";
  try { return new URL(v,"https://seymari.ir").pathname.slice(0,500)||"/"; } catch { return "/"; }
}
function cleanReferrer(v) {
  try { const u=new URL(v); return u.hostname.toLowerCase().replace(/^www\./,"").slice(0,180); } catch { return ""; }
}
function deviceInfo(ua="") {
  const device=/tablet|ipad/i.test(ua)?"tablet":/mobile|android|iphone/i.test(ua)?"mobile":"desktop";
  const browser=/edg\//i.test(ua)?"Edge":/firefox\//i.test(ua)?"Firefox":/chrome\//i.test(ua)?"Chrome":/safari\//i.test(ua)?"Safari":"Other";
  const os=/windows/i.test(ua)?"Windows":/android/i.test(ua)?"Android":/(iphone|ipad|ipod)/i.test(ua)?"iOS":/mac os|macintosh/i.test(ua)?"macOS":/linux/i.test(ua)?"Linux":"Other";
  return {device,browser,os};
}
async function hashVisitor(ip,ua,date) {
  const bytes=new TextEncoder().encode(date+"|"+ip+"|"+ua);
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
async function ensureSchema(db) {
  if(!schemaReady) schemaReady=(async()=>{
    await db.prepare(`CREATE TABLE IF NOT EXISTS visit_events (
      event_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, event_type TEXT NOT NULL,
      page_path TEXT NOT NULL, referrer_host TEXT, country TEXT, device TEXT, browser TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0, started_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      os TEXT NOT NULL DEFAULT 'Other', entry_source TEXT NOT NULL DEFAULT 'نامشخص',
      campaign TEXT NOT NULL DEFAULT '', utm_source TEXT NOT NULL DEFAULT '',
      utm_medium TEXT NOT NULL DEFAULT '', utm_campaign TEXT NOT NULL DEFAULT '',
      campaign_id TEXT NOT NULL DEFAULT '', is_campaign_entry INTEGER NOT NULL DEFAULT 0
    )`).run();
    const info=await db.prepare("PRAGMA table_info(visit_events)").all();
    const columns=new Set((info.results||[]).map(x=>x.name));
    for(const [name,definition] of [["os","TEXT NOT NULL DEFAULT 'Other'"],["entry_source","TEXT NOT NULL DEFAULT 'نامشخص'"],["campaign","TEXT NOT NULL DEFAULT ''"],["utm_source","TEXT NOT NULL DEFAULT ''"],["utm_medium","TEXT NOT NULL DEFAULT ''"],["utm_campaign","TEXT NOT NULL DEFAULT ''"],["campaign_id","TEXT NOT NULL DEFAULT ''"],["is_campaign_entry","INTEGER NOT NULL DEFAULT 0"]]) {
      if(!columns.has(name)) await db.prepare(`ALTER TABLE visit_events ADD COLUMN ${name} ${definition}`).run();
    }
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_visit_events_started ON visit_events(started_at)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_visit_events_session ON visit_events(session_id, started_at)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_visit_events_test_entry ON visit_events(page_path, started_at)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_visit_events_campaign ON visit_events(campaign_id, started_at)").run();
  })().catch(e=>{schemaReady=null;throw e;});
  return schemaReady;
}
function rangeStart(days) {
  const d=new Date(Date.now()-((days-1)*86400000));
  return tehranDate(d);
}
export default {
 async fetch(request,env) {
  const url=new URL(request.url), origin=request.headers.get("Origin")||"";
  if(request.method==="OPTIONS") {
    if(origin&&!ALLOWED_ORIGINS.has(origin)) return json({error:"Origin not allowed"},403,origin);
    return new Response(null,{status:204,headers:corsHeaders(origin)});
  }
  if(origin&&!ALLOWED_ORIGINS.has(origin)) return json({error:"Origin not allowed"},403,origin);
  if(url.pathname==="/health"&&request.method==="GET") return json({status:"ok",database:!!env.DB,service:"seymari-visitor-counter"},200,origin);
  if(url.pathname==="/track"&&request.method==="POST") {
   try {
    const ua=request.headers.get("User-Agent")||"";
    if(/bot|crawler|spider|slurp|headless/i.test(ua)) return json({success:true,ignored:true},200,origin);
    const body=await request.json(), path=safePath(body.path), type=body.type==="pulse"?"pulse":body.type==="leave"?"leave":"view";
    const session=String(body.session_id||"").slice(0,80), eventId=String(body.event_id||"").slice(0,80);
    if(!/^[a-zA-Z0-9_-]{12,80}$/.test(session)||!/^[a-zA-Z0-9_-]{12,80}$/.test(eventId)) return json({error:"Invalid session or event identifier"},400,origin);
    await ensureSchema(env.DB);
    const now=tehranTimestamp(), date=tehranDate();
    if(type==="view") {
      const ip=request.headers.get("CF-Connecting-IP")||"";
      const visitorHash=await hashVisitor(ip,ua,date);
      const ins=await env.DB.prepare("INSERT OR IGNORE INTO daily_visitors(visit_date,visitor_hash) VALUES(?,?)").bind(date,visitorHash).run();
      const isNew=ins.meta.changes===1;
      await env.DB.prepare(`INSERT INTO daily_stats(visit_date,page_views,unique_visitors) VALUES(?,1,?)
        ON CONFLICT(visit_date) DO UPDATE SET page_views=page_views+1, unique_visitors=unique_visitors+excluded.unique_visitors`).bind(date,isNew?1:0).run();
      await env.DB.prepare(`INSERT INTO page_stats(visit_date,page_path,page_views) VALUES(?,?,1)
        ON CONFLICT(visit_date,page_path) DO UPDATE SET page_views=page_views+1`).bind(date,path).run();
      const info=deviceInfo(ua), country=(request.cf?.country||"XX").slice(0,2);
      const source=String(body.entry_source||"نامشخص").slice(0,180);
      const campaign=String(body.utm_campaign||body.campaign||"").slice(0,120);
      const utmSource=String(body.utm_source||"").slice(0,80);
      const utmMedium=String(body.utm_medium||"").slice(0,80);
      const utmCampaign=String(body.utm_campaign||"").slice(0,120);
      const campaignId=String(body.campaign_id||"").slice(0,100);
      const isCampaignEntry=body.is_campaign_entry===true?1:0;
      await env.DB.prepare(`INSERT OR REPLACE INTO visit_events
        (event_id,session_id,event_type,page_path,referrer_host,country,device,browser,duration_ms,started_at,updated_at,os,entry_source,campaign,utm_source,utm_medium,utm_campaign,campaign_id,is_campaign_entry)
        VALUES(?,?,'pageview',?,?,?,?,?,0,?,?,?,?,?,?,?,?,?,?)`)
        .bind(eventId,session,path,cleanReferrer(body.referrer),country,info.device,info.browser,now,now,info.os,source,campaign,utmSource,utmMedium,utmCampaign,campaignId,isCampaignEntry).run();
    } else {
      const duration=Math.min(7200000,Math.max(0,Number(body.duration_ms)||0));
      await env.DB.prepare(`UPDATE visit_events SET duration_ms=MAX(duration_ms,?), updated_at=?
        WHERE event_id=? AND session_id=? AND page_path=?`).bind(duration,now,eventId,session,path).run();
    }
    return json({success:true,recorded:true,type},200,origin);
   } catch(e) { console.error("Tracking error",e); return json({error:"Could not record visit"},500,origin); }
  }
  if(url.pathname==="/public-stats"&&request.method==="GET") {
   try {
    const date=tehranDate();
    const [today,total]=await Promise.all([
     env.DB.prepare("SELECT page_views AS today,unique_visitors FROM daily_stats WHERE visit_date=?").bind(date).first(),
     env.DB.prepare("SELECT COALESCE(SUM(page_views),0) AS total FROM daily_stats").first()
    ]);
    return json({success:true,date,today:today?.today||0,unique_visitors:today?.unique_visitors||0,total:total?.total||0},200,origin);
   } catch(e) { return json({error:"Could not retrieve statistics"},500,origin); }
  }
  if(url.pathname==="/stats"&&request.method==="GET") {
   if(!env.ADMIN_TOKEN||request.headers.get("Authorization")!==`Bearer ${env.ADMIN_TOKEN}`) return json({error:"Unauthorized"},401,origin);
   try {
    await ensureSchema(env.DB);
    const days=Math.min(365,Math.max(1,Number(url.searchParams.get("days"))||30)), from=rangeStart(days);
    const [daily,pages,countries,referrers,hours,devices,sessions,totals,durations,campaignEntries,campaignTotals,campaignBreakdown]=await Promise.all([
     env.DB.prepare(`SELECT visit_date, page_views, unique_visitors FROM daily_stats WHERE visit_date>=? ORDER BY visit_date`).bind(from).all(),
     env.DB.prepare(`SELECT page_path,COUNT(*) AS page_views,ROUND(AVG(duration_ms)/1000,1) AS avg_seconds FROM visit_events WHERE event_type='pageview' AND substr(started_at,1,10)>=? GROUP BY page_path ORDER BY page_views DESC LIMIT 30`).bind(from).all(),
     env.DB.prepare(`SELECT country,COUNT(*) AS visits FROM visit_events WHERE event_type='pageview' AND substr(started_at,1,10)>=? GROUP BY country ORDER BY visits DESC LIMIT 20`).bind(from).all(),
     env.DB.prepare(`SELECT COALESCE(NULLIF(referrer_host,''),'ورود مستقیم') AS source,COUNT(*) AS visits FROM visit_events WHERE event_type='pageview' AND substr(started_at,1,10)>=? GROUP BY source ORDER BY visits DESC LIMIT 20`).bind(from).all(),
     env.DB.prepare(`SELECT substr(started_at,12,2) AS hour,COUNT(*) AS visits FROM visit_events WHERE event_type='pageview' AND substr(started_at,1,10)>=? GROUP BY hour ORDER BY hour`).bind(from).all(),
     env.DB.prepare(`SELECT device,browser,COUNT(*) AS visits FROM visit_events WHERE event_type='pageview' AND substr(started_at,1,10)>=? GROUP BY device,browser ORDER BY visits DESC`).bind(from).all(),
     env.DB.prepare(`SELECT session_id,MIN(started_at) AS first_seen,MAX(updated_at) AS last_seen,COUNT(*) AS page_count,ROUND(SUM(duration_ms)/1000,1) AS duration_seconds,GROUP_CONCAT(page_path,' → ') AS path FROM visit_events WHERE event_type='pageview' AND substr(started_at,1,10)>=? GROUP BY session_id ORDER BY first_seen DESC LIMIT 100`).bind(from).all(),
     env.DB.prepare(`SELECT COUNT(*) AS page_views,COUNT(DISTINCT session_id) AS sessions FROM visit_events WHERE event_type='pageview' AND substr(started_at,1,10)>=?`).bind(from).first(),
     env.DB.prepare(`SELECT ROUND(AVG(duration_ms)/1000,1) AS avg_seconds,ROUND(SUM(duration_ms)/1000,1) AS total_seconds FROM visit_events WHERE event_type='pageview' AND substr(started_at,1,10)>=?`).bind(from).first(),
     env.DB.prepare(`SELECT page_path,utm_source,utm_medium,utm_campaign,campaign_id,country,os,device,browser,started_at,session_id,ROUND(duration_ms/1000,1) AS duration_seconds FROM visit_events WHERE event_type='pageview' AND is_campaign_entry=1 AND substr(started_at,1,10)>=? ORDER BY started_at DESC LIMIT 500`).bind(from).all(),
     env.DB.prepare(`SELECT campaign_id,utm_source,utm_medium,utm_campaign,page_path,COUNT(*) AS entries,COUNT(DISTINCT session_id) AS unique_sessions,COUNT(DISTINCT country) AS country_count FROM visit_events WHERE event_type='pageview' AND is_campaign_entry=1 AND substr(started_at,1,10)>=? GROUP BY campaign_id,utm_source,utm_medium,utm_campaign,page_path ORDER BY entries DESC`).bind(from).all(),
     env.DB.prepare(`SELECT campaign_id,country,os,device,browser,COUNT(*) AS entries,COUNT(DISTINCT session_id) AS unique_sessions FROM visit_events WHERE event_type='pageview' AND is_campaign_entry=1 AND substr(started_at,1,10)>=? GROUP BY campaign_id,country,os,device,browser ORDER BY entries DESC`).bind(from).all()
    ]);
    return json({success:true,period_days:days,from,totals,durations,daily:daily.results,pages:pages.results,countries:countries.results,referrers:referrers.results,hours:hours.results,devices:devices.results,sessions:sessions.results,campaign_entries:campaignEntries.results,campaign_totals:campaignTotals.results,campaign_breakdown:campaignBreakdown.results},200,origin);
   } catch(e) { console.error("Stats error",e); return json({error:"Could not retrieve statistics"},500,origin); }
  }
  return json({service:"Seymari Visitor Counter",status:"running",endpoints:["/health","/track","/public-stats","/stats"]},200,origin);
 }
};