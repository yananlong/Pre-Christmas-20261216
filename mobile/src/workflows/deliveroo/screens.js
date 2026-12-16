/**
 * Pure snapshot analysis for Deliveroo's Android app. Nothing here touches the
 * device. Every pattern below is a HEURISTIC about Deliveroo's accessibility
 * labels and has never been checked against the real app; they are overridable
 * via the `patterns` option so they can be tuned without code changes.
 *
 * Assumed snapshot node shape (all fields optional except `id`):
 *   { id, text, contentDescription, viewId, className, role, clickable,
 *     enabled, checked, parentId, bounds: {left, top, right, bottom} }
 */

export const DELIVEROO_PACKAGE_NAME = 'com.deliveroo.orderapp';
export const DELIVEROO_MAX_CHOICES = 4;

export const Screen = Object.freeze({
  RESTAURANTS: 'restaurants',
  MENU: 'menu',
  ITEM: 'item',
  BASKET: 'basket',
  CHECKOUT: 'checkout',
  CONFLICT: 'conflict',
  UNKNOWN: 'unknown',
});

export const DEFAULT_PATTERNS = Object.freeze({
  // Real-world cost or irreversible account changes: never offered, never clicked.
  humanOnly: [
    { re: /\b(place\s+(your\s+|the\s+)?order|order\s+now|confirm\s+(and\s+)?(order|pay)|pay(ment)?(\s+now)?|apple\s+pay|google\s+pay|add\s+(a\s+)?(new\s+)?card|promo|voucher|tip)\b/i, reason: 'Placing an order or paying must be done by you on the phone.' },
    { re: /\b(change|edit|add|set)\s+(the\s+|your\s+|a\s+)?(delivery\s+)?address\b|\bdelivery\s+address\b/i, reason: 'Changing the delivery address must be done by you on the phone.' },
    { re: /\b(start\s+(a\s+)?new\s+basket|clear\s+(your\s+)?basket|replace\s+(your\s+)?basket)\b/i, reason: 'Replacing an existing basket must be done by you on the phone.' },
  ],
  placeOrder: /\b(place\s+(your\s+|the\s+)?order|order\s+now|confirm\s+(and\s+)?(order|pay)|pay(ment)?\s+now)\b/i,
  conflict: /different\s+restaurant|start\s+(a\s+)?new\s+basket|replace\s+(your\s+)?basket/i,
  itemAdd: /\badd\s+(\d+\s+)?to\s+(basket|order)\b/i,
  basketEntry: /\bview\s+basket\b|^basket\b|\bbasket,?\s*\d+|\b\d+\s+items?\s+in\s+basket/i,
  checkoutButton: /\bgo\s+to\s+checkout\b|^checkout$|\bview\s+checkout\b/i,
  basketTitle: /^(your\s+)?basket$/i,
  backNode: /^(back|navigate\s+up|go\s+back)$/i,
  restaurantCard: /\b\d+\s*(-\s*\d+)?\s*min\b/i,
  price: /[£$€]\s?\d/,
  quickAdd: /^(quick\s+)?add\b(?!.*\bto\s+basket\b)/i,
  soldOut: /sold\s+out|unavailable|not\s+available/i,
  basketItem: /^\d+\s*[x×]\s*\S/i,
  removeItem: /^(remove|delete)\b/i,
  summary: /total|[£$€]\s?\d|address|deliver|arriv|\bmin\b|fee/i,
});

export function labelOf(node) {
  const text = typeof node?.text === 'string' ? node.text.trim() : '';
  if (text) return text;
  return typeof node?.contentDescription === 'string' ? node.contentDescription.trim() : '';
}

function nodes(snapshot) {
  return Array.isArray(snapshot?.nodes) ? snapshot.nodes.filter((n) => n && n.id != null) : [];
}

const isEnabled = (n) => n.enabled !== false;

/** Returns {reason} when this node is a human-only control, else null. */
export function humanOnlyReason(node, patterns = DEFAULT_PATTERNS) {
  const haystack = `${labelOf(node)} ${typeof node?.viewId === 'string' ? node.viewId : ''}`;
  for (const rule of patterns.humanOnly) if (rule.re.test(haystack)) return rule.reason;
  return null;
}

