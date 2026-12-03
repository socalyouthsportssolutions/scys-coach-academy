// Run after tests/run-isolated.mjs, using the same SCYS_TEST_RUNTIME and cached WP release.
// Each invocation creates an in-memory database and three temporary accounts.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import keyboard from './learning-keyboard.cjs';

const runtime = createRequire(path.resolve(process.env.SCYS_TEST_RUNTIME || 'tests/runtime', 'package.json'));
const { loadNodeRuntime } = runtime('@php-wasm/node');
const { bootWordPressAndRequestHandler } = runtime('@wp-playground/wordpress');
const { chromium } = runtime('playwright');
const phpVersion = process.env.SCYS_PHP || '8.3';
const wpVersion = process.env.SCYS_WP || '6.9.11';
const passwords = Object.fromEntries(['coach-a', 'coach-b', 'manager'].map(name => [name, randomBytes(24).toString('hex')]));
const lessonId = 'why-we-coach';
const { quiz } = JSON.parse(fs.readFileSync('source/content/lessons/why-we-coach.json', 'utf8'));

function copyPlugin(php, from, to) {
  php.mkdir(to);
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const file = path.join(from, entry.name);
    const dest = to + '/' + entry.name;
    if (entry.isDirectory()) copyPlugin(php, file, dest);
    else php.writeFile(dest, fs.readFileSync(file));
  }
}

async function openSite(origin) {
  const archive = path.join(os.homedir(), '.wordpress-playground', wpVersion + '.zip');
  const sqlite = path.join(path.dirname(runtime.resolve('@wp-playground/cli/package.json')), 'sqlite-database-integration.zip');
  let processId = 0;
  const handler = await bootWordPressAndRequestHandler({
    siteUrl: origin, phpVersion, maxPhpInstances: 1, cookieStore: false,
    constants: { DISABLE_WP_CRON: true, WP_HTTP_BLOCK_EXTERNAL: true },
    createPhpRuntime: () => loadNodeRuntime(phpVersion, { emscriptenOptions: { processId: ++processId } }),
    wordPressZip: new File([fs.readFileSync(archive)], 'wordpress.zip'),
    sqliteIntegrationPluginZip: new File([fs.readFileSync(sqlite)], 'sqlite.zip')
  });
  const php = await handler.getPrimaryPhp();
  copyPlugin(php, 'plugin/scys-coach-hub', '/wordpress/wp-content/plugins/scys-coach-hub');
  const blueprint = JSON.parse(fs.readFileSync('tests/preview-blueprint.json', 'utf8'));
  const setup = await php.run({ code: blueprint.steps[0].code + `
    update_option('permalink_structure', '/%postname%/');
    flush_rewrite_rules();
    foreach (json_decode('${JSON.stringify(passwords)}', true) as $login => $password) {
      $names = ['manager' => 'Manager', 'coach-a' => 'Coach A', 'coach-b' => 'Coach B'];
      $id = wp_insert_user(['user_login' => $login, 'user_pass' => $password, 'display_name' => $names[$login],
        'role' => $login === 'manager' ? 'scys_mentor' : 'scys_coach', 'show_admin_bar_front' => 'false']);
      if (is_wp_error($id)) throw new Exception($id->get_error_message());
    }
    update_user_meta(get_user_by('login', 'coach-a')->ID, '_scys_mentor_id', get_user_by('login', 'manager')->ID);
    echo get_bloginfo('version') . ' / PHP ' . PHP_VERSION;
  ` });
  assert.equal(setup.exitCode, 0, setup.errors);
  console.log('WordPress ' + setup.text);
  return { handler, php };
}

async function signIn(page, origin, name) {
  await page.goto(origin);
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.locator('#user_login').fill(name);
  await page.locator('#user_pass').fill(passwords[name]);
  await page.locator('#wp-submit').click();
  await page.getByRole('heading', { name: 'Your dashboard', exact: true }).waitFor();
}

async function api(page, route, body) {
  return page.evaluate(async ({ route, body }) => {
    const { api, nonce } = window.SCYS_HUB;
    const response = await fetch(api + route, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-WP-Nonce': nonce, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body)
    });
    return { status: response.status, data: await response.json() };
  }, { route, body });
}

async function openLesson(page) {
  await page.getByRole('button', { name: 'My learning', exact: true }).click();
  await page.getByRole('button', { name: 'Why we coach', exact: true }).click();
  await page.getByRole('heading', { name: 'Why we coach', exact: true }).waitFor();
}

function answer(page, index) {
  return page.locator(`input[name="q${index}"][value="${quiz[index].correct}"]`);
}

