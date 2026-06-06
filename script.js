/* ══════════════════════════════════════════════════════════
   BENTE ANALYTICS — Police Command System
   script.js  |  Police-first operational logic
   ══════════════════════════════════════════════════════════ */
'use strict';

/* ── State ────────────────────────────────────────────────── */
let map, heatLayer, markerLayer, currentRiskFilter = 'ALL';
let chartInstances = {}, mapInitialized = false;
let currentInvRows = [];

/* ── Helpers ──────────────────────────────────────────────── */
const $ = id => document.getElementById(id);

const RC = f => f==='CRITICAL'?'#e82020':f==='HIGH'?'#ff4040':f==='ELEVATED'?'#f5c518':'#27c45a';
const DC = d => d>=85?'#e82020':d>=70?'#ff4040':d>=55?'#f5c518':d>=40?'#4ab5ff':'#27c45a';
const H  = h => h===0?'12AM':h<12?`${h}AM`:h===12?'12PM':`${h-12}PM`;

function actionLabel(flag) {
  if (flag==='CRITICAL') return 'IMMEDIATE RESPONSE';
  if (flag==='HIGH')     return 'MONITOR CLOSELY';
  if (flag==='ELEVATED') return 'ROUTINE PATROL';
  return 'NO ACTION REQUIRED';
}

function actionEmoji(flag) {
  if (flag==='CRITICAL') return '🚨';
  if (flag==='HIGH')     return '⚠';
  if (flag==='ELEVATED') return '👁';
  return '✅';
}

function whyRisk(v) {
  if (v.top_flag==='CRITICAL') return `Density ≥85 (avg ${v.avg_density}), ${v.critical} critical incidents. ${v.vc} with avg dwell ${v.avg_dwell}min — crowd not dispersing.`;
  if (v.top_flag==='HIGH')     return `Density ≥70 (avg ${v.avg_density}), ${v.high} high-risk incidents. Pattern indicates escalation risk.`;
  if (v.top_flag==='ELEVATED') return `Density ≥55 (avg ${v.avg_density}). Recurring elevated activity — pre-emptive patrol recommended.`;
  return `Density ${v.avg_density} — within normal operating parameters.`;
}

function mcColor(val, max) {
  const t = Math.min(val/max,1);
  if(t<.33) return `rgba(74,181,255,${.18+t*1.1})`;
  if(t<.66) return `rgba(245,197,24,${.3+t*.9})`;
  return `rgba(232,32,32,${.4+t*.6})`;
}

function destroyChart(id) { if(chartInstances[id]){chartInstances[id].destroy();delete chartInstances[id];} }
function makeChart(id,cfg) { destroyChart(id); const c=$(id); if(!c)return null; const ch=new Chart(c,cfg); chartInstances[id]=ch; return ch; }

const CHART_DEFAULTS = {
  responsive:true, maintainAspectRatio:false,
  plugins:{legend:{display:false},tooltip:{backgroundColor:'rgba(4,9,16,.95)',titleFont:{family:"'JetBrains Mono'"},bodyFont:{family:"'JetBrains Mono'"},borderColor:'rgba(74,181,255,.3)',borderWidth:1}},
  scales:{
    x:{grid:{color:'rgba(255,255,255,.04)'},ticks:{color:'#3d5580',font:{family:"'JetBrains Mono'",size:9},maxRotation:0}},
    y:{grid:{color:'rgba(255,255,255,.04)'},ticks:{color:'#3d5580',font:{family:"'JetBrains Mono'",size:9}}}
  }
};

/* ── Clock + ticker ───────────────────────────────────────── */
function updateClock() {
  const n=new Date(),hh=String(n.getHours()).padStart(2,'0'),mm=String(n.getMinutes()).padStart(2,'0'),ss=String(n.getSeconds()).padStart(2,'0');
  const el=$('nav-clock'); if(el) el.textContent=`${hh}:${mm}:${ss}`;
}
setInterval(updateClock,1000); updateClock();

function updateTicker() {
  const el=$('alert-ticker'); if(!el) return;
  const critVenues=VENUES.filter(v=>v.top_flag==='CRITICAL').slice(0,3);
  if(critVenues.length) el.textContent=`🔴 CRITICAL: ${critVenues.map(v=>v.name).join(' · ')}`;
}
setTimeout(updateTicker,500);

/* ── Navigation ───────────────────────────────────────────── */
function showPage(name) {
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-tab,.sb-icon').forEach(b=>b.classList.remove('active'));
  const pg=$(`page-${name}`); if(pg) pg.classList.add('active');
  const nt=$(`nt-${name}`); if(nt) nt.classList.add('active');
  const si=$(`sbi-${name}`); if(si) si.classList.add('active');
  if(name==='heatmap'&&!mapInitialized){setTimeout(initMap,80);mapInitialized=true;}
}