function contains(outer, inner) {
  if (!outer || !inner || outer.id === inner.id) return false;
  if (inner.parentId != null && inner.parentId === outer.id) return true;
  if (outer.parentId != null && outer.parentId === inner.parentId) return true;
  const a = outer.bounds, b = inner.bounds;
  return !!a && !!b &&
    b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom;
}

function toCandidate(node, extra = {}) {
  return { nodeId: String(node.id), label: labelOf(node), ...extra };
}

/** Classify the screen and extract only what the workflow may act on. */
export function analyzeSnapshot(snapshot, patterns = DEFAULT_PATTERNS) {
  const all = nodes(snapshot);
  const labelled = all.filter((n) => labelOf(n));
  const clickable = labelled.filter((n) => n.clickable && isEnabled(n));
  const safe = (n) => !humanOnlyReason(n, patterns);

  const hasPlaceOrder = labelled.some((n) => patterns.placeOrder.test(labelOf(n)));
  const hasConflict = labelled.some((n) => patterns.conflict.test(labelOf(n)));
  const addButtons = labelled.filter((n) => n.clickable && patterns.itemAdd.test(labelOf(n)));
  const checkoutNode = clickable.find((n) => patterns.checkoutButton.test(labelOf(n)) && safe(n));
  const basketTitle = labelled.some((n) => patterns.basketTitle.test(labelOf(n)));

  let screen = Screen.UNKNOWN;
  if (hasPlaceOrder) screen = Screen.CHECKOUT;
  else if (hasConflict) screen = Screen.CONFLICT;
  else if (addButtons.length) screen = Screen.ITEM;
  else if (checkoutNode && basketTitle) screen = Screen.BASKET;
  else if (clickable.some((n) => patterns.price.test(labelOf(n)) && !patterns.restaurantCard.test(labelOf(n)))) screen = Screen.MENU;
  else if (clickable.some((n) => patterns.restaurantCard.test(labelOf(n)))) screen = Screen.RESTAURANTS;

  const info = {
    screen,
    snapshotId: snapshot?.snapshotId != null ? String(snapshot.snapshotId) : null,
    humanOnly: hasPlaceOrder,
    back: null, basket: null, checkout: null, items: [], options: [], addToBasket: null,
    removable: [], summary: [],
  };

  const backNode = clickable.find((n) => patterns.backNode.test(labelOf(n)));
  if (backNode) info.back = toCandidate(backNode);
  const basketNode = clickable.find((n) => patterns.basketEntry.test(labelOf(n)) && safe(n));
  if (basketNode && screen !== Screen.BASKET && screen !== Screen.CHECKOUT) info.basket = toCandidate(basketNode);

  if (screen === Screen.RESTAURANTS) {
    info.items = clickable
      .filter((n) => patterns.restaurantCard.test(labelOf(n)) && safe(n))
      .map((n) => toCandidate(n));
  } else if (screen === Screen.MENU) {
    info.items = clickable
      .filter((n) => patterns.price.test(labelOf(n)) && !patterns.soldOut.test(labelOf(n)) && safe(n) &&
        !patterns.quickAdd.test(labelOf(n)) && !patterns.basketEntry.test(labelOf(n)))
      .map((n) => {
        const quick = clickable.find((q) => q !== n && patterns.quickAdd.test(labelOf(q)) && safe(q) && contains(n, q));
        return toCandidate(n, { quickAdd: quick ? String(quick.id) : null });
      });
  } else if (screen === Screen.ITEM) {
    const add = addButtons.find((n) => isEnabled(n) && safe(n));
    if (add) info.addToBasket = toCandidate(add);
    info.options = clickable
      .filter((n) => (n.role === 'radio' || n.role === 'checkbox' || typeof n.checked === 'boolean') && safe(n))
      .map((n) => toCandidate(n, { checked: n.checked === true }));
  } else if (screen === Screen.BASKET) {
    info.checkout = toCandidate(checkoutNode);
    info.items = labelled.filter((n) => patterns.basketItem.test(labelOf(n))).map((n) => {
      const remove = clickable.find((r) => patterns.removeItem.test(labelOf(r)) && safe(r) && (contains(n, r) || contains(r, n)));
      return toCandidate(n, { remove: remove ? String(remove.id) : null });
    });
  } else if (screen === Screen.CHECKOUT) {
    info.summary = labelled.filter((n) => !n.clickable && patterns.summary.test(labelOf(n)))
      .map(labelOf).slice(0, 8);
  }
  return info;
}
