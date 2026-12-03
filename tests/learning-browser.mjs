/** Disposable in-memory WordPress; no native directory mounts or real accounts. */
import http from 'node:http';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {createRequire} from 'node:module';
const runtime=process.env.SCYS_TEST_RUNTIME;if(!runtime)throw Error('Set SCYS_TEST_RUNTIME to an npm folder containing @wp-playground/cli.');
fs.mkdirSync('releases',{recursive:true});
const require=createRequire(path.join(runtime,'package.json'));
const {loadNodeRuntime}=require('@php-wasm/node');const {bootWordPressAndRequestHandler}=require('@wp-playground/wordpress');
const phpVersion=process.env.SCYS_PHP||'8.3',wpVersion=process.env.SCYS_WP||'6.9.11';
const wpZip=path.join(os.homedir(),'.wordpress-playground',wpVersion+'.zip');
const cliDir=path.dirname(require.resolve('@wp-playground/cli/package.json'));
let sqliteZip=path.join(cliDir,'sqlite-database-integration.zip');
if(!fs.existsSync(sqliteZip)){const buildsDir=path.dirname(require.resolve('@wp-playground/wordpress-builds/package.json'));sqliteZip=path.join(buildsDir,'src/sqlite-database-integration/sqlite-database-integration-trunk.zip');}
if(!/^\d+\.\d+(?:\.\d+)?$/.test(wpVersion))throw Error('Use a numeric WordPress version.');
if(!fs.existsSync(wpZip)){
 const url='https://wordpress.org/wordpress-'+wpVersion+'.zip';console.log('Downloading official isolated-test WordPress release: '+url);
 const response=await fetch(url);if(!response.ok)throw Error('WordPress download failed: '+response.status);
 fs.mkdirSync(path.dirname(wpZip),{recursive:true});fs.writeFileSync(wpZip+'.partial',new Uint8Array(await response.arrayBuffer()));fs.renameSync(wpZip+'.partial',wpZip);
}
if(!sqliteZip)throw Error('The official SQLite integration bundled with Playground is required.');
let pid=1;
const server=http.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
const handler=await bootWordPressAndRequestHandler({siteUrl:origin,phpVersion,maxPhpInstances:1,createPhpRuntime:()=>loadNodeRuntime(phpVersion,{emscriptenOptions:{processId:pid++}}),wordPressZip:new File([fs.readFileSync(wpZip)],'wordpress.zip'),sqliteIntegrationPluginZip:new File([fs.readFileSync(sqliteZip)],'sqlite.zip')});
const php=await handler.getPrimaryPhp();
function copy(dir,target){php.mkdir(target);for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const from=path.join(dir,entry.name),to=target+'/'+entry.name;if(entry.isDirectory())copy(from,to);else if(entry.isFile())php.writeFile(to,fs.readFileSync(from));}}
copy(path.resolve('plugin/scys-coach-hub'),'/wordpress/wp-content/plugins/scys-coach-hub');
php.mkdir('/tests');for(const file of ['all-integration.php','wordpress-integration.php','mentoring-integration.php','claude-review-integration.php'])php.writeFile('/tests/'+file,fs.readFileSync('tests/'+file));