/* ══════════════════════════════════════════════════════════
   COMMAND CENTER
══════════════════════════════════════════════════════════ */
function renderCommand() {
  const zF=$('cmd-zone')?.value||'', fF=$('cmd-flag')?.value||'', hR=$('cmd-hrange')?.value||'';
  let data=[...VENUES];
  if(zF) data=data.filter(v=>v.pz===zF);
  if(fF) data=data.filter(v=>v.top_flag===fF);

  const critical=data.filter(v=>v.top_flag==='CRITICAL').length;
  const high=data.filter(v=>v.top_flag==='HIGH').length;

  // Operational status banner
  const statusEl=$('op-status-text');
  if(statusEl){
    if(critical>20)      statusEl.textContent=`⚠ ELEVATED THREAT — ${critical} venues require IMMEDIATE RESPONSE`;
    else if(critical>10) statusEl.textContent=`🔴 ${critical} CRITICAL VENUES ACTIVE — Deploy resources now`;
    else if(critical>0)  statusEl.textContent=`🟠 ${critical} Critical + ${high} High Risk — Heightened patrols in effect`;
    else                 statusEl.textContent=`🟢 NORMAL OPERATIONS — All zones within acceptable parameters`;
    statusEl.style.color=critical>0?'var(--red)':high>5?'var(--red2)':'var(--green)';
  }

  // KPIs
  $('kpi-critical').textContent=critical;
  $('kpi-high').textContent=high;
  // Update dispatch bar stats
  const dsCallsEl = $('ds-calls'); if(dsCallsEl) dsCallsEl.textContent = data.reduce((s,v)=>s+v.total_checkins,0).toLocaleString();
  const dsCritEl  = $('ds-critical'); if(dsCritEl) dsCritEl.textContent = critical;

  $('kpi-venues').textContent=data.length;
  $('kpi-venues-sub').textContent=`of ${VENUES.length} monitored locations`;

  // Next peak hour
  const now=new Date().getHours();
  let nextPeak=-1,bestCrit=0;
  for(let i=1;i<=8;i++){const h=(now+i)%24;const c=HOUR_STATS[h]?.critical||0;if(c>bestCrit){bestCrit=c;nextPeak=h;}}
  $('kpi-peak').textContent=nextPeak>=0?H(nextPeak):'--';
  $('kpi-peak-sub').textContent=nextPeak>=0?`${bestCrit} incidents expected`:'--';

  // Crowd density timeline chart
  const densData=Array.from({length:24},(_,i)=>HOUR_STATS[i]?.avg_density||0);
  const critBg=densData.map(v=>v>=85?'rgba(232,32,32,.15)':'rgba(0,0,0,0)');
  makeChart('ch-density-time',{
    type:'line',
    data:{
      labels:Array.from({length:24},(_,i)=>H(i)),
      datasets:[
        {data:densData,borderColor:'#4ab5ff',backgroundColor:'rgba(74,181,255,.07)',fill:true,tension:.4,pointRadius:densData.map(v=>v>=85?4:1.5),pointBackgroundColor:densData.map(v=>v>=85?'#e82020':'#4ab5ff'),borderWidth:2},
        {data:Array(24).fill(85),borderColor:'rgba(232,32,32,.35)',backgroundColor:'transparent',borderWidth:1,borderDash:[5,4],pointRadius:0}
      ]
    },
    options:{...CHART_DEFAULTS,scales:{x:CHART_DEFAULTS.scales.x,y:{...CHART_DEFAULTS.scales.y,min:0,max:100}},plugins:{...CHART_DEFAULTS.plugins,annotation:{}}}
  });

  // Density action guidance strip
  const peakHr=Object.entries(HOUR_STATS).sort((a,b)=>b[1].critical-a[1].critical)[0];
  const gEl=$('density-guidance');
  if(gEl&&peakHr){
    const ph=parseInt(peakHr[0]),ps=peakHr[1];
    gEl.innerHTML=`<div style="display:flex;gap:8px;font-family:var(--mono);font-size:9px;flex-wrap:wrap;">
      <span style="color:var(--t3);">PEAK RISK HOUR:</span><span style="color:var(--red);font-weight:700;">${H(ph)}</span>
      <span style="color:var(--t3);">|</span>
      <span style="color:var(--t3);">CRITICAL INCIDENTS:</span><span style="color:var(--red2);">${ps.critical}</span>
      <span style="color:var(--t3);">|</span>
      <span style="color:var(--amber);">→ Pre-deploy resources by ${H((ph-1+24)%24)} for ${H(ph)} crowd surge</span>
    </div>`;
  }

  // Live Incident Feed
  const feedEl=$('cmd-incident-feed');
  if(feedEl){
    const topInc=[...data].filter(v=>v.top_flag==='CRITICAL'||v.top_flag==='HIGH')
      .sort((a,b)=>b.critical*3+b.high*2-(a.critical*3+a.high*2)).slice(0,14);
    feedEl.innerHTML=topInc.map(v=>`
      <div class="incident-item ${v.top_flag}" onclick="investigateVenue('${v.name}')">
        <div class="ii-flag" style="background:${RC(v.top_flag)};box-shadow:0 0 5px ${RC(v.top_flag)};"></div>
        <div class="ii-body">
          <div class="ii-venue">${v.name}</div>
          <div class="ii-where">📍 ${v.pz} · ${v.vc}</div>
          <div>
            <span class="ii-action ${v.top_flag}">${actionEmoji(v.top_flag)} ${actionLabel(v.top_flag)}</span>
          </div>
        </div>
        <div>
          <div class="ii-density" style="color:${DC(v.avg_density)};">${v.avg_density}</div>
          <div class="ii-density-sub">density</div>
          <div style="font-family:var(--mono);font-size:8px;color:var(--t3);margin-top:4px;text-align:right;">🔴${v.critical}</div>
        </div>
      </div>`).join('');
  }

  // Zone status panel
  const zoneEl=$('cmd-zone-status');
  if(zoneEl){
    const zd={};
    data.forEach(v=>{if(!zd[v.pz])zd[v.pz]={crit:0,high:0};zd[v.pz].crit+=v.critical;zd[v.pz].high+=v.high;});
    const sorted=Object.entries(zd).sort((a,b)=>b[1].crit-a[1].crit).slice(0,8);
    const maxC=Math.max(...sorted.map(([,d])=>d.crit),1);
    zoneEl.innerHTML=sorted.map(([z,d])=>{
      const action=d.crit>80?'DEPLOY NOW':d.crit>40?'MONITOR':d.crit>15?'PATROL':'OK';
      const ac=d.crit>80?'var(--red)':d.crit>40?'var(--red2)':d.crit>15?'var(--amber)':'var(--green)';
      const short=z.replace('Zone ','').split('—')[0].trim();
      return `<div class="zone-row">
        <div class="zone-name">${short}</div>
        <div class="zone-bar-wrap"><div class="zone-bar-fill" style="width:${(d.crit/maxC*100).toFixed(0)}%;background:linear-gradient(90deg,#e82020,#ff4040);"></div></div>
        <div class="zone-badge" style="color:${ac};">${d.crit}</div>
        <div class="zone-action" style="background:rgba(0,0,0,.3);border:1px solid ${ac}30;color:${ac};">${action}</div>
      </div>`;
    }).join('');
  }

  // Risk donut
  const ft={CRITICAL:0,HIGH:0,ELEVATED:0,NORMAL:0};
  data.forEach(v=>ft[v.top_flag]=(ft[v.top_flag]||0)+1);
  makeChart('ch-risk-donut',{type:'doughnut',data:{labels:['Critical','High','Elevated','Normal'],datasets:[{data:[ft.CRITICAL,ft.HIGH,ft.ELEVATED,ft.NORMAL],backgroundColor:['rgba(232,32,32,.7)','rgba(255,64,64,.6)','rgba(245,197,24,.6)','rgba(39,196,90,.5)'],borderColor:['#e82020','#ff4040','#f5c518','#27c45a'],borderWidth:1}]},options:{responsive:true,maintainAspectRatio:false,cutout:'72%',plugins:{legend:{display:false},tooltip:CHART_DEFAULTS.plugins.tooltip}}});
  const dsEl=$('risk-donut-stats');
  if(dsEl) dsEl.innerHTML=[['CRITICAL','#e82020','DEPLOY'],['HIGH','#ff4040','MONITOR'],['ELEVATED','#f5c518','PATROL'],['NORMAL','#27c45a','OK']].map(([f,c,a])=>`
    <div style="display:flex;align-items:center;gap:6px;margin-bottom:5px;">
      <div style="width:7px;height:7px;border-radius:50%;background:${c};flex-shrink:0;"></div>
      <span style="font-family:var(--mono);font-size:9px;color:var(--t3);flex:1;">${f}</span>
      <span style="font-family:var(--cond);font-size:12px;font-weight:700;color:${c};">${ft[f]}</span>
      <span style="font-family:var(--mono);font-size:8px;color:${c};background:${c}18;padding:1px 4px;border-radius:2px;">${a}</span>
    </div>`).join('');

  // Officer action cards
  const acEl=$('cmd-action-cards');
  if(acEl){
    const immVenues=data.filter(v=>v.top_flag==='CRITICAL');
    const monVenues=data.filter(v=>v.top_flag==='HIGH');
    const patVenues=data.filter(v=>v.top_flag==='ELEVATED');
    const okVenues =data.filter(v=>v.top_flag==='NORMAL');
    acEl.innerHTML=`
      <div class="action-card imm" onclick="filterToAction('CRITICAL')">
        <div class="action-card-icon">🚨</div>
        <div class="action-card-count" style="color:var(--red);">${immVenues.length}</div>
        <div class="action-card-info">
          <div class="action-card-title" style="color:var(--red);">IMMEDIATE RESPONSE</div>
          <div class="action-card-why">Crowd ≥85. Officers must respond now. ${immVenues.slice(0,2).map(v=>v.name).join(', ')}${immVenues.length>2?'…':''}</div>
        </div>
      </div>
      <div class="action-card mon" onclick="filterToAction('HIGH')">
        <div class="action-card-icon">⚠</div>
        <div class="action-card-count" style="color:var(--red2);">${monVenues.length}</div>
        <div class="action-card-info">
          <div class="action-card-title" style="color:var(--red2);">MONITOR CLOSELY</div>
          <div class="action-card-why">Crowd 70–84. Heightened patrol. Potential to escalate to Critical.</div>
        </div>
      </div>
      <div class="action-card pat" onclick="filterToAction('ELEVATED')">
        <div class="action-card-icon">👁</div>
        <div class="action-card-count" style="color:var(--amber);">${patVenues.length}</div>
        <div class="action-card-info">
          <div class="action-card-title" style="color:var(--amber);">ROUTINE PATROL</div>
          <div class="action-card-why">Crowd 55–69. Normal operations with awareness. Standard patrol frequency.</div>
        </div>
      </div>
      <div class="action-card none">
        <div class="action-card-icon">✅</div>
        <div class="action-card-count" style="color:var(--green);">${okVenues.length}</div>
        <div class="action-card-info">
          <div class="action-card-title" style="color:var(--green);">NO ACTION REQUIRED</div>
          <div class="action-card-why">Crowd below 55. Venue operating normally. No police intervention needed.</div>
        </div>
      </div>`;
  }

  // Peak periods
  const ppEl=$('cmd-peak-periods');
  if(ppEl){
    const periods=[
      {label:'Late Night',hrs:[22,23,0,1],icon:'🌙'},
      {label:'Evening',hrs:[18,19,20,21],icon:'🌆'},
      {label:'Happy Hour',hrs:[17,18],icon:'🍺'},
      {label:'Afternoon',hrs:[13,14,15,16],icon:'🌤'},
      {label:'Morning',hrs:[6,7,8,9],icon:'☀'},
    ];
    const maxC=Math.max(...periods.map(p=>p.hrs.reduce((s,h)=>s+(HOUR_STATS[h]?.critical||0),0)),1);
    ppEl.innerHTML=periods.map(p=>{
      const c=p.hrs.reduce((s,h)=>s+(HOUR_STATS[h]?.critical||0),0);
      const avgD=p.hrs.reduce((s,h)=>s+(HOUR_STATS[h]?.avg_density||0),0)/p.hrs.length;
      const rec=c>40?'Pre-deploy':c>20?'Add patrols':'Monitor';
      const rc=c>40?'var(--red)':c>20?'var(--amber)':'var(--green)';
      return `<div class="zone-row">
        <span style="font-size:14px;">${p.icon}</span>
        <div class="zone-name" style="width:80px;color:var(--t2);font-size:9px;">${p.label}</div>
        <div class="zone-bar-wrap"><div class="zone-bar-fill" style="width:${(c/maxC*100).toFixed(0)}%;background:${rc};"></div></div>
        <div style="font-family:var(--cond);font-size:11px;font-weight:700;color:${DC(avgD)};min-width:28px;text-align:center;">${avgD.toFixed(0)}</div>
        <div style="font-family:var(--mono);font-size:8px;padding:1px 5px;border-radius:2px;background:${rc}18;color:${rc};">${rec}</div>
      </div>`;
    }).join('');
  }

  // Risk scoring guide
  const rgEl=$('cmd-risk-guide');
  if(rgEl) rgEl.innerHTML=[
    {f:'CRITICAL',c:'var(--red)',   title:'CRITICAL — Density ≥85',   why:'Extreme crowding. High risk of incident, injury, or crime. Officers must respond immediately.'},
    {f:'HIGH',    c:'var(--red2)',  title:'HIGH — Density 70–84',      why:'Elevated crowding. Alcohol service or late-night activity. Close monitoring, ready to escalate.'},
    {f:'ELEVATED',c:'var(--amber)', title:'ELEVATED — Density 55–69',  why:'Above-average foot traffic. Recurring patterns. Standard patrols with situational awareness.'},
    {f:'NORMAL',  c:'var(--green)', title:'NORMAL — Density <55',      why:'Within safe operating parameters. No police action required unless behavior changes.'},
  ].map(({c,title,why})=>`
    <div class="risk-guide-item">
      <div class="rg-dot" style="background:${c};box-shadow:0 0 5px ${c};"></div>
      <div class="rg-body">
        <div class="rg-title" style="color:${c};">${title}</div>
        <div class="rg-why">${why}</div>
      </div>
    </div>`).join('');
}

