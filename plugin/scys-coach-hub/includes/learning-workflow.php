<?php
/** Account-owned learning and observed-session submissions. */
defined( 'ABSPATH' ) || exit;

final class SCYS_Hub_Learning {
 public static function routes() {
  $routes = array(
   'lesson-draft' => 'draft', 'lesson-submit' => 'submit', 'lesson-review' => 'review',
   'observed-session-draft' => 'session_draft', 'observed-session-submit' => 'session_submit', 'observed-session-review' => 'session_review',
  );
  foreach ( $routes as $path => $method ) {
   $review = in_array( $method, array( 'review', 'session_review' ), true );
   register_rest_route( 'scys-hub/v2', '/' . $path, array(
    'methods' => 'POST', 'callback' => array( __CLASS__, $method ),
    'permission_callback' => $review ? array( 'SCYS_Coach_Hub', 'reviewer' ) : array( __CLASS__, 'owner_access' ),
   ) );
  }
 }
 public static function owner_access( $request ) {
  $access = SCYS_Coach_Hub::access();
  if ( is_wp_error( $access ) ) { return $access; }
  if ( $request->has_param( 'userId' ) && (int) $request->get_param( 'userId' ) !== get_current_user_id() ) {
   return new WP_Error( 'scys_owner', 'You can only save your own work.', array( 'status' => 403 ) );
  }
  return true;
 }
 public static function quiz_version( $lesson ) {
  return wp_hash( wp_json_encode( $lesson['quiz'] ), 'nonce' );
 }
 private static function lesson( $request, $user = 0 ) {
  $id = $request->get_param( 'lessonId' );
  return is_string( $id ) && in_array( $id, SCYS_Coach_Hub::lesson_ids( $user, true ), true ) ? SCYS_Coach_Hub::item( 'lessons', $id ) : null;
 }
 /** Only the current assigned reviewer gets submitted work, including on older mentoring responses. */
 public static function for_reviewer( $id, $state, $required_ids = null ) {
  if ( ! SCYS_Coach_Hub::assigned( $id ) ) {
   return array( 'learning' => array(), 'observedSession' => null, 'reflections' => array(), 'completed' => array(), 'attempts' => array() );
  }
  $out = array_intersect_key( $state, array_flip( array( 'completed', 'attempts', 'reflections', 'age', '_version' ) ) );
  $out['learning'] = array();
  $out['observedSession'] = null;
  $required_ids = $required_ids ?? SCYS_Coach_Hub::lesson_ids( $id, true );
  foreach ( $state['learning'] as $lesson_id => $entry ) {
   if ( ! in_array( $entry['status'], array( 'submitted', 'approved', 'revise' ), true ) ) { continue; }
   if ( 'approved' === $entry['status'] || in_array( $lesson_id, $required_ids, true ) ) {
    $out['learning'][ $lesson_id ] = $entry;
   }
  }
  $entry = $state['observedSession'];
  if ( $entry && in_array( $entry['status'], array( 'submitted', 'revise', 'approved' ), true ) ) { $out['observedSession'] = $entry; }
  return $out;
 }
 private static function conflict() {
  return new WP_Error( 'scys_conflict', 'This work changed. Reload to see the current version before saving.', array( 'status' => 409 ) );
 }
 private static function changed_quiz() {
  return new WP_Error( 'scys_quiz_changed', 'The learning check changed. Reload this lesson to answer the current questions.', array( 'status' => 409 ) );
 }
 private static function draft_entry( $previous ) {
  $feedback = $previous['review'] ?? null;
  $returned = ( $previous['status'] ?? '' ) === 'revise' || ( $feedback['status'] ?? '' ) === 'revise';
  if ( $returned && $feedback ) { $feedback['status'] = 'revise'; }
  return array( 'status' => 'draft', 'savedAt' => gmdate( 'c' ), 'revision' => wp_generate_uuid4(), 'review' => $returned ? $feedback : null );
 }
 public static function draft( $request ) {
  $lesson = self::lesson( $request );
  if ( ! $lesson ) { return new WP_Error( 'scys_lesson', 'This required lesson is unavailable for your account.', array( 'status' => 403 ) ); }
  $id = $lesson['id']; $viewer = get_current_user_id();
  $state = SCYS_Coach_Hub::state( $viewer ); $entry = $state['learning'][ $id ] ?? null;
  if ( $request->get_param( 'revision' ) !== ( $entry['revision'] ?? null ) ) { return self::conflict(); }
  $version = self::quiz_version( $lesson );
  // Older 0.4.0 clients do not send a quiz version.
  $seen = $request->get_param( 'quizVersion' ) ?? ( $entry['quizVersion'] ?? $version );
  if ( $seen !== $version ) { return self::changed_quiz(); }
  $answers = $request->get_param( 'answers' ); $note = $request->get_param( 'note' );
  if ( ! is_array( $answers ) || ! array_is_list( $answers ) || count( $answers ) !== count( $lesson['quiz'] ) || ! is_string( $note ) || mb_strlen( $note, 'UTF-8' ) > 12000 ) {
   return new WP_Error( 'scys_draft', 'Check your answers and keep notes under 12,000 characters.', array( 'status' => 400 ) );
  }
  foreach ( $lesson['quiz'] as $index => $question ) {
   $answer = $answers[ $index ];
   if ( null !== $answer && ( ! is_int( $answer ) || $answer < 0 || $answer >= count( $question['options'] ) ) ) {
    return new WP_Error( 'scys_draft', 'Select a valid answer for each question.', array( 'status' => 400 ) );
   }
  }
  $note = sanitize_textarea_field( $note );
  if ( $entry && $entry['answers'] === $answers && $entry['note'] === $note ) {
   if ( ( $entry['quizVersion'] ?? null ) === $version || ( ! isset( $entry['quizVersion'] ) && 'draft' !== $entry['status'] ) ) { return $state; }
  }
  $state['learning'][ $id ] = self::draft_entry( $entry ) + array( 'quizVersion' => $version, 'answers' => $answers, 'note' => $note );
  return SCYS_Coach_Hub::persist( $viewer, $state );
 }
 public static function submit( $request ) {
  $lesson = self::lesson( $request );
  if ( ! $lesson ) { return new WP_Error( 'scys_lesson', 'This required lesson is unavailable for your account.', array( 'status' => 403 ) ); }
  $id = $lesson['id']; $viewer = get_current_user_id();
  $state = SCYS_Coach_Hub::state( $viewer ); $entry = $state['learning'][ $id ] ?? null;
  if ( ! $entry || $request->get_param( 'revision' ) !== $entry['revision'] ) { return self::conflict(); }
  if ( in_array( $entry['status'], array( 'submitted', 'approved' ), true ) ) { return $state; }
  $version = self::quiz_version( $lesson );
  if ( ( $entry['quizVersion'] ?? $version ) !== $version ) { return self::changed_quiz(); }
  if ( count( $lesson['quiz'] ) < 3 || ! in_array( $id, $state['completed'], true ) ) {
   return new WP_Error( 'scys_incomplete', 'Pass the learning check before submitting.', array( 'status' => 400 ) );
  }
  $responses = array();
  foreach ( $lesson['quiz'] as $index => $question ) {
   $answer = $entry['answers'][ $index ] ?? null;
   if ( $answer !== $question['correct'] ) {
    return new WP_Error( 'scys_incomplete', 'Pass the learning check with your saved answers before submitting.', array( 'status' => 400 ) );
   }
   $responses[] = array( 'prompt' => $question['prompt'], 'answer' => $question['options'][ $answer ] );
  }
  $entry['title'] = $lesson['title']; $entry['responses'] = $responses; $entry['quizVersion'] = $version;
  $state['learning'][ $id ] = self::submitted_entry( $entry );
  return SCYS_Coach_Hub::persist( $viewer, $state );
 }
 private static function submitted_entry( $entry ) {
  $entry['status'] = 'submitted';
  $entry['revision'] = wp_generate_uuid4();
  $entry['submittedAt'] = gmdate( 'c' );
  return $entry;
 }
 public static function session_draft( $request ) {
  $viewer = get_current_user_id(); $state = SCYS_Coach_Hub::state( $viewer );
  $entry = $state['observedSession'];
  if ( $request->get_param( 'revision' ) !== ( $entry['revision'] ?? null ) || ( $entry && in_array( $entry['status'], array( 'submitted', 'approved' ), true ) ) ) {
   return self::conflict();
  }
  $fields = $request->get_param( 'fields' );
  if ( ! is_array( $fields ) || ! is_string( $fields['sessionDate'] ?? null ) || ! is_string( $fields['reflection'] ?? null ) || mb_strlen( $fields['reflection'], 'UTF-8' ) > 12000 ) {
   return new WP_Error( 'scys_session_fields', 'Provide a session date and keep the reflection within 12,000 characters.', array( 'status' => 400 ) );
  }
  $date = $fields['sessionDate'];
  if ( '' !== $date && ( ! preg_match( '/^(\d{4})-(\d{2})-(\d{2})$/D', $date, $parts ) || ! checkdate( (int) $parts[2], (int) $parts[3], (int) $parts[1] ) ) ) {
   return new WP_Error( 'scys_session_date', 'Enter a valid session date.', array( 'status' => 400 ) );
  }
  $fields = array( 'sessionDate' => $date, 'reflection' => sanitize_textarea_field( $fields['reflection'] ) );
  if ( $entry && $fields === $entry['fields'] ) { return $state; }
  $state['observedSession'] = self::draft_entry( $entry ) + array( 'fields' => $fields );
  return SCYS_Coach_Hub::persist( $viewer, $state );
 }
 public static function session_submit( $request ) {
  $viewer = get_current_user_id(); $state = SCYS_Coach_Hub::state( $viewer ); $entry = $state['observedSession'];
  if ( ! $entry || $request->get_param( 'revision' ) !== $entry['revision'] ) { return self::conflict(); }
  if ( in_array( $entry['status'], array( 'submitted', 'approved' ), true ) ) { return $state; }
  $fields = $entry['fields'];
  if ( ! $fields['sessionDate'] || $fields['sessionDate'] > current_time( 'Y-m-d' ) || '' === trim( $fields['reflection'] ) || true !== $request->get_param( 'observed' ) ) {
   return new WP_Error( 'scys_observation', 'Enter the date and a reflection, then confirm the session has taken place.', array( 'status' => 400 ) );
  }
  $entry['observed'] = true;
  $state['observedSession'] = self::submitted_entry( $entry );
  return SCYS_Coach_Hub::persist( $viewer, $state );
 }
 public static function review( $request ) { return self::record_review( $request, false ); }
 public static function session_review( $request ) { return self::record_review( $request, true ); }
 private static function record_review( $request, $is_session ) {
  $user_id = absint( $request->get_param( 'userId' ) );
  if ( ! SCYS_Coach_Hub::assigned( $user_id ) ) {
   return new WP_Error( 'scys_assignment', 'You can only review work submitted by a learner currently assigned to you.', array( 'status' => 403 ) );
  }
  $state = SCYS_Coach_Hub::state( $user_id );
  if ( $is_session ) {
   $entry = $state['observedSession'];
  } else {
   $lesson = self::lesson( $request, $user_id );
   if ( ! $lesson ) { return new WP_Error( 'scys_lesson', 'This lesson is unavailable for review.', array( 'status' => 403 ) ); }
   $entry = $state['learning'][ $lesson['id'] ] ?? null;
  }
  if ( ! $entry || 'submitted' !== $entry['status'] || $request->get_param( 'revision' ) !== $entry['revision'] ) { return self::conflict(); }
  $status = $request->get_param( 'status' ); $note = $request->get_param( 'note' ) ?? '';
  if ( ! in_array( $status, array( 'approved', 'revise' ), true ) || ! is_string( $note ) || mb_strlen( $note, 'UTF-8' ) > 1000 ) {
   return new WP_Error( 'scys_review', 'Choose a decision and keep feedback within 1,000 characters.', array( 'status' => 400 ) );
  }
  $note = sanitize_textarea_field( $note );
  if ( 'revise' === $status && '' === trim( $note ) ) {
   return new WP_Error( 'scys_feedback', 'Add a short note explaining what the coach should change.', array( 'status' => 400 ) );
  }
  if ( $is_session && 'approved' === $status && true !== $request->get_param( 'attested' ) ) {
   return new WP_Error( 'scys_attest', 'Confirm you observed the session before signing off.', array( 'status' => 400 ) );
  }
  $entry['status'] = $status; $entry['revision'] = wp_generate_uuid4();
  $entry['review'] = array( 'status' => $status, 'text' => $note, 'byId' => get_current_user_id(), 'by' => wp_get_current_user()->display_name, 'at' => gmdate( 'c' ) );
  if ( $is_session ) {
   $entry['review']['attested'] = 'approved' === $status;
   $state['observedSession'] = $entry;
  } else { $state['learning'][ $lesson['id'] ] = $entry; }
  $saved = SCYS_Coach_Hub::persist( $user_id, $state );
  return is_wp_error( $saved ) ? $saved : self::for_reviewer( $user_id, $saved );
 }
}
add_action( 'rest_api_init', array( 'SCYS_Hub_Learning', 'routes' ) );
