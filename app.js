/* Alberta Atlas — free Alberta hunting map. Plain JS + Leaflet. */
{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const AG = 'https://geospatial.alberta.ca/';
const TZ = 'America/Edmonton';
const store = {
  get(k, d) { try { const v = localStorage.getItem('aa:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('aa:' + k, JSON.stringify(v)); } catch {} }
};
const toast = (m, ms = 2600) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), ms); };
const fmtT = d => d && !isNaN(d) ? d.toLocaleTimeString('en-CA', {hour:'numeric', minute:'2-digit', timeZone:TZ}) : '—';
const fmtD = t => new Date(t).toLocaleString('en-CA', {month:'short', day:'numeric', hour:'numeric', minute:'2-digit', timeZone:TZ});
const km = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(m < 10000 ? 2 : 1) + ' km';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const getJSON = async (url, ms = 9000) => {
  const c = new AbortController(); const h = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, {signal:c.signal}); return await r.json(); } finally { clearTimeout(h); }
};

/* ---------- icons ---------- */
const I = {
  layers:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3 2 8l10 5 10-5-10-5Z"/><path d="m2 13 10 5 10-5"/><path d="m2 17.5 10 5 10-5" opacity=".5"/></svg>',
  mark:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  track:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 19c3 0 3-5 6-5s3 4 6 4 3-9 4-12"/><circle cx="4" cy="19" r="2" fill="currentColor"/></svg>',
  measure:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 17 14-14 4 4L7 21Z"/><path d="m7 13 2 2m1-5 2 2m1-5 2 2"/></svg>',
  saved:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h12v18l-6-4-6 4Z"/></svg>',
  more:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  locate:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/></svg>'
};
document.querySelectorAll('.bar button').forEach(b => b.querySelector('i').innerHTML = I[b.dataset.t]);
$('#bLocate').innerHTML = I.locate;

