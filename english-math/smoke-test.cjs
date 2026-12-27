/* Node smoke test for data, rendering handlers, progress and validation.
   Uses a minimal DOM stub, not a real browser; mobile/PWA/audio need manual testing. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const data=JSON.parse(fs.readFileSync(path.join(__dirname,'course.json'),'utf8'));
const source=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');
const storage=new Map(),fixed=new Map(),dynamic=new Map();
const make=(attrs={})=>({dataset:attrs,onclick:null,onchange:null,textContent:'',disabled:false,hidden:false,innerHTML:'',click(){this.onclick?.()}});
const app=make();
let html='';
Object.defineProperty(app,'innerHTML',{get(){return html},set(x){html=x;dynamic.clear()}});
function byId(q){
 if(q==='#app')return app;
 if(['#install','#version','#home'].includes(q)){if(!fixed.has(q))fixed.set(q,make());return fixed.get(q)}
 if(!html.includes('id="'+q.slice(1)+'"'))return null;
 if(!dynamic.has(q)){const tag=html.match(new RegExp('<[^>]*id="'+q.slice(1)+'"[^>]*>'))?.[0]||'';const el=make();el.disabled=/\bdisabled\b/.test(tag);dynamic.set(q,el)}
 return dynamic.get(q)
}
function queryAll(q){
 const prop=q.match(/^\[data-([\w-]+)\]$/)?.[1];if(!prop)return[];
 return [...html.matchAll(new RegExp('data-'+prop+'="([^"]*)"','g'))].map(m=>{const el=make({[prop]:m[1]});return el;})
}
app.querySelectorAll=queryAll;
const sandbox={console,document:{querySelector:byId},window:{addEventListener(){},scrollTo(){}},navigator:{},location:{protocol:'http:'},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},fetch:async()=>({ok:true,json:async()=>data}),confirm:()=>true,Date,JSON,Set,Map,Promise,setTimeout};
vm.createContext(sandbox);vm.runInContext(source,sandbox);
const evalIn=s=>vm.runInContext(s,sandbox);
(async()=>{
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(html,/English for/);
 assert.equal(evalIn('course.lessons.length'),7);
 assert.equal(evalIn('course.roadmap.length'),23);
 assert.equal(data.lessons.reduce((n,l)=>n+l.quiz.length,0),38);
 evalIn('startMini()');
 for(let i=0;i<5;i++){byId('#reveal').onclick();byId(i?'#know':'#again').onclick()}
 assert.match(html,/Мини-практика сохранена/);
 assert.equal(evalIn('state.days[nowDay()]'),'mini');
 for(const l of data.lessons){
  evalIn('startLesson('+l.id+')');
  while(byId('#reveal')){byId('#reveal').onclick();byId('#know').onclick()}
  byId('#next').onclick();byId('#next').onclick();byId('#next').onclick();
  assert.equal(byId('#next').disabled,true);
  if(l.id===1){evalIn('state.draft.listen=1; showListen(current())');assert.match(html,/Пока неверно/);byId('#retrylisten').onclick()}
  evalIn('state.draft.listen='+l.listening.answer+'; state.draft.listenPassed=true; showListen(current())');
  byId('#next').onclick();byId('#next').onclick();
  assert.equal(byId('#next').disabled,true);
  byId('#spokencb').onchange({target:{checked:true}});
  byId('#next').onclick();
  if(l.id===1){
   for(const q of l.quiz){evalIn('state.draft.quiz.push('+((q.a+1)%q.o.length)+'); state.draft.qIndex=state.draft.quiz.length-1; showQuiz(current())');byId('#next').onclick()}
   assert.match(html,/Ещё немного практики/);assert.equal(evalIn('Object.keys(state.completed).length'),0);byId('#resultmain').onclick()
  }
  for(const q of l.quiz){evalIn('state.draft.quiz.push('+q.a+'); state.draft.qIndex=state.draft.quiz.length-1; showQuiz(current())');byId('#next').onclick()}
  assert.match(html,/урок пройден/);byId('#resultmain').onclick();
 }
 assert.equal(evalIn('Object.keys(state.completed).length'),7);
 assert.equal(evalIn('state.days[nowDay()]'),'full');
 assert.equal(evalIn('Object.keys(clean(loadState()).completed).length'),7);
 assert.equal(evalIn('validate(storedCourse()).version'),1);
 assert.throws(()=>evalIn('validate({version:2,lessons:[],roadmap:[]})'));
 console.log('PASS: 7 lessons, 38 questions, failure/retry, speaking/listening gates, mini, progress, version validation');
})().catch(err=>{console.error(err);process.exitCode=1});
