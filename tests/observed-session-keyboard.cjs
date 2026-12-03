const assert = require('node:assert/strict');
const width = 320;
const lesson = require('../source/content/lessons/enter-their-world.json');

async function fit(page, label) {
  const actual = await page.evaluate(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
    clipped: [...document.querySelectorAll('#scys-hub :is(h1,h2,h3,p,li,button,legend,input,select,textarea), .scys-gate a')]
      .filter(el => {
        const r = el.getBoundingClientRect();
        return r.width && r.height && (r.left < -1 || r.right > innerWidth + 1);
      }).map(el => el.tagName + ' ' + el.textContent.trim().slice(0, 50))
  }));
  assert.equal(actual.viewport, width, label + ' viewport');
  assert.ok(actual.document <= width, label + ' horizontal overflow: ' + actual.document);
  assert.deepEqual(actual.clipped, [], label + ' contains clipped content');
}

async function tabTo(page, target, name) {
  await target.first().waitFor({state:'visible'});
  for (let n = 0; n < 100; n++) {
    if (await target.evaluateAll(list => list.includes(document.activeElement))) {
      const visible = await target.evaluateAll(list => {
        const el = list.find(el => el === document.activeElement);
        const style = getComputedStyle(el);
        return el.matches(':focus-visible') && (parseFloat(style.outlineWidth) > 0 || style.boxShadow !== 'none');
      });
      assert.ok(visible, name + ' requires visible keyboard focus');
      return;
    }
    await page.keyboard.press('Tab');
  }
  assert.fail('Tab did not reach ' + name);
}

async function activate(page, target, name, key = 'Enter') {
  await tabTo(page, target, name);
  await page.keyboard.press(key);
}

async function write(page, field, text) {
  await tabTo(page, field, 'form field');
  await page.keyboard.press('Control+a');
  await page.keyboard.type(text);
  assert.ok((await field.inputValue()) === text, 'Keyboard text entry');
}

async function menu(page, destination) {
  const toggle = page.getByRole('button', {name:'Academy menu', exact:true});
  await activate(page, toggle, 'Academy menu', 'Space');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  const nav = page.getByRole('navigation', {name:'Coach Academy'});
  assert.ok(await nav.getByRole('button').evaluateAll(buttons => buttons.every(b => b.getBoundingClientRect().height >= 44)));
  await fit(page, 'open menu');
  await activate(page, nav.getByRole('button', {name:destination, exact:true}), destination);
  await page.waitForFunction(() => document.activeElement.matches('#scys-hub .hub-view h1'));
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await fit(page, destination);
}

async function login(page, origin, user) {
  await page.goto(origin + '/index.php?pagename=academy');
  const gate = page.getByRole('link', {name:'Sign in', exact:true});
  await fit(page, 'sign-in gate');
  await activate(page, gate, 'Sign in');
  // WordPress sets native focus on a short timer after rendering its login page.
  await page.waitForFunction(() => document.activeElement.id === 'user_login');
  await write(page, page.locator('#user_login'), user);
  await write(page, page.locator('#user_pass'), 'Local-test-only-729!');
  await activate(page, page.locator('#wp-submit'), 'WordPress Log In');
  await page.locator('#scys-hub .hub-view h1').waitFor();
  await fit(page, user + ' dashboard');
}

async function logout(page) {
  await activate(page, page.getByRole('link', {name:'Sign out', exact:true}), 'Sign out');
  await page.getByRole('link', {name:'Sign in', exact:true}).waitFor();
}

