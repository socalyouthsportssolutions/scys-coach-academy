<?php
/** Lesson drafts and sign-off use the existing private account state and reviewer assignment. */
defined( 'ABSPATH' ) || exit;
final class SCYS_Hub_Learning {
 public static function routes() {
  foreach ( array( 'lesson-draft' => 'draft', 'lesson-submit' => 'submit', 'lesson-review' => 'review' ) as $path => $method ) {
   register_rest_route( 'scys-hub/v2', '/' . $path, array( 'methods' => 'POST', 'callback' => array( __CLASS__, $method ), 'permission_callback' => array( 'SCYS_Coach_Hub', 'lesson-review' === $path ? 'reviewer' : 'access' ) ) );
  }
 }
 private static function lesson( $request, $user = 0 ) {
  $id = $request->get_param( 'lessonId' );
  return is_string( $id ) && in_array( $id, SCYS_Coach_Hub::lesson_ids( $user ), true ) ? SCYS_Coach_Hub::item( 'lessons', $id ) : null;
 }
 public static function draft( $request ) {
  $lesson = self::lesson( $request );
  if ( ! $lesson ) { return new WP_Error( 'scys_lesson', 'Lesson unavailable for this account.', array( 'status' => 403 ) ); }
  $answers = $request->get_param( 'answers' ); $note = $request->get_param( 'note' );
  if ( ! is_array( $answers ) || count( $answers ) !== count( $lesson['quiz'] ) || ! is_string( $note ) || strlen( $note ) > 12000 ) { return new WP_Error( 'scys_draft', 'Check your answers and keep notes under 12,000 characters.', array( 'status' => 400 ) ); }
  foreach ( $lesson['quiz'] as $i => $q ) {
   if ( ! array_key_exists( $i, $answers ) || ( null !== $answers[$i] && ( ! is_int( $answers[$i] ) || $answers[$i] < 0 || $answers[$i] >= count( $q['options'] ) ) ) ) { return new WP_Error( 'scys_draft', 'Invalid answer.', array( 'status' => 400 ) ); }
  }
  $state = SCYS_Coach_Hub::state( get_current_user_id() ); $entry = $state['learning'][$lesson['id']] ?? array();
  if ( $request->get_param( 'revision' ) !== ( $entry['revision'] ?? null ) ) { return new WP_Error( 'scys_conflict', 'This lesson changed in another session. Reload before saving.', array( 'status' => 409 ) ); }
  if ( ( $entry['answers'] ?? null ) === array_values( $answers ) && ( $entry['note'] ?? null ) === sanitize_textarea_field( $note ) ) { return $state; }
  if ( ( $entry['answers'] ?? null ) === array_values( $answers ) && ( $entry['note'] ?? null ) === sanitize_textarea_field( $note ) ) { return $state; }
  $state['learning'][$lesson['id']] = array( 'answers' => array_values( $answers ), 'note' => sanitize_textarea_field( $note ), 'status' => 'draft', 'revision' => wp_generate_uuid4(), 'savedAt' => gmdate( 'c' ), 'review' => null );
  return SCYS_Coach_Hub::persist( get_current_user_id(), $state );
 }
 public static function submit( $request ) {
  $lesson = self::lesson( $request ); $state = SCYS_Coach_Hub::state( get_current_user_id() ); $id = $lesson['id'] ?? '';
  $entry = $state['learning'][$id] ?? null;
  if ( ! $lesson || ! $entry || $request->get_param( 'revision' ) !== $entry['revision'] ) { return new WP_Error( 'scys_conflict', 'Save your lesson before submitting. Reload if another session changed it.', array( 'status' => 409 ) ); }
  foreach ( $lesson['quiz'] as $i => $q ) { if ( ( $entry['answers'][$i] ?? null ) !== $q['correct'] ) { return new WP_Error( 'scys_incomplete', 'Pass the learning check with your saved answers before submitting.', array( 'status' => 400 ) ); } }
  if ( ! in_array( $id, $state['completed'], true ) ) { return new WP_Error( 'scys_incomplete', 'Check your answers before submitting.', array( 'status' => 400 ) ); }
  if ( in_array( $entry['status'], array( 'submitted', 'approved' ), true ) ) { return $state; }
  $state['learning'][$id]['status'] = 'submitted'; $state['learning'][$id]['submittedAt'] = gmdate( 'c' ); $state['learning'][$id]['revision'] = wp_generate_uuid4();
  return SCYS_Coach_Hub::persist( get_current_user_id(), $state );
 }
 public static function review( $request ) {
  $id = absint( $request->get_param( 'userId' ) );
  if ( ! $id || $id === get_current_user_id() || ! get_userdata( $id ) || ! SCYS_Coach_Hub::assigned( $id ) ) { return new WP_Error( 'scys_assignment', 'Only assigned learners can be reviewed.', array( 'status' => 403 ) ); }
  $lesson = self::lesson( $request, $id ); $key = $lesson['id'] ?? ''; $state = SCYS_Coach_Hub::state( $id ); $entry = $state['learning'][$key] ?? null;
  if ( ! $entry || 'submitted' !== $entry['status'] || $request->get_param( 'revision' ) !== $entry['revision'] ) { return new WP_Error( 'scys_conflict', 'Submission changed. Refresh before reviewing.', array( 'status' => 409 ) ); }
  $status = $request->get_param( 'status' ); $note = $request->get_param( 'note' );
  if ( ! in_array( $status, array( 'approved', 'revise' ), true ) || ! is_string( $note ) || strlen( trim( $note ) ) < 10 || strlen( $note ) > 12000 ) { return new WP_Error( 'scys_review', 'Choose a decision and give feedback of 10 to 12,000 characters.', array( 'status' => 400 ) ); }
  $state['learning'][$key]['status'] = $status; $state['learning'][$key]['revision'] = wp_generate_uuid4();
  $state['learning'][$key]['review'] = array( 'text' => sanitize_textarea_field( $note ), 'by' => wp_get_current_user()->display_name, 'at' => gmdate( 'c' ) );
  return SCYS_Coach_Hub::persist( $id, $state );
 }
}
add_action( 'rest_api_init', array( 'SCYS_Hub_Learning', 'routes' ) );