function filterToAction(flag) { showPage('watchlist'); setTimeout(()=>{const el=$('wl-flag');if(el)el.value=flag;renderWatchlist();},100); }
function resetCommand() { ['cmd-zone','cmd-flag','cmd-hrange'].forEach(id=>{const e=$(id);if(e)e.value='';}); renderCommand(); }

/* ══════════════════════════════════════════════════════════
   LIVE HEATMAP
══════════════════════════════════════════════════════════ */
function initMap() {
  map=L.map('map',{zoomControl:true,attributionControl:false}).setView([40.71,-74.005],13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18}).addTo(map);
  markerLayer=L.layerGroup().addTo(map);
  updateHeatmap('ALL');
  buildRPFeed();
  renderZoneBar();
}

function setRiskFilter(risk) {
  currentRiskFilter=risk;
  document.querySelectorAll('.risk-pill').forEach(b=>b.classList.remove('active'));
  const btn=$(`rp-${risk}`); if(btn) btn.classList.add('active');
  updateHeatmap(risk); buildRPFeed(risk);
}

function updateHeatmap(risk) {
  if(!map) return;
  if(heatLayer){map.removeLayer(heatLayer);heatLayer=null;}
  markerLayer.clearLayers();

  let venues = risk==='ALL' ? VENUES : VENUES.filter(v=>v.top_flag===risk);

  // Heat layer — all filtered venues
  const heatPoints = venues.map(v=>[v.lat, v.lng, Math.min(v.avg_density/100,1)]);
  heatLayer = L.heatLayer(heatPoints,{
    radius:28, blur:22, maxZoom:17,
    gradient:{0:'#001133',0.25:'#002266',0.5:'#4ab5ff',0.75:'#f5c518',1:'#e82020'}
  }).addTo(map);

  // ── Markers for ALL 4 risk levels ──────────────────────
  // Critical & High: large red pulsing dot
  // Elevated: medium gold dot
  // Normal: small green dot (limited count)
  const markerVenues = risk==='ALL'
    ? [...venues.filter(v=>v.top_flag==='CRITICAL').slice(0,60),
       ...venues.filter(v=>v.top_flag==='HIGH').slice(0,50),
       ...venues.filter(v=>v.top_flag==='ELEVATED').slice(0,30),
       ...venues.filter(v=>v.top_flag==='NORMAL').slice(0,15)]
    : venues.slice(0,100);

  markerVenues.forEach(v=>{
    const isCritHigh = v.top_flag==='CRITICAL' || v.top_flag==='HIGH';
    const isNormal   = v.top_flag==='NORMAL';
    const c = RC(v.top_flag);
    // Size: critical=14, high=12, elevated=9, normal=7
    const sz = v.top_flag==='CRITICAL'?14 : v.top_flag==='HIGH'?12 : v.top_flag==='ELEVATED'?9 : 7;
    const glow = isCritHigh ? `box-shadow:0 0 10px ${c},0 0 22px ${c}66;` : '';
    const pulse = isCritHigh
      ? `animation:markerPulse 1.4s infinite;`
      : '';
    const iconHtml = `<div style="
      width:${sz}px;height:${sz}px;border-radius:50%;
      background:${c};border:2px solid ${c == '#27c45a' ? 'rgba(39,196,90,.6)' : c};
      ${glow}${pulse}
      position:relative;
    "></div>`;
    const icon = L.divIcon({
      html: iconHtml,
      className:'',
      iconSize:[sz,sz],
      iconAnchor:[sz/2,sz/2]
    });
    L.marker([v.lat,v.lng],{icon})
      .addTo(markerLayer)
      .bindPopup(mapPopupHTML(v), {className:'map-dp-popup', maxWidth:260, offset:[0,-4]});
  });

  const hcEl=$('hm-venue-count');
  if(hcEl) hcEl.textContent=`${venues.length} venues`;
  const rpEl=$('rp-count');
  if(rpEl) rpEl.textContent=venues.filter(v=>v.top_flag==='CRITICAL'||v.top_flag==='HIGH').length;
}

function mapPopupHTML(v) {
  const flagColor = RC(v.top_flag);
  const dColor    = DC(v.avg_density);
  // Find sample data for this venue
  const vRows = SAMPLE_ROWS.filter(r=>r.vn===v.name).slice(0,50);
  const engagement = vRows.length ? (vRows.reduce((s,r)=>s+r.cd,0)/vRows.length).toFixed(1) : v.avg_density;
  const popularity = Math.round(v.avg_density * 0.85 + v.total_checkins * 0.01).toFixed(1);

  const rows = [
    { label:'CHECK-INS',      val:v.total_checkins,             color:'#fff' },
    { label:'CROWD DENSITY',  val:`${v.avg_density}%`,          color:dColor },
    { label:'ENGAGEMENT',     val:engagement,                   color:dColor },
    { label:'DWELL TIME',     val:`${v.avg_dwell}m`,            color:'#f5c518' },
    { label:'POPULARITY',     val:popularity,                   color:'#f5c518' },
    { label:'CRITICAL',       val:v.critical,                   color:'#e82020' },
    { label:'OFFICER ACTION', val:actionLabel(v.top_flag),      color:flagColor },
  ];

  return `<div style="
    font-family:'Inter',sans-serif;
    background:#0d1a33;
    border-radius:6px;
    overflow:hidden;
    min-width:230px;
  ">
    <!-- Header -->
    <div style="
      padding:10px 14px 8px;
      border-bottom:1px solid rgba(74,181,255,.2);
      display:flex;justify-content:space-between;align-items:flex-start;
    ">
      <div>
        <div style="
          font-family:'Barlow Condensed',sans-serif;
          font-size:17px;font-weight:800;color:#4ab5ff;
          letter-spacing:.04em;margin-bottom:2px;
        ">${v.name}</div>
        <div style="font-size:11px;color:#7a9ac8;">${v.vc}</div>
      </div>
      <div style="
        background:${flagColor}22;border:1px solid ${flagColor}55;
        border-radius:3px;padding:2px 7px;
        font-family:'JetBrains Mono',monospace;font-size:8px;font-weight:700;
        color:${flagColor};letter-spacing:.06em;text-transform:uppercase;
        white-space:nowrap;margin-top:2px;
      ">${v.top_flag}</div>
    </div>

    <!-- Zone row -->
    <div style="padding:5px 14px;background:rgba(74,181,255,.06);border-bottom:1px solid rgba(74,181,255,.12);">
      <div style="font-family:'JetBrains Mono',monospace;font-size:9px;color:#7a9ac8;letter-spacing:.05em;">
        📍 ${v.pz}
      </div>
    </div>

    <!-- Data rows — exactly like Image 2 -->
    <div style="padding:8px 14px;">
      ${rows.map(r=>`
        <div style="
          display:flex;justify-content:space-between;align-items:center;
          padding:4px 0;
          border-bottom:1px solid rgba(74,181,255,.07);
        ">
          <span style="
            font-family:'JetBrains Mono',monospace;font-size:9px;
            font-weight:600;letter-spacing:.07em;text-transform:uppercase;
            color:#7a9ac8;
          ">${r.label}</span>
          <span style="
            font-family:'Barlow Condensed',sans-serif;font-size:14px;
            font-weight:700;color:${r.color};letter-spacing:.03em;
          ">${r.val}</span>
        </div>`).join('')}
    </div>

    <!-- Footer action -->
    <div style="padding:8px 14px;border-top:1px solid rgba(74,181,255,.15);display:flex;gap:6px;">
      <div style="
        flex:1;background:${flagColor}18;border:1px solid ${flagColor}44;
        border-radius:3px;text-align:center;padding:5px 4px;
        font-family:'JetBrains Mono',monospace;font-size:8px;
        font-weight:700;color:${flagColor};letter-spacing:.04em;
      ">${actionEmoji(v.top_flag)} ${actionLabel(v.top_flag)}</div>
      <div onclick="investigateVenue('${v.name}')" style="
        background:rgba(74,181,255,.12);border:1px solid rgba(74,181,255,.35);
        border-radius:3px;padding:5px 10px;
        font-family:'JetBrains Mono',monospace;font-size:8px;
        color:#4ab5ff;cursor:pointer;white-space:nowrap;
      ">INVESTIGATE →</div>
    </div>
  </div>`;
}

