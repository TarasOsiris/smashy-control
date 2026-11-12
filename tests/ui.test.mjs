import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { JSDOM } from 'jsdom';
const html=await readFile(new URL('../src/main/resources/web/index.html',import.meta.url),'utf8');
const script=await readFile(new URL('../src/main/resources/web/app.js',import.meta.url),'utf8');
const resource=(uuid,name,status,bot=false)=>({uuid,name,status,bot,type:'service',project:'main',environment:'production',url:'https://example.com',containers:[],canControl:true,dashboard:'https://coolify.example.com',meta:{display_name:'',note:'',favorite:0}});
const projects={groups:[{name:'main',uuid:'g'}],resources:[resource('bot','ligas-ranking-bot','running:healthy',true),resource('stopped','Legacy site','exited:unhealthy')],updatedAt:Date.now()};
const bot={stats:{chats:7,active7d:3,privateChats:7,groupChats:0,active1d:1,subscriptions:10,subscribedChats:4,playersFollowed:5,pendingClaims:1,pending:0,linkedChats:2},claims:[{id:1,userLabel:'Test user',playerName:'A Player',created:Date.now()}],feedback:[{id:1,userLabel:'<img src=x onerror=alert(1)>',text:'<script>alert(1)</script>',created:Date.now()}],dailyUsage:[],usage:[],popular:[],players:500,ready:true,version:'test'};
async function ready(w,selector){for(let i=0;i<100;i++){if(w.document.querySelector(selector))return;await new Promise(r=>setTimeout(r,10));}throw new Error(`Missing ${selector}`);}
function setup(hash='',signedIn=true){
 const dom=new JSDOM(html,{url:'https://admin.example.test/'+hash,runScripts:'outside-only'}),w=dom.window,calls=[];
 w.setInterval=()=>0;w.AbortSignal=AbortSignal;Object.defineProperty(w.crypto,'randomUUID',{value:randomUUID});
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 w.fetch=async(path,options={})=>{calls.push({path,options});
  let value=path==='/api/session'?{authenticated:signedIn,setupRequired:!signedIn,owner:'taras',csrf:'csrf'}:path.startsWith('/api/projects?')||path==='/api/projects'?structuredClone(projects):path==='/api/bot'?bot:path==='/api/audit'?{events:[]}:path.includes('/logs')?{logs:'<script>not executable</script>'}:{message:'Action accepted'};
  return new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}});
 };
 w.eval(script);return {w,dom,calls};
}
test('overview renders real resource state, and filtering finds stopped projects',async()=>{
 const {w,dom}=setup();try{
 await ready(w,'.stats');assert.match(w.document.querySelector('#main').textContent,/A little clarity/);assert.match(w.document.querySelector('#main').textContent,/Legacy site/);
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
