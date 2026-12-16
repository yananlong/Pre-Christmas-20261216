/**
 * Heuristic selectors for Instagram's Android accessibility tree.
 *
 * UNVERIFIED: these view-id suffixes and labels are best-effort guesses and
 * have never been checked against a real Instagram build (which changes often
 * and is localised). Every selector can be overridden through
 * createInstagramWorkflow({ selectors }). When nothing matches, the module
 * offers no content actions rather than guessing.
 */
export const DEFAULT_SELECTORS = Object.freeze({
  like: { viewIds: ['row_feed_button_like', 'like_button'], desc: /^(like|unlike|liked)$/i },
  comment: { viewIds: ['row_feed_button_comment', 'comment_button'], desc: /^comment$/i },
  share: { viewIds: ['row_feed_button_share', 'share_button'], desc: /^(share|send post|send)$/i },
  author: { viewIds: ['row_feed_photo_profile_name', 'row_feed_profile_header', 'clips_author_username'] },
  // Comments screen
  commentsScreen: { viewIds: ['layout_comment_thread_edittext', 'comment_composer_text_view'] },
  commentRow: { viewIds: ['row_comment_textview_layout', 'comment_container'] },
  commentAuthor: { viewIds: ['row_comment_textview_comment', 'row_comment_username'] },
  commentLike: { viewIds: ['row_comment_like_button', 'comment_like_button'], desc: /^(like|unlike|liked)( comment)?$/i },
  // Share sheet
  recipientRow: { viewIds: ['row_user_container_base', 'direct_share_sheet_recipient'] },
  recipientName: { viewIds: ['row_user_primary_name', 'row_user_textview'] },
  recipientSend: { viewIds: ['row_user_send_button'], text: /^send$/i },
  globalSend: { viewIds: ['direct_share_sheet_send_button', 'send_button'], text: /^send$/i },
  sentMarker: { text: /^(sent|sending)$/i },
  // Navigation
  backNode: { desc: /^(back|close|navigate up)$/i },
});
