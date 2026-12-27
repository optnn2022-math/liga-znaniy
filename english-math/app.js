'use strict';
const app=document.querySelector('#app');
const KEY='liga-english-math-progress-v1';
const CONTENT_KEY='liga-english-math-validated-content-v1';
const stages=[['Разогрев и повторение',4],['Слова и фразы',5],['Грамматика',4],['Понимание на слух',5],['Математический английский',5],['Говорим вслух',5],['Контроль',2]];
let course, state, view='home', installPrompt=null, mini=null, recorder=null, recordingStream=null, recordingURL=null;
const blank=()=>({completed:{},cards:{},days:{},draft:null});
const nowDay=()=>{let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const addDays=n=>{let d=new Date();d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keyFor=w=>w[0].toLowerCase().trim();
const isDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
function loadState(){try{return JSON.parse(localStorage.getItem(KEY)||'null')||blank()}catch{return blank()}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));return true}catch{return false}}
function allWords(){return [...new Map(course.lessons.flatMap(l=>l.words.concat(l.math)).map(w=>[keyFor(w),w])).values()]}
function clean(raw){
 const s=blank(), ids=new Set(course.lessons.map(l=>l.id)), words=new Set(allWords().map(keyFor));
 if(raw&&typeof raw==='object'){
 for(const [k,v] of Object.entries(raw.completed||{})){if(ids.has(+k)&&v&&Number.isFinite(v.score)&&v.score>=80&&v.score<=100&&isDate(v.date))s.completed[k]={score:v.score,date:v.date}}
 for(const [k,v] of Object.entries(raw.cards||{})){if(words.has(k)&&v&&isDate(v.due)&&Number.isInteger(v.level)&&v.level>=0&&v.level<=4)s.cards[k]={due:v.due,level:v.level}}
 for(const [k,v] of Object.entries(raw.days||{})){if(isDate(k)&&['full','mini'].includes(v))s.days[k]=v}
 let d=raw.draft,l=d&&course.lessons.find(x=>x.id===d.id);
 if(l&&Number.isInteger(d.step)&&d.step>=0&&d.step<7){
 const quiz=Array.isArray(d.quiz)?d.quiz.slice(0,l.quiz.length).map((a,i)=>Number.isInteger(a)&&a>=0&&a<l.quiz[i].o.length?a:null):[];
 const reviewed=Array.isArray(d.reviewed)?d.reviewed.filter(x=>words.has(x)):[];
 s.draft={id:l.id,step:d.step,quiz,reviewed,listen:Number.isInteger(d.listen)&&d.listen>=0&&d.listen<l.listening.options.length?d.listen:null,listenPassed:d.listenPassed===true,spoken:d.spoken===true,createdDuringReview:Array.isArray(d.createdDuringReview)?d.createdDuringReview.filter(x=>words.has(x)):[]};
 }
 }
 return s
}
const current=()=>course.lessons.find(l=>l.id===state.draft?.id);
function streak(){
 let count=0, offset=state.days[nowDay()]?0:-1;
 while(state.days[addDays(offset)]&&count<3660){count++;offset--}
 return count
}
function dueWords(){return allWords().filter(w=>{const c=state.cards[keyFor(w)];return c&&c.due<=nowDay()})}
function markCard(w,known){
 const k=keyFor(w),old=state.cards[k]||{level:0};
 const level=known?Math.min(4,old.level+1):0,days=[1,1,3,7,14][level];
 state.cards[k]={level,due:addDays(days)};save();
}
function registerWords(list){for(const w of list){const k=keyFor(w);if(!state.cards[k])state.cards[k]={level:0,due:addDays(1)}}save()}
function markDay(type){if(state.days[nowDay()]!=='full')state.days[nowDay()]=type;save()}
function button(t,cls,id,extra=''){return '<button type="button" class="'+cls+'" id="'+id+'" '+extra+'>'+esc(t)+'</button>'}
function wordRows(arr){return '<div class="word-list">'+arr.map((w,i)=>'<div class="word"><button type="button" class="audio" data-say="'+esc(w[0])+'" aria-label="Прослушать: '+esc(w[0])+'">▶</button><div><strong lang="en">'+esc(w[0])+'</strong><small>'+esc(w[1])+'</small></div></div>').join('')+'</div>'}
function bindAudio(){app.querySelectorAll('[data-say]').forEach(b=>b.onclick=()=>speak(b.dataset.say))}
function speak(str){
 if(!('speechSynthesis' in window)){setStatus('Озвучка не поддерживается этим браузером. Прочитайте текст вслух.');return}
 try{
 window.speechSynthesis.cancel();let u=new SpeechSynthesisUtterance(str.replaceAll('[your name]','your name').replaceAll('…',''));
 u.lang='en-GB';u.rate=.83;
 const voices=speechSynthesis.getVoices();const v=voices.find(x=>x.lang.toLowerCase()==='en-gb'&&x.localService)||voices.find(x=>x.lang.toLowerCase()==='en-gb')||voices.find(x=>x.lang.toLowerCase().startsWith('en'));
 if(v){u.voice=v;u.lang=v.lang}
 u.onerror=()=>setStatus('Не удалось воспроизвести. Проверьте английские голоса и звук на устройстве.');
 speechSynthesis.speak(u)
 }catch{setStatus('Озвучка сейчас недоступна.')}
}
function setStatus(s){const el=document.querySelector('#media-status');if(el)el.textContent=s}
function stopMedia(){
 if(recorder&&recorder.state==='recording'){try{recorder.stop()}catch{}}
 recordingStream?.getTracks().forEach(t=>t.stop());recordingStream=null;
 if(recordingURL){URL.revokeObjectURL(recordingURL);recordingURL=null}
 if('speechSynthesis' in window)window.speechSynthesis.cancel();
}
function scrollTop(){window.scrollTo({top:0,behavior:'instant'})}
function home(){
 stopMedia();view='home';const n=Object.keys(state.completed).length;
 const next=course.lessons.find(l=>!state.completed[l.id]), draft=current();
 const mainLabel=draft?'Продолжить урок '+draft.id:next?'Начать урок '+next.id:'Повторить урок 1';
 const tiles=course.lessons.map(l=>'<button type="button" class="lesson-tile" data-lesson="'+l.id+'"><span class="day '+(state.completed[l.id]?'done':'')+'">'+(state.completed[l.id]?'✓':String(l.id).padStart(2,'0'))+'</span><span><strong>'+esc(l.ru)+'</strong><small>'+esc(l.title)+' · '+(state.completed[l.id]?'пройден · '+state.completed[l.id].score+'%':'30 мин')+'</small></span><span class="arrow">›</span></button>').join('');
 const roadmap=(course.roadmap||[]).filter(r=>!course.lessons.some(l=>l.id===r[0])).map(r=>'<div class="lesson-tile"><span class="day">'+r[0]+'</span><span><strong>'+esc(r[1])+'</strong><small>План · ещё не опубликован</small></span></div>').join('');
 app.innerHTML='<section class="hero"><div><div class="eyebrow">Практический английский</div><h1>English for<br>Math Teachers</h1><p>Разговорная речь и язык математики — с нуля, по 30 минут. Одна конкретная цель на каждый день.</p><div class="hero-actions">'+button(mainLabel,'action','start')+button('Сегодня только 5 минут','secondary','mini')+'</div></div><div class="hero-aside"><strong>'+n+'/'+course.lessons.length+'</strong><small>Опубликованных уроков пройдено</small><div class="bar"><span style="width:'+Math.round(n/course.lessons.length*100)+'%"></span></div><small>Стартовый маршрут: 30 занятий</small></div></section><div class="stats"><div class="stat"><b>'+streak()+'</b><small>дней подряд</small></div><div class="stat"><b>'+dueWords().length+'</b><small>фраз к повторению</small></div><div class="stat"><b>'+Object.keys(state.cards).length+'</b><small>фраз в словаре</small></div></div><div class="section-head"><h2>Первые уроки</h2><span class="muted">30 мин</span></div><div class="lesson-list">'+tiles+'</div><details class="roadmap"><summary>План следующих занятий ('+(course.roadmap||[]).filter(r=>!course.lessons.some(l=>l.id===r[0])).length+')</summary><div class="lesson-list">'+roadmap+'</div></details><div class="settings">'+button('Проверить обновления','small-link','update')+button('Экспорт прогресса','small-link','export')+button('Импорт прогресса','small-link','import')+'<input id="importfile" class="sr-only" type="file" accept="application/json,.json"><span id="media-status" role="status" class="notice"></span></div><p class="notice">Данные сохраняются на этом устройстве. Мини-занятие поддерживает регулярность, но не заменяет контроль урока. Для установки на телефон используйте кнопку «Установить» или меню браузера → «Добавить на главный экран».</p>';
 document.querySelector('#start').onclick=()=>draft?showLesson():startLesson((next||course.lessons[0]).id);
 document.querySelector('#mini').onclick=startMini;
 app.querySelectorAll('[data-lesson]').forEach(b=>b.onclick=()=>startLesson(+b.dataset.lesson));
 document.querySelector('#update').onclick=async()=>{setStatus('Проверяем…');try{let fresh=await getCourse();if(fresh.version>course.version){course=fresh;state=clean(state);save();setVersion();home();setStatus('Новые материалы загружены.')}else setStatus('Доступна актуальная версия курса.')}catch{setStatus('Нет соединения. Сохранённые уроки доступны.')}};
 document.querySelector('#export').onclick=()=>{const blob=new Blob([JSON.stringify({kind:'liga-english-math',progress:state},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='math-english-progress.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 const input=document.querySelector('#importfile');document.querySelector('#import').onclick=()=>input.click();input.onchange=async()=>{try{let f=input.files[0];if(!f||f.size>1000000)throw Error();let data=JSON.parse(await f.text());if(data.kind!=='liga-english-math'||!data.progress||typeof data.progress!=='object')throw Error();if(!confirm('Заменить текущий прогресс данными из этой копии?'))return;state=clean(data.progress);save();home();setStatus('Прогресс восстановлен.')}catch{setStatus('Не удалось прочитать резервную копию.')}};
 scrollTop()
}
function startLesson(id){
 if(state.draft?.id!==id){
 if(state.draft&&!confirm('Начать другой урок? Незавершённый текущий урок будет начат заново при возвращении. Пройденные уроки и словарь сохранятся.'))return;
 state.draft={id,step:0,quiz:[],reviewed:[],listen:null,listenPassed:false,spoken:false,createdDuringReview:[]};save()
 }
 showLesson()
}
function go(step){stopMedia();state.draft.step=step;save();showLesson()}
function shell(l,body,canNext=true,nextLabel='Далее →',action=null){
 const d=state.draft,s=d.step;
 app.innerHTML='<div class="lesson-shell"><div class="heading-row"><div><div class="label">Урок '+l.id+' · шаг '+(s+1)+' из 7</div><h1>'+esc(l.ru)+'</h1><p class="muted">'+esc(l.goal)+'</p></div><span class="time-tag">≈ '+stages[s][1]+' мин</span></div><div class="stepbar" aria-label="Этап '+(s+1)+' из 7">'+stages.map((_,i)=>'<i class="'+(i<s?'past':i===s?'current':'')+'"></i>').join('')+'</div><section class="panel"><div class="label">'+esc(stages[s][0])+'</div>'+body+'<div id="media-status" class="notice" role="status"></div></section><div class="steps-footer">'+button(s===0?'← К урокам':'← Назад','secondary','back')+(s<6||action?button(nextLabel,'action','next',canNext?'':'disabled'):'')+'</div></div>';
 document.querySelector('#back').onclick=()=>s===0?home():go(s-1);
 const next=document.querySelector('#next');if(next)next.onclick=action||(()=>go(s+1));
 bindAudio();scrollTop()
}
function flashHTML(w,revealed){return '<div class="flash"><small>Вспомните перевод, затем откройте ответ</small><h2 lang="en">'+esc(w[0])+'</h2>'+(revealed?'<p>'+esc(w[1])+'</p>':'')+'</div><div class="speaker-row">'+button('▶ Слушать','secondary','flashsay')+(revealed?'':button('Показать перевод','secondary','reveal'))+'</div>'+(revealed?'<div class="review-actions">'+button('Повторить','secondary','again')+button('Знаю','action','know')+'</div>':'')}
function showReview(l,revealed=false){
 const d=state.draft;let queue=dueWords().filter(w=>!d.reviewed.includes(keyFor(w))&&!d.createdDuringReview.includes(keyFor(w))).slice(0,Math.max(0,4-d.reviewed.length));
 const prompts='<h2>Вспомните без подсказки</h2><ul class="checklist">'+l.review.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
 const w=queue[0];
 shell(l,prompts+(w?'<p class="muted">Карточка '+(d.reviewed.length+1)+' · до 4 за урок</p>'+flashHTML(w,revealed):'<div class="hint">Произнесите ответы вслух и переходите к новым фразам. '+(d.reviewed.length?'Карточки повторены: '+d.reviewed.length+'.':'Сегодня нет обязательных карточек.')+'</div>'),!w);
 if(w){document.querySelector('#flashsay').onclick=()=>speak(w[0]);if(!revealed)document.querySelector('#reveal').onclick=()=>showReview(l,true);else{
 const finish=known=>{markCard(w,known);d.reviewed.push(keyFor(w));d.createdDuringReview.push(keyFor(w));save();showReview(l)};
 document.querySelector('#again').onclick=()=>finish(false);document.querySelector('#know').onclick=()=>finish(true)
 }}
}
function showLesson(){
 stopMedia();view='lesson';const l=current();if(!l){home();return}const d=state.draft;
 if(d.step===0){showReview(l);return}
 if(d.step===1){shell(l,'<h2>Слушайте и повторяйте</h2><p class="muted">Каждую фразу произнесите дважды. Затем закройте перевод рукой и попробуйте вспомнить его.</p>'+wordRows(l.words),true,'Выучила →',()=>{registerWords(l.words);go(2)});return}
 if(d.step===2){shell(l,'<h2>'+esc(l.grammar.title)+'</h2><div class="tip">'+esc(l.grammar.rule)+'</div>'+wordRows(l.grammar.examples)+'<p class="muted">Составьте два собственных предложения по этой схеме и произнесите их.</p>');return}
 if(d.step===3){showListen(l);return}
 if(d.step===4){shell(l,'<h2>Математика на английском</h2><p class="muted">Слушайте и читайте каждое выражение как при объяснении ученику.</p>'+wordRows(l.math),true,'Освоила →',()=>{registerWords(l.math);go(5)});return}
 if(d.step===5){showSpeak(l);return}
 showQuiz(l)
}
function showListen(l,revealText=false){
 const d=state.draft,ls=l.listening, answered=d.listen!==null;
 const text=revealText?'<div class="model">'+ls.lines.map(x=>'<p lang="en"><strong>'+esc(x[0])+'</strong><small class="muted"> — '+esc(x[1])+'</small></p>').join('')+'</div>':'';
 let opts=ls.options.map((x,i)=>'<button type="button" class="choice '+(answered&&i===d.listen?(i===ls.answer?'correct':'wrong'):'')+'" data-listen="'+i+'" '+(answered?'disabled':'')+'>'+esc(x)+'</button>').join('');
 shell(l,'<h2>Послушайте диалог</h2><p>Прослушайте дважды, не открывая текст. Затем ответьте на вопрос.</p><div class="speaker-row">'+button('▶ Слушать диалог','action','playdialog')+button(revealText?'Скрыть текст':'Показать текст','secondary','textdialog')+'</div>'+text+'<h3>'+esc(ls.question)+'</h3><div class="choices">'+opts+'</div><div class="feedback '+(answered?(d.listen===ls.answer?'ok':'bad'):'')+'">'+(answered?(d.listen===ls.answer?'Верно!':'Пока неверно. Послушайте и попробуйте снова.'):'')+'</div>'+(answered&&d.listen!==ls.answer?button('Попробовать снова','secondary','retrylisten'):''),d.listenPassed);
 document.querySelector('#playdialog').onclick=()=>speak(ls.lines.map(x=>x[0]).join(' '));
 document.querySelector('#textdialog').onclick=()=>showListen(l,!revealText);
 app.querySelectorAll('[data-listen]').forEach(b=>b.onclick=()=>{d.listen=+b.dataset.listen;if(d.listen===ls.answer)d.listenPassed=true;save();showListen(l,revealText)});
 let retry=document.querySelector('#retrylisten');if(retry)retry.onclick=()=>{d.listen=null;save();showListen(l,revealText)}
}
function showSpeak(l,revealModel=false){
 const d=state.draft;
 shell(l,'<h2>Ваша очередь говорить</h2><p>'+esc(l.speaking.task)+'</p><div class="speaker-row">'+button('Записать себя','secondary','record')+button(revealModel?'Скрыть образец':'Открыть образец','secondary','model')+'</div><div id="recording"></div>'+(revealModel?'<div class="model"><p lang="en">'+esc(l.speaking.model)+'</p><div class="speaker-row">'+button('▶ Прослушать образец','secondary','playmodel')+'</div></div>':'')+'<div class="tip">Проверьте себя: фразы понятны, математические действия произнесены верно, есть связный порядок. Для произношения пока используем самопроверку, а не автоматическую оценку.</div><div class="confirm"><input type="checkbox" id="spokencb" '+(d.spoken?'checked':'')+'><label for="spokencb">Я произнесла задание вслух и, если нужно, повторила после образца.</label></div>',d.spoken);
 document.querySelector('#model').onclick=()=>{if(recorder?.state==='recording'){setStatus('Сначала остановите запись.');return}if(recordingURL){URL.revokeObjectURL(recordingURL);recordingURL=null}showSpeak(l,!revealModel)};const play=document.querySelector('#playmodel');if(play)play.onclick=()=>speak(l.speaking.model);
 document.querySelector('#spokencb').onchange=e=>{d.spoken=e.target.checked;save();document.querySelector('#next').disabled=!d.spoken};
 document.querySelector('#record').onclick=recordToggle;
}
async function recordToggle(){
 const b=document.querySelector('#record');
 if(recorder&&recorder.state==='recording'){recorder.stop();b.textContent='Записать себя';return}
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){setStatus('Запись недоступна здесь. Можно выполнить устное задание без записи.');return}
 try{recordingStream=await navigator.mediaDevices.getUserMedia({audio:true});if(view!=='lesson'||state.draft?.step!==5){recordingStream.getTracks().forEach(t=>t.stop());return}
 const r=new MediaRecorder(recordingStream);recorder=r;let chunks=[];
 r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
 r.onstop=()=>{r.stream.getTracks().forEach(t=>t.stop());if(recordingStream===r.stream)recordingStream=null;const holder=document.querySelector('#recording');if(!holder)return;if(recordingURL)URL.revokeObjectURL(recordingURL);recordingURL=URL.createObjectURL(new Blob(chunks,{type:r.mimeType||'audio/webm'}));holder.innerHTML='';const player=document.createElement('audio');player.controls=true;player.src=recordingURL;holder.append(player);setStatus('Запись только на этом устройстве; не отправляется на сервер.');const btn=document.querySelector('#record');if(btn)btn.textContent='Записать себя'};
 r.start();b.textContent='■ Остановить запись';setStatus('Идёт запись…');}
 catch{setStatus('Нет доступа к микрофону. Выполните задание вслух без записи.')}
}
function showQuiz(l){
 const d=state.draft, total=l.quiz.length;
 const index=Number.isInteger(d.qIndex)?Math.min(d.qIndex,total-1):Math.max(0,Math.min(d.quiz.findIndex(x=>x===null)>=0?d.quiz.findIndex(x=>x===null):d.quiz.length,total-1));
 if(d.quiz.length===total&&d.quiz.every(Number.isInteger)&&d.finished){showResult(l);return}
 const q=l.quiz[index], chosen=d.quiz[index], answered=Number.isInteger(chosen), opts=q.o.map((t,i)=>'<button type="button" class="choice '+(answered&&i===q.a?'correct':answered&&i===chosen?'wrong':'')+'" data-answer="'+i+'" '+(answered?'disabled':'')+'>'+esc(t)+'</button>').join('');
 shell(l,'<h2>Вопрос '+(index+1)+' из '+total+'</h2><p>'+esc(q.q)+'</p><div class="choices">'+opts+'</div><div class="feedback '+(chosen===q.a?'ok':'bad')+'">'+(answered?(chosen===q.a?'Верно. ':'Пока неверно. ')+esc(q.why):'')+'</div>',answered,index===total-1?'Завершить проверку':'Следующий вопрос →',()=>{if(index===total-1){d.finished=true;save();showResult(l)}else{d.qIndex=index+1;save();showQuiz(l)}});
 app.querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>{d.quiz[index]=+b.dataset.answer;d.qIndex=index;save();showQuiz(l)})
}
function showResult(l){
 const d=state.draft,correct=l.quiz.reduce((n,q,i)=>n+(d.quiz[i]===q.a?1:0),0),score=Math.round(correct/l.quiz.length*100),pass=score>=80&&d.spoken&&d.listenPassed;
 if(pass){let prev=state.completed[l.id];state.completed[l.id]={score:Math.max(prev?.score||0,score),date:nowDay()};registerWords(l.words.concat(l.math));markDay('full');state.draft=null;save()}
 app.innerHTML='<div class="lesson-shell"><section class="panel results"><div class="label">Урок '+l.id+'</div><h2>'+(pass?'Отлично, урок пройден!':'Ещё немного практики')+'</h2><div class="result-number '+(pass?'':'bad')+'">'+score+'%</div><p>'+correct+' из '+l.quiz.length+' правильных ответов.</p><div class="hint">'+(pass?'Результат сохранён. Завтра вернитесь к словарю и следующему занятию.':'Для зачёта требуется не менее 80%, верный ответ по аудированию и выполненное устное задание.')+'</div><div class="hero-actions" style="justify-content:center">'+button(pass?'К урокам':'Повторить тест','action','resultmain')+(!pass?button('Вернуться к материалу','secondary','resultback'):'')+'</div></section></div>';
 document.querySelector('#resultmain').onclick=()=>{if(pass){home()}else{d.quiz=[];d.qIndex=0;d.finished=false;save();showQuiz(l)}};
 const back=document.querySelector('#resultback');if(back)back.onclick=()=>{d.quiz=[];d.qIndex=0;d.finished=false;go(1)};
 scrollTop()
}
function startMini(){
 const due=dueWords();const known=allWords().filter(w=>state.cards[keyFor(w)]&&!due.includes(w));
 const queue=[...due,...known].slice(0,5);if(!queue.length)queue.push(...course.lessons[0].words.slice(0,5));
 mini={queue,index:0};view='mini';showMini(false)
}
function showMini(revealed){
 const w=mini.queue[mini.index];
 if(!w){markDay('mini');app.innerHTML='<div class="lesson-shell"><section class="panel results"><div class="label">5 минут</div><h2>Сегодня вы уже позанимались!</h2><div class="result-number">✓</div><p>Мини-практика сохранена. Полный урок можно пройти позже, если будет время.</p>'+button('На главную','action','minidone')+'</section></div>';document.querySelector('#minidone').onclick=home;return}
 app.innerHTML='<div class="lesson-shell"><div class="label">Мини-практика · '+(mini.index+1)+' / '+mini.queue.length+'</div><h1>Пять минут для себя</h1><section class="panel">'+flashHTML(w,revealed)+'<p class="notice">Вспомните и произнесите фразу вслух.</p><div id="media-status" class="notice"></div></section><div class="steps-footer">'+button('← Главная','secondary','miniback')+'</div></div>';
 document.querySelector('#miniback').onclick=home;document.querySelector('#flashsay').onclick=()=>speak(w[0]);
 if(!revealed)document.querySelector('#reveal').onclick=()=>showMini(true);else{const next=known=>{markCard(w,known);mini.index++;showMini(false)};document.querySelector('#again').onclick=()=>next(false);document.querySelector('#know').onclick=()=>next(true)}
}
function validate(c){
 if(!c||!Number.isInteger(c.version)||c.version<1||!Array.isArray(c.lessons)||!c.lessons.length||!Array.isArray(c.roadmap))throw Error('Неверная структура курса');
 const ids=new Set(), pairs=a=>Array.isArray(a)&&a.length>0&&a.every(w=>Array.isArray(w)&&w.length===2&&w.every(s=>typeof s==='string'));
 for(const l of c.lessons){
 if(!Number.isInteger(l.id)||ids.has(l.id)||![l.title,l.ru,l.goal,l.grammar?.title,l.grammar?.rule,l.listening?.question,l.speaking?.task,l.speaking?.model].every(x=>typeof x==='string')||!Array.isArray(l.review)||!l.review.every(x=>typeof x==='string')||!pairs(l.words)||!pairs(l.math)||!pairs(l.grammar.examples)||!pairs(l.listening.lines)||!Array.isArray(l.listening.options)||!Number.isInteger(l.listening.answer)||l.listening.answer<0||l.listening.answer>=l.listening.options.length||!Array.isArray(l.quiz)||!l.quiz.length||!l.quiz.every(q=>typeof q.q==='string'&&typeof q.why==='string'&&Array.isArray(q.o)&&q.o.every(x=>typeof x==='string')&&Number.isInteger(q.a)&&q.a>=0&&q.a<q.o.length))throw Error('Неверные поля урока');
 ids.add(l.id)
 }
 return c
}
function storedCourse(){try{return validate(JSON.parse(localStorage.getItem(CONTENT_KEY)||'null'))}catch{return null}}
async function getCourse(){const response=await fetch('./course.json',{cache:'no-store'});if(!response.ok)throw Error('Не удалось загрузить курс');const fresh=validate(await response.json()), old=storedCourse();if(old&&old.version>fresh.version)return old;try{localStorage.setItem(CONTENT_KEY,JSON.stringify(fresh))}catch{}return fresh}
async function loadCourse(){try{return await getCourse()}catch(e){const old=storedCourse();if(old)return old;throw e}}
function setVersion(){document.querySelector('#version').textContent='Курс v'+course.version}
document.querySelector('#home').onclick=()=>course&&home();
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;document.querySelector('#install').hidden=false});
document.querySelector('#install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;document.querySelector('#install').hidden=true}};
window.addEventListener('appinstalled',()=>document.querySelector('#install').hidden=true);
(async()=>{try{course=await loadCourse();state=clean(loadState());setVersion();home();if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});}catch{app.innerHTML='<section class="panel"><h2>Не удалось загрузить уроки</h2><p>Откройте курс по HTTPS или подключитесь к интернету для первой загрузки.</p>'+button('Повторить','action','reload')+'</section>';document.querySelector('#reload').onclick=()=>location.reload()}})();