/* ---------- map + layers ---------- */
const BASES = {
  topo:{n:'Topo', u:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', a:'Esri, NRCan, HERE, Garmin, USGS', max:19},
  sat:{n:'Satellite', u:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', a:'Esri, Maxar, Earthstar Geographics', max:19, lab:true},
  otm:{n:'Contour topo', u:'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', a:'© OpenStreetMap contributors, SRTM · © OpenTopoMap (CC-BY-SA)', max:17},
  osm:{n:'Street', u:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', a:'© OpenStreetMap contributors', max:19}
};
// Government of Alberta map services, drawn as cacheable 256px tiles.
const OV = [
  {id:'wmu',   n:'Wildlife management units', d:'WMU lines and numbers', svc:'titan/rest/services/recaccess/recaccess_wmu/MapServer', show:'0,1', on:1, c:'#ff5a1f'},
  {id:'gw',    n:'Green / White zone', d:'Green: mostly Crown forest. White: settled, mostly private', svc:'mimas/rest/services/boundaries/land_green_white_area_public/MapServer', show:'0', op:.3, c:'#3f8f4f'},
  {id:'graze', n:'Grazing leases', d:'Agricultural public land. Contact the leaseholder first', svc:'titan/rest/services/recaccess/recaccess_grazing/MapServer', show:'0,1', on:1, op:.75, min:9, c:'#e0b100'},
  {id:'parks', n:'Parks & protected areas', d:'Hunting rules depend on the type of area', svc:'titan/rest/services/environment/parks_and_protected_areas_of_alberta_10tm_nad83_aep/MapServer', show:'3,7,11,15,19,23,27,31,35', on:1, op:.55, c:'#2e7d5b'},
  {id:'pra',   n:'Public land recreation areas', d:'Hunting is not allowed inside PRAs', svc:'mimas/rest/services/boundaries/land_public_land_rec_area_public/MapServer', show:'0', on:1, op:.8, min:8, c:'#7b4bb7'},
  {id:'pluz',  n:'Public land use zones', d:'Ghost, McLean Creek, Kananaskis and others: own vehicle and camping rules', svc:'mimas/rest/services/boundaries/land_public_land_use_zone_public/MapServer', show:'0', op:.6, c:'#2b6cb0'},
  {id:'res',   n:'First Nations reserves', d:'Not open to the public without permission', svc:'titan/rest/services/boundaries/federal_indian_reserve/MapServer', show:'0', on:1, op:.7, c:'#8a3b12'},
  {id:'metis', n:'Métis settlements', d:'Not open to the public without permission', svc:'mimas/rest/services/boundaries/indigenous_land_public/MapServer', show:'0', on:1, op:.7, c:'#a0522d'},
  {id:'mil',   n:'Military areas', d:'CFB Suffield, Cold Lake range, Wainwright and others', svc:'titan/rest/services/recaccess/recaccess_military/MapServer', show:'0,1,2,3', on:1, op:.7, c:'#555'},
  {id:'ats',   n:'Township grid (ATS)', d:'Townships, sections, quarters, LSDs', svc:'titan/rest/services/base/alberta_township_system/MapServer', show:null, op:.8, min:10, c:'#999'},
  {id:'trail', n:'Cutlines & trails', d:'Government base access lines', svc:'titan/rest/services/base_access/base_access_cutline_trail/MapServer', show:'0', min:12, c:'#6b4f2a'},
  {id:'cont',  n:'Contours', d:'Government elevation contours', svc:'titan/rest/services/elevation/provincial_elevation/MapServer', show:null, op:.8, min:12, c:'#9b6a3a'},
  {id:'camp',  n:'Camping pass area', d:'Public Lands Camping Pass required', svc:'mimas/rest/services/boundaries/land_public_land_camping_pass_public/MapServer', show:'0', op:.35, c:'#2a9d8f'},
  {id:'kpass', n:'Kananaskis Conservation Pass area', d:'Pass needed to park a vehicle', svc:'mimas/rest/services/boundaries/park_kananaskis_conservation_pass_public/MapServer', show:'0', op:.35, c:'#5c8dd6'}
];
const R = 20037508.342789244;
const tileURL = (o, c) => {
  const s = 2 * R / 2 ** c.z, x0 = -R + c.x * s, y1 = R - c.y * s;
  return AG + o.svc + '/export?bbox=' + [x0, y1 - s, x0 + s, y1].map(v => v.toFixed(2)).join(',') +
    '&bboxSR=3857&imageSR=3857&size=1024,1024&dpi=192&format=png32&transparent=true&f=image' + (o.show ? '&layers=show:' + o.show : '');
};
const GovTiles = L.TileLayer.extend({ getTileUrl(c) { return tileURL(this.options.ov, {x:c.x, y:c.y, z:this._getZoomForUrl()}); } });

const view = store.get('view', {c:[51.2, -114.6], z:9});
const map = L.map('map', {zoomControl:false, center:view.c, zoom:view.z, maxZoom:18, worldCopyJump:false});
map.on('moveend', () => { const c = map.getCenter(); store.set('view', {c:[+c.lat.toFixed(5), +c.lng.toFixed(5)], z:map.getZoom()}); });
let baseKey = store.get('base', 'topo'), baseL, labL;
const setBase = k => {
  baseKey = BASES[k] ? k : 'topo'; store.set('base', baseKey);
  if (baseL) map.removeLayer(baseL); if (labL) { map.removeLayer(labL); labL = null; }
  const b = BASES[baseKey];
  baseL = L.tileLayer(b.u, {attribution:b.a, maxZoom:18, maxNativeZoom:b.max, subdomains:'abc'}).addTo(map).bringToBack();
  if (b.lab) labL = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {maxZoom:18, pane:'overlayPane', zIndex:50}).addTo(map);
};
setBase(baseKey);
const layerOn = store.get('layers', Object.fromEntries(OV.map(o => [o.id, !!o.on])));
const ovL = {};
OV.forEach((o, i) => {
  ovL[o.id] = new GovTiles('', {ov:o, tileSize:512, zoomOffset:-1, opacity:o.op ?? 1, minZoom:o.min ?? 0, maxZoom:18, zIndex:100 + i, attribution:'Government of Alberta', errorTileUrl:'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='});
  if (layerOn[o.id]) ovL[o.id].addTo(map);
});
const setLayer = (id, on) => { layerOn[id] = on; store.set('layers', layerOn); on ? ovL[id].addTo(map) : map.removeLayer(ovL[id]); };

/* ---------- bottom sheet ---------- */
let sheetKind = null;
const openSheet = (html, kind) => { $('#sb').innerHTML = html; $('#sheet').hidden = false; $('#sheet').scrollTop = 0; sheetKind = kind; markBar(kind); };
const closeSheet = () => { $('#sheet').hidden = true; sheetKind = null; markBar(); if (tapM) { map.removeLayer(tapM); tapM = null; } };
$('#sheetX').onclick = closeSheet;
const markBar = k => document.querySelectorAll('.bar button').forEach(b => b.classList.toggle('on', b.dataset.t === k || (b.dataset.t === 'measure' && mode === 'measure')));

/* ---------- what's here (identify) ---------- */
const q = (svc, layer, fields, ll) => getJSON(AG + svc + '/' + layer + '/query?geometry=' + ll.lng + ',' + ll.lat +
  '&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=' + fields + '&returnGeometry=false&f=json')
  .then(j => (j.features || []).map(f => f.attributes)).catch(() => null);
const ident = (svc, layers, ll) => getJSON(AG + svc + '/identify?geometry=' + ll.lng + ',' + ll.lat + '&geometryType=esriGeometryPoint&sr=4326&layers=all:' + layers +
  '&tolerance=0&mapExtent=' + [ll.lng - .01, ll.lat - .01, ll.lng + .01, ll.lat + .01] + '&imageDisplay=100,100,96&returnGeometry=false&f=json')
  .then(j => (j.results || []).map(r => r.attributes)).catch(() => null);
const SV = Object.fromEntries(OV.map(o => [o.id, o.svc]));
const WMU_SVC = 'mimas/rest/services/boundaries/fishwild_wildlife_mgmt_unit_public/MapServer';
const LSD_SVC = 'titan/rest/services/cadastre/ct_seamless_legal_subdivision_grid/MapServer';
const PARK = { // type: [label, hunting note, verdict]
  NP:['National park','No hunting','no'], ER:['Ecological reserve','No hunting','no'], WA:['Wilderness area','No hunting','no'],
  PP:['Provincial park','Hunting usually not allowed, except where the regs list it','no'], PRA:['Provincial recreation area','Hunting usually not allowed','no'],
  WPP:['Wildland provincial park','Hunting generally allowed; check park rules','ok'], WWP:['Willmore Wilderness Park','Hunting generally allowed; check park rules','ok'],
  NA:['Natural area','Hunting generally allowed unless posted; check the regs','warn'], HR:['Heritage rangeland','Access and hunting by permission; check the regs','warn']
};
const wmuRegs = code => {
  const n = +code;
  const s = n === 732 || (n >= 100 && n < 200) ? 100 : [728, 730, 936].includes(n) || (n >= 200 && n < 300) ? 200 : n >= 300 && n < 400 ? 300 : n >= 400 && n < 500 ? 400 : 500;
  return 'https://albertaregulations.ca/huntingregs/wmu' + s + '.html';
};
const legal = a => a ? `${a.LSD ? 'LSD ' + a.LSD + ' · ' : ''}${a.QTR}-${a.SEC}-${a.TWP}-${a.RGE}-W${a.MER}` : null;

async function whatsHere(ll) {
  const z = await Promise.all([
    q(WMU_SVC, 0, 'WMUNIT_CODE,WMUNIT_NAME', ll), q(LSD_SVC, 0, 'LSD,QTR,SEC,TWP,RGE,MER', ll),
    q(SV.gw, 0, 'GWA_NAME', ll), q(SV.pluz, 0, 'PLUZ_NAME', ll), q(SV.pra, 0, 'PLREC_NAME', ll),
    ident(SV.parks, OV.find(o => o.id === 'parks').show, ll), q(SV.graze, 1, 'ACTIVITY_ID,ACTIVITY_TYPE,ACRES,COMMON_NAME,PGR_TYPE', ll),
    q(SV.res, 0, 'IRES_NAME,NTN_NAME', ll), q(SV.metis, 0, 'METIS_NAME', ll), ident(SV.mil, '1,3', ll), q(SV.camp, 0, 'Name', ll), q(SV.kpass, 0, '*', ll)
  ]);
  const [wmu, lsd, gw, pluz, pra, parks, graze, res, metis, mil, camp, kp] = z.map(r => r && r.length ? r : null);
  const park = parks && parks[0];
  return {wmu:wmu && wmu[0], lsd:lsd && lsd[0], gw:gw && gw[0].GWA_NAME, pluz:pluz && pluz[0].PLUZ_NAME, pra:pra && pra[0].PLREC_NAME,
    park, graze:graze && graze[0], res:res && res[0], metis:metis && metis[0], mil:mil && mil[0], camp:!!camp, kpass:!!kp,
    failed:z.filter(r => r === null).length};
}
function verdict(h) {
  if (h.res) return ['no', 'First Nation reserve: ' + (h.res.IRES_NAME || '') + '. Do not enter without the Nation’s permission.'];
  if (h.metis) return ['no', 'Métis settlement: ' + (h.metis.METIS_NAME || '') + '. Permission needed.'];
  if (h.mil) return ['no', 'Military area: ' + (h.mil.MB_NAME || h.mil.AWR_NAME || '') + '. No entry without authorization.'];
  if (h.pra) return ['no', 'Public land recreation area: ' + h.pra + '. No hunting inside.'];
  if (h.park) { const p = PARK[(h.park.TYPE || '').trim()] || ['Protected area', 'Check the regs', 'warn']; return [p[2], p[0] + ': ' + h.park.NAME + '. ' + p[1] + '.']; }
  if (h.graze) return ['warn', 'Grazing lease ' + h.graze.ACTIVITY_ID + ' (public land). Contact the leaseholder before you go.'];
  if (/green/i.test(h.gw || '')) return ['ok', 'Green Zone: likely Crown land. Check for dispositions, closures and posted signs.'];
  if (/white/i.test(h.gw || '')) return ['info', 'White Zone: mostly private land. You need the landowner’s permission.'];
  return ['info', 'No land status found for this spot.'];
}

let tapM = null, lastHere = null;
async function showHere(ll, title) {
  if (tapM) map.removeLayer(tapM);
  tapM = L.marker(ll, {icon:L.divIcon({className:'', html:'<div class="tap"></div>', iconSize:[16, 16]})}).addTo(map);
  openSheet(`<h2>${esc(title || 'This spot')}</h2><p class="mute">Checking government layers…</p>`, 'here');
  const [h, wx] = await Promise.all([whatsHere(ll), weather(ll)]);
  if (sheetKind !== 'here') return;
  lastHere = {ll, h};
  const [vc, vt] = verdict(h);
  const w = h.wmu, code = w ? String(+w.WMUNIT_CODE) : null;
  const rows = [
    ['WMU', w ? `<b>${code}</b> ${esc(w.WMUNIT_NAME)} · <a href="${wmuRegs(code)}" target="_blank" rel="noopener">seasons</a>` : '—'],
    ['Legal land', esc(legal(h.lsd) || '—')],
    ['Zone', esc(h.gw || '—')],
    h.pluz && ['Land use zone', esc(h.pluz) + ' PLUZ'],
    h.park && ['Protected area', esc(h.park.NAME) + ' <span class="mute">(' + esc((PARK[(h.park.TYPE || '').trim()] || ['area'])[0]) + ')</span>'],
    h.graze && ['Lease', `${esc(h.graze.ACTIVITY_ID)} · ${Math.round(h.graze.ACRES)} ac${h.graze.COMMON_NAME && h.graze.COMMON_NAME !== 'Null' ? ' · ' + esc(h.graze.COMMON_NAME) : ''}`],
    h.camp && ['Camping', 'Public Lands Camping Pass area'],
    h.kpass && ['Parking', 'Kananaskis Conservation Pass area'],
    ['Lat, long', ll.lat.toFixed(5) + ', ' + ll.lng.toFixed(5)]
  ].filter(Boolean);
  openSheet(`<h2>${esc(title || (w ? 'WMU ' + code : 'This spot'))}</h2>
    <div class="verdict ${vc}">${esc(vt)}</div>
    <dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    ${h.graze ? `<p class="mute">Leaseholder contact and access conditions are on the province's <a href="https://geospatial.alberta.ca/RecAccess/" target="_blank" rel="noopener">recreation access map</a>. Search ${esc(h.graze.ACTIVITY_ID)} there, or call 310-LAND (5263).</p>` : ''}
    ${sunHTML(ll)}${wx}
    <div class="row"><button class="btn p" id="hMark">Mark this spot</button>
    <a class="btn" href="https://www.google.com/maps/dir/?api=1&destination=${ll.lat},${ll.lng}" target="_blank" rel="noopener">Directions</a>
    <button class="btn" id="hCopy">Copy coords</button></div>
    ${h.failed ? `<p class="mute">${h.failed} layer check${h.failed > 1 ? 's' : ''} didn't answer (offline or slow). Tap again to retry.</p>` : ''}
    <p class="mute">A guide, not a legal ruling. Land status changes, and signs and closures win. Check the current regs before you hunt.</p>`, 'here');
  $('#hMark').onclick = () => editWpt({lat:ll.lat, lng:ll.lng, type:'other', name:'', note:legal(h.lsd) ? 'Legal: ' + legal(h.lsd) : ''});
  $('#hCopy').onclick = () => navigator.clipboard?.writeText(ll.lat.toFixed(5) + ', ' + ll.lng.toFixed(5)).then(() => toast('Copied'), () => toast('Copy blocked'));
}

/* ---------- sun & wind ---------- */
function sunTimes(ll, d = new Date()) {
  const t = SunCalc.getTimes(d, ll.lat, ll.lng);
  return {rise:t.sunrise, set:t.sunset, open:new Date(t.sunrise - 18e5), close:new Date(+t.sunset + 18e5)};
}
function sunHTML(ll) {
  const now = new Date(), s = sunTimes(ll, now), tm = sunTimes(ll, new Date(+now + 864e5));
  const legalNow = now >= s.open && now <= s.close;
  const status = legalNow ? `Legal light now, ends ${fmtT(s.close)}` : now < s.open ? `Opens ${fmtT(s.open)}` : `Closed. Opens ${fmtT(tm.open)} tomorrow`;
  return `<h3>Legal shooting light</h3><div class="sun">
    <div><small>Starts (½ h before sunrise)</small><span class="big">${fmtT(s.open)}</span><small>Sunrise ${fmtT(s.rise)}</small></div>
    <div><small>Ends (½ h after sunset)</small><span class="big">${fmtT(s.close)}</span><small>Sunset ${fmtT(s.set)}</small></div></div>
    <p class="${legalNow ? '' : 'mute'}"><b>${status}</b></p>`;
}
const DIRS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const dirName = deg => DIRS[Math.round(deg / 22.5) % 16];
async function weather(ll) {
  try {
    const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${ll.lat.toFixed(3)}&longitude=${ll.lng.toFixed(3)}&current=temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation&hourly=wind_direction_10m,wind_speed_10m,temperature_2m&forecast_hours=9&timezone=${TZ}`, 7000);
    const c = j.current, from = c.wind_direction_10m, to = (from + 180) % 360;
    const hrs = j.hourly.time.slice(0, 9).filter((_, i) => i % 2 === 0).map((t, k) => { const i = k * 2;
      return `<span>${new Date(t + ':00-07:00').toLocaleTimeString('en-CA', {hour:'numeric', timeZone:TZ})}: ${dirName(j.hourly.wind_direction_10m[i])} ${Math.round(j.hourly.wind_speed_10m[i])}</span>`; }).join(' · ');
    return `<h3>Wind &amp; weather</h3><div class="wind">
      <svg viewBox="0 0 54 54"><circle cx="27" cy="27" r="25" fill="none" stroke="currentColor" opacity=".25"/><text x="27" y="10" text-anchor="middle" font-size="8" fill="currentColor">N</text>
      <g transform="rotate(${to} 27 27)"><path d="M27 8 34 30 27 25 20 30Z" fill="#ff5a1f"/><path d="M27 25v20" stroke="#ff5a1f" stroke-width="3"/></g></svg>
      <div><b>From the ${dirName(from)}, ${Math.round(c.wind_speed_10m)} km/h</b> (gusts ${Math.round(c.wind_gusts_10m)}) · ${Math.round(c.temperature_2m)}°C<br>
      <span class="mute">Your scent blows ${dirName(to)}. Come at game from the ${dirName(to)} side.</span></div></div>
      <p class="mute">${hrs} <br>Open-Meteo forecast.</p>`;
  } catch { return '<p class="mute">Wind forecast unavailable offline.</p>'; }
}

/* ---------- GPS ---------- */
let me = null, meM = null, accC = null, follow = false, watchId = null, lastLook = null;
const meIcon = L.divIcon({className:'', html:'<div class="me"></div>', iconSize:[18, 18]});
function startGPS() {
  if (watchId != null) return;
  if (!navigator.geolocation) return toast('No GPS in this browser');
  watchId = navigator.geolocation.watchPosition(onPos, e => { toast(e.code === 1 ? 'Location blocked. Allow it in browser settings.' : 'No GPS fix yet'); }, {enableHighAccuracy:true, maximumAge:4000, timeout:30000});
}
function onPos(p) {
  const ll = L.latLng(p.coords.latitude, p.coords.longitude); const first = !me;
  me = {ll, acc:p.coords.accuracy, t:p.timestamp};
  if (!meM) { meM = L.marker(ll, {icon:meIcon, zIndexOffset:1000}).addTo(map); accC = L.circle(ll, {radius:me.acc, weight:1, color:'#1e7cff', fillOpacity:.08, interactive:false}).addTo(map); }
  meM.setLatLng(ll); accC.setLatLng(ll).setRadius(me.acc);
  if (first || follow) map.setView(ll, first ? Math.max(map.getZoom(), 14) : map.getZoom());
  if (rec) addTrackPt(ll, me.acc);
  if (!lastLook || ll.distanceTo(lastLook.ll) > 150 || Date.now() - lastLook.t > 120000) { lastLook = {ll, t:Date.now()}; updateStrip(ll); }
}
async function updateStrip(ll) {
  const [w, l, g] = await Promise.all([q(WMU_SVC, 0, 'WMUNIT_CODE,WMUNIT_NAME', ll), q(LSD_SVC, 0, 'LSD,QTR,SEC,TWP,RGE,MER', ll), q(SV.gw, 0, 'GWA_NAME', ll)]);
  const s = sunTimes(ll), now = new Date(), lit = now >= s.open && now <= s.close;
  const st = $('#strip'); st.hidden = false;
  st.innerHTML = `<span class="dot"></span>${w && w[0] ? `<b>WMU ${+w[0].WMUNIT_CODE}</b>` : '<b>WMU ?</b>'}<span>${esc(l && l[0] ? legal(l[0]) : '')}</span><span>${esc(g && g[0] ? g[0].GWA_NAME : '')}</span><span>${lit ? 'Legal light until ' + fmtT(s.close) : 'Legal light from ' + fmtT(now < s.open ? s.open : sunTimes(ll, new Date(+now + 864e5)).open)}</span>`;
  st.onclick = () => showHere(ll, 'You are here');
}
$('#bLocate').onclick = () => {
  startGPS();
  if (me) { follow = !follow; $('#bLocate').classList.toggle('on', follow); map.setView(me.ll, Math.max(map.getZoom(), 15)); toast(follow ? 'Following you' : 'Stopped following'); }
  else { follow = true; $('#bLocate').classList.add('on'); toast('Finding you…'); }
};
map.on('dragstart', () => { if (follow) { follow = false; $('#bLocate').classList.remove('on'); } });

/* ---------- waypoints ---------- */
const TYPES = {
  truck:['Truck','#1e7cff','T'], camp:['Camp','#2a9d8f','C'], stand:['Stand / blind','#6b4f2a','S'], glass:['Glassing','#5c6bc0','G'],
  sight:['Sighting','#e0a100','!'], sign:['Sign / tracks','#8d6e63','s'], harvest:['Harvest','#c8362b','H'], blood:['Blood trail','#8b0000','B'],
  water:['Water','#0288d1','W'], gate:['Gate / access','#555','A'], birds:['Birds','#7cb342','b'], other:['Other','#ff5a1f','•']
};
let wpts = store.get('wpts', []);
const wLayer = L.layerGroup().addTo(map);
const pinIcon = t => { const [, c, g] = TYPES[t] || TYPES.other; return L.divIcon({className:'', html:`<div class="pin" style="background:${c}"><span>${g}</span></div>`, iconSize:[30, 30], iconAnchor:[15, 30]}); };
function drawWpts() {
  wLayer.clearLayers();
  wpts.forEach(w => L.marker([w.lat, w.lng], {icon:pinIcon(w.type), title:w.name}).on('click', e => { L.DomEvent.stop(e); showWpt(w.id); }).addTo(wLayer));
}
const saveW = () => { store.set('wpts', wpts); drawWpts(); };
function bearing(a, b) {
  const r = Math.PI / 180, y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r);
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
function showWpt(id) {
  const w = wpts.find(x => x.id === id); if (!w) return;
  const ll = L.latLng(w.lat, w.lng);
  const rel = me ? `<p><b>${km(me.ll.distanceTo(ll))}</b> ${dirName(bearing(me.ll, ll))} of you (${Math.round(bearing(me.ll, ll))}°)</p>` : '';
  openSheet(`<h2>${esc(w.name || TYPES[w.type]?.[0] || 'Waypoint')}</h2><p class="mute">${esc(TYPES[w.type]?.[0] || '')} · ${fmtD(w.t)}</p>
    ${w.note ? `<p>${esc(w.note)}</p>` : ''}${rel}<p class="mute">${w.lat.toFixed(5)}, ${w.lng.toFixed(5)}</p>
    <div class="row"><button class="btn p" id="wE">Edit</button><button class="btn" id="wH">What's here</button>
    <a class="btn" href="https://www.google.com/maps/dir/?api=1&destination=${w.lat},${w.lng}" target="_blank" rel="noopener">Directions</a>
    <button class="btn d" id="wD">Delete</button></div>`, 'wpt');
  $('#wE').onclick = () => editWpt(w); $('#wH').onclick = () => showHere(ll, w.name || 'Waypoint');
  $('#wD').onclick = () => { if ($('#wD').dataset.c) { wpts = wpts.filter(x => x.id !== id); saveW(); closeSheet(); toast('Deleted'); } else { $('#wD').dataset.c = 1; $('#wD').textContent = 'Tap again to delete'; } };
}
function editWpt(w) {
  const isNew = !w.id; let type = w.type || 'other';
  openSheet(`<h2>${isNew ? 'New waypoint' : 'Edit waypoint'}</h2>
    <div class="types">${Object.entries(TYPES).map(([k, [n, c]]) => `<button data-k="${k}" class="${k === type ? 'on' : ''}"><span class="sw" style="background:${c}"></span>${n}</button>`).join('')}</div>
    <label class="field"><span>Name</span><input id="wn" value="${esc(w.name)}" maxlength="60" placeholder="${esc(TYPES[type][0])}"></label>
    <label class="field"><span>Notes</span><textarea id="wno" rows="3">${esc(w.note)}</textarea></label>
    <p class="mute">${w.lat.toFixed(5)}, ${w.lng.toFixed(5)}</p>
    <div class="row"><button class="btn p" id="wS">Save</button><button class="btn" id="wC">Cancel</button></div>`, 'mark');
  document.querySelectorAll('.types button').forEach(b => b.onclick = () => { type = b.dataset.k; document.querySelectorAll('.types button').forEach(x => x.classList.toggle('on', x === b)); $('#wn').placeholder = TYPES[type][0]; });
  $('#wC').onclick = () => isNew ? closeSheet() : showWpt(w.id);
  $('#wS').onclick = () => {
    const rec2 = {...w, type, name:$('#wn').value.trim(), note:$('#wno').value.trim()};
    if (isNew) { rec2.id = uid(); rec2.t = Date.now(); wpts.push(rec2); } else wpts = wpts.map(x => x.id === w.id ? rec2 : x);
    saveW(); toast('Waypoint saved'); showWpt(rec2.id);
  };
}

/* ---------- tracks ---------- */
let trks = store.get('trks', []), rec = null, recLine = null, wake = null;
const tLayer = L.layerGroup().addTo(map);
const trkLen = pts => pts.reduce((s, p, i) => i ? s + L.latLng(p).distanceTo(L.latLng(pts[i - 1])) : 0, 0);
function drawTrks() { tLayer.clearLayers(); trks.filter(t => !t.hide).forEach(t => L.polyline(t.pts.map(p => [p[0], p[1]]), {color:t.c || '#c8362b', weight:4, opacity:.85}).on('click', e => { L.DomEvent.stop(e); showTrk(t.id); }).addTo(tLayer)); }
const saveT = () => { store.set('trks', trks); drawTrks(); };
function addTrackPt(ll, acc) {
  if (acc > 50) return; const last = rec.pts[rec.pts.length - 1];
  if (last && ll.distanceTo(L.latLng(last[0], last[1])) < 8) return;
  rec.pts.push([+ll.lat.toFixed(6), +ll.lng.toFixed(6), Date.now()]); recLine.addLatLng(ll); store.set('rec', rec); recBar();
}
function recBar() {
  if (!rec) return; const mins = Math.round((Date.now() - rec.t) / 6e4);
  $('#modebar').hidden = false;
  $('#modebar').innerHTML = `<span class="v">● ${km(trkLen(rec.pts))} · ${Math.floor(mins / 60)}h ${mins % 60}m</span><button class="btn p" id="rStop">Stop &amp; save</button>`;
  $('#rStop').onclick = stopRec;
}
async function startRec(resume) {
  rec = resume || {id:uid(), t:Date.now(), pts:[]};
  recLine = L.polyline(rec.pts.map(p => [p[0], p[1]]), {color:'#ff5a1f', weight:5}).addTo(map);
  startGPS(); follow = true; $('#bLocate').classList.add('on');
  try { wake = await navigator.wakeLock?.request('screen'); } catch {}
  document.querySelector('[data-t=track]').classList.add('rec'); recBar(); recBar.h = setInterval(recBar, 30000);
  toast('Recording. Keep the screen on for a full track.', 4000);
}
function stopRec() {
  clearInterval(recBar.h); document.querySelector('[data-t=track]').classList.remove('rec'); $('#modebar').hidden = true;
  if (recLine) map.removeLayer(recLine); try { wake?.release(); } catch {}
  if (rec.pts.length > 1) { trks.push({id:rec.id, t:rec.t, name:'Track ' + fmtD(rec.t), pts:rec.pts, c:'#c8362b'}); saveT(); toast('Track saved: ' + km(trkLen(rec.pts))); }
  else toast('Too short to save');
  rec = null; store.set('rec', null);
}
function showTrk(id) {
  const t = trks.find(x => x.id === id); if (!t) return;
  const dur = t.pts.length > 1 && t.pts[0][2] ? Math.round((t.pts[t.pts.length - 1][2] - t.pts[0][2]) / 6e4) : null;
  openSheet(`<h2>${esc(t.name)}</h2><p><b>${km(trkLen(t.pts))}</b>${dur != null ? ` · ${Math.floor(dur / 60)}h ${dur % 60}m` : ''} · ${t.pts.length} points</p>
    <label class="field"><span>Name</span><input id="tn" value="${esc(t.name)}"></label>
    <div class="row"><button class="btn p" id="tS">Save name</button><button class="btn" id="tZ">Zoom to</button><button class="btn" id="tG">Export GPX</button><button class="btn d" id="tD">Delete</button></div>`, 'trk');
  $('#tS').onclick = () => { t.name = $('#tn').value.trim() || t.name; saveT(); toast('Saved'); };
  $('#tZ').onclick = () => map.fitBounds(L.latLngBounds(t.pts.map(p => [p[0], p[1]])).pad(.2));
  $('#tG').onclick = () => download(t.name + '.gpx', gpx([], [t]));
  $('#tD').onclick = () => { if ($('#tD').dataset.c) { trks = trks.filter(x => x.id !== id); saveT(); closeSheet(); } else { $('#tD').dataset.c = 1; $('#tD').textContent = 'Tap again to delete'; } };
}

/* ---------- measure ---------- */
let mode = null, mPts = [], mLine = null, mPoly = null, mDots = L.layerGroup();
function measureBar() {
  const len = mPts.reduce((s, p, i) => i ? s + p.distanceTo(mPts[i - 1]) : 0, 0);
  const area = mPts.length > 2 ? polyArea(mPts) : 0;
  $('#modebar').hidden = false;
  $('#modebar').innerHTML = `<span class="v">${mPts.length ? km(len) : 'Tap the map to measure'}${area ? ' · ' + (area / 1e4).toFixed(1) + ' ha (' + Math.round(area / 4046.86) + ' ac)' : ''}</span>
    <button class="btn" id="mU">Undo</button><button class="btn p" id="mX">Done</button>`;
  $('#mU').onclick = () => { mPts.pop(); drawMeasure(); }; $('#mX').onclick = endMeasure;
}
function polyArea(pts) { // spherical excess approximation, m²
  const r = Math.PI / 180, R2 = 6378137; let s = 0;
  pts.forEach((p, i) => { const q2 = pts[(i + 1) % pts.length]; s += (q2.lng - p.lng) * r * (2 + Math.sin(p.lat * r) + Math.sin(q2.lat * r)); });
  return Math.abs(s * R2 * R2 / 2);
}
function drawMeasure() {
  mDots.clearLayers(); if (mLine) map.removeLayer(mLine); if (mPoly) map.removeLayer(mPoly);
  mLine = L.polyline(mPts, {color:'#ff5a1f', weight:3, dashArray:'6 6'}).addTo(map);
  if (mPts.length > 2) mPoly = L.polygon(mPts, {color:'#ff5a1f', weight:0, fillOpacity:.12, interactive:false}).addTo(map);
  mPts.forEach(p => L.marker(p, {icon:L.divIcon({className:'', html:'<div class="mv"></div>', iconSize:[12, 12]}), interactive:false}).addTo(mDots));
  measureBar();
}
function startMeasure() { if (rec) return toast('Stop the track first'); closeSheet(); mode = 'measure'; mPts = []; mDots.addTo(map); drawMeasure(); markBar(); }
function endMeasure() { mode = null; mPts = []; drawMeasure(); map.removeLayer(mDots); if (mLine) map.removeLayer(mLine); $('#modebar').hidden = true; markBar(); }

map.on('click', e => { if (mode === 'measure') { mPts.push(e.latlng); drawMeasure(); } else showHere(e.latlng); });

/* ---------- layers panel ---------- */
function layersSheet() {
  openSheet(`<h2>Map layers</h2><div class="seg">${Object.entries(BASES).map(([k, b]) => `<button data-b="${k}" class="${k === baseKey ? 'on' : ''}">${b.n}</button>`).join('')}</div>
    <h3>Government of Alberta layers</h3>
    ${OV.map(o => `<div class="lay"><input type="checkbox" id="L_${o.id}" ${layerOn[o.id] ? 'checked' : ''}><label for="L_${o.id}"><span class="sw" style="background:${o.c};display:inline-block;vertical-align:-2px;margin-right:6px"></span>${o.n}<small>${o.d}${o.min ? ` · shows from zoom ${o.min}` : ''}</small></label></div>`).join('')}
    <p class="mute">Layers come live from geospatial.alberta.ca, so they match the province's current data.</p>`, 'layers');
  document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { setBase(b.dataset.b); document.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b)); });
  OV.forEach(o => $('#L_' + o.id).onchange = e => setLayer(o.id, e.target.checked));
}