function buildRPFeed(risk) {
  const feedEl=$('rp-feed'); if(!feedEl) return;

  // All 4 tiers, ordered by severity
  let critical = VENUES.filter(v=>v.top_flag==='CRITICAL');
  let high      = VENUES.filter(v=>v.top_flag==='HIGH');
  let elevated  = VENUES.filter(v=>v.top_flag==='ELEVATED');
  let normal    = VENUES.filter(v=>v.top_flag==='NORMAL');

  let venues;
  if(!risk || risk==='ALL') {
    venues = [
      ...critical.slice(0,18),
      ...high.slice(0,12),
      ...elevated.slice(0,8),
      ...normal.slice(0,4)
    ];
  } else {
    venues = VENUES.filter(v=>v.top_flag===risk).slice(0,40);
  }

  feedEl.innerHTML = venues.map(v=>{
    const flagColor = RC(v.top_flag);
    const isCritHigh = v.top_flag==='CRITICAL' || v.top_flag==='HIGH';
    return `
    <div class="feed-item ${v.top_flag}" onclick="investigateVenue('${v.name}')">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:center;gap:5px;margin-bottom:2px;">
            <div style="width:7px;height:7px;border-radius:50%;background:${flagColor};flex-shrink:0;${isCritHigh?`box-shadow:0 0 5px ${flagColor};`:''}"></div>
            <div class="feed-vname" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${v.name}</div>
          </div>
          <div class="feed-meta" style="padding-left:12px;">📍 ${v.pz.replace('Zone ','').split('—')[0].trim()} · ${v.vc}</div>
          <div class="feed-meta" style="padding-left:12px;">${v.total_checkins} check-ins · dwell ${v.avg_dwell}m</div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div class="feed-density" style="color:${DC(v.avg_density)};">${v.avg_density}</div>
          <div style="font-family:var(--mono);font-size:8px;color:var(--t3);">
            ${isCritHigh ? `🔴${v.critical} 🟠${v.high}` : `🟡${v.elevated||0}`}
          </div>
        </div>
      </div>
      <div class="feed-action ${v.top_flag}" style="margin-top:5px;">${actionEmoji(v.top_flag)} ${actionLabel(v.top_flag)}</div>
    </div>`;
  }).join('');
}

/* ── Heatmap Search ───────────────────────────────────────── */
let searchTimeout;
function handleHeatmapSearch() {
  clearTimeout(searchTimeout);
  searchTimeout=setTimeout(()=>{
    const q=($('hm-search-input')?.value||'').trim().toLowerCase();
    const dd=$('hm-search-dropdown');
    if(!q||q.length<2){if(dd)dd.classList.remove('open');return;}
    // Search venues and user IDs
    const venueMatches=VENUES.filter(v=>v.name.toLowerCase().includes(q)).slice(0,6);
    const userMatches=SAMPLE_ROWS.filter(r=>r.uid.toLowerCase()===q||r.uid.toLowerCase().includes(q)).slice(0,6);
    const tsMatches=SAMPLE_ROWS.filter(r=>r.ts&&r.ts.toLowerCase().includes(q)).slice(0,4);

    if(!dd) return;
    let html='';
    venueMatches.forEach(v=>{
      html+=`<div class="hm-sd-item" onclick="searchJumpToVenue('${v.name}')">
        <div class="hm-sd-venue">📍 ${v.name}</div>
        <div class="hm-sd-meta">${v.pz} · ${v.vc} · <span style="color:${DC(v.avg_density)};">Density ${v.avg_density}</span> · <span class="risk-badge ${v.top_flag}">${v.top_flag}</span></div>
      </div>`;
    });
    userMatches.slice(0,4).forEach(r=>{
      html+=`<div class="hm-sd-item" onclick="searchByUser('${r.uid}')">
        <div class="hm-sd-venue">🆔 ${r.uid}</div>
        <div class="hm-sd-meta">${r.vn} · ${r.ts} · <span class="risk-badge ${r.fl}">${r.fl}</span></div>
      </div>`;
    });
    if(!html) html='<div style="padding:10px 12px;font-family:var(--mono);font-size:10px;color:var(--t3);">No venues or users found</div>';
    dd.innerHTML=html;
    dd.classList.add('open');
  },200);
}

function searchJumpToVenue(name) {
  const v=VENUES.find(x=>x.name===name);
  if(!v||!map) return;
  map.flyTo([v.lat,v.lng],16,{duration:1.2});
  $('hm-search-dropdown')?.classList.remove('open');
  // Show check-ins in side panel
  const rows=SAMPLE_ROWS.filter(r=>r.vn===name).slice(0,20);
  showSearchResults(`CHECK-INS: ${name}`,rows,'venue');
}

function searchByUser(uid) {
  $('hm-search-dropdown')?.classList.remove('open');
  const rows=SAMPLE_ROWS.filter(r=>r.uid===uid).slice(0,30);
  showSearchResults(`RECORDS: ${uid}`,rows,'user');
  if(rows.length&&map) map.flyTo([rows[0].lat,rows[0].lng],15,{duration:1.2});
}

function showSearchResults(label,rows,type) {
  const panel=$('hm-search-results-panel'), lbl=$('hm-search-results-label'), list=$('hm-search-results-list');
  if(!panel||!lbl||!list) return;
  lbl.textContent=label;
  list.innerHTML=rows.map(r=>`
    <div class="sr-item" onclick="investigateVenue('${r.vn}')">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;">
        <div>
          <div class="sr-uid">${type==='user'?r.vn:r.uid}</div>
          <div class="sr-info">${r.ts} · ${r.dow} ${H(r.hr)}</div>
          <div class="sr-info">Zone: ${r.pz.replace('Zone ','')}</div>
        </div>
        <div style="text-align:right;">
          <span class="risk-badge ${r.fl}">${r.fl}</span>
          <div style="font-family:var(--cond);font-size:13px;font-weight:700;color:${DC(r.cd)};margin-top:2px;">${r.cd}</div>
        </div>
      </div>
      <div style="font-family:var(--mono);font-size:8px;color:var(--amber);margin-top:3px;">→ ${r.oa}</div>
    </div>`).join('');
  panel.style.display='block';
}

function clearHeatmapSearch() {
  const inp=$('hm-search-input'); if(inp) inp.value='';
  $('hm-search-dropdown')?.classList.remove('open');
  const panel=$('hm-search-results-panel'); if(panel) panel.style.display='none';
}

document.addEventListener('click',e=>{
  const dd=$('hm-search-dropdown'),inp=$('hm-search-input');
  if(dd&&inp&&!inp.contains(e.target)&&!dd.contains(e.target)) dd.classList.remove('open');
});

function buildMiniMatrix() {
  const el=$('hm-mini-matrix'); if(!el) return;
  const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],fullDays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const hrs=[18,19,20,21,22,23];
  const allV=hrs.flatMap(h=>fullDays.map(d=>DAY_HOUR_MATRIX[d]?.[h]||0));
  const max=Math.max(...allV);
  let html=`<div style="display:grid;grid-template-columns:26px repeat(${hrs.length},13px);gap:2px;font-family:var(--mono);font-size:8px;">`;
  html+=`<div></div>${hrs.map(h=>`<div style="color:var(--t3);text-align:center;">${H(h).replace('PM','p')}</div>`).join('')}`;
  fullDays.forEach((day,di)=>{
    html+=`<div style="color:var(--t3);line-height:13px;">${days[di]}</div>`;
    hrs.forEach(h=>{const v=DAY_HOUR_MATRIX[day]?.[h]||0;html+=`<div class="mini-matrix-cell" style="background:${mcColor(v,max)};width:13px;height:13px;" title="${day} ${H(h)}: ${v}"></div>`;});
  });
  html+='</div>';
  el.innerHTML=html;
}

function renderZoneBar() {
  const zn=Object.keys(ZONE_STATS).sort((a,b)=>(ZONE_STATS[b].CRITICAL||0)-(ZONE_STATS[a].CRITICAL||0));
  makeChart('ch-zone-bar',{type:'bar',data:{labels:zn.map(z=>z.replace('Zone ','').split('—')[0].trim()),datasets:[{label:'Critical',data:zn.map(z=>ZONE_STATS[z].CRITICAL||0),backgroundColor:'rgba(232,32,32,.7)',borderWidth:0},{label:'High',data:zn.map(z=>ZONE_STATS[z].HIGH||0),backgroundColor:'rgba(255,64,64,.5)',borderWidth:0}]},options:{...CHART_DEFAULTS,scales:{x:{...CHART_DEFAULTS.scales.x,stacked:true},y:{...CHART_DEFAULTS.scales.y,stacked:true}},plugins:{...CHART_DEFAULTS.plugins,legend:{display:true,labels:{color:'#3d5580',font:{family:"'JetBrains Mono'",size:8},boxWidth:8}}}}});
}