async function onboardingAndExtended(page, view) {
  await menu(page, 'My learning');
  await view.getByRole('heading', {name:'Required learning', exact:true}).waitFor();
  assert.equal(await view.locator('[data-id="coach-mentoring"]').count(), 0);
  await activate(page, view.getByRole('button', {name:lesson.title, exact:true}), 'assigned onboarding lesson');
  const quiz = view.locator('[data-form="quiz"]');
  for (let i = 0; i < lesson.quiz.length; i++) {
    const radios = quiz.locator('input[name=q' + i + ']');
    await tabTo(page, radios, 'knowledge check question ' + (i + 1));
    await page.keyboard.press('Space');
    for (let n = 0; n < await radios.count() && !await radios.nth(lesson.quiz[i].correct).isChecked(); n++) {
      await page.keyboard.press('ArrowRight');
    }
    assert.ok(await radios.nth(lesson.quiz[i].correct).isChecked());
  }
  await activate(page, quiz.getByRole('button', {name:'Check my answers'}), 'check onboarding answers');
  await quiz.locator('[data-quiz-result]').filter({hasText:'3 of 3 correct'}).waitFor();
  await fit(page, 'onboarding lesson with checked answers');
  await menu(page, 'Extended Learning');
  await view.getByRole('heading', {name:'Extended Learning', exact:true}).waitFor();
  assert.equal(await view.locator('[data-id="coach-foundations"]').count(), 0);
  assert.ok(await view.locator('[data-id="coach-mentoring"]').isVisible());
  await menu(page, 'Dashboard');
}

async function decision(page, value) {
  const form = page.locator('[data-form="observed-review"]');
  const select = form.getByRole('combobox', {name:'Decision',exact:true});
  await tabTo(page, select, 'review decision');
  await page.keyboard.press('Home');
  const options = await select.locator('option').count();
  for (let i = 0; i < options && await select.inputValue() !== value; i++) {
    await page.keyboard.press('ArrowDown');
  }
  assert.equal(await select.inputValue(), value);
  return form;
}

async function focusedAfterAction(page, label) {
  // During a save the receipt owns focus while the queue loads. Check restoration after the view is interactive.
  await page.locator('#scys-hub .hub-view:not([inert])').waitFor();
  // Re-rendered views may return focus to the heading, receipt, or the action itself.
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    return el.closest('#scys-hub') && el.matches('h1,h2,h3,button:enabled,.hub-view,[tabindex="-1"]');
  });
  assert.ok(focused, label + ' must keep focus in the workflow');
}

