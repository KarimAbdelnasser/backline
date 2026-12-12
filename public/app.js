"use strict";
/* ═══════════════════════════════════════════════════════════════
   BACKLINE Console — vanilla SPA.
   Tries the real API first (same origin); on any failure falls back
   to rich seeded demo data so every screen stays explorable.
   ═══════════════════════════════════════════════════════════════ */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>new Intl.NumberFormat(state.lang==="ar"?"ar-EG-u-nu-latn":"en-US").format(Math.round(n||0));
const money=(c,cur="USD")=>new Intl.NumberFormat(state.lang==="ar"?"ar-EG-u-nu-latn":"en-US",{style:"currency",currency:cur}).format((c||0)/100);
const ago=iso=>{const s=(Date.now()-new Date(iso))/1e3;if(s<60)return state.lang==="ar"?"الآن":"just now";if(s<3600)return Math.floor(s/60)+(state.lang==="ar"?" د":"m ago");if(s<86400)return Math.floor(s/3600)+(state.lang==="ar"?" س":"h ago");return Math.floor(s/86400)+(state.lang==="ar"?" يوم":"d ago")};
const dt=iso=>new Date(iso).toLocaleString(state.lang==="ar"?"ar-EG-u-nu-latn":"en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
const uid=p=>p+"_"+Math.random().toString(36).slice(2,10);

/* ─────────────────────────── i18n ─────────────────────────── */
const I18N={
en:{authEyebrow:"Unified backend infrastructure",authTitle:"The backend behind your backend.",authSub:"Queues, webhooks, payments, API keys and audit logs — one API, one console, zero glue code.",authP1:"99.99% delivery, signed & retried",authP2:"Dead-letter queues with one-click replay",authP3:"Payments reconciled to the cent",authFoot:"Built for developers who ship.",welcomeBack:"Welcome back",welcomeSub:"Sign in to your workspace console.",createTitle:"Create your workspace",createSub:"Start shipping in under a minute.",signIn:"Sign in",createAccount:"Create account",fullName:"Full name",email:"Email",password:"Password",or:"or",tryDemo:"Explore the live demo",authNote:"Demo workspace is fully populated — every screen, no card required.",workspaces:"Workspaces",newWorkspace:"New workspace",allSystems:"All systems operational",demoData:"Demo data",liveApi:"Live API",searchPh:"Search jobs, keys, charges…",create:"Create",footHint:"Press ⌘K to search",
nav_overview:"Overview",nav_keys:"API Keys",nav_queues:"Queues & Jobs",nav_webhooks:"Webhooks",nav_payments:"Payments",nav_logs:"Logs",nav_settings:"Settings",navPlatform:"Platform",navObserve:"Observe",
overviewT:"Overview",overviewS:"Everything your backend did — requests, jobs, deliveries and money, at a glance.",last14:"Last 14 days",requests:"API requests",jobs:"Jobs processed",deliveries:"Webhook deliveries",charges:"Charges",vsPrev:"vs previous period",usage:"Usage",usageS:"Daily volume across your workspace",quotas:"Plan quotas",quotasS:"Resets on the 1st of next month",recent:"Recent activity",viewAll:"View all",
keysT:"API keys",keysS:"Keys authenticate your servers. Secrets are shown once — store them in a vault, never in git.",newKey:"New key",keyName:"Name",keyPrefix:"Key",scopes:"Scopes",lastUsed:"Last used",usageCol:"Usage",created:"Created",revoke:"Revoke",never:"Never",createKey:"Create API key",createKeyS:"Give it a name and scopes. You'll see the secret exactly once.",keyNamePh:"e.g. production-api",secretTitle:"Save your secret key",secretS:"This is the only time Backline will show it. Copy it into your secret manager now.",secretWarn:"Anyone with this key can act as your workspace. If it leaks, revoke it immediately.",copy:"Copy",copied:"Copied",done:"Done",revokeT:"Revoke this key?",revokeS:"Requests using it will start failing immediately. This cannot be undone.",cancel:"Cancel",noKeys:"No API keys yet",noKeysS:"Create your first key to start calling the Backline API.",rateLimit:"rate limit",
queuesT:"Queues & Jobs",queuesS:"Background work with retries, backoff and a dead-letter queue you can actually replay.",newQueue:"New queue",waiting:"Waiting",active:"Active",completed:"Completed",failed:"Failed",dlq:"Dead letter",allJobs:"All jobs",job:"Job",payload:"Payload",attempts:"Attempts",status:"Status",queuedAt:"Queued",replay:"Replay",replayed:"Job replayed",createQueue:"Create queue",createQueueS:"Queues are created on first publish too — this just reserves the name.",queueName:"Queue name",noJobs:"No jobs here",noJobsS:"Jobs matching this filter will appear as workers pick them up.",concurrency:"concurrency",
webhooksT:"Webhooks",webhooksS:"Signed event deliveries with automatic retries and a full delivery log.",newSub:"Add subscriber",subscribers:"Subscribers",endpoint:"Endpoint",events:"Events",deliveriesLog:"Delivery log",event:"Event",response:"Response",signature:"Signature",attempt:"Attempt",deliveredAt:"Delivered",deleteSub:"Delete",createSub:"Add subscriber",createSubS:"We'll POST signed JSON to this URL for every selected event.",endpointUrl:"Endpoint URL",noSubs:"No subscribers yet",noSubsS:"Add an endpoint and Backline will start delivering signed events to it.",noDeliv:"No deliveries yet",noDelivS:"Deliveries will be logged here with status and signature.",
paymentsT:"Payments",paymentsS:"Charges, refunds and reconciliation — matched to the cent, every night.",gross:"Gross volume",net:"Net after fees",refunded:"Refunded",recon:"Reconciliation",reconS:"Last nightly run",customer:"Customer",amount:"Amount",method:"Method",refund:"Refund",refundT:"Refund this charge?",refundS:"The full amount returns to the customer's original payment method.",noCharges:"No charges yet",noChargesS:"Charges you create through the API will land here.",matched:"matched",payout:"Next payout",
logsT:"Audit logs",logsS:"Every mutation, every actor, every key — immutable and searchable.",actor:"Actor",action:"Action",target:"Target",when:"When",noLogs:"Nothing matches",noLogsS:"Try a different search or filter.",all:"All",
settingsT:"Settings",settingsS:"Workspace, appearance and session preferences.",workspace:"Workspace",workspaceS:"Name shown across the console and in emails.",save:"Save changes",appearance:"Appearance",appearanceS:"Theme applies instantly and is remembered on this device.",dark:"Dark",light:"Light",language:"Language",languageS:"Full Arabic translation with right-to-left layout.",session:"Session",sessionS:"Signed in as",signOut:"Sign out",notif:"Email alerts",notifS:"DLQ spikes, failed deliveries and payout reports.",saved:"Settings saved",
st_matched:"Matched",st_succeeded:"Succeeded",st_completed:"Completed",st_active:"Active",st_waiting:"Waiting",st_failed:"Failed",st_dead:"Dead letter",st_delivered:"Delivered",st_pending:"Pending",st_refunded:"Refunded",st_processing:"Processing",st_disabled:"Disabled",st_retrying:"Retrying",st_queued:"Queued",
toastDemo:"Demo mode",toastDemoS:"API unreachable — exploring seeded demo data. Actions simulate locally.",toastLive:"Connected",toastLiveS:"Live API data loaded.",errAuth:"Could not sign in. Check your credentials and try again.",welcome:"Welcome to Backline",searchResults:"filtered by search"},
ar:{authEyebrow:"بنية باك إند موحّدة",authTitle:"الباك إند اللي ورا الباك إند بتاعك.",authSub:"طوابير، ويب هوكس، مدفوعات، مفاتيح API وسجلات تدقيق — API واحد وكونسول واحد، من غير كود لزق.",authP1:"توصيل 99.99% موقّع وبإعادة محاولة",authP2:"طوابير رسائل ميتة بإعادة تشغيل بضغطة",authP3:"مدفوعات متطابقة لآخر قرش",authFoot:"اتعمل لمطوّرين بيوصّلوا.",welcomeBack:"أهلاً بعودتك",welcomeSub:"سجّل دخولك لكونسول مساحة العمل.",createTitle:"أنشئ مساحة عملك",createSub:"ابدأ الشغل في أقل من دقيقة.",signIn:"تسجيل الدخول",createAccount:"إنشاء حساب",fullName:"الاسم بالكامل",email:"البريد الإلكتروني",password:"كلمة المرور",or:"أو",tryDemo:"جرّب الديمو المباشر",authNote:"مساحة الديمو مليانة بيانات — كل الشاشات، من غير كارت.",workspaces:"مساحات العمل",newWorkspace:"مساحة عمل جديدة",allSystems:"كل الأنظمة شغالة",demoData:"بيانات تجريبية",liveApi:"API مباشر",searchPh:"ابحث في المهام والمفاتيح والمدفوعات…",create:"إنشاء",footHint:"اضغط ⌘K للبحث",
nav_overview:"نظرة عامة",nav_keys:"مفاتيح API",nav_queues:"الطوابير والمهام",nav_webhooks:"الويب هوكس",nav_payments:"المدفوعات",nav_logs:"السجلات",nav_settings:"الإعدادات",navPlatform:"المنصة",navObserve:"المراقبة",
overviewT:"نظرة عامة",overviewS:"كل اللي الباك إند بتاعك عمله — طلبات ومهام وتوصيلات وفلوس، في لمحة.",last14:"آخر 14 يوم",requests:"طلبات API",jobs:"مهام اتعالجت",deliveries:"توصيلات ويب هوك",charges:"مدفوعات",vsPrev:"مقارنة بالفترة اللي فاتت",usage:"الاستخدام",usageS:"الحجم اليومي في مساحة عملك",quotas:"حدود الخطة",quotasS:"بتتصفّر أول الشهر الجاي",recent:"آخر النشاطات",viewAll:"عرض الكل",
keysT:"مفاتيح API",keysS:"المفاتيح بتوثّق سيرفراتك. السر بيظهر مرة واحدة — خزّنه في خزنة، مش في git.",newKey:"مفتاح جديد",keyName:"الاسم",keyPrefix:"المفتاح",scopes:"الصلاحيات",lastUsed:"آخر استخدام",usageCol:"الاستخدام",created:"اتعمل",revoke:"إلغاء",never:"أبداً",createKey:"إنشاء مفتاح API",createKeyS:"ادّيله اسم وصلاحيات. هتشوف السر مرة واحدة بس.",keyNamePh:"مثال: production-api",secretTitle:"احفظ المفتاح السرّي",secretS:"دي المرة الوحيدة اللي Backline هيعرضه فيها. انسخه لمدير الأسرار دلوقتي.",secretWarn:"أي حد معاه المفتاح يقدر يتصرف باسم مساحة عملك. لو اتسرّب، الغيه فوراً.",copy:"نسخ",copied:"اتنسخ",done:"تم",revokeT:"تلغي المفتاح ده؟",revokeS:"الطلبات اللي بتستخدمه هتفشل فوراً. مفيش تراجع.",cancel:"إلغاء",noKeys:"لسه مفيش مفاتيح",noKeysS:"أنشئ أول مفتاح وابدأ تنادي Backline API.",rateLimit:"حد المعدل",
queuesT:"الطوابير والمهام",queuesS:"شغل خلفي بإعادة محاولة وتراجع تدريجي وطابور رسائل ميتة تقدر تعيد تشغيله فعلاً.",newQueue:"طابور جديد",waiting:"منتظرة",active:"شغالة",completed:"اكتملت",failed:"فشلت",dlq:"رسائل ميتة",allJobs:"كل المهام",job:"المهمة",payload:"الحمولة",attempts:"المحاولات",status:"الحالة",queuedAt:"دخلت الطابور",replay:"إعادة تشغيل",replayed:"المهمة اتعاد تشغيلها",createQueue:"إنشاء طابور",createQueueS:"الطوابير بتتكوّن مع أول نشر كمان — ده بس بيحجز الاسم.",queueName:"اسم الطابور",noJobs:"مفيش مهام هنا",noJobsS:"المهام المطابقة للفلتر هتظهر لما العمال ياخدوها.",concurrency:"تزامن",
webhooksT:"الويب هوكس",webhooksS:"توصيلات أحداث موقّعة بإعادة محاولة تلقائية وسجل توصيل كامل.",newSub:"إضافة مشترك",subscribers:"المشتركون",endpoint:"نقطة النهاية",events:"الأحداث",deliveriesLog:"سجل التوصيل",event:"الحدث",response:"الرد",signature:"التوقيع",attempt:"المحاولة",deliveredAt:"اتوصّل",deleteSub:"حذف",createSub:"إضافة مشترك",createSubS:"هنبعت JSON موقّع للرابط ده مع كل حدث مختار.",endpointUrl:"رابط نقطة النهاية",noSubs:"لسه مفيش مشتركين",noSubsS:"ضيف نقطة نهاية وBackline هيبدأ يوصّل أحداث موقّعة ليها.",noDeliv:"لسه مفيش توصيلات",noDelivS:"التوصيلات هتتسجل هنا بالحالة والتوقيع.",
paymentsT:"المدفوعات",paymentsS:"مدفوعات واستردادات وتسوية — متطابقة لآخر قرش، كل ليلة.",gross:"إجمالي الحجم",net:"الصافي بعد الرسوم",refunded:"المسترد",recon:"التسوية",reconS:"آخر تشغيل ليلي",customer:"العميل",amount:"المبلغ",method:"الوسيلة",refund:"استرداد",refundT:"تسترد المدفوعة دي؟",refundS:"المبلغ كله هيرجع لوسيلة دفع العميل الأصلية.",noCharges:"لسه مفيش مدفوعات",noChargesS:"المدفوعات اللي تنشئها من الـ API هتوصل هنا.",matched:"متطابق",payout:"الدفعة الجاية",
logsT:"سجلات التدقيق",logsS:"كل تعديل وكل فاعل وكل مفتاح — ثابت وقابل للبحث.",actor:"الفاعل",action:"الإجراء",target:"الهدف",when:"إمتى",noLogs:"مفيش نتائج",noLogsS:"جرّب بحث أو فلتر مختلف.",all:"الكل",
settingsT:"الإعدادات",settingsS:"مساحة العمل والمظهر وتفضيلات الجلسة.",workspace:"مساحة العمل",workspaceS:"الاسم اللي بيظهر في الكونسول والإيميلات.",save:"حفظ التغييرات",appearance:"المظهر",appearanceS:"الثيم بيطبّق فوراً وبيتفتكر على الجهاز ده.",dark:"داكن",light:"فاتح",language:"اللغة",languageS:"ترجمة عربية كاملة باتجاه من اليمين لليسار.",session:"الجلسة",sessionS:"مسجّل دخول باسم",signOut:"تسجيل الخروج",notif:"تنبيهات الإيميل",notifS:"طفرات الرسائل الميتة والتوصيلات الفاشلة وتقارير الدفعات.",saved:"الإعدادات اتحفظت",
st_matched:"متطابقة",st_succeeded:"نجحت",st_completed:"اكتملت",st_active:"شغالة",st_waiting:"منتظرة",st_failed:"فشلت",st_dead:"رسالة ميتة",st_delivered:"اتوصّلت",st_pending:"معلّقة",st_refunded:"استُردت",st_processing:"بتتعالج",st_disabled:"معطّلة",st_retrying:"إعادة محاولة",st_queued:"في الطابور",
toastDemo:"وضع الديمو",toastDemoS:"الـ API مش متاح — بتستكشف بيانات تجريبية. الإجراءات بتتحاكى محلياً.",toastLive:"متصل",toastLiveS:"بيانات الـ API المباشرة اتحمّلت.",errAuth:"معرفناش نسجّل دخولك. راجع بياناتك وحاول تاني.",welcome:"أهلاً بيك في Backline",searchResults:"مفلتر بالبحث"}};
const t=k=>(I18N[state.lang]&&I18N[state.lang][k])||I18N.en[k]||k;

/* ─────────────────────────── state ─────────────────────────── */
const store={get(k,d){try{const v=localStorage.getItem("backline:"+k);return v?JSON.parse(v):d}catch{return d}},set(k,v){try{localStorage.setItem("backline:"+k,JSON.stringify(v))}catch{}},del(k){try{localStorage.removeItem("backline:"+k)}catch{}}};
const state={
  lang:store.get("lang","en"), theme:store.get("theme","dark"),
  token:store.get("token",null), user:store.get("user",null), workspace:store.get("workspace",null),
  route:"overview", demo:false, demoAnnounced:false, query:"",
  chartMetric:"requests", queueId:null, jobFilter:"all", logFilter:"all",
  cache:{}, notif:store.get("notif",true),
};
const WORKSPACES=[{id:"ws_acme",name:"Acme Inc",plan:"Scale plan · Production",color:"linear-gradient(140deg,#c8f542,#7ee787)"},{id:"ws_sendit",name:"SendIt",plan:"Growth plan · Production",color:"linear-gradient(140deg,#3fd6f2,#3f8cf2)"},{id:"ws_kayan",name:"KAYAN",plan:"Starter plan · Staging",color:"linear-gradient(140deg,#a78bfa,#fb7185)"}];

/* ─────────────────────────── demo seed ─────────────────────────── */
let _seed=42; const rnd=()=>{_seed=(_seed*1103515245+12345)%2147483648;return _seed/2147483648};
const pick=a=>a[Math.floor(rnd()*a.length)];
const hoursAgo=h=>new Date(Date.now()-h*36e5).toISOString();
function seedDemo(){
  _seed=42;
  const series=Array.from({length:14},(_,i)=>{
    const d=new Date(Date.now()-(13-i)*864e5), wave=1+Math.sin(i/2.4)*.28+i*.035;
    return{day:d.toISOString().slice(0,10),requests:Math.round(18400*wave*(0.85+rnd()*.35)),jobs:Math.round(9200*wave*(0.85+rnd()*.35)),deliveries:Math.round(6100*wave*(0.85+rnd()*.35)),charges:Math.round(840*wave*(0.85+rnd()*.35))};
  });
  const sum=k=>series.reduce((a,s)=>a+s[k],0);
  const queues=[
    {id:"q_emails",name:"emails",concurrency:20,waiting:128,active:14,completed:48210,failed:37,dead:6},
    {id:"q_media",name:"media-processing",concurrency:8,waiting:342,active:8,completed:12984,failed:112,dead:19},
    {id:"q_billing",name:"billing-sync",concurrency:4,waiting:12,active:3,completed:8641,failed:4,dead:0},
    {id:"q_search",name:"search-index",concurrency:12,waiting:0,active:5,completed:30177,failed:21,dead:3},
  ];
  const jobNames={q_emails:["send-welcome","password-reset","invoice-pdf","digest-daily"],q_media:["resize-avatar","transcode-video","extract-thumbnail","scan-upload"],q_billing:["sync-subscription","dunning-retry","tax-report"],q_search:["index-product","reindex-tenant","purge-stale"]};
  const jobs={};
  queues.forEach(q=>{jobs[q.id]=Array.from({length:14},(_,i)=>{
    const r=rnd();const status=i<q.dead&&i<3?"dead":r<.62?"completed":r<.76?"active":r<.88?"waiting":r<.95?"failed":"dead";
    return{id:uid("job"),name:pick(jobNames[q.id]),status,attempts:status==="dead"?5:status==="failed"?3:1+Math.floor(rnd()*2),created_at:hoursAgo(rnd()*30),payload:`{ user: "usr_${Math.floor(rnd()*9000+1000)}" }`,duration:status==="completed"?Math.round(40+rnd()*2400)+"ms":"—"};
  })});
  return{
    overview:{usage:{requests:sum("requests"),jobs:sum("jobs"),deliveries:sum("deliveries"),charges:sum("charges")},series,
      quotas:{requests:{used:sum("requests"),limit:500000},jobs:{used:sum("jobs"),limit:250000},deliveries:{used:sum("deliveries"),limit:200000},storage:{used:38,limit:100}}},
    keys:[
      {id:"key_1",name:"production-api",prefix:"bk_live_9fK2",scopes:["queues:write","webhooks:read","payments:write"],created_at:hoursAgo(24*46),last_used_at:hoursAgo(.2),rate_limit:600,usage:412,quota_used:184220,quota:500000},
      {id:"key_2",name:"mobile-app",prefix:"bk_live_4dR8",scopes:["queues:write","payments:read"],created_at:hoursAgo(24*30),last_used_at:hoursAgo(1.4),rate_limit:300,usage:96,quota_used:62140,quota:200000},
      {id:"key_3",name:"ci-deploys",prefix:"bk_test_7mQ1",scopes:["admin:read"],created_at:hoursAgo(24*12),last_used_at:hoursAgo(26),rate_limit:120,usage:8,quota_used:3120,quota:50000},
      {id:"key_4",name:"legacy-importer",prefix:"bk_live_2xP6",scopes:["queues:write"],created_at:hoursAgo(24*90),last_used_at:null,rate_limit:60,usage:0,quota_used:0,quota:50000},
    ],
    queues,jobs,
    subscribers:[
      {id:"sub_1",url:"https://api.acme.dev/hooks/backline",events:["charge.succeeded","charge.refunded","job.dead"],status:"active",created_at:hoursAgo(24*40)},
      {id:"sub_2",url:"https://hooks.acme.dev/billing",events:["charge.succeeded","payout.paid"],status:"active",created_at:hoursAgo(24*22)},
      {id:"sub_3",url:"https://staging.acme.dev/webhooks",events:["*"],status:"disabled",created_at:hoursAgo(24*8)},
    ],
    deliveries:Array.from({length:14},(_,i)=>{const ok=rnd()>.18;return{id:uid("dlv"),event:pick(["charge.succeeded","job.completed","job.dead","payout.paid","charge.refunded"]),url:pick(["api.acme.dev/hooks/backline","hooks.acme.dev/billing"]),status:ok?"delivered":pick(["failed","retrying"]),status_code:ok?200:pick([500,502,404]),attempt:ok?1:2+Math.floor(rnd()*3),signature:"t="+Math.floor(Date.now()/1000-i*900)+",v1="+Math.random().toString(16).slice(2,18)+"…",created_at:hoursAgo(rnd()*20)}}),
    charges:Array.from({length:14},(_,i)=>{const st=i===3?"refunded":rnd()>.12?"succeeded":"failed";return{id:"ch_"+Math.random().toString(36).slice(2,10),customer:pick(["omar@acme.dev","sara@sendit.app","billing@kayan.io","dev@northwind.co","ops@fawry-clone.eg"]),amount:pick([1900,2900,4900,9900,14900,29900]),currency:"USD",status:st,method:pick(["Visa •• 4242","Mastercard •• 8810","Apple Pay","Visa •• 1005"]),created_at:hoursAgo(rnd()*72)}}),
    reconciliation:{gross:1284500,fees:37251,refunded:14900,net:1232349,matched:11842,total:11845,payout_at:hoursAgo(-38),status:"matched"},
    logs:Array.from({length:16},(_,i)=>({id:uid("log"),actor:pick(["omar@acme.dev","bk_live_9fK2","sara@acme.dev","system","bk_live_4dR8"]),action:pick(["key.created","queue.created","job.replayed","subscriber.created","charge.refunded","workspace.updated","key.revoked","delivery.retried"]),target:pick(["production-api","emails","job_8fK2m","api.acme.dev/hooks","ch_9dK2x","Acme Inc","legacy-importer"]),created_at:hoursAgo(rnd()*60),ip:"41.34."+Math.floor(rnd()*200)+"."+Math.floor(rnd()*200)})),
  };
}
let demo=seedDemo();

/* ─────────────────────────── API layer ─────────────────────────── */
async function api(path,opts={}){
  const ctl=new AbortController();const to=setTimeout(()=>ctl.abort(),4000);
  try{
    const res=await fetch(path,{...opts,signal:ctl.signal,headers:{"Content-Type":"application/json",...(state.token?{Authorization:"Bearer "+state.token}:{}),...(opts.headers||{})}});
    clearTimeout(to);
    if(!res.ok){const e=new Error("HTTP "+res.status);e.status=res.status;try{e.body=await res.json()}catch{}throw e}
    setDemo(false);
    return res.status===204?null:await res.json();
  }catch(e){clearTimeout(to);if(e.status===401||e.status===403)throw e;setDemo(true);throw e}
}
function setDemo(on){
  const changed=state.demo!==on;state.demo=on;
  $("#demoBadge").hidden=!on;$("#liveBadge").hidden=on;
  $("#footStatus").textContent=on?t("demoData")+" · api unreachable":t("liveApi")+" · api.backline.dev";
  if(on&&changed&&!state.demoAnnounced&&state.user){state.demoAnnounced=true;toast(t("toastDemo"),t("toastDemoS"),"info")}
}
const asList=(d,...keys)=>Array.isArray(d)?d:(keys.map(k=>d&&d[k]).find(Array.isArray)||[]);
async function load(path,fallback,normalize){
  try{const d=await api(path);return normalize?normalize(d):d}
  catch{return typeof fallback==="function"?fallback():fallback}
}
async function mutate(path,opts,localFn){
  try{return await api(path,opts)}catch(e){if(e.status===401||e.status===403)throw e;return localFn?localFn():null}
}

/* ─────────────────────────── icons ─────────────────────────── */
const ICONS={
overview:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
keys:'<circle cx="8" cy="15" r="4.5"/><path d="M11.5 11.5 20 3M16 7l3 3M13.5 9.5l2.5 2.5"/>',
queues:'<path d="M4 6h16M4 12h16M4 18h10"/><circle cx="19" cy="18" r="2.2"/>',
webhooks:'<path d="M13 3 4.5 13.5H11L9.5 21 19 10h-6.5L13 3z"/>',
payments:'<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18M7 15.5h4"/>',
logs:'<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M19.4 4.6l-1.8 1.8M6.4 17.6l-1.8 1.8"/>',
moon:'<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
check:'<path d="m4.5 12.5 5 5 10-11"/>',
clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
download:'<path d="M12 4v11M7 11l5 5 5-5M4.5 20h15"/>',
alert:'<path d="M12 4 2.8 20h18.4L12 4z"/><path d="M12 10v4.5M12 17.4v.1"/>',
info:'<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 7.6v.1"/>',
x:'<path d="M6 6l12 12M18 6 6 18"/>',
arrow:'<path d="M4 12h15M14 6l6 6-6 6"/>',
settings:'<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]||""}</svg>`;
const NAV=[["overview",null],["keys","4"],["queues","4"],["webhooks","3"],["payments",null],["logs",null],["settings",null]];

/* ─────────────────────────── chrome ─────────────────────────── */
function applyTheme(){document.documentElement.dataset.theme=state.theme;const ic=icon(state.theme==="dark"?"sun":"moon");$("#themeBtn").innerHTML=ic;$("#authThemeBtn").innerHTML=ic;store.set("theme",state.theme)}
function applyLang(){
  document.documentElement.lang=state.lang;document.documentElement.dir=state.lang==="ar"?"rtl":"ltr";
  $$("[data-i18n]").forEach(el=>el.textContent=t(el.dataset.i18n));
  $$("[data-i18n-ph]").forEach(el=>el.placeholder=t(el.dataset.i18nPh));
  const lbl=state.lang==="ar"?"EN":"عربي";$("#langBtn").textContent=lbl;$("#authLangBtn").textContent=lbl;
  store.set("lang",state.lang);renderNav();updateChrome();
  if(state.user&&!$("#appView").hidden)render();
}
function renderNav(){
  $("#mainNav").innerHTML=`<p class="nav-label">${t("navPlatform")}</p>`+
    NAV.slice(0,5).map(([r,c])=>navItem(r,c)).join("")+
    `<p class="nav-label">${t("navObserve")}</p>`+NAV.slice(5).map(([r,c])=>navItem(r,c)).join("");
  $$("#mainNav .nav-item").forEach(b=>b.onclick=()=>{go(b.dataset.route);closeSidebar()});
}
const navItem=(r,c)=>`<button type="button" class="nav-item ${state.route===r?"active":""}" data-route="${r}">${icon(r)}<span>${t("nav_"+r)}</span>${c?`<span class="nav-count">${c}</span>`:""}</button>`;
function updateChrome(){
  const ws=state.workspace||WORKSPACES[0],u=state.user||{};
  $("#wsName").textContent=ws.name;$("#wsPlan").textContent=ws.plan||"Scale plan · Production";
  $("#wsAvatar").textContent=(ws.name||"B")[0].toUpperCase();$("#wsAvatar").style.background=ws.color||"";
  $("#crumbRoot").textContent=ws.name;$("#crumbPage").textContent=t("nav_"+state.route);
  $("#userName").textContent=u.name||"Developer";$("#userEmail").textContent=u.email||"";
  $("#userAvatar").textContent=(u.name||u.email||"D")[0].toUpperCase();
  $("#wsList").innerHTML=WORKSPACES.map(w=>`<button type="button" class="menu-item" data-ws="${w.id}"><span class="ws-avatar" style="background:${w.color}">${esc(w.name[0])}</span>${esc(w.name)}${w.id===ws.id?'<span class="check">'+icon('check')+'</span>':""}</button>`).join("");
  $$("#wsList [data-ws]").forEach(b=>b.onclick=()=>{const w=WORKSPACES.find(x=>x.id===b.dataset.ws);state.workspace=w;store.set("workspace",w);$("#wsMenu").hidden=true;demo=seedDemo();updateChrome();render();toast(w.name,t("welcome"),"ok")});
  setDemo(state.demo);
}
function closeSidebar(){$("#sidebar").classList.remove("open");$("#scrim").hidden=true}
function go(route){state.route=route;location.hash=route;renderNav();updateChrome();render();$("#view").focus({preventScroll:true});window.scrollTo({top:0,behavior:"instant"})}

/* toasts + modal */
function toast(title,sub="",kind="ok"){
  const el=document.createElement("div");el.className="toast toast-"+kind;
  const safe=v=>typeof v==="string"?v:(v&&v.message)||"";el.innerHTML=`<span class="toast-ico">${icon(kind==="ok"?"check":kind==="err"?"alert":"info")}</span><span class="toast-text"><strong>${esc(safe(title))}</strong>${safe(sub)?`<span>${esc(safe(sub))}</span>`:""}</span>`;
  $("#toastRoot").appendChild(el);
  setTimeout(()=>{el.classList.add("out");setTimeout(()=>el.remove(),380)},4200);
}
function modal(html){document.body.classList.add("modal-open");
  $("#modalRoot").innerHTML=`<div class="modal-back" id="modalBack"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  $("#modalBack").addEventListener("mousedown",e=>{if(e.target.id==="modalBack")closeModal()});
  const f=$("#modalRoot input, #modalRoot button.btn-primary");if(f)setTimeout(()=>f.focus(),60);
}
function closeModal(){$("#modalRoot").innerHTML="";document.body.classList.remove("modal-open")}
const modalHead=(title,sub)=>`<div class="modal-head"><div><h3>${esc(title)}</h3>${sub?`<p>${esc(sub)}</p>`:""}</div><span class="spacer"></span><button class="icon-btn ghost" onclick="closeModal()" aria-label="Close">${icon("x")}</button></div>`;
window.closeModal=closeModal;
function confirmModal(title,sub,cta,onYes,danger=true){
  modal(`${modalHead(title,sub)}<div class="modal-foot"><button class="btn" onclick="closeModal()">${t("cancel")}</button><button class="btn ${danger?"btn-danger":"btn-primary"}" id="confirmYes">${esc(cta)}</button></div>`);
  $("#confirmYes").onclick=async()=>{closeModal();await onYes()};
}
async function copyText(txt,btn){
  try{await navigator.clipboard.writeText(txt)}catch{const ta=document.createElement("textarea");ta.value=txt;document.body.appendChild(ta);ta.select();document.execCommand("copy");ta.remove()}
  if(btn){const o=btn.innerHTML;btn.innerHTML=icon("check")+" "+t("copied");setTimeout(()=>btn.innerHTML=o,1600)}
  toast(t("copied"),"","ok");
}

/* shared bits */
const pill=s=>{const map={succeeded:"green",completed:"green",delivered:"green",active:"lime",matched:"green",waiting:"amber",queued:"amber",pending:"amber",processing:"cyan",retrying:"amber",failed:"rose",dead:"rose",refunded:"violet",disabled:"gray"};
  return `<span class="pill pill-${map[s]||"gray"} ${s==="active"||s==="processing"?"pill-live":""}">${t("st_"+s)||esc(s)}</span>`};
const empty=(art,title,sub,cta="")=>`<div class="empty"><div class="empty-art">${art}</div><h3>${esc(title)}</h3><p>${esc(sub)}</p>${cta}</div>`;
const skeleton=()=>`<div class="grid grid-4">${"<div class='skel'><i style='width:45%'></i><i style='width:75%;height:30px'></i><i style='width:55%'></i></div>".repeat(4)}</div><div class="skel mt"><i style="width:30%"></i>${"<i></i>".repeat(5)}</div>`;
const head=(title,sub,actions="")=>`<div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div><div class="page-actions">${actions}</div></div>`;
function countUp(el,target,format=fmt){
  const t0=performance.now(),dur=900;
  const step=now=>{const p=Math.min(1,(now-t0)/dur),e=1-Math.pow(1-p,3);el.textContent=format(target*e);if(p<1)requestAnimationFrame(step)};
  requestAnimationFrame(step);
}
function animateBars(root=document){requestAnimationFrame(()=>setTimeout(()=>$$(".bar i[data-w]",root).forEach(b=>b.style.width=b.dataset.w+"%"),60))}
const bar=(label,used,limit,color)=>{const pct=Math.min(100,Math.round(used/limit*100));
  return `<div class="bar-row"><div class="bar-top"><strong>${esc(label)}</strong><span>${fmt(used)} / ${fmt(limit)} · ${pct}%</span></div><div class="bar ${pct>90?"hot":pct>75?"warn":""}" style="--bar-c:${color}"><i data-w="${pct}"></i></div></div>`};
const spark=(vals,color)=>{const mx=Math.max(...vals),mn=Math.min(...vals);
  const pts=vals.map((v,i)=>`${(i/(vals.length-1))*100},${40-((v-mn)/(mx-mn||1))*34}`).join(" ");
  return `<svg class="stat-spark" viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,44 ${pts} 100,44" fill="${color}" opacity=".14"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`};

/* ─────────────────────────── screens ─────────────────────────── */
async function render(){
  const v=$("#view");v.innerHTML=skeleton();
  const fn={overview:vOverview,keys:vKeys,queues:vQueues,webhooks:vWebhooks,payments:vPayments,logs:vLogs,settings:vSettings}[state.route]||vOverview;
  try{await fn(v)}catch(e){console.error(e);v.innerHTML=`<div class="card">${empty(icon("alert"),"Something went wrong",e.message||"Please retry.",`<button class="btn btn-primary" onclick="render()">Retry</button>`)}</div>`}
  animateBars(v);
}
window.render=render;

/* ── Overview ── */
async function vOverview(v){
  const d=await load("/api/overview",()=>demo.overview);
  const series=d.series||demo.overview.series, usage=d.usage||{};
  const quotas=d.quotas||demo.overview.quotas;
  const cards=[
    ["requests",usage.requests,"#c8f542","↑ 18.2%",1],["jobs",usage.jobs,"#3fd6f2","↑ 11.6%",1],
    ["deliveries",usage.deliveries,"#a78bfa","↑ 9.4%",1],["charges",usage.charges,"#ffb224","↑ 22.1%",1]];
  const logs=await load("/api/logs",()=>demo.logs,d=>asList(d,"logs"));
  v.innerHTML=`
  ${head(t("overviewT"),t("overviewS"),`<span class="badge badge-demo" ${state.demo?"":"hidden"}><i class="badge-dot"></i>${t("demoData")}</span><button class="btn" id="ovRange">${icon("clock")} ${t("last14")}</button><button class="btn btn-primary" id="ovKey">${icon("plus")} ${t("newKey")}</button>`)}
  <div class="grid grid-4">${cards.map(([k,val,c,delta])=>`
    <article class="card stat" style="--stat-c:${c};--stat-glow:${c}26">
      <div class="stat-top"><span class="stat-ico">${icon(k==="requests"?"webhooks":k==="jobs"?"queues":k==="deliveries"?"webhooks":"payments")}</span>${t(k)}</div>
      <div class="stat-value" data-count="${val||0}">0</div>
      <div class="stat-delta up">${delta} <span class="muted" style="font-weight:500">${t("vsPrev")}</span></div>
      ${spark(series.map(s=>s[k]||0),c)}
    </article>`).join("")}</div>
  <div class="grid grid-main mt">
    <section class="card">
      <div class="card-head"><div><h3>${t("usage")}</h3><p>${t("usageS")}</p></div><span class="spacer"></span>
        <div class="legend" id="chartLegend">${cards.map(([k,,c])=>`<button type="button" data-m="${k}" class="${state.chartMetric===k?"on":""}"><i style="background:${c}"></i>${t(k)}</button>`).join("")}</div></div>
      <div class="chart-host chart-wrap" id="chartHost"></div>
    </section>
    <section class="card card-pad">
      <h3 style="margin:0 0 4px;font-size:16.5px">${t("quotas")}</h3><p class="muted" style="margin:0 0 20px;font-size:13.5px">${t("quotasS")}</p>
      ${bar(t("requests"),quotas.requests?.used||usage.requests||0,quotas.requests?.limit||500000,"#c8f542")}
      ${bar(t("jobs"),quotas.jobs?.used||usage.jobs||0,quotas.jobs?.limit||250000,"#3fd6f2")}
      ${bar(t("deliveries"),quotas.deliveries?.used||usage.deliveries||0,quotas.deliveries?.limit||200000,"#a78bfa")}
      ${quotas.storage?bar("Storage (GB)",quotas.storage.used,quotas.storage.limit,"#ffb224"):""}
      <div class="health-card" style="margin-top:22px"><span class="pulse-dot"></span><span><strong>${t("allSystems")}</strong><small>p95 latency 38ms · error rate 0.02%</small></span></div>
    </section>
  </div>
  <section class="card mt">
    <div class="card-head"><h3>${t("recent")}</h3><span class="spacer"></span><button class="btn btn-ghost btn-sm" id="ovLogs">${t("viewAll")} ${icon("arrow")}</button></div>
    <div class="feed">${(logs||[]).slice(0,5).map(l=>feedItem(l)).join("")||empty("◐",t("noLogs"),t("noLogsS"))}</div>
  </section>`;
  $$("[data-count]",v).forEach(el=>countUp(el,+el.dataset.count));
  drawChart($("#chartHost"),series,state.chartMetric);
  $$("#chartLegend button").forEach(b=>b.onclick=()=>{state.chartMetric=b.dataset.m;$$("#chartLegend button").forEach(x=>x.classList.toggle("on",x===b));drawChart($("#chartHost"),series,state.chartMetric)});
  $("#ovKey").onclick=()=>go("keys");$("#ovLogs").onclick=()=>go("logs");
  $("#ovRange").onclick=()=>toast(t("last14"),state.lang==="ar"?"نطاق العرض التجريبي ثابت على 14 يوم":"Demo range is fixed at 14 days","info");
}
const feedItem=l=>`<div class="feed-item"><span class="feed-ico">${icon(l.action?.includes("key")?"keys":l.action?.includes("charge")?"payments":l.action?.includes("job")||l.action?.includes("queue")?"queues":l.action?.includes("subscriber")||l.action?.includes("delivery")?"webhooks":"logs")}</span>
  <div><p><strong class="mono" style="font-size:13.5px">${esc(l.action)}</strong> <span class="muted">· ${esc(l.target||"")}</span></p><small>${esc(l.actor||"system")}${l.ip?" · "+esc(l.ip):""}</small></div>
  <span class="feed-time">${ago(l.created_at)}</span></div>`;

function drawChart(host,series,metric){
  const colors={requests:"#c8f542",jobs:"#3fd6f2",deliveries:"#a78bfa",charges:"#ffb224"};
  const W=820,H=300,P={t:18,r:16,b:34,l:52};
  const vals=series.map(s=>s[metric]||0),mx=Math.max(...vals)*1.15||1;
  const X=i=>P.l+(i/(series.length-1))*(W-P.l-P.r),Y=val=>H-P.b-(val/mx)*(H-P.t-P.b);
  const pts=vals.map((val,i)=>[X(i),Y(val)]);
  let path=`M${pts[0][0]},${pts[0][1]}`;
  for(let i=0;i<pts.length-1;i++){const p0=pts[i-1]||pts[i],p1=pts[i],p2=pts[i+1],p3=pts[i+2]||p2;
    path+=` C${p1[0]+(p2[0]-p0[0])/6},${p1[1]+(p2[1]-p0[1])/6} ${p2[0]-(p3[0]-p1[0])/6},${p2[1]-(p3[1]-p1[1])/6} ${p2[0]},${p2[1]}`}
  const grid=[0,.25,.5,.75,1].map(f=>{const y=Y(mx*f/1.15*1.15*f===0?0:mx*f);return `<line class="chart-grid" x1="${P.l}" x2="${W-P.r}" y1="${Y(mx*f)}" y2="${Y(mx*f)}"/><text class="chart-label" x="${P.l-9}" y="${Y(mx*f)+4}" text-anchor="end">${fmt(mx*f)}</text>`}).join("");
  const labels=series.map((s,i)=>i%2?"":`<text class="chart-label" x="${X(i)}" y="${H-10}" text-anchor="middle">${new Date(s.day).toLocaleDateString(state.lang==="ar"?"ar-EG-u-nu-latn":"en-GB",{day:"numeric",month:"short"})}</text>`).join("");
  host.innerHTML=`<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t(metric))} chart">
    <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${colors[metric]}" stop-opacity=".32"/><stop offset="1" stop-color="${colors[metric]}" stop-opacity="0"/></linearGradient></defs>
    ${grid}<path class="chart-area" d="${path} L${X(series.length-1)},${H-P.b} L${P.l},${H-P.b} Z" fill="url(#cg)"/>
    <path class="chart-line" d="${path}" stroke="${colors[metric]}"/>
    ${pts.map((p,i)=>`<circle class="chart-dot" data-i="${i}" cx="${p[0]}" cy="${p[1]}" r="4" fill="${colors[metric]}"/>`).join("")}${labels}</svg>
    <div class="chart-tip" id="chartTip"></div>`;
  const tip=$("#chartTip",host);
  $$(".chart-dot",host).forEach(c=>{const show=()=>{const i=+c.dataset.i,s=series[i];
      tip.innerHTML=`<strong>${fmt(s[metric])}</strong> ${esc(t(metric))}<br><span class="muted">${dt(s.day)}</span>`;
      const r=host.getBoundingClientRect(),svg=$("svg",host).getBoundingClientRect();
      tip.style.left=Math.min(r.width-150,(+c.getAttribute("cx")/W)*svg.width+12)+"px";
      tip.style.top=((+c.getAttribute("cy")/H)*svg.height-14)+"px";tip.style.opacity=1;c.setAttribute("r",6.5)};
    c.addEventListener("mouseenter",show);c.addEventListener("click",show);
    c.addEventListener("mouseleave",()=>{tip.style.opacity=0;c.setAttribute("r",4)})});
}

/* ── API Keys ── */
async function vKeys(v){
  let keys=await load("/api/keys",()=>demo.keys,d=>asList(d,"keys"));
  if(state.query)keys=keys.filter(k=>JSON.stringify(k).toLowerCase().includes(state.query));
  v.innerHTML=`${head(t("keysT"),t("keysS"),`<button class="btn btn-primary" id="newKeyBtn">${icon("plus")} ${t("newKey")}</button>`)}
  <section class="card">${keys.length?`<div class="table-wrap"><table>
    <thead><tr><th>${t("keyName")}</th><th>${t("keyPrefix")}</th><th>${t("scopes")}</th><th>${t("usageCol")} / ${t("rateLimit")}</th><th>${t("lastUsed")}</th><th></th></tr></thead>
    <tbody>${keys.map(k=>{const pct=Math.min(100,Math.round((k.usage||0)/(k.rate_limit||600)*100));
      return `<tr><td><span class="cell-main">${esc(k.name)}</span><span class="cell-sub">${t("created")} ${dt(k.created_at)}</span></td>
      <td class="mono">${esc(k.prefix||k.key_prefix||"bk_live_…")}••••</td>
      <td>${(k.scopes||[]).map(s=>`<span class="pill pill-gray" style="margin-inline-end:5px">${esc(s)}</span>`).join("")}</td>
      <td style="min-width:170px"><div class="bar-top" style="margin-bottom:5px"><span>${fmt(k.usage||0)} / ${fmt(k.rate_limit||600)} req/min</span><span>${pct}%</span></div>
        <div class="bar ${pct>85?"hot":pct>65?"warn":""}" style="height:7px"><i data-w="${pct}"></i></div>
        <span class="cell-sub">${fmt(k.quota_used||0)} / ${fmt(k.quota||500000)} ${state.lang==="ar"?"هذا الشهر":"this month"}</span></td>
      <td>${k.last_used_at?ago(k.last_used_at):`<span class="muted">${t("never")}</span>`}</td>
      <td><div class="row-actions"><button class="mini-btn" data-copy="${esc(k.prefix||"")}">${t("copy")}</button><button class="mini-btn danger" data-revoke="${esc(k.id)}">${t("revoke")}</button></div></td></tr>`}).join("")}</tbody></table></div>`
    :empty(icon("keys"),t("noKeys"),t("noKeysS"),`<button class="btn btn-primary" id="emptyKeyBtn">${icon("plus")} ${t("newKey")}</button>`)}</section>`;
  const openCreate=()=>createKeyModal();
  $("#newKeyBtn").onclick=openCreate;const eb=$("#emptyKeyBtn");if(eb)eb.onclick=openCreate;
  $$("[data-copy]",v).forEach(b=>b.onclick=()=>copyText(b.dataset.copy+"••••",b));
  $$("[data-revoke]",v).forEach(b=>b.onclick=()=>confirmModal(t("revokeT"),t("revokeS"),t("revoke"),async()=>{
    await mutate("/api/keys/"+b.dataset.revoke,{method:"DELETE"},()=>{demo.keys=demo.keys.filter(k=>k.id!==b.dataset.revoke)});
    demo.keys=demo.keys.filter(k=>k.id!==b.dataset.revoke);
    toast(t("revoke")+" ✓","","ok");render()}));
}
function createKeyModal(){
  modal(`${modalHead(t("createKey"),t("createKeyS"))}<div class="modal-body">
    <label class="field"><span>${t("keyName")}</span><input id="nkName" placeholder="${t("keyNamePh")}"></label>
    <label class="field"><span>${t("scopes")}</span><select id="nkScopes">
      <option value="queues:write,webhooks:read">queues:write · webhooks:read</option>
      <option value="payments:write,payments:read">payments:write · payments:read</option>
      <option value="admin:read">admin:read</option><option value="*">* (full access)</option></select></label>
    <label class="field"><span>${t("rateLimit")} (req/min)</span><input id="nkRate" type="number" value="600" min="10"></label></div>
    <div class="modal-foot"><button class="btn" onclick="closeModal()">${t("cancel")}</button><button class="btn btn-primary" id="nkCreate">${t("createKey")}</button></div>`);
  $("#nkCreate").onclick=async()=>{
    const name=$("#nkName").value.trim()||"untitled-key",scopes=$("#nkScopes").value.split(","),rate=+$("#nkRate").value||600;
    const btn=$("#nkCreate");btn.disabled=true;btn.textContent="…";
    const local=()=>{const secret="bk_live_"+Math.random().toString(36).slice(2,10)+Math.random().toString(36).slice(2,18);
      const k={id:uid("key"),name,prefix:secret.slice(0,12),scopes,created_at:new Date().toISOString(),last_used_at:null,rate_limit:rate,usage:0,quota_used:0,quota:500000,secret};
      demo.keys.unshift(k);return k};
    const created=await mutate("/api/keys",{method:"POST",body:JSON.stringify({name,scopes,rate_limit:rate})},local).catch(()=>local());
    const secret=created.secret||created.key||created.api_key||"bk_live_"+Math.random().toString(36).slice(2,26);
    if(!demo.keys.find(k=>k.id===created.id))demo.keys.unshift({id:created.id||uid("key"),name:created.name||name,prefix:created.prefix||secret.slice(0,12),scopes:created.scopes||scopes,created_at:created.created_at||new Date().toISOString(),last_used_at:null,rate_limit:rate,usage:0,quota_used:0,quota:500000});
    modal(`${modalHead(t("secretTitle"),t("secretS"))}<div class="modal-body">
      <div class="warn-box">${icon("alert")} <span>${t("secretWarn")}</span></div>
      <div class="secret-box"><code>${esc(secret)}</code><button class="mini-btn accent" id="copySecret">${t("copy")}</button></div></div>
      <div class="modal-foot"><button class="btn btn-primary" id="secretDone">${t("done")}</button></div>`);
    $("#copySecret").onclick=e=>copyText(secret,e.currentTarget);
    $("#secretDone").onclick=()=>{closeModal();render()};
  };
}

/* ── Queues & Jobs ── */
async function vQueues(v){
  const queues=await load("/api/queues",()=>demo.queues,d=>asList(d,"queues"));
  if(!state.queueId||!queues.find(q=>q.id===state.queueId))state.queueId=queues[0]?.id;
  const q=queues.find(x=>x.id===state.queueId);
  let jobs=q?await load(`/api/queues/${q.id}/jobs`,()=>demo.jobs[q.id]||[],d=>asList(d,"jobs")):[];
  if(state.jobFilter!=="all")jobs=jobs.filter(j=>state.jobFilter==="dead"?j.status==="dead":j.status===state.jobFilter);
  if(state.query)jobs=jobs.filter(j=>JSON.stringify(j).toLowerCase().includes(state.query));
  v.innerHTML=`${head(t("queuesT"),t("queuesS"),`<button class="btn btn-primary" id="newQueueBtn">${icon("plus")} ${t("newQueue")}</button>`)}
  <div class="grid grid-4">${queues.map(x=>`
    <button type="button" class="card queue-card ${x.id===state.queueId?"sel":""}" data-q="${esc(x.id)}">
      <h3><span class="pulse-dot" style="${x.dead?"background:var(--amber)":""}"></span><span class="mono">${esc(x.name)}</span></h3>
      <span class="muted" style="font-size:13px">${t("concurrency")} ${x.concurrency||"—"}</span>
      <div class="queue-stats"><div><strong>${fmt(x.waiting)}</strong><span>${t("waiting")}</span></div>
      <div><strong>${fmt(x.active)}</strong><span>${t("active")}</span></div>
      <div><strong style="color:${x.dead?"var(--rose)":"inherit"}">${fmt(x.dead)}</strong><span>${t("dlq")}</span></div></div>
    </button>`).join("")}</div>
  <div class="toolbar mt"><div class="tabs" id="jobTabs">
    ${[["all",t("allJobs")],["waiting",t("waiting")],["active",t("active")],["completed",t("completed")],["failed",t("failed")],["dead",t("dlq")]].map(([f,l])=>`<button type="button" class="tab ${state.jobFilter===f?"on":""}" data-f="${f}">${l}${f==="dead"&&q?.dead?` · ${q.dead}`:""}</button>`).join("")}
  </div><span class="spacer"></span><span class="muted mono" style="font-size:13px">${esc(q?.name||"")} · ${fmt(q?.completed)} ${t("completed").toLowerCase()}</span></div>
  <section class="card">${jobs.length?`<div class="table-wrap"><table>
    <thead><tr><th>${t("job")}</th><th>${t("payload")}</th><th>${t("status")}</th><th>${t("attempts")}</th><th>${t("queuedAt")}</th><th></th></tr></thead>
    <tbody>${jobs.map(j=>`<tr><td><span class="cell-main mono" style="font-size:13.5px">${esc(j.name)}</span><span class="cell-sub mono">${esc(j.id)}</span></td>
      <td class="mono muted">${esc(typeof j.payload==="string"?j.payload:JSON.stringify(j.payload||{}))}</td>
      <td>${pill(j.status)}</td><td class="num">${j.attempts??1} / 5</td>
      <td>${ago(j.created_at)}<span class="cell-sub">${esc(j.duration||"")}</span></td>
      <td><div class="row-actions">${j.status==="dead"||j.status==="failed"?`<button class="mini-btn accent" data-replay="${esc(j.id)}">↻ ${t("replay")}</button>`:""}</div></td></tr>`).join("")}</tbody></table></div>`
    :empty(icon("queues"),t("noJobs"),t("noJobsS"))}</section>`;
  $$("[data-q]",v).forEach(b=>b.onclick=()=>{state.queueId=b.dataset.q;render()});
  $$("#jobTabs .tab").forEach(b=>b.onclick=()=>{state.jobFilter=b.dataset.f;render()});
  $$("[data-replay]",v).forEach(b=>b.onclick=async()=>{
    b.disabled=true;b.textContent="↻ …";
    await mutate(`/api/jobs/${b.dataset.replay}/replay`,{method:"POST"},()=>{});
    Object.values(demo.jobs).flat().forEach(j=>{if(j.id===b.dataset.replay){j.status="waiting";j.attempts=0}});
    const dq=demo.queues.find(x=>x.id===state.queueId);if(dq&&dq.dead>0){dq.dead--;dq.waiting++}
    toast(t("replayed"),b.dataset.replay,"ok");render()});
  $("#newQueueBtn").onclick=()=>{
    modal(`${modalHead(t("createQueue"),t("createQueueS"))}<div class="modal-body">
      <label class="field"><span>${t("queueName")}</span><input id="nqName" placeholder="e.g. notifications"></label>
      <label class="field"><span>${t("concurrency")}</span><input id="nqConc" type="number" value="10" min="1"></label></div>
      <div class="modal-foot"><button class="btn" onclick="closeModal()">${t("cancel")}</button><button class="btn btn-primary" id="nqCreate">${t("createQueue")}</button></div>`);
    $("#nqCreate").onclick=async()=>{const name=$("#nqName").value.trim();if(!name)return $("#nqName").focus();
      const conc=+$("#nqConc").value||10;
      const created=await mutate("/api/queues",{method:"POST",body:JSON.stringify({name,concurrency:conc})},()=>null).catch(()=>null);
      const nq={id:created?.id||uid("q"),name,concurrency:conc,waiting:0,active:0,completed:0,failed:0,dead:0};
      demo.queues.push(nq);demo.jobs[nq.id]=[];state.queueId=nq.id;closeModal();toast(name+" ✓","","ok");render()};
  };
}

/* ── Webhooks ── */
async function vWebhooks(v){
  const [subs,delivs]=await Promise.all([
    load("/api/subscribers",()=>demo.subscribers,d=>asList(d,"subscribers")),
    load("/api/deliveries",()=>demo.deliveries,d=>asList(d,"deliveries"))]);
  v.innerHTML=`${head(t("webhooksT"),t("webhooksS"),`<button class="btn btn-primary" id="newSubBtn">${icon("plus")} ${t("newSub")}</button>`)}
  <section class="card"><div class="card-head"><h3>${t("subscribers")}</h3><span class="nav-count">${subs.length}</span></div>
  ${subs.length?`<div class="table-wrap"><table><thead><tr><th>${t("endpoint")}</th><th>${t("events")}</th><th>${t("status")}</th><th>${t("created")}</th><th></th></tr></thead>
    <tbody>${subs.map(s=>`<tr><td><span class="cell-main mono" style="font-size:13px">${esc(s.url)}</span><span class="cell-sub mono">${esc(s.id)}</span></td>
      <td>${(s.events||[]).map(e=>`<span class="pill pill-violet" style="margin-inline-end:5px">${esc(e)}</span>`).join("")}</td>
      <td>${pill(s.status||"active")}</td><td>${ago(s.created_at)}</td>
      <td><div class="row-actions"><button class="mini-btn" data-toggle="${esc(s.id)}">${s.status==="disabled"?"▶":"⏸"}</button><button class="mini-btn danger" data-del-sub="${esc(s.id)}">${t("deleteSub")}</button></div></td></tr>`).join("")}</tbody></table></div>`
    :empty(icon("webhooks"),t("noSubs"),t("noSubsS"))}</section>
  <section class="card mt"><div class="card-head"><div><h3>${t("deliveriesLog")}</h3><p>HMAC-SHA256 · ${state.lang==="ar"?"تحقق من التوقيع قبل المعالجة":"verify the signature before processing"}</p></div></div>
  ${delivs.length?`<div class="table-wrap"><table><thead><tr><th>${t("event")}</th><th>${t("endpoint")}</th><th>${t("status")}</th><th>${t("response")}</th><th>${t("signature")}</th><th>${t("deliveredAt")}</th></tr></thead>
    <tbody>${delivs.map(d=>`<tr><td class="mono cell-main" style="font-size:13px">${esc(d.event)}</td><td class="mono muted">${esc(d.url||d.endpoint||"")}</td>
      <td>${pill(d.status)}</td><td class="num" style="color:${(d.status_code||200)<300?"var(--green)":"var(--rose)"}">${d.status_code||"—"}<span class="cell-sub">${t("attempt")} ${d.attempt||1}</span></td>
      <td class="mono muted" style="font-size:12px">${esc((d.signature||"").slice(0,30))}</td><td>${ago(d.created_at)}</td></tr>`).join("")}</tbody></table></div>`
    :empty(icon("webhooks"),t("noDeliv"),t("noDelivS"))}</section>`;
  $("#newSubBtn").onclick=()=>{
    modal(`${modalHead(t("createSub"),t("createSubS"))}<div class="modal-body">
      <label class="field"><span>${t("endpointUrl")}</span><input id="nsUrl" type="url" placeholder="https://api.yourapp.dev/hooks/backline"></label>
      <label class="field"><span>${t("events")}</span><select id="nsEvents">
        <option value="charge.succeeded,charge.refunded">charge.succeeded · charge.refunded</option>
        <option value="job.completed,job.dead">job.completed · job.dead</option>
        <option value="*">* (${t("all")})</option></select></label></div>
      <div class="modal-foot"><button class="btn" onclick="closeModal()">${t("cancel")}</button><button class="btn btn-primary" id="nsCreate">${t("createSub")}</button></div>`);
    $("#nsCreate").onclick=async()=>{const url=$("#nsUrl").value.trim();if(!url)return $("#nsUrl").focus();
      const events=$("#nsEvents").value.split(",");
      const created=await mutate("/api/subscribers",{method:"POST",body:JSON.stringify({url,events})},()=>null).catch(()=>null);
      demo.subscribers.unshift({id:created?.id||uid("sub"),url,events,status:"active",created_at:new Date().toISOString()});
      closeModal();toast(t("createSub")+" ✓",url,"ok");render()};
  };
  $$("[data-del-sub]",v).forEach(b=>b.onclick=()=>confirmModal(t("deleteSub")+"?",b.dataset.delSub,t("deleteSub"),async()=>{
    await mutate("/api/subscribers/"+b.dataset.delSub,{method:"DELETE"},()=>{});
    demo.subscribers=demo.subscribers.filter(s=>s.id!==b.dataset.delSub);toast(t("deleteSub")+" ✓","","ok");render()}));
  $$("[data-toggle]",v).forEach(b=>b.onclick=()=>{const s=demo.subscribers.find(x=>x.id===b.dataset.toggle);
    if(s)s.status=s.status==="disabled"?"active":"disabled";render()});
}

/* ── Payments ── */
async function vPayments(v){
  const [charges,recon]=await Promise.all([
    load("/api/payments/charges",()=>demo.charges,d=>asList(d,"charges")),
    load("/api/payments/reconciliation",()=>demo.reconciliation)]);
  const r=recon||demo.reconciliation;
  let list=charges;if(state.query)list=list.filter(c=>JSON.stringify(c).toLowerCase().includes(state.query));
  v.innerHTML=`${head(t("paymentsT"),t("paymentsS"),`<button class="btn" id="payExport">${icon("download")} CSV</button>`)}
  <div class="grid grid-3">
    <article class="card recon"><span class="muted" style="font-weight:700;font-size:13px">${t("gross")}</span><br><strong class="big" data-money="${r.gross||0}">$0</strong><p>↑ 22.1% ${t("vsPrev")}</p></article>
    <article class="card recon"><span class="muted" style="font-weight:700;font-size:13px">${t("net")}</span><br><strong class="big" data-money="${r.net||0}">$0</strong><p>${t("refunded")}: ${money(r.refunded)} · الرسوم ${money(r.fees)}</p></article>
    <article class="card recon"><span class="muted" style="font-weight:700;font-size:13px">${t("recon")} · ${t("reconS")}</span><br>
      <strong class="big">${fmt(r.matched)}<span class="muted" style="font-size:18px"> / ${fmt(r.total)}</span></strong>
      <p>${pill(r.status||"matched")} <span style="margin-inline-start:6px">${t("payout")}: ${r.payout_at?dt(r.payout_at):"—"}</span></p>
      <ul class="check-list"><li><b class="check-ico">${icon("check")}</b> ${state.lang==="ar"?"رسوم المعالج متطابقة":"Processor fees matched"}</li><li><b class="check-ico">${icon("check")}</b> ${state.lang==="ar"?"الاستردادات مسجلة":"Refunds booked"}</li><li><b class="check-ico">${icon("check")}</b> ${state.lang==="ar"?"لا فروق عملة":"No FX differences"}</li></ul></article>
  </div>
  <section class="card mt"><div class="card-head"><h3>${t("charges")}</h3><span class="nav-count">${list.length}</span></div>
  ${list.length?`<div class="table-wrap"><table><thead><tr><th>${t("customer")}</th><th>${t("amount")}</th><th>${t("method")}</th><th>${t("status")}</th><th>${t("created")}</th><th></th></tr></thead>
    <tbody>${list.map(c=>`<tr><td><span class="cell-main">${esc(c.customer||c.customer_email||"—")}</span><span class="cell-sub mono">${esc(c.id)}</span></td>
      <td class="num">${money(c.amount,c.currency||"USD")}</td><td class="muted">${esc(c.method||"Card")}</td><td>${pill(c.status)}</td><td>${ago(c.created_at)}</td>
      <td><div class="row-actions">${c.status==="succeeded"?`<button class="mini-btn" data-refund="${esc(c.id)}">↩ ${t("refund")}</button>`:""}</div></td></tr>`).join("")}</tbody></table></div>`
    :empty("💳",t("noCharges"),t("noChargesS"))}</section>`;
  $$("[data-money]",v).forEach(el=>countUp(el,+el.dataset.money,n=>money(n)));
  $$("[data-refund]",v).forEach(b=>b.onclick=()=>confirmModal(t("refundT"),t("refundS"),t("refund"),async()=>{
    await mutate(`/api/payments/charges/${b.dataset.refund}/refund`,{method:"POST"},()=>{});
    const c=demo.charges.find(x=>x.id===b.dataset.refund);if(c){c.status="refunded";demo.reconciliation.refunded+=c.amount;demo.reconciliation.net-=c.amount}
    toast(t("refund")+" ✓",b.dataset.refund,"ok");render()},false));
  $("#payExport").onclick=()=>toast("CSV",state.lang==="ar"?"هيتبعت لإيميلك في النسخة الحقيقية":"In production this emails you the export","info");
}

/* ── Logs ── */
async function vLogs(v){
  let logs=await load("/api/logs",()=>demo.logs,d=>asList(d,"logs"));
  const kinds=["all","key","job","charge","subscriber","queue"];
  if(state.logFilter!=="all")logs=logs.filter(l=>(l.action||"").startsWith(state.logFilter));
  if(state.query)logs=logs.filter(l=>JSON.stringify(l).toLowerCase().includes(state.query));
  v.innerHTML=`${head(t("logsT"),t("logsS"))}
  <div class="toolbar"><div class="tabs" id="logTabs">${kinds.map(k=>`<button type="button" class="tab ${state.logFilter===k?"on":""}" data-f="${k}">${k==="all"?t("all"):k}</button>`).join("")}</div>
  <span class="spacer"></span><span class="muted" style="font-size:13px">${logs.length} ${state.lang==="ar"?"حدث":"events"}${state.query?" · "+t("searchResults"):""}</span></div>
  <section class="card">${logs.length?`<div class="table-wrap"><table><thead><tr><th>${t("action")}</th><th>${t("actor")}</th><th>${t("target")}</th><th>IP</th><th>${t("when")}</th></tr></thead>
    <tbody>${logs.map(l=>`<tr><td class="mono cell-main" style="font-size:13px">${esc(l.action)}</td><td class="mono muted">${esc(l.actor||"system")}</td>
      <td>${esc(l.target||"—")}</td><td class="mono muted">${esc(l.ip||"—")}</td><td>${dt(l.created_at)}<span class="cell-sub">${ago(l.created_at)}</span></td></tr>`).join("")}</tbody></table></div>`
    :empty("🗂",t("noLogs"),t("noLogsS"))}</section>`;
  $$("#logTabs .tab").forEach(b=>b.onclick=()=>{state.logFilter=b.dataset.f;render()});
}

/* ── Settings ── */
async function vSettings(v){
  const ws=state.workspace||WORKSPACES[0];
  v.innerHTML=`${head(t("settingsT"),t("settingsS"))}
  <section class="card">
    <div class="set-row"><div><h4>${t("workspace")}</h4><p>${t("workspaceS")}</p></div>
      <div class="set-ctl"><input type="text" id="setWsName" value="${esc(ws.name)}"><button class="btn btn-primary" id="setSave">${t("save")}</button></div></div>
    <div class="set-row"><div><h4>${t("appearance")}</h4><p>${t("appearanceS")}</p></div>
      <div class="set-ctl theme-pick">
        <button type="button" class="theme-opt ${state.theme==="dark"?"on":""}" data-theme-pick="dark"><div class="theme-swatch dark"></div>${t("dark")}</button>
        <button type="button" class="theme-opt ${state.theme==="light"?"on":""}" data-theme-pick="light"><div class="theme-swatch light"></div>${t("light")}</button>
      </div></div>
    <div class="set-row"><div><h4>${t("language")}</h4><p>${t("languageS")}</p></div>
      <div class="set-ctl"><div class="tabs">
        <button type="button" class="tab ${state.lang==="en"?"on":""}" data-lang-pick="en">English</button>
        <button type="button" class="tab ${state.lang==="ar"?"on":""}" data-lang-pick="ar">العربية</button></div></div></div>
    <div class="set-row"><div><h4>${t("notif")}</h4><p>${t("notifS")}</p></div>
      <div class="set-ctl"><label class="switch"><input type="checkbox" id="setNotif" ${state.notif?"checked":""}><i></i></label></div></div>
    <div class="set-row"><div><h4>${t("session")}</h4><p>${t("sessionS")} <strong>${esc(state.user?.email||"")}</strong>${state.demo?" · "+t("demoData"):""}</p></div>
      <div class="set-ctl"><button class="btn btn-danger" id="setLogout">${t("signOut")}</button></div></div>
  </section>`;
  $("#setSave").onclick=()=>{const name=$("#setWsName").value.trim();if(!name)return;
    state.workspace={...ws,name};store.set("workspace",state.workspace);updateChrome();toast(t("saved"),name,"ok")};
  $$("[data-theme-pick]",v).forEach(b=>b.onclick=()=>{state.theme=b.dataset.themePick;applyTheme();render()});
  $$("[data-lang-pick]",v).forEach(b=>b.onclick=()=>{state.lang=b.dataset.langPick;applyLang()});
  $("#setNotif").onchange=e=>{state.notif=e.target.checked;store.set("notif",state.notif);toast(t("saved"),"","ok")};
  $("#setLogout").onclick=logout;
}

/* ─────────────────────────── auth ─────────────────────────── */
let authMode="login";
function setAuthMode(mode){
  authMode=mode;
  $("#tabLogin").classList.toggle("active",mode==="login");
  $("#tabSignup").classList.toggle("active",mode==="signup");
  $(".segmented").classList.toggle("signup",mode==="signup");
  $("#nameField").hidden=mode==="login";
  $("#authHeading").textContent=mode==="login"?t("welcomeBack"):t("createTitle");
  $("#authSubHeading").textContent=mode==="login"?t("welcomeSub"):t("createSub");
  $("#authSubmit").querySelector("span").textContent=mode==="login"?t("signIn"):t("createAccount");
  $("#authPassword").autocomplete=mode==="login"?"current-password":"new-password";
  $("#authError").hidden=true;
}
function enterApp(user,workspace){
  state.user=user;state.workspace=workspace||state.workspace||WORKSPACES[0];
  store.set("user",user);store.set("workspace",state.workspace);if(state.token)store.set("token",state.token);
  $("#authView").hidden=true;$("#appView").hidden=false;
  renderNav();updateChrome();go(location.hash.replace("#","")||"overview");
  api("/api/health").then(h=>{if(h)$("#healthMeta").textContent="api.backline.dev · "+(h.latency_ms||38)+"ms"}).catch(()=>{});
}
function logout(){
  state.token=null;state.user=null;store.del("token");store.del("user");
  $("#appView").hidden=true;$("#authView").hidden=false;closeSidebar();setAuthMode("login");
}
async function doAuth(email,password,name){
  const btn=$("#authSubmit");btn.disabled=true;const orig=btn.innerHTML;btn.innerHTML="…";
  try{
    const d=await api("/api/auth/"+(authMode==="signup"?"signup":"login"),{method:"POST",body:JSON.stringify({email,password,...(name?{name}:{})})});
    state.token=d.token;setDemo(false);
    enterApp(d.user||{email,name:name||email.split("@")[0]},d.workspace?{...WORKSPACES[0],...d.workspace}:null);
    toast(t("welcome"),email,"ok");
  }catch(e){
    if(e.status===401||e.status===403||e.status===409||e.status===422){
      const err=$("#authError");err.textContent=(e.body&&(e.body.error||e.body.message))||t("errAuth");err.hidden=false;
    }else{ /* API unreachable → demo session, fully explorable */
      state.token="demo-token";setDemo(true);
      enterApp({email,name:name||(email.startsWith("demo@")?"Omar Karim":email.split("@")[0].replace(/[._-]/g," ").replace(/\b\w/g,c=>c.toUpperCase()))},null);
      toast(t("toastDemo"),t("toastDemoS"),"info");
    }
  }finally{btn.disabled=false;btn.innerHTML=orig;setAuthMode(authMode)}
}

/* ─────────────────────────── wire up ─────────────────────────── */
function init(){
  applyTheme();
  document.documentElement.lang=state.lang;document.documentElement.dir=state.lang==="ar"?"rtl":"ltr";
  $$("[data-i18n]").forEach(el=>el.textContent=t(el.dataset.i18n));
  $$("[data-i18n-ph]").forEach(el=>el.placeholder=t(el.dataset.i18nPh));
  const lbl=state.lang==="ar"?"EN":"عربي";$("#langBtn").textContent=lbl;$("#authLangBtn").textContent=lbl;

  $("#tabLogin").onclick=()=>setAuthMode("login");
  $("#tabSignup").onclick=()=>setAuthMode("signup");
  $("#revealPw").onclick=()=>{const p=$("#authPassword");p.type=p.type==="password"?"text":"password"};
  $("#authForm").onsubmit=e=>{e.preventDefault();
    const email=$("#authEmail").value.trim(),pw=$("#authPassword").value,name=$("#authName").value.trim();
    if(!email||!pw){const err=$("#authError");err.textContent=t("errAuth");err.hidden=false;return}
    doAuth(email,pw,name)};
  $("#demoBtn").onclick=()=>{$("#authEmail").value="demo@backline.dev";$("#authPassword").value="demo1234";setAuthMode("login");doAuth("demo@backline.dev","demo1234","Omar Karim")};

  const toggleTheme=()=>{state.theme=state.theme==="dark"?"light":"dark";applyTheme();if(state.route==="settings"&&state.user)render()};
  const toggleLang=()=>{state.lang=state.lang==="ar"?"en":"ar";applyLang();setAuthMode(authMode)};
  $("#themeBtn").onclick=toggleTheme;$("#authThemeBtn").onclick=toggleTheme;
  $("#langBtn").onclick=toggleLang;$("#authLangBtn").onclick=toggleLang;

  $("#logoutBtn").onclick=logout;
  $("#burgerBtn").onclick=()=>{$("#sidebar").classList.add("open");$("#scrim").hidden=false};
  $("#scrim").onclick=closeSidebar;
  $("#workspaceSwitch").onclick=e=>{e.stopPropagation();$("#wsMenu").hidden=!$("#wsMenu").hidden};
  document.addEventListener("click",e=>{if(!e.target.closest(".ws-menu,#workspaceSwitch"))$("#wsMenu").hidden=true});
  $("#wsCreate").onclick=()=>{$("#wsMenu").hidden=true;toast(t("newWorkspace"),state.lang==="ar"?"قريباً في النسخة الحقيقية":"Available on the Scale plan","info")};
  $("#quickCreate").onclick=()=>{
    modal(`${modalHead(t("create"),"")}<div class="modal-body" style="display:grid;gap:10px">
      ${[["keys","keys",t("newKey")],["queues","queues",t("newQueue")],["webhooks","webhooks",t("newSub")]].map(([r,ic,l])=>`<button class="btn" style="justify-content:flex-start;padding:15px 17px" data-qc="${r}">${icon(ic)} ${l}<span class="spacer"></span>${icon("arrow")}</button>`).join("")}
      </div>`);
    $$("[data-qc]").forEach(b=>b.onclick=()=>{closeModal();go(b.dataset.qc);
      setTimeout(()=>{const btn=$("#newKeyBtn,#newQueueBtn,#newSubBtn");if(btn)btn.click()},650)})};

  let searchTimer;
  $("#globalSearch").addEventListener("input",e=>{clearTimeout(searchTimer);
    searchTimer=setTimeout(()=>{state.query=e.target.value.trim().toLowerCase();
      if(!["keys","queues","payments","logs"].includes(state.route)&&state.query)go("logs");else render()},320)});
  document.addEventListener("keydown",e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("#globalSearch").focus()}
    if(e.key==="Escape"){closeModal();closeSidebar()}
    if(e.key==="?"&&!/input|textarea|select/i.test(document.activeElement.tagName)&&state.user)
      toast("⌘K · Esc","Search · close dialog","info")});
  window.addEventListener("hashchange",()=>{const r=location.hash.replace("#","");if(r&&r!==state.route&&NAV.some(n=>n[0]===r)){state.route=r;renderNav();updateChrome();render()}});

  if(state.user&&state.token)enterApp(state.user,state.workspace);
  else setAuthMode("login");
}
document.addEventListener("DOMContentLoaded",init);