/* ══════════════════════════════════════════════════════════
   WATCH LIST
══════════════════════════════════════════════════════════ */
function renderWatchlist() {
  const zF=$('wl-zone')?.value||'', cF=$('wl-cat')?.value||'', fF=$('wl-flag')?.value||'';
  let data=[...VENUES].filter(v=>v.top_flag!=='NORMAL');
  if(zF) data=data.filter(v=>v.pz===zF);
  if(cF) data=data.filter(v=>v.vc===cF);
  if(fF) data=data.filter(v=>v.top_flag===fF);

  // KPIs
  const kEl=$('wl-kpis');
  if(kEl) kEl.innerHTML=`
    <div class="kpi kpi-critical"><div class="kpi-ico">🚨</div><div class="kpi-body"><div class="kpi-lbl">IMMEDIATE RESPONSE</div><div class="kpi-val" style="color:var(--red);">${data.filter(v=>v.top_flag==='CRITICAL').length}</div><div class="kpi-action-tag" style="color:var(--red);">Deploy now · Density ≥85</div></div></div>
    <div class="kpi kpi-high"><div class="kpi-ico">⚠</div><div class="kpi-body"><div class="kpi-lbl">MONITOR CLOSELY</div><div class="kpi-val" style="color:var(--red2);">${data.filter(v=>v.top_flag==='HIGH').length}</div><div class="kpi-action-tag" style="color:var(--red2);">Heightened patrol · Density 70–84</div></div></div>
    <div class="kpi kpi-amber"><div class="kpi-ico">👁</div><div class="kpi-body"><div class="kpi-lbl">ROUTINE PATROL</div><div class="kpi-val" style="color:var(--amber);">${data.filter(v=>v.top_flag==='ELEVATED').length}</div><div class="kpi-action-tag" style="color:var(--amber);">Standard awareness · Density 55–69</div></div></div>
    <div class="kpi kpi-cyan"><div class="kpi-ico">📊</div><div class="kpi-body"><div class="kpi-lbl">AVG CROWD DENSITY</div><div class="kpi-val">${data.length?(data.reduce((s,v)=>s+v.avg_density,0)/data.length).toFixed(1):0}</div><div class="kpi-action-tag" style="color:var(--cyan);">${data.reduce((s,v)=>s+v.total_checkins,0).toLocaleString()} total check-ins</div></div></div>
  `;

  // Venue cards
  const gridEl=$('wl-venue-grid');
  if(gridEl){
    const sorted=[...data].sort((a,b)=>{const s=f=>f==='CRITICAL'?4:f==='HIGH'?3:f==='ELEVATED'?2:1;return s(b.top_flag)-s(a.top_flag)||b.avg_density-a.avg_density;}).slice(0,30);
    gridEl.innerHTML=sorted.map(v=>{
      const ac=RC(v.top_flag);
      return `<div class="venue-card ${v.top_flag}" onclick="investigateVenue('${v.name}')">
        <div class="vc-header ${v.top_flag}">
          <span class="vc-flag ${v.top_flag}">${actionEmoji(v.top_flag)} ${v.top_flag}</span>
          <span style="font-family:var(--mono);font-size:9px;color:var(--t3);">${v.pz.replace('Zone ','').split('—')[0].trim()}</span>
        </div>
        <div class="vc-body">
          <div class="vc-name">${v.name}</div>
          <div class="vc-cat">${v.vc}</div>
          <div class="vc-density" style="color:${DC(v.avg_density)};">${v.avg_density}</div>
          <div class="vc-density-label">avg crowd density index</div>
          <div class="vc-why">
            <div class="vc-why-label">WHY THIS VENUE NEEDS ATTENTION</div>
            ${whyRisk(v)}
          </div>
          <div class="vc-stats">
            <div class="vc-stat">🔴 <span>${v.critical}</span> crit</div>
            <div class="vc-stat">🟠 <span>${v.high}</span> high</div>
            <div class="vc-stat">⏱ <span>${v.avg_dwell}m</span> dwell</div>
            <div class="vc-stat">📊 <span>${v.total_checkins}</span> visits</div>
          </div>
          <div class="vc-action">
            <button class="vc-action-btn" style="border-color:${ac}55;color:${ac};background:${ac}14;">${actionEmoji(v.top_flag)} ${actionLabel(v.top_flag)}</button>
            <span class="vc-inv-btn" onclick="event.stopPropagation();investigateVenue('${v.name}')">⊘ INVESTIGATE →</span>
          </div>
        </div>
      </div>`;
    }).join('');
  }

  // Resource allocation chart
  const zd={};
  data.forEach(v=>{if(!zd[v.pz])zd[v.pz]=0;zd[v.pz]+=v.critical*3+v.high*2;});
  const zs=Object.entries(zd).sort((a,b)=>b[1]-a[1]).slice(0,8);
  makeChart('ch-wl-zones',{type:'bar',data:{labels:zs.map(([z])=>z.replace('Zone ','').split('—')[0].trim()),datasets:[{data:zs.map(([,s])=>s),backgroundColor:zs.map((_,i)=>`rgba(255,${Math.max(0,30-i*5)},51,${0.75-i*.04})`),borderWidth:0,borderRadius:3}]},options:{...CHART_DEFAULTS,indexAxis:'y',plugins:{...CHART_DEFAULTS.plugins},scales:{x:{...CHART_DEFAULTS.scales.x},y:{grid:{display:false},ticks:{color:'#7a9ac8',font:{family:"'JetBrains Mono'",size:9}}}}}});

  const cd={};
  data.forEach(v=>{cd[v.vc]=(cd[v.vc]||0)+v.critical;});
  const cs=Object.entries(cd).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const catColors=['#e82020','#ff4040','#f5c518','#4ab5ff','#9b6dff','#27c45a','#ff6688','#ffcc44'];
  makeChart('ch-wl-cats',{type:'bar',data:{labels:cs.map(([c])=>c),datasets:[{data:cs.map(([,v])=>v),backgroundColor:catColors,borderWidth:0,borderRadius:3}]},options:{...CHART_DEFAULTS,plugins:{...CHART_DEFAULTS.plugins},scales:{x:{grid:{display:false},ticks:{color:'#7a9ac8',font:{family:"'JetBrains Mono'",size:9},maxRotation:35}},y:{...CHART_DEFAULTS.scales.y}}}});
}

function resetWatchlist(){['wl-zone','wl-cat','wl-flag'].forEach(id=>{const e=$(id);if(e)e.value='';});renderWatchlist();}