async function submitLesson(page) {
  for (let i = 0; i < quiz.length; i++) await answer(page, i).check();
  await page.getByRole('button', { name: 'Submit lesson' }).click();
  await page.locator('[data-lesson-receipt]').filter({ hasText: 'Awaiting manager sign-off' }).waitFor();
}

async function verifyAccounts(browser, origin) {
  let coachA = await browser.newPage();
  const coachB = await browser.newPage();
  const manager = await browser.newPage();
  await signIn(coachA, origin, 'coach-a');
  await openLesson(coachA);
  await answer(coachA, 0).check();
  await coachA.getByRole('button', { name: 'Save progress' }).click();
  await coachA.getByText('Progress saved to your account.', { exact: true }).waitFor();
  const initial = await api(coachA, 'me');
  assert.equal(initial.data.state.lessonWork[lessonId].status, 'draft');
  console.log('PASS: Coach A signs in and saves a partial required lesson');

  await coachA.getByRole('link', { name: 'Sign out', exact: true }).click();
  await coachA.getByRole('link', { name: 'Sign in', exact: true }).waitFor();
  const signedOut = await coachA.request.get(origin + '/wp-json/scys-hub/v2/me');
  assert.equal(signedOut.status(), 401);
  await coachA.context().close();
  await signIn(coachB, origin, 'coach-b');
  const b = (await api(coachB, 'me')).data;
  assert.notEqual(b.id, initial.data.id);
  assert.equal(b.state.lessonWork[lessonId], undefined);
  assert.equal(await coachB.getByRole('button', { name: 'Lesson sign-off', exact: true }).count(), 0);
  assert.equal((await api(coachB, 'mentoring')).status, 403);
  await openLesson(coachB);
  assert.equal(await coachB.locator('input[type=radio]:checked').count(), 0);
  await submitLesson(coachB);
  const bEntry = (await api(coachB, 'me')).data.state.lessonWork[lessonId];
  const reviewB = { userId: b.id, lessonId, revision: bEntry.revision };
  assert.equal((await api(coachB, 'lesson-review', reviewB)).status, 403);
  console.log('PASS: Coach B has separate answers, can submit independently, and cannot open manager review');

  await signIn(manager, origin, 'manager');
  assert.equal((await api(manager, 'lesson-review', reviewB)).status, 403);
  const queue = (await api(manager, 'mentoring')).data.learners;
  assert.deepEqual(queue.map(user => user.id), [initial.data.id]);
  assert.equal(queue[0].state.lessonWork[lessonId], undefined);
  console.log('PASS: The manager queue omits the assigned coach’s draft and the unassigned coach’s submission');

  coachA = await browser.newPage();
  await signIn(coachA, origin, 'coach-a');
  await coachA.getByRole('button', { name: 'Resume lesson', exact: true }).click();
  await answer(coachA, 0).waitFor();
  assert(await answer(coachA, 0).isChecked());
  assert.equal(await coachA.locator('input[type=radio]:checked').count(), 1);
  await submitLesson(coachA);
  console.log('PASS: Coach A resumes the saved selection in a fresh sign-in and submits for review');

  await manager.getByRole('button', { name: 'Lesson sign-off', exact: true }).click();
  const record = manager.locator('.hub-view article').filter({ hasText: 'Coach A' });
  for (const question of quiz) await record.getByText(question.options[question.correct], { exact: true }).waitFor();
  await record.getByRole('button', { name: 'Sign off lesson' }).click();
  await manager.getByRole('heading', { name: 'Signed off (1)', exact: true }).waitFor();
  await coachA.reload();
  await openLesson(coachA);
  await coachA.getByText(/Signed off by Manager/).waitFor();
  assert.equal((await api(coachB, 'me')).data.state.lessonWork[lessonId].status, 'submitted');
  console.log('PASS: Manager reviews the submitted answers and signs off Coach A. Coach B remains pending');
}

let site, browser;
const server = http.createServer(async (request, response) => {
  if (!site) { response.writeHead(503).end(); return; }
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const result = await site.handler.request({
      method: request.method, url: request.url, headers: request.headers,
      ...(chunks.length ? { body: Buffer.concat(chunks) } : {})
    });
    response.writeHead(result.httpStatusCode, result.headers);
    response.end(result.bytes);
  } catch (error) {
    console.error(error.message);
    response.writeHead(500).end();
  }
});
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  site = await openSite(origin);
  browser = await chromium.launch({ executablePath: process.env.SCYS_BROWSER_EXECUTABLE });
  await verifyAccounts(browser, origin);
  await keyboard.verifyKeyboard(browser, origin, passwords);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  site?.php.exit();
}
