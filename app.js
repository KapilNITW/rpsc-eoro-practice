'use strict';
const D=window.EORO_DATA||{subjects:[],questions:[],notes:[],mocks:[],history:{papers:[]},downloads:[]};
const qs=D.questions||[], byId=new Map(qs.map(q=>[q.id,q]));
const CONN=D.connections||[], groupId=new Map(CONN.map(g=>[g.id,g]));
const subjects=D.subjects||[], getSubject=id=>subjects.find(s=>s.name===id);
const tabs=[['syllabus','Syllabus'],['notes','Notes'],['pyq','PYQ Bank'],['connections','↔ Repeated PYQs'],['pattern','2026 Practice'],['mocks','Full Mocks'],['wrong','Wrong Attempted'],['flags','🚩 Flagged'],['oos','⊘ Out of Syllabus'],['analysis','📊 Analysis'],['progress','Performance'],['pdfs','PDF & OMR']];
const KEY='rpsc.eoro.exam-lab.v1';
const fresh=()=>({theme:'dark',subject:'All subjects',practice:{},wrong:{},flags:{},oos:{},history:[],active:null});
const PROFILES=Object.freeze(['Manish','Kapil','Akshit']);
// Keep Kapil's original storage key unchanged, making prior progress available immediately.
const profileKey=name=>name==='Kapil'?KEY:KEY+'.profile.'+name.toLowerCase();
const unsaved=new Map();
let profile=null,S=fresh(),hadStorageError=false;
function normalizeState(v){
 const state={...fresh(),...(v&&typeof v==='object'&&!Array.isArray(v)?v:{})};
 for(const k of ['practice','wrong','flags','oos'])if(!state[k]||typeof state[k]!=='object'||Array.isArray(state[k]))state[k]={};
 if(!Array.isArray(state.history))state.history=[];
 if(state.subject!=='All subjects'&&!getSubject(state.subject))state.subject='All subjects';
 return state;
}
function loadProfile(name){
 hadStorageError=false;
 if(unsaved.has(name)){hadStorageError=true;return normalizeState(unsaved.get(name))}
 try{return normalizeState(JSON.parse(localStorage.getItem(profileKey(name))||'null'))}
 catch{hadStorageError=true;return fresh()}
}
const $=x=>document.getElementById(x),app=$('app'),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function save(){
 if(!profile)return;
 try{localStorage.setItem(profileKey(profile),JSON.stringify(S));unsaved.delete(profile);hadStorageError=false;$('storageWarning').hidden=true}
 catch{unsaved.set(profile,JSON.parse(JSON.stringify(S)));hadStorageError=true;$('storageWarning').hidden=false}
}
function chooseProfile(name){
 if(!PROFILES.includes(name))return;
 if(timer)clearInterval(timer);
 profile=name;S=loadProfile(name);
 document.body.classList.toggle('light',S.theme==='light');
 $('profilePicker').hidden=true;$('studyShell').hidden=false;$('profileControls').hidden=false;
 $('profileName').textContent=name;$('profileName').setAttribute('aria-label','Current profile: '+name);
 $('storageWarning').hidden=!hadStorageError;
 if(!location.hash)location.hash='progress';
 route();window.scrollTo(0,0);
}
function showProfiles(){
 if(timer)clearInterval(timer);
 profile=null;S=fresh();review=null;feedback=null;selected=null;
 $('studyShell').hidden=true;$('profileControls').hidden=true;$('profilePicker').hidden=false;
 document.body.classList.toggle('light',false);
 // No other person's view or pending timer should be left on screen.
 app.innerHTML='';$('tabs').innerHTML='';$('subjectButtons').innerHTML='';
 if(location.hash!=='#progress')location.hash='progress';
 window.scrollTo(0,0);
}
for(const name of PROFILES)$('choose'+name).onclick=()=>chooseProfile(name);
$('switchProfile').onclick=showProfiles;
let view='syllabus',filters={},pos=0,qid=null,selected=null,feedback=null,shuffleOrder=null,balancedIds=null,timer=null,review=null,activeConn=null,connSearch='',connRelation='All connections',connChapter='All chapters';
const letter=i=>String.fromCharCode(65+i), correct=(q,a)=>Number.isInteger(q.answer)&&q.answer===a;
const partB=q=>['Municipalities Act 2009','Municipal Rules','Urban Schemes'].includes(q.subject);
const isDeleted=q=>!Number.isInteger(q.answer)||q.answer<0||q.answer>3;
const oq=q=>q.kind==='Original';
const hist=q=>q.kind==='EO/RO PYQ';
const safeLink=u=>typeof u==='string'&&/^https?:\/\//i.test(u)?u:null;
const pdfURL=f=>{const file=localizedPdf(f);const base=location.protocol==='file:'&&D.liveBase?D.liveBase:'';return typeof packedHref==='function'?packedHref(file,base):base+file};
function allowedSubject(q){return S.subject==='All subjects'||q.subject===S.subject}
function openTab(key){location.hash=key}
function stats(){
 const vals=[[qs.filter(hist).length,'EO/RO PYQs'],[qs.filter(q=>q.kind==='Related PYQ').length,'Related PYQs'],[qs.filter(oq).length,'Original MCQs'],[(D.mocks||[]).length,'Full Mocks']];
 $('heroStats').innerHTML=vals.map(([n,k])=>'<div class="stat"><b>'+n.toLocaleString()+'</b><small>'+esc(k)+'</small></div>').join('');
 const w=Object.keys(S.wrong).filter(id=>!S.wrong[id].mastered&&byId.has(id)).length;
 $('tabs').innerHTML=tabs.map(([key,label])=>'<a href="#'+key+'" class="'+(view===key?'active':'')+'">'+esc(label)+(key==='wrong'&&w?' · '+w:key==='flags'&&Object.keys(S.flags).length?' · '+Object.keys(S.flags).length:key==='oos'&&Object.keys(S.oos).length?' · '+Object.keys(S.oos).length:'')+'</a>').join('');
 $('subjectButtons').innerHTML=['All subjects',...subjects.map(s=>s.name)].map(n=>'<button type="button" class="'+(n===S.subject?'active':'')+'" data-sub="'+esc(n)+'">'+esc(n)+'</button>').join('');
 $('subjectButtons').querySelectorAll('button').forEach(b=>b.onclick=()=>{S.subject=b.dataset.sub;if(activeConn&&groupId.get(activeConn)?.subject!==S.subject&&S.subject!=='All subjects'){activeConn=null;location.hash='pyq'}save();filters=defaults();connChapter='All chapters';pos=0;qid=null;selected=null;feedback=null;shuffleOrder=null;balancedIds=null;render()});
}
function defaults(){return {search:'',topic:'All chapters',exam:'All exams',mode:'All questions',pattern:'All formats',difficulty:'All levels',trend:'All trend groups',scope:'All PYQs',repeat:'All connections'}}
function route(){if(!profile)return;if(timer)clearInterval(timer);let hash=location.hash.slice(1).split('?'),h=hash[0]||'syllabus';view=tabs.some(([k])=>k===h)?h:'syllabus';filters=defaults();pos=0;qid=null;selected=null;feedback=null;shuffleOrder=null;balancedIds=null;review=null;activeConn=null;connSearch='';connRelation='All connections';connChapter='All chapters';if(view==='pyq'&&hash[1]){let params=new URLSearchParams(hash[1]),g=groupId.get(params.get('connection')),q=byId.get(params.get('question'));if(g){activeConn=g.id;S.subject=g.subject;save();}if(q&&q.kind!=='Original'&&(!g||g.items.includes(q.id))){qid=q.id;S.subject=q.subject;save()}}render()}
window.addEventListener('hashchange',route);
function render(){if(!profile)return;if(timer)clearInterval(timer);stats();if(['pyq','pattern','wrong','flags','oos'].includes(view))renderPractice();else if(view==='connections')renderConnections();else if(view==='syllabus')renderSyllabus();else if(view==='notes')renderNotes();else if(view==='mocks')renderMocks();else if(view==='analysis')renderAnalysis();else if(view==='progress')renderProgress();else renderPDFs()}
function table(headers,rows){return '<div class="scroll"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'}
function renderSyllabus(){
 const sel=subjects.filter(s=>S.subject==='All subjects'||s.name===S.subject);
 app.innerHTML='<section class="panel"><h2>Official syllabus & exam pattern</h2><p class="muted">Last notified EO/RO syllabus (2022 recruitment). New notification may revise it. One combined objective paper, graduation level.</p>'+table(['Part','Content','Questions / marks'],[['A','Rajasthan GK, Constitution, Polity, Administration & Current Affairs','80'],['B','Rajasthan Municipalities Act 2009, Municipal Rules, Urban Schemes','40'],['Total','2 hours; 1/3 penalty per wrong answer','120']])+'<div class="note">2025 re-exam instruction: 10 extra minutes for OMR checking; circle E if not attempting. No circle darkened incurs −⅓; more than 10% unmarked questions disqualify under that paper rule. Follow actual instructions for the next exam.</div><div class="actions"><a class="button" href="https://rpsc.rajasthan.gov.in/Static/Syllabus/A6635AB6-5B45-403F-88BA-C099D5774498.pdf" target="_blank" rel="noopener">Official Syllabus ↗</a><button class="secondary" id="goNotes">Study notes</button></div></section><section class="panel"><h2>Subject-wise syllabus</h2><div class="grid">'+sel.map(s=>'<article class="card"><span class="tag">Part '+esc(s.part)+'</span><h3>'+esc(s.name)+'</h3><ul>'+s.syllabus.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul><p class="small">'+qs.filter(q=>q.subject===s.name&&hist(q)).length+' EO/RO · '+qs.filter(q=>q.subject===s.name&&q.kind==='Related PYQ').length+' related · '+qs.filter(q=>q.subject===s.name&&oq(q)).length+' original</p><button data-gosub="'+esc(s.name)+'">Study this subject</button></article>').join('')+'</div></section>';
 $('goNotes').onclick=()=>openTab('notes');app.querySelectorAll('[data-gosub]').forEach(b=>b.onclick=()=>{S.subject=b.dataset.gosub;save();openTab('notes')});
}
function renderNotes(){
 let list=(D.notes||[]).filter(allowedSubject);
 const count=list.length;
 let noteHTML=list.map((n,i)=>'<details '+(count<=3?'open':'')+'><summary>'+esc(n.subject)+' · '+esc(n.topic)+'</summary><p>'+esc(n.summary||'')+'</p><ul>'+(n.bullets||[]).map(b=>'<li>'+esc(b)+'</li>').join('')+'</ul>'+(n.table?.headers&&n.table?.rows?table(n.table.headers,n.table.rows):'')+(n.tables||[]).map(t=>table(t.headers,t.rows)).join('')+'<p class="small">'+(n.sources||[]).filter(s=>safeLink(s.url)).map(s=>'<a href="'+esc(s.url)+'" target="_blank" rel="noopener">'+esc(s.title||'Official source')+' ↗</a>').join(' · ')+'</p><div class="actions"><button data-note="'+esc(n.subject)+'" data-topic="'+esc(n.topic)+'">Practice related questions</button></div></details>').join('');
 app.innerHTML='<section class="panel"><h2>Subject notes · Hinglish</h2><p class="muted">Syllabus-mapped revision notes, examples and tables; dated references for law, schemes and current affairs. <b>'+count+' chapter notes</b>.</p><input id="noteSearch" placeholder="Search notes (e.g. Kalibangan, Article 243, Luni, Municipal Fund)"><div class="actions" style="margin-top:10px"><a class="button secondary" href="'+pdfURL(D.manifest?.notesAll||'notes-all.pdf')+'" download>Download complete notes PDF</a></div></section><section id="noteRows" class="panel">'+(noteHTML||'<p class="empty">No chapter notes match this subject.</p>')+'</section>';
 const bind=()=>app.querySelectorAll('[data-note]').forEach(b=>b.onclick=()=>{S.subject=b.dataset.note;save();openTab('pyq')});bind();
 $('noteSearch').oninput=()=>{let v=$('noteSearch').value.toLowerCase();$('noteRows').querySelectorAll('details').forEach(el=>{el.hidden=!el.textContent.toLowerCase().includes(v)})}
}
function source(q){let connections=(q.connectionIds||[]).map(id=>groupId.get(id)).filter(Boolean);let linked=connections.length?'<div class="note"><b>Cross-exam connections:</b> '+connections.slice(0,3).map(g=>'<a href="#pyq?connection='+encodeURIComponent(g.id)+'">'+esc(g.title)+' ('+g.examCount+' papers · '+(g.relation==='same_fact'?'same fact':'related concept')+')</a>').join(' · ')+'</div>':'';let appearances=(q.appearances||[]).filter(a=>safeLink(a.source)).map(a=>'<a target="_blank" rel="noopener" href="'+esc(a.source)+'">'+esc(a.exam)+' Q'+esc(a.questionNumber)+'</a>').join(' · ');let tag=(q.kind||'Original')+' · '+(q.exam||'Framed practice')+(q.questionNumber!==undefined?' · Q'+q.questionNumber:'')+(q.year?' · '+q.year:'');let links=[];if(safeLink(q.source))links.push('<a href="'+esc(q.source)+'" target="_blank" rel="noopener">Source ↗</a>');if(safeLink(q.answerKey))links.push('<a href="'+esc(q.answerKey)+'" target="_blank" rel="noopener">Answer key ↗</a>');return '<div class="source"><b>'+esc(tag)+'</b><br>'+esc(q.subject)+' · '+esc(q.topic||'')+(q.microtopic?' · '+esc(q.microtopic):'')+(q.pattern?' · '+esc(q.pattern):'')+(q.trend?' · Microtopic: '+esc(q.trend):'')+(q.trendMicrotopic?' ('+esc(q.trendMicrotopic)+')':'')+(q.trendRefs?.length?' · Topic refs: '+esc(q.trendRefs.join('; ')):'')+'<br>'+esc(q.keyStatus||q.answerStatus||'')+' '+links.join(' · ')+(q.crossListed?'<br>Cross-listed in another subject (same paper/Q).':'')+(appearances?'<br>Also appeared: '+appearances:'')+'</div>'+linked}
function practiceBase(){if(view==='pyq'){if(activeConn&&groupId.has(activeConn))return groupId.get(activeConn).items.map(id=>byId.get(id)).filter(Boolean);return qs.filter(q=>hist(q)||q.kind==='Related PYQ')}if(view==='pattern')return qs.filter(oq);if(view==='wrong')return Object.keys(S.wrong).map(id=>byId.get(id)).filter(Boolean);if(view==='flags')return Object.keys(S.flags).map(id=>byId.get(id)).filter(Boolean);return Object.keys(S.oos).map(id=>byId.get(id)).filter(Boolean)}
function modeMatch(q){let a=S.practice[q.id];if(filters.mode==='Unattempted')return !a;if(filters.mode==='Incorrect')return a?.last===false;if(filters.mode==='Correct')return a?.last===true;if(view==='wrong'&&filters.mode==='Needs revision')return !S.wrong[q.id]?.mastered;if(view==='wrong'&&filters.mode==='Mastered')return !!S.wrong[q.id]?.mastered;return true}
function baseFilter(q){const con=(q.connectionIds||[]).map(x=>groupId.get(x)).filter(Boolean);return (filters.repeat==='All connections'||filters.repeat==='Same fact repeated'&&con.some(g=>g.relation==='same_fact')||filters.repeat==='Connected concept'&&con.some(g=>g.relation==='concept'))&&(activeConn||allowedSubject(q))&&(filters.topic==='All chapters'||q.topic===filters.topic)&&(filters.exam==='All exams'||q.exam===filters.exam)&&(filters.pattern==='All formats'||q.pattern===filters.pattern)&&(filters.difficulty==='All levels'||q.difficulty===filters.difficulty)&&(filters.trend==='All trend groups'||q.trend===filters.trend)&&(filters.scope==='All PYQs'||q.kind===filters.scope)&&modeMatch(q)&&(!filters.search||searchLocalized([q.stem,q.topic,q.microtopic,q.subject,q.exam,q.explanation,qText(q,'stem'),qText(q,'explanation')],filters.search))}
function selectHTML(id,label,vals){return '<select id="'+id+'" aria-label="'+esc(label)+'">'+vals.map(x=>'<option '+(filters[id]===x?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select>'}
function unique(x){return [...new Set(x.filter(Boolean))].sort()}
function filterHTML(base){
 const a=base.filter(allowedSubject);
 let modes=view==='wrong'?['Needs revision','Mastered','All questions']:['All questions','Unattempted','Incorrect','Correct'];
 if(view==='wrong'&&!modes.includes(filters.mode))filters.mode='Needs revision';
 return '<div class="filters"><input class="filtersearch" id="search" placeholder="Search question, topic, source" value="'+esc(filters.search)+'">'+selectHTML('topic','Chapter',['All chapters',...unique(a.map(q=>q.topic))])+selectHTML('exam','Exam',['All exams',...unique(a.map(q=>q.exam))])+selectHTML('mode','Attempt status',modes)+selectHTML('pattern','Question format',['All formats',...unique(a.map(q=>q.pattern))])+selectHTML('difficulty','Difficulty',['All levels',...unique(a.map(q=>q.difficulty))])+(view==='pyq'?selectHTML('scope','PYQ type',['All PYQs','EO/RO PYQ','Related PYQ'])+selectHTML('repeat','Cross-exam connections',['All connections','Same fact repeated','Connected concept']):'')+(view==='pattern'&&a.some(q=>q.trend)?selectHTML('trend','Historical category',['All trend groups',...unique(a.map(q=>q.trend))]):'')+'</div>';
}
function grade(q,choice){
 if(isDeleted(q)||feedback!==null)return;
 selected=choice;let r=correct(q,choice);feedback=r;
 let prev=S.practice[q.id]||{correct:0,wrong:0,first:r};prev[r?'correct':'wrong']=(prev[r?'correct':'wrong']||0)+1;prev.last=r;prev.choice=choice;prev.when=Date.now();S.practice[q.id]=prev;
 if(!r){S.wrong[q.id]={count:(S.wrong[q.id]?.count||0)+1,mastered:false,when:Date.now()}}else if(S.wrong[q.id]){S.wrong[q.id].mastered=true;S.wrong[q.id].when=Date.now()}
 save();stats();renderPractice();
}
function tags(q){return '<div class="chips"><button type="button" class="secondary '+(S.flags[q.id]?'flagged':'')+'" data-flag="'+esc(q.id)+'">'+(S.flags[q.id]?'🚩 Flagged · Undo':'⚑ Flag for later')+'</button><button type="button" class="secondary '+(S.oos[q.id]?'out':'')+'" data-oos="'+esc(q.id)+'">'+(S.oos[q.id]?'⊘ Out of syllabus · Undo':'⊘ Mark out of syllabus')+'</button></div>'}
function bindTags(callback){app.querySelectorAll('[data-flag]').forEach(b=>b.onclick=()=>{let id=b.dataset.flag;if(S.flags[id])delete S.flags[id];else S.flags[id]=Date.now();save();stats();callback()});app.querySelectorAll('[data-oos]').forEach(b=>b.onclick=()=>{let id=b.dataset.oos;if(S.oos[id])delete S.oos[id];else S.oos[id]=Date.now();save();stats();callback()})}
function practiceOpts(q){return '<div class="options">'+qText(q,'options').map((o,i)=>'<label class="opt '+(selected===i?'selected ':'')+(feedback!==null&&q.answer===i?'correct':feedback!==null&&selected===i?'incorrect':'')+'"><input name="answer" type="radio" value="'+i+'" '+(selected===i?'checked ':'')+(feedback!==null||isDeleted(q)?'disabled':'')+'><span><b>'+letter(i)+'.</b> '+esc(o)+'</span></label>').join('')+'</div>'}
function answerBox(q){if(isDeleted(q))return '<div class="result neutral"><b>Not scored: deleted or unverified answer.</b><br>'+esc(qText(q,'explanation')||'Review source and historical context.')+'</div>';if(feedback===null)return '';return '<div class="result '+(feedback===true?'':'bad')+'"><b>'+(feedback===true?'✓ Correct':feedback===false?'✗ Incorrect':'Answer shown')+'</b> · '+letter(q.answer)+'. '+esc(qText(q,'options')[q.answer])+'<br><br>'+esc(qText(q,'explanation')||'See linked source.')+'</div>'}
function chapterIndex(base){if(view!=='pyq'||activeConn)return '';const map=new Map();for(const q of base.filter(allowedSubject)){const k=q.subject+'|'+q.topic;const r=map.get(k)||{subject:q.subject,topic:q.topic,count:0,related:0};r.count++;r.related+=q.kind==='Related PYQ'?1:0;map.set(k,r)}let rows=[...map.values()],chapters=(D.notes||[]).map(n=>n.subject+'|'+n.topic);rows.sort((a,b)=>(chapters.indexOf(a.subject+'|'+a.topic)+1000)%1000-(chapters.indexOf(b.subject+'|'+b.topic)+1000)%1000);return '<details class="chapter-index"><summary>Chapter-wise PYQ index ('+rows.length+' chapters)</summary><div class="scroll"><table><thead><tr><th>Subject / chapter</th><th>All PYQs</th><th>Other exams</th><th>Practice</th><th>PDF</th></tr></thead><tbody>'+rows.map(r=>{let p=(D.downloads||[]).find(x=>x.kind==='PYQ Chapter'&&x.subject===r.subject&&x.topic===r.topic);return '<tr><td>'+esc(r.subject)+' · '+esc(r.topic)+'</td><td>'+r.count+'</td><td>'+r.related+'</td><td><button class="secondary" data-chsub="'+esc(r.subject)+'" data-chtopic="'+esc(r.topic)+'">Open</button></td><td>'+(p?'<a href="'+pdfURL(esc(p.file))+'" download>PDF</a>':'—')+'</td></tr>'}).join('')+'</tbody></table></div></details>'}
function activeGroupNote(){if(!activeConn)return '';const g=groupId.get(activeConn);if(!g)return '';return '<div class="note"><strong>'+esc(g.title)+'</strong> · '+g.examCount+' different papers · '+(g.relation==='same_fact'?'Same fact repeated':'Related concept (not identical question)')+'<br>'+esc(g.explanation)+'<br><a href="#connections">← All connections</a> · <a href="#pyq">Return to full PYQ bank</a></div>'}
function renderPractice(){
 let base=practiceBase();if(view==='wrong'&&filters.mode==='All questions'&&qid===null)filters.mode='Needs revision';
 let list=base.filter(baseFilter);if(view==='pyq'&&!activeConn&&!shuffleOrder){const rank=new Map((D.notes||[]).map((n,i)=>[n.subject+'|'+n.topic,i]));list.sort((a,b)=>(rank.get(a.subject+'|'+a.topic)??10000)-(rank.get(b.subject+'|'+b.topic)??10000)||a.subject.localeCompare(b.subject)||a.topic.localeCompare(b.topic)||String(a.exam).localeCompare(String(b.exam))||((+a.questionNumber||0)-(+b.questionNumber||0)))}if(balancedIds&&view==='pattern')list=list.filter(q=>balancedIds.has(q.id));if(shuffleOrder){let rank=new Map(shuffleOrder.map((id,i)=>[id,i]));list.sort((a,b)=>(rank.get(a.id)??999999)-(rank.get(b.id)??999999))}
 let preserved=false;if(qid&&byId.has(qid)){let i=list.findIndex(q=>q.id===qid);if(i>=0)pos=i;else if(feedback!==null){pos=Math.min(pos,list.length);list.splice(pos,0,byId.get(qid));preserved=true}}
 if(pos>=list.length)pos=Math.max(0,list.length-1);if(pos<0)pos=0;
 let q=list[pos];if(q?.id!==qid){qid=q?.id;selected=null;feedback=null}
 const selectedPDF=filters.topic!=='All chapters'?(D.downloads||[]).find(x=>x.kind===(view==='pyq'?'PYQ Chapter':'Chapter')&&(view==='pyq'?x.topic===filters.topic:x.title===filters.topic+' · practice')&&(S.subject==='All subjects'||x.subject===S.subject)):null;const title={pyq:'PYQ Bank',pattern:'2026 Pattern Practice',wrong:'Wrong Attempted',flags:'Flagged Questions',oos:'Out of Syllabus'}[view];
 const info={pyq:'Chapter-wise actual EO/RO and related Rajasthan exam PYQs. Use the chapter index or filter by exam, year/source and repetition status. Cancelled shifts and deleted answers are labelled. Questions may be source-faithful paraphrases. Cross-exam same-fact and related-concept connections have separate labels.',pattern:'Original medium-to-hard practice inspired by observed RPSC formats: assertion–reason, statement combinations, matching, sequence and applications. These are not actual PYQs or exact predictions. Historical filters use conservative microtopic text matching; Not identified is not proof of never asked. Balanced trend drill draws equally from three groups when available.',wrong:'Wrong answers from practice or submitted mocks appear here automatically. Solve correctly to master them.',flags:'Your saved questions for later revision.',oos:'Excluded from performance statistics, not deleted. Undo any tag to restore.'}[view];
 app.innerHTML='<section class="panel"><h2>'+title+'</h2><p class="muted">'+info+'</p>'+activeGroupNote()+chapterIndex(base)+filterHTML(base)+'<div class="bar"><b>'+list.length+' matching questions</b><div class="actions"><button class="secondary" id="shuffle">Shuffle</button>'+ (view==='pattern'?'<button class="secondary" id="balance">'+(balancedIds?'Show all':'Balanced trend drill')+'</button>':'') +'<label class="small">Jump <input style="width:76px;display:inline-block;padding:5px" id="jump" type="number" min="1" max="'+list.length+'" value="'+(pos+1)+'"></label><a class="button secondary" href="#pdfs">PDFs</a>'+(selectedPDF?'<a class="button secondary" href="'+pdfURL(esc(selectedPDF.file))+'" download>Download chapter PDF</a>':'')+'</div></div></section>'+(q?'<section class="panel"><div class="bar"><span class="tag">'+esc(q.subject)+'</span><span class="small">'+(pos+1)+' / '+list.length+' · '+esc(q.difficulty||'Moderate')+'</span></div><div class="progress"><i style="width:'+((pos+1)/list.length*100)+'%"></i></div>'+source(q)+tags(q)+(S.practice[q.id]?'<p class="small">Previous attempt: '+(S.practice[q.id].last?'Correct ✓':'Incorrect ✗')+'</p>':'')+'<div class="stem">'+esc(qText(q,'stem'))+'</div>'+originalQuestion(q)+practiceOpts(q)+answerBox(q)+'<div class="controls"><button id="prev" class="secondary" '+(pos===0?'disabled':'')+'>← Previous</button><button id="reveal" class="secondary" '+(feedback!==null||isDeleted(q)?'disabled':'')+'>Show answer</button><button id="retry" class="secondary" '+(feedback===null?'disabled':'')+'>Retry</button><button id="next" '+(pos>=list.length-1?'disabled':'')+'>Next →</button></div></section>':'<section class="panel empty">No matching questions. Adjust filters or attempt practice questions.</section>');
 app.querySelectorAll('[data-chsub]').forEach(b=>b.onclick=()=>{S.subject=b.dataset.chsub;save();filters=defaults();filters.topic=b.dataset.chtopic;pos=0;qid=null;feedback=null;shuffleOrder=null;stats();renderPractice()});
 for(const key of Object.keys(filters)){let el=$(key);if(!el)continue;el[key==='search'?'oninput':'onchange']=()=>{filters[key]=el.value;const caret=el.selectionStart;pos=0;qid=null;feedback=null;shuffleOrder=null;balancedIds=null;renderPractice();if(key==='search'){$('search').focus();$('search').setSelectionRange(caret,caret)}}}
 if($('balance'))$('balance').onclick=()=>{if(balancedIds){balancedIds=null}else{let all=base.filter(baseFilter),groups=['Repeated','Once asked','Not identified'].map(t=>all.filter(q=>q.trend===t));let k=Math.min(12,...groups.map(g=>g.length));if(k<1){localAlert('This filter lacks one historical group. Choose All subjects / All chapters for a balanced drill.');return}balancedIds=new Set(groups.flatMap(g=>{let a=[...g];for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a.slice(0,k).map(q=>q.id)}));shuffleOrder=[...balancedIds]}pos=0;qid=null;feedback=null;renderPractice()};$('shuffle').onclick=()=>{shuffleOrder=list.map(q=>q.id);for(let i=shuffleOrder.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[shuffleOrder[i],shuffleOrder[j]]=[shuffleOrder[j],shuffleOrder[i]]}pos=0;qid=null;feedback=null;renderPractice()};
 $('jump').onchange=()=>{let n=+$('jump').value;if(n>=1&&n<=list.length){pos=n-1;qid=null;feedback=null;renderPractice()}};
 if(!q)return;
 app.querySelectorAll('input[name=answer]').forEach(i=>i.onchange=()=>grade(q,+i.value));
 bindTags(()=>{if(view==='oos'||view==='flags'){qid=null;feedback=null}renderPractice()});$('prev').onclick=()=>{pos--;qid=null;feedback=null;renderPractice()};$('next').onclick=()=>{if(!preserved)pos++;qid=null;feedback=null;renderPractice()};$('reveal').onclick=()=>{feedback='revealed';renderPractice()};$('retry').onclick=()=>{selected=null;feedback=null;renderPractice()};
}
function mockById(id){return (D.mocks||[]).find(m=>m.id===id)}
function startMock(m){if(S.active&&S.active.id!==m.id&&!localConfirm('Discard the unfinished mock and start a new one?'))return;S.active={id:m.id,start:Date.now(),deadline:Date.now()+130*60*1000,answers:{},pos:0};save();renderMocks()}
function getMockQuestions(m){return (m?.ids||[]).map(id=>byId.get(id)).filter(Boolean)}
function formatTime(ms){let s=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(s/3600)).padStart(2,'0')+':'+String(Math.floor(s/60)%60).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function renderMocks(){
 if(timer)clearInterval(timer);
 if(review){renderMockReview(review);return}
 const a=S.active,m=mockById(a?.id);
 if(a&&m){if(Date.now()>=a.deadline){finishMock(true);return}renderActive(m,a);return}
 let mocks=D.mocks||[];
 app.innerHTML='<section class="panel"><h2>Full EO/RO mock tests</h2><p class="muted">Each test uses 120 challenging questions (80 Part A + 40 Part B). Fixed, syllabus-balanced practice sets draw from the original and source-linked bank, so questions can recur across mock sets. The original/full-paper historical practice remains separate. Timer follows the 2025 paper: 120 minutes solving plus 10 minutes OMR checking; E = not attempted.</p><div class="actions"><a class="button" href="'+pdfURL(D.manifest?.mocksAll||'mocks-all.pdf')+'" download>Download all mock PDFs</a><a class="button secondary" href="#pdfs">OMR sheets</a></div></section><section class="panel"><div class="grid">'+mocks.map(m=>{let attempts=S.history.filter(h=>h.id===m.id);return '<article class="card"><span class="tag">120 Q · 130 min</span><h3>'+esc(m.title)+'</h3><p class="small">80 GK + 40 municipal. '+(attempts.length?'Best: '+Math.max(...attempts.map(h=>h.score)).toFixed(2):'Not attempted')+'</p><button data-mock="'+esc(m.id)+'">Start mock</button> <a class="button secondary" href="'+pdfURL(m.pdf)+'" download>PDF</a></article>'}).join('')+'</div></section><section class="panel"><h2>Submitted mock history</h2>'+(S.history.length?S.history.map((h,i)=>'<div class="histrow"><div><b>'+esc(mockById(h.id)?.title||h.id)+'</b><p class="small">'+new Date(h.when).toLocaleString()+' · '+h.correct+' right / '+h.wrong+' wrong / '+h.skipped+' E / '+h.blank+' blank</p></div><div><b>'+Number(h.score).toFixed(2)+'</b><button class="secondary" data-review="'+i+'">Review</button></div></div>').join(''):'<p class="muted">No submitted mocks yet.</p>')+'</section>';
 app.querySelectorAll('[data-mock]').forEach(b=>b.onclick=()=>startMock(mockById(b.dataset.mock)));
 app.querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>{review=S.history[+b.dataset.review];renderMocks()});
}
function renderActive(m,a){
 const list=getMockQuestions(m);if(!list.length){S.active=null;save();renderMocks();return}a.pos=Math.min(Math.max(0,a.pos||0),list.length-1);
 const q=list[a.pos],v=a.answers[q.id],ans=Object.keys(a.answers).length,omr=Date.now()>=a.start+120*60000;
 app.innerHTML='<section class="panel"><div class="mockheader bar"><div><h3>'+esc(m.title)+' · Q '+(a.pos+1)+' / '+list.length+'</h3><span class="small">'+ans+' circles marked · '+(omr?'OMR checking time':'Solving time')+'</span></div><div class="timer" id="clock">'+formatTime(a.deadline-Date.now())+'</div><button id="submit">Submit test</button></div><div class="palette">'+list.map((x,i)=>'<button class="'+(a.answers[x.id]===4?'skipped':Number.isInteger(a.answers[x.id])?'answered':'')+' '+(i===a.pos?'current':'')+' '+(S.flags[x.id]?'flagged':'')+'" data-jump="'+i+'">'+(i+1)+'</button>').join('')+'</div><div class="bar"><span class="tag">Part '+(partB(q)?'B':'A')+' · '+esc(q.subject)+'</span>'+tags(q)+'</div><div class="stem">'+esc(qText(q,'stem'))+'</div>'+originalQuestion(q)+'<div class="options">'+[...qText(q,'options'),'Not attempted (E)'].map((x,i)=>'<label class="opt '+(v===i?'selected':'')+'"><input type="radio" name="mAnswer" value="'+i+'" '+(v===i?'checked':'')+'><span><b>'+letter(i)+'.</b> '+esc(x)+'</span></label>').join('')+'</div><div class="controls"><button id="mprev" class="secondary" '+(a.pos===0?'disabled':'')+'>← Previous</button><button id="clear" class="secondary">Clear circle</button><button id="mnext" '+(a.pos===list.length-1?'disabled':'')+'>Next →</button></div></section>';
 app.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>{a.pos=+b.dataset.jump;save();renderMocks()});app.querySelectorAll('[name=mAnswer]').forEach(el=>el.onchange=()=>{a.answers[q.id]=+el.value;save();renderMocks()});bindTags(renderMocks);
 $('mprev').onclick=()=>{a.pos--;save();renderMocks()};$('mnext').onclick=()=>{a.pos++;save();renderMocks()};$('clear').onclick=()=>{delete a.answers[q.id];save();renderMocks()};$('submit').onclick=()=>{let blanks=list.length-Object.keys(a.answers).length;if(localConfirm('Submit? '+blanks+' question(s) have no circle marked. E means not attempted. Blank circles are penalized under the 2025 rule.'))finishMock(false)};
 timer=setInterval(()=>{if(Date.now()>=a.deadline){finishMock(true);return}let el=$('clock');if(el)el.textContent=formatTime(a.deadline-Date.now())},500);
}
function finishMock(auto){
 if(!profile)return;if(timer)clearInterval(timer);let a=S.active,m=mockById(a?.id);if(!a||!m)return;let list=getMockQuestions(m),r={id:m.id,when:Date.now(),elapsed:Date.now()-a.start,answers:{...a.answers},correct:0,wrong:0,skipped:0,blank:0,score:0,auto:!!auto};
 for(const q of list){let v=a.answers[q.id];if(v===4)r.skipped++;else if(!Number.isInteger(v))r.blank++;else if(correct(q,v)){r.correct++;if(S.wrong[q.id]){S.wrong[q.id].mastered=true;S.wrong[q.id].when=Date.now()}}else{r.wrong++;S.wrong[q.id]={count:(S.wrong[q.id]?.count||0)+1,mastered:false,when:Date.now()}}}
 r.score=r.correct-(r.wrong+r.blank)/3;r.disqualified=r.blank>list.length*.10;S.history.unshift(r);S.active=null;save();review=r;stats();renderMockReview(r)
}
function renderMockReview(h){let m=mockById(h.id),list=getMockQuestions(m);app.innerHTML='<section class="panel"><div class="bar"><h2>'+esc(m?.title||h.id)+' result</h2><button id="backMocks" class="secondary">All mocks</button></div><div class="score">'+h.score.toFixed(2)+' / '+list.length+'</div><p>'+h.correct+' correct · '+h.wrong+' wrong · '+h.skipped+' E/not attempted · '+h.blank+' blank</p>'+(h.disqualified?'<div class="note warn">More than 10% questions blank: disqualification under the 2025 paper instructions. Practice score shown for revision.</div>':'')+'<p class="small">Blank circles and wrong answers carry −⅓; E carries zero. Out-of-syllabus tags affect analytics, not the raw mock score.</p></section><section class="panel"><h2>Question review</h2>'+list.map((q,i)=>{let v=h.answers[q.id];return '<details><summary>'+String(i+1).padStart(3,'0')+' · '+(v===4?'E / skipped':!Number.isInteger(v)?'Blank':correct(q,v)?'✓ Correct':'✗ Wrong')+' · '+esc(q.subject)+' / '+esc(q.topic)+'</summary>'+source(q)+tags(q)+'<div class="stem">'+esc(qText(q,'stem'))+'</div>'+originalQuestion(q)+'<ol type="A">'+qText(q,'options').map((x,j)=>'<li class="'+(j===q.answer?'good':v===j?'bad':'')+'">'+esc(x)+'</li>').join('')+'</ol><p><b>Correct: '+letter(q.answer)+'.</b> '+esc(qText(q,'explanation'))+'</p></details>'}).join('')+'</section>';bindTags(()=>{let opened=[...app.querySelectorAll('details')].map(x=>x.open);renderMockReview(h);app.querySelectorAll('details').forEach((el,i)=>el.open=opened[i])});$('backMocks').onclick=()=>{review=null;renderMocks()}}
function renderConnections(){const pool=CONN.filter(g=>S.subject==='All subjects'||g.subject===S.subject||g.items.some(id=>byId.get(id)?.subject===S.subject));let list=pool.filter(g=>(connRelation==='All connections'||(connRelation==='Same fact repeated'?g.relation==='same_fact':g.relation==='concept'))&&(connChapter==='All chapters'||g.topic===connChapter)&&(!connSearch||searchLocalized([g.title,g.subject,g.topic,g.explanation,...g.items.map(i=>byId.get(i)?.exam)],connSearch)));const f=pool.filter(g=>g.relation==='same_fact').length,c=pool.length-f,ids=new Set(pool.flatMap(g=>g.items));const sel=(id,vals,v)=>'<select id="'+id+'" aria-label="'+id+'">'+vals.map(x=>'<option '+(x===v?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select>';let n=20;if(filters.connLimit)n=filters.connLimit;const shown=list.slice(0,n);app.innerHTML='<section class="panel"><h2>Repeated PYQs & Cross-exam Connections</h2><p class="muted">Actual question references grouped across distinct RPSC papers. Same fact means the same factual answer/relationship is tested; related concept means a narrower shared topic with different facts or question wording. Broad chapter overlap is not counted as a repeat. Sources and keys are visible on each member. These are study links, not guarantees of future repetition.</p><div class="stats"><div class="stat"><b>'+f+'</b><small>Same-fact groups</small></div><div class="stat"><b>'+c+'</b><small>Concept groups</small></div><div class="stat"><b>'+ids.size+'</b><small>Connected PYQs</small></div><div class="stat"><b>'+pool.length+'</b><small>All groups</small></div></div><div class="actions" style="margin-top:12px"><a class="button" href="'+pdfURL(D.manifest?.connected||'connected-pyqs.pdf')+'" download>Download connected PYQ bundle</a><a class="button secondary" href="'+pdfURL(D.manifest?.crossPYQ||'cross-pyq-all.pdf')+'" download>Other RPSC PYQ bundle</a></div><div class="filters"><input id="connSearch" placeholder="Search concept or exam" value="'+esc(connSearch)+'">'+sel('connRelation',['All connections','Same fact repeated','Related concept'],connRelation)+sel('connChapter',['All chapters',...unique(pool.map(g=>g.topic))],connChapter)+'</div><p class="small">'+list.length+' matching groups</p></section><section class="panel">'+(shown.map(g=>'<details><summary><span class="tag">'+(g.relation==='same_fact'?'Same fact':'Related concept')+'</span> '+esc(g.title)+' · '+g.examCount+' papers · '+g.items.length+' Q</summary><p class="small">'+esc(g.subject)+' · '+esc(g.topic)+'</p><p>'+esc(g.explanation)+'</p>'+g.items.map(id=>byId.get(id)).filter(Boolean).map(q=>'<div class="card" style="margin:8px 0"><b>'+esc(q.exam)+' · Q'+esc(q.questionNumber)+'</b><p>'+esc(qText(q,'stem'))+'</p><p class="small">'+esc(q.keyStatus||'')+' '+(safeLink(q.source)?'<a href="'+esc(q.source)+'" target="_blank" rel="noopener">Paper ↗</a> ':'')+(safeLink(q.answerKey)?'<a href="'+esc(q.answerKey)+'" target="_blank" rel="noopener">Key ↗</a>':'')+'</p><a href="#pyq?connection='+encodeURIComponent(g.id)+'&question='+encodeURIComponent(q.id)+'">Solve this question</a></div>').join('')+'<a class="button" href="#pyq?connection='+encodeURIComponent(g.id)+'">Practice all linked questions</a></details>').join('')||'<p class="empty">No groups match this selection. Try another subject or broader filter.</p>')+(list.length>n?'<button id="moreConn" class="secondary">Show more ('+(list.length-n)+' remaining)</button>':'')+'</section>';for(const id of ['connSearch','connRelation','connChapter']){let el=$(id);el[id==='connSearch'?'oninput':'onchange']=()=>{let val=el.value;let caret=el.selectionStart;if(id==='connSearch')connSearch=val;else if(id==='connRelation')connRelation=val;else connChapter=val;filters.connLimit=20;renderConnections();if(id==='connSearch'){$('connSearch').focus();$('connSearch').setSelectionRange(caret,caret)}}}if($('moreConn'))$('moreConn').onclick=()=>{filters.connLimit=n+20;renderConnections()}}
function renderAnalysis(){
 const papers=D.history?.papers||[];
 const counts=(D.history?.subjectRows||[]).filter(s=>S.subject==='All subjects'||s.subject===S.subject);
 const trend=(D.history?.trend||[]).filter(allowedSubject);
 const style=D.history?.patterns||[];const micro=(D.history?.microtrend||[]).filter(r=>S.subject==='All subjects'||r.subject===S.subject);
 app.innerHTML='<section class="panel"><h2>Historical EO/RO paper analysis</h2><p class="muted">3 printed papers from the same recruitment cycle: 2023 shifts were cancelled; 2025 re-exam is the valid selection paper. Model keys for cancelled shifts, final key for re-exam. Frequencies below count printed questions, not guaranteed future weightage.</p><div class="grid">'+papers.map(p=>'<article class="card"><h3>'+esc(p.label||p.exam||p.name)+'</h3><p class="small">'+esc(p.date||'')+' · '+esc(p.status||'')+'</p><p><b>'+esc(p.printed??120)+' printed</b> · '+esc(p.captured??p.count??'')+' captured</p><p>'+esc(p.keyStatus||'')+'</p>'+(safeLink(p.source||p.paper)?'<a href="'+esc(p.source||p.paper)+'" target="_blank" rel="noopener">Question paper ↗</a> ':'')+(safeLink(p.answerKey)?'<a href="'+esc(p.answerKey)+'" target="_blank" rel="noopener">Key ↗</a>':'')+'</article>').join('')+'</div><p class="small">'+esc(D.history?.caveat||'Categories are our question-level analysis; some multi-topic questions have one primary category. Historical topical gaps are not predictions.')+'</p><a class="button" href="'+pdfURL(D.manifest?.analysis||'historical-analysis.pdf')+'" download>Download analysis PDF</a></section><section class="panel"><h2>Subject & paper distribution</h2>'+table(['Subject',...papers.map(p=>p.short||p.label||''),'Total'],counts.map(r=>[r.subject,...(r.counts||[]),r.total]))+'</section><section class="panel"><h2>Question-setting formats</h2>'+(style.length?table(['Format',...papers.map(p=>p.short||p.label||''),'Total'],style.map(r=>[r.pattern,...r.counts,r.total])):'<p>Classification unavailable.</p>')+'<p class="note">Practice strategy: master recurring concepts, assess once-asked and syllabus gaps, and mix assertion–reason, multi-statement, matching, chronology and application. Do not use 2023 cancelled keys as an official final result.</p></section><section class="panel"><h2>Topic coverage: repeat, once, gap</h2><p class="muted">Chapter-level coding across the 3 printed papers. Expand each subject to inspect question references. The detailed microtopic practice filter uses a conservative text match, so a gap means not identified rather than definitely unasked.</p>'+
 ['Repeated','Once asked','Not identified'].map(g=>'<span class="tag">'+g+': '+trend.filter(r=>r.status===g).length+'</span> ').join('')+'<div class="filters"><input id="trendSearch" placeholder="Search mapped topics"><select id="trendStatus"><option>All groups</option><option>Repeated</option><option>Once asked</option><option>Not identified</option></select></div><div id="trendList">'+subjects.filter(s=>S.subject==='All subjects'||s.name===S.subject).map(s=>'<details open class="trendblock"><summary>'+esc(s.name)+'</summary><div class="scroll"><table><thead><tr><th>Mapped topic</th><th>2023 I</th><th>2023 II</th><th>2025</th><th>Category</th></tr></thead><tbody>'+trend.filter(t=>t.subject===s.name).map(r=>'<tr data-status="'+esc(r.status)+'"><td>'+esc(r.topic)+'</td>'+r.refs.map(x=>'<td>'+esc(x.join(', ')||'—')+'</td>').join('')+'<td>'+esc(r.status)+'</td></tr>').join('')+'</tbody></table></div></details>').join('')+'</div></section><section class="panel"><h2>Exact mapped historical microtopics</h2><p class="muted">Specific concepts from actual questions (normalized labels); repeats count distinct printed papers, not identical wording.</p><details><summary>Repeated microtopics ('+micro.filter(r=>r.status==='Repeated').length+')</summary>'+table(['Subject','Micro-topic','2023-I','2023-II','2025'],micro.filter(r=>r.status==='Repeated').map(r=>[r.subject,r.topic,...r.refs.map(x=>x.join(', ')||'—')]))+'</details><details><summary>Once-asked microtopics ('+micro.filter(r=>r.status==='Once asked').length+')</summary>'+table(['Subject','Micro-topic','2023-I','2023-II','2025'],micro.filter(r=>r.status==='Once asked').map(r=>[r.subject,r.topic,...r.refs.map(x=>x.join(', ')||'—')]))+'</details></section>';
 const run=()=>{let s=$('trendStatus').value,search=$('trendSearch').value.toLowerCase();app.querySelectorAll('.trendblock').forEach(block=>{let k=0;block.querySelectorAll('tbody tr').forEach(row=>{let b=(s==='All groups'||s===row.dataset.status)&&row.textContent.toLowerCase().includes(search);row.hidden=!b;k+=Number(b)});block.hidden=!k})};$('trendSearch').oninput=run;$('trendStatus').onchange=run;
}
function performanceData(scope){
 let map=new Map();
 function entry(q,r,attempts,right,when){if(S.oos[q.id]||!allowedSubject(q)||isDeleted(q))return;let key=q.subject+' · '+q.topic;let t=map.get(key)||{subject:q.subject,topic:q.topic,right:0,wrong:0,distinct:new Set(),latest:new Map()};t.right+=right;t.wrong+=attempts-right;t.distinct.add(q.id);if(!t.latest.has(q.id)||t.latest.get(q.id).when<=when)t.latest.set(q.id,{r,when});map.set(key,t)}
 if(scope!=='Mocks')for(const [id,a] of Object.entries(S.practice)){let q=byId.get(id);if(q)entry(q,!!a.last,(a.correct||0)+(a.wrong||0),a.correct||0,a.when||0)}
 if(scope!=='Practice')for(const h of [...S.history].reverse())for(const [id,v] of Object.entries(h.answers||{})){let q=byId.get(id);if(q&&Number.isInteger(v)&&v<4)entry(q,correct(q,v),1,correct(q,v)?1:0,h.when||0)}
 return [...map.values()].map(t=>{let attempted=t.right+t.wrong,acc=attempted?100*t.right/attempted:0,latest=[...t.latest.values()].filter(x=>x.r).length*100/t.distinct.size;return{...t,attempted,acc,latest,n:t.distinct.size,rating:t.distinct.size<10?'Need 10':acc>=80&&latest>=85?'Strong':acc<65||latest<65?'Weak':'Improve'}}).sort((a,b)=>a.acc-b.acc)
}
function renderProgress(){let scope=filters.performanceScope||'Combined';let d=performanceData(scope),total=d.reduce((n,t)=>n+t.attempted,0),right=d.reduce((n,t)=>n+t.right,0),weak=d.filter(t=>t.rating==='Weak');
 app.innerHTML='<section class="panel"><h2>'+esc(profile)+' — Performance dashboard</h2><p class="muted">Practice and mock attempts are both included. Out of Syllabus questions are excluded retroactively, raw mock score unchanged. Strong/weak needs at least 10 distinct attempts (latest ≥85% and all ≥80% strong; under 65% weak).</p><select id="pScope">'+['Combined','Practice','Mocks'].map(x=>'<option '+(x===scope?'selected':'')+'>'+x+'</option>').join('')+'</select><div class="stats" style="margin-top:12px"><div class="stat"><b>'+total+'</b><small>Scored attempts</small></div><div class="stat"><b>'+(total?Math.round(right*100/total):0)+'%</b><small>Accuracy</small></div><div class="stat"><b>'+weak.length+'</b><small>Weak topics</small></div><div class="stat"><b>'+Object.keys(S.oos).length+'</b><small>Excluded</small></div></div></section><section class="panel"><h2>Chapter-wise accuracy</h2><div class="scroll"><table><thead><tr><th>Subject / chapter</th><th>Distinct</th><th>Correct</th><th>Wrong</th><th>All %</th><th>Latest %</th><th>Rating</th><th>Study</th></tr></thead><tbody>'+d.map(t=>'<tr><td>'+esc(t.subject+' · '+t.topic)+'</td><td>'+t.n+'</td><td>'+t.right+'</td><td>'+t.wrong+'</td><td>'+Math.round(t.acc)+'%</td><td>'+Math.round(t.latest)+'%</td><td class="'+(t.rating==='Strong'?'good':t.rating==='Weak'?'bad':'warn')+'">'+t.rating+'</td><td><button class="secondary" data-revsub="'+esc(t.subject)+'">Practice</button></td></tr>').join('')+'</tbody></table></div>'+(d.length?'':'<p class="empty">Attempt questions to generate your analysis.</p>')+'</section>';
 $('pScope').onchange=()=>{filters.performanceScope=$('pScope').value;renderProgress()};app.querySelectorAll('[data-revsub]').forEach(b=>b.onclick=()=>{S.subject=b.dataset.revsub;save();openTab('pyq')});
}
function renderPDFs(){
 const m=D.manifest||{}, items=(D.downloads||[]).filter(x=>!x.subject||S.subject==='All subjects'||x.subject===S.subject);
 app.innerHTML='<section class="panel"><h2>Download PDFs & OMR</h2><p class="muted">A4 printable books, two-column question sets, answer keys, subject-wise downloads and full mock collection. Compact question PDFs target 25 questions per side (13 + 12 columns). Original 2026 training questions and historical PYQs remain labelled.</p><div class="actions">'+[["All notes",m.notesAll],["All EO/RO & related PYQs",m.pyqAll],["Other RPSC PYQs",m.crossPYQ],["Connected / repeated PYQs",m.connected],["All original practice",m.patternAll],["All full mocks",m.mocksAll],["Historical analysis",m.analysis]].filter(x=>x[1]).map(([label,url])=>'<a class="button" href="'+pdfURL(esc(url))+'" download>'+esc(label)+' PDF</a>').join('')+'</div></section><section class="panel"><h2>Subject, chapter & OMR files</h2><div class="grid">'+items.map(x=>'<article class="card"><span class="tag">'+esc(x.subject||x.kind||'Printable')+'</span><h3>'+esc(x.title)+'</h3><p class="small">'+esc(downloadDetail(x))+'</p><a class="button" href="'+pdfURL(esc(x.file))+'" download>Download PDF</a></article>').join('')+'</div></section>';
}
$('theme').onclick=()=>{S.theme=document.body.classList.toggle('light')?'light':'dark';save()};
$('export').onclick=()=>{const blob=new Blob([JSON.stringify({format:'RPSC_EORO_PROGRESS',version:1,profile,state:S})],{type:'application/json'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='EO_RO_'+profile+'_progress_'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
$('import').onchange=async()=>{let f=$('import').files[0],target=profile;if(!f||!target)return;try{let j=JSON.parse(await f.text());if(profile!==target)throw Error('Profile changed during restore. Please try again.');if(j.format!=='RPSC_EORO_PROGRESS'||!j.state||!Array.isArray(j.state.history))throw Error('Invalid EO/RO backup');if(j.profile&&j.profile!==target)throw Error('This backup belongs to '+j.profile+'. Switch to that profile before restoring.');if(!localConfirm('Restore this backup, replacing only '+target+'’s EO/RO progress?'))return;S=normalizeState(j.state);for(let k of ['practice','wrong','flags','oos']){if(!S[k]||typeof S[k]!=='object'||Array.isArray(S[k]))S[k]={};S[k]=Object.fromEntries(Object.entries(S[k]).filter(([id])=>byId.has(id)))}S.history=S.history.filter(h=>mockById(h.id));if(S.active&&!mockById(S.active.id))S.active=null;save();document.body.classList.toggle('light',S.theme==='light');route()}catch(e){localAlert(e.message)}finally{$('import').value=''}};

// Hindi/English UI localization. Question IDs, option positions, sources and profile storage remain unchanged.
const UI_HI=window.EORO_UI_HI||{};
const LKEY='rpsc.eoro.locale.v1';
let locale='en', loadedHindi=false, loadingHindi=null;
try{locale=localStorage.getItem(LKEY)==='hi'?'hi':'en'}catch{}
let hMap=new Map(Object.entries(UI_HI)), hQs=new Map();
const hDataKeys=new Set(['name','subject','topic','microtopic','stem','options','explanation','exam','keyStatus','pattern','difficulty','historicalTopic','trend','summary','bullets','headers','rows','title','syllabus','label','short','status','date','caveat','detail','method','warnings','trendMicrotopic','answerStatus']);
function setupHindi(){
 const H=window.EORO_HINDI;if(!H)return false;
 function walk(e,h,parent){
  if(e==null||h==null)return;
  if(Array.isArray(e)&&Array.isArray(h)){for(let i=0;i<e.length;i++)walk(e[i],h[i],parent);return}
  if(typeof e==='object'&&typeof h==='object'){for(const k of Object.keys(e))walk(e[k],h[k],k);return}
  if(typeof e==='string'&&typeof h==='string'&&hDataKeys.has(parent)&&e!==h&&!hMap.has(e))hMap.set(e,h);
 }
 walk(D,H,null);hQs=new Map((H.questions||[]).map(q=>[q.id,q]));loadedHindi=hQs.size===qs.length;return loadedHindi;
}
function hiLoad(){
 if(loadedHindi||setupHindi())return Promise.resolve(true);
 if(loadingHindi)return loadingHindi;
 loadingHindi=new Promise((resolve,reject)=>{
  let sc=document.createElement('script');sc.src='data-hi.js?v=2';sc.onload=async()=>{try{if(window.EORO_HINDI_READY)await window.EORO_HINDI_READY;setupHindi()?resolve(true):reject(new Error('Incomplete Hindi data'));}catch(e){reject(e)}};sc.onerror=()=>reject(new Error('Hindi data unavailable'));document.head.appendChild(sc);
 }).catch(()=>{loadingHindi=null;return false});
 return loadingHindi;
}
function qText(q,k){if(locale==='hi'&&loadedHindi){const x=hQs.get(q.id);if(x&&x[k]!==undefined&&x[k]!==null)return x[k]}return q[k]}
function localizedPdf(f){
 if(locale!=='hi'||!loadedHindi||!f||!f.endsWith('.pdf')||/^hi-/.test(f))return f;
 return window.EORO_HI_FILES?.includes(f)?'hi-'+f:f;
}
const phraseKeys=Object.keys(UI_HI).filter(s=>s.length>2&&!/[\u0900-\u097f]/.test(s)).sort((a,b)=>b.length-a.length);
const labelKeys=[]; let matchRegex=null;
function literalEscape(s){return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}
function corpusRegex(){
 // Only short human-facing labels, not all thousands of stems. Exact matching handles content separately.
 if(matchRegex)return matchRegex;
 let keys=new Set(phraseKeys);
 for(let k of hMap.keys())if(k.length>=4&&k.length<=95&&/[A-Za-z]/.test(k)&&!/\n/.test(k))keys.add(k);
 let sorted=[...keys].sort((a,b)=>b.length-a.length);
 matchRegex=new RegExp('(?<![A-Za-z0-9])(?:'+sorted.map(literalEscape).join('|')+')(?![A-Za-z0-9])','g');return matchRegex;
}
const displayOne=(s)=>hMap.get(s)??s;
function trString(s){
 if(locale!=='hi'||!loadedHindi||typeof s!=='string'||!s.trim())return s;
 let t=s.trim();let exact=hMap.get(t);if(exact!==undefined)return s.replace(t,()=>exact);if(/[\u0900-\u097f]/.test(t))return s;
 // Composite labels and runtime counts: retain values and units, translate visible surrounding labels.
 if(t.length>450)return s;
 let out=s.replace(corpusRegex(),m=>hMap.get(m)||m);
 // Count- and punctuation-aware labels not otherwise captured.
 out=out.replace(/\bmatching questions\b/g,'मिलान वाले प्रश्न').replace(/\bchapter notes\b/g,'अध्याय नोट्स').replace(/\bmatching groups\b/g,'मिलान वाले समूह').replace(/\bchapters\b/g,'अध्याय').replace(/\bremaining\b/g,'शेष').replace(/\bdifferent papers\b/g,'अलग प्रश्नपत्र').replace(/\bpapers\b/g,'प्रश्नपत्र').replace(/\bprinted\b/g,'मुद्रित').replace(/\bcaptured\b/g,'संग्रहित').replace(/\brelated\b/g,'संबंधित').replace(/\boriginal\b/g,'स्वनिर्मित').replace(/\bright\b/g,'सही').replace(/\bwrong\b/g,'गलत').replace(/\bblank\b/g,'रिक्त').replace(/\bskipped\b/g,'छोड़े').replace(/\bBest:\s*/g,'सर्वश्रेष्ठ: ').replace(/\bcircles marked\b/g,'गोले भरे गए').replace(/\bresult\b/g,'परिणाम').replace(/\bSame fact repeated\b/g,'समान तथ्य दोहराया गया').replace(/\bPYQ-only\b/g,'केवल विगत प्रश्न').replace(/\bsource-linked questions\b/g,'स्रोत-आधारित प्रश्न').replace(/\bA4 sides\b/g,'A4 तरफ़');
 return out;
}
const nodeOriginal=new WeakMap(), attrOriginal=new WeakMap();let pauseLocalize=false;
function localize(root=document.body){
 if(!root||pauseLocalize)return;
 pauseLocalize=true;
 try{
  const tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(n){return n.parentElement?.closest('script,style,[data-no-localize]')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}});
  let n;while(n=tw.nextNode()){
   const known=nodeOriginal.get(n);
   const v=n.nodeValue;if(!v||!v.trim())continue;
   let original=known&&known.last===v?known.original:v;
   const translated=trString(original);
   nodeOriginal.set(n,{original,last:translated});
   if(translated!==v){if(n.parentElement?.tagName==='OPTION'&&!n.parentElement.hasAttribute('value'))n.parentElement.value=original; n.nodeValue=translated;}
  }
  for(const a of root.querySelectorAll?.('a[href*="pdf-download.html?file="]')||[])a.removeAttribute('download');
  const list=root.querySelectorAll?.('input[placeholder],select[aria-label],button[aria-label],a[title],button[title],nav[aria-label]')||[];
  for(const el of list){let record=attrOriginal.get(el)||{};for(const k of ['placeholder','aria-label','title']){
    let v=el.getAttribute(k);if(v===null)continue;let original=record[k]&&record[k].last===v?record[k].original:v;
    let translated=trString(original);record[k]={original,last:translated};if(v!==translated)el.setAttribute(k,translated);
   }attrOriginal.set(el,record)}
 }finally{pauseLocalize=false}
}
let locQueued=false;
const observer=new MutationObserver(()=>{if(!locQueued&&locale==='hi'&&loadedHindi){locQueued=true;queueMicrotask(()=>{locQueued=false;localize()})}});
observer.observe(document.body,{childList:true,subtree:true});
function langControls(){
 document.documentElement.lang=locale;
 const sw=document.getElementById('languageSwitch');
 if(sw){sw.value=locale;sw.setAttribute('aria-label',locale==='hi'?'भाषा':'Language');}
 const badge=document.getElementById('translationNotice');
 if(badge)badge.hidden=locale!=='hi'||!loadedHindi;
}
async function setLanguage(lang,{initial=false}={}){
 if(lang!=='en'&&lang!=='hi')return;
 const sw=document.getElementById('languageSwitch');
 if(lang==='hi'&&!loadedHindi){
  if(sw)sw.disabled=true;
  let status=document.getElementById('langStatus');if(status){status.hidden=false;status.textContent='हिंदी अनुवाद लोड हो रहा है…'}
  let ok=await hiLoad();
  if(sw)sw.disabled=false;
  if(status)status.hidden=true;
  if(!ok){locale='en';langControls();if(sw)sw.value='en';if(!initial)alert('हिंदी लोड नहीं हुई। कृपया फिर प्रयास करें।');return;}
  matchRegex=null;
 }
 locale=lang;
 try{localStorage.setItem(LKEY,locale)}catch{}
 langControls();if(profile)render();localize();
}
function searchLocalized(vals,search){return vals.map(v=>String(v??'')+' '+(locale==='hi'?trString(String(v??'')):'' )).join(' ').toLowerCase().includes(search.toLowerCase())}
function localConfirm(s){return confirm(trString(s))}
function localAlert(s){return alert(trString(s))}
function initLocale(){
 const sw=document.getElementById('languageSwitch');if(sw)sw.onchange=()=>setLanguage(sw.value);
 const wanted=locale;locale='en';langControls();
 if(wanted==='hi')setLanguage('hi',{initial:true});else localize();
}

function downloadDetail(x){let d=window.EORO_PDF_COUNTS?.[locale]?.[x.file];if(!d)return x.detail||'';if(locale==='hi')return d.questions?d.questions+' प्रश्न · '+d.pages+' A4 तरफ़ (उत्तर कुंजी सहित)':d.pages+' A4 तरफ़';return d.questions?d.questions+' questions · '+d.pages+' A4 sides (incl. answer key)':d.pages+' A4 sides'}
function originalQuestion(q){if(locale!=='hi'||!loadedHindi||qText(q,'stem')===q.stem)return '';return '<details class="original-question" data-no-localize><summary>मूल English प्रश्न / विकल्प देखें</summary><div class="small">'+esc(q.stem)+'</div><ol type="A">'+q.options.map(o=>'<li>'+esc(o)+'</li>').join('')+'</ol></details>'}
initLocale();