/* ══════════════════════════════════════════════════════════
   TRENDS & FORECAST
══════════════════════════════════════════════════════════ */
function renderTrends() {
  const zF=$('tr-zone')?.value||'', cF=$('tr-cat')?.value||'', wF=$('tr-wknd')?.value;
  let rows=[...SAMPLE_ROWS];
  if(zF) rows=rows.filter(r=>r.pz===zF);
  if(cF) rows=rows.filter(r=>r.vc===cF);
  if(wF!==''&&wF!==undefined&&wF!==null) rows=rows.filter(r=>String(r.we)===wF);

  const total=rows.length, critC=rows.filter(r=>r.fl==='CRITICAL').length;
  const avgD=total?(rows.reduce((s,r)=>s+r.cd,0)/total).toFixed(1):0;
  const peakHrEntry=Object.entries(HOUR_STATS).sort((a,b)=>b[1].critical-a[1].critical)[0];
  const peakHr=peakHrEntry?parseInt(peakHrEntry[0]):22;

  const tkEl=$('tr-kpis');
  if(tkEl) tkEl.innerHTML=`
    <div class="kpi kpi-cyan"><div class="kpi-ico">📊</div><div class="kpi-body"><div class="kpi-lbl">RECORDS ANALYZED</div><div class="kpi-val">${total.toLocaleString()}</div><div class="kpi-action-tag" style="color:var(--cyan);">historical check-ins</div></div></div>
    <div class="kpi kpi-critical"><div class="kpi-ico">🚨</div><div class="kpi-body"><div class="kpi-lbl">CRITICAL INCIDENTS</div><div class="kpi-val" style="color:var(--red);">${critC}</div><div class="kpi-action-tag" style="color:var(--red);">${(critC/total*100).toFixed(1)}% of all records</div></div></div>
    <div class="kpi kpi-amber"><div class="kpi-ico">🏙</div><div class="kpi-body"><div class="kpi-lbl">AVG CROWD DENSITY</div><div class="kpi-val">${avgD}</div><div class="kpi-action-tag" style="color:var(--amber);">across all venues</div></div></div>
    <div class="kpi kpi-high"><div class="kpi-ico">🕐</div><div class="kpi-body"><div class="kpi-lbl">PEAK RISK HOUR</div><div class="kpi-val" style="color:var(--red);">${H(peakHr)}</div><div class="kpi-action-tag" style="color:var(--red2);">pre-deploy resources</div></div></div>
  `;

  // Matrix
  const matEl=$('hm-matrix');
  if(matEl){
    const dh={};
    rows.forEach(r=>{const k=`${r.dow}|${r.hr}`;if(!dh[k])dh[k]=[];dh[k].push(r.cd);});
    const maxV=Math.max(...Object.values(dh).map(a=>a.reduce((s,v)=>s+v,0)/a.length),1);
    const hrs=Array.from({length:24},(_,i)=>i);
    let html=`<tr><th style="font-family:var(--mono);font-size:9px;color:var(--t3);padding:4px;text-align:left;border:none;background:transparent;position:static;white-space:nowrap;">DAY / HR</th>`;
    hrs.forEach(h=>html+=`<th style="font-family:var(--mono);font-size:8px;color:var(--t3);padding:4px 2px;border:none;background:transparent;position:static;text-align:center;">${h%3===0?H(h):''}</th>`);
    html+='</tr>';
    DAYS.forEach(day=>{
      html+=`<tr><td style="font-family:var(--mono);font-size:9px;color:var(--t2);padding:4px 8px 4px 0;white-space:nowrap;">${day.slice(0,3)}</td>`;
      hrs.forEach(h=>{
        const k=`${day}|${h}`;const v=dh[k]?dh[k].reduce((s,x)=>s+x,0)/dh[k].length:0;
        html+=`<td class="matrix-cell" style="background:${mcColor(v,maxV)};" title="${day} ${H(h)}: ${v.toFixed(1)}">${v>=60?Math.round(v):''}</td>`;
      });
      html+='</tr>';
    });
    matEl.innerHTML=html;
  }

  // Hourly bar
  const hrAgg={};
  rows.forEach(r=>{if(!hrAgg[r.hr])hrAgg[r.hr]={sum:0,n:0};hrAgg[r.hr].sum+=r.cd;hrAgg[r.hr].n++;});
  const hrData=Array.from({length:24},(_,h)=>hrAgg[h]?(hrAgg[h].sum/hrAgg[h].n).toFixed(1):0);
  makeChart('ch-tr-hourly',{type:'bar',data:{labels:Array.from({length:24},(_,i)=>H(i)),datasets:[{data:hrData,backgroundColor:hrData.map(v=>parseFloat(v)>=75?'rgba(232,32,32,.75)':parseFloat(v)>=60?'rgba(245,197,24,.65)':'rgba(74,181,255,.5)'),borderWidth:0,borderRadius:3}]},options:{...CHART_DEFAULTS,scales:{x:{...CHART_DEFAULTS.scales.x,ticks:{...CHART_DEFAULTS.scales.x.ticks,maxTicksLimit:12}},y:{...CHART_DEFAULTS.scales.y,min:0,max:100}}}});

  // Weekday vs Weekend
  const wkA=Array.from({length:24},(_,h)=>{const r=rows.filter(x=>x.hr===h&&x.we===0);return r.length?(r.reduce((s,x)=>s+x.cd,0)/r.length).toFixed(1):0;});
  const weA=Array.from({length:24},(_,h)=>{const r=rows.filter(x=>x.hr===h&&x.we===1);return r.length?(r.reduce((s,x)=>s+x.cd,0)/r.length).toFixed(1):0;});
  makeChart('ch-tr-wknd',{type:'line',data:{labels:Array.from({length:24},(_,i)=>H(i)),datasets:[{label:'Weekday',data:wkA,borderColor:'#4ab5ff',backgroundColor:'rgba(74,181,255,.08)',fill:true,tension:.4,pointRadius:0,borderWidth:2},{label:'Weekend',data:weA,borderColor:'#9b6dff',backgroundColor:'rgba(155,109,255,.06)',fill:true,tension:.4,pointRadius:0,borderWidth:2}]},options:{...CHART_DEFAULTS,plugins:{...CHART_DEFAULTS.plugins,legend:{display:true,labels:{color:'#7a9ac8',font:{family:"'JetBrains Mono'",size:9},boxWidth:10}}}}});

  // Peak periods with police guidance
  const ppEl=$('tr-peak-list');
  if(ppEl){
    const periods=[{label:'Late Night (22–0)',hrs:[22,23,0],icon:'🌙',guide:'Highest risk. Nightlife/alcohol venues surge.'},{label:'Evening (18–22)',hrs:[18,19,20,21],icon:'🌆',guide:'Critical peak. Pre-deploy to nightclubs, bars.'},{label:'Happy Hour (17–19)',hrs:[17,18],icon:'🍺',guide:'Bar/restaurant concentration. Alcohol-related incidents.'},{label:'Lunch (11–14)',hrs:[11,12,13],icon:'🍽',guide:'Food court, restaurant surge. Moderate risk.'},{label:'Morning (6–9)',hrs:[6,7,8],icon:'☀',guide:'Gym, cafe activity. Low risk.'}];
    ppEl.innerHTML=periods.map(p=>{
      const c=p.hrs.reduce((s,h)=>s+(rows.filter(r=>r.hr===h&&r.fl==='CRITICAL').length),0);
      const avgD=p.hrs.reduce((s,h)=>{const r2=rows.filter(r=>r.hr===h);return s+(r2.length?r2.reduce((x,r)=>x+r.cd,0)/r2.length:0);},0)/p.hrs.length;
      const rc=c>15?'var(--red)':c>8?'var(--amber)':'var(--green)';
      return `<div style="padding:7px 0;border-bottom:1px solid var(--bdr);">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px;">
          <span style="font-size:14px;">${p.icon}</span>
          <span style="font-family:var(--mono);font-size:9px;color:var(--t2);flex:1;">${p.label}</span>
          <span style="font-family:var(--cond);font-size:12px;font-weight:700;color:${DC(avgD)};">${avgD.toFixed(0)}</span>
          <span style="font-family:var(--mono);font-size:8px;color:${rc};background:${rc}18;padding:1px 5px;border-radius:2px;">${c} CRIT</span>
        </div>
        <div style="font-size:10px;color:var(--t3);padding-left:22px;">${p.guide}</div>
      </div>`;
    }).join('');
  }

  // Critical by zone
  const zC={};
  rows.filter(r=>r.fl==='CRITICAL').forEach(r=>zC[r.pz]=(zC[r.pz]||0)+1);
  const zS=Object.entries(zC).sort((a,b)=>b[1]-a[1]).slice(0,8);
  makeChart('ch-tr-zone',{type:'bar',data:{labels:zS.map(([z])=>z.replace('Zone ','').split('—')[0].trim()),datasets:[{data:zS.map(([,v])=>v),backgroundColor:zS.map((_,i)=>`rgba(255,${20+i*8},51,${0.8-i*.04})`),borderWidth:0,borderRadius:3}]},options:{...CHART_DEFAULTS,scales:{x:{grid:{display:false},ticks:{color:'#7a9ac8',font:{family:"'JetBrains Mono'",size:9},maxRotation:35}},y:{...CHART_DEFAULTS.scales.y}}}});

  renderForecast(rows);
}

/* ── Predictive Model ─────────────────────────────────────── */
function renderForecast(histRows) {
  const now=new Date().getHours();
  const labels=[],historical=[],forecast=[],ciUpper=[],ciLower=[];

  for(let i=0;i<24;i++){
    const h=(now+i)%24;
    labels.push(H(h));
    const hR=histRows.filter(r=>r.hr===h);
    const avg=hR.length?hR.reduce((s,r)=>s+r.cd,0)/hR.length:50;
    if(i<3){historical.push(avg.toFixed(1));forecast.push(null);ciUpper.push(null);ciLower.push(null);}
    else{
      historical.push(null);
      const noise=Math.sin(i*0.65)*2.5;
      const trend=Math.max(10,Math.min(100,avg+noise));
      forecast.push(trend.toFixed(1));
      ciUpper.push(Math.min(100,trend+9).toFixed(1));
      ciLower.push(Math.max(10,trend-9).toFixed(1));
    }
  }

  makeChart('ch-fc-forecast',{type:'line',data:{labels,datasets:[
    {label:'Historical',data:historical,borderColor:'#4ab5ff',backgroundColor:'transparent',tension:.4,pointRadius:3,borderWidth:2.5},
    {label:'Forecast',data:forecast,borderColor:'#27c45a',backgroundColor:'rgba(39,196,90,.08)',fill:true,tension:.4,pointRadius:2,borderWidth:2,borderDash:[6,3]},
    {label:'CI Upper',data:ciUpper,borderColor:'rgba(39,196,90,.25)',backgroundColor:'transparent',tension:.4,pointRadius:0,borderWidth:1},
    {label:'CI Lower',data:ciLower,borderColor:'rgba(39,196,90,.25)',backgroundColor:'rgba(39,196,90,.05)',fill:'-1',tension:.4,pointRadius:0,borderWidth:1}
  ]},options:{...CHART_DEFAULTS,plugins:{...CHART_DEFAULTS.plugins,legend:{display:true,labels:{color:'#3d5580',font:{family:"'JetBrains Mono'",size:9},boxWidth:10,filter:i=>i.datasetIndex<2}}},scales:{x:{...CHART_DEFAULTS.scales.x,ticks:{...CHART_DEFAULTS.scales.x.ticks,maxTicksLimit:12}},y:{...CHART_DEFAULTS.scales.y,min:0,max:100}}}});

  // Decision cards — top 5 venues predicted peak
  const topVenuesPred=VENUES.filter(v=>v.top_flag==='CRITICAL'||v.top_flag==='HIGH').slice(0,5);
  const fcEl=$('fc-decision-cards');
  if(fcEl) fcEl.innerHTML=topVenuesPred.map((v,i)=>{
    const ph=(now+3+i)%24;
    const pred=Math.round(v.avg_density+Math.sin(ph*0.5)*4);
    const urg=pred>=80;
    return `<div class="fc-decision-card ${urg?'urgent':''}">
      <div class="fc-dc-name">${v.name}</div>
      <div class="fc-dc-val" style="color:${DC(pred)};">${pred}</div>
      <div class="fc-dc-sub">predicted @ ${H(ph)}</div>
      <div class="fc-dc-sub" style="margin-top:1px;">${v.vc}</div>
      <div class="fc-dc-action" style="background:${RC(v.top_flag)}18;color:${RC(v.top_flag)};">${actionLabel(v.top_flag)}</div>
    </div>`;
  }).join('');

  // Guidance strip
  const gsEl=$('fc-guidance-strip');
  if(gsEl){
    const upcoming3hrs=Array.from({length:3},(_,i)=>(now+1+i)%24);
    const anyCritical=upcoming3hrs.some(h=>(HOUR_STATS[h]?.critical||0)>10);
    gsEl.innerHTML=`<div class="forecast-guidance-strip">
      <div class="fg-item ${anyCritical?'alert':'warn'}">
        <div class="fg-icon">${anyCritical?'🚨':'⚠'}</div>
        <div class="fg-text"><strong>Next 3 Hours:</strong> ${anyCritical?'Critical incident surge expected. Pre-deploy resources to Zone B, C, D.':'Moderate activity expected. Maintain current patrols.'}</div>
      </div>
      <div class="fg-item warn">
        <div class="fg-icon">🕐</div>
        <div class="fg-text"><strong>Peak Window:</strong> ${H(peakHour())} has historically highest critical incident rate. Ensure adequate coverage.</div>
      </div>
      <div class="fg-item ok">
        <div class="fg-icon">✅</div>
        <div class="fg-text"><strong>Forecast Model:</strong> Based on ${TOTAL_RECORDS.toLocaleString()} historical check-ins. Confidence interval ±9 density units.</div>
      </div>
    </div>`;
  }

  // Weekday/Weekend forecast
  const wkF=Array.from({length:24},(_,h)=>{const r=histRows.filter(x=>x.hr===h&&x.we===0);return r.length?(r.reduce((s,x)=>s+x.cd,0)/r.length).toFixed(1):50;});
  const weF=Array.from({length:24},(_,h)=>{const r=histRows.filter(x=>x.hr===h&&x.we===1);return r.length?(r.reduce((s,x)=>s+x.cd,0)/r.length).toFixed(1):50;});
  makeChart('ch-fc-wknd',{type:'bar',data:{labels:Array.from({length:24},(_,i)=>H(i)),datasets:[{label:'Weekday',data:wkF,backgroundColor:'rgba(74,181,255,.55)',borderWidth:0,borderRadius:2},{label:'Weekend',data:weF,backgroundColor:'rgba(155,109,255,.55)',borderWidth:0,borderRadius:2}]},options:{...CHART_DEFAULTS,plugins:{...CHART_DEFAULTS.plugins,legend:{display:true,labels:{color:'#7a9ac8',font:{family:"'JetBrains Mono'",size:9},boxWidth:10}}},scales:{x:{...CHART_DEFAULTS.scales.x,ticks:{...CHART_DEFAULTS.scales.x.ticks,maxTicksLimit:8}},y:{...CHART_DEFAULTS.scales.y}}}});

  // Expected critical by hour
  const rBH=Array.from({length:24},(_,h)=>histRows.filter(r=>r.hr===h&&r.fl==='CRITICAL').length);
  makeChart('ch-fc-risk',{type:'bar',data:{labels:Array.from({length:24},(_,i)=>H(i)),datasets:[{data:rBH,backgroundColor:rBH.map(v=>v>12?'rgba(232,32,32,.8)':v>6?'rgba(245,197,24,.65)':'rgba(74,181,255,.4)'),borderWidth:0,borderRadius:3}]},options:{...CHART_DEFAULTS,scales:{x:{...CHART_DEFAULTS.scales.x,ticks:{...CHART_DEFAULTS.scales.x.ticks,maxTicksLimit:8}},y:{...CHART_DEFAULTS.scales.y}}}});

  // Zone deployment forecast
  const zFc={};
  histRows.filter(r=>r.fl==='CRITICAL'||r.fl==='HIGH').forEach(r=>zFc[r.pz]=(zFc[r.pz]||0)+1);
  const zFS=Object.entries(zFc).sort((a,b)=>b[1]-a[1]).slice(0,8);
  makeChart('ch-fc-zone',{type:'bar',data:{labels:zFS.map(([z])=>z.replace('Zone ','').split('—')[0].trim()),datasets:[{data:zFS.map(([,v])=>v),backgroundColor:zFS.map((_,i)=>`rgba(155,109,255,${0.8-i*.06})`),borderWidth:0,borderRadius:3}]},options:{...CHART_DEFAULTS,indexAxis:'y',scales:{x:{...CHART_DEFAULTS.scales.x},y:{grid:{display:false},ticks:{color:'#7a9ac8',font:{family:"'JetBrains Mono'",size:9}}}}}});
}

