/* Run against a fresh, disposable local WordPress site with the account-flow fixtures. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');

const lesson = require('../source/content/lessons/enter-their-world.json');
const viewport = {width: 320, height: 640};

async function checkLayout(page, screen) {
  const measurements = await page.evaluate(() => {
    const container = document.querySelector('#scys-hub, .scys-gate');
    const outside = [...(container?.querySelectorAll('button, a, select, input, textarea, fieldset, legend, li, h1, h2, p') || [])]
      .filter(element => {
        const box = element.getBoundingClientRect();
        return box.width && box.height && (box.left < -1 || box.right > innerWidth + 1);
      }).map(element => element.tagName + ' ' + element.textContent.trim().slice(0, 65));
    return {width: innerWidth, documentWidth: document.documentElement.scrollWidth, outside};
  });
  assert.equal(measurements.width, viewport.width, screen + ' viewport');
  assert.ok(measurements.documentWidth <= viewport.width, screen + ' overflow: ' + measurements.documentWidth);
  assert.deepEqual(measurements.outside, [], screen + ' has content outside the viewport');
  console.log('PASS 320px ' + screen);
}

// Use native Tab movement even for setup and assertions. Locator.focus() would hide broken tab order.
async function tabTo(page, target, label) {
  await target.first().waitFor({state: 'visible'});
  for (let i = 0; i < 120; i++) {
    if (await target.evaluateAll(elements => elements.includes(document.activeElement))) return;
    await page.keyboard.press('Tab');
  }
  throw Error('Could not reach ' + label + ' with Tab');
}

async function activate(page, target, label, key = 'Enter') {
  await tabTo(page, target, label);
  const focusStyle = await target.evaluateAll(elements => {
    const focused = elements.find(element => element === document.activeElement);
    const style = getComputedStyle(focused);
    return focused.matches(':focus-visible') && (parseFloat(style.outlineWidth) > 0 || style.boxShadow !== 'none');
  });
  assert.ok(focusStyle, label + ' needs a visible keyboard focus indicator');
  await page.keyboard.press(key);
}

async function expectFocus(target, label) {
  await target.waitFor({state:'visible'});
  assert.ok(await target.evaluate(element => document.activeElement === element), label + ' receives focus');
}

async function login(page, origin, username, password) {
  await page.goto(origin);
  await checkLayout(page, 'sign-in gate');
  await activate(page, page.getByRole('link', {name:'Sign in', exact:true}), 'Sign in');
  const user = page.locator('#user_login');
  // WordPress asynchronously focuses this field. Start there once its login script has run.
  await page.waitForFunction(() => document.activeElement.id === 'user_login');
  await page.keyboard.press('Control+a');
  await page.keyboard.type(username);
  await tabTo(page, page.locator('#user_pass'), 'WordPress password');
  await page.keyboard.press('Control+a');
  await page.keyboard.type(password);
  assert.ok(await user.inputValue() === username, 'Username entered by keyboard');
  assert.ok(await page.locator('#user_pass').inputValue() === password, 'Password entered by keyboard');
  await checkLayout(page, 'WordPress login');
  await activate(page, page.locator('#wp-submit'), 'WordPress login');
  await page.locator('#scys-hub .hub-view h1').waitFor();
  await checkLayout(page, username + ' dashboard');
}

async function navigate(page, buttonName, title) {
  const menu = page.getByRole('button', {name:'Academy menu', exact:true});
  await activate(page, menu, 'Academy menu', 'Space');
  assert.equal(await menu.getAttribute('aria-expanded'), 'true');
  const nav = page.getByRole('navigation', {name:'Coach Academy'});
  const destinations = await nav.getByRole('button').evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().height));
  assert.ok(destinations.every(height => height >= 44), 'Navigation targets have 44px minimum height');
  await checkLayout(page, 'expanded Academy menu');
  await activate(page, nav.getByRole('button', {name:buttonName, exact:true}), buttonName);
  const heading = page.locator('#scys-hub').getByRole('heading', {name:title, level:1, exact:true});
  await expectFocus(heading, title);
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  await checkLayout(page, title);
}

async function choose(page, group, index) {
  const radios = group.getByRole('radio');
  await tabTo(page, radios, 'radio group');
  // With no existing answer, Space selects the focused first radio.
  await page.keyboard.press('Space');
  for (let i = 0; i < await radios.count(); i++) {
    if (await radios.nth(index).isChecked()) return;
    await page.keyboard.press('ArrowRight');
  }
  assert.fail('Could not select answer ' + (index + 1) + ' by keyboard');
}

async function verifyKeyboard(browser, origin, credentials) {
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname), 'Use disposable loopback WordPress');
  const context = await browser.newContext({viewport});
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await login(page, origin, 'coach-a', credentials['coach-a']);
    await navigate(page, 'My learning', 'Required learning');
    const hub = page.locator('#scys-hub');
    assert.equal(await hub.getByRole('button', {name:'Start Daily 3'}).count(), 0);
    await activate(page, hub.getByRole('button', {name:lesson.title, exact:true}), 'assigned lesson');
    await expectFocus(hub.getByRole('heading', {name:lesson.title, level:1}), 'required lesson');
    await checkLayout(page, 'required lesson and learning check');
    await activate(page, hub.getByRole('link', {name:'Go to learning check'}), 'skip to learning check');
    await expectFocus(hub.getByRole('heading', {name:'Check your understanding'}), 'learning check');
    const groups = hub.locator('form[data-form="required-lesson"] fieldset');
    await choose(page, groups.nth(0), lesson.quiz[0].correct);
    const save = hub.getByRole('button', {name:'Save progress', exact:true});
    await activate(page, save, 'Save progress');
    await hub.locator('[data-quiz-result]').filter({hasText:'Progress saved'}).waitFor();
    await expectFocus(save, 'Save progress');
    await activate(page, hub.getByRole('link', {name:'Sign out'}), 'sign out');
    await page.getByRole('link', {name:'Sign in', exact:true}).waitFor();
    await login(page, origin, 'coach-a', credentials['coach-a']);
    await activate(page, hub.getByRole('button', {name:'Resume lesson'}), 'Resume lesson');
    await groups.first().waitFor();
    assert.ok(await groups.first().getByRole('radio').nth(lesson.quiz[0].correct).isChecked());
    for (let i = 1; i < lesson.quiz.length; i++) await choose(page, groups.nth(i), lesson.quiz[i].correct);
    await activate(page, hub.getByRole('button', {name:'Submit lesson'}), 'Submit lesson');
    await expectFocus(hub.locator('[data-lesson-receipt]'), 'submitted receipt');
    await checkLayout(page, 'submitted lesson');
    console.log('PASS keyboard sign-in, find, partial save, re-login, resume and submit');
    await navigate(page, 'Dashboard', 'Your dashboard');
    const requiredProgress = await hub.locator('.hub-progress-label').innerText();
    await navigate(page, 'Optional practice', 'Optional practice');
    await activate(page, hub.getByRole('button', {name:'Start Daily 3'}), 'Start Daily 3');
    await expectFocus(hub.getByRole('heading', {name:'Daily 3', level:1}), 'Daily 3');
    const activities = hub.locator('[data-daily-activity]');
    assert.equal(await activities.count(), 3);
    for (let i = 0; i < 3; i++) {
      const activity = activities.nth(i);
      const feedback = activity.getByRole('status');
      await choose(page, activity, 0);
      const first = await feedback.innerText();
      assert.ok(first.trim(), 'First answer has feedback');
      await page.keyboard.press('ArrowRight');
      assert.ok(await activity.getByRole('radio').nth(1).isChecked());
      assert.notEqual(await feedback.innerText(), first, 'Feedback responds to changed answer');
    }
    await tabTo(page, activities.nth(2).getByRole('textbox'), '1v1 reflection');
    await page.keyboard.type('Watch the first touch on the next restart.');
    await checkLayout(page, 'Daily 3 with feedback');
    await navigate(page, 'Dashboard', 'Your dashboard');
    assert.equal(await hub.locator('.hub-progress-label').innerText(), requiredProgress, 'Daily 3 awards no required credit');
    console.log('PASS keyboard choice-specific feedback in all three practice scenarios, with no required credit');
    await activate(page, hub.getByRole('link', {name:'Sign out'}), 'sign out');
    await page.getByRole('link', {name:'Sign in', exact:true}).waitFor();
    await login(page, origin, 'manager', credentials.manager);
    await navigate(page, 'Lesson sign-off', 'Lesson sign-off');
    const card = hub.locator('article').filter({has:page.getByRole('heading', {name:lesson.title, exact:true})});
    for (const question of lesson.quiz) assert.ok((await card.innerText()).includes(question.options[question.correct]));
    await activate(page, card.getByRole('button', {name:'Sign off lesson'}), 'Sign off lesson');
    await card.getByText(/Signed off by /).waitFor();
    await expectFocus(hub.getByRole('heading', {name:'Lesson sign-off', exact:true}), 'review queue after sign-off');
    await checkLayout(page, 'signed-off review');
    assert.deepEqual(errors, []);
    console.log('PASS keyboard review of submitted answers and manager sign-off');
  } finally {
    await context.close();
  }
}

module.exports = {verifyKeyboard};
if (require.main === module) {
  (async () => {
    const [origin, fixture] = process.argv.slice(2);
    const load = createRequire(process.env.SCYS_PLAYWRIGHT || path.resolve(process.env.SCYS_TEST_RUNTIME || path.join(__dirname, 'runtime'), 'package.json'));
    const browser = await load('playwright').chromium.launch({executablePath:process.env.SCYS_BROWSER_EXECUTABLE});
    try {await verifyKeyboard(browser, origin, JSON.parse(fs.readFileSync(fixture, 'utf8')));}
    finally {await browser.close();}
  })().catch(error => {console.error(error); process.exitCode = 1;});
}
