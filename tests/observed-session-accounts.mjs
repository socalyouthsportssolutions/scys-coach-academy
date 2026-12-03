// Real browser cookies and nonces from the disposable WordPress instance in learning-browser.mjs.
import assert from 'node:assert/strict';

const fixturePassword = 'Local-test-only-729!';
const coachNotes = 'Synthetic observation: after a short question both pairs restarted their game.';
const otherNotes = 'Private second coach observation about the next small-sided game.';

async function signIn(browser, origin, name, password = fixturePassword) {
  const page = await browser.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin + '/index.php?pagename=academy');
  await page.getByRole('link', {name:'Sign in', exact:true}).click();
  // Core schedules its username focus after the login form renders.
  await page.waitForFunction(() => document.activeElement.id === 'user_login');
  await page.locator('#user_login').fill(name);
  await page.locator('#user_pass').fill(password);
  await page.locator('#wp-submit').click();
  try {
    await page.locator('#scys-hub .hub-view h1').waitFor();
  } catch (error) {
    const messages = await page.locator('#login_error, #scys-hub [role="alert"]').allTextContents();
    throw Error('WordPress sign-in for ' + name + ' ended on ' + new URL(page.url()).pathname +
      ' (' + messages.join(' ') + ')', {cause:error});
  }
  return page;
}

async function api(page, route, body, query = {}) {
  return page.evaluate(async ({route,body,query}) => {
    const config = window.SCYS_HUB;
    const url = new URL(config.api + route);
    for (const [key,value] of Object.entries(query)) url.searchParams.set(key,value);
    const response = await fetch(url,{
      method:body ? 'POST' : 'GET', credentials:'same-origin',
      headers:{'X-WP-Nonce':config.nonce,'Content-Type':'application/json'},
      body:body && JSON.stringify(body)
    });
    return {status:response.status,data:await response.json()};
  },{route,body,query});
}

async function ok(page, route, body, query) {
  const response = await api(page,route,body,query);
  assert.equal(response.status,200,route + ': ' + (response.data.message || response.status));
  return response.data;
}

function hidesNotes(payload, notes) {
  assert(!JSON.stringify(payload).includes(notes),'Unexpected private observation in response');
}

async function signedOut(page) {
  const meURL = await page.evaluate(() => window.SCYS_HUB.api + 'me');
  await page.getByRole('link',{name:'Sign out',exact:true}).click();
  await page.getByRole('link',{name:'Sign in',exact:true}).waitFor();
  assert.equal((await page.request.get(meURL)).status(),401);
  await page.context().close();
}