function peakHour(){return parseInt(Object.entries(HOUR_STATS).sort((a,b)=>b[1].critical-a[1].critical)[0]?.[0]||22);}

/* ══════════════════════════════════════════════════════════
   INVESTIGATION
══════════════════════════════════════════════════════════ */
function runInvestigation() {
  const vF=$('inv-venue')?.value||'', zF=$('inv-zone')?.value||'';
  const dF=$('inv-day')?.value||'', hF=$('inv-hour')?.value||'';
  const fF=$('inv-flag')?.value||'', uidF=($('inv-userid')?.value||'').trim();

  let rows=[...SAMPLE_ROWS];
  if(vF)  rows=rows.filter(r=>r.vn===vF);
  if(zF)  rows=rows.filter(r=>r.pz===zF);
  if(dF)  rows=rows.filter(r=>r.dow===dF);
  if(hF)  rows=rows.filter(r=>r.hr===parseInt(hF));
  if(fF)  rows=rows.filter(r=>r.fl===fF);
  if(uidF) rows=rows.filter(r=>r.uid.toLowerCase().includes(uidF.toLowerCase()));

  currentInvRows=rows;
  $('inv-count').textContent=`${rows.length} records`;

  if(!rows.length){$('inv-ready').style.display='block';$('inv-noresults').style.display='block';$('inv-results').style.display='none';return;}
  $('inv-ready').style.display='none';
  $('inv-results').style.display='block';
  $('inv-noresults').style.display='none';

  const avgD=(rows.reduce((s,r)=>s+r.cd,0)/rows.length).toFixed(1);
  const avgDw=(rows.reduce((s,r)=>s+r.dw,0)/rows.length).toFixed(0);
  const critC=rows.filter(r=>r.fl==='CRITICAL').length;
  const venues=[...new Set(rows.map(r=>r.vn))];
  const zones=[...new Set(rows.map(r=>r.pz))];
  const uids=[...new Set(rows.map(r=>r.uid))];

  // KPIs
  $('inv-kpi-row').innerHTML=`
    <div class="kpi kpi-cyan"><div class="kpi-ico">📋</div><div class="kpi-body"><div class="kpi-lbl">RECORDS FOUND</div><div class="kpi-val">${rows.length}</div><div class="kpi-action-tag" style="color:var(--cyan);">matching criteria</div></div></div>
    <div class="kpi kpi-critical"><div class="kpi-ico">🚨</div><div class="kpi-body"><div class="kpi-lbl">CRITICAL INCIDENTS</div><div class="kpi-val" style="color:var(--red);">${critC}</div><div class="kpi-action-tag" style="color:var(--red);">${(critC/rows.length*100).toFixed(0)}% of records</div></div></div>
    <div class="kpi kpi-amber"><div class="kpi-ico">👥</div><div class="kpi-body"><div class="kpi-lbl">AVG CROWD DENSITY</div><div class="kpi-val">${avgD}</div><div class="kpi-action-tag" style="color:var(--amber);">crowd intensity</div></div></div>
    <div class="kpi kpi-high"><div class="kpi-ico">⏱</div><div class="kpi-body"><div class="kpi-lbl">AVG DWELL TIME</div><div class="kpi-val">${avgDw}m</div><div class="kpi-action-tag" style="color:var(--red2);">${uids.length} unique users</div></div></div>
  `;

  // SITREP banner
  const topF=rows.reduce((a,r)=>{a[r.fl]=(a[r.fl]||0)+1;return a;},{});
  const topAct=rows.reduce((a,r)=>{a[r.oa]=(a[r.oa]||0)+1;return a;},{});
  const domAct=Object.entries(topAct).sort((a,b)=>b[1]-a[1])[0]?.[0]||'N/A';
  const domVenue=Object.entries(rows.reduce((a,r)=>{a[r.vn]=(a[r.vn]||0)+1;return a;},{})).sort((a,b)=>b[1]-a[1])[0]?.[0]||'N/A';
  const sitrep=$('inv-sitrep');
  if(sitrep) sitrep.innerHTML=`
    <div style="font-family:var(--mono);font-size:9px;color:var(--t3);letter-spacing:.09em;text-transform:uppercase;margin-bottom:6px;">📋 SITUATION REPORT</div>
    <div style="font-size:13px;color:var(--t1);line-height:1.6;">
      <strong style="color:var(--cyan);">${rows.length} presence records</strong> found across <strong style="color:var(--t1);">${venues.length} venue${venues.length!==1?'s':''}</strong> in <strong style="color:var(--t1);">${zones.length} patrol zone${zones.length!==1?'s':''}</strong>.
      Primary venue: <strong style="color:var(--amber);">${domVenue}</strong>.
      <strong style="color:var(--red);">${critC} Critical</strong> + <strong style="color:var(--red2);">${topF.HIGH||0} High</strong> risk incidents detected.
      Average crowd density: <strong style="color:${DC(parseFloat(avgD))};">${avgD}</strong>.
      Most common officer action: <strong style="color:var(--amber);">${domAct}</strong>.
      ${critC>rows.length*.2?'<span style="color:var(--red);font-weight:700;">⚠ ABOVE-AVERAGE CRITICAL RATE — Escalated threat pattern detected.</span>':''}
    </div>`;

  // Summary
  $('inv-summary').innerHTML=`
    <div class="inv-sum-grid" style="margin-bottom:10px;">
      <div class="inv-sum-item"><div class="inv-sum-val">${venues.length}</div><div class="inv-sum-lbl">Venues</div></div>
      <div class="inv-sum-item"><div class="inv-sum-val">${zones.length}</div><div class="inv-sum-lbl">Zones</div></div>
      <div class="inv-sum-item"><div class="inv-sum-val">${uids.length}</div><div class="inv-sum-lbl">Unique Users</div></div>
    </div>
    <div style="font-family:var(--mono);font-size:9px;color:var(--t3);margin-bottom:5px;">VENUES INVOLVED</div>
    <div style="display:flex;flex-wrap:wrap;gap:4px;">
      ${venues.slice(0,14).map(v=>`<span style="background:var(--bg3);border:1px solid var(--bdr);border-radius:3px;padding:2px 7px;font-family:var(--mono);font-size:9px;color:var(--t2);">${v}</span>`).join('')}
      ${venues.length>14?`<span style="font-family:var(--mono);font-size:9px;color:var(--t3);">+${venues.length-14} more</span>`:''}
    </div>`;

  // Insights
  const topCat=Object.entries(rows.reduce((a,r)=>{a[r.vc]=(a[r.vc]||0)+1;return a;},{})).sort((a,b)=>b[1]-a[1])[0]?.[0]||'N/A';
  $('inv-insights').innerHTML=[
    {icon:'🎯',text:`Primary venue category: <strong style="color:var(--cyan)">${topCat}</strong> accounts for ${rows.filter(r=>r.vc===topCat).length} of ${rows.length} records.`},
    {icon:'👮',text:`Recommended officer action: <strong style="color:var(--amber)">${domAct}</strong> — applicable to ${topAct[domAct]||0} incidents.`},
    {icon:'📈',text:`Critical rate ${(critC/rows.length*100).toFixed(1)}% — ${critC>rows.length*.2?'<strong style="color:var(--red)">ELEVATED THREAT</strong>. Escalated presence recommended.':'within normal range.'}`},
    {icon:'🕐',text:`Avg dwell ${avgDw} min — ${parseInt(avgDw)>90?'extended stays indicate nightlife/entertainment pattern':'moderate visit pattern typical of dining/retail'}.`},
  ].map(({icon,text})=>`<div class="inv-insight"><div class="inv-insight-icon">${icon}</div><div class="inv-insight-text">${text}</div></div>`).join('');

  // Hourly chart
  const hA={};
  rows.forEach(r=>{if(!hA[r.hr])hA[r.hr]={sum:0,n:0};hA[r.hr].sum+=r.cd;hA[r.hr].n++;});
  makeChart('inv-ch-hour',{type:'bar',data:{labels:Array.from({length:24},(_,i)=>H(i)),datasets:[{data:Array.from({length:24},(_,h)=>hA[h]?(hA[h].sum/hA[h].n).toFixed(1):0),backgroundColor:Array.from({length:24},(_,h)=>{const v=hA[h]?hA[h].sum/hA[h].n:0;return v>=75?'rgba(232,32,32,.75)':v>=60?'rgba(245,197,24,.65)':'rgba(74,181,255,.45)';}),borderWidth:0,borderRadius:3}]},options:{...CHART_DEFAULTS,scales:{x:{...CHART_DEFAULTS.scales.x,ticks:{...CHART_DEFAULTS.scales.x.ticks,maxTicksLimit:8}},y:{...CHART_DEFAULTS.scales.y,min:0,max:100}}}});

  // Risk donut
  makeChart('inv-ch-dens-donut',{type:'doughnut',data:{labels:['Critical','High','Elevated','Normal'],datasets:[{data:[topF.CRITICAL||0,topF.HIGH||0,topF.ELEVATED||0,topF.NORMAL||0],backgroundColor:['rgba(232,32,32,.7)','rgba(255,64,64,.6)','rgba(245,197,24,.6)','rgba(39,196,90,.5)'],borderColor:['#e82020','#ff4040','#f5c518','#27c45a'],borderWidth:1}]},options:{responsive:true,maintainAspectRatio:false,cutout:'70%',plugins:{legend:{display:false},tooltip:CHART_DEFAULTS.plugins.tooltip}}});
  $('inv-dens-legend').innerHTML=[['CRITICAL','#e82020'],['HIGH','#ff4040'],['ELEVATED','#f5c518'],['NORMAL','#27c45a']].map(([f,c])=>`<div style="font-family:var(--mono);font-size:9px;display:flex;align-items:center;gap:3px;"><div style="width:6px;height:6px;border-radius:50%;background:${c};"></div><span style="color:${c};">${topF[f]||0}</span></div>`).join('');

  // Dwell donut
  const dB={'<30m':0,'30–60m':0,'60–90m':0,'90m+':0};
  rows.forEach(r=>{if(r.dw<30)dB['<30m']++;else if(r.dw<60)dB['30–60m']++;else if(r.dw<90)dB['60–90m']++;else dB['90m+']++;});
  makeChart('inv-ch-dwell',{type:'doughnut',data:{labels:Object.keys(dB),datasets:[{data:Object.values(dB),backgroundColor:['rgba(74,181,255,.6)','rgba(155,109,255,.6)','rgba(245,197,24,.6)','rgba(232,32,32,.6)'],borderWidth:1,borderColor:['#4ab5ff','#9b6dff','#f5c518','#e82020']}]},options:{responsive:true,maintainAspectRatio:false,cutout:'70%',plugins:{legend:{display:false},tooltip:CHART_DEFAULTS.plugins.tooltip}}});
  $('inv-dwell-legend').innerHTML=Object.entries(dB).map(([k,v])=>`<div style="font-family:var(--mono);font-size:9px;color:var(--t3);">${k}:<span style="color:var(--t2);"> ${v}</span></div>`).join('');

  // Timeline
  const tlD=rows.slice(0,60).map(r=>r.cd);
  makeChart('inv-ch-timeline',{type:'line',data:{labels:tlD.map((_,i)=>i),datasets:[{data:tlD,borderColor:'rgba(74,181,255,.7)',backgroundColor:'rgba(74,181,255,.06)',fill:true,tension:.3,pointRadius:tlD.map(v=>v>=85?5:1),pointBackgroundColor:tlD.map(v=>v>=85?'#e82020':'rgba(74,181,255,.5)'),borderWidth:1.5}]},options:{...CHART_DEFAULTS,scales:{x:{display:false},y:{...CHART_DEFAULTS.scales.y,min:0,max:100}}}});

  // Presence log table
  $('inv-table-count').textContent=`${Math.min(rows.length,200)} of ${rows.length} records`;
  $('inv-tbody').innerHTML=rows.slice(0,200).map(r=>`<tr>
    <td style="color:var(--t3);font-family:var(--mono);font-size:10px;">${r.id}</td>
    <td style="color:var(--cyan);font-family:var(--mono);font-size:10px;cursor:pointer;" onclick="filterByUser('${r.uid}')">${r.uid}</td>
    <td style="color:var(--t1);font-weight:600;">${r.vn}</td>
    <td>${r.vc}</td>
    <td style="font-family:var(--mono);font-size:10px;">${r.ts}</td>
    <td><span class="risk-badge ${r.fl}">${r.fl}</span></td>
    <td style="color:${DC(r.cd)};font-family:var(--cond);font-size:12px;font-weight:700;">${r.cd}</td>
    <td>${r.dw}m</td>
    <td>${r.dow}</td>
    <td style="font-family:var(--mono);">${H(r.hr)}</td>
    <td style="font-size:11px;">${r.pz.replace('Zone ','')}</td>
    <td style="font-size:11px;">${r.at}</td>
    <td style="color:var(--amber);font-size:11px;font-family:var(--mono);">${r.oa}</td>
  </tr>`).join('');
}

