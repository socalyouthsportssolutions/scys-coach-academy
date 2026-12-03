<?php
/** Keep account-linked learning through active service and one calendar year after departure. */
defined( 'ABSPATH' ) || exit;

final class SCYS_Hub_Retention {
 const UNTIL = '_scys_hub_learning_retain_until';
 const CRON = 'scys_hub_expire_learning';

 public static function init() {
  add_action( 'remove_user_role', array( __CLASS__, 'role_removed' ), 10, 2 );
  add_action( 'add_user_role', array( __CLASS__, 'role_added' ) );
  add_action( 'init', array( __CLASS__, 'schedule' ) );
  add_action( self::CRON, array( __CLASS__, 'expire' ) );
 }

 public static function schedule() {
  if ( ! wp_next_scheduled( self::CRON ) ) { wp_schedule_event( time() + DAY_IN_SECONDS, 'daily', self::CRON ); }
 }
 public static function stop() { wp_clear_scheduled_hook( self::CRON ); }

 private static function enrolled( $id ) {
  if ( user_can( $id, SCYS_Coach_Hub::CAP ) ) { return true; }
  // The existing Hub state is user metadata, shared across sites in a WordPress network.
  if ( is_multisite() ) {
   foreach ( get_blogs_of_user( $id ) as $site ) {
    switch_to_blog( $site->userblog_id );
    try { if ( user_can( $id, SCYS_Coach_Hub::CAP ) ) { return true; } }
    finally { restore_current_blog(); }
   }
  }
  return false;
 }

 public static function role_added( $id ) {
  if ( get_user_meta( $id, self::UNTIL, true ) && self::enrolled( $id ) ) {
   delete_user_meta( $id, self::UNTIL );
  }
 }

 public static function role_removed( $id, $role_name ) {
  $role = get_role( $role_name );
  if ( $role && $role->has_cap( SCYS_Coach_Hub::CAP ) ) { self::record_departure( $id, time() ); }
 }

 /** Accept a verified historical departure via WP-CLI as well as a WordPress role change. */
 public static function record_departure( $id, $ended_at ) {
  if ( ! is_int( $ended_at ) || $ended_at < 1 || $ended_at > time() || ! metadata_exists( 'user', $id, SCYS_Coach_Hub::META ) || self::enrolled( $id ) ) { return false; }
  $end = new DateTimeImmutable( '@' . $ended_at );
  return (bool) add_user_meta( $id, self::UNTIL, $end->modify( '+1 year' )->getTimestamp(), true );
 }

 /** The host's WP-Cron or 'wp cron event run scys_hub_expire_learning' may run this repeatedly. */
 public static function expire() {
  global $wpdb;
  $last = 0;
  do {
   $ids = $wpdb->get_col( $wpdb->prepare(
    "SELECT DISTINCT user_id FROM {$wpdb->usermeta} WHERE user_id > %d AND meta_key = %s AND CAST(meta_value AS UNSIGNED) BETWEEN 1 AND %d ORDER BY user_id LIMIT 100",
    $last, self::UNTIL, time()
   ) );
   foreach ( $ids as $id ) {
    $last = (int) $id;
    self::erase_learning( $last );
   }
  } while ( count( $ids ) === 100 );
 }

 /** Return native-erasure flags only for the Hub's learning and approval state. */
 public static function erase_learning( $id ) {
  $result = array( 'items_removed' => false, 'items_retained' => false, 'messages' => array(), 'done' => true );
  $state = get_user_meta( $id, SCYS_Coach_Hub::META, true );
  $until = get_user_meta( $id, self::UNTIL, true );
  if ( ! metadata_exists( 'user', $id, SCYS_Coach_Hub::META ) ) {
   if ( $until ) { delete_user_meta( $id, self::UNTIL, $until ); }
   return $result;
  }
  if ( self::enrolled( $id ) ) {
   if ( $until ) { delete_user_meta( $id, self::UNTIL, $until ); }
   $message = 'Learning and approval records are retained during active service and for one year after departure.';
  } elseif ( ! ctype_digit( (string) $until ) || (int) $until < 1 ) {
   $message = 'Learning and approval records are retained until a verified program departure date is recorded.';
  } elseif ( (int) $until > time() ) {
   $message = 'Learning and approval records are retained until ' . gmdate( 'Y-m-d H:i', (int) $until ) . ' UTC.';
  } elseif ( delete_user_meta( $id, SCYS_Coach_Hub::META, wp_slash( $state ) ) ) {
   delete_user_meta( $id, self::UNTIL, $until );
   $result['items_removed'] = true;
   return $result;
  } else {
   $message = 'Expired learning records could not be confirmed as erased. The next retention run will retry.';
  }
  $result['items_retained'] = true;
  $result['messages'][] = $message;
  return $result;
 }
}
SCYS_Hub_Retention::init();
