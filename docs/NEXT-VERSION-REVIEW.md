# Coach Education Hub — next-version review

Date: December 2, 2026. Version 0.4.0. Draft PR #1: https://github.com/socalyouthsportssolutions/scys-coach-academy/pull/1

## What already worked

The existing WordPress plugin had invited-account sign-in/reset, private account-based access, role-filtered pathways, editable lessons, server-graded quizzes and persistent quiz completion. It also had a searchable activity library, assigned-mentor practical-reflection review, revision checks, privacy tools and the draft PR’s collapsible phone navigation. These were retained.

## What was missing

Unfinished lesson answers and notes could not be saved to the account or resumed after sign-in. Quiz completion was not a lesson submission awaiting manager sign-off. The dashboard included optional mentoring in its learning total. There was no Daily 3 prototype. Actual browser testing also exposed a double-escaped logout URL, which prevented sign-out from completing.

## What changed

- Save incomplete lesson answers and optional coaching notes against the signed-in WordPress account. Reopen the lesson after signing in to resume. Explicit save confirmation and an unsaved-change prompt support leaving safely.
- Pass the learning check, then submit the saved lesson for manager sign-off. The server checks the saved answers; a client cannot manufacture a submission with an incomplete or wrong saved check.
- Managers see assigned learners’ submitted lesson notes, can read the lesson, request changes or sign off with feedback. Stale drafts and stale reviews are rejected. Editing approved work starts a fresh draft and removes its sign-off.
- Required foundation checks use the existing coach-foundations course (five lessons) or volunteer-foundations course (three lessons). Optional mentoring is labelled separately and excluded from the dashboard total. Quiz passing, manager sign-off and practical approval remain different records.
- Daily 3 has a fixed BOST decision about reducing waiting, a 2v2 game scenario about supporting a teammate, and a 1v1 reflection recognising a child’s courage. Each gives feedback immediately on checking. It is optional and does not change required learning, store practice scores or produce rankings.
- Fixed sign-out URL handling; added narrow-screen form sizing and explicit review labels. New private lesson notes/sign-offs are included in native WordPress privacy exports and erased with existing learning state.
- Raised plugin and asset version to 0.4.0 so updated browsers receive the new interface.

## Verification result

Passed on disposable WordPress 6.9.11 / PHP 8.3.36 with Chromium via Playwright 1.62.1: 111 existing regression assertions, 18 new lesson-workflow assertions, and 20 browser checks. PHP parsing passed for all 42 plugin files; JavaScript syntax and the modular build passed. The generated 320px screenshot was visually inspected. Browser JavaScript errors: none.

## Permissions check

18 new isolated WordPress integration assertions cover unauthenticated denial, separate progress for two coaches, independent saves, coach review denial, assigned-manager access, unassigned-coach denial, server grading before submission, invalid answers, stale saves/reviews, manager feedback, renewed review after editing, and privacy export. The original 111-assertion regression suite is also retained.

## Progress after re-login check

The browser journey uses native WordPress login/logout with coach-one, coach-two and manager accounts created only in disposable memory. It saves partial answers and notes, checks the second coach’s separate work, signs the first coach back in to resume, and completes submission and manager review. It also checks that the final manager decision remains visible after the coach signs in again.

## Mobile layout check

The browser journey uses an actual 320 × 780 viewport for the dashboard, lesson draft, manager review and all three Daily 3 questions, and checks horizontal overflow. A 1280px desktop check covers layout and visible navigation. This is browser emulation, not a physical-device or actual-host compatibility test.

## Keyboard navigation check

The browser journey uses Tab and Enter to open the phone menu, select learning, save a partial lesson, check answers, submit, save a manager decision and reveal Daily 3 feedback. Forms use native radio buttons, labels and visible focus styles. This is targeted keyboard verification, not a full screen-reader or accessibility certification.

## Decisions before a pilot

1. Confirm that the existing five coach foundation lessons are the required set. Custom/new courses currently need an explicit product decision before they join the required dashboard count.
2. Confirm who performs manager sign-off. This build reuses the SCYS Mentor role and the existing per-coach mentor assignment; it does not create or change real staff accounts.
3. Approve the Daily 3 wording, especially the intended BOST decision model. No BOST definition was present in the repository, so the prototype uses an environment/involvement decision and does not invent an acronym expansion.
4. Decide how much evidence managers require for lesson sign-off and their review turnaround. Optional notes are allowed; practical observation remains separate. Sign-off is an internal learning record, not a credential.

Most-missed questions, the 100-question test and an opt-in leaderboard remain next-phase work, as requested. Daily 3 does not rotate by date yet. Existing content edits do not automatically revoke legacy quiz completions; formal recurring-training version policy remains future work. The existing manager roster limit is 200 learners and displays that limit.

## Repeat the checks

Run from the repository root with Node 24+ and Python 3. Install the dependencies in tests/runtime/package.json into an isolated runtime directory. Set SCYS_TEST_RUNTIME to that directory (for a pnpm layout, use the folder whose node_modules exposes @php-wasm and @wp-playground). Set SCYS_PLAYWRIGHT to a package.json alongside an installed Playwright package if it lives separately. Set SCYS_BROWSER_EXECUTABLE to a local Chromium/Chrome executable when the default Windows Chrome path does not apply.

- python build.py
- node --check plugin/scys-coach-hub/assets/hub.js
- node tests/php-lint.mjs
- node tests/run-isolated.mjs
- node tests/learning-browser.mjs

The last command boots a disposable WordPress/PHP site, executes tests/learning-integration.php, serves it on loopback only, and runs the real browser journeys. Generated screenshots/results go under releases/ (ignored by Git). The site and its synthetic accounts are discarded on exit. Do not run the PHP setup script on a real site: it creates accounts and changes content.

## Release boundary

No deployment, merge, production login, production data change or real account change was performed. The existing draft branch is the delivery target. Host-specific theme, cache, email/password-reset delivery and physical-device acceptance remain staging checks. The preview still simulates account permissions; only the WordPress plugin supplies authenticated enforcement.
