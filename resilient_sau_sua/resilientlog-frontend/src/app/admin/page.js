"use client";

import React, { useEffect, useMemo, useState } from "react";

/* RESILIENTLOG ADMIN CONSOLE
   PostgreSQL-backed Admin view. Session and transition records are loaded from FastAPI.
   GPS/route/alert/decision sections remain data-driven and show only persisted records.
   Business rules retained:
   - Session states: NEW, READY, RUNNING, PAUSED, COMPLETED, NO_ROUTE.
   - GPS source: DEVICE / SIMULATED; locked after tracking starts.
   - Historical alerts are historical evidence, not live flood confirmation.
   - KEEP is a logged decision. SWITCH is effective only when ACCEPTED
     and Commit_Status=SUCCESS; failed/stale switches do not change active route.
   - Admin screens are for monitoring/audit; they do not force a driver's route choice.
*/

const NAV = [
 {id:"overview",label:"Tổng quan",icon:"▦",group:"WORKSPACE"},
 {id:"sessions",label:"Quản lý Session",icon:"◷",group:"WORKSPACE"},
 {id:"routes",label:"Bản đồ & tuyến đường",icon:"⌁",group:"WORKSPACE"},
 {id:"alerts",label:"Cảnh báo lịch sử",icon:"⚠",group:"MONITORING"},
 {id:"decisions",label:"Nhật ký quyết định",icon:"⇄",group:"MONITORING"},
 {id:"versions",label:"Dataset & phiên bản",icon:"▤",group:"SYSTEM"},
 {id:"settings",label:"Cài đặt",icon:"⚙",group:"SYSTEM"}
];
const STATUS={NEW:["Mới tạo","gray"],READY:["Sẵn sàng","blue"],RUNNING:["Đang theo dõi","green"],PAUSED:["Tạm dừng","amber"],COMPLETED:["Hoàn tất","gray"],NO_ROUTE:["Không có tuyến","red"]};
const ALERT={NO_ALERT:["Không có cảnh báo","gray"],APPROACHING_HISTORICAL_EDGE:["Sắp đến vị trí lịch sử","amber"],ON_HISTORICAL_EDGE:["Trên đoạn từng ghi nhận","red"],NOT_EVALUATED:["Chưa đánh giá","gray"]};
const css=`
@import url('https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap');
*{box-sizing:border-box}body{margin:0}.rl{min-height:100vh;background:#f3f7f7;color:#18383b;font-family:'Be Vietnam Pro',Arial,sans-serif;display:flex;font-size:13px}
.rl-side{width:252px;flex-shrink:0;background:#102b2d;color:#dcebea;padding:22px 15px;display:flex;flex-direction:column}
.rl-brand{display:flex;gap:11px;align-items:center;padding:3px 10px 27px}.rl-logo{width:37px;height:37px;border-radius:11px;background:linear-gradient(140deg,#62ddd1,#168d83);display:grid;place-items:center;color:#083b38;font-size:20px;font-weight:900}.rl-brand b{font-size:14px;color:white;letter-spacing:.5px}.rl-brand small{display:block;color:#82aaa7;font-size:9px;margin-top:4px;letter-spacing:1px}
.rl-nav-label{font-size:9px;color:#6f9996;letter-spacing:1.4px;font-weight:800;padding:13px 12px 7px}.rl-nav{width:100%;border:0;background:transparent;color:#a9c5c2;display:flex;align-items:center;gap:12px;text-align:left;padding:11px 12px;border-radius:9px;margin:2px 0;font:inherit;font-size:11px;cursor:pointer}.rl-nav:hover{background:#183e3e;color:#e5ffff}.rl-nav.active{background:#1b4948;color:#83eee4;font-weight:700;box-shadow:inset 3px 0 #55d4c9}.rl-nav .ico{width:18px;text-align:center;font-size:15px}.rl-side-foot{margin-top:auto;border-top:1px solid #294e4d;padding:15px 9px 0;color:#7fa6a3;font-size:9px;line-height:1.8}
.rl-main{flex:1;min-width:0;padding:25px 30px 38px;max-width:1800px;margin:0 auto}.rl-top{display:flex;justify-content:space-between;align-items:center;gap:15px;margin-bottom:22px}.rl-crumb{font-size:9px;color:#81999a;letter-spacing:1.2px;text-transform:uppercase;font-weight:800;margin-bottom:7px}.rl-h1{font-size:24px;line-height:1.3;margin:0;font-weight:800;letter-spacing:-.6px;color:#173b3e}.rl-sub{color:#829899;font-size:11px;margin-top:6px}.rl-actions{display:flex;align-items:center;gap:9px}.rl-demo{font-size:9px;font-weight:800;color:#9a6d24;background:#fff7e7;border:1px solid #f0dfbc;padding:8px 10px;border-radius:7px}.rl-avatar{width:33px;height:33px;border-radius:50%;background:#d8efec;color:#187b73;display:grid;place-items:center;font-size:10px;font-weight:800}
.rl-btn{border:1px solid #d9e5e5;background:white;color:#31585b;padding:9px 12px;border-radius:8px;font:inherit;font-size:10px;font-weight:700;cursor:pointer}.rl-btn:hover{border-color:#56bcb2;color:#087c74}.rl-btn.primary{background:#137f77;color:white;border-color:#137f77}.rl-btn.dark{background:#173f40;color:#d8fffb;border-color:#245b58}.rl-card{background:#fff;border:1px solid #e3eceb;border-radius:12px;box-shadow:0 2px 9px #163f3c08}.rl-grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:15px}.rl-kpi{padding:15px 16px}.rl-kpi-head{display:flex;justify-content:space-between;color:#7c9293;font-size:10px;font-weight:600}.rl-kpi-icon{width:29px;height:29px;border-radius:8px;background:#e8f6f4;color:#17877e;display:grid;place-items:center}.rl-kpi-num{font-size:26px;font-weight:800;color:#183f42;margin-top:9px}.rl-kpi-foot{font-size:9px;color:#9aabab;margin-top:3px}
.rl-panel{padding:16px 17px;margin-bottom:14px}.rl-panel-head{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:13px}.rl-panel-title{font-size:12px;font-weight:800;color:#21494c}.rl-panel-note{font-size:9px;color:#92a3a4;margin-top:4px}.rl-tabs{display:flex;gap:4px;flex-wrap:wrap}.rl-tab{border:1px solid transparent;background:transparent;color:#829899;padding:7px 9px;border-radius:7px;font:inherit;font-size:9px;font-weight:700;cursor:pointer}.rl-tab.active{background:#e9f6f4;color:#127c74;border-color:#d4eeea}
.rl-filters{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin-bottom:12px}.rl-search{position:relative;flex:1;min-width:190px}.rl-search input{height:34px;width:100%;border:1px solid #dfe8e8;border-radius:7px;padding:0 10px 0 31px;font:inherit;font-size:10px;outline:none}.rl-search span{position:absolute;left:11px;top:8px;color:#8aa0a1}.rl-select{height:34px;border:1px solid #dfe8e8;border-radius:7px;background:white;padding:0 9px;color:#48676a;font:inherit;font-size:9px;outline:none}.rl-search input:focus,.rl-select:focus{border-color:#5bbcb4;box-shadow:0 0 0 2px #e4f5f2}
.rl-table-wrap{overflow:auto}.rl-table{width:100%;border-collapse:collapse;min-width:790px}.rl-table th{text-align:left;padding:10px 9px;color:#8c9fa0;font-size:8px;letter-spacing:.7px;text-transform:uppercase;border-bottom:1px solid #edf2f1;white-space:nowrap}.rl-table td{padding:11px 9px;border-bottom:1px solid #eff3f3;color:#4b696b;font-size:9px;vertical-align:middle}.rl-table tbody tr{cursor:pointer}.rl-table tbody tr:hover,.rl-table tbody tr.sel{background:#f1f9f7}.rl-table tbody tr:last-child td{border-bottom:0}.rl-id{font-weight:800;color:#1c4c4e;font-size:9px}.rl-muted{font-size:8px;color:#96a8a8;margin-top:4px}.rl-route{max-width:220px;line-height:1.5}.rl-pill{display:inline-flex;align-items:center;gap:5px;padding:5px 7px;border-radius:20px;font-size:8px;font-weight:800;white-space:nowrap}.rl-pill:before{content:'';width:5px;height:5px;border-radius:50%;background:currentColor}.rl-pill.green{background:#e8f7ef;color:#21865a}.rl-pill.blue{background:#edf4ff;color:#4779bd}.rl-pill.amber{background:#fff5e5;color:#b47a20}.rl-pill.red{background:#fff0ee;color:#c45c4f}.rl-pill.gray{background:#f0f3f3;color:#7d9091}.rl-link{border:0;background:transparent;color:#16867e;font:inherit;font-size:9px;font-weight:800;cursor:pointer}
.rl-two{display:grid;grid-template-columns:1.15fr .85fr;gap:13px}.rl-stack{display:flex;flex-direction:column;gap:10px}.rl-event{display:flex;gap:9px;align-items:flex-start}.rl-event-dot{width:7px;height:7px;border-radius:50%;margin-top:4px;flex-shrink:0;background:#dfa344}.rl-event-main{flex:1;min-width:0}.rl-event-title{font-size:9px;color:#3b5e60;font-weight:700;line-height:1.5}.rl-event-sub{font-size:8px;color:#94a4a5;margin-top:3px;line-height:1.5}.rl-time{font-size:8px;color:#9babab;white-space:nowrap}
.rl-status-line{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.rl-info-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}.rl-info-label{font-size:8px;color:#91a3a4;margin-bottom:4px}.rl-info-value{font-size:10px;color:#365b5e;font-weight:700;word-break:break-word}.rl-section{padding:14px;border:1px solid #e7eeee;border-radius:10px;background:white;margin-bottom:11px}.rl-section-title{font-size:10px;font-weight:800;color:#31575a;margin-bottom:12px}.rl-callout{background:#fff8eb;border:1px solid #f2e3c7;color:#997438;border-radius:8px;padding:9px 10px;font-size:8px;line-height:1.6;margin-top:10px}
.rl-drawer-bg{position:fixed;inset:0;background:#09242655;z-index:10;display:flex;justify-content:flex-end}.rl-drawer{width:min(570px,96vw);height:100%;overflow:auto;background:#f6fafa;padding:22px;box-shadow:-10px 0 35px #102b2d22}.rl-drawer-head{display:flex;justify-content:space-between;gap:10px;margin-bottom:17px}.rl-drawer h2{font-size:18px;margin:0;color:#173d40}.rl-log{border-left:1px solid #dce9e7;padding-left:15px;margin-left:5px;display:flex;flex-direction:column;gap:13px}.rl-log-item{position:relative}.rl-log-item:before{content:'';position:absolute;left:-20px;top:3px;width:7px;height:7px;background:#55bdb2;border:2px solid white;border-radius:50%;box-shadow:0 0 0 1px #55bdb2}.rl-log-time{font-size:8px;color:#9aabad;margin-bottom:3px}.rl-log-title{font-size:9px;color:#36585c;font-weight:700}.rl-log-sub{font-size:8px;color:#8ea0a1;margin-top:3px}
.rl-map{height:clamp(260px,42vw,410px);position:relative;overflow:hidden;border-radius:10px;background:#e9f0ed;border:1px solid #dce8e4;isolation:isolate}.rl-map-tile{position:absolute;max-width:none;user-select:none;pointer-events:none}.rl-map>svg{position:absolute;inset:0;z-index:1;width:100%;height:100%}.rl-admin-map-legend{position:absolute;left:12px;bottom:12px;z-index:2;display:flex;gap:12px;flex-wrap:wrap;max-width:calc(100% - 24px);padding:8px 11px;border:1px solid #d9e6e3;border-radius:10px;background:rgba(255,255,255,.94);box-shadow:0 2px 8px #173d3b18;font-size:9px;color:#536f70}.rl-admin-map-legend span{display:flex;align-items:center;gap:6px;min-width:0}.rl-admin-map-legend i{display:inline-block;width:16px;height:4px;flex:none;border-radius:4px;background:#118e84}.rl-admin-map-legend i.hist{background:#d56e5c}.rl-map-credit{position:absolute;right:8px;bottom:7px;z-index:2;border-radius:5px;background:#ffffffdc;padding:3px 5px;font-size:8px;color:#526b6c}
.rl-alert-item,.rl-decision-item{padding:11px 0;border-top:1px solid #eff3f3}.rl-alert-item:first-child,.rl-decision-item:first-child{border-top:0}.rl-item-title{font-size:10px;color:#35595c;font-weight:700}.rl-item-sub{font-size:8px;color:#91a2a3;margin-top:5px;line-height:1.6}.rl-empty{text-align:center;padding:28px;color:#91a4a4;font-size:10px}
.rl-version-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px}.rl-version{padding:14px;border:1px solid #e5eded;border-radius:9px;background:#fbfdfd}.rl-version b{display:block;font-size:12px;color:#275356;margin:8px 0 4px}.rl-version small{font-size:8px;color:#93a5a5}
.rl-setting-row{display:flex;justify-content:space-between;align-items:center;gap:15px;padding:13px 0;border-top:1px solid #edf2f2}.rl-setting-row:first-of-type{border-top:0}.rl-setting-title{font-size:10px;font-weight:700;color:#35585b}.rl-setting-desc{font-size:8px;color:#93a4a5;margin-top:4px}.rl-toggle{width:37px;height:21px;border:0;border-radius:20px;background:#c8d5d4;position:relative;cursor:pointer}.rl-toggle:after{content:'';position:absolute;width:15px;height:15px;border-radius:50%;background:white;top:3px;left:3px;transition:.15s}.rl-toggle.on{background:#16877e}.rl-toggle.on:after{left:19px}
.rl-footer{text-align:center;color:#9aabad;font-size:8px;padding:8px}.rl-empty-state{padding:36px;text-align:center;color:#93a4a4;font-size:10px}
@media(max-width:1050px){.rl-side{width:215px}.rl-main{padding:20px}.rl-grid4{grid-template-columns:repeat(2,1fr)}}
@media(max-width:720px){.rl{display:block}.rl-side{width:100%;padding:11px}.rl-brand{padding:0 5px 10px}.rl-nav-label,.rl-side-foot{display:none}.rl-navs{display:flex;overflow:auto}.rl-nav{white-space:nowrap;width:auto;padding:8px}.rl-main{padding:16px 12px}.rl-top{align-items:flex-start}.rl-h1{font-size:20px}.rl-demo{display:none}.rl-two{grid-template-columns:1fr}.rl-version-grid{grid-template-columns:1fr}.rl-grid4{gap:8px}.rl-kpi{padding:11px}.rl-kpi-num{font-size:22px}}
`;

