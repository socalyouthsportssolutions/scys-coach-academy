const {createRequire}=require('node:module');
const path=require('node:path'),fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const runtimeRequire=createRequire(process.env.SCYS_PLAYWRIGHT||path.resolve(process.env.SCYS_TEST_RUNTIME||path.join(__dirname,'runtime'),'package.json'));
const {chromium}=runtimeRequire('playwright');
const root=path.resolve(__dirname,'../preview'),out=path.resolve(__dirname,'../releases');
fs.mkdirSync(out,{recursive:true});
const server=http.createServer((req,res)=>{const name=decodeURIComponent(req.url.split('?')[0]);const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}try{const body=fs.readFileSync(file);res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.json')?'application/json':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'image/jpeg');res.end(body);}catch{res.writeHead(404);res.end();}});
const results=[];function ok(condition,label){assert(condition,label);results.push(label);console.log('PASS: '+label);}
// Preserve an open manager form while another tab switches the active preview persona.
async function checkPreviewAssignments(page) {
 const storeKey='scys-coach-hub-preview-v1';
 await page.evaluate(key=>{
  const store=JSON.parse(localStorage.getItem(key));
  const submission={status:'submitted',revision:'submitted-1',submittedAt:new Date().toISOString()};
  store.coach.observedSession={...submission,fields:{sessionDate:'2026-09-01',reflection:'Synthetic observed-session evidence'}};
  store.coach.learning={'why-we-coach':{...submission,title:'Why we coach',note:'Synthetic onboarding evidence'}};
  store.coach.reflections={'observe-individual':{...submission,text:'Synthetic practical evidence'}};
  store.person='mentor';
  localStorage.setItem(key,JSON.stringify(store));
 },storeKey);
 await page.reload();
 const other=await page.context().newPage();
 try {
  await other.goto(page.url());
  const paths=[
   {page:'Manager sign-off',selector:'[data-form=observed-review]',evidence:'Synthetic observed-session evidence'},
   {page:'Manager sign-off',selector:'[data-form=lesson-review]',evidence:'Synthetic onboarding evidence'},
   {page:'Reflection review',selector:'[data-form=review]',evidence:'Synthetic practical evidence'}
  ];
  for(const target of paths) {
   await other.getByLabel('Preview persona').selectOption('mentor');
   await page.getByRole('button',{name:target.page,exact:true}).click();
   const form=page.locator(target.selector).first();
   await form.waitFor();
   await page.getByText(target.evidence,{exact:true}).waitFor();
   await form.locator('[name=decision]').selectOption('revise');
   await form.locator('[name=feedback]').fill('Review this example again.');
   await other.getByLabel('Preview persona').selectOption('admin');
   await other.getByRole('button',{name:target.page,exact:true}).click();
   await other.locator('.hub-view h1').filter({hasText:target.page==='Reflection review'?'Mentor review':'Manager sign-off'}).waitFor();
   assert.equal(await other.locator(target.selector).count(),0);
   assert.equal(await other.getByText(target.evidence,{exact:true}).count(),0);
   await form.locator('button[type=submit]').click();
   await page.getByRole('alert').filter({hasText:'Only the assigned manager'}).waitFor();
   await page.getByRole('button',{name:'Dashboard',exact:true}).click();
  }
  const state=await other.evaluate(key=>JSON.parse(localStorage.getItem(key)).coach,storeKey);
  assert.deepEqual([state.observedSession.status,state.learning['why-we-coach'].status,state.reflections['observe-individual'].status],['submitted','submitted','submitted']);
  ok(true,'Preview manager sees assigned work, coordinator sees no private review evidence, and stale forms cannot change lessons, observations or practical reflections');
 } finally {await other.close();}
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,...(process.env.SCYS_BROWSER_EXECUTABLE?{executablePath:process.env.SCYS_BROWSER_EXECUTABLE}:{})});let debugPage;
 try{
 const context=await browser.newContext({viewport:{width:1280,height:900}});
 const page=await context.newPage(),errors=[];debugPage=page;page.on('pageerror',e=>{errors.push(e.message);console.log('BROWSER ERROR: '+e.message);});
 const fetched=[];page.on('request',r=>fetched.push(r.url()));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.getByRole('button',{name:'My learning',exact:true}).waitFor();
 ok(!fetched.some(u=>u.includes('/content/lessons/')),'Startup does not fetch unopened lesson bodies');
 await page.getByRole('button',{name:'Extended Learning',exact:true}).click();await page.locator('[data-action="course"][data-id="coach-mentoring"]').click();await page.locator('[data-action="category"][data-id="coach-mentoring"]').click();
 ok(await page.locator('.hub-list [data-action="lesson"]').count()===7,'Shared category displays seven ordered lessons');
 await page.locator('[data-action="lesson"][data-id="mentoring-research"]').click();await page.getByRole('heading',{name:'What the research tells us',exact:true}).waitFor();
 for(const [q,a] of [[0,1],[1,2],[2,0]])await page.locator(`input[name="q${q}"][value="${a}"]`).check();
 await page.getByRole('button',{name:'Check my answers',exact:true}).click();await page.locator('[data-quiz-result]').filter({hasText:'3 of 3 correct'}).waitFor();
 ok(true,'Mentoring quiz completes through existing lesson flow');
 await page.getByRole('button',{name:'My mentoring',exact:true}).click();await page.getByRole('button',{name:'New request',exact:true}).click();
 await page.getByLabel('Current season / team',{exact:true}).fill('Synthetic autumn U8');await page.getByLabel('Age group',{exact:true}).fill('U8');await page.getByLabel('Location',{exact:true}).fill('Synthetic field');await page.getByLabel('One coaching topic',{exact:true}).fill('Reduce waiting with two games');await page.getByLabel('Proposed date and time (local)',{exact:true}).fill('2026-11-09T16:00');await page.getByLabel('Agreed arrangement:',{exact:false}).fill('Coach leads. Mentor observes then hands back. Supervision remains agreed, never alone.');await page.getByLabel('I am the coach and agree').check();
 await page.getByRole('button',{name:'Save request',exact:true}).click();await page.getByText('Mentoring record saved.',{exact:true}).count();await page.getByRole('heading',{name:'Linked visits',exact:true}).waitFor();
 let stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('scys-mentoring-synthetic-preview-v1')));ok(stored.length===1&&stored[0].status==='requested','Request saved once; submission does not confirm appointment');
 await page.getByLabel('Preview persona').selectOption('volunteer');await page.getByRole('button',{name:'My mentoring',exact:true}).click();await page.getByText('No requests for this account.',{exact:false}).waitFor();ok(true,'Volunteer preview does not display another account’s requests');
 await page.getByLabel('Preview persona').selectOption('mentor');await page.getByRole('button',{name:'Assigned-coach mentoring',exact:true}).click();await page.getByRole('button',{name:'Open request',exact:true}).click();await page.getByLabel('Request status',{exact:true}).selectOption('confirmed');await page.getByLabel('I am the assigned mentor and accept').check();await page.getByRole('button',{name:'Save request',exact:true}).click();await page.getByText('Current mentor acceptance: recorded.',{exact:false}).waitFor();
 ok(true,'Assigned mentor accepts and confirms coach-agreed arrangement');
 for(const [label,value] of [['Actual visit date and time (local)','2026-11-09T16:00'],['Agreed focus','Shorter adult explanations'],['Factual observation 1','Adult used one short cue.'],['Factual observation 2','Adult restarted the game quickly.'],['Strength to keep','Calm tone'],['One next action','Repeat two parallel games'],['Follow-up due','2026-11-09']])await page.getByLabel(label,{exact:true}).fill(value);
 await page.getByLabel('Relevant resource',{exact:true}).selectOption('hide-seek');await page.getByLabel('Follow-up owner',{exact:true}).selectOption('coach');await page.getByLabel('I am the coach or assigned mentor and confirm').check();await page.getByRole('button',{name:'Save delivered visit',exact:true}).click();await page.getByText('Attendance confirmed by adult account',{exact:false}).count();
 stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('scys-mentoring-synthetic-preview-v1')));ok(Object.values(stored[0].visits).length===1&&stored[0].status==='follow-up due','Delivered visit preserves pending follow-up');
 await page.getByLabel('Agreed focus',{exact:true}).fill('Second synthetic visit draft');await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByRole('heading',{name:'Linked visits',exact:true}).waitFor();
 stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('scys-mentoring-synthetic-preview-v1')));ok(Object.values(stored[0].visits).length===2,'A second linked draft does not overwrite the first visit');
 await page.reload();await page.getByRole('button',{name:'Assigned-coach mentoring',exact:true}).click();await page.getByText('Overdue',{exact:true}).waitFor();ok(true,'Synthetic records and overdue action survive refresh');
 await page.getByRole('button',{name:'Open request',exact:true}).click();await page.getByLabel('One coaching topic',{exact:true}).fill('Keep the unsaved text after failure');
 await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='scys-mentoring-synthetic-preview-v1')throw Error('Synthetic save failure');return window.originalSetItem.call(this,k,v);};});
 await page.getByRole('button',{name:'Save request',exact:true}).click();await page.getByRole('alert').filter({hasText:'Synthetic save failure'}).waitFor();ok(await page.getByLabel('One coaching topic',{exact:true}).inputValue()==='Keep the unsaved text after failure','Failed save reports error and retains draft');
 await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem;});await page.getByRole('button',{name:'Save request',exact:true}).click();await page.getByRole('status').filter({hasText:'Saved synthetic record in this browser.'}).waitFor();ok(true,'Unchanged failed save can be retried');
 await page.getByLabel('One coaching topic',{exact:true}).fill('Stale edit must not win');await page.evaluate(()=>{const k='scys-mentoring-synthetic-preview-v1',d=JSON.parse(localStorage.getItem(k));d[0].version++;localStorage.setItem(k,JSON.stringify(d));});await page.getByRole('button',{name:'Save request',exact:true}).click();await page.getByRole('alert').filter({hasText:'Another save changed'}).waitFor();ok(true,'Stale browser edit is rejected with draft retained');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Refresh records',exact:true}).click();await page.getByRole('button',{name:'Field cards',exact:true}).click();await page.getByRole('heading',{name:'Mentoring field cards',exact:true}).waitFor();
 await page.emulateMedia({media:'print'});ok(await page.locator('.hub-field-card').count()===4,'Four printable blank field cards are available');await page.pdf({path:path.join(out,'mentoring-blank-field-cards.pdf'),format:'A4',printBackground:true});await page.emulateMedia({media:'screen'});
 await page.setViewportSize({width:320,height:780});ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Field cards fit a 320px viewport without horizontal overflow');await page.screenshot({path:path.join(out,'mentoring-mobile.png'),fullPage:true});
 await page.getByRole('button',{name:'Back to requests',exact:true}).click();await page.getByRole('button',{name:'Open request',exact:true}).click();ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Request and linked-visit forms fit a 320px viewport');
 const unlabeled=await page.locator('[data-support-content] input:not([type=hidden]),[data-support-content] select,[data-support-content] textarea').evaluateAll(els=>els.filter(e=>e.labels.length===0&&!e.getAttribute('aria-label')).length);ok(unlabeled===0,'All mentoring form controls have labels');await page.keyboard.press('Tab');ok(await page.evaluate(()=>document.activeElement!==document.body),'Keyboard focus reaches interactive controls');
 await page.setViewportSize({width:1280,height:900});await page.screenshot({path:path.join(out,'mentoring-desktop.png'),fullPage:false});await checkPreviewAssignments(page);ok(errors.length===0,'No browser JavaScript errors');
 }finally{if(debugPage){fs.writeFileSync(path.join(out,'browser-last-step.html'),await debugPage.content());await debugPage.screenshot({path:path.join(out,'browser-last-step.png'),fullPage:true});}await browser.close();server.close();fs.writeFileSync(path.join(out,'mentoring-browser-results.json'),JSON.stringify({checks:results.length,passed:results},null,2));}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