/* ---------- saved panel + import/export ---------- */
function savedSheet() {
  const near = me ? m => me.ll.distanceTo(L.latLng(m.lat, m.lng)) : null;
  const ws = [...wpts].sort((a, b) => near ? near(a) - near(b) : b.t - a.t);
  openSheet(`<h2>Saved</h2>
    <h3>Waypoints (${wpts.length})</h3>${ws.length ? `<ul class="list">${ws.map(w => `<li><span class="sw" style="background:${(TYPES[w.type] || TYPES.other)[1]}"></span><span class="t"><b>${esc(w.name || TYPES[w.type]?.[0])}</b><span class="mute">${esc(TYPES[w.type]?.[0] || '')}${near ? ' · ' + km(near(w)) + ' away' : ' · ' + fmtD(w.t)}</span></span><button class="btn" data-w="${w.id}">Go</button></li>`).join('')}</ul>` : '<p class="mute">Nothing yet. Use Mark, or tap the map and choose Mark this spot.</p>'}
    <h3>Tracks (${trks.length})</h3>${trks.length ? `<ul class="list">${trks.map(t => `<li><input type="checkbox" data-v="${t.id}" ${t.hide ? '' : 'checked'} aria-label="Show ${esc(t.name)}" style="width:22px;height:22px;accent-color:#ff5a1f"><span class="t"><b>${esc(t.name)}</b><span class="mute">${km(trkLen(t.pts))}</span></span><button class="btn" data-t="${t.id}">Open</button></li>`).join('')}</ul>` : '<p class="mute">No tracks yet. Press Track to record your walk.</p>'}
    <div class="row"><button class="btn p" id="xG">Export all (GPX)</button><button class="btn" id="xJ">Export GeoJSON</button><button class="btn" id="xI">Import GPX / KML</button></div>
    <p class="mute">Import works with files exported from iHunter, onX, Gaia, Garmin and Google Earth. Your data stays on this device; export a backup now and then.</p>`, 'saved');
  document.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { const w = wpts.find(x => x.id === b.dataset.w); map.setView([w.lat, w.lng], Math.max(map.getZoom(), 15)); showWpt(w.id); });
  document.querySelectorAll('[data-t]').forEach(b => { if (b.closest('.list')) b.onclick = () => { showTrk(b.dataset.t); $('#tZ').click(); }; });
  document.querySelectorAll('[data-v]').forEach(c => c.onchange = () => { const t = trks.find(x => x.id === c.dataset.v); t.hide = !c.checked; saveT(); });
  $('#xG').onclick = () => download('alberta-atlas.gpx', gpx(wpts, trks));
  $('#xJ').onclick = () => download('alberta-atlas.geojson', JSON.stringify(geojson(), null, 1));
  $('#xI').onclick = () => $('#file').click();
}
const x = s => esc(s);
const gpx = (ws, ts) => `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Alberta Atlas" xmlns="http://www.topografix.com/GPX/1/1">\n` +
  ws.map(w => `<wpt lat="${w.lat}" lon="${w.lng}"><time>${new Date(w.t).toISOString()}</time><name>${x(w.name || TYPES[w.type]?.[0])}</name><desc>${x(w.note)}</desc><type>${x(TYPES[w.type]?.[0])}</type></wpt>`).join('\n') +
  ts.map(t => `\n<trk><name>${x(t.name)}</name><trkseg>${t.pts.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] ? `<time>${new Date(p[2]).toISOString()}</time>` : ''}</trkpt>`).join('')}</trkseg></trk>`).join('') + '\n</gpx>';
const geojson = () => ({type:'FeatureCollection', features:[
  ...wpts.map(w => ({type:'Feature', geometry:{type:'Point', coordinates:[w.lng, w.lat]}, properties:{name:w.name, type:w.type, note:w.note, time:new Date(w.t).toISOString()}})),
  ...trks.map(t => ({type:'Feature', geometry:{type:'LineString', coordinates:t.pts.map(p => [p[1], p[0]])}, properties:{name:t.name}}))]});
function download(name, text) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type:'application/octet-stream'})); a.download = name.replace(/[^\w .-]/g, '_');
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const guessType = s => { s = (s || '').toLowerCase();
  return /truck|park|vehicle/.test(s) ? 'truck' : /camp/.test(s) ? 'camp' : /stand|blind|tree/.test(s) ? 'stand' : /blood/.test(s) ? 'blood' : /kill|harvest|down/.test(s) ? 'harvest' : /water|creek|spring/.test(s) ? 'water' : /gate|access/.test(s) ? 'gate' : /track|rub|scrape|sign|bed/.test(s) ? 'sign' : /grouse|pheas|bird|duck/.test(s) ? 'birds' : 'other'; };
$('#file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const txt = await f.text(); let nw = 0, nt = 0;
  try {
    if (/\.(geo)?json$/i.test(f.name)) {
      (JSON.parse(txt).features || []).forEach(ft => { const g = ft.geometry, p = ft.properties || {};
        if (g?.type === 'Point') { wpts.push({id:uid(), lat:g.coordinates[1], lng:g.coordinates[0], name:p.name || '', note:p.note || p.description || '', type:TYPES[p.type] ? p.type : guessType(p.name), t:Date.now()}); nw++; }
        if (g?.type === 'LineString') { trks.push({id:uid(), t:Date.now(), name:p.name || f.name, pts:g.coordinates.map(c => [c[1], c[0]])}); nt++; } });
    } else {
      const d = new DOMParser().parseFromString(txt, 'application/xml'), tx = (el, n) => el.getElementsByTagName(n)[0]?.textContent?.trim() || '';
      [...d.getElementsByTagName('wpt')].forEach(w => { wpts.push({id:uid(), lat:+w.getAttribute('lat'), lng:+w.getAttribute('lon'), name:tx(w, 'name'), note:tx(w, 'desc') || tx(w, 'cmt'), type:guessType(tx(w, 'name') + ' ' + tx(w, 'type') + ' ' + tx(w, 'sym')), t:Date.parse(tx(w, 'time')) || Date.now()}); nw++; });
      [...d.getElementsByTagName('trk')].forEach(t => { const pts = [...t.getElementsByTagName('trkpt')].map(p => [+p.getAttribute('lat'), +p.getAttribute('lon'), Date.parse(tx(p, 'time')) || undefined]); if (pts.length > 1) { trks.push({id:uid(), t:Date.now(), name:tx(t, 'name') || f.name, pts}); nt++; } });
      [...d.getElementsByTagName('Placemark')].forEach(pm => {
        const pt = pm.getElementsByTagName('Point')[0], ls = pm.getElementsByTagName('LineString')[0];
        const cs = el => tx(el, 'coordinates').split(/\s+/).filter(Boolean).map(c => c.split(',').map(Number));
        if (pt) { const [lng, lat] = cs(pt)[0]; wpts.push({id:uid(), lat, lng, name:tx(pm, 'name'), note:tx(pm, 'description').replace(/<[^>]+>/g, ' '), type:guessType(tx(pm, 'name')), t:Date.now()}); nw++; }
        if (ls) { trks.push({id:uid(), t:Date.now(), name:tx(pm, 'name') || f.name, pts:cs(ls).map(c => [c[1], c[0]])}); nt++; }
      });
    }
  } catch { return toast('Could not read that file'); }
  wpts = wpts.filter(w => isFinite(w.lat) && isFinite(w.lng)); saveW(); saveT();
  toast(`Imported ${nw} waypoints, ${nt} tracks`); savedSheet();
};

/* ---------- search ---------- */
async function zoomQuery(svc, where, label) {
  const j = await getJSON(AG + svc + '/0/query?where=' + encodeURIComponent(where) + '&returnExtentOnly=true&outSR=4326&f=json').catch(() => null);
  const e = j?.extent; if (!e || !isFinite(e.xmin)) return false;
  const b = L.latLngBounds([e.ymin, e.xmin], [e.ymax, e.xmax]); map.fitBounds(b.pad(.1)); showHere(b.getCenter(), label); return true;
}
$('#sf').onsubmit = async ev => {
  ev.preventDefault(); const s = $('#q').value.trim(); if (!s) return; $('#q').blur();
  let m;
  if ((m = s.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/))) { let a = +m[1], b = +m[2]; if (a < 0 && b > 0) [a, b] = [b, a]; const ll = L.latLng(a, b); map.setView(ll, 15); return showHere(ll, 'Coordinates'); }
  if ((m = s.match(/^(?:wmu\s*)?(\d{3})$/i))) { if (!(await zoomQuery(WMU_SVC, `WMUNIT_CODE='${m[1].padStart(5, '0')}'`, 'WMU ' + +m[1]))) toast('WMU not found'); return; }
  if ((m = s.replace(/\s+/g, '-').toUpperCase().match(/^(?:LSD-?)?(?:(\d{1,2})-)?(?:(NE|NW|SE|SW)-)?(\d{1,2})-(\d{1,3})-(\d{1,2})-W?(\d)M?$/))) {
    const [, lsd, qtr, sec, twp, rge, mer] = m;
    const w = `SEC=${+sec} AND TWP=${+twp} AND RGE=${+rge} AND MER=${+mer}` + (qtr ? ` AND QTR='${qtr}'` : '') + (lsd && !qtr ? ` AND LSD=${+lsd}` : '');
    if (!(await zoomQuery(LSD_SVC, w, s.toUpperCase()))) toast('Legal land description not found'); return;
  }
  try {
    const r = await getJSON('https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=ca&viewbox=-120.1,60,-110,48.9&bounded=1&q=' + encodeURIComponent(s));
    if (!r.length) return toast('No match in Alberta');
    openSheet(`<h2>Places</h2><div class="res">${r.map((p, i) => `<button data-i="${i}"><b>${esc(p.display_name.split(',')[0])}</b><br><span class="mute">${esc(p.display_name.split(',').slice(1, 4).join(','))}</span></button>`).join('')}</div><p class="mute">Place search © OpenStreetMap / Nominatim.</p>`, 'search');
    document.querySelectorAll('.res button').forEach(b => b.onclick = () => { const p = r[+b.dataset.i]; const ll = L.latLng(+p.lat, +p.lon); map.setView(ll, 13); showHere(ll, p.display_name.split(',')[0]); });
  } catch { toast('Search needs a connection'); }
};

/* ---------- sun, offline, about ---------- */
const TILE_HOSTS = ['geospatial.alberta.ca'];
function tilesFor(b, z0, z1) {
  const out = [];
  for (let z = z0; z <= z1; z++) {
    const g = z - 1, p1 = map.project(b.getNorthWest(), g).divideBy(256).floor(), p2 = map.project(b.getSouthEast(), g).divideBy(256).floor();
    for (let x2 = p1.x; x2 <= p2.x; x2++) for (let y = p1.y; y <= p2.y; y++) out.push({x:x2, y, z:g, dz:z});
  }
  return out;
}
async function saveOffline() {
  if (!('caches' in window)) return toast('Offline saving is not supported in this browser');
  const z0 = Math.max(map.getZoom(), 8), z1 = Math.min(z0 + 4, 16);
  const ons = OV.filter(o => layerOn[o.id]);
  let jobs = []; for (let z = z1; z >= z0 && !jobs.length; z--) { const t = tilesFor(map.getBounds(), z0, z); const n = t.length * ons.length; if (n <= 2500 || z === z0) jobs = t; }
  const urls = []; jobs.forEach(c => ons.forEach(o => { if (c.dz >= (o.min || 0)) urls.push(tileURL(o, c)); }));
  if (urls.length > 4000) return toast('Zoom in further first');
  const box = $('#offProg'); let done = 0, fail = 0;
  const cache = await caches.open('aa-tiles');
  const work = async () => { while (urls.length) { const u = urls.pop();
    try { if (!(await cache.match(u))) { const r = await fetch(u, {mode:'no-cors'}); await cache.put(u, r); } } catch { fail++; }
    done++; if (box) box.innerHTML = `<div class="prog"><i style="width:${Math.round(100 * done / total)}%"></i></div><p class="mute">${done} of ${total} map pieces${fail ? ', ' + fail + ' failed' : ''}</p>`; } };
  const total = urls.length;
  await Promise.all([1, 2, 3, 4, 5, 6].map(work));
  toast(`Saved ${total - fail} map pieces for offline`);
  const areas = store.get('areas', []); const b = map.getBounds();
  areas.push({t:Date.now(), b:[[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]], z:[z0, jobs.length ? jobs[jobs.length - 1].dz : z0]}); store.set('areas', areas); moreSheet();
}
async function moreSheet() {
  const c = map.getCenter(), ll = me ? me.ll : c;
  let est = ''; try { const e = await navigator.storage?.estimate(); if (e) est = `Using about ${Math.round(e.usage / 1048576)} MB of offline storage.`; } catch {}
  const areas = store.get('areas', []);
  openSheet(`<h2>Sun &amp; more</h2><p class="mute">${me ? 'At your location' : 'At the map centre'}</p>${sunHTML(ll)}
    <h3>Next 7 days</h3><ul class="list">${[1, 2, 3, 4, 5, 6, 7].map(i => { const d = new Date(Date.now() + i * 864e5), s = sunTimes(ll, d);
      return `<li><span class="t">${d.toLocaleDateString('en-CA', {weekday:'short', month:'short', day:'numeric', timeZone:TZ})}</span><span>${fmtT(s.open)} – ${fmtT(s.close)}</span></li>`; }).join('')}</ul>
    <h3>Offline</h3><p>Save the government layers you have switched on for the area on screen (zoom ${Math.max(map.getZoom(), 8)} and closer). Basemap tiles you have already looked at are also kept.</p>
    <div class="row"><button class="btn p" id="oS">Save this area</button><button class="btn d" id="oC">Clear offline data</button></div><div id="offProg"></div>
    ${areas.length ? `<p class="mute">${areas.length} saved area${areas.length > 1 ? 's' : ''}. ${est}</p>` : `<p class="mute">${est}</p>`}
    <p class="mute">Tip: add this page to your home screen (Share → Add to Home Screen on iPhone, or Install app on Android). Then it opens like an app and works with no signal.</p>
    <h3>About</h3><p class="mute">Alberta Atlas is a free, independent hunting map. Land layers come from the Government of Alberta's public map services; wind from Open-Meteo; legal light uses the rule of half an hour before sunrise to half an hour after sunset. It is a planning aid, not legal advice. Not affiliated with the Government of Alberta or iHunter. <a href="https://github.com/mizoz/alberta-atlas" target="_blank" rel="noopener">Source and feedback</a>.</p>`, 'more');
  $('#oS').onclick = () => { $('#oS').disabled = true; saveOffline(); };
  $('#oC').onclick = async () => { if ($('#oC').dataset.c) { await caches.delete('aa-tiles'); await caches.delete('aa-base'); store.set('areas', []); toast('Offline data cleared'); moreSheet(); } else { $('#oC').dataset.c = 1; $('#oC').textContent = 'Tap again to clear'; } };
}

