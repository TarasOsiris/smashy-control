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
 const dom=new JSDOM(html,{virtualConsole,url:'https://admin.example.test/'+hash,runScripts:'outside-only'}),w=dom.window,calls=[],intervals=[];
 const existingOwner=!!options.existingOwner;const control={handler:options.handler||null};w.matchMedia=()=>({matches:!!options.mobile,addEventListener(){}});
 if(options.storage)for(const [k,v] of Object.entries(options.storage))w.sessionStorage.setItem(k,v);
 w.setInterval=fn=>intervals.push(fn);w.AbortSignal=AbortSignal;Object.defineProperty(w.crypto,'randomUUID',{value:randomUUID});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.fetch=async(path,options={})=>{calls.push({path,options});
  if(control.handler){const response=await control.handler(path,options);if(response!==undefined)return response;}
  let value=path==='/api/session'?{authenticated:signedIn,setupRequired:!signedIn&&!existingOwner,owner:'taras',csrf:'csrf'}:path.startsWith('/api/projects?')||path==='/api/projects'?structuredClone(projects):path==='/api/bot'?bot:path==='/api/audit'?{events:[]}:path.includes('/logs')?{logs:'<script>not executable</script>'}:{message:'Action accepted'};
  return new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}});
 };
 w.eval(script);return {w,dom,calls,control,intervals};
}
test('overview renders real resource state, and filtering finds stopped projects',async()=>{
 const {w,dom}=setup('#overview');try{
 await ready(w,'.stats');assert.match(w.document.querySelector('#main h1').textContent,/^Overview$/);assert.equal(w.document.querySelector('#crumb-root').textContent,'Infrastructure');assert.match(w.document.querySelector('#main').textContent,/Legacy site/);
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
 const {w,dom}=setup('#overview');try{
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
  assert.equal(w.document.querySelectorAll('.resource-row').length,2);assert.match(w.document.querySelector('.sync-notice').textContent,/last successful update/);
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
 const {w,dom}=setup('#overview',true,{mobile:true});try{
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

test('new operations, monitoring and backup pages load their real API contracts',async()=>{
 const {w,dom,control}=setup('#operations');try{
  await ready(w,'#feature-pane');control.handler=path=>path==='/api/operations'?response({operations:[{uuid:'bot',action:'restart',status:'healthy',detail:'Running after request',at:Date.now()}]}):path==='/api/monitoring'?response({metrics:[{at:Date.now(),cpu:12,memory:40,disk:38}],incidents:[],health:[],errors:[],alerts:true}):path==='/api/backups'?response({backups:[],hours:24,keep:30}):undefined;
  click(w,'[data-refresh]');await until(()=>w.document.querySelector('#feature-pane').textContent.includes('Running after request'));
  w.location.hash='monitoring';await ready(w,'.metric-chart');assert.equal(w.document.querySelectorAll('.metric-chart').length,3);
  w.location.hash='backups';await ready(w,'#backup-settings');assert.equal(w.document.querySelector('[name="keep"]').value,'30');assert.match(w.document.querySelector('#feature-pane').textContent,/AES-256-GCM/);
 }finally{dom.window.close();}
});
test('second factor is requested after the password and the login values remain available',async()=>{
 const {w,dom,control}=setup('',false,{existingOwner:true});try{
  await ready(w,'#auth-form');control.handler=path=>path==='/api/login'?response({error:'Enter your authenticator code',twoFactorRequired:true},401):undefined;
  input(w,'input[name="username"]','owner');input(w,'input[name="password"]','valid long password');w.document.querySelector('#auth-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>!w.document.querySelector('#login-code-wrapper').hidden);assert.equal(w.document.activeElement.id,'login-code');assert.equal(w.document.querySelector('input[name="password"]').value,'valid long password');
 }finally{dom.window.close();}
});
test('feedback replies require a review step before any message is sent',async()=>{
 const {w,dom,calls}=setup('#tennis?tab=feedback');try{
  await ready(w,'[data-feedback-reply]');click(w,'[data-feedback-reply]');input(w,'#feedback-reply-text','Thank you for the feedback');click(w,'[data-send-reply]');
  assert.equal(calls.filter(c=>c.path.includes('/reply')).length,0);assert.match(w.document.querySelector('#confirm-text').textContent,/Thank you/);click(w,'#confirm-yes');await until(()=>!w.document.querySelector('#confirm-dialog').open);
  assert.equal(calls.filter(c=>c.path==='/api/bot/feedback/1/reply').length,1);
 }finally{dom.window.close();}
});

test('late enrollment responses cannot restore secrets after logout',async()=>{
 const {w,dom,control}=setup('#settings');let finish;try{
  await ready(w,'#security-proof');control.handler=path=>path==='/api/security/enroll'?new Promise(resolve=>finish=resolve):undefined;
  input(w,'#security-proof input[name="password"]','valid long password');click(w,'[data-security-action="enroll"]');await until(()=>!!finish);
  click(w,'#logout');await until(()=>!w.document.querySelector('#auth').hidden);
  finish(response({secret:'DO-NOT-RETAIN-THIS-SECRET'}));await new Promise(resolve=>setTimeout(resolve,20));
  assert.doesNotMatch(w.document.body.textContent,/DO-NOT-RETAIN-THIS-SECRET/);
  input(w,'#auth-form input[name="username"]','owner');input(w,'#auth-form input[name="password"]','valid long password');w.document.querySelector('#auth-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await ready(w,'#security-proof');assert.doesNotMatch(w.document.body.textContent,/DO-NOT-RETAIN-THIS-SECRET/);
 }finally{dom.window.close();}
});
test('history participates in project keyboard navigation and module drafts survive polling',async()=>{
 const {w,dom,control,calls,intervals}=setup('#projects');try{
  await ready(w,'.resource-row');control.handler=path=>path.endsWith('/module')?response({module:{id:'website'},modules:[{id:'website',title:'Website'},{id:'service',title:'Service'}],operations:[]}):undefined;
  click(w,'[data-project="bot"]');await ready(w,'#module-type');assert.equal(w.document.querySelectorAll('[data-detail-tab="history"]').length,1);
  const select=w.document.querySelector('#module-type');select.value='service';select.dispatchEvent(new w.Event('change',{bubbles:true}));
  const before=calls.filter(c=>c.path.endsWith('/module')).length;Object.defineProperty(w.document,'hidden',{value:false});intervals.at(-1)();await until(()=>calls.filter(c=>c.path.endsWith('/module')).length>before);await new Promise(resolve=>setTimeout(resolve,10));assert.equal(w.document.querySelector('#module-type').value,'service');
  w.document.querySelector('[data-detail-tab="overview"]').dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true}));
  assert.equal(w.document.querySelector('#detail-history').hidden,false);assert.equal(w.document.activeElement.id,'detail-tab-history');
 }finally{dom.window.close();}
});


test('backups and account settings remain available when initial project discovery fails',async()=>{
 const {w,dom,control}=setup('#backups');try{
  control.handler=path=>path.startsWith('/api/projects')?response({error:'Coolify unavailable'},502):path==='/api/backups'?response({backups:[],hours:24,keep:30}):undefined;
  await ready(w,'#backup-settings');assert.match(w.document.querySelector('.sync-notice').textContent,/Coolify unavailable/);
  w.location.hash='settings';await ready(w,'#password-form');await ready(w,'#security-proof');
 }finally{dom.window.close();}
});

test('authenticator setup serializes requests and guides confirmation before replacing a key',async()=>{
 const {w,dom,control,calls}=setup('#settings');let finish;let enabled=false;try{
  control.handler=path=>path==='/api/security'?response({twoFactor:enabled,recoveryCodes:enabled?10:0,retryAfter:0}):path==='/api/security/enroll'?new Promise(resolve=>finish=resolve):path==='/api/security/confirm'?(enabled=true,response({codes:['TEST-RECOVERY-CODE']})):undefined;
  await ready(w,'#security-proof');input(w,'#security-proof input[name="password"]','valid long password');click(w,'[data-security-action="enroll"]');await until(()=>!!finish);
  assert.ok([...w.document.querySelectorAll('[data-security-action]')].every(button=>button.disabled));
  click(w,'[data-security-action="enroll"]');click(w,'[data-security-action="confirm"]');assert.equal(calls.filter(c=>c.path==='/api/security/enroll').length,1);
  finish(response({secret:'ISOLATED-TEST-KEY',expiresAt:Date.now()+600000}));await until(()=>!w.document.querySelector('[data-security-action="confirm"]').hidden&&!w.document.querySelector('[data-security-action="confirm"]').disabled);
  assert.match(w.document.querySelector('#security-status').textContent,/awaiting confirmation/);assert.equal(w.document.querySelector('[data-security-action="enroll"]').textContent,'Start over');
  click(w,'[data-security-action="enroll"]');assert.match(w.document.querySelector('#confirm-title').textContent,/Replace the authenticator key/);assert.equal(calls.filter(c=>c.path==='/api/security/enroll').length,1);click(w,'#confirm-dialog [data-close]');
  click(w,'[data-security-action="confirm"]');await until(()=>!w.document.querySelector('#security-error').hidden);assert.equal(calls.filter(c=>c.path==='/api/security/confirm').length,0);
  input(w,'#security-code','123 456');click(w,'[data-security-action="confirm"]');await until(()=>w.document.querySelector('#security-status').textContent.includes('enabled'));
  assert.equal(JSON.parse(calls.find(c=>c.path==='/api/security/confirm').options.body).code,'123456');assert.match(w.document.querySelector('#security-secrets').textContent,/TEST-RECOVERY-CODE/);assert.doesNotMatch(w.document.querySelector('#security-secrets').textContent,/ISOLATED-TEST-KEY/);
 }finally{dom.window.close();}
});
test('verification throttling shows retry countdown without spending more attempts',async()=>{
 const {w,dom,control,calls,intervals}=setup('#settings');let now=Date.now();let blocked=true;w.Date.now=()=>now;try{
  control.handler=path=>path==='/api/security'?response({twoFactor:false,recoveryCodes:0,retryAfter:0}):path==='/api/security/enroll'?(blocked?new Response(JSON.stringify({error:'Too many verification attempts. Try again in 1 minute.'}),{status:429,headers:{'Content-Type':'application/json','Retry-After':'60'}}):response({secret:'RETRY-TEST-KEY',expiresAt:now+600000})):undefined;
  await ready(w,'#security-proof');input(w,'#security-proof input[name="password"]','valid long password');click(w,'[data-security-action="enroll"]');await until(()=>!w.document.querySelector('#security-wait').hidden);
  assert.match(w.document.querySelector('#security-wait').textContent,/1:00/);assert.match(w.document.querySelector('#security-error').textContent,/Too many verification attempts/);
  click(w,'[data-security-action="enroll"]');click(w,'[data-security-action="codes"]');assert.equal(calls.filter(c=>c.path==='/api/security/enroll').length,1);assert.equal(calls.filter(c=>c.path==='/api/security/codes').length,0);
  now+=61000;blocked=false;intervals.find(fn=>fn.name==='updateSecurityControls')();assert.equal(w.document.querySelector('[data-security-action="enroll"]').disabled,false);
  click(w,'[data-security-action="enroll"]');await until(()=>w.document.querySelector('#security-secrets').textContent.includes('RETRY-TEST-KEY'));assert.equal(calls.filter(c=>c.path==='/api/security/enroll').length,2);
 }finally{dom.window.close();}
});

const appList={platforms:['iPhone','iPad','Watch','Mac','Android','Windows','Linux','Web'],apps:[
 {id:1,slug:'captions-bro',name:'Captions Bro',platforms:['iPhone','iPad','Mac','Android'],platformKeys:['ios','mac','android'],repos:['TarasOsiris/caption-bro'],website:'https://captionsbro.app/',appStore:'',playStore:'',ascId:'6770987720',playPackage:'com.smashyapps.captionsbro',icon:'data:image/png;base64,iVBORw0KGgo=',iconAt:1,created:1,total:3,needs:2,failed:0,lastAt:Date.now()},
 {id:2,slug:'screenshot-bro-win',name:'Screenshot Bro Windows',platforms:['Windows'],platformKeys:['windows'],repos:[],website:'',appStore:'',playStore:'',ascId:'',playPackage:'',created:1,total:1,needs:0,failed:1,lastAt:Date.now()-86400000*3}]};
const longDetails=Array.from({length:8},(_,i)=>`Line ${i+1} of the full commit message`).join('\n');
const changeList=()=>({changes:[
 {id:11,appId:1,day:null,at:Date.now(),title:'<img src=x onerror=alert(1)> Karaoke highlighting',details:longDetails,platforms:'ios',author:'TarasOsiris',coauthors:'Claude Opus 5.5',source:'git',repo:'TarasOsiris/caption-bro',sha:'a'.repeat(40),url:'https://github.com/TarasOsiris/caption-bro/commit/'+'a'.repeat(40),marked:false,markedAt:null},
 {id:14,appId:1,day:null,at:Date.now()-1000,title:'Android playhead fix',type:'fix',details:'',platforms:'android',source:'git',repo:'TarasOsiris/captions-bro-android',sha:'b'.repeat(40),url:'https://github.com/x/y',marked:false,markedAt:null},
 {id:12,appId:1,day:'2026-01-05',at:Date.now(),title:'Old passed change',details:'',platforms:'mac',source:'manual',repo:'',sha:null,url:'',marked:true,markedAt:Date.now()},
 {id:15,appId:1,day:'2026-01-05',at:Date.now(),title:'Store keywords for 1.12',type:'aso',details:'',platforms:'ios',source:'git',repo:'TarasOsiris/caption-bro',sha:'c'.repeat(40),url:'https://github.com/x/y',marked:false,markedAt:null,minor:true},
 {id:16,appId:1,day:'2026-01-05',at:Date.now()-5000,title:'Route searches to the product page',type:'aso',details:'',platforms:'ios',source:'git',repo:'TarasOsiris/caption-bro',sha:'d'.repeat(40),url:'https://github.com/x/y',marked:false,markedAt:null,minor:true},
 {id:13,appId:2,day:'2026-01-04',at:Date.now(),title:'Export crashes',details:'',platforms:'windows',source:'manual',repo:'',sha:null,url:'',marked:false,markedAt:null}]});
const releaseList=()=>({releases:[
 {id:1,appId:1,platform:'ios',store:'app_store',track:'App Store',version:'1.11',build:'',status:'READY_FOR_DISTRIBUTION',url:'',created:Date.now()-5*86400000,updated:Date.now()},
 {id:2,appId:1,platform:'ios',store:'app_store',track:'App Store',version:'1.12',build:'',status:'WAITING_FOR_REVIEW',url:'https://appstoreconnect.apple.com/apps/6770987720/distribution',created:Date.now()-3600000,updated:Date.now()},
 {id:3,appId:1,platform:'android',store:'play',track:'production',version:'0.1.18',build:'27',status:'completed',url:'',created:Date.now()-2*86400000,updated:Date.now()}],
 events:[{id:21,releaseId:2,at:Date.now()-60000,status:'WAITING_FOR_REVIEW',first:0,dated:1,appId:1,platform:'ios',store:'app_store',track:'App Store',version:'1.12',build:'',url:'https://appstoreconnect.apple.com/apps/6770987720/distribution'},
  {id:22,releaseId:3,at:Date.now()-2*86400000,status:'completed',first:1,dated:0,appId:1,platform:'android',store:'play',track:'production',version:'0.1.18',build:'27',url:''}]});
function withApps(control){control.handler=path=>{if(path==='/api/apps')return response({...structuredClone(appList),imports:{commits:Date.now(),releases:Date.now()-3*3600000,purchases:Date.now()}});if(path.startsWith('/api/changes?'))return response(changeList());if(path.startsWith('/api/releases'))return response(releaseList());if(path.startsWith('/api/purchases'))return response({purchases:[{appId:1,day:new Date().toISOString().slice(0,10),currency:'USD',revenue:50.94,transactions:6,subscriptions:2,trials:1,refunds:0,expired:1,cancellations:3,incomplete:1},{appId:2,day:'2026-01-04',currency:'USD',revenue:0,transactions:0,subscriptions:0,trials:0,refunds:0,incomplete:0}]});if(path==='/api/changes'||path.startsWith('/api/changes/'))return response({id:99,ok:true,updated:1});};}
test('apps dashboard is the home page with store icons, live versions and an escaped log separated by platform',async()=>{
 const {w,dom,control}=setup('');withApps(control);try{
  await ready(w,'.app-card');assert.equal(w.document.querySelector('#crumb-root').textContent,'Apps');
  assert.equal(w.document.querySelectorAll('#apps-nav .app-nav-link').length,2);assert.equal(w.document.querySelector('.app-card .app-icon img').getAttribute('src'),'data:image/png;base64,iVBORw0KGgo=');assert.ok(w.document.querySelector('#apps-nav .app-icon-fallback'));assert.equal(w.document.querySelectorAll('.app-card').length,2);
  assert.equal(w.document.querySelector('#apps-count,#apps-nav .nav-count'),null);
  assert.match(w.document.querySelector('.app-card .live-versions').textContent,/iOS 1\.11.*Android 0\.1\.18/);
  assert.equal(w.document.querySelector('.change-list img[src="x"]'),null);assert.match(w.document.querySelector('.change-list').textContent,/<img src=x/);
  assert.match(w.document.querySelector('.panel-note.error').textContent,/No new store releases since 3h ago/);assert.doesNotMatch(w.document.querySelector('.panel-note.error').textContent,/commits|purchases/);
  assert.match(w.document.querySelector('.day-head h3').textContent,/^Today/);assert.match(w.document.querySelector('.app-group-head').textContent,/Captions Bro/);assert.equal(w.document.querySelector('.app-group .change-row .app-tag'),null);assert.equal(w.document.querySelector('[data-bulk-day],[data-log-filter="needs"],.test-toggle'),null);
  assert.match(w.document.querySelector('.release-row').textContent,/App Store1\.12Waiting for reviewiOS/);
  assert.match(w.document.querySelector('.release-hero').textContent,/0\.1\.18 \(27\) released/);
  const fix=[...w.document.querySelectorAll('.change-row')].find(r=>/Android playhead fix/.test(r.textContent));assert.equal(fix.querySelector('.type-chip').textContent,'Fix');const first=w.document.querySelector('[data-mark]').closest('.change-row');assert.equal(first.querySelectorAll('.author').length,2);assert.match(first.textContent,/TarasOsiris.*Claude Opus 5\.5/);assert.equal(w.document.querySelector('.app-card-stats,.day-head .counts,.app-group-head .counts'),null);assert.equal(w.document.querySelector('[data-page="activity"]'),null);
  click(w,'.platform-toggle [data-platform="android"]');assert.equal(w.location.hash,'#apps?platform=android');
  assert.equal(w.document.querySelectorAll('.app-card').length,1);assert.deepEqual([...w.document.querySelectorAll('.change-row strong')].map(e=>e.textContent),['Android playhead fix']);assert.equal(w.document.querySelectorAll('.release-hero').length,1);
  click(w,'.platform-toggle [data-platform="all"]');click(w,'[data-log-filter="releases"]');assert.equal(w.document.querySelectorAll('.change-row').length,1);assert.equal(w.document.querySelectorAll('.release-row').length,1);assert.equal(w.document.querySelectorAll('.release-hero').length,1);
 }finally{dom.window.close();}
});
test('app pages show per-platform release status and full messages, and marks are sent with csrf',async()=>{
 const {w,dom,control,calls}=setup('#apps?app=captions-bro');withApps(control);try{
  await ready(w,'.platform-card');assert.equal(w.document.querySelector('#crumb-root').textContent,'Apps');assert.equal(w.document.querySelector('#crumb').textContent,'Captions Bro');assert.ok(w.document.querySelector('#apps-nav .app-nav-link.active'));
  assert.equal(w.document.querySelectorAll('.platform-card').length,3);const ios=w.document.querySelector('.platform-card[data-platform="ios"]').textContent;
  assert.match(ios,/Live1\.11/);assert.match(ios,/Next1\.12 Waiting for review/);assert.equal(w.document.querySelector('.platform-card .counts'),null);
  assert.equal(w.document.querySelector('#details-11').hidden,true);click(w,'[data-expand="11"]');assert.equal(w.document.querySelector('#details-11').hidden,false);assert.match(w.document.querySelector('#details-11').textContent,/Line 8/);
  click(w,'.platform-card[data-platform="mac"]');assert.match(w.location.hash,/platform=mac/);assert.match(w.document.querySelector('#main').textContent,/Old passed change/);assert.equal(w.document.querySelectorAll('.change-row').length,1);
  click(w,'.platform-toggle [data-platform="all"]');
  click(w,'[data-mark="11"]');
  await until(()=>calls.some(c=>c.path==='/api/changes/11'));const call=calls.find(c=>c.path==='/api/changes/11');
  assert.equal(call.options.method,'POST');assert.equal(call.options.headers['X-CSRF-Token'],'csrf');assert.deepEqual(JSON.parse(call.options.body),{marked:true});
  await until(()=>!w.document.querySelector('[data-mark="11"]')?.disabled);
 }finally{dom.window.close();}
});
test('every change can be marked, and minor changes collapse per type',async()=>{
 const {w,dom,control,calls}=setup('#apps?app=captions-bro');withApps(control);try{
  await ready(w,'[data-mark="11"]');assert.equal(w.document.querySelector('[data-change-form],[data-edit-change],.testing-select,.test-toggle'),null);
  const aso=[...w.document.querySelectorAll('.change-row')].find(r=>/Store keywords/.test(r.textContent));assert.ok(aso.querySelector('[data-mark="15"]'));
  const marked=w.document.querySelector('[data-mark="12"]');assert.equal(marked.getAttribute('aria-pressed'),'true');assert.ok(marked.closest('.change-row').classList.contains('marked'));
  const group=w.document.querySelector('.change-group');assert.match(group.querySelector('.change-group-head').textContent,/ASO2 changes/);assert.equal(group.querySelector('.change-group-body').hidden,true);assert.equal(group.querySelectorAll('.change-row').length,2);
  click(w,'.change-group-head');assert.equal(group.querySelector('.change-group-body').hidden,false);assert.equal(w.document.querySelector('.change-group-head').getAttribute('aria-expanded'),'true');
  click(w,'[data-mark="12"]');await until(()=>calls.some(c=>c.path==='/api/changes/12'&&c.options.method==='POST'));
  assert.deepEqual(JSON.parse(calls.find(c=>c.path==='/api/changes/12').options.body),{marked:false});
  await until(()=>!w.document.querySelector('[data-mark="12"]')?.disabled);
 }finally{dom.window.close();}
});
test('daily purchases appear per app, have their own view and only under all platforms',async()=>{
 const {w,dom,control}=setup('#apps?app=captions-bro');withApps(control);try{
  await ready(w,'.purchases-row');const row=w.document.querySelector('.purchases-row');
  assert.match(row.textContent,/Purchases\$50\.94.*6 purchases.*2 new subscriptions.*1 trial.*3 cancellations.*1 expired.*so far/);assert.doesNotMatch(row.textContent,/refund/);
  assert.equal(row,w.document.querySelector('.change-list .change-row'));
  click(w,'[data-log-filter="purchases"]');assert.match(w.location.hash,/show=purchases/);assert.equal(w.document.querySelectorAll('.change-row').length,1);
  click(w,'.platform-toggle [data-platform="ios"]');assert.equal(w.document.querySelector('.purchases-row'),null);assert.match(w.document.querySelector('#main').textContent,/Purchases cover all platforms/);
 }finally{dom.window.close();}
});
test('members only see the app log and never load Coolify or bot data',async()=>{
 const fake={};withApps(fake);
 const {w,dom,calls}=setup('#overview',true,{handler:path=>path==='/api/session'?response({authenticated:true,setupRequired:false,owner:'partner@example.com',role:'apps',csrf:'csrf'}):fake.handler(path)});
 try{
  await ready(w,'.app-card');assert.equal(w.document.body.dataset.role,'member');assert.match(w.location.hash,/^$|#overview/);assert.equal(w.document.querySelector('#crumb-root').textContent,'Apps');
  assert.equal(calls.some(c=>c.path.startsWith('/api/projects')||c.path==='/api/bot'),false);
  assert.equal(w.document.querySelector('[data-app-form]'),null);assert.ok(w.document.querySelector('nav[aria-label="Infrastructure"]').classList.contains('owner-only'));
  w.location.hash='settings';await new Promise(r=>setTimeout(r,20));assert.equal(w.document.querySelector('#crumb-root').textContent,'Apps');
 }finally{dom.window.close();}
});
test('an invite link leaves the address bar and lets the member choose a password',async()=>{
 const {w,dom,calls}=setup('#invite=private-invite-token',false,{existingOwner:true});try{
  await ready(w,'#invite-form');assert.equal(w.location.hash,'');
  const f=w.document.querySelector('#invite-form');f.elements.password.value='partner long password';f.elements.confirm.value='partner long password';
  f.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>calls.some(c=>c.path==='/api/invite'));assert.deepEqual(JSON.parse(calls.find(c=>c.path==='/api/invite').options.body),{token:'private-invite-token',password:'partner long password'});
  await new Promise(r=>setTimeout(r,30));
 }finally{dom.window.close();}
});
test('theme switch cycles system, light and dark and remembers the choice',async()=>{
 const {w,dom,control}=setup('#apps');withApps(control);try{
  await ready(w,'.app-card');const root=w.document.documentElement;assert.equal(root.getAttribute('data-theme'),null);assert.match(w.document.querySelector('#theme-toggle').getAttribute('aria-label'),/match system\. Switch to light/);
  click(w,'#theme-toggle');assert.equal(root.getAttribute('data-theme'),'light');assert.equal(w.localStorage.getItem('theme'),'light');
  click(w,'#theme-toggle');assert.equal(root.getAttribute('data-theme'),'dark');assert.equal(w.localStorage.getItem('theme'),'dark');
  click(w,'#theme-toggle');assert.equal(root.getAttribute('data-theme'),null);assert.equal(w.localStorage.getItem('theme'),null);
 }finally{dom.window.close();}
});
