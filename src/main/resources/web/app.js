'use strict';
const $ = s => document.querySelector(s);
// BEGIN GENERATED ICONS — npm run icons; do not edit glyphs manually.
/* Lucide 1.72.0: https://lucide.dev
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const icons = {
 "grid": "<rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1\"/>",
 "layers": "<path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\"/><path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\"/><path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\"/>",
 "workflow": "<rect width=\"8\" height=\"8\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M7 11v4a2 2 0 0 0 2 2h4\"/><rect width=\"8\" height=\"8\" x=\"13\" y=\"13\" rx=\"2\"/>",
 "activity": "<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\"/>",
 "external": "<path d=\"M15 3h6v6\"/><path d=\"M10 14 21 3\"/><path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\"/>",
 "settings": "<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
 "logout": "<path d=\"m16 17 5-5-5-5\"/><path d=\"M21 12H9\"/><path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\"/>",
 "shield": "<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"m9 12 2 2 4-4\"/>",
 "menu": "<path d=\"M4 5h16\"/><path d=\"M4 12h16\"/><path d=\"M4 19h16\"/>",
 "close": "<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>",
 "arrow": "<path d=\"M5 12h14\"/><path d=\"m12 5 7 7-7 7\"/>",
 "refresh": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>",
 "plus": "<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>",
 "search": "<path d=\"m21 21-4.34-4.34\"/><circle cx=\"11\" cy=\"11\" r=\"8\"/>",
 "check": "<path d=\"M20 6 9 17l-5-5\"/>",
 "warn": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"/><path d=\"M12 9v4\"/><path d=\"M12 17h.01\"/>",
 "server": "<rect width=\"20\" height=\"8\" x=\"2\" y=\"2\" rx=\"2\" ry=\"2\"/><rect width=\"20\" height=\"8\" x=\"2\" y=\"14\" rx=\"2\" ry=\"2\"/><line x1=\"6\" x2=\"6.01\" y1=\"6\" y2=\"6\"/><line x1=\"6\" x2=\"6.01\" y1=\"18\" y2=\"18\"/>",
 "star": "<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z\"/>",
 "users": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><path d=\"M16 3.128a4 4 0 0 1 0 7.744\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/>",
 "download": "<path d=\"M12 15V3\"/><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><path d=\"m7 10 5 5 5-5\"/>",
 "terminal": "<path d=\"m7 11 2-2-2-2\"/><path d=\"M11 13h4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"/>",
 "globe": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\"/><path d=\"M2 12h20\"/>",
 "clock": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>",
 "lock": "<circle cx=\"12\" cy=\"16\" r=\"1\"/><rect x=\"3\" y=\"10\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M7 10V7a5 5 0 0 1 10 0v3\"/>",
 "heart": "<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/>",
 "pulse": "<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/><path d=\"M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27\"/>",
 "play": "<path d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\"/>",
 "stop": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/>",
 "smartphone": "<rect width=\"14\" height=\"20\" x=\"5\" y=\"2\" rx=\"2\" ry=\"2\"/><path d=\"M12 18h.01\"/>",
 "commit": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><line x1=\"3\" x2=\"9\" y1=\"12\" y2=\"12\"/><line x1=\"15\" x2=\"21\" y1=\"12\" y2=\"12\"/>",
 "flask": "<path d=\"M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2\"/><path d=\"M6.453 15h11.094\"/><path d=\"M8.5 2h7\"/>",
 "calendar": "<path d=\"M8 2v3\"/><path d=\"M16 2v3\"/><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18\"/><path d=\"M8 13h.01\"/><path d=\"M12 13h.01\"/><path d=\"M16 13h.01\"/><path d=\"M8 17h.01\"/><path d=\"M12 17h.01\"/><path d=\"M16 17h.01\"/>",
 "trash": "<path d=\"M10 11v6\"/><path d=\"M14 11v6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\"/><path d=\"M3 6h18\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/>",
 "edit": "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/><path d=\"m15 5 4 4\"/>",
 "monitor": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\"/><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\"/><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\"/>",
 "sun": "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2\"/><path d=\"M12 20v2\"/><path d=\"m4.93 4.93 1.41 1.41\"/><path d=\"m17.66 17.66 1.41 1.41\"/><path d=\"M2 12h2\"/><path d=\"M20 12h2\"/><path d=\"m6.34 17.66-1.41 1.41\"/><path d=\"m19.07 4.93-1.41 1.41\"/>",
 "moon": "<path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\"/>",
 "paddle": "<path d=\"M15.5 15.5c3-1.3 5.2-4.8 3-9s-6.6-5-10-3-5 6.8-2.7 10L3 18l3 3 4.5-3.8c1.8.6 3.5.1 5-1.7Z\"/><path d=\"m6 9 10 7\"/><circle cx=\"20\" cy=\"20\" r=\"2\"/>"
};
const icon = name => {
 const key=Object.hasOwn(icons,name)?name:'layers';
 return `<svg class="lucide lucide-${key}" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icons[key]}</svg>`;
};
// END GENERATED ICONS
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = v => new Intl.NumberFormat().format(Number(v || 0));
const time = v => v ? new Date(Number(v)).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : 'Not available';
const relative = v => { const m=Math.max(0,Math.floor((Date.now()-Number(v))/60000)); return m < 1 ? 'Just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m/60)}h ago` : `${Math.floor(m/1440)}d ago`; };
const names = {apps:'All apps',operations:'Operations',monitoring:'Monitoring',backups:'Backups',overview:'Overview',projects:'All projects',tennis:'Table Tennis Bot',activity:'Activity log',settings:'Settings'};
function storageGet(kind,key) { try { return window[kind].getItem(key); } catch { return null; } }
function storageSet(kind,key,value) { try { if(value===null)window[kind].removeItem(key);else window[kind].setItem(key,value); } catch {} }
const state = {apps:null,changes:[],releases:[],releaseEvents:[],appsError:'',appPlatforms:null,platform:'all',appSlug:'',logFilter:'all',session:null,projects:null,bot:null,botError:'',syncError:'',auditError:'',audit:[],page:'overview',query:'',group:'all',status:'all',favorites:false,sort:'pinned',view:storageGet('localStorage','project-view')==='grid'?'grid':'list',botTab:'overview',selected:null,dirty:false,recentAction:null};
let setupToken = new URLSearchParams(location.hash.slice(1)).get('setup') || storageGet('sessionStorage','owner-setup');
if (new URLSearchParams(location.hash.slice(1)).has('setup')) {
 storageSet('sessionStorage','owner-setup',setupToken);
 history.replaceState(null,'',location.pathname);
}
let pendingConfirm = null;
let confirmBusy = false;
let toastTimer;
let refreshPromise = null;
let authEpoch = 0;
let detailGeneration = 0;
let extrasSequence = 0;
let logSequence = 0;
let detailLogs = '';
let logsLoaded = false;
let detailOpener=null;
let detailPage='';
function route() {
 const [page,query=''] = location.hash.slice(1).split('?');
 state.page = names[page] ? page : 'apps';
 const params=new URLSearchParams(query);
 if(state.page==='projects') {
  state.query=params.get('q') || ''; state.group=params.get('group') || 'all';
  state.status=['running','attention'].includes(params.get('status'))?params.get('status'):'all';
  state.favorites=params.get('pinned')==='1'; state.sort=['name','status'].includes(params.get('sort'))?params.get('sort'):'pinned';
 }
 if(state.page==='apps'){state.appSlug=params.get('app')||'';state.logFilter=['needs','failed','releases'].includes(params.get('show'))?params.get('show'):'all';state.platform=/^[a-z]{2,10}$/.test(params.get('platform')||'')?params.get('platform'):'all';}
 if(state.page==='tennis')state.botTab=['claims','feedback','profiles'].includes(params.get('tab'))?params.get('tab'):'overview';
}
function projectsHref(overrides={}) {
 const f={...state,...overrides},p=new URLSearchParams();
 if(f.query)p.set('q',f.query);if(f.group!=='all')p.set('group',f.group);if(f.status!=='all')p.set('status',f.status);
 if(f.favorites)p.set('pinned','1');if(f.sort!=='pinned')p.set('sort',f.sort);
 return '#projects'+(p.size?'?'+p:'');
}
function saveFilters() {
 history.replaceState(null,'',projectsHref());
 document.querySelector('[data-page="projects"]').href=projectsHref();
}
function activeFilters() { return !!state.query || state.group!=='all' || state.status!=='all' || state.favorites; }
function resetFilters() {
 Object.assign(state,{query:'',group:'all',status:'all',favorites:false});saveFilters();render();$('#search')?.focus();
}
function isMobile() {return window.matchMedia ? window.matchMedia('(max-width: 700px)').matches : window.innerWidth<=700;}
function setMenu(open,restoreFocus=false) {
 open=!!open && isMobile();
 $('#sidebar').classList.toggle('open',open);document.body.classList.toggle('menu-open',open);
 $('#menu').setAttribute('aria-expanded',String(open));$('#nav-backdrop').hidden=!open;
 $('#sidebar').inert=isMobile()&&!open;$('.main-wrap').inert=open;
 if(open)$('#nav-close').focus();else if(restoreFocus)$('#menu').focus();
}
function endSession(message='') {
 authEpoch++;state.session=null;state.projects=null;state.bot=null;state.audit=[];state.selected=null;state.dirty=false;state.saving=false;
 state.syncError='';state.botError='';state.auditError='';state.apps=null;state.changes=[];state.releases=[];state.releaseEvents=[];state.appsError='';state.recentAction=null;state.securityCodes=null;state.enrollment=null;state.featureData=null;state.security=null;state.securityBusy=false;state.securityRetryUntil=0;
 detailGeneration++;detailLogs='';document.querySelectorAll('dialog[open]').forEach(d=>d.close());$('#project-body').replaceChildren();$('#main').replaceChildren();$('#project-dialog-title').textContent='';$('#feature-dialog-body').replaceChildren();$('#confirm-text').textContent='';$('#confirm-error').textContent='';setMenu(false);
 renderAuth(false);if(message)toast(message,true);
}

function hydrate() {
 document.querySelectorAll('[data-icon]').forEach(e => { e.innerHTML=icon(e.dataset.icon); });
 document.querySelectorAll('[data-percent]').forEach(e => { e.style.height=`${Math.max(0,Math.min(100,Number(e.dataset.percent)))}%`; });
 document.querySelectorAll('[data-width]').forEach(e => { e.style.width=`${Math.max(0,Math.min(100,Number(e.dataset.width)))}%`; });
}
function toast(message,error=false) { $('#toast').textContent=message; $('#toast').classList.toggle('error',error); $('#toast').hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('#toast').hidden=true,error?8500:5000); }
async function api(path, options={}) {
 const method=options.method || 'GET';
 const headers={'Accept':'application/json',...options.headers};
 if(method!=='GET') { headers['X-Admin-Request']='1'; if(state.session?.csrf)headers['X-CSRF-Token']=state.session.csrf; headers['X-Request-ID']=crypto.randomUUID(); }
 let body=options.body;
 if(body && typeof body!=='string') { headers['Content-Type']='application/json'; body=JSON.stringify(body); }
 const response=await fetch(path,{...options,method,headers,body,credentials:'same-origin',signal:AbortSignal.timeout(40000)});
 if(!response.ok) {
  const problem=await response.json().catch(()=>({error:`Request failed (HTTP ${response.status}).`}));
  if(response.status===401 && state.session?.authenticated) {endSession('Your session expired. Sign in again to continue.');}
  const error=new Error(problem.error || `Request failed (HTTP ${response.status}).`);error.twoFactorRequired=problem.twoFactorRequired;error.retryAfter=Math.max(0,Number(response.headers.get('Retry-After'))||0);throw error;
 }
 if(options.binary)return response.blob();
 return response.json();
}
function renderAuth(setupRequired) {
 $('#shell').hidden=true; $('#auth').hidden=false;document.querySelector('[data-skip]').hidden=true;
 const canSetup=setupRequired && !!setupToken;
 $('#auth').innerHTML=`<div class="auth-page"><section class="auth-story"><a class="brand" href="/"><span class="brand-mark">s<span>↗</span></span><span>smashy<span class="brand-sub">CONTROL CENTER</span></span></a><div class="auth-story-content"><span class="connection">Your workspace, connected</span><h1>Everything you build.<br><span>One place to run it.</span></h1><p>A clear view of your projects, a closer look at your bots, and the controls to keep everything moving.</p></div><div class="auth-footer">SMASHY APPS <span class="footer-dot">·</span> PRIVATE WORKSPACE</div></section><section class="auth-form-side"><div class="auth-form-wrap"><span class="auth-lock">${icon('lock')}</span><h2>${canSetup?'Create your owner account.':setupRequired?'Owner setup required.':'Welcome back.'}</h2><p>${canSetup?'Create your owner account to start managing your projects. This setup link works once.':setupRequired?'Open the single-use owner setup link provided with your deployment to create your account.':'Sign in to your project control center.'}</p>${!setupRequired || canSetup ? `<form id="auth-form" class="form"><label>Username<input name="username" autocomplete="username" placeholder="Your username" required minlength="3" maxlength="80" ${canSetup?'pattern="[A-Za-z0-9._@-]+"':''}></label><label>Password<input name="password" type="password" autocomplete="${canSetup?'new-password':'current-password'}" placeholder="${canSetup?'At least 14 characters':'Your password'}" minlength="${canSetup?14:1}" maxlength="256" required></label>${!canSetup?'<label id="login-code-wrapper" hidden>Authenticator or recovery code<input name="code" id="login-code" autocomplete="one-time-code" maxlength="80"></label>':''}${canSetup?'<p class="help">Use at least 14 characters. A password manager can create and save a strong password for you.</p><label>Confirm password<input name="confirm" type="password" autocomplete="new-password" minlength="14" maxlength="256" required></label>':''}<p class="field-error" id="auth-error" role="alert" hidden></p><button class="button primary" type="submit">${canSetup?'Create owner account':'Sign in'}${icon('arrow')}</button></form>${!canSetup?'<button class="text-link reset-link" id="recover-account">Forgot your password?</button>':''}`:''}<div class="auth-caption">${icon('shield')} Owner access only. Your credentials stay private.</div></div></section></div>`;
 $('#auth-form')?.addEventListener('submit',async e=>{
  e.preventDefault(); const f=e.currentTarget; const b=f.querySelector('[type="submit"]');const values=new FormData(f);
  try { b.disabled=true; b.textContent=canSetup?'Creating account…':'Signing in…';$('#auth-error').hidden=true;
   if(canSetup && values.get('password')!==values.get('confirm'))throw new Error('Passwords do not match.');
   const signedIn=await api(canSetup?'/api/setup':'/api/login',{method:'POST',body:{username:values.get('username'),password:values.get('password'),token:setupToken || '',code:values.get('code')||''}});
   if(signedIn.codes){state.securityCodes=signedIn.codes;location.hash='settings';}
   setupToken=null;storageSet('sessionStorage','owner-setup',null);await boot();
  } catch(err) {if(err.twoFactorRequired){$('#login-code-wrapper').hidden=false;$('#login-code').required=true;$('#login-code').focus();}const error=$('#auth-error');if(error){error.textContent=err.message;error.hidden=false;error.tabIndex=-1;if(err.twoFactorRequired)$('#login-code').focus();else error.focus();}}
  finally {b.disabled=false;b.innerHTML=(canSetup?'Create owner account':'Sign in')+icon('arrow');}
 });
 enhancePasswords($('#auth')); hydrate();
}
function resources(){return state.projects?.resources || [];}
function display(r){return r.meta?.display_name || (r.bot ? 'Table Tennis Bot' : r.name);}
function running(r){return (r.status || '').startsWith('running');}
function attention(r){return !running(r)||(r.status || '').includes('unhealthy');}
function badge(r){const status=r.status || 'unknown';const label=status.includes('unhealthy')&&running(r)?'Unhealthy':running(r)?'Running':status.startsWith('exited')||status.startsWith('stopped')?'Stopped':status.split(':')[0];return `<span class="badge ${attention(r)?'stopped':running(r)?'':'unknown'}" title="${esc(status)}">${esc(label)}</span>`;}
function mark(r){if(r.bot)return `<span class="project-icon">${icon('paddle')}</span>`;const n=display(r); const color=/caption/i.test(n)?'purple':/tennis|tracker/i.test(n)?'blue':/screenshot/i.test(n)?'amber':'';return `<span class="project-icon ${color}">${esc(n.split(/[-\s]+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase())}</span>`;}
function domain(r){try{return r.url?new URL(r.url).host:r.type==='service'?'Docker service':'No public domain';}catch{return 'No public domain';}}
function heading(title,subtitle,actions='',eyebrow=sectionOf(state.page).eyebrow){return `<section class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p>${subtitle}</p></div><div class="heading-actions">${actions}</div></section>`;}
function refreshButton(){return `<button class="button" data-refresh>${icon('refresh')} Refresh</button>`;}
function stat(label,value,foot,ic,cls=''){const link=state.page==='overview'?({'Total projects':'#projects','Running':'#projects?status=running','Needs attention':'#projects?status=attention','Bot subscribers':'#tennis'}[label]):null;return `<${link?'a':'div'} ${link?`href="${link}"`:''} class="stat ${link?'stat-link':''}"><div class="stat-label">${label}${icon(ic)}</div><div class="stat-value">${value == null ? '—' : number(value)}</div><div class="stat-foot ${cls}">${foot}</div></${link?'a':'div'}>`;}
function empty(title,text,ic='layers'){return `<div class="empty">${icon(ic)}<strong>${esc(title)}</strong><p>${esc(text)}</p></div>`;}
function activityRows(items){return items.length?`<div class="activity-list">${items.map(e=>`<div class="activity-item"><span class="event-icon">${icon(e.outcome==='denied'||e.outcome==='failed-or-uncertain'?'warn':'activity')}</span><div class="activity-info"><strong>${esc(e.action.replaceAll('-',' '))} <span class="muted">· ${esc(e.outcome)}</span></strong><small>${esc(resources().find(r=>r.uuid===e.target)?display(resources().find(r=>r.uuid===e.target)):e.target)} · ${esc(e.actor)}</small></div><time class="activity-time" title="${esc(time(e.at))}">${relative(e.at)}</time></div>`).join('')}</div>`:empty('A fresh start','Your administration activity will appear here.','activity');}
function overview(){
 const all=resources(),live=all.filter(running),needs=all.filter(attention),bot=all.find(r=>r.bot),b=state.bot;
 return heading('Infrastructure overview','Your Coolify projects, services and bot at a glance.',`${refreshButton()}<a href="https://coolify.tleskiv.xyz/projects" target="_blank" rel="noopener noreferrer" class="button primary">${icon('plus')} Add project</a>`)+
 `<div class="stats overview-stats">${stat('Total projects',all.length,`${state.projects.groups.length} Coolify project groups`,'layers')}${stat('Running',live.length,'Currently running in Coolify','check','green')}${stat('Needs attention',needs.length,needs.length?'Stopped or unhealthy resources':'All resources are running','warn',needs.length?'warn':'green')}${stat('Bot subscribers',b?.stats?.subscribedChats,b?`${number(b.stats.subscriptions)} player subscriptions`:'Bot connection unavailable','users')}</div>`+
 `<div class="overview-grid"><section><div class="section-heading"><div><h2>In focus</h2><p>A closer look at your connected project.</p></div><span class="tiny-tag">PROJECT ADMIN</span></div>${bot?`<div class="card featured"><div class="feature-top">${mark(bot)}<div class="feature-title"><h3>Table Tennis Bot</h3><p>UTTF rankings, player subscriptions & alerts</p>${badge(bot)}</div><button class="icon-button" data-project="${esc(bot.uuid)}" aria-label="View bot project">${icon('external')}</button></div><div class="feature-summary"><div><strong>${b?number(b.stats.chats):'—'}</strong><small>Total chats</small></div><div><strong>${b?number(b.stats.active7d):'—'}</strong><small>Active in 7 days</small></div><div><strong>${b?number(b.stats.pendingClaims):'—'}</strong><small>Pending claims</small></div></div><div class="feature-footer"><span class="stack-tag">Kotlin / Ktor <span></span> SQLite <span></span> Telegram</span><a class="button small primary" href="#tennis">Manage bot ${icon('arrow')}</a></div></div>`:empty('Bot not found','Check your Coolify configuration.','paddle')}</section><section><div class="section-heading"><h2>Needs attention <span class="count-chip">${needs.length}</span></h2>${icon('warn')}</div><div class="card card-pad attention-list">${needs.length?needs.slice(0,3).map(r=>`<button class="attention-item button ghost" data-project="${esc(r.uuid)}">${icon('warn')}<span><h3>${esc(display(r))}</h3><p>${esc(r.status)} · ${esc(r.project)}</p></span></button>`).join(''):empty('Looking good','No stopped or unhealthy projects.','check')}</div></section></div>`+
 `<section><div class="section-heading"><div class="section-title-row"><h2>Your projects</h2><span class="count-chip">${all.length}</span></div><a href="#projects" class="text-link">View all projects ${icon('arrow')}</a></div>${projectTable([...all].sort((a,b)=>(b.meta?.favorite||0)-(a.meta?.favorite||0)).slice(0,5))}</section><div class="below-grid"><section class="card card-pad"><div class="section-heading"><h2>Recent activity</h2><a href="#activity" class="text-link">View log ${icon('arrow')}</a></div>${activityRows(state.audit.slice(0,4))}</section><section class="card card-pad"><div class="section-heading"><h2>Quick access</h2></div><div class="quick-grid"><a class="quick-link" href="#tennis">${icon('paddle')}<strong>Bot administration</strong><small>Claims, insights & feedback</small></a><a class="quick-link" href="https://coolify.tleskiv.xyz" target="_blank" rel="noopener noreferrer">${icon('server')}<strong>Infrastructure</strong><small>Open your Coolify instance ↗</small></a><a class="quick-link" href="#activity">${icon('activity')}<strong>Activity log</strong><small>A record of every action</small></a><a class="quick-link" href="#settings">${icon('shield')}<strong>Account settings</strong><small>Manage your owner login</small></a></div></section></div>`;
}
function favoriteButton(r){return `<button class="favorite ${r.meta?.favorite?'active':''}" data-favorite="${esc(r.uuid)}" aria-label="${r.meta?.favorite?'Unpin':'Pin'} ${esc(display(r))}" aria-pressed="${!!r.meta?.favorite}">${icon('star')}</button>`;}
function projectTable(items){if(!items.length)return `<div class="card">${empty('No projects match','Try a different search or filter.','search')}</div>`;return `<div class="card table-scroll"><table class="resource-table"><thead><tr><th scope="col">PROJECT</th><th scope="col">STATUS</th><th scope="col">TYPE</th><th scope="col">ENVIRONMENT</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${items.map(r=>`<tr class="resource-row" data-project="${esc(r.uuid)}"><td><div class="project-cell">${mark(r)}<div><strong><button class="project-name" data-project="${esc(r.uuid)}">${esc(display(r))}</button></strong><small>${esc(domain(r))}</small><small class="mobile-project-meta">${esc(r.project)} / ${esc(r.environment)}</small></div></div></td><td>${badge(r)}</td><td><span class="type-tag">${esc(r.bot?'Bot / Service':r.type==='application'?'Application':r.type==='service'?'Service':'Database')}</span></td><td>${esc(r.project)} <span class="muted">/ ${esc(r.environment)}</span></td><td><div class="table-actions">${favoriteButton(r)}<button class="icon-button" data-project="${esc(r.uuid)}" data-open-logs="1" aria-label="View logs for ${esc(display(r))}">${icon('terminal')}</button>${r.url?`<a class="icon-button" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(display(r))}">${icon('external')}</a>`:''}<button class="icon-button" data-project="${esc(r.uuid)}" aria-label="Manage ${esc(display(r))}">${icon('arrow')}</button></div></td></tr>`).join('')}</tbody></table></div>`;}
function filtered() {
 const items=resources().filter(r=>(!state.query || [display(r),r.name,r.url,r.description,r.project,r.meta?.note].join(' ').toLowerCase().includes(state.query.trim().toLowerCase())) && (state.group==='all'||r.project===state.group) && (state.status==='all'||(state.status==='running'?running(r):attention(r))) && (!state.favorites || r.meta?.favorite));
 return items.sort((a,b)=>{
  if(state.sort==='pinned'){const pinned=(b.meta?.favorite||0)-(a.meta?.favorite||0);if(pinned)return pinned;}
  if(state.sort==='status'){const needs=Number(attention(b))-Number(attention(a));if(needs)return needs;}
  return display(a).localeCompare(display(b),undefined,{sensitivity:'base',numeric:true});
 });
}
function projectResults() {
 const items=filtered();
 $('#project-results').innerHTML=!items.length?`<div class="card">${empty(!resources().length?'No projects yet':state.favorites?'No pinned projects match':'No projects match',resources().length?'Adjust your search or clear your filters to see more projects.':'Add a project in Coolify. It will appear here automatically.','search')}<div class="empty-action">${resources().length?'<button class="button" data-clear-filters>Clear filters</button>':'<a class="button primary" href="https://coolify.tleskiv.xyz/projects" target="_blank" rel="noopener noreferrer">Add a project</a>'}</div></div>`:state.view==='grid'?`<div class="cards-grid">${items.map(r=>`<article class="card resource-card" data-project="${esc(r.uuid)}"><div class="resource-card-top">${mark(r)}${favoriteButton(r)}</div><h3><button class="project-name" data-project="${esc(r.uuid)}">${esc(display(r))}</button></h3><p>${esc(domain(r))}</p><div class="resource-card-foot">${badge(r)}<button class="button small" data-project="${esc(r.uuid)}" data-open-logs="1">${icon('terminal')} Logs</button></div><p class="resource-group">${esc(r.project)} / ${esc(r.environment)}</p></article>`).join('')}</div>`:projectTable(items);
 $('#project-total').textContent=`${items.length} of ${resources().length} projects`;
 const summary=[];if(state.query)summary.push(`Search: “${state.query}”`);if(state.group!=='all')summary.push(state.group);if(state.status!=='all')summary.push(state.status==='running'?'Running':'Needs attention');if(state.favorites)summary.push('Pinned only');
 $('#filter-summary').textContent=summary.join(' · ');$('#clear-filters').hidden=!activeFilters();
 $('#favorites-filter').setAttribute('aria-pressed',String(state.favorites));$('#favorites-filter').classList.toggle('primary',state.favorites);
}
function projectsPage() {
 return heading('All projects','Search, filter and manage every project in your workspace.',`${refreshButton()}<a class="button primary" href="https://coolify.tleskiv.xyz/projects" target="_blank" rel="noopener noreferrer">${icon('plus')} Add project</a>`)+`<div class="toolbar project-toolbar"><label class="search"><span class="control-label">Search projects</span><span class="search-field">${icon('search')}<input id="search" placeholder="Name, domain or notes…" value="${esc(state.query)}" type="search" autocomplete="off"><kbd>/</kbd></span></label><label class="filter-control"><span class="control-label">Group</span><select id="group-filter"><option value="all">All groups</option>${state.projects.groups.map(g=>`<option value="${esc(g.name)}" ${state.group===g.name?'selected':''}>${esc(g.name)}</option>`).join('')}</select></label><label class="filter-control"><span class="control-label">Status</span><select id="status-filter"><option value="all">All statuses</option><option value="running" ${state.status==='running'?'selected':''}>Running</option><option value="attention" ${state.status==='attention'?'selected':''}>Needs attention</option></select></label><label class="filter-control"><span class="control-label">Sort by</span><select id="sort-filter"><option value="pinned" ${state.sort==='pinned'?'selected':''}>Pinned first</option><option value="name" ${state.sort==='name'?'selected':''}>Name A–Z</option><option value="status" ${state.sort==='status'?'selected':''}>Needs attention</option></select></label></div><div class="results-toolbar"><div class="results-summary"><span id="project-total" role="status" aria-live="polite" aria-atomic="true"></span><span id="filter-summary"></span><button class="text-link reset-link" id="clear-filters" data-clear-filters hidden>Clear filters</button></div><div class="view-controls"><button class="button" id="favorites-filter" aria-pressed="${state.favorites}">${icon('star')} Pinned</button><div class="toggle" role="group" aria-label="Project view"><button data-view="list" class="${state.view==='list'?'active':''}" aria-pressed="${state.view==='list'}">${icon('menu')}<span>List</span></button><button data-view="grid" class="${state.view==='grid'?'active':''}" aria-pressed="${state.view==='grid'}">${icon('grid')}<span>Grid</span></button></div></div></div><div id="project-results"></div>`;
}

function botPage(){
 const b=state.bot;
 const head=heading('Table Tennis Bot','The people, players and activity behind your ranking bot.',`${refreshButton()}<button class="button" id="bot-backup">${icon('download')} Database backup</button><a class="button primary" href="https://tt.smashyapps.com" target="_blank" rel="noopener noreferrer">Open site ${icon('external')}</a>`,'PROJECT ADMINISTRATION');
 if(!b)return head+`<div class="panel-note error">${icon('warn')}<span>${esc(state.botError || 'The bot is unavailable. Refresh to try again.')}</span></div>`;
 const s=b.stats;
 const stale=state.botError?`<div class="panel-note error">${icon('warn')}<span>Couldn’t refresh the bot. Showing its last available data. ${esc(state.botError)}</span><button class="button small" data-refresh>Retry</button></div>`:'';
 const tabs=`<div class="tabs" role="group" aria-label="Bot administration sections"><button data-bot-tab="overview" class="${state.botTab==='overview'?'active':''}">Overview</button><button data-bot-tab="claims" class="${state.botTab==='claims'?'active':''}">Profile claims <span class="count-chip">${number(s.pendingClaims)}</span></button><button data-bot-tab="profiles" class="${state.botTab==='profiles'?'active':''}">Verified profiles</button><button data-bot-tab="feedback" class="${state.botTab==='feedback'?'active':''}">Feedback</button></div>`;
 if(state.botTab==='claims')return head+stale+tabs+`<div class="section-heading"><div><h2>Pending profile claims</h2><p>Review requests to link a Telegram account to a player. Decisions notify the requester.</p></div></div>`+(b.claims.length?`<div class="card table-scroll"><table><thead><tr><th>REQUESTER</th><th>PLAYER</th><th>REQUESTED</th><th>DECISION</th></tr></thead><tbody>${b.claims.map(c=>`<tr><td>${esc(c.userLabel)}</td><td>${esc(c.playerName || c.playerId)}</td><td>${esc(time(c.created))}</td><td><div class="table-actions"><button class="button small" ${state.botError?'disabled title="Refresh the bot before reviewing claims"':''} data-claim="${c.id}" data-decision="reject">Reject</button><button class="button primary small" ${state.botError?'disabled title="Refresh the bot before reviewing claims"':''} data-claim="${c.id}" data-decision="approve">Approve</button></div></td></tr>`).join('')}</tbody></table></div>`:`<div class="card">${empty('You’re all caught up','No profile claims are waiting for review.','check')}</div>`);
 if(state.botTab==='profiles')return head+stale+tabs+profilesPanel(b.profiles||[]);
 if(state.botTab==='feedback')return head+stale+tabs+`<div class="section-heading"><div><h2>Latest feedback</h2><p>The latest 50 messages, sent by people using your bot. Reply directly to the sender through Telegram.</p></div></div><div class="feedback-list">${b.feedback.length?b.feedback.map(f=>`<article class="feedback-card"><div class="feedback-head"><strong>${esc(f.userLabel)}</strong><time>${esc(time(f.created))}</time></div><p>${esc(f.text)}</p><button class="button small" ${state.botError?'disabled title="Refresh the bot before replying"':''} data-feedback-reply="${f.id}">Reply</button></article>`).join(''):`<div class="card">${empty('No feedback yet','Messages from your bot’s users will appear here.','heart')}</div>`}</div>`;
 const days=b.dailyUsage || []; const max=Math.max(1,...days.map(d=>d.count));const usage=b.usage || [];const usageMax=Math.max(1,...usage.map(x=>x.count));
 return head+stale+tabs+`<div class="stats bot-stats">${stat('Total chats',s.chats,`${number(s.privateChats)} private · ${number(s.groupChats)} group`,'users')}${stat('Active · 7 days',s.active7d,`${number(s.active1d)} active in 24 hours`,'activity')}${stat('Subscriptions',s.subscriptions,`${number(s.subscribedChats)} subscribed chats`,'layers')}${stat('Ranked players',b.players,`${number(s.playersFollowed)} followed players`,'paddle')}${stat('Pending claims',s.pendingClaims,'Awaiting your review','shield',s.pendingClaims?'warn':'')}${stat('Alert queue',s.pending,'Waiting for delivery','clock')}</div><div class="bot-layout"><section class="card card-pad"><div class="section-heading"><div><h2>Bot activity</h2><p>Commands and button actions over the last 7 days · Kyiv time</p></div><span class="type-tag">7 DAYS</span></div>${days.some(d=>d.count)?`<div class="chart" role="img" aria-label="Daily bot interactions: ${esc(days.map(d=>`${d.day}: ${d.count}`).join(', '))}">${days.map(d=>`<div class="chart-column"><span>${number(d.count)}</span><div class="bar-space"><div class="bar" data-percent="${d.count/max*100}"></div></div><small>${esc(d.day.slice(5))}</small></div>`).join('')}</div>`:empty('No activity recorded this week','Admins’ own actions are excluded from usage totals.','activity')}<div class="detail-section"><h3>Most used features · 7 days</h3><div class="mini-list">${usage.length?usage.slice(0,6).map(u=>`<div><div class="mini-row"><span>${esc(u.event)}</span><span>${number(u.count)}</span></div><div class="mini-bar"><i data-width="${u.count/usageMax*100}"></i></div></div>`).join(''):empty('No features recorded','Usage appears as people interact with your bot.','activity')}</div></div></section><section><div class="card card-pad"><div class="section-heading"><h2>Service health</h2>${b.ready?'<span class="badge">Ready</span>':'<span class="badge stopped">Degraded</span>'}</div><div class="health-row"><span>Ranking refreshed</span><strong>${esc(b.lastRefresh || 'Waiting')}</strong></div><div class="health-row"><span>Version</span><code>${esc(b.version)}</code></div><div class="health-row"><span>Verified profiles</span><strong>${number(s.linkedChats)}</strong></div><div class="health-row"><span>Last daily backup</span><strong>${esc(b.lastBackup || 'Not available')}</strong></div><div class="health-row"><span>Storage</span><span>SQLite · persistent volume</span></div></div><div class="card card-pad detail-section"><div class="section-heading"><h2>Most followed players</h2></div>${b.popular.length?b.popular.slice(0,6).map(p=>`<div class="health-row"><span>${esc(p.name)}</span><strong>${number(p.followers)}</strong></div>`).join(''):empty('No subscriptions yet','Followed players will appear here.','users')}</div></section></div><p class="help detail-section">Admin activity is excluded from chat and usage statistics. Queue counts include all chats. Claims and feedback show up to the latest 50 items.</p>`;
}
function settingsPage(){return heading('Settings','Manage your owner account and connected services.',refreshButton(),'WORKSPACE SETTINGS')+`<div class="settings-grid"><section class="card card-pad"><div class="section-heading"><div><h2>Owner account</h2><p>Signed in as ${esc(state.session.owner)}. Password changes sign out your other sessions.</p></div>${icon('shield')}</div><form id="password-form" class="form"><label>Current password<input name="current" type="password" autocomplete="current-password" maxlength="256" required></label><label>New password<input name="password" type="password" autocomplete="new-password" minlength="14" maxlength="256" required placeholder="At least 14 characters"></label><label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" minlength="14" maxlength="256" required></label><label>Authenticator or recovery code (when enabled)<input name="code" autocomplete="one-time-code" maxlength="80"></label><p id="password-error" class="field-error" role="alert" hidden></p><button class="button primary" type="submit">Update password</button></form></section><section class="card card-pad"><div class="section-heading"><div><h2>Connections</h2><p>Your services are connected on the server.</p></div>${icon('server')}</div><div class="health-row"><span>Coolify</span>${state.syncError?'<span class="badge stopped">Sync failed</span>':'<span class="badge">Connected</span>'}</div><div class="health-row"><span>Table Tennis Bot</span>${state.bot&&!state.botError?'<span class="badge">Connected</span>':'<span class="badge stopped">Unavailable</span>'}</div><div class="health-row"><span>Project discovery</span><span>Automatic</span></div><div class="health-row"><span>Database</span><span>SQLite</span></div><div class="health-row"><span>Account sessions</span><span>12 hours</span></div><div class="detail-section"><p class="help">New projects created in Coolify appear here automatically. To manage environment variables, domains or infrastructure settings, open the project in Coolify.</p><a class="button" href="https://coolify.tleskiv.xyz" target="_blank" rel="noopener noreferrer">Open Coolify ${icon('external')}</a></div></section></div>`;}
let renderedPage = '';
function enhancePasswords(root) {
 if(!root)return;
 root.querySelectorAll('input[type="password"]').forEach((input,i)=>{
  if(input.parentElement.classList.contains('password-field'))return;
  if(!input.id)input.id=`${input.form?.id || 'account'}-${input.name}-${i}`;
  const wrap=document.createElement('span');wrap.className='password-field';
  input.before(wrap);wrap.append(input);
  const button=document.createElement('button');button.type='button';button.className='password-toggle';
  button.dataset.password=input.id;button.setAttribute('aria-controls',input.id);button.setAttribute('aria-pressed','false');
  const name=input.name==='confirm'?'confirmation password':input.name==='current'?'current password':'password';
  button.dataset.passwordName=name;button.setAttribute('aria-label',`Show ${name}`);button.textContent='Show';wrap.append(button);
 });
}
function syncNotice() {
 if(!state.syncError)return '';
 return `<div class="panel-note error sync-notice" role="status">${icon('warn')}<div><strong>Projects couldn’t be refreshed</strong><p>${state.projects?`Showing the last successful update from ${esc(time(state.projects.updatedAt))}. `:''}${esc(state.syncError)}</p></div><button class="button small" data-refresh>Retry</button></div>`;
}
function render() {
 if(!state.session?.authenticated)return;
 const main=$('#main'),samePage=renderedPage===state.page,active=document.activeElement;
 const focusId=samePage&&main.contains(active)?active.id:null;
 const selection=focusId&&typeof active.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null;
 const drafts=samePage?Array.from(main.querySelectorAll('form input[name],form textarea[name]')).map(e=>({form:e.form.id,name:e.name,value:e.value})):[];
 $('#crumb').textContent=names[state.page];document.title=`${names[state.page]} — Smashy Control`;
 document.querySelectorAll('[data-page]').forEach(e=>{const current=e.dataset.page===state.page;e.classList.toggle('active',current);e.dataset.active=String(current);if(current)e.setAttribute('aria-current','page');else e.removeAttribute('aria-current');});
 document.querySelector('[data-page="projects"]').href=projectsHref();
 $('#nav-count').textContent=resources().length;
 let content;
 if(['operations','monitoring','backups'].includes(state.page)){content=syncNotice()+featurePage();}
 else if(state.page==='apps')content=appsPage();
 else if(!state.projects&&!['settings','activity'].includes(state.page))content=heading('Coolify is unavailable','Your apps keep working. Try reconnecting to load your Coolify projects.',refreshButton())+syncNotice();
 else {
  content=state.page==='overview'?overview():state.page==='projects'?projectsPage():state.page==='tennis'?botPage():state.page==='settings'?settingsPage():heading('Activity log','Access, project changes and administration actions.',refreshButton(),'AUDIT TRAIL')+(state.auditError?`<div class="panel-note error" role="status">${icon('warn')}<span>Couldn’t refresh the activity log. ${esc(state.auditError)}</span></div>`:'')+`<div class="card card-pad">${activityRows(state.audit)}</div><p class="result-count">Latest 100 events. Accepted means Coolify received the request; project status confirms the result.</p>`;
  content=syncNotice()+content;
  if(state.page==='overview'&&state.botError)content=`<div class="panel-note error" role="status">${icon('warn')}<span>Bot data is unavailable or out of date. <a class="text-link" href="#tennis">Check the bot connection ${icon('arrow')}</a></span></div>`+content;
 }
 main.innerHTML=content;renderedPage=state.page;updateAppsChrome();
 if(state.page==='projects'&&state.projects){
  projectResults();
  $('#search').addEventListener('input',e=>{state.query=e.target.value;saveFilters();projectResults();});
  for(const [id,key] of [['group-filter','group'],['status-filter','status'],['sort-filter','sort']])$('#'+id).addEventListener('change',e=>{state[key]=e.target.value;saveFilters();projectResults();});
 }
 if(state.page==='settings')main.insertAdjacentHTML('beforeend',securityPanel());
 for(const d of drafts){const form=document.getElementById(d.form),input=form?.elements.namedItem(d.name);if(input)input.value=d.value;}
 $('#password-form')?.addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget,b=f.querySelector('[type="submit"]'),error=$('#password-error'),d=new FormData(f);b.disabled=true;b.textContent='Updating…';error.hidden=true;
  try {if(d.get('password')!==d.get('confirm'))throw new Error('Passwords do not match.');await api('/api/password',{method:'POST',body:{current:d.get('current'),password:d.get('password'),code:d.get('code')||''}});state.session=await api('/api/session');f.reset();toast('Password updated. Other sessions have been signed out.');}
  catch(err){error.textContent=err.message;error.hidden=false;error.tabIndex=-1;error.focus();}finally{b.disabled=false;b.textContent='Update password';}
 });
 enhancePasswords(main);hydrate();loadFeaturePage();
 if(focusId){const target=document.getElementById(focusId);target?.focus({preventScroll:true});if(selection&&target?.setSelectionRange)target.setSelectionRange(...selection);}
 document.querySelectorAll('[data-refresh]').forEach(b=>{b.disabled=!!state.syncing;b.setAttribute('aria-busy',String(!!state.syncing));});
 $('#synced').textContent=state.projects?`${state.syncError?'Sync failed · ':''}Updated ${relative(state.projects.updatedAt)}`:'Not connected';
 $('#synced').title=state.projects?`Last successful update: ${time(state.projects.updatedAt)}`:'';
}
async function refresh(force=true) {
 if(refreshPromise?.epoch===authEpoch)return refreshPromise.promise;
 const epoch=authEpoch;state.syncing=true;
 document.querySelectorAll('[data-refresh]').forEach(b=>{b.disabled=true;b.setAttribute('aria-busy','true');});
 const promise=(async()=>{
  const [projects,bot,audit,apps]=await Promise.allSettled([api(`/api/projects${force?'?refresh=1':''}`),api('/api/bot'),api('/api/audit'),loadApps()]);
  if(epoch!==authEpoch||!state.session?.authenticated)return false;
  if(projects.status==='fulfilled'){state.projects=projects.value;state.syncError='';}else state.syncError=projects.reason.message;
  if(bot.status==='fulfilled'){state.bot=bot.value;state.botError='';}else state.botError=bot.reason.message;
  if(audit.status==='fulfilled'){state.audit=audit.value.events;state.auditError='';}else state.auditError=audit.reason.message;
   if(apps.status==='fulfilled'){applyApps(apps.value);state.appsError='';}else state.appsError=apps.reason.message;
  state.syncing=false;refreshPromise=null;render();updateDetailStatus();
  return !state.syncError&&!state.botError&&!state.auditError&&!state.appsError;
 })();
 refreshPromise={epoch,promise};return promise;
}
function navigate() {
 if(!state.session?.authenticated)return;
 const previous=state.page;route();setMenu(false);render();
 if(previous!==state.page)$('#main').focus({preventScroll:true});
}
function confirmAction(title,text,label,action,danger=false) {
 if(confirmBusy)return;
 $('#confirm-title').textContent=title;$('#confirm-text').textContent=text;
 const button=$('#confirm-yes');button.textContent=label;button.className=`button ${danger?'danger':'primary'}`;button.hidden=false;button.disabled=false;
 $('#confirm-error').hidden=true;$('#confirm-icon').innerHTML=icon(danger?'warn':'refresh');pendingConfirm=action;
 $('#confirm-dialog').showModal();$('#confirm-dialog [data-close]').focus();
}
function requestCloseProject(next) {
 if(state.saving){toast('Saving your changes. Please wait a moment.');return;}
 const close=()=>{state.dirty=false;$('#project-dialog').close();if(next)next();};
 if(state.dirty)confirmAction('Discard unsaved changes?','Your display name or project notes haven’t been saved. Go back to save them, or discard these edits.','Discard changes',close,true);
 else close();
}
function projectControls(r) {
 if(!r.canControl)return '<p class="panel-note">Manage this admin panel directly in Coolify to keep this workspace available.</p>';
 return `<div class="action-row">${!running(r)?`<button class="button primary" data-control="start">${icon('play')} Start project</button>`:`<button class="button" data-control="restart">${icon('refresh')} Restart</button>`}${r.type==='application'?`<button class="button" data-control="deploy">${icon('layers')} Redeploy</button>`:''}${running(r)?`<button class="button danger" data-control="stop">${icon('stop')} Stop project</button>`:''}</div>`;
}
function updateDetailStatus() {
 if(!$('#project-dialog').open)return;
 const r=resources().find(x=>x.uuid===state.selected);if(!r)return;
 $('#detail-status').innerHTML=badge(r);$('#project-controls').innerHTML=projectControls(r);
 const note=$('#action-notice'),recent=state.recentAction;
 if(note&&recent?.uuid===r.uuid){note.hidden=false;note.innerHTML=`${icon('clock')}<div><strong>${esc(recent.action)} requested ${esc(relative(recent.at))}</strong><p>Current status: ${badge(r)}. Coolify accepted the request. Refresh for the latest status.</p></div><button class="button small" data-refresh>Refresh</button>`;}
}
function switchDetailTab(tab,focus=false) {
 document.querySelectorAll('[data-detail-tab]').forEach(b=>{const active=b.dataset.detailTab===tab;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;b.classList.toggle('active',active);if(active&&focus)b.focus();});
 document.querySelectorAll('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!==tab);
 if(tab==='logs'&&!logsLoaded)loadLogs();
}
function renderLogs() {
 const query=$('#log-search')?.value.trim().toLowerCase()||'';
 const all=detailLogs?detailLogs.split('\n'):[],visible=query?all.filter(line=>line.toLowerCase().includes(query)):all;
 $('#logs').textContent=visible.length?visible.join('\n'):query?'No log lines match your search.':'This container has no log output yet.';
 $('#log-count').textContent=`${visible.length} of ${all.length} lines`;
 $('#copy-logs').disabled=!visible.length;
}
async function loadLogs() {
 const generation=detailGeneration,sequence=++logSequence,uuid=state.selected;
 const button=$('#load-logs'),output=$('#logs'),error=$('#log-error');if(!button)return;
 button.disabled=true;button.innerHTML=`<span class="spinner"></span> Loading…`;output.setAttribute('aria-busy','true');error.hidden=true;
 if(!logsLoaded)output.textContent='Loading recent log lines…';
 try {
  const result=await api(`/api/projects/${uuid}/logs?container=${encodeURIComponent($('#log-container')?.value||'')}`);
  if(generation!==detailGeneration||sequence!==logSequence)return;
  detailLogs=result.logs||'';logsLoaded=true;renderLogs();$('#log-updated').textContent=`Loaded ${time(Date.now())}`;
 }catch(err){if(generation!==detailGeneration||sequence!==logSequence)return;error.textContent=err.message;error.hidden=false;if(!logsLoaded)output.textContent='Logs are unavailable. Use Refresh logs to try again.';}
 finally {if(generation===detailGeneration&&sequence===logSequence){button.disabled=false;button.innerHTML=`${icon('refresh')} Refresh logs`;output.setAttribute('aria-busy','false');}}
}
async function showProject(uuid,tab='overview') {
 const r=resources().find(x=>x.uuid===uuid);if(!r)return;
 detailOpener=document.activeElement;detailPage=state.page;state.selected=uuid;state.dirty=false;state.saving=false;detailGeneration++;detailLogs='';logsLoaded=false;
 $('#project-dialog-title').textContent=display(r);
 $('#project-body').innerHTML=`<div class="detail-pills"><span id="detail-status">${badge(r)}</span><span class="type-tag">${esc(r.type)}</span><span class="type-tag">${esc(r.project)} / ${esc(r.environment)}</span></div><div class="detail-links">${r.url?`<a class="button" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Open site ${icon('external')}</a>`:''}<a class="button" href="${esc(r.dashboard)}" target="_blank" rel="noopener noreferrer">Open in Coolify ${icon('external')}</a>${r.bot?'<a class="button primary" href="#tennis" data-close="project-dialog">Manage bot</a>':''}</div><div class="tabs detail-tabs" role="tablist" aria-label="Project sections"><button id="detail-tab-overview" data-detail-tab="overview" role="tab" aria-controls="detail-overview">Overview</button><button id="detail-tab-logs" data-detail-tab="logs" role="tab" aria-controls="detail-logs">${icon('terminal')} Logs</button></div><section id="detail-overview" data-detail-panel="overview" role="tabpanel" aria-labelledby="detail-tab-overview"><p class="help">${esc(r.description||'Manage this project and keep useful context for next time.')}</p><section class="detail-section"><h3>Project controls</h3><p class="help">${r.type==='service'?'Actions apply to all containers in this service.':'Actions apply to this project.'} You’ll confirm before anything changes.</p><div id="project-controls">${projectControls(r)}</div><div id="action-notice" class="panel-note action-notice" role="status" hidden></div></section><section class="detail-section"><h3>Workspace details</h3><form id="meta-form" class="form"><label>Display name<input name="display_name" maxlength="80" value="${esc(r.meta?.display_name)}" placeholder="${esc(r.name)}"></label><label>Project notes<textarea name="note" maxlength="2000" placeholder="Useful links, reminders, and context…">${esc(r.meta?.note)}</textarea></label><p id="meta-error" class="field-error" role="alert" hidden></p><div class="save-row"><button class="button primary" type="submit" disabled>Save changes</button><span id="save-status" class="help" role="status">All changes saved</span></div></form></section></section><section id="detail-logs" data-detail-panel="logs" role="tabpanel" aria-labelledby="detail-tab-logs" hidden><div class="section-heading"><div><h3>Container logs</h3><p>Latest 150 lines. Log access is recorded in your activity log.</p></div><button class="button small" id="load-logs">${icon('refresh')} Refresh logs</button></div>${r.containers.length>1?`<label class="filter-control log-container"><span class="control-label">Container</span><select id="log-container">${r.containers.map(c=>`<option value="${esc(c.uuid)}">${esc(c.name)}</option>`).join('')}</select></label>`:''}<div class="log-toolbar"><label class="search"><span class="sr-only">Filter log lines</span><span class="search-field">${icon('search')}<input id="log-search" type="search" placeholder="Filter log lines…"></span></label><button class="button small" id="copy-logs" disabled>Copy visible logs</button></div><p id="log-error" class="field-error" role="alert" hidden></p><pre class="logs" id="logs" tabindex="0" aria-label="Container log output"></pre><div class="log-meta"><span id="log-count" role="status"></span><span id="log-updated"></span></div></section>`;
 const form=$('#meta-form'),save=form.querySelector('[type="submit"]'),generation=detailGeneration;
 form.addEventListener('input',()=>{
  const current=resources().find(x=>x.uuid===uuid)||r;
  state.dirty=form.elements.display_name.value!==(current.meta?.display_name||'') || form.elements.note.value!==(current.meta?.note||'');
  save.disabled=!state.dirty;$('#save-status').textContent=state.dirty?'Unsaved changes':'All changes saved';
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();const d=new FormData(form),error=$('#meta-error');save.disabled=true;save.textContent='Saving…';error.hidden=true;state.saving=true;
  form.querySelectorAll('input,textarea').forEach(e=>e.readOnly=true);
  try {
   const current=resources().find(x=>x.uuid===uuid)||r;
   const meta={display_name:d.get('display_name').trim(),note:d.get('note').trim(),favorite:!!current.meta?.favorite};
   await api(`/api/projects/${uuid}/metadata`,{method:'POST',body:meta});if(generation!==detailGeneration)return;
   current.meta={...meta,favorite:meta.favorite?1:0};form.elements.display_name.value=meta.display_name;form.elements.note.value=meta.note;state.dirty=false;$('#project-dialog-title').textContent=display(current);$('#save-status').textContent='Changes saved';render();toast('Project details saved.');
  }catch(err){if(generation===detailGeneration){error.textContent=err.message;error.hidden=false;save.disabled=false;}}
  finally {if(generation===detailGeneration){state.saving=false;save.textContent='Save changes';form.querySelectorAll('input,textarea').forEach(e=>e.readOnly=false);}}
 });
 $('#load-logs').addEventListener('click',loadLogs);$('#log-search').addEventListener('input',renderLogs);
 $('#log-container')?.addEventListener('change',()=>{detailLogs='';logsLoaded=false;$('#copy-logs').disabled=true;loadLogs();});
 $('#copy-logs').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('#logs').textContent);toast('Visible log lines copied.');}catch{toast('Copy is unavailable. Select the log text to copy it.',true);}});
 installProjectExtras();void loadProjectExtras(uuid,generation);
 hydrate();if(!$('#project-dialog').open)$('#project-dialog').showModal();switchDetailTab(tab);updateDetailStatus();
}
$('#project-dialog').addEventListener('cancel',e=>{e.preventDefault();requestCloseProject();});
$('#project-dialog').addEventListener('close',()=>{const uuid=state.selected;state.selected=null;state.dirty=false;detailGeneration++;if(state.session?.authenticated&&state.page===detailPage){const target=detailOpener?.isConnected&&detailOpener!==document.body?detailOpener:document.querySelector(`button[data-project="${uuid}"]`);target?.focus({preventScroll:true});}});
$('#confirm-yes').addEventListener('click',async()=>{
 if(!pendingConfirm||confirmBusy)return;
 const action=pendingConfirm,button=$('#confirm-yes'),cancel=$('#confirm-dialog [data-close]'),label=button.textContent;
 confirmBusy=true;button.disabled=true;button.textContent='Working…';cancel.disabled=true;$('#confirm-error').hidden=true;$('#confirm-dialog').setAttribute('aria-busy','true');
 try {await action();$('#confirm-dialog').close();}
 catch(err){if(state.session?.authenticated){$('#confirm-error').textContent=err.message+' Refresh the project’s status before trying the action again.';$('#confirm-error').hidden=false;button.hidden=true;pendingConfirm=null;}}
 finally {confirmBusy=false;button.disabled=false;button.textContent=label;cancel.disabled=false;$('#confirm-dialog').setAttribute('aria-busy','false');}
});
$('#confirm-dialog').addEventListener('cancel',e=>{if(confirmBusy)e.preventDefault();});
$('#confirm-dialog').addEventListener('close',()=>{pendingConfirm=null;});
$('#menu').addEventListener('click',()=>setMenu(!$('#sidebar').classList.contains('open')));
$('#nav-close').addEventListener('click',()=>setMenu(false,true));$('#nav-backdrop').addEventListener('click',()=>setMenu(false,true));
window.matchMedia?.('(max-width: 700px)').addEventListener('change',()=>setMenu(false));
$('#logout').addEventListener('click',async()=>{try{await api('/api/logout',{method:'POST'});endSession();}catch(err){toast(err.message,true);}});
window.addEventListener('beforeunload',e=>{if(state.dirty){e.preventDefault();e.returnValue='';}});
function focusSearch() {
 if(!state.session?.authenticated||document.querySelector('dialog[open]'))return;
 if(state.page!=='projects'){location.hash=projectsHref();setTimeout(()=>$('#search')?.focus(),0);}else $('#search')?.focus();
}
document.addEventListener('click',async e=>{
 const t=e.target.closest?.('button,a,[data-project]');if(!t)return;
 if(t.disabled)return;
 if(t.dataset.close){
  e.preventDefault();if(t.dataset.close==='project-dialog')requestCloseProject(t.tagName==='A'?()=>location.hash=t.hash:undefined);
  else if(!confirmBusy)$('#'+t.dataset.close).close();return;
 }
 if(t.dataset.skip!==undefined){e.preventDefault();$('#main').focus();return;}
 if(t.dataset.page){setMenu(false);if(t.hash===location.hash)$('#main').focus();}
 try {
  if(t.dataset.password){e.preventDefault();const input=document.getElementById(t.dataset.password),show=input.type==='password';input.type=show?'text':'password';t.textContent=show?'Hide':'Show';t.setAttribute('aria-pressed',String(show));t.setAttribute('aria-label',`${show?'Hide':'Show'} ${t.dataset.passwordName}`);return;}
  if(t.id==='global-search'){focusSearch();return;}
  if(t.id==='retry-connection'){t.disabled=true;await boot();return;}
  if(t.dataset.clearFilters!==undefined){resetFilters();return;}
  if(t.dataset.detailTab){switchDetailTab(t.dataset.detailTab);return;}
  if(t.dataset.refresh!==undefined){const ok=await refresh();if(state.session?.authenticated)toast(ok?'Workspace refreshed.':'Some services could not be refreshed. Your last data is still available.',!ok);return;}
  if(t.dataset.favorite){
   const r=resources().find(x=>x.uuid===t.dataset.favorite);t.disabled=true;await api(`/api/projects/${r.uuid}/metadata`,{method:'POST',body:{...r.meta,favorite:!r.meta.favorite}});r.meta.favorite=r.meta.favorite?0:1;
   const favorite=r.meta.favorite;if(state.page==='projects'){projectResults();document.querySelector(`[data-favorite="${r.uuid}"]`)?.focus();}else render();toast(favorite?'Project pinned. Find it with the Pinned filter.':'Project unpinned.');return;
  }
  if(t.dataset.project){await showProject(t.dataset.project,t.dataset.openLogs?'logs':'overview');return;}
  if(t.dataset.view){state.view=t.dataset.view;storageSet('localStorage','project-view',state.view);render();document.querySelector(`[data-view="${state.view}"]`).focus();return;}
  if(t.id==='favorites-filter'){state.favorites=!state.favorites;saveFilters();projectResults();return;}
  if(t.dataset.botTab){state.botTab=t.dataset.botTab;history.replaceState(null,'','#tennis'+(state.botTab==='overview'?'':'?tab='+state.botTab));render();document.querySelector(`[data-bot-tab="${state.botTab}"]`).focus();return;}
  if(t.dataset.control){
   const r=resources().find(x=>x.uuid===state.selected),action=t.dataset.control,label=action==='deploy'?'Redeploy':action[0].toUpperCase()+action.slice(1);
   confirmAction(`${label} ${display(r)}?`,action==='stop'?'This takes the project offline until you start it again. Its persistent data is kept.':action==='deploy'?'Deploys the application from its configured source. It may briefly be unavailable.':'The project may briefly be unavailable. Persistent data is kept.',label,async()=>{
    const result=await api(`/api/projects/${r.uuid}/actions/${action}`,{method:'POST'});
    state.recentAction={uuid:r.uuid,action:label,at:Date.now()};updateDetailStatus();toast(result.message);void refresh();
   },action==='stop');return;
  }
  if(t.dataset.claim){const id=Number(t.dataset.claim),decision=t.dataset.decision;confirmAction(`${decision==='approve'?'Approve':'Reject'} this profile claim?`,'This updates the player link and notifies the requester through Telegram.',decision==='approve'?'Approve claim':'Reject claim',async()=>{await api(`/api/bot/claims/${id}/${decision}`,{method:'POST'});toast('Claim decision saved.');void refresh();},decision==='reject');return;}
  if(t.id==='bot-backup'){confirmAction('Download a bot database backup?','Creates a consistent snapshot of bot data, subscriptions and settings. Keep the downloaded file private.','Download backup',async()=>{const blob=await api('/api/bot/backup',{method:'POST',binary:true}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`table-tennis-${new Date().toISOString().slice(0,10)}.db`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);toast('Database backup downloaded.');});return;}
 }catch(err){if(state.session?.authenticated)toast(err.message,true);if(t.tagName==='BUTTON')t.disabled=false;}
});
document.addEventListener('keydown',e=>{
 if($('#sidebar').classList.contains('open')){
  if(e.key==='Escape'){e.preventDefault();setMenu(false,true);return;}
  if(e.key==='Tab'){const controls=Array.from($('#sidebar').querySelectorAll('a,button:not([disabled])'));const first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}return;
 }
 if(e.target.matches?.('[data-detail-tab]')&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();switchDetailTab(e.key==='Home'?'overview':e.key==='End'?'history':nextDetailTab(e.target.dataset.detailTab,e.key),true);return;}
 const shortcut=(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k';
 if(shortcut || (e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)&&!document.activeElement.isContentEditable)){
  if(state.session?.authenticated&&!document.querySelector('dialog[open]')){e.preventDefault();focusSearch();}
 }
});
window.addEventListener('hashchange',navigate);
async function boot() {
 try {
  state.session=await api('/api/session');authEpoch++;
  if(!state.session.authenticated){renderAuth(state.session.setupRequired);return;}
  setupToken=null;storageSet('sessionStorage','owner-setup',null);
  $('#auth').hidden=true;$('#auth').replaceChildren();$('#shell').hidden=false;document.querySelector('[data-skip]').hidden=false;
  $('#owner-name').textContent=state.session.owner;$('#owner-initial').textContent=state.session.owner.slice(0,1).toUpperCase();$('#top-initial').textContent=state.session.owner.slice(0,1).toUpperCase();route();await refresh(false);
 }catch(err){renderAuth(false);const alert=document.createElement('p');alert.className='field-error';alert.setAttribute('role','alert');alert.textContent='Couldn’t connect. Check your connection and reload to try again.';$('.auth-form-wrap').append(alert);$('#auth-form').hidden=true;const retry=document.createElement('button');retry.id='retry-connection';retry.className='button primary';retry.textContent='Try connecting again';$('.auth-form-wrap').append(retry);}
}
hydrate();setMenu(false);boot();
setInterval(()=>{if(state.session?.authenticated&&state.projects&&state.page==='overview'&&!document.hidden&&!document.querySelector('dialog[open]')&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))void refresh(false);},30000);

function featurePage(){return heading(names[state.page],state.page==='operations'?'Track requests, deployment results and rollback targets.':state.page==='monitoring'?'Resource health, server capacity and observed error trends.':'Encrypted database snapshots with off-server copies and restore checks.',refreshButton())+'<div id="feature-pane"><div class="loading"><span class="spinner"></span>Loading…</div></div>';}
function operationTable(items){return items?.length?`<div class="card table-scroll"><table><thead><tr><th>Project / action</th><th>Result</th><th>Detail</th><th>Requested</th></tr></thead><tbody>${items.map(o=>`<tr><td><button class="project-name" data-project="${esc(o.uuid)}">${esc(resources().find(r=>r.uuid===o.uuid)?display(resources().find(r=>r.uuid===o.uuid)):o.uuid)}</button><p class="help">${esc(o.action)}</p></td><td><span class="badge ${['failed','unconfirmed'].includes(o.status)?'stopped':''}">${esc(o.status)}</span></td><td>${esc(o.detail)}</td><td>${esc(time(o.at))}</td></tr>`).join('')}</tbody></table></div>`:empty('No operations yet','Your next project action will be tracked here.','activity');}
function metricChart(samples,key,label){if(!samples?.length)return empty('Waiting for server samples','The host collector records CPU, memory and disk usage every two minutes.','server');const points=samples.map((s,i)=>`${i*480/Math.max(1,samples.length-1)},${95-Number(s[key])*0.85}`).join(' ');return `<svg class="metric-chart" viewBox="0 0 480 100" role="img" aria-label="${esc(label)} over time, latest ${Number(samples.at(-1)[key]).toFixed(1)} percent"><path class="chart-grid" d="M0 95H480M0 52H480M0 10H480"/><polyline class="chart-line" points="${points}" fill="none" stroke-width="2"/></svg>`;}
function monitoringPanel(data){const samples=data.metrics||[],last=samples.at(-1);return `<div class="panel-note">${icon('clock')}<span>Health is sampled from Coolify runtime status every minute; it does not measure external website uptime. Error trends count newly observed error/exception/fatal log lines, not all application requests.</span></div><div class="stats">${['cpu','memory','disk'].map(k=>stat(k.toUpperCase()+' usage',last?Number(last[k]).toFixed(1):null,last?`Percent · ${relative(last.at)}`:'Waiting for collector','server')).join('')}${stat('Active incidents',(data.incidents||[]).filter(i=>!i.resolved).length,'After three failed samples','warn')}</div><div class="cards-grid">${['cpu','memory','disk'].map(k=>`<section class="card card-pad"><h3>${k.toUpperCase()} · % · last 7 days</h3>${metricChart(samples,k,k)}</section>`).join('')}</div><section class="card card-pad detail-section"><div class="section-heading"><h2>Operator alerts</h2><button class="button" data-toggle-alerts="${data.alerts?'off':'on'}">${data.alerts?'Pause Telegram alerts':'Enable Telegram alerts'}</button></div><p class="help">New incidents notify the bot’s configured administrators once. Recovery closes the incident.</p>${(data.incidents||[]).length?(data.incidents||[]).map(i=>`<div class="health-row"><span>${esc(i.detail)}</span><strong>${i.resolved?'Recovered '+time(i.resolved):'Open since '+time(i.at)}</strong></div>`).join(''):empty('No incidents','Three consecutive failed samples open an incident.','check')}</section><section class="card card-pad detail-section"><h2>Resource health · last 24 hours</h2>${(data.health||[]).map(h=>`<div class="health-row"><span>${esc(resources().find(r=>r.uuid===h.uuid)?.name||h.uuid)}</span><strong>${(100*Number(h.healthy)/Math.max(1,Number(h.samples))).toFixed(1)}% running · ${number(h.samples)} samples · ${number((data.errors||[]).find(e=>e.uuid===h.uuid)?.count)} error lines</strong></div>`).join('')||empty('Collecting history','Health samples appear after the first monitoring round.','clock')}</section>`;}
function backupsPanel(data){return `<div class="panel-note">${icon('shield')}<span>Snapshots are encrypted with AES-256-GCM, restored into a temporary database and integrity-checked before being retained. Off-server copies are uploaded to the private GitHub repo. Download the recovery key in Settings and keep it separately.</span></div><section class="card card-pad"><h2>Backup schedule</h2><form id="backup-settings" class="form"><label>Interval in hours<input name="hours" type="number" min="1" max="168" value="${Number(data.hours||24)}" required></label><label>Local and off-server copies to keep<input name="keep" type="number" min="3" max="90" value="${Number(data.keep||30)}" required></label><div class="action-row"><button class="button" type="submit">Save schedule</button><button class="button primary" type="button" id="create-admin-backup">Back up now</button></div></form></section><section class="card table-scroll detail-section"><table><thead><tr><th>Created</th><th>Size</th><th>Off-server copy</th><th>Restore check</th></tr></thead><tbody>${(data.backups||[]).map(b=>`<tr><td>${esc(time(b.at))}</td><td>${number(b.bytes)} bytes</td><td>${b.uploaded?'Uploaded '+time(b.uploaded):'Waiting for uploader'}</td><td><button class="button small" data-verify-backup="${esc(b.name)}">Verify restore</button> <a class="button small" href="/api/backups/${encodeURIComponent(b.name)}/download">Download encrypted</a></td></tr>`).join('')||'<tr><td colspan="4">No snapshots yet. Create one to start.</td></tr>'}</tbody></table></section><p class="help detail-section">Restoring the live database stops the panel first. The operator command is <code>scripts/restore.py --name BACKUP_NAME</code>. It downloads the encrypted copy, validates it, preserves the current database, restores and restarts Coolify. Existing sessions are revoked.</p>`;}
function securityPanel(){return `<section class="card card-pad detail-section" id="security-panel"><h2>Two-factor sign-in & recovery</h2><p id="security-status" class="help">Loading security settings…</p><p id="security-wait" class="panel-note" role="status" hidden></p><form id="security-proof" class="form"><label>Current password<input name="password" type="password" autocomplete="current-password" maxlength="256"></label><label id="security-code-field" hidden><span id="security-code-label">Authenticator or unused recovery code</span><input id="security-code" name="code" autocomplete="one-time-code" maxlength="80"></label><div class="action-row"><button class="button primary" type="button" data-security-action="enroll">Set up authenticator</button><button class="button primary" type="button" data-security-action="confirm" hidden>Confirm enrollment</button><button class="button danger" type="button" data-security-action="disable" hidden>Disable two-factor</button><button class="button" type="button" data-security-action="codes">Generate new recovery codes</button><button class="button" type="button" data-security-action="key">Download backup recovery key</button></div></form><p class="field-error" id="security-error" role="alert" hidden></p><div id="security-secrets">${securitySecrets()}</div><p class="help">Start setup with your current password, then save the key in 1Password and confirm its six-digit code within ten minutes. Starting over replaces the key. When two-factor is enabled, account changes also require a fresh authenticator or recovery code.</p></section>`;}
function updateSecurityControls(){
 if(!$('#security-panel')||!state.session?.authenticated)return;
 if(state.enrollment?.expiresAt&&state.enrollment.expiresAt<=Date.now()){
  state.enrollment=null;$('#security-secrets').innerHTML=securitySecrets();
  $('#security-error').textContent='Enrollment expired. Set up your authenticator again to get a new key.';$('#security-error').hidden=false;
 }
 const enabled=!!state.security?.twoFactor,pending=!!state.enrollment;
 const remaining=Math.max(0,Math.ceil(((state.securityRetryUntil||0)-Date.now())/1000));
 $('#security-status').textContent=`Two-factor sign-in: ${enabled?'enabled':pending?'awaiting confirmation':'off'} · ${state.security?.recoveryCodes||0} recovery codes remaining`;
 const wait=$('#security-wait');wait.hidden=!remaining;
 if(remaining)wait.textContent=`Too many verification attempts. Try again in ${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}. Verification is paused until then.`;
 document.querySelectorAll('[data-security-action]').forEach(button=>button.disabled=!!state.securityBusy||remaining>0);
 const enroll=$('[data-security-action="enroll"]');enroll.hidden=enabled;enroll.textContent=pending?'Start over':'Set up authenticator';enroll.classList.toggle('primary',!pending);
 $('[data-security-action="confirm"]').hidden=!pending||enabled;
 $('[data-security-action="disable"]').hidden=!enabled;
 $('#security-code-field').hidden=!enabled&&!pending;
 $('#security-code-label').textContent=pending?'Six-digit code from 1Password':'Authenticator or unused recovery code';
 $('#security-code').inputMode=pending?'numeric':'text';
}
async function runSecurityAction(action){
 if(state.securityBusy||(state.securityRetryUntil||0)>Date.now()||!$('#security-proof'))return;
 const epoch=authEpoch,d=new FormData($('#security-proof')),error=$('#security-error');
 const code=String(d.get('code')||'').replace(/\s/g,'');
 error.hidden=true;
 if(action!=='confirm'&&!d.get('password')){error.textContent='Enter your current password first.';error.hidden=false;return;}
 if(action==='confirm'&&!/^[0-9]{6}$/.test(code)){error.textContent='Enter the current six-digit code from 1Password.';error.hidden=false;return;}
 if(action!=='enroll'&&action!=='confirm'&&state.security?.twoFactor&&!code){error.textContent='Enter a fresh authenticator or unused recovery code.';error.hidden=false;return;}
 state.securityBusy=true;updateSecurityControls();
 try{
  const result=await api('/api/security/'+action,{method:'POST',body:{password:d.get('password'),code}});
  if(epoch!==authEpoch||!state.session?.authenticated)return;
  if(action==='enroll')state.enrollment={...result,expiresAt:Number(result.expiresAt)||Date.now()+600000};
  if(result.codes){state.securityCodes=result.codes;state.enrollment=null;}
  if(action==='disable')state.enrollment=null;
  if($('#security-secrets'))$('#security-secrets').innerHTML=securitySecrets();
  if(action==='key')downloadText('smashy-control-backup-key.json',JSON.stringify(result,null,2));
  const session=await api('/api/session');if(epoch!==authEpoch||!state.session?.authenticated)return;
  state.session=session;$('#security-proof')?.reset();await loadFeaturePage();
  if(action==='enroll')$('#security-code')?.focus();
  toast(action==='enroll'?'Save the key in 1Password, then confirm its current six-digit code.':'Security settings updated.');
 }catch(err){
  if(epoch===authEpoch&&state.session?.authenticated){
   if(err.retryAfter)state.securityRetryUntil=Date.now()+err.retryAfter*1000;
   error.textContent=err.message;error.hidden=false;
  }
 }finally{if(epoch===authEpoch){state.securityBusy=false;updateSecurityControls();}}
}
function securitySecrets(){return (state.enrollment?`<div class="panel-note"><div><strong>In your 1Password login, choose Edit → Add More → One-Time Password. Paste this key and save. Then enter its current six-digit code above and choose Confirm enrollment.</strong><pre class="secret-value">${esc(state.enrollment.secret)}</pre><p class="help">Issuer: Smashy Control · TOTP · 6 digits · 30 seconds</p></div></div>`:'')+(state.securityCodes?`<div class="panel-note"><div><strong>Save these one-use recovery codes now. Generating another set invalidates this set.</strong><pre class="secret-value">${state.securityCodes.map(esc).join('\n')}</pre><button class="button" id="download-recovery-codes">Download recovery codes</button></div></div>`:'');}
function downloadText(name,text){const blob=new Blob([text],{type:'text/plain'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function loadFeaturePage(){
 const page=state.page,epoch=authEpoch;
 try{
  if(['operations','monitoring','backups'].includes(page)){
   const data=await api('/api/'+page);if(state.page!==page||authEpoch!==epoch||!$('#feature-pane'))return;
   state.featureData=data;$('#feature-pane').innerHTML=page==='operations'?operationTable(data.operations):page==='monitoring'?monitoringPanel(data):backupsPanel(data);
  }
  if(page==='settings'){
   const data=await api('/api/security');if(state.page!==page||authEpoch!==epoch||!$('#security-status'))return;
   state.security=data;state.securityRetryUntil=Date.now()+Math.max(0,Number(data.retryAfter)||0)*1000;
   updateSecurityControls();
  }
 }catch(error){if(state.page===page&&authEpoch===epoch){const target=$('#feature-pane')||$('#security-error');if(target){target.textContent=error.message;target.hidden=false;}}}
}
function profilesPanel(profiles){return `<section class="card card-pad"><h2>Verified player profiles</h2><p class="help">Review the latest 100 verified player links. Unlinking notifies the account owner.</p>${profiles.map(p=>`<div class="health-row"><span>${esc(p.playerName||p.playerId)}<br><small>${esc(p.userLabel||p.chatId)}</small></span><button class="button small danger" ${state.botError?'disabled title="Refresh the bot before unlinking"':''} data-unlink-profile="${Number(p.chatId)}">Unlink</button></div>`).join('')||empty('No verified profiles','Approved profile claims will appear here.','users')}</section>`;}
function nextDetailTab(current,key){const tabs=Array.from(document.querySelectorAll('[data-detail-tab]')).map(e=>e.dataset.detailTab);const index=tabs.indexOf(current);return tabs[(index+(key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length];}
function installProjectExtras(){
 $('.detail-tabs').insertAdjacentHTML('beforeend','<button id="detail-tab-history" data-detail-tab="history" role="tab" aria-controls="detail-history" aria-selected="false" tabindex="-1">History</button>');
 $('#project-body').insertAdjacentHTML('beforeend','<section id="detail-history" data-detail-panel="history" role="tabpanel" aria-labelledby="detail-tab-history" hidden><div id="project-history">Loading history…</div></section>');
 $('#detail-overview').insertAdjacentHTML('beforeend','<section class="detail-section" id="project-module">Loading project module…</section>');
}
async function loadProjectExtras(uuid,generation){
 const sequence=++extrasSequence;
 const [module,history]=await Promise.allSettled([api(`/api/projects/${uuid}/module`),api(`/api/projects/${uuid}/deployments`)]);
 if(generation!==detailGeneration||state.selected!==uuid||sequence!==extrasSequence)return;
 if(module.status==='rejected'&&$('#project-module')&&!$('#module-type'))$('#project-module').textContent=module.reason.message;
 if(module.status==='fulfilled'&&$('#project-module')&&!$('#module-type')){
  const m=module.value;$('#project-module').innerHTML=`<h3>Project administration</h3><label class="filter-control"><span class="control-label">Admin module</span><select id="module-type">${(m.modules||[]).map(t=>`<option value="${esc(t.id)}" ${m.module?.id===t.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label><p class="help">${m.uptime==null?'Collecting runtime health history':Number(m.uptime).toFixed(1)+'% running in '+number(m.samples)+' samples over 24 hours'} · ${number(m.errors)} new error lines observed</p><button class="button small" data-save-module="${esc(uuid)}">Save module</button>${m.module?.businessAdmin?'<a class="button small primary" href="#tennis" data-close="project-dialog">Open bot administration</a>':''}`;
 }
 const h=history.status==='fulfilled'?history.value:null;
 $('#project-history').innerHTML=(module.status==='fulfilled'?operationTable(module.value.operations):'')+`<h3 class="detail-section">Coolify deployments</h3>`+(h?.history?.length?`<div class="card table-scroll"><table><thead><tr><th>Commit</th><th>Status</th><th>Created</th></tr></thead><tbody>${h.history.map(d=>`<tr><td><code>${esc(d.commit?.slice(0,12))}</code></td><td>${esc(d.status)}</td><td>${esc(d.created)}</td></tr>`).join('')}</tbody></table></div>`:empty('No application deployment history',history.status==='rejected'?history.reason.message:'Compose services expose runtime status rather than application deployments.','activity'))+(h?.rollbacks?.length?`<h3 class="detail-section">Available rollback images</h3>${h.rollbacks.map(r=>`<div class="health-row"><code>${esc(r.commit)}</code><button class="button small danger" data-rollback-project="${esc(uuid)}" data-rollback-commit="${esc(r.commit)}">Roll back</button></div>`).join('')}`:'')+'<button class="button small detail-section" data-detail-tab="logs">View container logs</button>';
}
document.addEventListener('submit',async e=>{
 if(e.target.id==='backup-settings'){e.preventDefault();const b=e.target.querySelector('[type="submit"]');b.disabled=true;try{const d=new FormData(e.target);await api('/api/backups/settings',{method:'POST',body:{hours:Number(d.get('hours')),keep:Number(d.get('keep'))}});toast('Backup schedule saved.');}catch(error){toast(error.message,true);}finally{b.disabled=false;}}
 if(e.target.id==='recover-form'){e.preventDefault();const f=e.target,d=new FormData(f),button=f.querySelector('[type="submit"]'),error=$('#recover-error');button.disabled=true;try{if(d.get('password')!==d.get('confirm'))throw new Error('Passwords do not match.');await api('/api/recover',{method:'POST',body:{username:d.get('username'),code:d.get('code'),password:d.get('password')}});await boot();toast('Account recovered. Generate new recovery codes in Settings.');}catch(err){error.textContent=err.message;error.hidden=false;}finally{button.disabled=false;}}
});
document.addEventListener('click',async e=>{
 const t=e.target.closest?.('button');if(!t||t.disabled)return;
 try{
  if(t.id==='recover-account'){
   $('.auth-form-wrap').innerHTML=`<h2>Recover your account</h2><p class="help">Use an unused recovery code to reset your password. This signs out all sessions, turns off two-factor sign-in, and invalidates the remaining codes.</p><form id="recover-form" class="form"><label>Username<input name="username" autocomplete="username" required maxlength="80"></label><label>Unused recovery code<input name="code" autocomplete="off" required maxlength="80"></label><label>New password<input name="password" type="password" autocomplete="new-password" minlength="14" maxlength="256" required></label><label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" minlength="14" maxlength="256" required></label><p class="field-error" id="recover-error" role="alert" hidden></p><button class="button primary" type="submit">Recover account</button><button class="button" type="button" id="back-to-login">Back to sign in</button></form>`;enhancePasswords($('#recover-form'));return;
  }
  if(t.id==='back-to-login'){renderAuth(false);return;}
  if(t.dataset.securityAction){
   const action=t.dataset.securityAction;
   if(action==='enroll'&&state.enrollment)confirmAction('Replace the authenticator key?','The current setup key will stop working. Save the new key in 1Password before confirming its code.','Generate new key',()=>runSecurityAction('enroll'));
   else await runSecurityAction(action);
   return;
  }
  if(t.id==='download-recovery-codes'){downloadText('smashy-control-recovery-codes.txt','Smashy Control - one-use recovery codes\n\n'+(state.securityCodes||[]).join('\n'));return;}
  if(t.dataset.feedbackReply){const id=Number(t.dataset.feedbackReply);$('#feature-dialog-title').textContent='Reply to feedback';$('#feature-dialog-body').innerHTML=`<p class="help">Your reply will be sent to the feedback author through Telegram.</p><label class="form">Reply<textarea id="feedback-reply-text" maxlength="3500" rows="6"></textarea></label><p id="reply-error" role="alert" class="field-error" hidden></p><button class="button primary" data-send-reply="${id}">Review reply</button>`;$('#feature-dialog').showModal();return;}
  if(t.dataset.sendReply){const text=$('#feedback-reply-text').value.trim(),id=Number(t.dataset.sendReply);if(!text){$('#reply-error').textContent='Write a reply first.';$('#reply-error').hidden=false;return;}confirmAction('Send this reply?',text,'Send reply',async()=>{await api(`/api/bot/feedback/${id}/reply`,{method:'POST',body:{text}});$('#feature-dialog').close();toast('Reply sent.');});return;}
  if(t.dataset.unlinkProfile){const id=Number(t.dataset.unlinkProfile);confirmAction('Unlink this verified profile?','The account owner will be notified through Telegram.','Unlink profile',async()=>{await api(`/api/bot/profiles/${id}/unlink`,{method:'POST'});toast('Profile unlinked.');void refresh();},true);return;}
  if(t.dataset.saveModule){t.disabled=true;await api(`/api/projects/${t.dataset.saveModule}/module`,{method:'POST',body:{type:$('#module-type').value}});toast('Project module saved.');t.disabled=false;return;}
  if(t.dataset.rollbackProject){const uuid=t.dataset.rollbackProject,commit=t.dataset.rollbackCommit;confirmAction('Roll back this application?',`Deploy the retained image for ${commit}. Current runtime configuration will still apply.`,'Roll back',async()=>{await api(`/api/projects/${uuid}/rollback`,{method:'POST',body:{commit}});toast('Rollback queued.');void loadProjectExtras(uuid,detailGeneration);},true);return;}
  if(t.dataset.toggleAlerts){await api('/api/monitoring/settings',{method:'POST',body:{alerts:t.dataset.toggleAlerts}});await loadFeaturePage();return;}
  if(t.id==='create-admin-backup'){t.disabled=true;await api('/api/backups',{method:'POST'});await loadFeaturePage();toast('Encrypted snapshot created and restore-verified. Off-server upload follows automatically.');return;}
  if(t.dataset.verifyBackup){t.disabled=true;await api(`/api/backups/${encodeURIComponent(t.dataset.verifyBackup)}/verify`,{method:'POST'});toast('Backup decrypted, restored in isolation and integrity-checked.');t.disabled=false;return;}
 }catch(error){if(state.session?.authenticated)toast(error.message,true);t.disabled=false;}
});
setInterval(updateSecurityControls,1000);
setInterval(()=>{if(!state.session?.authenticated||document.hidden)return;if(state.page==='operations'||state.page==='monitoring')void loadFeaturePage();if($('#project-dialog').open&&state.selected)void loadProjectExtras(state.selected,detailGeneration);},10000);

// Apps: a dashboard of every app and its full log — each change, what still needs testing, and every
// App Store, TestFlight and Google Play release — separated by platform.
const PLATFORMS={ios:'iOS',mac:'Mac',android:'Android',windows:'Windows',linux:'Linux',web:'Web'};
const PLATFORM_ORDER=Object.keys(PLATFORMS);
const TESTING={needs:'Needs testing',passed:'Tested',failed:'Failed',none:'No test needed'};
const STORES={app_store:'App Store',testflight:'TestFlight',play:'Google Play'};
const TRACKS={production:'Production',beta:'Open testing',alpha:'Closed testing',internal:'Internal testing'};
const RELEASE_STATUS={READY_FOR_SALE:'Released',READY_FOR_DISTRIBUTION:'Released',PROCESSING_FOR_DISTRIBUTION:'Processing for release',PENDING_DEVELOPER_RELEASE:'Approved · waiting for you to release',PENDING_APPLE_RELEASE:'Approved · releasing',ACCEPTED:'Approved',IN_REVIEW:'In review',WAITING_FOR_REVIEW:'Waiting for review',READY_FOR_REVIEW:'Ready for review',PREPARE_FOR_SUBMISSION:'Preparing for submission',REJECTED:'Rejected',METADATA_REJECTED:'Metadata rejected',DEVELOPER_REJECTED:'Pulled from review',INVALID_BINARY:'Invalid binary',REPLACED_WITH_NEW_VERSION:'Replaced by a newer version',REMOVED_FROM_SALE:'Removed from sale',DEVELOPER_REMOVED_FROM_SALE:'Removed from sale',NOT_APPLICABLE:'Not applicable',PROCESSING:'Processing',VALID:'Ready to test',FAILED:'Processing failed',INVALID:'Invalid',EXPIRED:'Expired',completed:'Released',inProgress:'Rolling out',halted:'Halted',draft:'Draft'};
const LIVE=new Set(['READY_FOR_SALE','READY_FOR_DISTRIBUTION']);
function statusLabel(status){const [word,...rest]=String(status||'').split(' ');return [RELEASE_STATUS[word]||word.replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase()),...rest].join(' ');}
function statusTone(status,release){const word=String(status||'').split(' ')[0];if(LIVE.has(word)||(word==='completed'&&release?.track==='production'))return 'live';if(['VALID','completed','ACCEPTED','PENDING_DEVELOPER_RELEASE','PENDING_APPLE_RELEASE'].includes(word))return 'ready';if(['IN_REVIEW','WAITING_FOR_REVIEW','READY_FOR_REVIEW','PROCESSING','PROCESSING_FOR_DISTRIBUTION','inProgress'].includes(word))return 'pending';if(['REJECTED','METADATA_REJECTED','INVALID_BINARY','FAILED','INVALID','halted'].includes(word))return 'bad';return 'neutral';}
function localDay(ms){const d=new Date(Number(ms));return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function changeDay(c){return c.day||localDay(c.at);}
function dayLabel(day){
 const date=new Date(`${day}T12:00:00`),now=new Date(),yesterday=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1,12);
 const full=date.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',...(date.getFullYear()!==now.getFullYear()?{year:'numeric'}:{})});
 return day===localDay(now)?`Today · ${full}`:day===localDay(yesterday)?`Yesterday · ${full}`:full;
}
function clock(ms){return new Date(Number(ms)).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});}
function platformsOf(c){return String(c.platforms||'').split(',').filter(Boolean);}
function platformChips(keys){return keys.length?keys.map(k=>`<span class="platform-chip platform-${esc(k)}">${esc(PLATFORMS[k]||k)}</span>`).join(''):'<span class="platform-chip">General</span>';}
const expandedChanges=new Set();
async function loadApps(){const [apps,changes,releases]=await Promise.all([api('/api/apps'),api('/api/changes?limit=1500'),api('/api/releases?limit=1500')]);return {apps:apps.apps,platforms:apps.platforms,changes:changes.changes,releases:releases.releases,events:releases.events};}
function applyApps(value){state.apps=value.apps;state.appPlatforms=value.platforms;state.changes=value.changes||[];state.releases=value.releases||[];state.releaseEvents=value.events||[];}
async function refreshApps(){
 const epoch=authEpoch;
 try{const value=await loadApps();if(epoch!==authEpoch||!state.session?.authenticated)return;applyApps(value);state.appsError='';}
 catch(error){if(epoch!==authEpoch)return;state.appsError=error.message;}
 if(state.page==='apps')render();else updateAppsChrome();
}
function appBySlug(slug){return (state.apps||[]).find(a=>a.slug===slug);}
function appById(id){return (state.apps||[]).find(a=>Number(a.id)===Number(id));}
function appsHref(o={}){const f={appSlug:state.appSlug,logFilter:state.logFilter,platform:state.platform,...o},p=new URLSearchParams();if(f.appSlug)p.set('app',f.appSlug);if(f.platform!=='all')p.set('platform',f.platform);if(f.logFilter!=='all')p.set('show',f.logFilter);return '#apps'+(p.size?'?'+p:'');}
function appKeys(a){return a?.platformKeys||[];}
function appMark(a,size=''){if(a.icon)return `<span class="app-icon ${size}" aria-hidden="true"><img src="${esc(a.icon)}" alt=""></span>`;let h=0;for(const ch of a.name)h=(h*31+ch.charCodeAt(0))>>>0;return `<span class="project-icon app-icon-fallback ${size} ${['','purple','blue','amber'][h%4]}" aria-hidden="true">${esc(a.name.split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase())}</span>`;}
function plural(n,word){return `${number(n)} ${word}${Number(n)===1?'':'s'}`;}
function onPlatform(keys){return state.platform==='all'||keys.includes(state.platform);}
function releaseOf(e){return state.releases.find(r=>Number(r.id)===Number(e.releaseId))||e;}
/** The whole log for some apps as one list: changes and release events, filtered by platform and view. */
function timeline(apps){
 const ids=new Set(apps.map(a=>Number(a.id))),view=state.logFilter,items=[];
 if(view!=='releases')for(const c of state.changes)if(ids.has(Number(c.appId))&&onPlatform(platformsOf(c))&&(view==='all'||c.testing===view))items.push({kind:'change',day:changeDay(c),at:Number(c.at),item:c});
 if(view==='all'||view==='releases')for(const e of state.releaseEvents)if(ids.has(Number(e.appId))&&onPlatform([e.platform]))items.push({kind:'release',day:localDay(e.at),at:Number(e.at),item:e});
 return items;
}
function liveVersions(a){
 return appKeys(a).map(k=>{const r=state.releases.filter(x=>Number(x.appId)===Number(a.id)&&x.platform===k);const live=k==='android'?r.find(x=>x.store==='play'&&x.track==='production'):r.find(x=>x.store==='app_store'&&LIVE.has(x.status));return live?`<span class="live-version"><span>${esc(PLATFORMS[k])}</span> ${esc(live.version)}</span>`:'';}).join('');
}
function platformToggle(keys){
 if(keys.length<2)return '';
 return `<div class="toggle platform-toggle" role="group" aria-label="Platform">${[['all','All platforms'],...keys.map(k=>[k,PLATFORMS[k]||k])].map(([k,l])=>`<button data-platform="${esc(k)}" class="${state.platform===k?'active':''}" aria-pressed="${state.platform===k}">${esc(l)}</button>`).join('')}</div>`;
}
function appsPage(){
 if(!state.apps)return heading('Apps','Your apps and their full log.',refreshButton(),'APP LOG')+(state.appsError?`<div class="panel-note error">${icon('warn')}<span>${esc(state.appsError)}</span><button class="button small" data-refresh>Retry</button></div>`:'<div class="loading"><span class="spinner"></span>Loading your apps…</div>');
 const stale=state.appsError?`<div class="panel-note error" role="status">${icon('warn')}<span>Couldn’t refresh your apps. Showing the last loaded log. ${esc(state.appsError)}</span><button class="button small" data-refresh>Retry</button></div>`:'';
 if(!state.appSlug)return stale+appsDashboard();
 const app=appBySlug(state.appSlug);
 return app?stale+appDetail(app):heading('App not found','It may have been deleted or renamed.',`<a class="button" href="#apps">All apps</a>`,'APPS')+stale;
}
function weekReleases(items){const since=Date.now()-7*86400000;return items.filter(x=>x.kind==='release'&&x.at>=since).length;}
function appsDashboard(){
 const keys=PLATFORM_ORDER.filter(k=>state.apps.some(a=>appKeys(a).includes(k)));
 if(state.platform!=='all'&&!keys.includes(state.platform))state.platform='all';
 const apps=state.apps.filter(a=>onPlatform(appKeys(a))),log=timeline(apps),today=localDay(Date.now());
 const changes=state.changes.filter(c=>apps.some(a=>Number(a.id)===Number(c.appId))&&onPlatform(platformsOf(c)));
 const needs=changes.filter(c=>c.testing==='needs').length,failed=changes.filter(c=>c.testing==='failed').length;
 const allReleases=state.releaseEvents.filter(e=>apps.some(a=>Number(a.id)===Number(e.appId))&&onPlatform([e.platform])).map(e=>({kind:'release',at:Number(e.at)}));
 return heading('Apps','Everything that happens in your apps: each change, what still needs testing, and every store release.',`${refreshButton()}<button class="button" data-app-form>${icon('plus')} Add app</button><button class="button primary" data-change-form>${icon('plus')} Log a change</button>`,'APP LOG')+
  `<div class="stats app-stats">${stat('Shipped today',changes.filter(c=>changeDay(c)===today).length,'Changes implemented today','check','green')}${stat('Needs testing',needs,needs?'Waiting for you to test':'Nothing waiting','flask')}${stat('Failed tests',failed,failed?'Waiting for a fix':'No open failures','warn')}${stat('Store updates',weekReleases(allReleases),'Release events in 7 days','download')}</div>`+
  `<div class="toolbar">${platformToggle(keys)}</div>`+
  (apps.length?`<div class="app-grid">${apps.map(appCard).join('')}</div>`:`<div class="card">${empty(state.apps.length?'No apps on this platform':'No apps yet','Add an app to start its log.','smartphone')}</div>`)+
  changeLog(log,true);
}
function appCard(a){
 const mine=state.changes.filter(c=>Number(c.appId)===Number(a.id)&&onPlatform(platformsOf(c))),today=localDay(Date.now());
 const needs=mine.filter(c=>c.testing==='needs').length,failed=mine.filter(c=>c.testing==='failed').length,shipped=mine.filter(c=>changeDay(c)===today).length;
 const live=liveVersions(a);
 return `<a class="card app-card" href="${esc(appsHref({appSlug:a.slug,logFilter:'all'}))}"><div class="app-card-top">${appMark(a)}<div class="app-card-name"><strong>${esc(a.name)}</strong><span class="app-tags">${platformChips(appKeys(a))}</span></div></div>${live?`<div class="live-versions">${live}</div>`:''}<div class="app-card-stats"><span><b>${number(shipped)}</b> today</span><span class="${needs?'needs':''}"><b>${number(needs)}</b> to test</span>${failed?`<span class="failed"><b>${number(failed)}</b> failed</span>`:''}</div><p class="help">${Number(a.lastAt)?`Last change ${esc(relative(a.lastAt))}`:'No changes yet'}${a.repos.length?` · ${plural(a.repos.length,'repo')}`:' · No repo linked'}</p></a>`;
}
function platformCard(a,k){
 const rel=state.releases.filter(r=>Number(r.appId)===Number(a.id)&&r.platform===k).sort((x,y)=>Number(y.created)-Number(x.created));
 const pending=state.changes.filter(c=>Number(c.appId)===Number(a.id)&&platformsOf(c).includes(k)),needs=pending.filter(c=>c.testing==='needs').length,failed=pending.filter(c=>c.testing==='failed').length;
 const row=(label,r,extra='')=>`<div class="platform-row"><span>${esc(label)}</span>${r?`<span><b>${esc(r.version||'—')}</b>${r.build?` (${esc(r.build)})`:''} <span class="release-status tone-${statusTone(r.status,r)}">${esc(statusLabel(r.status))}</span>${extra}</span>`:'<span class="muted">None yet</span>'}</div>`;
 let rows='';
 if(k==='android'){
  const tracks=[...new Set(rel.filter(r=>r.store==='play').map(r=>r.track))];
  rows=tracks.length?['production','beta','alpha','internal',...tracks].filter((t,i,all)=>tracks.includes(t)&&all.indexOf(t)===i).map(t=>row(TRACKS[t]||t,rel.find(r=>r.store==='play'&&r.track===t))).join(''):'';
 }else{
  const versions=rel.filter(r=>r.store==='app_store'),live=versions.find(r=>LIVE.has(r.status)),next=versions.find(r=>!LIVE.has(r.status)&&!['REPLACED_WITH_NEW_VERSION','REMOVED_FROM_SALE','DEVELOPER_REMOVED_FROM_SALE'].includes(r.status)&&(!live||Number(r.created)>Number(live.created)));
  const build=rel.find(r=>r.store==='testflight');
  rows=versions.length||build?row('Live',live)+(next?row('Next',next):'')+row('Latest build',build):'';
 }
 return `<button class="card platform-card ${state.platform===k?'selected':''}" data-platform="${esc(k)}" aria-pressed="${state.platform===k}"><div class="platform-card-head"><span class="platform-chip platform-${esc(k)}">${esc(PLATFORMS[k]||k)}</span><span class="${needs?'needs':''}">${plural(needs,'change')} to test${failed?` · ${number(failed)} failed`:''}</span></div>${rows||`<p class="help">${k==='android'?(a.playPackage?'Waiting for the first Google Play check.':'Add the Google Play package in Edit app to track releases.'):(a.ascId?'Waiting for the first App Store Connect check.':'Add the App Store app ID in Edit app to track releases.')}</p>`}</button>`;
}
function appDetail(a){
 const keys=appKeys(a);if(state.platform!=='all'&&!keys.includes(state.platform))state.platform='all';
 const links=[[a.website,'globe','Website'],[a.appStore,'external','App Store'],[a.playStore,'external','Google Play'],...a.repos.map(r=>[`https://github.com/${r}`,'commit',r])].filter(([u])=>u).map(([u,ic,l])=>`<a class="button small" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${icon(ic)} ${esc(l)}</a>`).join('');
 return heading(`<span class="app-title">${appMark(a,'large')}<span>${esc(a.name)}</span></span>`,esc(a.platforms.join(' · ')),`<a class="button" href="${esc(appsHref({appSlug:'',logFilter:'all'}))}">All apps</a><button class="button" data-app-form="${Number(a.id)}">${icon('edit')} Edit app</button><button class="button primary" data-change-form="${Number(a.id)}">${icon('plus')} Log a change</button>`,'APP')+
  (links?`<div class="app-links">${links}</div>`:'')+
  `<div class="platform-grid">${keys.map(k=>platformCard(a,k)).join('')}</div>`+
  (a.repos.length?'':`<div class="panel-note">${icon('commit')}<span>Link a GitHub repository in Edit app to import its commits into this log automatically.</span></div>`)+
  `<div class="toolbar">${platformToggle(keys)}</div>`+
  changeLog(timeline([a]),false);
}
function changeLog(items,showApp){
 const view=state.logFilter,days=new Map();
 for(const x of items){if(!days.has(x.day))days.set(x.day,[]);days.get(x.day).push(x);}
 const views=`<div class="toggle" role="group" aria-label="Show">${[['all','Everything'],['needs','Needs testing'],['failed','Failed'],['releases','Releases']].map(([k,l])=>`<button data-log-filter="${k}" class="${view===k?'active':''}" aria-pressed="${view===k}">${l}</button>`).join('')}</div>`;
 const groups=[...days.entries()].sort(([a],[b])=>b.localeCompare(a)).map(([day,list])=>{
  list.sort((a,b)=>b.at-a.at);
  const changes=list.filter(x=>x.kind==='change').map(x=>x.item),releases=list.length-changes.length,waiting=changes.filter(c=>c.testing==='needs'),failed=changes.filter(c=>c.testing==='failed').length;
  const summary=[changes.length?plural(changes.length,'change'):'',releases?plural(releases,'release update'):'',changes.length?`${number(waiting.length)} to test`:'',failed?`${number(failed)} failed`:''].filter(Boolean).join(' · ');
  return `<section class="day-group" aria-labelledby="day-${day}"><div class="day-head"><div><h3 id="day-${day}">${esc(dayLabel(day))}</h3><p class="help">${summary}</p></div>${waiting.length?`<button class="button small" data-bulk-day="${day}" data-bulk-ids="${waiting.map(c=>Number(c.id)).join(',')}">${icon('check')} Mark ${number(waiting.length)} tested</button>`:''}</div><div class="card change-list">${list.map(x=>x.kind==='change'?changeRow(x.item,showApp):releaseRow(x.item,showApp)).join('')}</div></section>`;
 }).join('');
 const none=view==='needs'?empty('Nothing needs testing','Everything implemented has been tested or needs no test.','check'):view==='failed'?empty('No failed tests','Changes you mark as failed wait here until they’re fixed.','check'):view==='releases'?empty('No releases yet','App Store, TestFlight and Google Play releases appear here once the stores are checked.','download'):empty('Nothing logged yet','Log what you implemented, or link a GitHub repository to import commits automatically.','calendar');
 const scope=state.platform==='all'?'All platforms':PLATFORMS[state.platform]||state.platform;
 return `<section class="change-log"><div class="section-heading"><div><h2>${showApp?'Daily log':'App log'}</h2><p class="help">${esc(scope)} · newest first. Commits are imported every 10 minutes and store releases every 15.</p></div>${views}</div>${groups||`<div class="card">${none}</div>`}</section>`;
}
function changeRow(c,showApp){
 const a=appById(c.appId),id=Number(c.id),long=String(c.details||'').length>280||String(c.details||'').split('\n').length>4,open=expandedChanges.has(id);
 const source=c.source==='git'?`<a class="text-link" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${icon('commit')} ${esc(String(c.repo).split('/')[1]||c.repo)} · ${esc(String(c.sha||'').slice(0,7))}</a><span>${esc(clock(c.at))}</span>`:'<span>Logged manually</span>';
 const tested=c.testedAt&&['passed','failed'].includes(c.testing)?`<span>${c.testing==='passed'?'Tested':'Failed'} ${esc(relative(c.testedAt))}</span>`:'';
 return `<article class="change-row testing-${esc(c.testing)}"><div class="change-main"><div class="change-title">${showApp&&a?`<a class="type-tag app-tag" href="${esc(appsHref({appSlug:a.slug,logFilter:'all'}))}">${esc(a.name)}</a>`:''}${platformChips(platformsOf(c))}<strong>${esc(c.title)}</strong></div>${c.details?`<p class="change-details ${long&&!open?'clamped':''}" id="details-${id}">${esc(c.details)}</p>${long?`<button class="text-button" data-expand="${id}" aria-expanded="${open}" aria-controls="details-${id}">${open?'Show less':'Show full message'}</button>`:''}`:''}${c.note?`<p class="change-note">${icon('flask')}<span>${esc(c.note)}</span></p>`:''}<p class="change-meta">${source}${tested}</p></div><div class="change-actions"><label class="sr-only" for="testing-${id}">Testing status for ${esc(c.title)}</label><select id="testing-${id}" class="testing-select" data-testing="${id}">${Object.entries(TESTING).map(([k,l])=>`<option value="${k}" ${c.testing===k?'selected':''}>${l}</option>`).join('')}</select><button class="icon-button" data-edit-change="${id}" aria-label="Edit ${esc(c.title)}">${icon('edit')}</button></div></article>`;
}
function releaseRow(e,showApp){
 const a=appById(e.appId),r=releaseOf(e),store=STORES[e.store]||e.store,tone=statusTone(e.status,r);
 const what=e.store==='play'?`${TRACKS[e.track]||e.track} ${e.version}${e.build?` (${e.build})`:''}`:e.store==='testflight'?`Build ${e.version} (${e.build})`:`Version ${e.version}`;
 const action=e.store==='testflight'?(Number(e.first)?'Build uploaded':'Build status changed'):e.store==='play'?(Number(e.first)?'Current release when tracking started':'Release status changed'):(Number(e.first)?'Version created':'Review status changed');
 const now=r.status&&r.status!==e.status?`<span>Now: ${esc(statusLabel(r.status))}</span>`:'';
 return `<article class="change-row release-row tone-${tone}"><div class="release-icon" aria-hidden="true">${icon(e.store==='play'?'play':e.store==='testflight'?'flask':'download')}</div><div class="change-main"><div class="change-title">${showApp&&a?`<a class="type-tag app-tag" href="${esc(appsHref({appSlug:a.slug,logFilter:'all'}))}">${esc(a.name)}</a>`:''}${platformChips([e.platform])}<strong>${esc(store)} · ${esc(what)}</strong><span class="release-status tone-${tone}">${esc(statusLabel(e.status))}</span></div><p class="change-meta"><span>${esc(action)}</span>${Number(e.dated)?`<span>${esc(clock(e.at))}</span>`:''}${now}${e.url?`<a class="text-link" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${icon('external')} Open in ${e.store==='play'?'Google Play':'App Store Connect'}</a>`:''}</p></div></article>`;
}
/** Sidebar sections keep the app log apart from Coolify infrastructure. */
function sectionOf(page){
 if(page==='apps')return {name:'Apps',eyebrow:'APP LOG'};
 if(['overview','projects','operations','monitoring','backups'].includes(page))return {name:'Infrastructure',eyebrow:'COOLIFY INFRASTRUCTURE'};
 if(page==='tennis')return {name:'Bots',eyebrow:'BOT ADMINISTRATION'};
 return {name:'Account',eyebrow:'ACCOUNT'};
}
function updateAppsChrome(){
 const needs=(state.apps||[]).reduce((n,a)=>n+Number(a.needs||0),0),count=$('#apps-count');
 if(count){count.textContent=state.apps?number(needs):'—';count.title=`${plural(needs,'change')} need testing`;}
 const root=$('#crumb-root');if(root)root.textContent=sectionOf(state.page).name;
 const app=state.page==='apps'&&state.appSlug?appBySlug(state.appSlug):null;
 if(app){$('#crumb').textContent=app.name;document.title=`${app.name} — Smashy Control`;}
 const all=document.querySelector('[data-page="apps"]');if(all&&app){all.classList.remove('active');all.dataset.active='false';all.removeAttribute('aria-current');}
 const list=$('#apps-nav');
 if(list){
  const html=(state.apps||[]).map(a=>{const active=app&&app.id===a.id,waiting=Number(a.needs||0);return `<a class="sidebar-menu-button app-nav-link ${active?'active':''}" href="${esc(appsHref({appSlug:a.slug,logFilter:'all',platform:'all'}))}" ${active?'aria-current="page"':''}>${appMark(a,'tiny')}<span class="sidebar-menu-label">${esc(a.name)}</span>${waiting?`<span class="nav-count" title="${plural(waiting,'change')} need testing">${number(waiting)}</span>`:''}</a>`;}).join('');
  if(list.innerHTML!==html)list.innerHTML=html;
 }
}
function openFormDialog(title,html,focus){
 $('#feature-dialog').classList.add('wide');$('#feature-dialog-title').textContent=title;$('#feature-dialog-body').innerHTML=html;
 if(!$('#feature-dialog').open)$('#feature-dialog').showModal();$('#feature-dialog-body').querySelector(focus)?.focus();
}
$('#feature-dialog').addEventListener('close',()=>$('#feature-dialog').classList.remove('wide'));
function platformPicker(keys,checked,name='platforms'){
 if(!keys.length)return '';
 return `<fieldset class="platform-picker"><legend>Platforms <span class="muted">(leave all unticked for a general change)</span></legend>${keys.map(k=>`<label class="check-row"><input type="checkbox" name="${name}" value="${esc(k)}" ${checked.includes(k)?'checked':''}> ${esc(PLATFORMS[k]||k)}</label>`).join('')}</fieldset>`;
}
function openChangeForm(appId){
 const apps=state.apps||[];if(!apps.length){toast('Add an app first.',true);return;}
 const today=localDay(Date.now()),selected=appById(appId)||appBySlug(state.appSlug)||apps[0];
 const preset=state.platform!=='all'&&appKeys(selected).includes(state.platform)?[state.platform]:appKeys(selected);
 openFormDialog('Log a change',`<form id="change-form" class="form"><label>App<select name="app" required>${apps.map(a=>`<option value="${Number(a.id)}" ${Number(selected.id)===Number(a.id)?'selected':''}>${esc(a.name)}</option>`).join('')}</select></label><div id="change-platforms">${platformPicker(appKeys(selected),preset)}</div><label>Day<input name="day" type="date" required value="${today}" max="${today}"></label><label>What was implemented<input name="title" required maxlength="200" autocomplete="off" placeholder="e.g. Batch export of every frame"></label><label>Details <span class="muted">(optional)</span><textarea name="details" rows="4" maxlength="4000" placeholder="What changed, where to find it and how to test it"></textarea></label><label class="check-row"><input type="checkbox" name="needs" checked> Needs testing</label><p class="field-error" id="change-error" role="alert" hidden></p><div class="confirm-actions"><button class="button" type="button" data-close="feature-dialog">Cancel</button><button class="button primary" type="submit">Add to log</button></div></form>`,'[name="title"]');
 $('#change-form [name="app"]').addEventListener('change',e=>{const a=appById(e.target.value);$('#change-platforms').innerHTML=platformPicker(appKeys(a),appKeys(a));});
}
function openChangeEditor(id){
 const c=state.changes.find(x=>Number(x.id)===Number(id));if(!c)return;
 const origin=c.source==='git'?`Imported from <a class="text-link" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.repo)} · ${esc(String(c.sha).slice(0,7))}</a>. Deleting removes it from the log for good; it won’t be imported again.`:`Logged manually for ${esc(dayLabel(changeDay(c)))}.`;
 openFormDialog('Edit change',`<form id="edit-change-form" class="form" data-id="${Number(c.id)}"><label>What was implemented<input name="title" required maxlength="200" value="${esc(c.title)}"></label>${platformPicker(appKeys(appById(c.appId)),platformsOf(c))}<label>Details<textarea name="details" rows="6" maxlength="4000">${esc(c.details)}</textarea></label><label>Testing<select name="testing">${Object.entries(TESTING).map(([k,l])=>`<option value="${k}" ${c.testing===k?'selected':''}>${l}</option>`).join('')}</select></label><label>Testing notes <span class="muted">(optional)</span><textarea name="note" rows="3" maxlength="500" placeholder="What you checked, or what broke">${esc(c.note)}</textarea></label><p class="help">${origin}</p><p class="field-error" id="edit-change-error" role="alert" hidden></p><div class="confirm-actions"><button class="button danger push-left" type="button" data-delete-change="${Number(c.id)}">${icon('trash')} Delete</button><button class="button" type="button" data-close="feature-dialog">Cancel</button><button class="button primary" type="submit">Save</button></div></form>`,'[name="testing"]');
}
function openAppForm(id){
 const a=id?appById(id):null,devices=state.appPlatforms||['iPhone','iPad','Watch','Mac','Android','Windows','Linux','Web'];
 openFormDialog(a?`Edit ${a.name}`:'Add app',`<form id="app-form" class="form" data-id="${a?Number(a.id):''}"><label>Name<input name="name" required maxlength="60" autocomplete="off" value="${esc(a?.name||'')}"></label><fieldset class="platform-picker"><legend>Devices</legend>${devices.map(p=>`<label class="check-row"><input type="checkbox" name="platforms" value="${esc(p)}" ${a?.platforms.includes(p)?'checked':''}> ${esc(p)}</label>`).join('')}</fieldset><label>GitHub repositories <span class="muted">(one owner/name per line; commits are imported automatically)</span><textarea name="repos" rows="3" spellcheck="false" placeholder="owner/repository">${esc((a?.repos||[]).join('\n'))}</textarea></label><div class="form-pair"><label>App Store app ID <span class="muted">(the number in the App Store link)</span><input name="ascId" inputmode="numeric" maxlength="15" value="${esc(a?.ascId||'')}" placeholder="6770987720"></label><label>Google Play package<input name="playPackage" maxlength="150" spellcheck="false" value="${esc(a?.playPackage||'')}" placeholder="com.example.app"></label></div><label>Website<input name="website" type="url" placeholder="https://" value="${esc(a?.website||'')}"></label><label>App Store link<input name="appStore" type="url" placeholder="https://apps.apple.com/…" value="${esc(a?.appStore||'')}"></label><label>Google Play link<input name="playStore" type="url" placeholder="https://play.google.com/…" value="${esc(a?.playStore||'')}"></label><p class="field-error" id="app-error" role="alert" hidden></p><div class="confirm-actions">${a?`<button class="button danger push-left" type="button" data-delete-app="${Number(a.id)}">${icon('trash')} Delete app</button>`:''}<button class="button" type="button" data-close="feature-dialog">Cancel</button><button class="button primary" type="submit">${a?'Save app':'Add app'}</button></div></form>`,'[name="name"]');
}
async function submitForm(form,errorId,label,send){
 const button=form.querySelector('[type="submit"]'),error=$('#'+errorId);button.disabled=true;button.textContent='Saving…';error.hidden=true;
 try{await send(new FormData(form));$('#feature-dialog').close();await refreshApps();}
 catch(err){if(state.session?.authenticated){error.textContent=err.message;error.hidden=false;}}
 finally{button.disabled=false;button.textContent=label;}
}
document.addEventListener('submit',async e=>{
 const f=e.target;
 if(f.id==='change-form'){e.preventDefault();await submitForm(f,'change-error','Add to log',async d=>{await api('/api/changes',{method:'POST',body:{app:Number(d.get('app')),day:d.get('day'),title:d.get('title').trim(),details:d.get('details').trim(),platforms:d.getAll('platforms'),testing:d.get('needs')?'needs':'none'}});toast('Added to the log.');});}
 if(f.id==='edit-change-form'){e.preventDefault();await submitForm(f,'edit-change-error','Save',async d=>{await api(`/api/changes/${Number(f.dataset.id)}`,{method:'POST',body:{title:d.get('title').trim(),details:d.get('details').trim(),platforms:d.getAll('platforms'),testing:d.get('testing'),note:d.get('note').trim()}});toast('Change saved.');});}
 if(f.id==='app-form'){e.preventDefault();const id=f.dataset.id;await submitForm(f,'app-error',id?'Save app':'Add app',async d=>{
  const body={name:d.get('name').trim(),platforms:d.getAll('platforms'),repos:String(d.get('repos')).split(/[\s,]+/).map(r=>r.trim().replace(/^https:\/\/github\.com\//,'').replace(/\.git$/,'').replace(/\/$/,'')).filter(Boolean),ascId:d.get('ascId').trim(),playPackage:d.get('playPackage').trim(),website:d.get('website').trim(),appStore:d.get('appStore').trim(),playStore:d.get('playStore').trim()};
  if(!body.platforms.length)throw new Error('Choose at least one device.');
  const saved=await api(id?`/api/apps/${Number(id)}`:'/api/apps',{method:'POST',body});
  if(!id)location.hash=appsHref({appSlug:saved.slug,logFilter:'all',platform:'all'});toast(id?'App saved.':`${saved.name} added. Log its first change, or wait for commits to import.`);
 });}
});
document.addEventListener('change',async e=>{
 const select=e.target.closest?.('[data-testing]');if(!select)return;
 const id=Number(select.dataset.testing),c=state.changes.find(x=>Number(x.id)===id),previous=c?.testing;select.disabled=true;
 try{await api(`/api/changes/${id}`,{method:'POST',body:{testing:select.value}});if(c)c.testing=select.value;await refreshApps();toast(`Marked as ${TESTING[select.value].toLowerCase()}.`);}
 catch(error){if(state.session?.authenticated){if(previous)select.value=previous;toast(error.message,true);}}
 finally{const current=document.getElementById(`testing-${id}`);if(current)current.disabled=false;}
});
document.addEventListener('click',async e=>{
 const t=e.target.closest?.('button');if(!t||t.disabled||!state.session?.authenticated)return;
 try{
  if(t.dataset.platform){state.platform=state.platform===t.dataset.platform&&t.classList.contains('platform-card')?'all':t.dataset.platform;history.replaceState(null,'',appsHref());render();document.querySelector(`.platform-toggle [data-platform="${state.platform}"]`)?.focus();return;}
  if(t.dataset.logFilter){state.logFilter=t.dataset.logFilter;history.replaceState(null,'',appsHref());render();document.querySelector(`[data-log-filter="${state.logFilter}"]`)?.focus();return;}
  if(t.dataset.expand){const id=Number(t.dataset.expand),open=!expandedChanges.has(id);if(open)expandedChanges.add(id);else expandedChanges.delete(id);$(`#details-${id}`)?.classList.toggle('clamped',!open);t.setAttribute('aria-expanded',String(open));t.textContent=open?'Show less':'Show full message';return;}
  if(t.dataset.changeForm!==undefined){openChangeForm(t.dataset.changeForm);return;}
  if(t.dataset.appForm!==undefined){openAppForm(t.dataset.appForm);return;}
  if(t.dataset.editChange){openChangeEditor(t.dataset.editChange);return;}
  if(t.dataset.bulkDay){const ids=t.dataset.bulkIds.split(',').map(Number).filter(Boolean);confirmAction(`Mark ${plural(ids.length,'change')} as tested?`,`Everything still waiting for a test on ${dayLabel(t.dataset.bulkDay)} in this view is marked as tested.`,'Mark tested',async()=>{const result=await api('/api/changes/bulk',{method:'POST',body:{ids,testing:'passed'}});await refreshApps();toast(`${plural(result.updated,'change')} marked as tested.`);});return;}
  if(t.dataset.deleteChange){const id=Number(t.dataset.deleteChange);confirmAction('Delete this change?','It’s removed from the log. This can’t be undone.','Delete change',async()=>{await api(`/api/changes/${id}/delete`,{method:'POST'});$('#feature-dialog').close();await refreshApps();toast('Change deleted.');},true);return;}
  if(t.dataset.deleteApp){const a=appById(t.dataset.deleteApp);confirmAction(`Delete ${a?.name||'this app'}?`,'Its whole log, including release history, is deleted with it. This can’t be undone.','Delete app',async()=>{await api(`/api/apps/${Number(t.dataset.deleteApp)}/delete`,{method:'POST'});$('#feature-dialog').close();location.hash='apps';await refreshApps();toast('App deleted.');},true);return;}
 }catch(error){toast(error.message,true);t.disabled=false;}
});
// Theme: follow the system until the owner picks light or dark; the choice is applied before paint by theme.js.
const THEMES=['system','light','dark'],THEME_NAMES={system:'match system',light:'light',dark:'dark'};
function currentTheme(){const t=storageGet('localStorage','theme');return t==='light'||t==='dark'?t:'system';}
function applyTheme(theme){
 if(theme==='system')document.documentElement.removeAttribute('data-theme');else document.documentElement.setAttribute('data-theme',theme);
 storageSet('localStorage','theme',theme==='system'?null:theme);
 const next=THEMES[(THEMES.indexOf(theme)+1)%THEMES.length],button=$('#theme-toggle');
 if(button){button.innerHTML=icon(theme==='system'?'monitor':theme==='light'?'sun':'moon');button.setAttribute('aria-label',`Theme: ${THEME_NAMES[theme]}. Switch to ${THEME_NAMES[next]}`);button.title=`Theme: ${THEME_NAMES[theme]}`;}
}
$('#theme-toggle')?.addEventListener('click',()=>{const next=THEMES[(THEMES.indexOf(currentTheme())+1)%THEMES.length];applyTheme(next);toast(`Theme: ${THEME_NAMES[next]}.`);});
applyTheme(currentTheme());
