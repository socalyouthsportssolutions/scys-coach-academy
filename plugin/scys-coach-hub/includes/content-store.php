<?php
/** Independent content records and reusable learning structure. */
defined( 'ABSPATH' ) || exit;

final class SCYS_Hub_Content {
 const TYPES = array( 'lessons' => 'scys_hub_lesson', 'resources' => 'scys_hub_resource', 'categories' => 'scys_hub_category', 'courses' => 'scys_hub_course', 'learningPathways' => 'scys_hub_pathway' );
 const CHILDREN = array( 'categories' => array( 'lessons', 'lessonIds' ), 'courses' => array( 'categories', 'categoryIds' ), 'learningPathways' => array( 'courses', 'courseIds' ) );

 public static function index() { return require dirname( __DIR__ ) . '/content/index.php'; }
 public static function posts( $group, $status = 'publish' ) {
  return get_posts( array( 'post_type' => self::TYPES[ $group ], 'post_status' => $status, 'numberposts' => -1, 'orderby' => 'ID', 'order' => 'ASC' ) );
 }
 public static function find( $group, $id, $status = 'publish' ) {
  $posts = get_posts( array( 'post_type' => self::TYPES[ $group ], 'post_status' => $status, 'numberposts' => 1, 'meta_key' => '_scys_content_id', 'meta_value' => $id ) );
  return $posts[0] ?? null;
 }
 public static function manifest() {
  global $wpdb;
  $out = self::index();
  foreach ( self::TYPES as $group => $type ) {
   $out[ $group ] = array();
   // Read headings only: no post_content or quiz payload is fetched for startup.
   $headings = $wpdb->get_results( $wpdb->prepare( "SELECT ID, post_title, post_excerpt FROM {$wpdb->posts} WHERE post_type = %s AND post_status = 'publish' ORDER BY ID ASC", $type ) );
   // get_post_meta() would prime every key, including quizzes; read only index keys.
   $rows = $wpdb->get_results( $wpdb->prepare( "SELECT m.post_id, m.meta_key, m.meta_value FROM {$wpdb->postmeta} m INNER JOIN {$wpdb->posts} p ON p.ID = m.post_id WHERE p.post_type = %s AND p.post_status = 'publish' AND m.meta_key IN ('_scys_content_id','_scys_summary','_scys_links','_scys_tracks','_scys_minutes') ORDER BY m.meta_id ASC", $type ) );
   $metadata = array();
   foreach ( $rows as $row ) { if ( ! isset( $metadata[ $row->post_id ][ $row->meta_key ] ) ) { $metadata[ $row->post_id ][ $row->meta_key ] = maybe_unserialize( $row->meta_value ); } }
   foreach ( $headings as $post ) {
    $meta = $metadata[ $post->ID ] ?? array();
    $id = $meta['_scys_content_id'] ?? '';
    if ( ! $id ) { continue; }
    $item = $meta['_scys_summary'] ?? array();
    if ( ! is_array( $item ) ) { $item = array(); }
    $item['id'] = $id; $item['title'] = $post->post_title; $item['summary'] = $post->post_excerpt;
    if ( isset( self::CHILDREN[ $group ] ) ) { $item[ self::CHILDREN[ $group ][1] ] = (array) ( $meta['_scys_links'] ?? array() ); }
    if ( 'learningPathways' === $group ) { $item['tracks'] = (array) ( $meta['_scys_tracks'] ?? array() ); }
    if ( 'lessons' === $group ) { $item['minutes'] = max( 1, (int) ( $meta['_scys_minutes'] ?? 6 ) ); }
    $out[ $group ][] = $item;
   }
  }
  return $out;
 }
 public static function detail( $group, $id ) {
  if ( ! isset( self::TYPES[ $group ] ) ) { foreach ( self::index()[ $group ] ?? array() as $item ) { if ( $item['id'] === $id ) { return $item; } } return null; }
  $post = self::find( $group, $id );
  if ( ! $post ) { return null; } // Draft/trash is withdrawal; never resurrect the bundled copy.
  $item = get_post_meta( $post->ID, '_scys_summary', true );
  if ( ! is_array( $item ) ) { $item = array(); }
  $item['id'] = $id; $item['title'] = $post->post_title; $item['summary'] = $post->post_excerpt;
  $file = dirname( __DIR__ ) . '/content/' . $group . '/' . $id . '.php';
  if ( in_array( $group, array( 'lessons', 'resources' ), true ) && is_file( $file ) ) { $item = array_merge( require $file, $item ); }
  if ( 'lessons' === $group ) {
   $item['minutes'] = max( 1, (int) get_post_meta( $post->ID, '_scys_minutes', true ) );
   $item['sections'] = array( array( 'heading' => 'Explore the idea', 'html' => wp_kses_post( $post->post_content ) ) );
   $item['quiz'] = (array) get_post_meta( $post->ID, '_scys_quiz', true );
   $item['mediaIds'] = $item['mediaIds'] ?? array(); $item['takeaway'] = $item['takeaway'] ?? ''; $item['sourceRefs'] = $item['sourceRefs'] ?? array();
  } elseif ( 'resources' === $group ) { $item['bodyHtml'] = wp_kses_post( $post->post_content ); }
  return $item;
 }
 public static function assigned( $data, $track ) {
  $data['learningPathways'] = array_values( array_filter( $data['learningPathways'], function( $p ) use ( $track ) { return in_array( $track, $p['tracks'], true ); } ) );
  $course_ids = array_merge( array(), ...array_column( $data['learningPathways'], 'courseIds' ) );
  $data['courses'] = array_values( array_filter( $data['courses'], function( $c ) use ( $course_ids ) { return in_array( $c['id'], $course_ids, true ); } ) );
  $category_ids = array_merge( array(), ...array_column( $data['courses'], 'categoryIds' ) );
  $data['categories'] = array_values( array_filter( $data['categories'], function( $c ) use ( $category_ids ) { return in_array( $c['id'], $category_ids, true ); } ) );
  $lesson_ids = array_unique( array_merge( array(), ...array_column( $data['categories'], 'lessonIds' ) ) );
  $data['lessons'] = array_values( array_filter( $data['lessons'], function( $l ) use ( $lesson_ids ) { return in_array( $l['id'], $lesson_ids, true ); } ) );
  // Resolve published links only; preserve ordering at each level.
  foreach ( array( array( 'categories', 'lessonIds', 'lessons' ), array( 'courses', 'categoryIds', 'categories' ), array( 'learningPathways', 'courseIds', 'courses' ) ) as $relation ) {
   foreach ( $data[ $relation[0] ] as &$parent ) { $parent[ $relation[1] ] = array_values( array_intersect( $parent[ $relation[1] ], array_column( $data[ $relation[2] ], 'id' ) ) ); } unset( $parent );
  }
  $data['requiredLessonIds'] = self::foundation_lessons( $data );
  return $data;
 }
 private static function foundation_lessons( $data ) {
  $courses = array_column( $data['courses'], null, 'id' );
  $categories = array_column( $data['categories'], null, 'id' );
  $ids = array();
  foreach ( $data['learningPathways'] as $path ) {
   if ( ! in_array( $path['id'], array( 'coach-development', 'volunteer-development' ), true ) ) { continue; }
   foreach ( $path['courseIds'] as $course ) {
    foreach ( $courses[ $course ]['categoryIds'] as $category ) {
     foreach ( $categories[ $category ]['lessonIds'] as $lesson ) { $ids[ $lesson ] = true; }
    }
   }
  }
  return array_keys( $ids );
 }
 public static function register() {
  $labels = array( 'lessons' => 'Academy Lessons', 'resources' => 'Academy Activities', 'categories' => 'Academy Categories', 'courses' => 'Academy Courses', 'learningPathways' => 'Academy Pathways' );
  foreach ( self::TYPES as $group => $type ) {
   $supports = in_array( $group, array( 'lessons', 'resources' ), true ) ? array( 'title', 'editor', 'excerpt', 'revisions' ) : array( 'title', 'excerpt' );
   $caps = array_fill_keys( array( 'edit_posts', 'edit_others_posts', 'publish_posts', 'read_private_posts', 'delete_posts', 'edit_post', 'delete_post', 'read_post', 'create_posts' ), 'manage_options' );
   if ( 'resources' === $group ) { $caps['create_posts'] = 'do_not_allow'; } // Activity tags/setup still come from curated modules.
   register_post_type( $type, array( 'label' => $labels[ $group ], 'public' => false, 'show_ui' => true, 'show_in_rest' => false, 'supports' => $supports, 'capabilities' => $caps, 'map_meta_cap' => false ) );
  }
 }
 // SHA-256 of the exact WordPress 0.3.x seed values changed by A404.
 // Hashes cover individual fields so an edited quiz does not block a stock lesson update.
 private const LEGACY_COPY = array(
  'home-away' => array( '_scys_summary' => 'bf9da5889770b33abd19a132fffa34294982f51f9f2f111d92d7459a4adb9fc5' ),
  'cops-robbers' => array( '_scys_summary' => 'd1a442b3f4a57e4d9eb481d1f16e32df991233a2f0ff8de5b0e929e0274159ea' ),
  'goalie-wars' => array( 'post_content' => 'a61633ce7bc14503a8026e27d1256c9af0b046800ad42d776205c056f2a0a9b8' ),
  'waves' => array( '_scys_summary' => '7ca10f615da7fafbbba96cb9fffa3e5a04d8ff239d0ceaca8ee41d80ddbc5ca8' ),
  'three-team-rondo' => array( '_scys_summary' => '0a02672ff65387915cba8c30e03deaf42773dfb68477ca89d904b94b2ea7c4f1' ),
  'why-we-coach' => array(
   'post_content' => '1bae3188af5b286137c203ccaeca76c8190068d18ee23c7862700c6d482c2351',
   '_scys_quiz' => '8412a843910edb1c4066583e3ad8887bf7c8400fdd9ab2e8cbce50e9928254c0',
  ),
  'enter-their-world' => array( 'post_content' => 'd9d0884a0bebae6b7b638fcbbe5978333c722d4508383fe0f6f7bdc6b3c547cc' ),
  'adapt-the-challenge' => array( 'post_content' => '79a38905625a306cb20dfa352e6af305f7a9ea72dbebc531b731e35c6e14d494' ),
  'build-a-session' => array( 'post_content' => '5ee83ead45d4c552500943ab572a6a0f715b37f0c123346d2c2a05ab6b310ba9' ),
  'reflect-and-develop' => array( 'post_content' => '5afccd8d37064c526fb184839d53ca47669c65ae9f99d15df46d6d819fbcbc2a' ),
  'volunteer-assist' => array( 'post_content' => '3fe2e87738c16fa282ec87b906b31fe16f0f08c03af45f859436b57261104a26' ),
  'mentoring-research' => array( 'post_content' => 'fa2ac01328ab28e943faa92ebe04f1fe54c65ffda02015c51ed691d0ac7c45e5' ),
  'mentoring-methods' => array( 'post_content' => '89a8e383ea382721b6f015c8a0371fbbf55f80ca455cdbc8248c52a813693999' ),
  'mentoring-before' => array(
   'post_content' => '75745e08bfc06f030432a3175669fed7ad8cfbca2ab1169f872a7d763f21ea82',
   '_scys_quiz' => '6ddf5c01e10a306e01e759972a1004ee706889d692b4a6e823fc780c53e917ad',
  ),
  'mentoring-practice' => array( '_scys_quiz' => '70fa016adddb5c5c976dd5a475f9bc99b713245be2305b599b661bb4d263a3de' ),
  'mentoring-games' => array(
   'post_content' => 'e23e4b9cd7037bd43cd22ce30b46577435d7c345226222ad49fcd700d2ece990',
   'post_excerpt' => '7040e09c99c3bb0fd5acc78ae265388e78fec7b14a5dc7de9146e68ebc253a15',
   '_scys_summary' => 'c6ce8ee6d03dadf20db27dc16173ad12e224eb4157e53204debc4ace18031f6c',
   '_scys_quiz' => 'bcd6d593c043bb272ff6e13156130030a2e83effdf9ec97fafc7d0da00ea670a',
  ),
  'mentoring-after' => array(
   'post_content' => '169af96be3c8ecd5d676864cc63d36f5027aebc17861690e3d3c848d8824c120',
   '_scys_quiz' => '5210cc2b3297a23a66238567c98c55350c29e80c58ad36d31cc4b2f3b5f86bc9',
  ),
  'mentoring-records' => array( 'post_content' => 'b2ffdaaa32c464c3d15a5bd64ec8883675005f0c856e01054be88a1db5dcdde1' ),
 );
 private static function seed_html( $group, $full ) {
  $html = '';
  if ( 'lessons' === $group ) {
   foreach ( $full['sections'] as $s ) { $html .= '<h3>' . esc_html( $s['heading'] ) . '</h3>' . wp_kses_post( $s['html'] ); }
   return $html;
  }
  $html = '<h3>Set up</h3><p>' . esc_html( $full['setup'] ) . '</p>';
  foreach ( array( 'instructions' => 'How to play', 'support' => 'Offer more support', 'challenge' => 'Add more challenge', 'observe' => 'What to notice' ) as $key => $heading ) {
   $html .= '<h3>' . esc_html( $heading ) . '</h3><ul>';
   foreach ( $full[ $key ] as $line ) { $html .= '<li>' . esc_html( $line ) . '</li>'; }
   $html .= '</ul>';
  }
  return $html;
 }
 private static function refresh_stock_copy( $group, $item, $post ) {
  global $wpdb;
  $full = require dirname( __DIR__ ) . '/content/' . $group . '/' . $item['id'] . '.php';
  foreach ( self::LEGACY_COPY[ $item['id'] ] as $field => $digest ) {
   $is_meta = str_starts_with( $field, '_scys_' );
   $old = $is_meta ? maybe_serialize( get_post_meta( $post->ID, $field, true ) ) : $post->$field;
   if ( hash( 'sha256', $old ) !== $digest ) { continue; }
   $new = match ( $field ) {
    'post_content' => self::seed_html( $group, $full ),
    'post_excerpt' => $item['summary'],
    '_scys_quiz' => maybe_serialize( $full['quiz'] ),
    '_scys_summary' => maybe_serialize( $item ),
   };
   // Compare bytes at write time, independent of the site's collation. A concurrent edit wins.
   if ( $is_meta ) {
    $sql = $wpdb->prepare( "UPDATE {$wpdb->postmeta} SET meta_value = %s WHERE post_id = %d AND meta_key = %s AND HEX(meta_value) = HEX(%s) AND EXISTS (SELECT 1 FROM {$wpdb->posts} WHERE ID = %d AND post_status = 'publish')", $new, $post->ID, $field, $old, $post->ID );
   } else {
    $sql = $wpdb->prepare( "UPDATE {$wpdb->posts} SET %i = %s WHERE ID = %d AND post_status = 'publish' AND HEX(%i) = HEX(%s)", $field, $new, $post->ID, $field, $old );
   }
   if ( false === $wpdb->query( $sql ) ) { return false; }
   clean_post_cache( $post->ID );
  }
  return true;
 }
 public static function migrate() {
  $version = get_option( 'scys_hub_content_version' );
  if ( '0.4.0' === $version ) { return; }
  $data = self::index();
  foreach ( self::TYPES as $group => $type ) {
   foreach ( $data[ $group ] as $item ) {
    $post = self::find( $group, $item['id'], array( 'publish', 'draft', 'pending', 'private', 'future', 'trash' ) );
    $new = ! $post;
    if ( $post && 'publish' === $post->post_status && isset( self::LEGACY_COPY[ $item['id'] ] ) ) {
     if ( ! self::refresh_stock_copy( $group, $item, $post ) ) { return; }
    }
    // The 0.3 schema is already seeded. A copy revision must not restore removed posts.
    if ( '0.3.0' === $version ) { continue; }
    $html = '';
    if ( $new && in_array( $group, array( 'lessons', 'resources' ), true ) ) {
     $full = require dirname( __DIR__ ) . '/content/' . $group . '/' . $item['id'] . '.php';
     $html = self::seed_html( $group, $full );
    }
    $id = $post ? $post->ID : wp_insert_post( wp_slash( array( 'post_type' => $type, 'post_status' => 'publish', 'post_title' => $item['title'], 'post_excerpt' => $item['summary'] ?? '', 'post_content' => $html ) ), true );
    if ( is_wp_error( $id ) || ! $id ) { return; }
    update_post_meta( $id, '_scys_content_id', $item['id'] );
    if ( ! metadata_exists( 'post', $id, '_scys_summary' ) ) { update_post_meta( $id, '_scys_summary', wp_slash( $item ) ); }
    if ( isset( self::CHILDREN[ $group ] ) && ! metadata_exists( 'post', $id, '_scys_links' ) ) { update_post_meta( $id, '_scys_links', $item[ self::CHILDREN[ $group ][1] ] ); }
    if ( 'learningPathways' === $group && ! metadata_exists( 'post', $id, '_scys_tracks' ) ) { update_post_meta( $id, '_scys_tracks', $item['tracks'] ); }
    if ( 'lessons' === $group ) {
     if ( ! metadata_exists( 'post', $id, '_scys_minutes' ) ) { update_post_meta( $id, '_scys_minutes', $item['minutes'] ); }
     if ( $new ) { update_post_meta( $id, '_scys_quiz', wp_slash( $full['quiz'] ) ); }
    }
   }
  }
  update_option( 'scys_hub_content_version', '0.4.0', false );
 }
 public static function boxes( $type, $post ) {
  $group = array_search( $type, self::TYPES, true );
  if ( false !== $group ) { add_meta_box( 'scys_structure', 'Module and course structure', array( __CLASS__, 'fields' ), $type, 'normal' ); }
 }
 public static function fields( $post ) {
  $group = array_search( $post->post_type, self::TYPES, true );
  wp_nonce_field( 'scys_structure_edit', 'scys_structure_nonce' );
  echo '<p>Permanent ID: <code>' . esc_html( get_post_meta( $post->ID, '_scys_content_id', true ) ?: 'Assigned when saved' ) . '</code>. Reuse this record rather than copying it. Drafting or trashing it removes it from learning.</p>';
  if ( 'lessons' === $group ) { echo '<label>Estimated minutes <input type="number" name="scys_minutes" min="1" max="240" value="' . esc_attr( get_post_meta( $post->ID, '_scys_minutes', true ) ?: 6 ) . '"></label>'; }
  if ( 'learningPathways' === $group ) {
   $tracks = (array) get_post_meta( $post->ID, '_scys_tracks', true );
   foreach ( array( 'coach' => 'Coaches and mentors', 'volunteer' => 'Volunteers' ) as $track => $label ) { echo '<p><label><input type="checkbox" name="scys_tracks[]" value="' . esc_attr( $track ) . '" ' . checked( in_array( $track, $tracks, true ), true, false ) . '> ' . esc_html( $label ) . '</label></p>'; }
  }
  if ( isset( self::CHILDREN[ $group ] ) ) {
   $children = self::CHILDREN[ $group ]; $selected = (array) get_post_meta( $post->ID, '_scys_links', true );
   echo '<p>Enter an order number to include an item. Leave blank to exclude it. The same item can belong to several parents; existing lesson completion is shared.</p>';
   foreach ( self::posts( $children[0] ) as $child ) {
    $id = get_post_meta( $child->ID, '_scys_content_id', true ); if ( ! $id ) { continue; } $position = array_search( $id, $selected, true );
    echo '<p><label><input type="number" min="1" max="9999" style="width:85px" name="scys_links[' . esc_attr( $id ) . ']" value="' . esc_attr( false === $position ? '' : $position + 1 ) . '"> ' . esc_html( $child->post_title ) . ' <code>' . esc_html( $id ) . '</code></label></p>';
   }
  }
 }
 public static function save( $id, $post ) {
  $group = array_search( $post->post_type, self::TYPES, true );
  if ( false === $group || ! current_user_can( 'manage_options' ) || wp_is_post_revision( $id ) || ( defined( 'DOING_AUTOSAVE' ) && DOING_AUTOSAVE ) || ! isset( $_POST['scys_structure_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['scys_structure_nonce'] ) ), 'scys_structure_edit' ) ) { return; }
  if ( ! get_post_meta( $id, '_scys_content_id', true ) ) { update_post_meta( $id, '_scys_content_id', sanitize_key( $group . '-' . $id ) ); }
  if ( 'lessons' === $group ) { update_post_meta( $id, '_scys_minutes', min( 240, max( 1, absint( $_POST['scys_minutes'] ?? 6 ) ) ) ); }
  if ( 'learningPathways' === $group ) { $tracks = isset( $_POST['scys_tracks'] ) && is_array( $_POST['scys_tracks'] ) ? array_map( 'sanitize_key', wp_unslash( $_POST['scys_tracks'] ) ) : array(); update_post_meta( $id, '_scys_tracks', array_values( array_intersect( $tracks, array( 'coach', 'volunteer' ) ) ) ); }
  if ( isset( self::CHILDREN[ $group ] ) ) {
   $input = $_POST['scys_links'] ?? array(); if ( ! is_array( $input ) ) { return; }
   $links = array(); foreach ( $input as $key => $order ) { if ( is_scalar( $order ) && (string) $order !== '' && absint( $order ) > 0 && self::find( self::CHILDREN[ $group ][0], sanitize_key( $key ) ) ) { $links[ sanitize_key( $key ) ] = absint( $order ); } }
   asort( $links, SORT_NUMERIC ); update_post_meta( $id, '_scys_links', array_keys( $links ) );
  }
 }
}
