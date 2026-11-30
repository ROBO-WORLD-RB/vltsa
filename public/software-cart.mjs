// Local cart for Software Catalog packages. Prices are never stored here:
// they are resolved from the server catalogue when the cart is displayed or
// checked out, so a stale or tampered local entry cannot change the total.

export const CART_KEY = 'vltstore-software-cart-v1';
export const MAX_QUANTITY = 10;

export function itemKey(productId, packageId) {
  return `${productId}::${packageId}`;
}

function asQuantity(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(MAX_QUANTITY, Math.max(1, Math.floor(number)));
}

function cleanItem(value) {
  if (!value || typeof value !== 'object') return null;
  const { productId, categoryId, packageId } = value;
  if ([productId, categoryId, packageId].some(id => typeof id !== 'string' || !id)) return null;
  return { productId, categoryId, packageId, quantity: asQuantity(value.quantity) };
}

export function parseCart(raw) {
  let parsed;
  try { parsed = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const merged = new Map();
  for (const entry of parsed) {
    const item = cleanItem(entry);
    if (!item) continue;
    const key = itemKey(item.productId, item.packageId);
    const existing = merged.get(key);
    merged.set(key, existing
      ? { ...existing, quantity: Math.min(MAX_QUANTITY, existing.quantity + item.quantity) }
      : item);
  }
  return [...merged.values()];
}

export function addItem(items, entry) {
  const item = cleanItem(entry);
  if (!item) return parseCart(items);
  const next = parseCart(items);
  const key = itemKey(item.productId, item.packageId);
  const existing = next.find(candidate => itemKey(candidate.productId, candidate.packageId) === key);
  if (existing) {
    existing.quantity = Math.min(MAX_QUANTITY, existing.quantity + item.quantity);
  } else {
    next.push(item);
  }
  return next;
}

export function setQuantity(items, productId, packageId, quantity) {
  const key = itemKey(productId, packageId);
  const number = Number(quantity);
  return parseCart(items)
    .map(item => itemKey(item.productId, item.packageId) === key
      ? { ...item, quantity: Math.min(MAX_QUANTITY, Math.max(0, Math.floor(number))) }
      : item)
    .filter(item => item.quantity > 0);
}

export function removeItem(items, productId, packageId) {
  const key = itemKey(productId, packageId);
  return parseCart(items).filter(item => itemKey(item.productId, item.packageId) !== key);
}

export function cartCount(items) {
  return parseCart(items).reduce((total, item) => total + item.quantity, 0);
}

export function loadCart(storage = globalThis.localStorage) {
  try { return parseCart(storage?.getItem(CART_KEY)); } catch { return []; }
}

export function saveCart(items, storage = globalThis.localStorage) {
  const clean = parseCart(items);
  try { storage?.setItem(CART_KEY, JSON.stringify(clean)); } catch { /* Private mode must not break browsing. */ }
  return clean;
}

export function clearCart(storage = globalThis.localStorage) {
  try { storage?.removeItem(CART_KEY); } catch { /* Ignore unavailable storage. */ }
  return [];
}
