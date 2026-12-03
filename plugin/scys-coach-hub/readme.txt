=== SCYS Coach Education Hub ===
Contributors: socalyouthsports
Requires at least: 6.6
Requires PHP: 8.1
Stable tag: 0.4.0
License: GPL-2.0-or-later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Private License to Coach onboarding, observed coaching sessions and Extended Learning.

== Description ==
Internal pilot candidate: learning dashboard, scenario quizzes, original guide visuals, activity library, age pathways, saved progress and assigned mentor reviews. Uses native WordPress accounts. No paid LMS or AI API service is required. Code licensing does not grant redistribution rights to attributed guide images/content.

== Installation ==
1. Back up files/database and install on a private staging site first.
2. Upload this ZIP through Plugins > Add New, then activate on one site.
3. Add [scys_coach_hub] to a full-width WordPress page.
4. Exclude the page and /wp-json/scys-hub/v2/* from caching.
5. Create SCYS Coach, SCYS Volunteer and SCYS Mentor test users. Assign mentors in learner profiles.
6. Open Users > SCYS Coach Hub for setup and content-editing links.
7. Verify the signed-out, learner, volunteer and assigned mentor journeys before a real pilot.

== Important operating notes ==
Do not publish the development source catalog or browser preview: they contain demo answer keys. The plugin's private catalog is stored in guarded PHP and learner responses omit the answer keys. WordPress REST cookie authentication and nonces are required.

Administrators can create and edit lessons, reusable categories, courses and learning pathways. Enter order numbers to include records; leave blank to exclude. Existing activities are editable. Curated image references and activity tags still use source-module updates. Learning is loaded on demand through the private v2 API. Completion records are not reset by content edits. Quiz metadata is not included in standard post text revisions.

Use anonymous coaching reflections. Use the native WordPress personal-data tools for export and erasure. Retain learning and approval records during active service and for one year after departure. Removing the last role that grants Academy access records the departure. Re-enrollment cancels that deadline. A daily WP-Cron job removes expired learning and approval records. An administrator can verify the job with `wp cron event list --hook=scys_hub_expire_learning` and run it with `wp cron event run scys_hub_expire_learning`. For a legacy account with a verified departure, use `SCYS_Hub_Retention::record_departure( $user_id, $end_timestamp )` in WP-CLI with the UTC Unix timestamp. An unknown departure keeps the record pending confirmation. Removing a learner's Academy roles preserves the WordPress account for the retention period. Deleting the WordPress account itself removes its user metadata. Operational mentoring visits and backups follow the separate retention procedure. Network-wide activation is unsupported.

Deactivation retains learning records, content posts, roles and capabilities. Back up the database and files before updates. Test the actual host's cache, email delivery, theme and security plugin configuration on staging.

== Changelog ==
= 0.4.0 =
Required onboarding and observed coaching sessions. Assigned managers can approve or return submissions for changes. Returning a submission preserves quiz credit. Extended Learning is optional.

= 0.3.1 =
SoCal Youth Sports brand layer (assets/brand.css, loads after hub.css; dequeue scys-hub-brand to roll back). Header logo from the theme custom logo or site icon (filter scys_hub_logo_url). Branded sign-in / not-enrolled gate. Completed-lesson badges. Friendly date and time display in mentoring. WordPress personal-data exporter and eraser (mentoring records retained by default; filter scys_hub_erase_mentoring). Suggested privacy-policy text. Opt-in uninstall cleanup (option scys_hub_delete_data_on_uninstall = 1); data is kept by default.

= 0.2.0 =
Modular lessons, reusable categories and courses, role-based learning pathways, private on-demand lesson/media endpoints and update migration preserving existing content/progress.

== Coach Mentoring 0.3.0 ==
Seven optional lessons and account-linked operational request/visit records. Collection is disabled until program content/privacy acceptance is recorded in Users > Mentoring pilot settings. Use synthetic data on isolated testing only until approved. See the separate handoff for data lifecycle, migration and rollback.
