import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
const html=await readFile(new URL('../src/main/resources/web/index.html',import.meta.url),'utf8');
const script=await readFile(new URL('../src/main/resources/web/app.js',import.meta.url),'utf8');
const resource=(uuid,name,status,bot=false)=>({uuid,name,status,bot,type:'service',project:'main',environment:'production',url:'https://example.com',containers:[],canControl:true,dashboard:'https://coolify.example.com',meta:{display_name:'',note:'',favorite:0}});
const projects={groups:[{name:'main',uuid:'g'}],resources:[resource('bot','ligas-ranking-bot','running:healthy',true),resource('stopped','Legacy site','exited:unhealthy')],updatedAt:Date.now()};
const bot={stats:{chats:7,active7d:3,privateChats:7,groupChats:0,active1d:1,subscriptions:10,subscribedChats:4,playersFollowed:5,pendingClaims:1,pending:0,linkedChats:2},claims:[{id:1,userLabel:'Test user',playerName:'A Player',created:Date.now()}],feedback:[{id:1,userLabel:'<img src=x onerror=alert(1)>',text:'<script>alert(1)</script>',created:Date.now()}],dailyUsage:[],usage:[],popular:[],players:500,ready:true,version:'test'};
async function ready(w,selector){for(let i=0;i<100;i++){if(w.document.querySelector(selector))return;await new Promise(r=>setTimeout(r,10));}throw new Error(`Missing ${selector}`);}
function setup(hash='',signedIn=true,options={}){
 const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>{throw error;});
 const dom=new JSDOM(html,{virtualConsole,url:'https://admin.example.test/'+hash,runScripts:'outside-only'}),w=dom.window,calls=[];
 const control={handler:null};w.matchMedia=()=>({matches:!!options.mobile,addEventListener(){}});
 if(options.storage)for(const [k,v] of Object.entries(options.storage))w.sessionStorage.setItem(k,v);
 w.setInterval=()=>0;w.AbortSignal=AbortSignal;Object.defineProperty(w.crypto,'randomUUID',{value:randomUUID});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.fetch=async(path,options={})=>{calls.push({path,options});
  if(control.handler){const response=await control.handler(path,options);if(response!==undefined)return response;}
  let value=path==='/api/session'?{authenticated:signedIn,setupRequired:!signedIn,owner:'taras',csrf:'csrf'}:path.startsWith('/api/projects?')||path==='/api/projects'?structuredClone(projects):path==='/api/bot'?bot:path==='/api/audit'?{events:[]}:path.includes('/logs')?{logs:'<script>not executable</script>'}:{message:'Action accepted'};
  return new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}});
 };
 w.eval(script);return {w,dom,calls,control};
}
test('overview renders real resource state, and filtering finds stopped projects',async()=>{
 const {w,dom}=setup();try{
 await ready(w,'.stats');assert.match(w.document.querySelector('#main').textContent,/Workspace overview/);assert.match(w.document.querySelector('#main').textContent,/Legacy site/);
 w.location.hash='projects';await ready(w,'#search');const input=w.document.querySelector('#search');input.value='Legacy';input.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(w.document.querySelectorAll('.resource-row').length,1);assert.match(w.document.querySelector('.resource-row').textContent,/Stopped/);
 }finally{dom.window.close();}
});
test('project controls require confirmation and send csrf and an idempotency key',async()=>{
 const {w,dom,calls}=setup('#projects');try{
 await ready(w,'.resource-row');w.document.querySelector('[data-project="bot"]').click();await ready(w,'[data-control="restart"]');
 w.document.querySelector('[data-control="restart"]').click();assert.equal(calls.filter(c=>c.path.includes('/actions/')).length,0);assert.equal(w.document.querySelector('#confirm-dialog').open,true);
 w.document.querySelector('#confirm-yes').click();for(let i=0;i<30&&!calls.some(c=>c.path.includes('/actions/'));i++)await new Promise(r=>setTimeout(r,10));
 const call=calls.find(c=>c.path.includes('/actions/'));assert.equal(call.path,'/api/projects/bot/actions/restart');assert.equal(call.options.method,'POST');assert.equal(call.options.headers['X-CSRF-Token'],'csrf');assert.match(call.options.headers['X-Request-ID'],/^[a-f0-9-]{36}$/);
 for(let i=0;i<100&&(w.document.querySelector('#confirm-dialog').open||w.document.querySelector('#confirm-yes').disabled);i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(w.document.querySelector('#confirm-dialog').open,false);
 }finally{dom.window.close();}
});
test('bot feedback is escaped and claims have working review controls',async()=>{
 const {w,dom}=setup('#tennis');try{
 await ready(w,'[data-bot-tab="feedback"]');w.document.querySelector('[data-bot-tab="feedback"]').click();await ready(w,'.feedback-card');assert.equal(w.document.querySelector('.feedback-card img'),null);assert.equal(w.document.querySelector('.feedback-card script'),null);assert.match(w.document.querySelector('.feedback-card').textContent,/<script>alert/);
 w.document.querySelector('[data-bot-tab="claims"]').click();await ready(w,'[data-claim="1"]');assert.match(w.document.querySelector('#main').textContent,/A Player/);
 }finally{dom.window.close();}
});
test('single-use setup link is removed from the address and opens owner setup',async()=>{
 const {w,dom}=setup('#setup=private-setup-token',false);try{await ready(w,'#auth-form');assert.equal(w.location.hash,'');assert.match(w.document.querySelector('#auth').textContent,/Create owner account/);assert.equal(w.document.querySelector('input[name="password"]').minLength,14);}finally{dom.window.close();}
});

async function until(predicate,message='Condition did not settle') {
 for(let i=0;i<120;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw new Error(message);
}
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
function click(w,selector){const e=w.document.querySelector(selector);assert.ok(e,selector);e.click();}
function input(w,selector,value){const e=w.document.querySelector(selector);e.value=value;e.dispatchEvent(new w.Event('input',{bubbles:true}));}

test('project filters restore from URLs, clear together and search project notes',async()=>{
 const {w,dom,control}=setup('#projects?status=attention&q=Legacy&sort=name');try{
  await ready(w,'.resource-row');assert.equal(w.document.querySelectorAll('.resource-row').length,1);assert.match(w.document.querySelector('#filter-summary').textContent,/Legacy/);
  click(w,'#clear-filters');assert.equal(w.location.hash,'#projects?sort=name');assert.equal(w.document.querySelectorAll('.resource-row').length,2);assert.equal(w.document.activeElement.id,'search');
  control.handler=path=>{if(path.startsWith('/api/projects')){const value=structuredClone(projects);value.resources[0].meta.note='Renew the tournament domain';return response(value);}};
  click(w,'[data-refresh]');await until(()=>!w.document.querySelector('[data-refresh]').disabled);
  input(w,'#search','tournament');assert.equal(w.document.querySelectorAll('.resource-row').length,1);assert.match(w.location.hash,/q=tournament/);assert.match(w.document.querySelector('.resource-row').textContent,/Table Tennis Bot/);
  input(w,'#search','nothing matches');await ready(w,'[data-clear-filters]');assert.match(w.document.querySelector('#project-results').textContent,/No projects match/);click(w,'#project-results [data-clear-filters]');assert.equal(w.document.querySelectorAll('.resource-row').length,2);
 }finally{dom.window.close();}
});
test('overview status shortcuts and global keyboard search expose useful filters',async()=>{
 const {w,dom}=setup();try{
  await ready(w,'.overview-stats');click(w,'.overview-stats a[href="#projects?status=attention"]');await ready(w,'#status-filter');assert.equal(w.document.querySelector('#status-filter').value,'attention');assert.equal(w.document.querySelectorAll('.resource-row').length,1);
  w.location.hash='settings';await ready(w,'#password-form');w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}));await until(()=>w.document.activeElement.id==='search');assert.match(w.location.hash,/status=attention/);
 }finally{dom.window.close();}
});
test('unsaved project notes survive refreshes and cancelling the discard prompt',async()=>{
 const {w,dom,calls}=setup('#projects');try{
  await ready(w,'.resource-row');click(w,'[data-project="bot"]');await ready(w,'#meta-form');input(w,'#meta-form textarea','Remember to check the next ranking');assert.equal(w.document.querySelector('#save-status').textContent,'Unsaved changes');
  click(w,'[data-refresh]');await until(()=>!w.document.querySelector('[data-refresh]').disabled);assert.equal(w.document.querySelector('#meta-form textarea').value,'Remember to check the next ranking');
  click(w,'[data-close="project-dialog"]');assert.equal(w.document.querySelector('#project-dialog').open,true);assert.equal(w.document.querySelector('#confirm-dialog').open,true);assert.match(w.document.querySelector('#confirm-title').textContent,/Discard unsaved/);
  click(w,'#confirm-dialog [data-close]');assert.equal(w.document.querySelector('#project-dialog').open,true);assert.equal(w.document.querySelector('#meta-form textarea').value,'Remember to check the next ranking');assert.equal(calls.filter(c=>c.path.endsWith('/metadata')).length,0);
  click(w,'[data-close="project-dialog"]');click(w,'#confirm-yes');await until(()=>!w.document.querySelector('#confirm-dialog').open);assert.equal(w.document.querySelector('#project-dialog').open,false);
 }finally{dom.window.close();}
});
test('saving project notes has a durable saved state and does not prompt to discard',async()=>{
 const {w,dom,calls}=setup('#projects');try{
  await ready(w,'.resource-row');click(w,'[data-project="bot"]');input(w,'#meta-form textarea','A saved note');
  w.document.querySelector('#meta-form').dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}));await until(()=>w.document.querySelector('#save-status').textContent==='Changes saved');
  assert.equal(JSON.parse(calls.find(c=>c.path.endsWith('/metadata')).options.body).note,'A saved note');click(w,'[data-close="project-dialog"]');assert.equal(w.document.querySelector('#project-dialog').open,false);assert.equal(w.document.querySelector('#confirm-dialog').open,false);
 }finally{dom.window.close();}
});
test('quick logs load automatically, filter as text and ignore responses from a closed project',async()=>{
 const {w,dom,control}=setup('#projects');let resolveOld;try{
  await ready(w,'.resource-row');control.handler=path=>{if(path.includes('/bot/logs'))return new Promise(resolve=>resolveOld=resolve);if(path.includes('/stopped/logs'))return response({logs:'INFO ready\nERROR timeout\n<script>still text</script>'});};
  click(w,'[data-project="bot"][data-open-logs]');await until(()=>!!resolveOld);click(w,'[data-close="project-dialog"]');click(w,'[data-project="stopped"][data-open-logs]');await until(()=>w.document.querySelector('#logs').textContent.includes('ERROR timeout'));
  resolveOld(response({logs:'OLD PROJECT SECRET CONTEXT'}));await new Promise(r=>setTimeout(r,10));assert.doesNotMatch(w.document.querySelector('#logs').textContent,/OLD PROJECT/);assert.equal(w.document.querySelector('#logs script'),null);
  input(w,'#log-search','error');assert.equal(w.document.querySelector('#logs').textContent,'ERROR timeout');assert.equal(w.document.querySelector('#log-count').textContent,'1 of 3 lines');
  w.document.querySelector('[data-detail-tab="logs"]').dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));assert.equal(w.document.querySelector('[data-detail-panel="overview"]').hidden,false);
 }finally{dom.window.close();}
});
test('refresh failures retain projects and visibly mark stale information',async()=>{
 const {w,dom,control}=setup('#projects');try{
  await ready(w,'.resource-row');control.handler=path=>{if(path.startsWith('/api/projects'))return response({error:'Coolify unavailable'},502);};click(w,'[data-refresh]');await ready(w,'.sync-notice');
  assert.equal(w.document.querySelectorAll('.resource-row').length,2);assert.match(w.document.querySelector('.sync-notice').textContent,/last successful update/);assert.match(w.document.querySelector('#synced').textContent,/Sync failed/);
  control.handler=null;click(w,'.sync-notice [data-refresh]');await until(()=>!w.document.querySelector('.sync-notice'));assert.equal(w.document.querySelectorAll('.resource-row').length,2);
 }finally{dom.window.close();}
});
test('accepted actions retain project context even when the follow-up refresh fails',async()=>{
 const {w,dom,control,calls}=setup('#projects');try{
  await ready(w,'.resource-row');click(w,'[data-project="bot"]');control.handler=path=>{if(path.startsWith('/api/projects?'))return response({error:'Sync temporarily unavailable'},502);};
  click(w,'[data-control="restart"]');click(w,'#confirm-yes');await until(()=>!w.document.querySelector('#confirm-dialog').open);await ready(w,'.sync-notice');
  assert.equal(w.document.querySelector('#project-dialog').open,true);assert.match(w.document.querySelector('#action-notice').textContent,/Restart requested/);assert.equal(calls.filter(c=>c.path.includes('/actions/')).length,1);assert.equal(w.document.querySelector('#confirm-error').hidden,true);
 }finally{dom.window.close();}
});
test('uncertain action results remain visible and cannot be blindly resubmitted',async()=>{
 const {w,dom,control,calls}=setup('#projects');try{
  await ready(w,'.resource-row');click(w,'[data-project="bot"]');control.handler=path=>path.includes('/actions/')?response({error:'Unable to confirm the request'},502):undefined;
  click(w,'[data-control="restart"]');click(w,'#confirm-yes');await until(()=>!w.document.querySelector('#confirm-error').hidden);
  assert.equal(w.document.querySelector('#confirm-dialog').open,true);assert.equal(w.document.querySelector('#confirm-yes').hidden,true);assert.match(w.document.querySelector('#confirm-error').textContent,/Refresh/);assert.equal(calls.filter(c=>c.path.includes('/actions/')).length,1);
 }finally{dom.window.close();}
});
test('mobile navigation locks the background and closes with Escape and the backdrop',async()=>{
 const {w,dom}=setup('',true,{mobile:true});try{
  await ready(w,'.stats');click(w,'#menu');assert.equal(w.document.querySelector('#menu').getAttribute('aria-expanded'),'true');assert.equal(w.document.activeElement.id,'nav-close');assert.equal(w.document.querySelector('.main-wrap').inert,true);assert.equal(w.document.querySelector('#nav-backdrop').hidden,false);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(w.document.querySelector('#menu').getAttribute('aria-expanded'),'false');assert.equal(w.document.querySelector('.main-wrap').inert,false);assert.equal(w.document.activeElement.id,'menu');
  click(w,'#menu');click(w,'#nav-backdrop');assert.equal(w.document.querySelector('#sidebar').classList.contains('open'),false);assert.equal(w.document.querySelector('#sidebar').inert,true);
 }finally{dom.window.close();}
});
test('expired sessions close sensitive dialogs before showing the sign-in screen',async()=>{
 const {w,dom,control}=setup('#projects');try{
  await ready(w,'.resource-row');click(w,'[data-project="bot"]');control.handler=path=>path.startsWith('/api/projects')?response({error:'Please sign in'},401):undefined;
  click(w,'[data-refresh]');await until(()=>!w.document.querySelector('#auth').hidden);assert.equal(w.document.querySelector('#project-dialog').open,false);assert.equal(w.document.querySelector('#shell').hidden,true);assert.match(w.document.querySelector('#toast').textContent,/session expired/);
 }finally{dom.window.close();}
});
test('password visibility is reversible and setup links survive a same-tab reload',async()=>{
 const {w,dom}=setup('',false,{storage:{'owner-setup':'existing-setup-token'}});try{
  await ready(w,'#auth-form');assert.match(w.document.querySelector('#auth').textContent,/Create owner account/);
  const password=w.document.querySelector('input[name="password"]'),toggle=w.document.querySelector(`[data-password="${password.id}"]`);password.value='a private value';toggle.click();assert.equal(password.type,'text');assert.equal(toggle.getAttribute('aria-pressed'),'true');toggle.click();assert.equal(password.type,'password');assert.equal(password.value,'a private value');
 }finally{dom.window.close();}
});

