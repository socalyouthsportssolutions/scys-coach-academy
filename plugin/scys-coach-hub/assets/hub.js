/* SCYS Coach Academy: one interface, WordPress account storage or explicit local preview. */
(() => {
 'use strict';
 const root = document.getElementById('scys-hub');
 if (!root) return;
 const config = window.SCYS_HUB || {mode:'preview'};
 const demo = config.mode !== 'wordpress';
 const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fresh = () => ({completed:[],attempts:{},reflections:{},age:'U8'});
 let catalogue, me, view = 'dashboard', detailId = '', catalogueAll;
 const details = new Map(), loadedMedia = new Map();
 let library = {search:'',age:'all',theme:'all'};
 const drafts = {};
 let saving=false, reviewPage=1;
 const storeKey = 'scys-coach-hub-preview-v1';
 const persons = {coach:{id:101,assignedMentor:103,name:'Coach preview',track:'coach',canReview:false},volunteer:{id:102,assignedMentor:103,name:'Volunteer preview',track:'volunteer',canReview:false},mentor:{id:103,name:'Mentor preview',track:'coach',canReview:true},admin:{id:104,name:'Coordinator preview',track:'coach',canReview:true,canCoordinate:true}};
 let person = 'coach';
 const support=window.SCYSCreateMentoring({root,demo,request,getMe:()=>me,getCatalogue:()=>catalogue,esc,status});
 function readStore() { try { return JSON.parse(localStorage.getItem(storeKey) || '{}'); } catch { throw new Error('Preview storage is unavailable or unreadable. Use a browser window that allows local storage.'); } }
 function assignedPreviewLearners() {
  const store=readStore();
  if(!me.canReview || store.person!==person)return [];
  return Object.entries(persons)
   .filter(([,learner])=>learner.assignedMentor===me.id)
   .map(([key,learner])=>({...learner,key,state:store[key]||fresh()}));
 }
 function assignedPreviewLearner(userId) {
  const learner=assignedPreviewLearners().find(user=>user.id===userId);
  if(!learner)throw Error('Only the assigned manager can review this coach’s work.');
  return learner;
 }
 function writeStore(data) { try {localStorage.setItem(storeKey, JSON.stringify(data));} catch {throw new Error('Your change was not saved. Browser storage is blocked or full.');} }
 async function request(path, body) {
  const [route,query]=path.split('?');
  const url=new URL(config.api+route,document.baseURI);
  new URLSearchParams(query).forEach((value,key)=>url.searchParams.set(key,value));
  const response = await fetch(url, {method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-WP-Nonce':config.nonce},...(body?{body:JSON.stringify(body)}:{})});
  let data; try {data=await response.json();} catch {throw new Error('The server returned an unexpected response. Your change has not been confirmed.');}
  if (!response.ok) {
   if (response.status===401 || data.code==='rest_cookie_invalid_nonce') throw new Error('Your sign-in session has expired. Reload this page and sign in again. Unsaved changes stay on this page until you reload.');
   const error=new Error(data.message || 'The request could not be completed. Please retry.');
   error.status=response.status;throw error;
  }
  return data;
 }
 function filterCatalogue(data, track) {
  const learningPathways=data.learningPathways.filter(p=>p.tracks.includes(track));
  const courseIds=[...new Set(learningPathways.flatMap(p=>p.courseIds))];
  const courses=courseIds.map(id=>data.courses.find(x=>x.id===id)).filter(Boolean);
  const categoryIds=[...new Set(courses.flatMap(c=>c.categoryIds))];
  const categories=categoryIds.map(id=>data.categories.find(x=>x.id===id)).filter(Boolean);
  const lessonIds=[...new Set(categories.flatMap(c=>c.lessonIds))];
  const lessons=lessonIds.map(id=>data.lessons.find(x=>x.id===id)).filter(Boolean);
  return {...data,learningPathways,courses,categories,lessons,tasks:data.tasks.filter(x=>x.tracks.includes(track))};
 }
 async function previewRequest(path) {
  const response=await fetch(path,{cache:'no-store'});
  if(!response.ok)throw new Error('This content could not be loaded. Please retry.');
  try{return await response.json();}catch{throw new Error('The content file could not be read. Please retry.');}
 }
 async function loadDetail(group,id) {
  if(!catalogue[group].some(x=>x.id===id))throw new Error('This item is not available in your pathway.');
  const key=group+'/'+id;
  if(!details.has(key)) {
   const data=demo?await previewRequest('./content/'+key+'.json'):await request(key);
   details.set(key,data);
  }
  const data=details.get(key),ids=data.mediaIds||[data.mediaId].filter(Boolean);
  await Promise.all(ids.map(async mediaId=>{
   if(loadedMedia.has(mediaId))return;
   const descriptor=catalogue.media.find(x=>x.id===mediaId);if(!descriptor)return;
   if(demo)loadedMedia.set(mediaId,{...descriptor,src:'./content/media/'+descriptor.file});
   else loadedMedia.set(mediaId,{...descriptor,...await request('media/'+mediaId)});
  }));
  return data;
 }
 async function load() {
  if (demo) {
   if (!catalogueAll) {if(config.catalogue)catalogueAll=config.catalogue;else catalogueAll=await previewRequest('./catalogue.json');}
   const data=readStore();person=data.person || 'coach';if(!persons[person])person='coach';
   me={...persons[person],state:data[person] || fresh()};catalogue=filterCatalogue(catalogueAll,me.track);
  } else { [catalogue,me]=await Promise.all([request('catalogue'),request('me')]);catalogue=filterCatalogue(catalogue,me.track); }
 }
 function saveDemo(state, who=person) {const data=readStore();data[who]=state;data.person=person;writeStore(data);return state;}
 async function submitQuiz(lessonId,answers) {
  if(!demo)return request('quiz',{lessonId,answers});
  const lesson=details.get('lessons/'+lessonId);if(!lesson)throw new Error('This lesson is not in your pathway.');
  const feedback=lesson.quiz.map((q,i)=>({correct:answers[i]===q.correct,explanation:q.explanation}));
  const score=feedback.filter(x=>x.correct).length,passed=score===lesson.quiz.length;
  const state=structuredClone(me.state);state.attempts[lessonId]={score,total:lesson.quiz.length,at:new Date().toISOString()};
  if(passed&&!state.completed.includes(lessonId))state.completed.push(lessonId);
  saveDemo(state);return {score,total:lesson.quiz.length,passed,feedback,state};
 }
 async function saveReflection(taskId,text) {
  if(!demo)return request('reflection',{taskId,text});
  if(!catalogue.tasks.some(x=>x.id===taskId))throw new Error('This task is not in your pathway.');
  if(text.trim().length<20||text.length>12000)throw new Error('Write a reflection of 20 to 12,000 characters.');
  const state=structuredClone(me.state),previous=state.reflections[taskId];
  if(previous?.text!==text.trim())state.reflections[taskId]={text:text.trim(),submittedAt:new Date().toISOString(),revision:crypto.randomUUID(),status:'submitted',review:null};
  return saveDemo(state);
 }
 const getMedia=id=>loadedMedia.get(id);
 function media(id) {const item=getMedia(id);return item?`<figure class="hub-figure"><img src="${esc(item.src)}" alt="${esc(item.alt)}" loading="lazy"><figcaption>${esc(typeof item.sourceRef==='string'?item.sourceRef:sourceText([item.sourceRef]))}</figcaption></figure>`:'';}
 function sourceText(refs=[]) {return refs.map(ref=>{const source=catalogue.sources.find(x=>x.id===ref?.sourceId);return `${source?.title||ref?.sourceId||'Supplied guide'}${ref?.page?`, page ${ref.page}`:''}`;}).join(' · ');}
 function sourceBlock(refs) {return `<div class="hub-sources"><strong>Source</strong><p>${esc(sourceText(refs))}</p></div>`;}
 const done=id=>me.state.completed.includes(id);
 const requiredIds=()=>catalogue.requiredLessonIds??[...new Set(catalogue.courses.filter(c=>c.id=== (me.track==='volunteer'?'volunteer-foundations':'coach-foundations')).flatMap(lessonsForCourse))];
 function nextLesson() {
  const lessons=catalogue.lessons.filter(lesson=>requiredIds().includes(lesson.id));
  return lessons.find(lesson=>['revise','draft'].includes(me.state.learning?.[lesson.id]?.status)) ||
   lessons.find(lesson=>!me.state.learning?.[lesson.id]);
 }
 const signedOff=id=>me.state.learning?.[id]?.status==='approved';
 const reviewed=()=>catalogue.tasks.filter(x=>me.state.reflections[x.id]?.status==='approved').length;
 function button(label,action,id='',primary=false){return `<button type="button" class="hub-button${primary?' hub-button-primary':''}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;}
 function shell() {
  const navs=[['dashboard','◫','Dashboard'],['learning','▤','My learning'],['observed','◎','Observed session'],['extended','◇','Extended Learning'],...(me.canReview?[['lesson-reviews','✓','Manager sign-off']]:[]),['library','◇','Session library'],['pathway','↗','Activity pathways'],['support','◎',me.canCoordinate?'Mentoring coordination':me.canReview?'Assigned-coach mentoring':'My mentoring'],['mentoring','○',me.canReview?'Reflection review':'Practical tasks'],['research','⌕','Our foundations']];
  root.innerHTML=`<header class="hub-top"><div class="hub-mark">SCYS</div><div><div class="hub-brand">Coach Academy</div><div class="hub-tagline">The individual child at the center.</div></div><div class="hub-user"><span class="hub-identity">${esc(me.name)} · ${me.canCoordinate?'Coordinator':me.canReview?'Manager':me.track==='volunteer'?'Volunteer':'Coach'}</span>${!demo?`<a href="${esc(config.logoutUrl)}">Sign out</a>`:''}</div></header>${demo?`<div class="hub-demo"><span><strong>Interactive preview</strong> · Progress saves in this browser only. Personas simulate access; they are not real logins.</span><label>Preview as <select data-control="persona" aria-label="Preview persona"><option value="coach" ${person==='coach'?'selected':''}>Coach</option><option value="volunteer" ${person==='volunteer'?'selected':''}>Volunteer</option><option value="mentor" ${person==='mentor'?'selected':''}>Mentor</option><option value="admin" ${person==='admin'?'selected':''}>Coordinator</option></select></label></div>`:''}<div class="hub-shell"><aside class="hub-sidebar"><button type="button" class="hub-menu-toggle hub-button" data-action="toggle-menu" aria-expanded="false" aria-controls="scys-academy-navigation">Academy menu</button><nav id="scys-academy-navigation" class="hub-nav" aria-label="Coach Academy">${navs.map(([id,symbol,label])=>`<button type="button" data-action="navigate" data-id="${id}" ${id===view?'aria-current="page"':''}><span class="hub-nav-symbol" aria-hidden="true">${symbol}</span>${label}</button>`).join('')}</nav><div class="hub-sidebar-foot">Your pathway<strong>${esc(catalogue.learningPathways.map(p=>p.title).join(' · ')||'Learning to be assigned')}</strong><p style="margin-top:16px">Learn. Try. Reflect.<br>Develop with support.</p></div></aside><main><div class="hub-status" role="status" tabindex="-1" aria-live="polite"></div><div class="hub-view" tabindex="-1"></div><div class="hub-fineprint">${demo?'Preview content and assignments for review. No emails or invitations are sent.':'Learning completion and practical approval are recorded separately.'}</div></main></div>`;
  renderView();
 }
 function heading(kicker,title,description,extra=''){return `<div class="hub-heading"><div class="hub-header-text"><div class="hub-kicker">${kicker}</div><h1 tabindex="-1">${title}</h1><p class="hub-sub">${description}</p></div>${extra}</div>`;}
 function learningList(){return `<ol class="hub-list">${catalogue.lessons.filter(l=>requiredIds().includes(l.id)).map((lesson,i)=>`<li><span class="hub-number${signedOff(lesson.id)?' is-done':''}">${signedOff(lesson.id)?'✓':i+1}</span><div><button class="hub-list-title" type="button" data-action="lesson" data-id="${esc(lesson.id)}">${esc(lesson.title)}</button><div class="hub-small">${esc(learningStatus(lesson.id))} · ${lesson.minutes} min</div></div></li>`).join('')}</ol>`;}
 function dashboard() {
  const next=nextLesson(), required=requiredIds(), signed=required.filter(signedOff).length;
  const session=me.state.observedSession;
  const observationAction={draft:'Resume observed session',revise:'Revise observed session',submitted:'View submitted session',approved:'View signed-off session'};
  const primary=me.canReview?`<section class="hub-card"><h2>Manager review</h2><p class="hub-sub">Review submitted observations and lessons from your assigned coaches.</p>
   <div class="hub-actions">${button('Review submissions','navigate','lesson-reviews',true)}</div></section>`:'';
  const observation=`<section class="hub-card"><div class="hub-kicker">License to Coach</div><h2>Observed coaching session</h2>
    <p class="hub-sub">${esc(observedStatus(session))}</p>
    <p class="hub-small">Onboarding · ${signed} of ${required.length} lessons signed off</p>
    <div class="hub-actions">${button(observationAction[session?.status]||'Start observed session','navigate','observed',!me.canReview)}</div></section>`;
  const lessons=next?`<div class="hub-chip">Required learning</div><h2>${esc(next.title)}</h2><p class="hub-sub">${esc(next.summary)}</p>
    <div class="hub-actions">${button(me.state.learning?.[next.id]?'Resume lesson':'Open required lesson','lesson',next.id)}</div>
    <div class="hub-progress-label"><span>Signed off</span><span>${signed} of ${required.length} lessons</span></div>
    <progress value="${signed}" max="${required.length}" aria-label="Required lessons signed off"></progress>${learningList()}`:
    required.length?`<h2>${signed===required.length?'Onboarding signed off':'Onboarding submitted'}</h2><p class="hub-sub">${signed} of ${required.length} lessons signed off</p>${learningList()}`:
    '<h2>No required lessons assigned</h2><p class="hub-sub">Your coordinator can assign a learning pathway.</p>';
  return heading('Required learning','License to Coach','Complete onboarding and submit an observed coaching session for manager review.')+
   `<div class="hub-stack">${primary}${observation}<div class="hub-grid"><section class="hub-card">${lessons}</section><div class="hub-stack">
    <section class="hub-card"><h2>Practical development</h2><p class="hub-sub">${reviewed()} of ${catalogue.tasks.length} field tasks approved by your mentor.</p>
    <div class="hub-actions">${button('Open practical tasks','navigate','tasks')}</div></section>
    <section class="hub-card"><h2>Extended Learning</h2><p class="hub-sub">Explore optional mentoring and coaching activities.</p>
    <div class="hub-actions">${button('Open Extended Learning','navigate','extended')}</div></section></div></div></div>`;
 }
 function learningHome(type,id) {
  if(type==='lesson')return requiredIds().includes(id)?'learning':'extended';
  const ids=type==='course'?[id]:catalogue.courses.filter(course=>course.categoryIds.includes(id)).map(course=>course.id);
  return catalogue.learningPathways.some(path=>foundationPath(path)&&path.courseIds.some(course=>ids.includes(course)))?'learning':'extended';
 }
 function learningBack(type,id) {
  const home=learningHome(type,id);
  return button(home==='learning'?'← My learning':'← Extended Learning','navigate',home);
 }
 function lessonsForCourse(course){return [...new Set(course.categoryIds.flatMap(id=>catalogue.categories.find(c=>c.id===id)?.lessonIds||[]))].filter(id=>catalogue.lessons.some(l=>l.id===id));}
 function coursesFor(paths) {
  return paths.map(path=>`<section class="hub-card hub-course"><h2>${esc(path.title)}</h2><p>${esc(path.summary)}</p>${path.courseIds.map(id=>{
   const c=catalogue.courses.find(item=>item.id===id);
   return c?`<section class="hub-stage"><h3>${esc(c.title)}</h3><p>${esc(c.summary)}</p><div class="hub-actions">${button('Open course →','course',id)}</div></section>`:'';
  }).join('')}</section>`).join('');
 }
 const foundationPath=path=>['coach-development','volunteer-development'].includes(path.id);
 function learning() {
  return heading('License to Coach','Your learning pathway','Complete your assigned onboarding lessons and submit an observed coaching session.')+
   `<div class="hub-stack"><section class="hub-card"><h2>Observed coaching session</h2><p>${observedStatus(me.state.observedSession)}</p>
   <div class="hub-actions">${button('Open observed session','navigate','observed')}</div></section><section class="hub-card"><h2>Required learning</h2>
   ${learningList()}</section>${coursesFor(catalogue.learningPathways.filter(foundationPath))}</div>`;
 }
 function extendedLearning() {
  const age=me.track==='coach'?`<label>Age group<select data-control="age" aria-label="Your age group">${['U6','U8','U10','U12','U14'].map(x=>`<option ${x===me.state.age?'selected':''}>${x}</option>`).join('')}</select></label>`:'';
  return heading('Optional practice','Extended Learning','Explore activities and mentoring support for your coaching practice.')+
   `<div class="hub-stack"><section class="hub-card"><h2>Coaching activities</h2>${age}
    <div class="hub-actions">${button('Browse session library','navigate','library')}${button('Open activity pathway','navigate','pathway')}</div></section>
    ${coursesFor(catalogue.learningPathways.filter(path=>!foundationPath(path)))}</div>`;
 }
 function categoryProgress(category) {
  const required=category.lessonIds.filter(id=>requiredIds().includes(id));
  if(required.length)return `${required.filter(signedOff).length} of ${required.length} onboarding lessons signed off`;
  return `${category.lessonIds.filter(done).length} of ${category.lessonIds.length} learning checks complete`;
 }
 function coursePage(id){const c=catalogue.courses.find(x=>x.id===id);if(!c)return heading('Learning','Course unavailable','Return to My learning.');return learningBack('course',id)+heading('Course',esc(c.title),esc(c.summary))+`<div class="hub-card">${c.categoryIds.map(id=>{const cat=catalogue.categories.find(x=>x.id===id);return cat?`<section class="hub-stage"><span class="hub-chip">Category</span><h2>${esc(cat.title)}</h2><p>${esc(cat.summary)}</p><p class="hub-small">${categoryProgress(cat)}</p><div class="hub-actions">${button('Open category →','category',cat.id)}</div></section>`:'';}).join('')}</div>`;}
 function categoryPage(id){const c=catalogue.categories.find(x=>x.id===id);if(!c)return heading('Learning','Category unavailable','Return to My learning.');return learningBack('category',id)+heading('Category',esc(c.title),esc(c.summary))+`<div class="hub-card"><p class="hub-small">Used in: ${esc(catalogue.courses.filter(course=>course.categoryIds.includes(id)).map(x=>x.title).join(' · '))}</p><ol class="hub-list">${c.lessonIds.map((id,i)=>{const l=catalogue.lessons.find(x=>x.id===id),required=requiredIds().includes(id),complete=required?signedOff(id):done(id);return l?`<li><span class="hub-number${complete?' is-done':''}">${complete?'✓':i+1}</span><div>${button(esc(l.title),'lesson',id)}<p class="hub-small">${esc(l.minutes)} min · ${required?learningStatus(id):done(id)?'Complete':'Ready to learn'}</p><p>${esc(l.summary)}</p></div></li>`:'';}).join('')}</ol></div>`;}
 function lessonPage(id){
  const lesson=details.get('lessons/'+id);
  if(!lesson)return heading('Learning','Lesson unavailable','This lesson is not assigned to your current pathway.');
  const entry=me.state.learning?.[id];
  const stale=entry?.quizVersion&&entry.quizVersion!==lesson.quizVersion;
  return `<div class="hub-reading"><div class="hub-lesson-top">${learningBack('lesson',id)}<span class="hub-small">${esc(lesson.minutes)} min · ${done(id)?'Learning check complete':'Work through the lesson and check'}</span></div><article class="hub-card"><div class="hub-kicker">Lesson</div><h1 tabindex="-1">${esc(lesson.title)}</h1><p class="hub-sub">${esc(lesson.summary)}</p><a class="hub-link-button" href="#scys-check">Go to learning check</a>${lesson.mediaIds?.length?media(lesson.mediaIds[0]):''}${lesson.sections.map((s,i)=>`<section><h3>${esc(s.heading)}</h3>${s.html}</section>`).join('')}${(lesson.mediaIds||[]).slice(1).map(media).join('')}${lesson.takeaway?.trim()?`<div class="hub-note"><strong>Take it to the field</strong><p>${esc(lesson.takeaway)}</p></div>`:''}<h3 id="scys-check" tabindex="-1">Check your understanding</h3>${stale?'<p class="hub-note">The questions have changed since your last save. Answer the current questions before submitting.</p>':''}<p class="hub-small">Choose an answer for every question. Get all answers right to complete this learning check; explanations help you retry.</p><form data-form="quiz" data-id="${esc(id)}">${lesson.quiz.map((q,i)=>`<fieldset class="hub-question"><legend>${i+1}. ${esc(q.prompt)}</legend><div class="hub-options">${q.options.map((o,j)=>`<label class="hub-option"><input type="radio" name="q${i}" value="${j}" ${!stale&&entry?.answers?.[i]===j?'checked':''} required><span>${esc(o)}</span></label>`).join('')}</div><div data-feedback="${i}"></div></fieldset>`).join('')}<div class="hub-actions"><button class="hub-button hub-button-primary" type="submit">Check my answers</button><span class="hub-small" data-quiz-result aria-live="polite"></span></div></form>${requiredIds().includes(id)?lessonWorkflow(id):''}${sourceBlock(lesson.sourceRefs)}<div class="hub-actions">${learningBack('lesson',id)}${button('Open practical tasks →','navigate','tasks')}</div></article></div>`;
 }
 function libraryPage(){return heading('Your coaching toolkit','Session library','Find a game, understand the decisions it invites, and adapt it for the individual child.')+`<div class="hub-toolbar"><label>Find an activity<input type="search" data-control="search" value="${esc(library.search)}" placeholder="Try dribbling, 1v1 or confidence"></label><label>Age group<select data-control="filter-age"><option value="all">All ages</option>${['U6','U8','U10','U12','U14'].map(a=>`<option ${a===library.age?'selected':''}>${a}</option>`).join('')}</select></label><label>Focus<select data-control="filter-theme"><option value="all">All themes</option>${[...new Set(catalogue.resources.flatMap(r=>r.themes))].sort().map(t=>`<option ${t===library.theme?'selected':''} value="${esc(t)}">${esc(t)}</option>`).join('')}</select></label></div><p class="hub-small" data-library-count role="status" style="margin-bottom:15px"></p><div class="hub-resource-grid" data-library-results></div>`;}
 function updateLibrary(){const list=catalogue.resources.filter(r=>(library.age==='all'||r.ages.includes(library.age))&&(library.theme==='all'||r.themes.includes(library.theme))&&`${r.title} ${r.themes.join(' ')} ${r.setup}`.toLowerCase().includes(library.search.toLowerCase()));root.querySelector('[data-library-count]').textContent=`${list.length} ${list.length===1?'activity':'activities'}`;root.querySelector('[data-library-results]').innerHTML=list.length?list.map(r=>`<article class="hub-card"><span class="hub-chip">${esc(r.ages.join(' · '))}</span><h2>${esc(r.title)}</h2><p class="hub-small">${esc(r.themes.join(' · '))}</p><p>${esc(r.setup)}</p><p class="hub-small">${esc(r.minutes)} · ${esc(r.players)}</p><div class="hub-actions">${button('Open activity →','resource',r.id)}</div></article>`).join(''):'<p class="hub-empty">No activities match. Try another word, age group or focus.</p>';}
 function bullets(items){return `<ul>${(items||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;}
 function resourcePage(id){const r=details.get('resources/'+id);if(!r)return heading('Resources','Activity unavailable','Return to the session library.');return `<div class="hub-reading"><div class="hub-back">${button('← Session library','navigate','library')}</div><article class="hub-card"><div class="hub-kicker">${esc(r.ages.join(' · '))}</div><h1 tabindex="-1">${esc(r.title)}</h1><p class="hub-sub">${esc(r.themes.join(' · '))}</p>${r.mediaId?media(r.mediaId):''}<div class="hub-note"><strong>At a glance</strong><p>${esc(r.minutes)} · ${esc(r.players)}</p><p>Equipment: ${esc(r.equipment)}</p></div>${r.bodyHtml||`<h3>Set up</h3><p>${esc(r.setup)}</p><h3>How to play</h3>${bullets(r.instructions)}<h3>Offer more support</h3>${bullets(r.support)}<h3>Add more challenge</h3>${bullets(r.challenge)}<h3>What to notice</h3>${bullets(r.observe)}`}${r.adaptationsProposed?'<p class="hub-small">Some adaptations or practical setup suggestions are proposed for this hub. Adjust them to the child and setting.</p>':''}${sourceBlock(r.sourceRefs)}<div class="hub-actions">${button('Print activity','print')}${button('Reflect on trying it','navigate','tasks')}</div></article></div>`;}
 function pathwayPage(){const id=me.track==='volunteer'?'volunteer':me.state.age;const pathway=catalogue.pathways.find(x=>x.id===id);if(!pathway)return heading('Pathway','Choose an age group','Return to your dashboard to choose an age group.');return heading('Progression with flexibility',esc(pathway.title),esc(pathway.summary))+`<div class="hub-card">${pathway.stages.map((s,i)=>`<section class="hub-stage"><span class="hub-chip">PHASE ${i+1}</span><h2 style="margin-top:12px">${esc(s.title)}</h2><p class="hub-sub">${esc(s.description)}</p><div class="hub-actions">${s.resourceIds.map(id=>{const r=catalogue.resources.find(x=>x.id===id);return r?button(esc(r.title),'resource',id):'';}).join('')}</div></section>`).join('')}<div class="hub-note">Age groups help organize resources. The individual child’s experience, confidence and needs guide your adjustments. These phases are a proposed learning pathway, not a current season schedule.</div></div>`;}
 function tasksPage(){return heading('Learn · Try · Reflect','Your practical development','Use an idea on the field and reflect on the individual child. A mentor reviews the task separately from your quiz results.')+`<div class="hub-card">${catalogue.tasks.map(task=>{const entry=me.state.reflections[task.id];return `<section class="hub-task"><span class="hub-chip${entry?.status==='revise'?' hub-chip-warm':''}">${entry?({submitted:'AWAITING MENTOR REVIEW',approved:'MENTOR APPROVED',revise:'FOLLOW-UP REQUESTED'}[entry.status]||'SUBMITTED'):'NOT SUBMITTED'}</span><h2 style="margin-top:12px">${esc(task.title)}</h2><p class="hub-sub">${esc(task.prompt)}</p><div class="hub-actions">${button(entry?'Open reflection and feedback':'Open practical task','task',task.id)}</div></section>`;}).join('')}<p class="hub-summary-line">Your coordinator assigns your mentor in WordPress. Online learning alone does not authorize unsupervised coaching or replace organizational checks.</p></div>`;}
 function taskPage(id){const task=catalogue.tasks.find(x=>x.id===id);if(!task)return heading('Practical development','Task unavailable','This task is not part of your pathway.');const entry=me.state.reflections[id];return `<div class="hub-reading"><div class="hub-back">${button('← Practical tasks','navigate','tasks')}</div><article class="hub-card"><div class="hub-kicker">Try it on the field</div><h1 tabindex="-1">${esc(task.title)}</h1><p class="hub-sub">${esc(task.prompt)}</p><h3>Your task</h3>${bullets(task.steps)}${entry?.review?`<div class="hub-note"><strong>${entry.status==='approved'?'Mentor approved':'Follow-up requested'} · ${esc(entry.review.by)}</strong><p>${esc(entry.review.text)}</p></div>`:''}<form data-form="reflection" data-id="${esc(id)}"><label>${esc(task.reflectionPrompt)}<textarea rows="7" name="reflection" minlength="20" maxlength="12000" required placeholder="What I noticed… What I tried… What changed… Next time…">${esc(drafts[id]??entry?.text??'')}</textarea></label><p class="hub-small" style="margin-top:8px">Describe the coaching situation without names or identifying details about children. Editing an approved reflection sends it for a fresh review.</p><div class="hub-actions"><button class="hub-button hub-button-primary" type="submit">${entry?'Update reflection':'Submit for mentor review'}</button><span class="hub-small" data-save-label aria-live="polite">${entry?'Saved submission':'Not submitted'}</span></div></form></article></div>`;}
 async function mentoringPage(){if(!me.canReview)return tasksPage();const data=demo?{learners:assignedPreviewLearners()}:await request('mentoring');return heading('Support the coach','Mentor review','Review submitted reflections for your assigned learners. Approve a practical task only after the required real-world observation or conversation.')+`<div class="hub-card">${data.atLimit?'<p class="hub-note">The first 200 learners are shown. Additional pagination is needed before using this version with a larger staff group.</p>':''}${data.learners.length?data.learners.map(user=>`<section class="hub-task"><h2>${esc(user.name)}</h2><p class="hub-small">${esc(user.track)} pathway · ${user.state.completed.length} learning checks completed</p>${Object.entries(user.state.reflections).length?Object.entries(user.state.reflections).map(([id,entry])=>{const task=catalogue.tasks.find(t=>t.id===id)||catalogueAll?.tasks.find(t=>t.id===id);return `<section class="hub-note"><h3>${esc(task?.title||entry.taskTitle||id)}</h3><p class="hub-small">${esc(entry.status)} · ${esc(new Date(entry.submittedAt).toLocaleDateString())}</p><p style="white-space:pre-wrap">${esc(entry.text)}</p>${entry.review?`<p><strong>Previous feedback:</strong> ${esc(entry.review.text)}</p>`:''}<form data-form="review" data-user="${user.id}" data-id="${esc(id)}" data-revision="${esc(entry.revision)}"><label>Feedback<textarea name="feedback" minlength="10" maxlength="12000" rows="3" required placeholder="What you observed and the next helpful step…"></textarea></label><label style="margin-top:10px">Review decision<select name="decision"><option value="revise">Request follow-up</option><option value="approved">Approve practical task</option></select></label><div class="hub-actions"><button type="submit" class="hub-button hub-button-primary">Save feedback</button><span data-review-label class="hub-small" aria-live="polite"></span></div></form></section>`;}).join(''):'<p class="hub-sub">No reflections submitted yet.</p>'}</section>`).join(''):'<p class="hub-empty">No learners are assigned to you. A WordPress administrator can assign mentors in each learner’s profile.</p>'}</div>`;}
 function researchPage(){return heading('Our values and evidence','Our foundations','The individual child is the center. Research helps us understand and improve our practice; our values explain what we stand for.')+`<div class="hub-card"><div class="hub-note"><h2>Intent over outcome</h2><p>This is a coaching value and parent-facing message to counter outcome bias. Help families notice a child’s decision, courage and learning alongside what happened. It is not a statistical claim that requires proof.</p></div>${catalogue.research.map(r=>`<section class="hub-research"><h3><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)} ↗</a></h3><p style="margin-top:10px">${esc(r.application)}</p><p class="hub-small" style="margin-top:8px">Evidence context: ${esc(r.limitation)}</p></section>`).join('')}<p class="hub-summary-line">These references help us examine and improve practice. Read each finding in the context of the children, setting and outcome studied.</p></div>`;}
 function learningStatus(id){return ({draft:'Saved draft · resume',submitted:'Awaiting manager sign-off',approved:'Manager signed off',revise:'Returned for changes'})[me.state.learning?.[id]?.status]||(done(id)?'Check passed · submit for sign-off':'Ready to start');}
 function lessonWorkflow(id){const entry=me.state.learning?.[id];return `<section class="hub-note"><h2>Save, resume and submit</h2><p data-lesson-status>${esc(learningStatus(id))}</p>${managerFeedback(entry)}<label>Coaching notes (optional)<textarea data-lesson-note rows="4" maxlength="12000">${esc(entry?.note||'')}</textarea></label><p class="hub-small">Keep children’s names and identifying details out of your notes. Save before leaving. Changing submitted work starts a fresh draft and requires a new sign-off.</p><div class="hub-actions">${button('Save and resume later','save-lesson',id)}${button('Submit lesson for sign-off','submit-lesson',id)}</div><p class="hub-small">Pass the learning check, then submit. Manager sign-off records this lesson only; practical observation stays separate.</p></section>`;}
 async function saveLessonDraft(form){
  const id=form.dataset.id,lesson=details.get('lessons/'+id),data=new FormData(form),answers=lesson.quiz.map((_,i)=>data.has(`q${i}`)?Number(data.get(`q${i}`)):null),note=root.querySelector('[data-lesson-note]').value;
  const entry=me.state.learning?.[id];
  if(demo){
   const state=readStore()[person]||fresh();state.learning??={};
   if((state.learning[id]?.revision??null)!==(entry?.revision??null))throw Error('Your lesson changed. Reload before saving.');
   if(JSON.stringify(entry?.answers)!==JSON.stringify(answers)||entry?.note!==note){
    const review=entry?.review?.status==='revise'?entry.review:null;
    state.learning[id]={answers,note,status:'draft',revision:crypto.randomUUID(),savedAt:new Date().toISOString(),review};
   }
   me.state=saveDemo(state);
  }
  else me.state=await request('lesson-draft',{lessonId:id,answers,note,quizVersion:lesson.quizVersion,revision:entry?.revision??null});
  lessonDirty=false;
 }
 async function submitLesson(b){b.disabled=true;try{const id=b.dataset.id;await saveLessonDraft(b.closest('article').querySelector('[data-form=quiz]'));const entry=me.state.learning[id];
  if(demo){const lesson=details.get('lessons/'+id);if(!done(id)||!lesson.quiz.every((q,i)=>q.correct===entry.answers[i]))throw Error('Pass the learning check with your saved answers before submitting.');const state=structuredClone(me.state);if(!['submitted','approved'].includes(entry.status))state.learning[id]={...entry,title:lesson.title,
   responses:lesson.quiz.map((q,i)=>({prompt:q.prompt,answer:q.options[entry.answers[i]]})),status:'submitted',revision:crypto.randomUUID(),submittedAt:new Date().toISOString()};
   me.state=saveDemo(state);}
  else me.state=await request('lesson-submit',{lessonId:id,revision:entry.revision});
  await renderView();root.querySelector('h1')?.focus();status(me.state.learning[id].status==='approved'?'This lesson is already signed off.':'Lesson submitted. Awaiting manager sign-off.');}finally{b.disabled=false;}}
 function observedStatus(entry) {
  return {draft:'Draft saved',submitted:'Awaiting manager review',revise:'Returned for changes',approved:'Approved'}[entry?.status]||'Ready to start';
 }
 function managerFeedback(entry) {
  if(!entry?.review)return '';
  const review=entry.review;
  return `<div class="hub-note"><strong>${esc(review.status===entry.status?observedStatus(review):'Previous manager feedback')} · ${esc(review.by)}</strong>${review.at?`<p class="hub-small">${esc(new Date(review.at).toLocaleDateString())}</p>`:''}
   ${review.text?`<p class="hub-evidence">${esc(review.text)}</p>`:''}</div>`;
 }
 function observedEvidence(entry) {
  return `<p><strong>Session date</strong> · ${esc(entry.fields.sessionDate)}</p><p class="hub-evidence">${esc(entry.fields.reflection)}</p>`;
 }
 function observedPage() {
  const entry=me.state.observedSession, fields=entry?.fields||{};
  const intro=heading('License to Coach','Observed coaching session','Describe your coaching in a session someone observed. Your assigned manager reviews your account of the session.');
  const history=`<p class="hub-chip" data-observed-status>${observedStatus(entry)}</p>${managerFeedback(entry)}`;
  if(['submitted','approved'].includes(entry?.status))return intro+`<article class="hub-card">${history}${observedEvidence(entry)}</article>`;
  return intro+`<article class="hub-card">${history}<form class="hub-support-form" data-form="observed">
   <label>Session date<input name="sessionDate" type="date" value="${esc(fields.sessionDate)}" required></label>
   <label>What happened in the observed session?<textarea name="reflection" rows="5" maxlength="12000" aria-describedby="observed-privacy" required>${esc(fields.reflection)}</textarea></label>
   <p class="hub-small" id="observed-privacy">Describe what you did and what you noticed. Leave out players’ names and identifying details.</p>
   <label class="hub-option"><input type="checkbox" name="observed" required><span>This coaching session took place and was observed.</span></label>
   <div class="hub-actions"><button type="submit" value="draft" formnovalidate class="hub-button">Save draft</button>
   <button type="submit" value="submit" class="hub-button hub-button-primary">Submit observed session</button></div>
   <p class="hub-small" data-form-result role="status"></p></form></article>`;
 }
 async function saveObserved(form, submit) {
  const data=new FormData(form), fields={sessionDate:data.get('sessionDate'),reflection:data.get('reflection').trim()};
  const previous=me.state.observedSession, revision=previous?.revision??null;
  if(submit && (!fields.sessionDate || !fields.reflection || !data.has('observed')))throw Error('Enter the session date, describe what happened and confirm the session was observed.');
  if(demo) {
   const state=readStore()[person]||fresh();
   if((state.observedSession?.revision??null)!==revision)throw Error('Your observed session changed. Reload before saving.');
   if(submit && fields.sessionDate>new Date().toLocaleDateString('en-CA'))throw Error('Enter a session date on or before today.');
   const entry={...previous,fields,revision:crypto.randomUUID(),status:submit?'submitted':'draft',savedAt:new Date().toISOString()};
   if(submit)entry.submittedAt=entry.savedAt;
   state.observedSession=entry;me.state=saveDemo(state);
  } else {
   me.state=await request('observed-session-draft',{fields,revision});
   if(submit)me.state=await request('observed-session-submit',{revision:me.state.observedSession.revision,observed:true});
  }
  lessonDirty=false;
 }
 function decisionForm(userId,id,entry,isObservation) {
  return `<form class="hub-support-form" data-form="${isObservation?'observed-review':'lesson-review'}" data-user="${esc(userId)}" data-id="${esc(id)}" data-revision="${esc(entry.revision)}">
   <label>Decision<select name="decision" required><option value="">Choose a decision</option><option value="approved">Approve</option><option value="revise">Return for changes</option></select></label>
   ${isObservation?'<label class="hub-option" data-manager-attestation hidden><input type="checkbox" name="attested"><span>I observed this coaching session.</span></label>':''}
   <label>Manager feedback<textarea name="feedback" rows="3" maxlength="1000"></textarea></label><p class="hub-small">Include a short note when returning work for changes.</p>
   <button type="submit" class="hub-button hub-button-primary">Save manager decision</button><p data-form-result role="status"></p></form>`;
 }
 function lessonEvidence(entry) {
  const answers=(entry.responses||[]).map(item=>`<li><strong>${esc(item.prompt)}</strong><p>${esc(item.answer)}</p></li>`).join('');
  return `${answers?`<ol class="hub-responses">${answers}</ol>`:'<p>Learning check passed.</p>'}<p class="hub-evidence">${esc(entry.note||'No coaching notes supplied.')}</p>`;
 }
 async function lessonReviews() {
  if(!me.canReview)return heading('Review','Access denied','Manager access is required.');
  const roster=demo?{learners:assignedPreviewLearners()}:
   await request('mentoring?scope=learning&page='+reviewPage);
  const observations=[],lessons=[],decisions=[];
  function previousDecision(user,title,entry,evidence) {
   if(!['approved','revise'].includes(entry.status))return;
   decisions.push(`<details class="hub-card"><summary>${esc(user.name)} · ${esc(title)} · ${observedStatus(entry)}</summary>
    ${managerFeedback(entry)}${evidence}</details>`);
  }
  for(const user of roster.learners) {
   const observation=user.state.observedSession;
   if(observation && observation.status!=='draft'){
    const evidence=observedEvidence(observation);
    if(observation.status==='submitted')observations.push(`<article class="hub-card"><h3>${esc(user.name)}</h3>
     ${evidence}${managerFeedback(observation)}${decisionForm(user.id,'observed',observation,true)}</article>`);
    else previousDecision(user,'Observed coaching session',observation,evidence);
   }
   for(const [id,entry] of Object.entries(user.state.learning||{})) {
    if(entry.status==='draft')continue;
    const title=entry.title||catalogue.lessons.find(l=>l.id===id)?.title||id, evidence=lessonEvidence(entry);
    if(entry.status==='submitted')lessons.push(`<article class="hub-card"><p class="hub-kicker">${esc(user.name)}</p><h3>${esc(title)}</h3>
     ${evidence}${managerFeedback(entry)}${decisionForm(user.id,id,entry,false)}</article>`);
    else previousDecision(user,title,entry,evidence);
   }
  }
  const pages=reviewPage>1||roster.hasMore?`<div class="hub-actions">Assigned coaches · page ${reviewPage}
   ${reviewPage>1?button('Previous coaches','review-page',reviewPage-1):''}${roster.hasMore?button('Next coaches','review-page',reviewPage+1):''}</div>`:'';
  return heading('License to Coach','Manager sign-off','Review your assigned coaches’ submitted work. Approve it or tell the coach what to change.')+
   pages+`<div class="hub-stack"><h2>Observed coaching sessions</h2>${observations.join('')||'<p>No observed sessions awaiting review.</p>'}
    <h2>Onboarding lessons</h2>${lessons.join('')||'<p>No lessons awaiting review.</p>'}
    ${decisions.length?`<h2>Reviewed submissions</h2>${decisions.join('')}`:''}</div>`;
 }
 async function saveDecision(form) {
  const data=new FormData(form), isObservation=form.dataset.form==='observed-review';
  const payload={userId:Number(form.dataset.user),revision:form.dataset.revision,status:data.get('decision'),note:data.get('feedback').trim()};
  if(payload.status==='revise'&&!payload.note)throw Error('Add a short note explaining what to change.');
  if(isObservation)payload.attested=data.has('attested');
  else payload.lessonId=form.dataset.id;
  if(isObservation&&payload.status==='approved'&&!payload.attested)throw Error('Confirm the session was observed before approving.');
  if(!demo){await request(isObservation?'observed-session-review':'lesson-review',payload);return;}
  const {key:who,state}=assignedPreviewLearner(payload.userId);
  const entry=isObservation?state.observedSession:state.learning?.[payload.lessonId];
  if(!me.canReview||!entry||entry.revision!==payload.revision||entry.status!=='submitted')throw Error('Submission changed. Reload before reviewing.');
  entry.status=payload.status;entry.revision=crypto.randomUUID();
  entry.review={status:payload.status,text:payload.note,by:me.name,at:new Date().toISOString()};
  saveDemo(state,who);
 }
 let renderToken=0;
 async function renderView() {
  const token=++renderToken, target=root.querySelector('.hub-view'), id=detailId;
  let html;
  switch(view) {
   case 'support':
    target.innerHTML='<p role="status">Opening private mentoring records…</p>';
    try{html=await support.render();}
    catch(error){html=heading('Mentoring','Could not load records',esc(error.message))+button('Retry','navigate','support');}
    break;
   case 'extended': html=extendedLearning(); break;
   case 'observed': html=observedPage(); break;
   case 'lesson-reviews':
    target.innerHTML='<p role="status">Loading submitted work…</p>';
    try{html=await lessonReviews();}
    catch(error){html=heading('Manager sign-off','Could not load submissions',esc(error.message))+button('Retry','navigate','lesson-reviews');}
    break;
   case 'learning': html=learning(); break;
   case 'course': html=coursePage(id); break;
   case 'category': html=categoryPage(id); break;
   case 'lesson':
    target.innerHTML='<p role="status">Opening lesson…</p>';
    try{await loadDetail('lessons',id);html=lessonPage(id);}
    catch(error){html=heading('Learning','Could not load lesson',esc(error.message))+button('Retry lesson','lesson',id);}
    break;
   case 'library': html=libraryPage(); break;
   case 'resource':
    target.innerHTML='<p role="status">Opening activity…</p>';
    try{await loadDetail('resources',id);html=resourcePage(id);}
    catch(error){html=heading('Activities','Could not load activity',esc(error.message))+button('Retry activity','resource',id);}
    break;
   case 'pathway': html=pathwayPage(); break;
   case 'tasks': html=tasksPage(); break;
   case 'task': html=taskPage(id); break;
   case 'mentoring':
    target.innerHTML='<p role="status">Opening mentoring…</p>';
    try{html=await mentoringPage();}
    catch(error){html=heading('Mentoring','Could not load mentoring',esc(error.message))+button('Retry','navigate','mentoring');}
    break;
   case 'research': html=researchPage(); break;
   default: html=dashboard();
  }
  if(token!==renderToken)return;
  target.innerHTML=html;
  if(view==='library')updateLibrary();
  const parent={resource:'library',task:'mentoring',tasks:'mentoring'};
  const destination=['course','category','lesson'].includes(view)?learningHome(view,id):(parent[view]||view);
  for(const item of root.querySelectorAll('.hub-nav button')){
   if(item.dataset.id===destination)item.setAttribute('aria-current','page');
   else item.removeAttribute('aria-current');
  }
 }
 function status(message,error=false){const el=root.querySelector('.hub-status');if(!el)return;el.textContent=message;el.dataset.error=String(error);el.setAttribute('role',error?'alert':'status');}
 function focusHeading() {
  const target=root.querySelector('.hub-view'), h=target.querySelector('h1');
  const focus=h?.getClientRects().length&&getComputedStyle(h).visibility==='visible'?h:target;
  focus.focus();focus.scrollIntoView({block:'nearest'});
 }
 let lessonDirty=false;
 function mayLeave() {
  if(saving||support.isBusy()||!support.mayLeave())return false;
  return !lessonDirty||confirm('Leave without saving your changes?');
 }
 async function navigate(to,id='') {
  if(!mayLeave())return;
  lessonDirty=false;
  if(view==='support'&&to!=='support')support.clear();
  view=to;detailId=id;
  root.querySelector('.hub-menu-toggle').setAttribute('aria-expanded','false');
  status('');
  const token=renderToken+1;
  await renderView();
  if(token===renderToken)focusHeading();
 }
 async function saveFrom(trigger,action) {
  if(saving)return;
  const target=root.querySelector('.hub-view');
  saving=true;status('Saving…');
  // Keep focus on the save announcement while the submitted form is disabled or replaced.
  if(target.contains(document.activeElement))root.querySelector('.hub-status').focus({preventScroll:true});
  target.inert=true;
  try{await action();}
  catch(error) {
   status(error.message||'Your change could not be confirmed. Please retry.',true);
   const result=trigger.closest('form')?.querySelector('[data-form-result]');
   if(result)result.textContent=error.message;
   if(error.status===409 && !target.querySelector('[data-action="reload-work"]')) {
    trigger.insertAdjacentHTML('afterend',button('Reload Academy','reload-work'));
   }
  } finally {
   saving=false;target.inert=false;
   if(trigger.isConnected)trigger.focus({preventScroll:true});else focusHeading();
  }
 }
 root.addEventListener('click',e=>{
  const link=e.target.closest('a');
  if(link && !link.hash && !mayLeave()){e.preventDefault();return;}
  if(link && !link.hash)lessonDirty=false;
  const b=e.target.closest('[data-action]');if(!b)return;
  const {action,id}=b.dataset;
  if(action==='reload-work'){if(mayLeave()){lessonDirty=false;location.reload();}return;}
  if(action==='toggle-menu') {
   b.setAttribute('aria-expanded',String(b.getAttribute('aria-expanded')!=='true'));return;
  }
  if(action==='save-lesson') {
   saveFrom(b,async()=>{
    await saveLessonDraft(b.closest('article').querySelector('[data-form=quiz]'));
    const label=root.querySelector('[data-lesson-status]');if(label)label.textContent=learningStatus(id);
    status('Lesson saved. You can sign out and resume later.');
   });return;
  }
  if(action==='submit-lesson'){saveFrom(b,()=>submitLesson(b));return;}
  if(action==='review-page'){if(saving)return;reviewPage=Number(id);navigate('lesson-reviews');return;}
  if(action==='print'){window.print();return;}
  if(action==='navigate'){if(id==='lesson-reviews')reviewPage=1;navigate(id);}
  else if(['lesson','resource','task','category','course'].includes(action))navigate(action,id);
 });
 window.addEventListener('beforeunload',e=>{if(lessonDirty||saving){e.preventDefault();e.returnValue='';}});
 root.addEventListener('input',e=>{
  const form=e.target.closest('form');
  if(form?.dataset.form==='observed') {
   lessonDirty=true;form.querySelector('[data-form-result]').textContent='Unsaved changes';
  } else if((form?.dataset.form==='quiz'&&requiredIds().includes(form.dataset.id))||e.target.matches('[data-lesson-note]')) {
   lessonDirty=true;status('Unsaved lesson changes. Choose Save and resume later.');
  }
  if(e.target.dataset.control==='search'){library.search=e.target.value;updateLibrary();}
  if(form?.dataset.form==='reflection'&&e.target.name==='reflection'){
   drafts[form.dataset.id]=e.target.value;form.querySelector('[data-save-label]').textContent='Unsaved changes';
  }
 });
 root.addEventListener('change',async e=>{
  const input=e.target, control=input.dataset.control;
  const form=input.closest('form');
  if(['observed-review','lesson-review'].includes(form?.dataset.form)&&input.name==='decision') {
   form.elements.feedback.required=input.value==='revise';
   if(form.elements.attested){
    const needed=input.value==='approved';
    form.querySelector('[data-manager-attestation]').hidden=!needed;
    form.elements.attested.required=needed;if(!needed)form.elements.attested.checked=false;
   }
  }
  if(control==='filter-age'){library.age=input.value;updateLibrary();}
  if(control==='filter-theme'){library.theme=input.value;updateLibrary();}
  if(control==='persona'&&demo){
   if(!mayLeave()){input.value=person;return;}
   lessonDirty=false;support.clear();
   try{person=input.value;const data=readStore();data.person=person;writeStore(data);await load();
    Object.keys(drafts).forEach(key=>delete drafts[key]);view='dashboard';details.clear();loadedMedia.clear();shell();
   }catch(error){status(error.message,true);}
  }
  if(control==='age'){
   const old=me.state.age,value=input.value;
   await saveFrom(input,async()=>{
    try{me.state=demo?saveDemo({...me.state,age:value}):await request('preferences',{age:value});await renderView();status('Age group saved.');}
    catch(error){input.value=old;throw error;}
   });
   root.querySelector('[data-control="age"]')?.focus();
  }
 });
 root.addEventListener('submit',async e=>{
  const form=e.target.closest('form[data-form]');if(!form)return;e.preventDefault();
  const trigger=e.submitter||form.querySelector('button[type=submit]');
  await saveFrom(trigger,async()=>{
   if(form.dataset.form==='observed'){
    const submitting=trigger.value==='submit';await saveObserved(form,submitting);
    if(submitting)await renderView();
    else {
     root.querySelector('[data-observed-status]').textContent=observedStatus(me.state.observedSession);
     form.querySelector('[data-form-result]').textContent='Draft saved';
    }
    status(submitting?'Observed session submitted for manager review.':'Draft saved.');
   } else if(['observed-review','lesson-review'].includes(form.dataset.form)){
    await saveDecision(form);await renderView();status('Manager decision saved.');
   } else if(form.dataset.form==='quiz'){
    const lesson=details.get('lessons/'+form.dataset.id),data=new FormData(form);const answers=lesson.quiz.map((_,i)=>data.has(`q${i}`)?Number(data.get(`q${i}`)):null);
    if(answers.some(x=>x===null))throw new Error('Choose an answer for every question.');
    if(requiredIds().includes(lesson.id))await saveLessonDraft(form);const result=await submitQuiz(lesson.id,answers);me.state=result.state;
    result.feedback.forEach((f,i)=>{form.querySelector(`[data-feedback="${i}"]`).innerHTML=`<div class="hub-feedback${f.correct?'':' hub-feedback-wrong'}"><strong>${f.correct?'Correct.':'Try this again.'}</strong> ${esc(f.explanation)}</div>`;});
    form.querySelector('[data-quiz-result]').textContent=`${result.score} of ${result.total} correct${result.passed?' · Learning check complete':' · Read the explanations and retry'}`;
    if(!requiredIds().includes(lesson.id))lessonDirty=false;
    status(result.passed?(demo?'Learning check completed and saved in this browser.':'Learning check complete. Your progress is saved.'):'Attempt saved. Review the explanations and retry.');
   } else if(form.dataset.form==='reflection'){
    const text=new FormData(form).get('reflection');me.state=await saveReflection(form.dataset.id,text);delete drafts[form.dataset.id];form.querySelector('[data-save-label]').textContent=demo?'Saved in this browser · awaiting preview mentor':'Saved · awaiting mentor review';await renderView();status('Reflection saved. Your mentor can now review it.');
   } else if(form.dataset.form==='review'){
    const data=new FormData(form),payload={userId:Number(form.dataset.user),taskId:form.dataset.id,revision:form.dataset.revision,status:data.get('decision'),note:data.get('feedback')};
    if(String(payload.note).trim().length<10)throw new Error('Add at least 10 characters of helpful feedback.');
    if(demo){const {key:who,state}=assignedPreviewLearner(payload.userId),entry=state.reflections[payload.taskId];if(!entry||entry.revision!==payload.revision)throw new Error('The reflection changed. Reload it before reviewing.');entry.status=payload.status;entry.review={text:payload.note,by:me.name,at:new Date().toISOString()};saveDemo(state,who);}else await request('review',payload);
    form.querySelector('[data-review-label]').textContent='Feedback saved';status('Mentor feedback saved. The learner can see it in their task.');
   }
  });
 });
 load().then(shell).catch(error=>{root.innerHTML=`<section class="hub-card"><h1>Coach Academy</h1><p role="alert" style="margin:18px 0">${esc(error.message)}</p><button class="hub-button" type="button" data-action="reload">Reload page</button></section>`;root.querySelector('button').addEventListener('click',()=>location.reload());});
})();