export async function verifyObservedAccounts(browser, origin, administrator) {
  const evidence = [];
  function pass(label) { evidence.push(label); console.log('PASS: ' + label); }
  let coach = await signIn(browser,origin,'coach-one');
  const other = await signIn(browser,origin,'coach-two');
  const manager = await signIn(browser,origin,'manager');
  const admin = await signIn(browser,origin,administrator.name,administrator.password);
  try {
    const learner = await ok(coach,'me');
    const second = await ok(other,'me');
    const completed = learner.state.completed;
    assert(completed.includes('why-we-coach'));
    assert.equal(learner.state.learning['why-we-coach'].status,'approved');
    assert.equal(learner.state.observedSession,null);
    const firstFields = {sessionDate:'2020-05-16',reflection:coachNotes};
    const otherFields = {sessionDate:'2020-05-17',reflection:otherNotes};
    const draft = (await ok(coach,'observed-session-draft',{fields:firstFields,revision:null})).observedSession;
    assert.equal(draft.status,'draft');
    await signedOut(coach);
    coach = await signIn(browser,origin,'coach-one');
    assert.deepEqual((await ok(coach,'me')).state.observedSession.fields,firstFields);
    assert.equal((await ok(other,'me')).state.observedSession,null);
    assert.equal((await api(other,'mentoring',undefined,{scope:'learning'})).status,403);
    const queue = await ok(manager,'mentoring',undefined,{scope:'learning'});
    hidesNotes(queue,coachNotes);
    assert.deepEqual(queue.learners.map(row => row.id),[learner.id]);

    const anotherDraft = (await ok(other,'observed-session-draft',{fields:otherFields,revision:null})).observedSession;
    const anotherSubmit = (await ok(other,'observed-session-submit',{revision:anotherDraft.revision,observed:true})).observedSession;
    assert.equal(anotherSubmit.status,'submitted');
    const reviewOther = {userId:second.id,revision:anotherSubmit.revision,status:'approved',note:'',attested:true};
    assert.equal((await api(manager,'observed-session-review',reviewOther)).status,403);
    assert.equal((await api(other,'observed-session-review',reviewOther)).status,403);
    pass('Native sign-out and fresh sign-in restore only the coach’s own draft; the reviewer cannot sign the other coach’s submission');

    const submitted = (await ok(coach,'observed-session-submit',{revision:draft.revision,observed:true})).observedSession;
    assert.equal(submitted.status,'submitted');
    const review = {userId:learner.id,revision:submitted.revision,status:'approved',attested:true,note:'Synthetic session observed by assigned reviewer.'};
    assert.equal((await api(admin,'observed-session-review',review)).status,403);
    assert.equal((await api(coach,'observed-session-review',review)).status,403);
    const scopedAdmin = await ok(admin,'mentoring',undefined,{scope:'learning'});
    assert.deepEqual(scopedAdmin.learners,[]);
    for (const response of [await ok(admin,'mentoring'), await ok(admin,'support')]) {
      hidesNotes(response,coachNotes);
      hidesNotes(response,otherNotes);
    }
    // The earlier reflection endpoints must enforce the same reviewer assignment.
    const practical = await ok(coach,'reflection',{taskId:'observe-individual',text:'Synthetic practical task for the existing reflection route.'});
    const decision = await api(admin,'review',{userId:learner.id,taskId:'observe-individual',
      revision:practical.reflections['observe-individual'].revision,status:'approved',note:'Synthetic practical feedback.'});
    assert.equal(decision.status,403);
    hidesNotes(await ok(admin,'mentoring'),'Synthetic practical task for the existing reflection route.');
    hidesNotes(decision.data,coachNotes);
    const managerQueue = await ok(manager,'mentoring',undefined,{scope:'learning'});
    assert.equal(managerQueue.learners[0].state.observedSession.fields.reflection,coachNotes);
    hidesNotes(managerQueue,otherNotes);
    pass('An unassigned administrator cannot sign or read observed-session notes through review, roster or mentoring routes');

    const hub = manager.locator('#scys-hub');
    await hub.locator('[data-action="navigate"][data-id="lesson-reviews"]').first().click();
    const form = hub.locator('[data-form="observed-review"]');
    await form.waitFor();
    assert((await hub.innerText()).includes(coachNotes));
    assert(!(await hub.innerText()).includes(otherNotes));
    await form.getByRole('combobox',{name:'Decision',exact:true}).selectOption('approved');
    await form.getByLabel('Manager feedback',{exact:true}).fill(review.note);
    await form.getByRole('checkbox').check();
    const accepted = manager.waitForResponse(response => response.request().method() === 'POST' &&
      response.url().includes('observed-session-review'));
    await form.getByRole('button',{name:'Save manager decision',exact:true}).click();
    assert.equal((await accepted).status(),200);
    await form.waitFor({state:'detached'});
    await signedOut(coach);
    coach = await signIn(browser,origin,'coach-one');
    const approved = (await ok(coach,'me')).state;
    assert.equal(approved.observedSession.status,'approved');
    assert.equal(approved.observedSession.review.text,review.note);
    assert.equal(approved.learning['why-we-coach'].status,'approved');
    assert.deepEqual(approved.completed,completed);
    assert.equal((await ok(other,'me')).state.observedSession.status,'submitted');
    pass('Direct assigned-manager approval persists after re-login, preserves quiz credit and leaves the other coach pending');
    return evidence;
  } finally {
    for (const page of [coach,other,manager,admin]) await page.context().close();
  }
}