function Pill({tone="gray",children}){return <span className={`rl-pill ${tone}`}>{children}</span>}
function Status({value}){const x=STATUS[value]||[value||"—","gray"];return <Pill tone={x[1]}>{x[0]}</Pill>}
function AlertState({value}){const x=ALERT[value]||["Chưa đánh giá","gray"];return <Pill tone={x[1]}>{x[0]}</Pill>}
function dt(v){if(!v)return "—";return new Date(v).toLocaleString("vi-VN",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}
function decisionText(d){if(d.status==="REJECTED_STALE")return "SWITCH · Bị từ chối (STALE)";if(d.status==="REJECTED_INVALID")return "SWITCH · Không hợp lệ";if(d.decision==="SWITCH"&&d.commit==="SUCCESS")return "SWITCH · Đã commit";if(d.decision==="SWITCH")return "SWITCH · Chưa commit";return "KEEP · Giữ tuyến"}
function decisionTone(d){return d.status!=="ACCEPTED"||d.commit==="FAILED"?"red":d.decision==="SWITCH"?"green":"blue"}

export default function ResilientLogAdminDashboard(){
 const [sessions,setSessions]=useState([]);
 const [mappingSummary,setMappingSummary]=useState(null);
 const [mappingError,setMappingError]=useState("");
 const [apiState,setApiState]=useState("loading");
 const [apiError,setApiError]=useState("");
 const loadSessions=async()=>{
  setApiState("loading"); setApiError("");
  try{
   const base=(process.env.NEXT_PUBLIC_RESILIENTLOG_API_URL||"").replace(/\/$/,"");
   const response=await fetch(`${base}/api/admin/sessions?limit=500`,{cache:"no-store"});
   const payload=await response.json();
   if(!response.ok) throw new Error(payload.detail||`API ${response.status}`);
   setSessions((payload.items||[]).map(x=>({...x,Alerts:x.Alerts||[],Decisions:x.Decisions||[],Transitions:x.Transitions||[],GPS_Samples:x.GPS_Samples||0})));
   setApiState("connected");
  }catch(err){setSessions([]);setApiState("error");setApiError(err.message||"Không kết nối được Admin API.");}
 };
 useEffect(()=>{const initial=setTimeout(()=>{void loadSessions();},0);const timer=setInterval(()=>{void loadSessions();},10000);return()=>{clearTimeout(initial);clearInterval(timer);};},[]);
 useEffect(()=>{
  let active=true;
  const loadMappings=async()=>{
   try{
    const base=(process.env.NEXT_PUBLIC_RESILIENTLOG_API_URL||"").replace(/\/$/,"");
    const response=await fetch(`${base}/api/admin/historical-mappings`,{cache:"no-store"});
    const payload=await response.json();
    if(!response.ok) throw new Error(payload.detail||`API ${response.status}`);
    if(active){setMappingSummary(payload);setMappingError("");}
   }catch(err){if(active){setMappingSummary(null);setMappingError(err.message||"Không đọc được Historical Mapping.");}}
  };
  loadMappings();const timer=setInterval(loadMappings,10000);return()=>{active=false;clearInterval(timer);};
 },[]);
 const [page,setPage]=useState("overview");
 const [selectedId,setSelectedId]=useState(null);
 const [mapSelectedId,setMapSelectedId]=useState(null);
 const [query,setQuery]=useState("");
 const [statusFilter,setStatusFilter]=useState("ALL");
 const [sourceFilter,setSourceFilter]=useState("ALL");
 const [alertFilter,setAlertFilter]=useState("ALL");
 const [decisionFilter,setDecisionFilter]=useState("ALL");
 const [tab,setTab]=useState("ALL");
 const [settings,setSettings]=useState({compact:false,notify:true,showDemo:false});
 const [toast,setToast]=useState("");
 const selected=sessions.find(s=>s.Session_ID===selectedId)||null;
 const mapSession=sessions.find(s=>s.Session_ID===mapSelectedId)||sessions.find(s=>s.Session_Status==="RUNNING")||sessions[0]||null;
 const totals=useMemo(()=>({all:sessions.length,live:sessions.filter(s=>s.Session_Status==="RUNNING").length,paused:sessions.filter(s=>s.Session_Status==="PAUSED").length,alerts:sessions.reduce((n,s)=>n+(s.Alert_Sent_Count??s.Alerts.filter(a=>a.delivery==="SENT").length),0),switches:sessions.reduce((n,s)=>n+(s.Successful_Switch_Count??s.Decisions.filter(d=>d.decision==="SWITCH"&&d.status==="ACCEPTED"&&d.commit==="SUCCESS").length),0)}),[sessions]);
 const allAlerts=sessions.flatMap(s=>s.Alerts.map(a=>({...a,session:s.Session_ID,origin:s.Origin_Name})));
 const allDecisions=sessions.flatMap(s=>s.Decisions.map(d=>({...d,session:s.Session_ID,route:s.Active_Route_ID})));
 const filtered=sessions.filter(s=>{
  const q=query.toLowerCase().trim();
  return (!q||[s.Session_ID,s.Origin_Name,s.Destination_Name,s.Active_Route_ID].some(v=>String(v||"").toLowerCase().includes(q)))&&
   (statusFilter==="ALL"||s.Session_Status===statusFilter)&&
   (sourceFilter==="ALL"||s.GPS_Source_Type===sourceFilter)&&
   (tab==="ALL"||(tab==="LIVE"&&["RUNNING","PAUSED"].includes(s.Session_Status))||(tab==="ISSUES"&&(s.Session_Status==="NO_ROUTE"||s.Alerts.some(a=>a.delivery==="SENT")||s.Decisions.some(d=>d.status!=="ACCEPTED"||d.commit==="FAILED"))));
 });
 const notify=(m)=>{setToast(m);setTimeout(()=>setToast(""),2600)};
 const exportRows=(rows,name,headers)=>{const csv=[headers.join(","),...rows.map(r=>headers.map(h=>`"${String(r[h]??"").replaceAll('"','""')}"`).join(","))].join("\n");const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);notify("Đã xuất file CSV.");};
 const exportSessions=()=>exportRows(filtered,"resilientlog-sessions.csv",["Session_ID","Session_Status","Created_At","GPS_Source_Type","Origin_Name","Destination_Name","Active_Route_ID","Graph_Version","Dataset_Version","Config_Version","GPS_Samples"]);
 const go=(id)=>{setPage(id);setSelectedId(null);setQuery("");};
 const openSession=(id)=>{setSelectedId(id);setMapSelectedId(id);};
 const navButton=(n)=><button key={n.id} className={`rl-nav ${page===n.id?"active":""}`} onClick={()=>go(n.id)}><span className="ico">{n.icon}</span>{n.label}</button>;
 const pageMeta={overview:["Tổng quan hệ thống","Theo dõi nhanh tình hình Session và các hoạt động đáng chú ý."],sessions:["Quản lý Session","Tra cứu, lọc và kiểm tra chi tiết từng phiên hoạt động."],routes:["Bản đồ & tuyến đường","Quan sát tuyến đang active và các điểm liên quan trong phiên."],alerts:["Cảnh báo lịch sử","Theo dõi các cảnh báo phát sinh từ dữ liệu ghi nhận trong quá khứ."],decisions:["Nhật ký quyết định","Kiểm tra KEEP / SWITCH, trạng thái xử lý và kết quả commit."],versions:["Dataset & phiên bản","Theo dõi phiên bản dữ liệu, graph và cấu hình được sử dụng trong Session."],settings:["Cài đặt hệ thống","Tùy chỉnh cách hiển thị dashboard Admin trong prototype."]};
 return <><style>{css}</style><div className="rl">
  <aside className="rl-side">
   <div className="rl-brand"><div className="rl-logo">R</div><div><b>RESILIENTLOG</b><small>ADMIN CONSOLE · v1.5</small></div></div>
   <div className="rl-nav-label">WORKSPACE</div><div className="rl-navs">{NAV.filter(n=>n.group==="WORKSPACE").map(navButton)}</div>
   <div className="rl-nav-label">MONITORING</div><div className="rl-navs">{NAV.filter(n=>n.group==="MONITORING").map(navButton)}</div>
   <div className="rl-nav-label">SYSTEM</div><div className="rl-navs">{NAV.filter(n=>n.group==="SYSTEM").map(navButton)}</div>
   <div className="rl-side-foot">RESILIENTLOG · ADMIN<br/>Giám sát Session · Cảnh báo · Nhật ký quyết định<br/><span style={{color:"#5ccdc2"}}>●</span> PostgreSQL · Live sync</div>
  </aside>
  <main className="rl-main">
   <header className="rl-top"><div><div className="rl-crumb">RESILIENTLOG / {page.toUpperCase()}</div><h1 className="rl-h1">{pageMeta[page][0]}</h1><div className="rl-sub">{pageMeta[page][1]}</div></div><div className="rl-actions"><span className="rl-demo">● {apiState==="connected"?"POSTGRESQL · LIVE":apiState==="error"?"API OFFLINE":"CONNECTING"}</span><button className="rl-btn" onClick={()=>page==="sessions"?exportSessions():notify("Chọn trang Session để xuất danh sách.")}>↓ Xuất dữ liệu</button><div className="rl-avatar">AD</div></div></header>

   <section className="rl-card rl-panel" style={{marginBottom:14}}>
    <div className="rl-panel-head" style={{marginBottom:0}}>
     <div><div className="rl-panel-title">Nguồn dữ liệu: PostgreSQL</div><div className="rl-panel-note">{apiState==="connected"?`Đã đồng bộ ${sessions.length} Session từ Backend · tự làm mới mỗi 10 giây`:apiState==="loading"?"Đang tải dữ liệu từ Backend...":apiError}</div></div>
     <div style={{display:"flex",alignItems:"center",gap:8}}><span className={`rl-pill ${apiState==="connected"?"green":apiState==="error"?"red":"amber"}`}>{apiState==="connected"?"CONNECTED":apiState==="error"?"API ERROR":"LOADING"}</span><button className="rl-btn" onClick={loadSessions}>↻ Làm mới</button>
     </div>
    </div>
   </section>
   {page==="overview"&&<>
    <section className="rl-grid4">
     <div className="rl-card rl-kpi"><div className="rl-kpi-head">Tổng Session <span className="rl-kpi-icon">▤</span></div><div className="rl-kpi-num">{totals.all}</div><div className="rl-kpi-foot">Đọc trực tiếp từ PostgreSQL</div></div>
     <div className="rl-card rl-kpi"><div className="rl-kpi-head">Đang theo dõi <span className="rl-kpi-icon">⌁</span></div><div className="rl-kpi-num">{totals.live}</div><div className="rl-kpi-foot">Session có trạng thái RUNNING</div></div>
     <div className="rl-card rl-kpi"><div className="rl-kpi-head">Cần chú ý <span className="rl-kpi-icon">⚠</span></div><div className="rl-kpi-num">{totals.paused+sessions.filter(s=>s.Session_Status==="NO_ROUTE").length}</div><div className="rl-kpi-foot">Tạm dừng hoặc không có tuyến</div></div>
     <div className="rl-card rl-kpi"><div className="rl-kpi-head">SWITCH đã commit <span className="rl-kpi-icon">⇄</span></div><div className="rl-kpi-num">{totals.switches}</div><div className="rl-kpi-foot">Chỉ ACCEPTED + SUCCESS</div></div>
    </section>
    <section className="rl-grid4" style={{marginTop:14}}>
     <div className="rl-card rl-kpi"><div className="rl-kpi-head">Historical Mapping</div><div className="rl-kpi-num">{mappingSummary?.total_mapping ?? "—"}</div><div className="rl-kpi-foot">{mappingError||"Số hàng đọc trực tiếp từ PostgreSQL"}</div></div>
     <div className="rl-card rl-kpi"><div className="rl-kpi-head">Cạnh lịch sử duy nhất</div><div className="rl-kpi-num">{mappingSummary?.unique_edges ?? "—"}</div><div className="rl-kpi-foot">Đếm DISTINCT Edge_ID; không suy diễn từ kịch bản</div></div>
     <div className="rl-card rl-kpi"><div className="rl-kpi-head">Gắn cờ cảnh báo</div><div className="rl-kpi-num">{mappingSummary?.alert_flagged ?? "—"}</div><div className="rl-kpi-foot">Flagged_For_Historical_Alert = YES</div></div>
     <div className="rl-card rl-kpi"><div className="rl-kpi-head">Đánh giá cảnh báo</div><div className="rl-kpi-num" style={{fontSize:17}}>{mappingSummary?.evaluation_status || "UNAVAILABLE"}</div><div className="rl-kpi-foot">Đánh giá được lưu theo từng GPS sample của Session</div></div>
    </section>
    <div className="rl-two">
     <section className="rl-card rl-panel"><div className="rl-panel-head"><div><div className="rl-panel-title">Session gần đây</div><div className="rl-panel-note">Chọn Session để mở hồ sơ chi tiết.</div></div><button className="rl-link" onClick={()=>go("sessions")}>Xem tất cả →</button></div>
      <div className="rl-table-wrap"><table className="rl-table"><thead><tr><th>Session ID</th><th>Hành trình</th><th>Trạng thái</th><th>GPS</th></tr></thead><tbody>{sessions.slice(0,5).map(s=><tr key={s.Session_ID} onClick={()=>openSession(s.Session_ID)}><td><b className="rl-id">{s.Session_ID}</b><div className="rl-muted">{dt(s.Created_At)}</div></td><td><div className="rl-route">{s.Origin_Name}<div className="rl-muted">↓ {s.Destination_Name}</div></div></td><td><Status value={s.Session_Status}/></td><td>{s.GPS_Source_Type||"—"}</td></tr>)}</tbody></table></div>
     </section>
     <section className="rl-card rl-panel"><div className="rl-panel-head"><div><div className="rl-panel-title">Cần theo dõi</div><div className="rl-panel-note">Các trạng thái cần Admin kiểm tra.</div></div></div><div className="rl-stack">
      {sessions.filter(s=>s.Session_Status==="PAUSED"||s.Session_Status==="NO_ROUTE"||s.Decisions.some(d=>d.status!=="ACCEPTED"||d.commit==="FAILED")).map(s=><div className="rl-event" key={s.Session_ID}><i className="rl-event-dot"/><div className="rl-event-main"><div className="rl-event-title">{s.Session_ID} · {STATUS[s.Session_Status][0]}</div><div className="rl-event-sub">{s.Session_Status==="NO_ROUTE"?"Không tìm thấy tuyến hợp lệ":s.Session_Status==="PAUSED"?"Phiên đang tạm dừng":"Có quyết định SWITCH chưa commit thành công"}</div><button className="rl-link" onClick={()=>openSession(s.Session_ID)}>Mở chi tiết →</button></div></div>)}
     </div></section>
    </div>
    <section className="rl-card rl-panel"><div className="rl-panel-head"><div><div className="rl-panel-title">Hoạt động gần đây</div><div className="rl-panel-note">Cảnh báo và quyết định được gắn với Session_ID.</div></div><button className="rl-link" onClick={()=>go("decisions")}>Mở nhật ký →</button></div><div className="rl-stack">{[...allAlerts.map(a=>({t:a.time,title:a.message,sub:a.session+" · "+a.note,kind:"alert"})),...allDecisions.map(d=>({t:d.time,title:decisionText(d),sub:d.session+" · Snapshot: "+d.snapshot,kind:"decision"}))].slice(0,6).map((a,i)=><div className="rl-event" key={i}><i className="rl-event-dot" style={{background:a.kind==="decision"?"#5596c8":"#dfa344"}}/><div className="rl-event-main"><div className="rl-event-title">{a.title}</div><div className="rl-event-sub">{a.sub}</div></div><span className="rl-time">{a.t}</span></div>)}</div></section>
   </>}

   {page==="sessions"&&<section className="rl-card rl-panel"><div className="rl-panel-head"><div><div className="rl-panel-title">Danh sách Session</div><div className="rl-panel-note">Tìm kiếm theo ID, điểm đi, điểm đến hoặc Active_Route_ID.</div></div><div className="rl-tabs">{[["ALL","Tất cả"],["LIVE","Đang hoạt động"],["ISSUES","Cần chú ý"]].map(([v,l])=><button className={`rl-tab ${tab===v?"active":""}`} onClick={()=>setTab(v)} key={v}>{l}</button>)}</div></div>
    <div className="rl-filters"><div className="rl-search"><span>⌕</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm Session ID, điểm đi, điểm đến..."/></div><select className="rl-select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="ALL">Mọi trạng thái</option>{Object.keys(STATUS).map(s=><option key={s} value={s}>{STATUS[s][0]}</option>)}</select><select className="rl-select" value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)}><option value="ALL">Mọi nguồn GPS</option><option value="DEVICE">DEVICE</option><option value="SIMULATED">SIMULATED</option></select><button className="rl-btn" onClick={()=>{setQuery("");setStatusFilter("ALL");setSourceFilter("ALL");setTab("ALL")}}>Đặt lại lọc</button><button className="rl-btn primary" onClick={exportSessions}>↓ CSV</button></div>
    <div className="rl-table-wrap"><table className="rl-table"><thead><tr><th>Session / Thời gian</th><th>Hành trình</th><th>Trạng thái</th><th>Nguồn GPS</th><th>Cảnh báo</th><th>GPS samples</th><th></th></tr></thead><tbody>{filtered.map(s=><tr key={s.Session_ID} onClick={()=>openSession(s.Session_ID)}><td><b className="rl-id">{s.Session_ID}</b><div className="rl-muted">{dt(s.Created_At)}</div></td><td><div className="rl-route">{s.Origin_Name}<div className="rl-muted">↓ {s.Destination_Name}</div></div></td><td><Status value={s.Session_Status}/></td><td>{s.GPS_Source_Type||"—"}</td><td><AlertState value={s.Alert_State||"NOT_EVALUATED"}/></td><td>{s.GPS_Samples}</td><td><button className="rl-link" onClick={e=>{e.stopPropagation();openSession(s.Session_ID)}}>Chi tiết ↗</button></td></tr>)}</tbody></table>{!filtered.length&&<div className="rl-empty">Không tìm thấy Session phù hợp.</div>}</div><div className="rl-panel-note" style={{marginTop:10}}>Hiển thị {filtered.length} / {sessions.length} Session.</div>
   </section>}

   {page==="routes"&&<><section className="rl-card rl-panel"><div className="rl-panel-head"><div><div className="rl-panel-title">Bản đồ giám sát tuyến</div><div className="rl-panel-note">Hình học tuyến đã lưu trong PostgreSQL, hiển thị trên nền OpenStreetMap.</div></div><select className="rl-select" value={mapSession?.Session_ID||""} onChange={e=>setMapSelectedId(e.target.value)}>{sessions.map(s=><option value={s.Session_ID} key={s.Session_ID}>{s.Session_ID}</option>)}</select></div>
    <MapPreview session={mapSession}/>
    </section>
    {mapSession&&<section className="rl-card rl-panel"><div className="rl-panel-title">Thông tin Session</div><div className="rl-info-grid" style={{marginTop:13}}><Info label="Session_ID" value={mapSession.Session_ID}/><Info label="Active_Route_ID" value={mapSession.Active_Route_ID||"Chưa có"}/><Info label="Điểm đi" value={mapSession.Origin_Name}/><Info label="Điểm đến" value={mapSession.Destination_Name}/></div><div className="rl-callout">Admin chỉ hiển thị dữ liệu đã được Backend lưu. Không có dữ liệu tuyến thì không dựng tuyến minh họa.</div></section>}</>}

   {page==="alerts"&&<section className="rl-card rl-panel"><div className="rl-panel-head"><div><div className="rl-panel-title">Cảnh báo lịch sử</div><div className="rl-panel-note">{sessions.reduce((n,s)=>n+(s.Alert_Record_Count??s.Alerts.length),0)} bản ghi trong PostgreSQL · đang hiển thị tối đa 100 bản ghi mới nhất mỗi Session.</div></div><select className="rl-select" value={alertFilter} onChange={e=>setAlertFilter(e.target.value)}><option value="ALL">Tất cả trạng thái</option><option value="SENT">Đã gửi</option><option value="SUPPRESSED_DUPLICATE">Trùng lặp / cooldown</option></select></div>
    {allAlerts.filter(a=>alertFilter==="ALL"||a.delivery===alertFilter).length?allAlerts.filter(a=>alertFilter==="ALL"||a.delivery===alertFilter).map(a=><div className="rl-alert-item" key={a.id}><div className="rl-panel-head" style={{margin:0}}><div className="rl-item-title">{a.message}</div><Pill tone={a.delivery==="SENT"?"amber":"gray"}>{a.delivery}</Pill></div><div className="rl-item-sub">{a.id} · {a.session} · {a.time}<br/>{a.state} · {a.note}</div><button className="rl-link" onClick={()=>openSession(a.session)}>Mở Session liên quan →</button></div>):<div className="rl-empty">Không có cảnh báo phù hợp với bộ lọc.</div>}
    <div className="rl-callout">Cảnh báo được tạo từ dữ liệu lịch sử. Không diễn giải thành xác nhận đường đang ngập ở thời điểm hiện tại.</div>
   </section>}

   {page==="decisions"&&<section className="rl-card rl-panel"><div className="rl-panel-head"><div><div className="rl-panel-title">Route Decision Log</div><div className="rl-panel-note">{sessions.reduce((n,s)=>n+(s.Decision_Record_Count??s.Decisions.length),0)} quyết định trong PostgreSQL · đang hiển thị tối đa 100 bản ghi mới nhất mỗi Session.</div></div><select className="rl-select" value={decisionFilter} onChange={e=>setDecisionFilter(e.target.value)}><option value="ALL">Tất cả quyết định</option><option value="KEEP">KEEP</option><option value="SWITCH">SWITCH</option><option value="FAILED">Bị từ chối / lỗi commit</option></select></div>
    {allDecisions.filter(d=>decisionFilter==="ALL"||(decisionFilter==="FAILED"?(d.status!=="ACCEPTED"||d.commit==="FAILED"):d.decision===decisionFilter)).length?allDecisions.filter(d=>decisionFilter==="ALL"||(decisionFilter==="FAILED"?(d.status!=="ACCEPTED"||d.commit==="FAILED"):d.decision===decisionFilter)).map(d=><div className="rl-decision-item" key={d.id}><div className="rl-panel-head" style={{margin:0}}><div className="rl-item-title">{d.decision} · {d.id}</div><Pill tone={decisionTone(d)}>{decisionText(d)}</Pill></div><div className="rl-item-sub">Session: {d.session} · {d.time}<br/>Decision_Status: {d.status} · Commit_Status: {d.commit}<br/>Selected_Route_ID: {d.selected} · Active_Route_ID: {d.active}<br/>Snapshot_ID: {d.snapshot}</div><button className="rl-link" onClick={()=>openSession(d.session)}>Mở Session liên quan →</button></div>):<div className="rl-empty">Không có quyết định phù hợp.</div>}
    <div className="rl-callout">Chỉ SWITCH có Decision_Status = ACCEPTED và Commit_Status = SUCCESS mới được tính là đổi tuyến thành công. KEEP không thay đổi Active_Route_ID.</div>
   </section>}

   {page==="versions"&&<><section className="rl-version-grid">{[{title:"Dataset Version",val:sessions[0]?.Dataset_Version||"—",desc:"Theo Session mới nhất từ PostgreSQL."},{title:"Graph Version",val:sessions[0]?.Graph_Version||"—",desc:"Theo Session mới nhất từ PostgreSQL."},{title:"Config Version",val:sessions[0]?.Config_Version||"—",desc:"Theo Session mới nhất từ PostgreSQL."}].map(v=><div className="rl-card rl-version" key={v.title}><div className="rl-info-label">{v.title}</div><b>{v.val}</b><small>{v.desc}</small></div>)}</section>
    <section className="rl-card rl-panel" style={{marginTop:14}}><div className="rl-panel-title">Phiên bản theo từng Session</div><div className="rl-table-wrap" style={{marginTop:10}}><table className="rl-table"><thead><tr><th>Session ID</th><th>Graph Version</th><th>Dataset Version</th><th>Config Version</th><th>Parameter Snapshot</th></tr></thead><tbody>{sessions.map(s=><tr key={s.Session_ID} onClick={()=>openSession(s.Session_ID)}><td className="rl-id">{s.Session_ID}</td><td>{s.Graph_Version||"—"}</td><td>{s.Dataset_Version||"—"}</td><td>{s.Config_Version||"—"}</td><td>{s.Parameter_Snapshot_ID||"—"}</td></tr>)}</tbody></table></div></section></>}

   {page==="settings"&&<section className="rl-card rl-panel"><div className="rl-panel-title">Tùy chỉnh giao diện Admin</div><div className="rl-panel-note">Các tùy chọn này chỉ tác động đến trải nghiệm dashboard prototype trên trang hiện tại.</div>
    {[["compact","Giao diện thu gọn","Giảm khoảng cách hiển thị ở các bảng dữ liệu."],["notify","Thông báo thao tác","Hiển thị phản hồi khi xuất file hoặc thay đổi bộ lọc."],["showDemo","Hiển thị nhãn dữ liệu demo","Nhắc rằng dữ liệu đang xem chưa kết nối backend."]].map(([k,t,d])=><div className="rl-setting-row" key={k}><div><div className="rl-setting-title">{t}</div><div className="rl-setting-desc">{d}</div></div><button aria-label={t} className={`rl-toggle ${settings[k]?"on":""}`} onClick={()=>setSettings(x=>({...x,[k]:!x[k]}))}/></div>)}
    <div className="rl-callout">Lưu ý: Dashboard đọc Session và transition log từ PostgreSQL thông qua Backend. Các mục cảnh báo, quyết định, GPS và tuyến chỉ hiển thị khi API tương ứng được triển khai và có dữ liệu thật.</div>
   </section>}
   <div className="rl-footer">RESILIENTLOG ADMIN · Session monitoring & audit · Prototype v2.0</div>
  </main>
  {selected&&<div className="rl-drawer-bg" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedId(null)}}><aside className="rl-drawer"><div className="rl-drawer-head"><div><div className="rl-crumb">SESSION DETAIL</div><h2>{selected.Session_ID}</h2><div style={{marginTop:8}}><Status value={selected.Session_Status}/></div></div><button className="rl-btn" onClick={()=>setSelectedId(null)}>✕ Đóng</button></div>
   <section className="rl-section"><div className="rl-section-title">Thông tin phiên</div><div className="rl-info-grid"><Info label="Thời điểm tạo" value={dt(selected.Created_At)}/><Info label="Bắt đầu tracking" value={dt(selected.Started_At)}/><Info label="Điểm đi" value={selected.Origin_Name}/><Info label="Điểm đến" value={selected.Destination_Name}/><Info label="Cách chọn điểm đi" value={selected.Origin_Selection_Method}/><Info label="Nguồn GPS" value={selected.GPS_Source_Type||"Chưa chọn"}/><Info label="Active_Route_ID" value={selected.Active_Route_ID||"Chưa có"}/><Info label="GPS samples" value={selected.GPS_Samples}/></div></section>
   <section className="rl-section"><div className="rl-section-title">Khớp điểm vào mạng đường</div>{["ORIGIN","DESTINATION"].map(role=>{const ep=selected.Endpoint_Resolutions?.[role];return <div className="rl-item-sub" key={role} style={{marginBottom:10}}><b>{role==="ORIGIN"?"Điểm đi":"Điểm đến"}:</b> {ep?`${ep.Endpoint_Label} → OSM Node ${ep.Matched_Node_ID}${ep.Snap_Distance_m==null?"":` · lệch ${ep.Snap_Distance_m} m`}`:"Session cũ chưa có bản ghi tọa độ khớp."}{ep?.Input_Latitude!=null&&ep?.Input_Longitude!=null?<><br/>Tọa độ nguồn: {Number(ep.Input_Latitude).toFixed(6)}, {Number(ep.Input_Longitude).toFixed(6)} · {ep.Resolution_Method}</>:null}{ep?.Source_URL?<><br/><a href={ep.Source_URL} target="_blank" rel="noreferrer">Mở nguồn bản đồ</a></>:null}</div>})}</section>
   <section className="rl-section"><div className="rl-section-title">Phiên bản & cấu hình</div><div className="rl-info-grid"><Info label="Graph_Version" value={selected.Graph_Version}/><Info label="Dataset_Version" value={selected.Dataset_Version}/><Info label="Config_Version" value={selected.Config_Version}/><Info label="Parameter_Snapshot_ID" value={selected.Parameter_Snapshot_ID||"Chưa có"}/></div></section>
   <section className="rl-section"><div className="rl-section-title">Cảnh báo của Session</div><div className="rl-status-line"><Info label="Alert_Evaluation_Status" value={selected.Alert_Evaluation_Status}/><AlertState value={selected.Alert_State||"NOT_EVALUATED"}/></div>{selected.Alerts.length?selected.Alerts.map(a=><div className="rl-alert-item" key={a.id}><div className="rl-item-title">{a.message}</div><div className="rl-item-sub">{a.id} · {a.time} · {a.state}<br/>{a.delivery} · {a.note}</div></div>):<div className="rl-item-sub">Không có bản ghi cảnh báo.</div>}<div className="rl-callout">Cảnh báo lịch sử không xác nhận tình trạng ngập hiện tại.</div></section>
   <section className="rl-section"><div className="rl-section-title">ROUTE_DECISION_LOG</div>{selected.Decisions.length?selected.Decisions.map(d=><div className="rl-decision-item" key={d.id}><div className="rl-item-title">{d.decision} · {d.id} <Pill tone={decisionTone(d)}>{d.status}</Pill></div><div className="rl-item-sub">Thời gian: {d.time}<br/>Commit_Status: {d.commit}<br/>Snapshot_ID: {d.snapshot}<br/>Selected_Route_ID: {d.selected}<br/>Active_Route_ID: {d.active}</div></div>):<div className="rl-item-sub">Chưa có quyết định KEEP / SWITCH.</div>}<div className="rl-callout">SWITCH bị từ chối hoặc commit thất bại không được xem là đã đổi tuyến. Chỉ ACCEPTED + SUCCESS xác nhận Active_Route_ID được cập nhật.</div></section>
   <section className="rl-section"><div className="rl-section-title">SESSION_STATUS_TRANSITION_LOG</div><div className="rl-log">{selected.Transitions.map((t,i)=><div className="rl-log-item" key={i}><div className="rl-log-time">{t.time}</div><div className="rl-log-title">{t.from} → {t.to}</div><div className="rl-log-sub">{t.reason}</div></div>)}</div></section>
   <div className="rl-footer">Admin chỉ giám sát và truy vết · Không ép đổi tuyến hoặc thay GPS source.</div>
  </aside></div>}
  {toast&&<div style={{position:"fixed",bottom:20,right:22,zIndex:30,background:"#153f40",color:"#e4fffb",padding:"11px 15px",borderRadius:9,fontSize:10,boxShadow:"0 5px 20px #0002"}}>{toast}</div>}
 </div></>;
}
function Info({label,value}){return <div><div className="rl-info-label">{label}</div><div className="rl-info-value">{value??"—"}</div></div>}
function MapPreview({session}){
 const coordinates=(session?.Route_Geometry||[]).map((point)=>Array.isArray(point)?{lon:Number(point[0]),lat:Number(point[1])}:null).filter((point)=>Number.isFinite(point?.lon)&&Number.isFinite(point?.lat));
 const width=900,height=360,padX=52,padY=44;
 const tilePoint=(point,zoom)=>{const n=2**zoom,x=(point.lon+180)/360*n*256,lat=Math.max(-85.05112878,Math.min(85.05112878,point.lat))*Math.PI/180,y=(1-Math.asinh(Math.tan(lat))/Math.PI)/2*n*256;return {x,y}};
 let zoom=16,world=[];
 if(coordinates.length){for(let candidate=19;candidate>=11;candidate--){const points=coordinates.map(p=>tilePoint(p,candidate)),spanX=Math.max(...points.map(p=>p.x))-Math.min(...points.map(p=>p.x)),spanY=Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y));zoom=candidate;world=points;if(spanX<=720&&spanY<=230)break;}}
 const minX=world.length?Math.min(...world.map(p=>p.x)):0,maxX=world.length?Math.max(...world.map(p=>p.x)):1,minY=world.length?Math.min(...world.map(p=>p.y)):0,maxY=world.length?Math.max(...world.map(p=>p.y)):1;
 const scale=Math.min((width-padX*2)/Math.max(1,maxX-minX),(height-padY*2)/Math.max(1,maxY-minY));
 const project=(point)=>{const p=tilePoint(point,zoom);return [padX+(p.x-minX)*scale,padY+(p.y-minY)*scale]};
 const path=coordinates.map((point,index)=>{const [x,y]=project(point);return `${index?"L":"M"}${x} ${y}`}).join(" ");
 const historical=(session?.Historical_Edges||[]).map((edge)=>({edge,...Object.fromEntries(project({lon:Number(edge.longitude),lat:Number(edge.latitude)}).map((v,i)=>[i?"y":"x",v]))})).filter(point=>Number.isFinite(point.x)&&Number.isFinite(point.y));
 const tiles=[];
 if(world.length){const minTileX=Math.floor(minX/256)-1,maxTileX=Math.floor(maxX/256)+1,minTileY=Math.max(0,Math.floor(minY/256)-1),maxTileY=Math.min(2**zoom-1,Math.floor(maxY/256)+1);for(let x=minTileX;x<=maxTileX;x++)for(let y=minTileY;y<=maxTileY;y++){const left=padX+(x*256-minX)*scale,top=padY+(y*256-minY)*scale;tiles.push({x:(x+2**zoom)%(2**zoom),y,left,top});}}
 return <div className="rl-map">{tiles.map(tile=><img className="rl-map-tile" key={`${zoom}-${tile.x}-${tile.y}`} src={`https://tile.openstreetmap.org/${zoom}/${tile.x}/${tile.y}.png`} alt="" draggable="false" style={{left:`${tile.left/width*100}%`,top:`${tile.top/height*100}%`,width:`${256*scale/width*100}%`,height:`${256*scale/height*100}%`}}/>)}<svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Tuyến đã lưu của Session trên bản đồ OpenStreetMap">{path?<><path d={path} fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round"/><path d={path} fill="none" stroke="#118e84" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/><circle cx={project(coordinates[0])[0]} cy={project(coordinates[0])[1]} r="9" fill="#fff" stroke="#087f80" strokeWidth="4"/><circle cx={project(coordinates[coordinates.length-1])[0]} cy={project(coordinates[coordinates.length-1])[1]} r="9" fill="#fff" stroke="#087f80" strokeWidth="4"/>{historical.map((point,index)=><g key={`${point.edge.mappingId}-${index}`}><circle cx={point.x} cy={point.y} r="9" fill="#fff4e5" stroke="#d56e5c" strokeWidth="3"/><text x={point.x} y={point.y+4} textAnchor="middle" fontSize="11" fontWeight="800" fill="#9f5548">!</text></g>)}</>:<text x="450" y="180" textAnchor="middle" fill="#789092" fontSize="14">Session này chưa có hình học tuyến được lưu.</text>}</svg><div className="rl-admin-map-legend"><span><i/>Tuyến active đã lưu</span><span><i className="hist"/>Cạnh lịch sử ứng viên</span></div><div className="rl-map-credit">© OpenStreetMap contributors</div></div>
}
