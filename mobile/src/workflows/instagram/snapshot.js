/**
 * Pure helpers over a foreground snapshot.
 *
 * Assumed snapshot shape (see README.md in this directory):
 *   { packageName, observationId?, validity?, approvedPackage?, stale?,
 *     viewport?: Bounds, nodes: Node[] }
 *   Node: { id, parentId?, viewId?, text?, contentDescription?, clickable?,
 *           checked?, selected?, visibleToUser?, bounds?: Bounds }
 *   Bounds: { left, top, right, bottom }
 */
export const INSTAGRAM_PACKAGE_NAME = 'com.instagram.android';

const OK_VALIDITY = new Set(['RECENT_PACKAGE_EVENT', 'FRESH', 'LIVE']);

export function isInstagramPackage(name) {
  return name === INSTAGRAM_PACKAGE_NAME;
}

/** Returns a user-facing reason when the module must be inactive, else null. */
export function inactiveReason(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') {
    return 'Instagram controls are paused because the foreground app could not be verified.';
  }
  if (!isInstagramPackage(snapshot.packageName)) {
    return 'Instagram controls are inactive because Instagram is not the foreground app.';
  }
  if (snapshot.approvedPackage !== undefined && snapshot.approvedPackage !== INSTAGRAM_PACKAGE_NAME) {
    return 'Instagram controls are paused until you approve Instagram in the overlay.';
  }
  if (snapshot.stale === true || (snapshot.validity !== undefined && !OK_VALIDITY.has(snapshot.validity))) {
    return 'Instagram controls are paused because the screen observation is stale or unavailable.';
  }
  if (!Array.isArray(snapshot.nodes)) {
    return 'Instagram controls are paused because the screen could not be read.';
  }
  return null;
}

export function idOf(node) {
  return node && node.id !== undefined && node.id !== null ? String(node.id) : null;
}

function viewIdMatches(node, ids) {
  if (!ids || typeof node.viewId !== 'string') return false;
  const tail = node.viewId.includes('/') ? node.viewId.split('/').pop() : node.viewId;
  return ids.includes(tail);
}

export function matches(node, spec) {
  if (!node || !spec || idOf(node) === null) return false;
  if (viewIdMatches(node, spec.viewIds)) return true;
  if (spec.desc && typeof node.contentDescription === 'string' && spec.desc.test(node.contentDescription.trim())) return true;
  if (spec.text && typeof node.text === 'string' && spec.text.test(node.text.trim())) return true;
  return false;
}

export function findAll(snapshot, spec) {
  return snapshot.nodes.filter((n) => matches(n, spec));
}

export function validBounds(b) {
  return !!b && [b.left, b.top, b.right, b.bottom].every(Number.isFinite) && b.right > b.left && b.bottom > b.top;
}

export function centerY(node) {
  return (node.bounds.top + node.bounds.bottom) / 2;
}

export function viewportOf(snapshot) {
  if (validBounds(snapshot.viewport)) return snapshot.viewport;
  const bs = snapshot.nodes.map((n) => n.bounds).filter(validBounds);
  if (!bs.length) return null;
  return {
    left: Math.min(...bs.map((b) => b.left)), top: Math.min(...bs.map((b) => b.top)),
    right: Math.max(...bs.map((b) => b.right)), bottom: Math.max(...bs.map((b) => b.bottom)),
  };
}

/** A node is usable only if it reports visible geometry fully inside the viewport. */
export function isVisible(node, viewport) {
  if (node.visibleToUser === false || !validBounds(node.bounds) || !viewport) return false;
  const b = node.bounds;
  return b.left >= viewport.left && b.right <= viewport.right && b.top >= viewport.top && b.bottom <= viewport.bottom;
}

export function labelOf(node) {
  const t = typeof node.text === 'string' ? node.text.trim() : '';
  if (t) return t;
  return typeof node.contentDescription === 'string' ? node.contentDescription.trim() : '';
}

/** True when `node` is a descendant of `ancestor` (by parentId chain, else by bounds). */
export function isInside(snapshot, node, ancestor) {
  const aid = idOf(ancestor);
  const byId = new Map(snapshot.nodes.map((n) => [idOf(n), n]));
  let cur = node;
  for (let i = 0; i < 20 && cur && cur.parentId !== undefined && cur.parentId !== null; i += 1) {
    if (String(cur.parentId) === aid) return true;
    cur = byId.get(String(cur.parentId));
  }
  if (snapshot.nodes.some((n) => n.parentId !== undefined && n.parentId !== null)) return false;
  if (!validBounds(node.bounds) || !validBounds(ancestor.bounds)) return false;
  const a = ancestor.bounds;
  const c = node.bounds;
  return c.left >= a.left && c.right <= a.right && c.top >= a.top && c.bottom <= a.bottom;
}

/** 'liked' | 'unliked' | 'unknown' for a heart button (post or comment). */
export function likeState(node) {
  const d = typeof node.contentDescription === 'string' ? node.contentDescription.trim().toLowerCase() : '';
  if (/^(unlike|liked)( comment)?$/.test(d)) return 'liked';
  if (/^like( comment)?$/.test(d)) return node.selected === true || node.checked === true ? 'unknown' : 'unliked';
  if (node.checked === true || node.selected === true) return 'liked';
  return 'unknown';
}