php.writeFile('/tests/learning-integration.php',fs.readFileSync('tests/learning-integration.php'));
const result=await php.run({scriptPath:'/tests/learning-integration.php'});console.log(result.text);if(result.errors)console.error(result.errors);assert(result.text.includes('ALL LEARNING CHECKS PASSED'));
server.on('request',async(req,res)=>{try{const chunks=[];for await(const chunk of req)chunks.push(chunk);const response=await handler.request({url:origin+req.url,method:req.method,headers:req.headers,body:Buffer.concat(chunks)});res.writeHead(response.httpStatusCode,response.headers);res.end(Buffer.from(response.bytes));}catch(e){console.error(e);res.writeHead(500);res.end(String(e));}});
const browserRequire=createRequire(process.env.SCYS_PLAYWRIGHT||path.join(runtime,'package.json'));const {chromium}=browserRequire('playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.SCYS_BROWSER_EXECUTABLE||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{await runBrowser(browser,origin);}finally{await browser.close();server.close();php.exit();}
async function runBrowser(browser,origin){
 const evidence=[];const pass=label=>{evidence.push(label);console.log('PASS: '+label);};
 const context=await browser.newContext({viewport:{width:320,height:780}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
 const login=async name=>{await page.goto(origin+'/wp-login.php?redirect_to='+encodeURIComponent(origin+'/index.php?pagename=academy'));await page.getByLabel('Username or Email Address').fill(name);await page.getByLabel('Password',{exact:true}).fill('Local-test-only-729!');await page.getByRole('button',{name:'Log In',exact:true}).click();await page.locator('.hub-view h1').waitFor();};
 const logout=async()=>{await page.getByRole('link',{name:'Sign out',exact:true}).click();await page.goto(origin+'/index.php?pagename=academy');await page.getByRole('link',{name:'Sign in',exact:true}).waitFor();};
 const menu=async name=>{await page.getByRole('button',{name:'Academy menu',exact:true}).click();await page.getByRole('button',{name,exact:true}).click();};
 const fits=async label=>{assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label);pass(label);};
 const keyboardActivate=async locator=>{for(let i=0;i<100;i++){if(await locator.evaluate(el=>document.activeElement===el)){await page.keyboard.press('Enter');return;}await page.keyboard.press('Tab');}throw Error('Keyboard did not reach '+await locator.textContent());};
 await login('coach-one');pass('Coach one signs in through native WordPress');
 await fits('Dashboard fits a 320px phone screen');
 await keyboardActivate(page.getByRole('button',{name:'Academy menu',exact:true}));
 assert.equal(await page.getByRole('button',{name:'Academy menu',exact:true}).getAttribute('aria-expanded'),'true');
 await keyboardActivate(page.getByRole('button',{name:'My learning',exact:true}));await page.getByRole('heading',{name:'Your learning pathway',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Academy menu',exact:true}).getAttribute('aria-expanded'),'false');pass('Keyboard opens menu, selects learning and closes menu');
 assert(await page.getByText('Required learning',{exact:true}).count());assert(await page.getByText('Optional practice and support',{exact:true}).count());pass('Required learning is visibly separate from optional support');
 await page.locator('[data-action=course][data-id=coach-foundations]').click();await page.locator('[data-action=category][data-id=child-first]').click();await page.locator('[data-action=lesson][data-id=why-we-coach]').click();await page.locator('[data-form=quiz]').waitFor();
 const lesson=JSON.parse(fs.readFileSync('source/content/lessons/why-we-coach.json','utf8'));
 await page.locator('input[name=q0]').nth(lesson.quiz[0].correct).check();await page.locator('[data-lesson-note]').fill('Synthetic reflection: more game time, one short question.');
 await keyboardActivate(page.getByRole('button',{name:'Save and resume later',exact:true}));await page.getByRole('status').filter({hasText:'Lesson saved.'}).waitFor();pass('Keyboard saves incomplete lesson and notes');await fits('Lesson and saved draft fit 320px');
 await logout();
 await login('coach-two');assert(!(await page.locator('.hub-view').textContent()).includes('Saved draft'));await page.getByRole('button',{name:'Continue learning →',exact:true}).click();await page.locator('[data-lesson-note]').waitFor();assert.equal(await page.locator('[data-lesson-note]').inputValue(),'');assert.equal(await page.locator('[data-form=quiz] input:checked').count(),0);pass('Coach two cannot see coach one answers or notes');
 await page.locator('input[name=q1]').nth(0).check();await page.locator('[data-lesson-note]').fill('Coach two independent draft.');await page.getByRole('button',{name:'Save and resume later',exact:true}).click();await page.getByRole('status').filter({hasText:'Lesson saved.'}).waitFor();
 await logout();await login('coach-one');await page.getByRole('button',{name:'Continue learning →',exact:true}).click();await page.locator('[data-lesson-note]').waitFor();assert.equal(await page.locator('[data-lesson-note]').inputValue(),'Synthetic reflection: more game time, one short question.');assert(await page.locator(`input[name=q0][value="${lesson.quiz[0].correct}"]`).isChecked());pass('Coach one resumes partial answers and notes after logout and re-login');
 await page.route('**/lesson-draft',route=>route.abort(),{times:1});await page.locator('[data-lesson-note]').fill('Synthetic reflection: more game time, one short question. Retained after failed save.');await page.getByRole('button',{name:'Save and resume later',exact:true}).click();await page.getByRole('alert').filter({hasText:'fetch'}).waitFor();assert((await page.locator('[data-lesson-note]').inputValue()).includes('Retained after failed save.'));pass('Failed lesson save reports an error and retains typed notes');await page.getByRole('button',{name:'Save and resume later',exact:true}).click();await page.getByRole('status').filter({hasText:'Lesson saved.'}).waitFor();pass('Failed lesson save can be retried');
 for(const [i,q] of lesson.quiz.entries())await page.locator(`input[name=q${i}][value="${q.correct}"]`).check();
 await keyboardActivate(page.getByRole('button',{name:'Check my answers',exact:true}));await page.locator('[data-quiz-result]').filter({hasText:'3 of 3 correct'}).waitFor();await keyboardActivate(page.getByRole('button',{name:'Submit lesson for sign-off',exact:true}));await page.getByRole('status').filter({hasText:'Lesson submitted.'}).waitFor();pass('Keyboard grades and submits lesson with saved account progress');
 await logout();await login('manager');await menu('Manager sign-off');await page.getByRole('heading',{name:'Manager sign-off',exact:true}).waitFor();assert(!(await page.locator('.hub-view').textContent()).includes('coach-two'));assert((await page.locator('.hub-view').textContent()).includes('Synthetic reflection'));await fits('Assigned manager review fits 320px');
 await page.getByLabel('Manager feedback',{exact:true}).fill('Reviewed the game-based response and lesson.');await page.getByLabel('Decision',{exact:true}).selectOption('approved');await keyboardActivate(page.getByRole('button',{name:'Save manager decision',exact:true}));await page.getByRole('status').filter({hasText:'Manager decision saved.'}).waitFor();pass('Assigned manager signs off by keyboard');
 await logout();await login('coach-one');await page.locator('[data-action=lesson][data-id=why-we-coach]').click();await page.getByText('Manager signed off',{exact:true}).waitFor();assert((await page.locator('.hub-view').textContent()).includes('Reviewed the game-based response and lesson.'));pass('Manager sign-off and feedback survive coach re-login');
 await menu('Daily 3 · optional');for(let i=0;i<3;i++){const form=page.locator('[data-form=daily]').nth(i);await form.locator('input[value="0"]').check();await keyboardActivate(form.getByRole('button',{name:'Get feedback',exact:true}));assert((await form.locator('[data-daily-feedback]').textContent()).length>30);}await fits('All three Daily 3 scenarios fit 320px');pass('All three optional scenarios provide immediate keyboard-accessible feedback');
 await page.screenshot({path:'releases/learning-daily-320.png',fullPage:true});await menu('Dashboard');assert((await page.locator('.hub-view').textContent()).includes('1 of 5 complete'));pass('Daily 3 leaves required completion unchanged');
 await page.setViewportSize({width:1280,height:900});await fits('Desktop dashboard fits 1280px');assert(await page.getByRole('button',{name:'My learning',exact:true}).isVisible());pass('Desktop navigation remains available');
 assert.deepEqual(errors,[]);pass('No browser JavaScript errors');fs.writeFileSync('releases/learning-browser-results.json',JSON.stringify(evidence,null,2));await context.close();
}