/* ---------- toolbar ---------- */
document.querySelectorAll('.bar button').forEach(b => b.onclick = () => {
  const t = b.dataset.t;
  if (t !== 'measure' && mode === 'measure') endMeasure();
  if (sheetKind === t) return closeSheet();
  if (t === 'layers') layersSheet();
  else if (t === 'saved') savedSheet();
  else if (t === 'more') moreSheet();
  else if (t === 'measure') mode === 'measure' ? endMeasure() : startMeasure();
  else if (t === 'track') rec ? stopRec() : startRec();
  else if (t === 'mark') {
    const fresh = me && Date.now() - me.t < 60000;
    const ll = fresh ? me.ll : map.getCenter();
    if (!fresh) toast('Marked at map centre. Turn on location to mark where you stand.', 3500);
    editWpt({lat:ll.lat, lng:ll.lng, type:'other', name:'', note:''});
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (mode) endMeasure(); else closeSheet(); } });

/* ---------- boot ---------- */
drawWpts(); drawTrks();
const pending = store.get('rec', null); if (pending && pending.pts) { startRec(pending); toast('Resumed your unfinished track'); }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
const h = location.hash.slice(1); if (/^-?\d/.test(h)) { const [a, b2, z2] = h.split(',').map(Number); if (isFinite(a) && isFinite(b2)) map.setView([a, b2], z2 || 14); }
}
