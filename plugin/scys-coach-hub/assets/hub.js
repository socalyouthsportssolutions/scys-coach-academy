/* SCYS Coach Academy: one interface, WordPress account storage or explicit local preview. */
(() => {
 'use strict';
 const root = document.getElementById('scys-hub');
 if (!root) return;
 const config = window.SCYS_HUB || {mode:'preview'};
 const demo = config.mode !== 'wordpress';
 const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fresh = () => ({completed:[],attempts:{},reflections:{},lessonWork:{},age:'U8'});
 let catalogue, me, view = 'dashboard', detailId = '', catalogueAll;
 const details = new Map(), loadedMedia = new Map();
 let library = {search:'',age:'all',theme:'all'};
 const drafts = {};
 const storeKey = 'scys-coach-hub-preview-v1';
 const persons = {coach:{id:101,name:'Coach preview',track:'coach',canReview:false},volunteer:{id:102,name:'Volunteer preview',track:'volunteer',canReview:false},mentor:{id:103,name:'Mentor preview',track:'coach',canReview:true},admin:{id:104,name:'Coordinator preview',track:'coach',canReview:true,canCoordinate:true}};
 let person = 'coach';
 let lessonSaving=false, reviewPage=1;
 const dailyThree=window.SCYSCreateDailyThree(root);
 const support=window.SCYSCreateMentoring({root,demo,request,getMe:()=>me,getCatalogue:()=>catalogue,esc,status});
 function readStore() { try { return JSON.parse(localStorage.getItem(storeKey) || '{}'); } catch { throw new Error('Preview storage is unavailable or unreadable. Use a browser window that allows local storage.'); } }
 function writeStore(data) { try {localStorage.setItem(storeKey, JSON.stringify(data));} catch {throw new Error('Your change was not saved. Browser storage is blocked or full.');} }
 async function request(path, body) {
  const [route,query]=path.split('?');
  const url=new URL(config.api+route, document.baseURI);
  new URLSearchParams(query).forEach((value,key)=>url.searchParams.set(key,value));
  const response = await fetch(url, {method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-WP-Nonce':config.nonce},...(body?{body:JSON.stringify(body)}:{})});
  let data; try {data=await response.json();} catch {throw new Error('The server returned an unexpected response. Your change has not been confirmed.');}
  if (!response.ok) {
   if (response.status===401 || data.code==='rest_cookie_invalid_nonce') throw new Error('Your sign-in session has expired. Reload this page and sign in again. Unsaved answers stay on this page until you reload.');
   const error=new Error(data.message || 'The request could not be completed. Please retry.');
   error.status=response.status;
   throw error;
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
  const foundationPaths=learningPathways.filter(isFoundationPath);
  const requiredCourses=new Set(foundationPaths.flatMap(path=>path.courseIds));
  const requiredCategories=new Set(courses.filter(course=>requiredCourses.has(course.id)).flatMap(course=>course.categoryIds));
  const requiredLessonIds=data.requiredLessonIds ?? [...new Set(categories.filter(category=>requiredCategories.has(category.id)).flatMap(category=>category.lessonIds))];
  return {...data,learningPathways,courses,categories,lessons,requiredLessonIds,tasks:data.tasks.filter(x=>x.tracks.includes(track))};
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
   if(demo && group==='lessons')data.quizVersion=JSON.stringify(data.quiz.map(question=>[question.prompt,question.options,question.correct]));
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
 const isFoundationPath=path=>['coach-development','volunteer-development'].includes(path.id);
 const required=id=>catalogue.requiredLessonIds.includes(id);
 const requiredLessons=()=>catalogue.lessons.filter(lesson=>required(lesson.id));
 const work=id=>me.state.lessonWork?.[id];
 function lessonStatus(id) {
  if(!required(id))return done(id)?'Learning check complete':'Ready to start';
  const entry=work(id);
  if(entry?.status==='approved')return 'Signed off';
  if(entry?.status==='submitted')return 'Awaiting manager sign-off';
  if(entry?.status==='draft')return 'In progress';
  return done(id)?'Check passed · submission needed':'Ready to start';
 }
 function nextRequired(lessons) {
  return lessons.find(lesson=>work(lesson.id)?.status==='draft') ||
   lessons.find(lesson=>!work(lesson.id));
 }
 const reviewed=()=>catalogue.tasks.filter(x=>me.state.reflections[x.id]?.status==='approved').length;
 function button(label,action,id='',primary=false){return `<button type="button" class="hub-button${primary?' hub-button-primary':''}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;}
 function shell() {
  const navs=[['dashboard','◫','Dashboard'],['learning','▤','My learning'],...(me.canReview?[['lesson-reviews','✓','Lesson sign-off']]:[]),['practice','◇','Optional practice'],['library','◇','Session library'],['pathway','↗','Activity pathways'],['support','◎',me.canCoordinate?'Mentoring coordination':me.canReview?'Assigned-coach mentoring':'My mentoring'],['mentoring','○',me.canReview?'Reflection review':'Practical tasks'],['research','⌕','Our foundations']];
  root.innerHTML=`<header class="hub-top"><div class="hub-mark">SCYS</div><div><div class="hub-brand">Coach Academy</div><div class="hub-tagline">The individual child at the centre.</div></div><div class="hub-user"><span class="hub-identity">${esc(me.name)} · ${me.canCoordinate?'Coordinator':me.canReview?'Manager':me.track==='volunteer'?'Volunteer':'Coach'}</span>${!demo?`<a href="${esc(config.logoutUrl)}">Sign out</a>`:''}</div></header>${demo?`<div class="hub-demo"><span><strong>Interactive preview</strong> · Progress saves in this browser only. Personas simulate access; they are not real logins.</span><label>Preview as <select data-control="persona" aria-label="Preview persona"><option value="coach" ${person==='coach'?'selected':''}>Coach</option><option value="volunteer" ${person==='volunteer'?'selected':''}>Volunteer</option><option value="mentor" ${person==='mentor'?'selected':''}>Mentor</option><option value="admin" ${person==='admin'?'selected':''}>Coordinator</option></select></label></div>`:''}<div class="hub-shell"><aside class="hub-sidebar"><button type="button" class="hub-menu-toggle hub-button" data-action="toggle-menu" aria-expanded="false" aria-controls="scys-academy-navigation">Academy menu</button><nav id="scys-academy-navigation" class="hub-nav" aria-label="Coach Academy">${navs.map(([id,symbol,label])=>`<button type="button" data-action="navigate" data-id="${id}" ${id===view?'aria-current="page"':''}><span class="hub-nav-symbol" aria-hidden="true">${symbol}</span>${label}</button>`).join('')}</nav><div class="hub-sidebar-foot">Your pathway<strong>${esc(catalogue.learningPathways.map(p=>p.title).join(' · ')||'Learning to be assigned')}</strong><p style="margin-top:16px">Learn. Try. Reflect.<br>Develop with support.</p></div></aside><main><div class="hub-status" role="status" aria-live="polite"></div><div class="hub-view" tabindex="-1"></div><div class="hub-fineprint">${demo?'Preview content and assignments for review. No emails or invitations are sent.':'Learning completion and practical approval are recorded separately.'}</div></main></div>`;
  renderView();
 }
 function heading(kicker,title,description,extra=''){return `<div class="hub-heading"><div class="hub-header-text"><div class="hub-kicker">${kicker}</div><h1 tabindex="-1">${title}</h1><p class="hub-sub">${description}</p></div>${extra}</div>`;}
 function learningList(lessons) {
  return `<ol class="hub-list">${lessons.map((lesson,index)=>`<li>
   <span aria-hidden="true" class="hub-number${work(lesson.id)?.status==='approved'?' is-done':''}">${work(lesson.id)?.status==='approved'?'✓':index+1}</span>
   <div><button class="hub-list-title" type="button" data-action="lesson" data-id="${esc(lesson.id)}">${esc(lesson.title)}</button>
   <div class="hub-small">${esc(lesson.minutes)} min · ${lessonStatus(lesson.id)}</div></div></li>`).join('')}</ol>`;
 }
 function dashboard() {
  const lessons=requiredLessons(), next=nextRequired(lessons);
  const signed=lessons.filter(lesson=>work(lesson.id)?.status==='approved').length;
  const progress=lessons.length?`<div class="hub-progress-label"><span>Required learning</span><span>${signed} of ${lessons.length} signed off</span></div>
   <progress value="${signed}" max="${lessons.length}" aria-label="Required lessons signed off"></progress>`:'';
  const nextCard=next?`<span class="hub-chip">Required lesson · ${esc(next.minutes)} min</span>
   <h2>${esc(next.title)}</h2><p class="hub-sub">${esc(next.summary)}</p>
   <div class="hub-actions">${button(work(next.id)?'Resume lesson':'Open required lesson','lesson',next.id,true)}</div>`:
   `<h2>${!lessons.length?'No required lessons assigned':signed===lessons.length?'Required learning signed off':'Submitted for sign-off'}</h2>
   <p class="hub-sub">${!lessons.length?'Your coordinator can assign a learning pathway.':signed===lessons.length?'You can revisit your lessons at any time.':'Your manager can now review your submitted lessons.'}</p>`;
  const reviewCard=me.canReview?`<section class="hub-card"><h2>Manager review</h2><p class="hub-sub">Review your assigned coaches’ submitted lessons.</p>
   <div class="hub-actions">${button('Review lessons','navigate','lesson-reviews',true)}</div></section>`:'';
  return heading('Coach Academy','Your dashboard','Open a required lesson or return to work you have saved.')+
   `<div class="hub-stack">${reviewCard}<div class="hub-grid"><section class="hub-card">${nextCard}${progress}${learningList(lessons)}</section><div class="hub-stack">
    <section class="hub-card"><h2>Optional practice</h2><p class="hub-sub">Try the Daily 3 or explore a game for your age group.</p><div class="hub-actions">${button('Explore optional practice','navigate','practice')}</div></section>
    <section class="hub-card"><h2>Practical development</h2><p class="hub-sub">${reviewed()} of ${catalogue.tasks.length} field tasks approved by a mentor.</p><div class="hub-actions">${button('Open practical tasks','navigate','tasks')}</div></section>
   </div></div></div>`;
 }
 function courseList(paths) {
  return paths.map(path=>`<section class="hub-card hub-course"><h2>${esc(path.title)}</h2><p class="hub-sub">${esc(path.summary)}</p>
   ${path.courseIds.map(id=>{
    const course=catalogue.courses.find(item=>item.id===id);
    if(!course)return '';
    return `<section class="hub-stage"><h3>${esc(course.title)}</h3><p>${esc(course.summary)}</p><div class="hub-actions">${button('Open course →','course',id)}</div></section>`;
   }).join('')}</section>`).join('');
 }
 function learning() {
  const lessons=requiredLessons();
  return heading('My learning','Required learning','Save a lesson as you go. Submit your answers for your manager to review and sign off.')+
   (lessons.length?`<section class="hub-card"><h2>Assigned lessons</h2>${learningList(lessons)}</section>`:'<p class="hub-empty">No required lessons assigned.</p>')+
   courseList(catalogue.learningPathways.filter(isFoundationPath));
 }
 function practicePage() {
  const ageSelect=me.track==='coach'?`<label>Age group<select data-control="age" aria-label="Your age group">${['U6','U8','U10','U12','U14'].map(x=>`<option ${x===me.state.age?'selected':''}>${x}</option>`).join('')}</select></label>`:'';
  const resources=catalogue.resources.filter(item=>item.ages.includes(me.state.age)).slice(0,3);
  return heading('Practice','Optional practice','Choose a quick coaching decision, a game for your group or a mentoring course.')+
   `<div class="hub-stack"><section class="hub-card"><h2>Daily 3</h2><p class="hub-sub">One BOST decision, one 2v2 scenario and one 1v1 reflection.</p>
    <div class="hub-actions">${button('Start Daily 3','navigate','daily-three',true)}</div></section>
    <section class="hub-card"><h2>Games for ${esc(me.state.age)}</h2>${ageSelect}
    ${resources.map(x=>`<button type="button" class="hub-row-link" data-action="resource" data-id="${esc(x.id)}"><strong>${esc(x.title)}</strong><span>${esc(x.themes.join(' · '))}</span></button>`).join('')}
    <div class="hub-actions">${button('Browse session library','navigate','library')}</div></section>
    ${courseList(catalogue.learningPathways.filter(path=>!isFoundationPath(path)))}</div>`;
 }
 function categoryProgress(category, destination) {
  if(destination==='practice')return `${category.lessonIds.filter(done).length} of ${category.lessonIds.length} learning checks complete`;
  const ids=category.lessonIds.filter(required);
  return `${ids.filter(id=>work(id)?.status==='approved').length} of ${ids.length} lessons signed off`;
 }
 function coursePage(id){const c=catalogue.courses.find(x=>x.id===id);if(!c)return heading('Learning','Course unavailable','Return to My learning.');const dest=detailDestination('course',id);return button(dest==='learning'?'← My learning':'← Optional practice','navigate',dest)+heading('Course',esc(c.title),esc(c.summary))+`<div class="hub-card">${c.categoryIds.map(id=>{const cat=catalogue.categories.find(x=>x.id===id);return cat?`<section class="hub-stage"><span class="hub-chip">Category</span><h2>${esc(cat.title)}</h2><p>${esc(cat.summary)}</p><p class="hub-small">${categoryProgress(cat,dest)}</p><div class="hub-actions">${button('Open category →','category',cat.id)}</div></section>`:'';}).join('')}</div>`;}
 function categoryPage(id){const c=catalogue.categories.find(x=>x.id===id);if(!c)return heading('Learning','Category unavailable','Return to My learning.');const dest=detailDestination('category',id);return button(dest==='learning'?'← My learning':'← Optional practice','navigate',dest)+heading('Category',esc(c.title),esc(c.summary))+`<div class="hub-card"><p class="hub-small">Used in: ${esc(catalogue.courses.filter(course=>course.categoryIds.includes(id)).map(x=>x.title).join(' · '))}</p><ol class="hub-list">${c.lessonIds.map((id,i)=>{const l=catalogue.lessons.find(x=>x.id===id),complete=required(id)?work(id)?.status==='approved':done(id);return l?`<li><span class="hub-number${complete?' is-done':''}">${complete?'✓':i+1}</span><div>${button(esc(l.title),'lesson',id)}<p class="hub-small">${esc(l.minutes)} min · ${lessonStatus(id)}</p><p>${esc(l.summary)}</p></div></li>`:'';}).join('')}</ol></div>`;}
 function savedResponses(entry) {
  return `<ol class="hub-responses">${(entry.responses||[]).map(item=>`<li><strong>${esc(item.prompt)}</strong><p>${esc(item.answer)}</p></li>`).join('')}</ol>`;
 }
 function quizForm(lesson) {
  const {id,quiz}=lesson, isRequired=required(id), entry=work(id);
  if(isRequired && ['submitted','approved'].includes(entry?.status)) {
   return `<section class="hub-note"><h2 tabindex="-1" data-lesson-receipt>${lessonStatus(id)}</h2>
    ${entry.review?`<p>Signed off by ${esc(entry.review.by)} · ${esc(new Date(entry.review.at).toLocaleDateString())}</p>`:'<p>Your manager can review these answers.</p>'}
    ${savedResponses(entry)}</section>`;
  }
  const changed=entry?.status==='draft' && entry.quizVersion!==lesson.quizVersion;
  const answers=changed?[]:(entry?.answers||[]);
  const instruction=isRequired?'Save your progress even if you have only answered one question. When all answers are correct, your lesson goes to your manager for sign-off.':'Choose an answer for every question. Check your answers for feedback.';
  return `<h2 id="scys-lesson-check" tabindex="-1">Check your understanding</h2><p class="hub-small">${instruction}</p>
   ${changed?'<p class="hub-note">The questions have changed since your last save. Answer the current questions before submitting.</p>':''}
   ${isRequired&&done(id)&&!entry?'<p class="hub-note">You previously passed this check. Submit the current answers for manager sign-off.</p>':''}
   <form data-form="${isRequired?'required-lesson':'quiz'}" data-id="${esc(id)}">
    ${quiz.map((q,i)=>`<fieldset class="hub-question"><legend>${i+1}. ${esc(q.prompt)}</legend><div class="hub-options">${q.options.map((o,j)=>
     `<label class="hub-option"><input type="radio" name="q${i}" value="${j}" ${answers[i]===j?'checked ':''}required><span>${esc(o)}</span></label>`).join('')}</div><div data-feedback="${i}"></div></fieldset>`).join('')}
    <div class="hub-actions">${isRequired?'<button class="hub-button" type="submit" value="draft" formnovalidate>Save progress</button>':''}
     <button class="hub-button hub-button-primary" type="submit" value="submit">${isRequired?'Submit lesson':'Check my answers'}</button></div>
    <p class="hub-small" data-quiz-result tabindex="-1" role="status">${entry?.status==='draft'?'Saved draft':''}</p></form>`;
 }
 function lessonPage(id) {
  const lesson=details.get('lessons/'+id);
  if(!lesson)return heading('Learning','Lesson unavailable','This lesson is not assigned to your current pathway.');
  const isRequired=required(id), destination=isRequired?'learning':'practice';
  return `<div class="hub-reading"><div class="hub-lesson-top">${button(isRequired?'← My learning':'← Optional practice','navigate',destination)}
   <span class="hub-small">${esc(lesson.minutes)} min · ${lessonStatus(id)}</span></div><article class="hub-card">
   <div class="hub-kicker">${isRequired?'Required lesson':'Optional lesson'}</div><h1 tabindex="-1">${esc(lesson.title)}</h1><p class="hub-sub">${esc(lesson.summary)}</p>
   ${isRequired && !['submitted','approved'].includes(work(id)?.status)?'<a class="hub-link-button" href="#scys-lesson-check">Go to learning check</a>':''}
   ${lesson.mediaIds?.length?media(lesson.mediaIds[0]):''}${lesson.sections.map(s=>`<section><h2>${esc(s.heading)}</h2>${s.html}</section>`).join('')}
   ${(lesson.mediaIds||[]).slice(1).map(media).join('')}<div class="hub-note"><strong>Take it to the field</strong><p>${esc(lesson.takeaway)}</p></div>
   ${quizForm(lesson)}${sourceBlock(lesson.sourceRefs)}<div class="hub-actions">${button(isRequired?'Back to required learning':'Back to optional practice','navigate',destination)}
   ${button('Open practical tasks →','navigate','tasks')}</div></article></div>`;
 }
 async function recordLesson(lesson, answers, submit) {
  const revision=work(lesson.id)?.revision??null;
  const payload={lessonId:lesson.id, answers, revision, quizVersion:lesson.quizVersion};
  if(!demo)return request(submit?'lesson-submit':'lesson-progress',payload);
  const state=structuredClone(readStore()[person]||fresh());
  state.lessonWork??={};
  const previous=state.lessonWork[lesson.id];
  if((previous?.revision??null)!==revision || (previous && previous.status!=='draft'))throw Error('This lesson changed. Reopen the Academy to load your latest saved work.');
  const entry={status:'draft',answers,revision:crypto.randomUUID(),quizVersion:lesson.quizVersion};
  state.lessonWork[lesson.id]=entry;
  if(!submit)return saveDemo(state);
  const feedback=lesson.quiz.map((q,i)=>({correct:answers[i]===q.correct,explanation:q.explanation}));
  const score=feedback.filter(answer=>answer.correct).length, total=lesson.quiz.length, passed=score===total;
  const at=new Date().toISOString();
  state.attempts[lesson.id]={score,total,at};
  if(passed) {
   if(!state.completed.includes(lesson.id))state.completed.push(lesson.id);
   Object.assign(entry,{status:'submitted',title:lesson.title,submittedAt:at,responses:lesson.quiz.map((q,i)=>({prompt:q.prompt,answer:q.options[answers[i]]}))});
  }
  return {state:saveDemo(state), feedback, score, total, passed};
 }
 async function lessonReviews() {
  if(!me.canReview)return heading('Learning','Review unavailable','Review access is assigned by your coordinator.');
  const store=demo?readStore():null;
  const data=demo?{learners:['coach','volunteer'].map(key=>({...persons[key],state:store[key]||fresh()}))}:await request('mentoring?page='+reviewPage);
  const records=[];
  for(const learner of data.learners) {
   for(const [id,entry] of Object.entries(learner.state.lessonWork||{})) {
    if(['submitted','approved'].includes(entry.status))records.push({learner,id,entry});
   }
  }
  function recordCard({learner,id,entry}) {
   const signed=entry.status==='approved';
   return `<article class="hub-card"><div class="hub-kicker">${esc(learner.name)}</div><h3>${esc(entry.title||id)}</h3>
    <p class="hub-small">Submitted ${esc(new Date(entry.submittedAt).toLocaleDateString())}</p>
    ${savedResponses(entry)}
    ${signed?`<p>Signed off by ${esc(entry.review?.by)} · ${esc(new Date(entry.review?.at).toLocaleDateString())}</p>`:
     `<form data-form="lesson-review" data-id="${esc(id)}" data-user="${esc(learner.id)}" data-revision="${esc(entry.revision)}">
      <button class="hub-button hub-button-primary" type="submit">Sign off lesson</button><p data-review-result role="status"></p></form>`}</article>`;
  }
  const pending=records.filter(item=>item.entry.status==='submitted'), signed=records.filter(item=>item.entry.status==='approved');
  return heading('Manager review','Lesson sign-off','Review the answers submitted by your assigned coaches, then sign off each lesson.')+
   ((reviewPage>1||data.hasMore)?`<div class="hub-actions" aria-label="Learner pages"><span>Assigned coaches · page ${reviewPage}</span>
    ${reviewPage>1?button('Previous coaches','review-page',reviewPage-1):''}${data.hasMore?button('Next coaches','review-page',reviewPage+1):''}</div>`:'')+
   `<div class="hub-stack"><h2>Awaiting sign-off (${pending.length})</h2>${pending.map(recordCard).join('')||'<p>No lessons are awaiting sign-off.</p>'}
    ${signed.length?`<h2>Signed off (${signed.length})</h2>${signed.map(recordCard).join('')}`:''}</div>`;
 }
 async function signOff(form) {
  const {user,id,revision}=form.dataset;
  if(!demo)return request('lesson-review',{userId:Number(user),lessonId:id,revision});
  const key=['coach','volunteer'].find(person=>persons[person].id===Number(user));
  const state=readStore()[key], entry=state?.lessonWork?.[id];
  if(!me.canReview || entry?.status!=='submitted' || entry.revision!==revision)throw Error('The submission has changed. Reopen Lesson sign-off to review it.');
  entry.status='approved';entry.review={by:me.name,at:new Date().toISOString()};entry.revision=crypto.randomUUID();
  saveDemo(state,key);
 }
 function libraryPage(){return heading('Your coaching toolkit','Session library','Find a game, understand the decisions it invites, and adapt it for the individual child.')+`<div class="hub-toolbar"><label>Find an activity<input type="search" data-control="search" value="${esc(library.search)}" placeholder="Try dribbling, 1v1 or confidence"></label><label>Age group<select data-control="filter-age"><option value="all">All ages</option>${['U6','U8','U10','U12','U14'].map(a=>`<option ${a===library.age?'selected':''}>${a}</option>`).join('')}</select></label><label>Focus<select data-control="filter-theme"><option value="all">All themes</option>${[...new Set(catalogue.resources.flatMap(r=>r.themes))].sort().map(t=>`<option ${t===library.theme?'selected':''} value="${esc(t)}">${esc(t)}</option>`).join('')}</select></label></div><p class="hub-small" data-library-count role="status" style="margin-bottom:15px"></p><div class="hub-resource-grid" data-library-results></div>`;}
 function updateLibrary(){const list=catalogue.resources.filter(r=>(library.age==='all'||r.ages.includes(library.age))&&(library.theme==='all'||r.themes.includes(library.theme))&&`${r.title} ${r.themes.join(' ')} ${r.setup}`.toLowerCase().includes(library.search.toLowerCase()));root.querySelector('[data-library-count]').textContent=`${list.length} ${list.length===1?'activity':'activities'}`;root.querySelector('[data-library-results]').innerHTML=list.length?list.map(r=>`<article class="hub-card"><span class="hub-chip">${esc(r.ages.join(' · '))}</span><h2>${esc(r.title)}</h2><p class="hub-small">${esc(r.themes.join(' · '))}</p><p>${esc(r.setup)}</p><p class="hub-small">${esc(r.minutes)} · ${esc(r.players)}</p><div class="hub-actions">${button('Open activity →','resource',r.id)}</div></article>`).join(''):'<p class="hub-empty">No activities match. Try another word, age group or focus.</p>';}
 function bullets(items){return `<ul>${(items||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`;}
 function resourcePage(id){const r=details.get('resources/'+id);if(!r)return heading('Resources','Activity unavailable','Return to the session library.');return `<div class="hub-reading"><div class="hub-back">${button('← Session library','navigate','library')}</div><article class="hub-card"><div class="hub-kicker">${esc(r.ages.join(' · '))}</div><h1 tabindex="-1">${esc(r.title)}</h1><p class="hub-sub">${esc(r.themes.join(' · '))}</p>${r.mediaId?media(r.mediaId):''}<div class="hub-note"><strong>At a glance</strong><p>${esc(r.minutes)} · ${esc(r.players)}</p><p>Equipment: ${esc(r.equipment)}</p></div>${r.bodyHtml||`<h3>Set up</h3><p>${esc(r.setup)}</p><h3>How to play</h3>${bullets(r.instructions)}<h3>Offer more support</h3>${bullets(r.support)}<h3>Add more challenge</h3>${bullets(r.challenge)}<h3>What to notice</h3>${bullets(r.observe)}`}${r.adaptationsProposed?'<p class="hub-small">Some adaptations or practical setup suggestions are proposed for this hub. Adjust them to the child and setting.</p>':''}${sourceBlock(r.sourceRefs)}<div class="hub-actions">${button('Print activity','print')}${button('Reflect on trying it','navigate','tasks')}</div></article></div>`;}
 function pathwayPage(){const id=me.track==='volunteer'?'volunteer':me.state.age;const pathway=catalogue.pathways.find(x=>x.id===id);if(!pathway)return heading('Pathway','Choose an age group','Open Optional practice to choose your age group.');return heading('Progression with flexibility',esc(pathway.title),esc(pathway.summary))+`<div class="hub-card">${pathway.stages.map((s,i)=>`<section class="hub-stage"><span class="hub-chip">PHASE ${i+1}</span><h2 style="margin-top:12px">${esc(s.title)}</h2><p class="hub-sub">${esc(s.description)}</p><div class="hub-actions">${s.resourceIds.map(id=>{const r=catalogue.resources.find(x=>x.id===id);return r?button(esc(r.title),'resource',id):'';}).join('')}</div></section>`).join('')}<div class="hub-note">Age groups help organise resources. The individual child’s experience, confidence and needs guide your adjustments. These phases are a proposed learning pathway, not a current season schedule.</div></div>`;}
 function tasksPage(){return heading('Learn · Try · Reflect','Your practical development','Use an idea on the field and reflect on the individual child. A mentor reviews the task separately from your quiz results.')+`<div class="hub-card">${catalogue.tasks.map(task=>{const entry=me.state.reflections[task.id];return `<section class="hub-task"><span class="hub-chip${entry?.status==='revise'?' hub-chip-warm':''}">${entry?({submitted:'AWAITING MENTOR REVIEW',approved:'MENTOR APPROVED',revise:'FOLLOW-UP REQUESTED'}[entry.status]||'SUBMITTED'):'NOT SUBMITTED'}</span><h2 style="margin-top:12px">${esc(task.title)}</h2><p class="hub-sub">${esc(task.prompt)}</p><div class="hub-actions">${button(entry?'Open reflection and feedback':'Open practical task','task',task.id)}</div></section>`;}).join('')}<p class="hub-summary-line">Your coordinator assigns your mentor in WordPress. Online learning alone does not authorise unsupervised coaching or replace organisational checks.</p></div>`;}
 function taskPage(id){const task=catalogue.tasks.find(x=>x.id===id);if(!task)return heading('Practical development','Task unavailable','This task is not part of your pathway.');const entry=me.state.reflections[id];return `<div class="hub-reading"><div class="hub-back">${button('← Practical tasks','navigate','tasks')}</div><article class="hub-card"><div class="hub-kicker">Try it on the field</div><h1 tabindex="-1">${esc(task.title)}</h1><p class="hub-sub">${esc(task.prompt)}</p><h3>Your task</h3>${bullets(task.steps)}${entry?.review?`<div class="hub-note"><strong>${entry.status==='approved'?'Mentor approved':'Follow-up requested'} · ${esc(entry.review.by)}</strong><p>${esc(entry.review.text)}</p></div>`:''}<form data-form="reflection" data-id="${esc(id)}"><label>${esc(task.reflectionPrompt)}<textarea rows="7" name="reflection" minlength="20" maxlength="12000" required placeholder="What I noticed… What I tried… What changed… Next time…">${esc(drafts[id]??entry?.text??'')}</textarea></label><p class="hub-small" style="margin-top:8px">Describe the coaching situation without names or identifying details about children. Editing an approved reflection sends it for a fresh review.</p><div class="hub-actions"><button class="hub-button hub-button-primary" type="submit">${entry?'Update reflection':'Submit for mentor review'}</button><span class="hub-small" data-save-label aria-live="polite">${entry?'Saved submission':'Not submitted'}</span></div></form></article></div>`;}
 async function mentoringPage(){if(!me.canReview)return tasksPage();const data=demo?{learners:['coach','volunteer'].map(k=>({...persons[k],state:readStore()[k]||fresh()}))}:await request('mentoring');return heading('Support the coach','Mentor review','Review submitted reflections for your assigned learners. Approve a practical task only after the required real-world observation or conversation.')+`<div class="hub-card">${data.atLimit?'<p class="hub-note">The first 200 learners are shown. Additional pagination is needed before using this version with a larger staff group.</p>':''}${data.learners.length?data.learners.map(user=>`<section class="hub-task"><h2>${esc(user.name)}</h2><p class="hub-small">${esc(user.track)} pathway · ${user.state.completed.length} learning checks completed</p>${Object.entries(user.state.reflections).length?Object.entries(user.state.reflections).map(([id,entry])=>{const task=catalogue.tasks.find(t=>t.id===id)||catalogueAll?.tasks.find(t=>t.id===id);return `<section class="hub-note"><h3>${esc(task?.title||entry.taskTitle||id)}</h3><p class="hub-small">${esc(entry.status)} · ${esc(new Date(entry.submittedAt).toLocaleDateString())}</p><p style="white-space:pre-wrap">${esc(entry.text)}</p>${entry.review?`<p><strong>Previous feedback:</strong> ${esc(entry.review.text)}</p>`:''}<form data-form="review" data-user="${user.id}" data-id="${esc(id)}" data-revision="${esc(entry.revision)}"><label>Feedback<textarea name="feedback" minlength="10" maxlength="12000" rows="3" required placeholder="What you observed and the next helpful step…"></textarea></label><label style="margin-top:10px">Review decision<select name="decision"><option value="revise">Request follow-up</option><option value="approved">Approve practical task</option></select></label><div class="hub-actions"><button type="submit" class="hub-button hub-button-primary">Save feedback</button><span data-review-label class="hub-small" aria-live="polite"></span></div></form></section>`;}).join(''):'<p class="hub-sub">No reflections submitted yet.</p>'}</section>`).join(''):'<p class="hub-empty">No learners are assigned to you. A WordPress administrator can assign mentors in each learner’s profile.</p>'}</div>`;}
 function researchPage(){return heading('Our values and evidence','Our foundations','The individual child is the centre. Research helps us understand and improve our practice; our values explain what we stand for.')+`<div class="hub-card"><div class="hub-note"><h2>Intent over outcome</h2><p>This is a coaching value and parent-facing message to counter outcome bias. Help families notice a child’s decision, courage and learning alongside what happened. It is not a statistical claim that requires proof.</p></div>${catalogue.research.map(r=>`<section class="hub-research"><h3><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)} ↗</a></h3><p style="margin-top:10px">${esc(r.application)}</p><p class="hub-small" style="margin-top:8px">Evidence context: ${esc(r.limitation)}</p></section>`).join('')}<p class="hub-summary-line">These references help us examine and improve practice. Read each finding in the context of the children, setting and outcome studied.</p></div>`;}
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
   case 'practice': html=practicePage(); break;
   case 'daily-three': html=dailyThree.page()+`<div class="hub-actions">${button('Back to optional practice','navigate','practice')}</div>`; break;
   case 'lesson-reviews':
    target.innerHTML='<p role="status">Loading submitted lessons…</p>';
    try{html=await lessonReviews();}
    catch(error){html=heading('Review','Could not load submissions',esc(error.message))+button('Retry','navigate','lesson-reviews');}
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
  if(token!==renderToken)return false;
  target.innerHTML=html;
  if(view==='library')updateLibrary();
  const parent={resource:'library',task:'mentoring',tasks:'mentoring','daily-three':'practice'};
  const destination=['lesson','category','course'].includes(view)?detailDestination(view,id):(parent[view]||view);
  for(const item of root.querySelectorAll('.hub-nav button')) {
   if(item.dataset.id===destination)item.setAttribute('aria-current','page');
   else item.removeAttribute('aria-current');
  }
  return true;
 }
 function detailDestination(type,id) {
  if(type==='lesson') return required(id)?'learning':'practice';
  const courses=type==='course'?[id]:catalogue.courses.filter(course=>course.categoryIds.includes(id)).map(course=>course.id);
  const assigned=catalogue.learningPathways.some(path=>isFoundationPath(path)&&courses.some(course=>path.courseIds.includes(course)));
  return assigned?'learning':'practice';
 }
 function status(message,error=false){const el=root.querySelector('.hub-status');if(!el)return;el.textContent=message;el.dataset.error=String(error);el.setAttribute('role',error?'alert':'status');}
 function focusPageHeading() {
  const target=root.querySelector('.hub-view'), heading=target.querySelector('h1');
  const focusTarget=heading?.getClientRects().length && getComputedStyle(heading).visibility==='visible'?heading:target;
  focusTarget.focus();
  focusTarget.scrollIntoView({block:'nearest'});
 }
 async function navigate(to,id='') {
  if(lessonSaving||support.isBusy()||!support.mayLeave())return;
  if(view==='support'&&to!=='support')support.clear();
  view=to;detailId=id;
  root.querySelector('.hub-menu-toggle').setAttribute('aria-expanded','false');
  status('');
  if(await renderView())focusPageHeading();
 }
 root.addEventListener('click',e=>{if(e.target.closest('a')&&(lessonSaving||support.isBusy()||!support.mayLeave())){e.preventDefault();return;}const b=e.target.closest('[data-action]');if(!b)return;const {action,id}=b.dataset;
  if(action==='toggle-menu'){
   const expanded=b.getAttribute('aria-expanded')==='true';
   b.setAttribute('aria-expanded',String(!expanded));
   return;
  }
  if(action==='reload-academy'){location.reload();return;}
  if(action==='review-page') {
   if(!me.canReview || lessonSaving)return;
   reviewPage=Math.max(1,Number(id)||1);
   navigate('lesson-reviews');return;
  }
  if(action==='navigate'&&id==='lesson-reviews')reviewPage=1;
  if(action==='print'){window.print();return;}if(action==='navigate')navigate(id);else if(['lesson','resource','task','category','course'].includes(action))navigate(action,id);});
 root.addEventListener('input',e=>{if(e.target.dataset.control==='search'){library.search=e.target.value;updateLibrary();}if(e.target.name==='reflection'){const form=e.target.closest('form');drafts[form.dataset.id]=e.target.value;form.querySelector('[data-save-label]').textContent='Unsaved changes';}});
 root.addEventListener('change',async e=>{const control=e.target.dataset.control;if(control==='filter-age'){library.age=e.target.value;updateLibrary();}if(control==='filter-theme'){library.theme=e.target.value;updateLibrary();}if(control==='persona'&&demo){if(lessonSaving||support.isBusy()||!support.mayLeave()){e.target.value=person;return;}support.clear();try{person=e.target.value;const data=readStore();data.person=person;writeStore(data);await load();Object.keys(drafts).forEach(key=>delete drafts[key]);view='dashboard';details.clear();loadedMedia.clear();shell();}catch(error){status(error.message,true);}}if(control==='age') {
   const select=e.target, value=select.value, before=me.state.age;
   select.disabled=true;
   try {
    const state=demo?saveDemo({...me.state,age:value}):await request('preferences',{age:value});
    me.state.age=state.age;
    if(select.isConnected && await renderView()) {
     root.querySelector('[data-control="age"]')?.focus();
     status(demo?'Age group saved in this browser.':'Age group saved.');
    }
   } catch(error){select.value=before;status(error.message,true);}
   finally{select.disabled=false;}
  }});
 root.addEventListener('change',event=>{
  const form=event.target.closest('[data-form="required-lesson"]');
  if(form) {
   form.querySelector('[data-quiz-result]').textContent='Unsaved answers';
   const feedback=event.target.closest('fieldset')?.querySelector('[data-feedback]');
   if(feedback)feedback.textContent='';
  }
 });
 root.addEventListener('submit',async event=>{
  const form=event.target.closest('[data-form="required-lesson"], [data-form="lesson-review"]');
  if(!form)return;
  event.preventDefault();
  if(lessonSaving)return;
  const trigger=event.submitter, lessonId=form.dataset.id;
  const localResult=form.querySelector('[data-quiz-result], [data-review-result]');
  const formData=new FormData(form);
  lessonSaving=true;
  form.setAttribute('aria-busy','true');
  const controls=[...form.querySelectorAll('button, input')];
  controls.forEach(control=>{control.disabled=true;});
  localResult.textContent='Saving…';
  try {
   if(form.dataset.form==='lesson-review') {
    await signOff(form);
    await renderView();
    focusPageHeading();
    status('Lesson signed off. The coach can see your sign-off in My learning.');
   } else {
    const lesson=details.get('lessons/'+lessonId);
    const answers=lesson.quiz.map((_,i)=>formData.has('q'+i)?Number(formData.get('q'+i)):null);
    const submitting=trigger?.value==='submit';
    const result=await recordLesson(lesson,answers,submitting);
    me.state=submitting?result.state:result;
    const summary=root.querySelector('.hub-lesson-top .hub-small');
    if(summary)summary.textContent=`${lesson.minutes} min · ${lessonStatus(lessonId)}`;
    if(!submitting) {
     localResult.textContent=demo?'Progress saved in this browser.':'Progress saved to your account.';
    } else if(result.passed) {
     await renderView();
     root.querySelector('[data-lesson-receipt]')?.focus();
     status('Lesson submitted for manager sign-off.');
    } else {
     result.feedback.forEach((feedback,i)=>{
      form.querySelector(`[data-feedback="${i}"]`).innerHTML=`<div class="hub-feedback${feedback.correct?'':' hub-feedback-wrong'}"><strong>${feedback.correct?'Correct.':'Try again.'}</strong> ${esc(feedback.explanation)}</div>`;
     });
     localResult.textContent=`${result.score} of ${result.total} correct. Draft saved. Review the feedback and try again.`;
    }
   }
  } catch(error) {
   localResult.textContent=error.message||'Your change could not be confirmed. Please retry.';
   status(localResult.textContent,true);
   if(error.status===409 && !form.querySelector('[data-action="reload-academy"]')) {
    localResult.insertAdjacentHTML('afterend',button('Reload Academy','reload-academy'));
   }
  } finally {
   lessonSaving=false;
   form.removeAttribute('aria-busy');
   controls.forEach(control=>{control.disabled=false;});
   if(form.isConnected)trigger?.focus({preventScroll:true});
  }
 });
 root.addEventListener('submit',async e=>{
  const form=e.target.closest('form[data-form]');if(!form || ['required-lesson','lesson-review'].includes(form.dataset.form))return;e.preventDefault();const submit=form.querySelector('button[type=submit]');if(submit.disabled)return;submit.disabled=true;status('Saving…');
  try{
   if(form.dataset.form==='quiz'){
    const lesson=details.get('lessons/'+form.dataset.id),data=new FormData(form);const answers=lesson.quiz.map((_,i)=>data.has(`q${i}`)?Number(data.get(`q${i}`)):null);
    if(answers.some(x=>x===null))throw new Error('Choose an answer for every question.');
    const result=await submitQuiz(lesson.id,answers);me.state=result.state;
    result.feedback.forEach((f,i)=>{form.querySelector(`[data-feedback="${i}"]`).innerHTML=`<div class="hub-feedback${f.correct?'':' hub-feedback-wrong'}"><strong>${f.correct?'Correct.':'Try this again.'}</strong> ${esc(f.explanation)}</div>`;});
    form.querySelector('[data-quiz-result]').textContent=`${result.score} of ${result.total} correct${result.passed?' · Learning check complete':' · Read the explanations and retry'}`;
    status(result.passed?(demo?'Learning check completed and saved in this browser.':'Learning check complete. Your progress is saved.'):'Attempt saved. Review the explanations and retry.');
   } else if(form.dataset.form==='reflection'){
    const text=new FormData(form).get('reflection');me.state=await saveReflection(form.dataset.id,text);delete drafts[form.dataset.id];form.querySelector('[data-save-label]').textContent=demo?'Saved in this browser · awaiting preview mentor':'Saved · awaiting mentor review';await renderView();status('Reflection saved. Your mentor can now review it.');
   } else if(form.dataset.form==='review'){
    const data=new FormData(form),payload={userId:Number(form.dataset.user),taskId:form.dataset.id,revision:form.dataset.revision,status:data.get('decision'),note:data.get('feedback')};
    if(String(payload.note).trim().length<10)throw new Error('Add at least 10 characters of helpful feedback.');
    if(demo){const store=readStore(),who=payload.userId===101?'coach':payload.userId===102?'volunteer':null;if(!who)throw new Error('Learner not found.');const state=store[who]||fresh(),entry=state.reflections[payload.taskId];if(!entry||entry.revision!==payload.revision)throw new Error('The reflection changed. Reload it before reviewing.');entry.status=payload.status;entry.review={text:payload.note,by:me.name,at:new Date().toISOString()};saveDemo(state,who);}else await request('review',payload);
    form.querySelector('[data-review-label]').textContent='Feedback saved';status('Mentor feedback saved. The learner can see it in their task.');
   }
  }catch(error){status(error.message||'Your change was not saved. Please retry.',true);}
  finally{submit.disabled=false;}
 });
 load().then(shell).catch(error=>{root.innerHTML=`<section class="hub-card"><h1>Coach Academy</h1><p role="alert" style="margin:18px 0">${esc(error.message)}</p><button class="hub-button" type="button" data-action="reload">Reload page</button></section>`;root.querySelector('button').addEventListener('click',()=>location.reload());});
})();