async function verifyObservedSession(browser, origin) {
  assert.equal(new URL(origin).hostname, '127.0.0.1');
  const context = await browser.newContext({viewport:{width, height:680}, locale:'en-US'});
  const page = await context.newPage();
  const errors = [];
  const evidence = [];
  const pass = label => {evidence.push(label); console.log('PASS: ' + label);};
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const view = page.locator('.hub-view');
  const form = page.locator('[data-form="observed"]');
  const feedback = 'Describe what the players did after the restart.';
  const original = 'In two small games, the coach asked what space the players could see.';
  const revised = original + ' After the restart a player moved wide to receive a pass.';
  const sessionDate = '2026-11-17';
  const observationState = value => view.getByText(value, {exact:true}).first().waitFor();
  const signed = async () => {
    await activate(page, form.getByRole('button', {name:'Submit observed session'}), 'Submit observed session');
    await observationState('Awaiting manager review');
    await focusedAfterAction(page, 'Submit observed session');
    await fit(page, 'submitted observation');
  };
  const saveDecision = async () => {
    const review = view.locator('[data-form="observed-review"]');
    // Hold the queue refresh so the saving announcement and the final focus are checked separately.
    let finishRefresh;
    const refreshGate = new Promise(resolve => {finishRefresh = resolve;});
    await page.route(url => url.searchParams.get('scope') === 'learning', async route => {
      await refreshGate;
      await route.continue();
    }, {times:1});
    try {
      await activate(page, review.getByRole('button', {name:'Save manager decision'}), 'Save manager decision');
      await review.waitFor({state:'detached'});
      assert.ok(await page.locator('.hub-status').evaluate(el => el === document.activeElement && el.textContent === 'Saving…'));
    } finally {finishRefresh();}
    await focusedAfterAction(page, 'Save manager decision');
    await fit(page, 'updated manager review queue');
  };
  try {
    await login(page, origin, 'coach-one');
    await view.getByRole('heading', {name:'License to Coach', exact:true}).waitFor();
    await onboardingAndExtended(page, view);
    pass('Keyboard opens assigned onboarding, grades a learning check and reaches optional Extended Learning separately at 320px');
    await activate(page, view.getByRole('button', {name:'Start observed session'}), 'Start observed session');
    const reflection = form.locator('[name="reflection"]');
    await write(page, reflection, original);
    await activate(page, form.getByRole('button', {name:'Save draft'}), 'Save draft');
    await observationState('Draft saved');
    await focusedAfterAction(page, 'Save draft');
    await fit(page, 'observed session draft');
    await logout(page);
    await login(page, origin, 'coach-one');
    await activate(page, view.getByRole('button', {name:lesson.title, exact:true}), 'saved onboarding lesson');
    await view.getByText(/Learning check complete/, {exact:false}).first().waitFor();
    await menu(page, 'Dashboard');
    await activate(page, view.getByRole('button', {name:'Resume observed session'}), 'Resume observed session');
    assert.equal(await reflection.inputValue(), original);
    const date = form.getByLabel('Session date', {exact:true});
    await tabTo(page, date, 'Session date');
    await page.keyboard.type('11172026'); // en-US month/day/year subfields
    assert.equal(await date.inputValue(), sessionDate);
    await activate(page, form.getByRole('checkbox'), 'confirm observed session', 'Space');
    await signed();
    await menu(page, 'Dashboard');
    await observationState('Awaiting manager review');
    pass('320px keyboard coach saves a partial observation, signs out, resumes, submits, and sees pending dashboard status');

    await logout(page);
    await login(page, origin, 'manager');
    await menu(page, 'Manager sign-off');
    await view.getByText(original, {exact:true}).waitFor();
    const returned = await decision(page, 'revise');
    const note = returned.locator('[name="feedback"]');
    await activate(page, returned.getByRole('button', {name:'Save manager decision'}), 'attempt return without note');
    assert.ok(await note.evaluate(el => el.validity.valueMissing && document.activeElement === el));
    await write(page, note, feedback);
    await fit(page, 'manager return-note form');
    await saveDecision();
    pass('320px keyboard manager reads the observation and returns it with an actionable note');

    await logout(page);
    await login(page, origin, 'coach-one');
    await observationState('Returned for changes');
    await activate(page, view.getByRole('button', {name:'Revise observed session'}), 'Revise observed session');
    await view.getByText(feedback, {exact:true}).waitFor();
    assert.equal(await reflection.inputValue(), original);
    assert.equal(await date.inputValue(), sessionDate);
    await write(page, reflection, revised);
    const confirm = form.getByRole('checkbox');
    if (!await confirm.isChecked()) await activate(page, confirm, 'confirm revised observation', 'Space');
    await signed();
    pass('Coach sees returned dashboard state and exact manager note on fresh sign-in, edits retained evidence, and resubmits by keyboard');

    await logout(page);
    await login(page, origin, 'manager');
    await menu(page, 'Manager sign-off');
    await view.getByText(revised, {exact:true}).waitFor();
    const approval = await decision(page, 'approved');
    const attested = approval.locator('[name="attested"]');
    await activate(page, approval.getByRole('button', {name:'Save manager decision'}), 'attempt approval without attestation');
    assert.ok(await attested.evaluate(el => el.validity.valueMissing && document.activeElement === el));
    await activate(page, attested, 'attest observation', 'Space');
    assert.ok(await attested.isChecked());
    await fit(page, 'manager approval form');
    await saveDecision();
    pass('Manager reviews the revised evidence, attests observation and approves by keyboard with focus retained');

    await logout(page);
    await login(page, origin, 'coach-one');
    await observationState('Approved');
    await activate(page, view.getByRole('button', {name:'View signed-off session'}), 'View signed-off session');
    await observationState('Approved');
    await view.getByText(revised, {exact:true}).waitFor();
    await fit(page, 'approved observation');
    assert.equal(await form.count(), 0);
    assert.deepEqual(errors, []);
    pass('Fresh coach sign-in shows the approved dashboard and observation, with no editable submission or browser errors');
    return evidence;
  } finally {
    await context.close();
  }
}

module.exports = {verifyObservedSession};