test('stale bot data stays visible but decisions wait for a successful refresh',async()=>{
 const {w,dom,control}=setup('#tennis?tab=claims');try{
  await ready(w,'[data-claim]');control.handler=path=>path==='/api/bot'?response({error:'Bot temporarily unavailable'},502):undefined;click(w,'[data-refresh]');await until(()=>w.document.querySelector('[data-claim]').disabled);
  assert.match(w.document.querySelector('#main').textContent,/last available data/);assert.match(w.document.querySelector('#main').textContent,/A Player/);
  control.handler=null;click(w,'[data-refresh]');await until(()=>!w.document.querySelector('[data-claim]').disabled);
 }finally{dom.window.close();}
});
test('failed note saves keep the draft and a usable retry action',async()=>{
 const {w,dom,control}=setup('#projects');try{
  await ready(w,'.resource-row');click(w,'[data-project="bot"]');input(w,'#meta-form textarea','Keep this draft');control.handler=path=>path.endsWith('/metadata')?response({error:'Please try saving again'},502):undefined;
  w.document.querySelector('#meta-form').dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}));await until(()=>!w.document.querySelector('#meta-error').hidden);
  assert.equal(w.document.querySelector('#meta-form textarea').value,'Keep this draft');assert.equal(w.document.querySelector('#meta-form textarea').readOnly,false);assert.equal(w.document.querySelector('#meta-form [type="submit"]').disabled,false);
  click(w,'[data-close="project-dialog"]');assert.match(w.document.querySelector('#confirm-title').textContent,/Discard unsaved/);
 }finally{dom.window.close();}
});
