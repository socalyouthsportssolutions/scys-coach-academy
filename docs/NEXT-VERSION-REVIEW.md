# Coach Academy 0.4.0 | Team review

**The observed-session workflow passed local WordPress testing.** An assigned manager can approve a coach’s first submission or return it with a written note. The coach can sign out, come back, read the note and resubmit. The session stays unsigned until the manager explicitly approves it. Previously earned quiz credit survives both paths.

**Release status.** A389 remains the brief. This is a tested draft for team review. Mike’s ZIP is on hold until Matt’s CP1 content review. No archive was built for this handoff and nothing was deployed. [Draft PR #1](https://github.com/socalyouthsportssolutions/scys-coach-academy/pull/1)

## What we kept and what changed

| Starting point | What carried into 0.4.0 |
| --- | --- |
| Existing Hub | Invited WordPress accounts, role-based foundation lessons, server-graded quizzes, saved quiz credit, and manager assignments. |
| [Draft PR #1 before this update](https://github.com/socalyouthsportssolutions/scys-coach-academy/commit/5d657688fc2790fb351e0be8d03d2f7b29349420) | Kept its saved lesson answers and coach notes, manager feedback, revision checks and mobile menu. Applied its return-for-changes decision to the observed session. |
| [Previously tested feature branch](https://github.com/socalyouthsportssolutions/scys-coach-academy/commit/56fbe43fb612a2a1bac46ef5f9be31fb0671c9dd) | Reused its approach to capturing the submitted question and answer, restricting manager access and testing real keyboard journeys. An upgrade recognizes progress stored by either branch, including existing approvals. |
| Gaps in both drafts | Added a dedicated observed-session record, private coach drafts, a manager review queue that puts observations first, and a coach-visible return note that survives revision. The dashboard separates required onboarding and the observed session from optional Extended Learning. Daily 3 is deferred to 0.5.0. |

A coach saves the date and a reflection without player names. On submission, the coach confirms the session took place. To approve it, the assigned manager confirms they observed the session. To return it, they explain what to change in up to 1,000 characters. The coach can edit returned evidence. Pending and approved observations are read-only. A quiz pass, a manager’s session approval and the final License to Coach are separate milestones.

Draft evidence is visible only to its coach. The signed-in Hub and its review APIs restrict submitted evidence and feedback to that coach and their currently assigned manager. Changing the assignment withdraws the prior manager’s review access. A coordinator or WordPress administrator receives no extra access through those screens or routes. Authorized WordPress privacy exports and the host’s database and backups remain subject to their own access controls.

## What passed

The tests used local, disposable WordPress 6.9.11 installations with invented records. Coach A was assigned to the manager. Coach B had independent work and was outside that assignment. An additional unassigned administrator tested the access boundary.

| Check | Result |
| --- | --- |
| Approve on first submission | The manager read Coach A’s evidence, confirmed the observation and approved it. After a fresh sign-in, Coach A saw the approval. Coach B’s submission stayed pending. |
| Return, sign out and resubmit | Returning without a note was blocked. After a fresh sign-in, Coach A saw the exact note, original date and reflection. The manager received the revised evidence. Approval required a separate decision and the manager’s confirmation. The final record reopened read-only. |
| Quiz credit and onboarding | Passing a quiz, saving a lesson, returning it, resubmitting it and signing off preserved the coach’s original credit. A partial lesson reopened with its saved answers and notes. A failed save kept the typed text for retry. |
| Permissions | Coaches could neither review themselves nor read one another’s work. The manager could not review Coach B. An unassigned administrator could neither read private submissions in the roster nor approve them. Server checks covered older reflection routes, stale writes and changed assignments. |
| Phone and keyboard | Chromium at 320 × 680 completed the observed-session round trip by keyboard, including sign-in, validation errors, resubmission and sign-off. The test held a manager queue refresh open to check focus on the saving message, then on the refreshed view. The controls fit without horizontal scrolling. Onboarding and manager review also fit at 320 × 780. The desktop check used 1280 × 900. |
| A149 form and content fixes | The observed-session date field met a 44px target with a contrasting border in both stylesheets. A blank or whitespace-only takeaway omitted the entire “Take it to the field” section. |
| A149 retention | Active learning and approval records stayed protected. Removing the last Academy role started a one-calendar-year retention period. Re-enrolling canceled the deadline. The native eraser and scheduled expiry respected the same rule. An unknown departure date kept the records for verification. |
| Existing installations | On PHP 8.1 and 8.3, all 24 affected stock WordPress fields matched a fresh US English install after upgrade. Author edits, withdrawn posts, permanent IDs and quiz credit survived. Repeating the upgrade made no further changes. |

**Test totals.** All 160 WordPress integration assertions passed on each of PHP 8.1.34 and 8.3.36. The signed-in Chromium suite passed 27 browser checkpoints and its 18 onboarding setup and regression checks. The two preview suites passed 37 checks covering content loading, forms, mentoring and coordinator access to review screens. All 43 plugin PHP files parsed on both versions. JavaScript syntax, the modular build and the content-preservation check passed. Browser runs used Chromium 151 and Playwright 1.65.2.

## Before Mike receives a ZIP

1. **Claude reviews the draft.** Compare the two session decisions and account-privacy results against A389. Record any reproducible issue, the affected role and the expected outcome. Check the onboarding content and observed-session evidence against the proposed checklist.
2. **Matt reviews the content at CP1 on December 10.** Record Keep / Fix / Add / Remove for the three onboarding lessons, the five optional Level 1 classes, the observation checklist and the license wording. Confirm the proposed assessment-lives rule. The draft uses the existing coach or volunteer foundation pathway. Its observation form captures a date and reflection while the checklist awaits approval.
3. **After CP1, Codex applies the decisions and reruns verification.** Package the approved revision for Mike only after recording those results. The original Claude brief artifact could not be opened independently during this review. The scope above follows A389, A401 and Matt’s explicit review decision.
4. **Mike and the staging testers verify the actual installation.** Check real manager assignments, native sign-in and reset email, private-page and API caching, the host theme, WP-Cron, backup/restore and upgrade behavior on the host database. Repeat the return and approval paths on a physical phone and with a screen reader. Those checks, ZIP installation and final content acceptance remain open.

The current retention rule covers learning and approvals. Operations still needs to handle historical departures without a verified date, operational mentoring visits, backups and direct WordPress account deletion. Most-missed questions, the 100-question test and the opt-in leaderboard remain outside 0.4.0.

## Repeating the local tests

Use Node 24+, Python 3, a local Chromium executable and the dependencies in `tests/runtime/package.json`. Set `SCYS_TEST_RUNTIME` to the directory holding the installed test dependencies and `SCYS_BROWSER_EXECUTABLE` to Chromium. Run from the repository root. The WordPress runner creates and discards synthetic accounts on a local instance.

```sh
python build.py --no-zip
python tests/mentoring-build.py --content-only
node --check plugin/scys-coach-hub/assets/hub.js
node --check plugin/scys-coach-hub/assets/mentoring.js
for version in 8.1 8.3; do
  SCYS_PHP=$version node --experimental-wasm-jspi tests/php-lint.mjs
  SCYS_PHP=$version node --experimental-wasm-jspi tests/run-isolated.mjs
done
node --experimental-wasm-jspi tests/learning-browser.mjs
node tests/loading-browser.cjs
node tests/mentoring-browser.cjs
```