function filterByUser(uid) { const el=$('inv-userid'); if(el)el.value=uid; runInvestigation(); }
function resetInvestigation(){['inv-venue','inv-zone','inv-day','inv-hour','inv-flag'].forEach(id=>{const e=$(id);if(e)e.value='';});const uidEl=$('inv-userid');if(uidEl)uidEl.value='';$('inv-results').style.display='none';$('inv-ready').style.display='block';$('inv-count').textContent='';}

function investigateVenue(name) {
  showPage('investigation');
  setTimeout(()=>{const sel=$('inv-venue');if(sel)sel.value=name;runInvestigation();},120);
}

function exportCSV() {
  if(!currentInvRows.length) return;
  const cols=['id','uid','vn','vc','ts','fl','cd','dw','dow','hr','pz','at','oa'];
  const hdr='CheckinID,UserID,Venue,Category,Timestamp,RiskLevel,Density,DwellMin,Day,Hour,Zone,ActivityType,OfficerAction';
  const csv=[hdr,...currentInvRows.slice(0,500).map(r=>cols.map(c=>JSON.stringify(r[c]??'')).join(','))].join('\n');
  const blob=new Blob([csv],{type:'text/csv'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`bente_investigation_${Date.now()}.csv`;a.click();
}

/* ── Populate dropdowns ───────────────────────────────────── */
function populateSelects() {
  [['cmd-zone'],['wl-zone'],['tr-zone'],['inv-zone']].forEach(([id])=>{
    const el=$(id); if(!el) return;
    el.innerHTML='<option value="">All Patrol Zones</option>'+ZONES.map(z=>`<option value="${z}">${z}</option>`).join('');
  });
  [['wl-cat'],['tr-cat']].forEach(([id])=>{
    const el=$(id); if(!el) return;
    el.innerHTML='<option value="">All Categories</option>'+CATEGORIES.map(c=>`<option value="${c}">${c}</option>`).join('');
  });
  const vSel=$('inv-venue');
  if(vSel){const vNames=[...new Set(VENUES.map(v=>v.name))].sort();vSel.innerHTML='<option value="">All Venues</option>'+vNames.map(v=>`<option value="${v}">${v}</option>`).join('');}
  const hSel=$('inv-hour');
  if(hSel){hSel.innerHTML='<option value="">All Hours</option>'+Array.from({length:24},(_,i)=>`<option value="${i}">${H(i)}</option>`).join('');}
}

/* ── Boot ─────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded',()=>{
  populateSelects();
  renderCommand();
  renderWatchlist();
  renderTrends();
  showPage('command');
});
