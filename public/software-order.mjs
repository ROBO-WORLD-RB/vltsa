// Client-side order presentation helpers. Payment truth comes from the server.

export const ORDERS_KEY = 'vltstore-software-orders-v1';
export const EMAILS_KEY = 'vltstore-software-emails-v1';

export const FULFILMENT_SEQUENCE = [
  'awaiting_procurement',
  'procurement_processing',
  'licence_provisioning',
  'ready_for_delivery',
  'delivered'
];

export const STATUS_LABELS = {
  payment_pending: 'Payment Pending',
  payment_confirmed: 'Payment Confirmed',
  awaiting_procurement: 'Awaiting Procurement',
  procurement_processing: 'Procurement Processing',
  licence_provisioning: 'Licence Provisioning',
  ready_for_delivery: 'Ready for Delivery',
  delivered: 'Delivered',
  failed: 'Failed'
};

export const EMAIL_SUBJECT = 'Your Vltstore software licence details';

function findProduct(catalog, productId) {
  for (const category of catalog.categories) {
    const product = category.products.find(candidate => candidate.id === productId);
    if (product) return { category, product };
  }
  return null;
}

export function createOrder({ items, catalog, email, now = Date.now(), id, paymentStatus = 'confirmed' }) {
  if (!catalog || !Array.isArray(catalog.categories) || !Array.isArray(catalog.packages)) {
    throw new Error('The software catalogue is unavailable.');
  }
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid email address.');
  }
  if (!Array.isArray(items) || items.length === 0) throw new Error('Your cart is empty.');

  const packages = new Map(catalog.packages.map(pack => [pack.id, pack]));
  const orderItems = [];
  for (const item of items) {
    const found = findProduct(catalog, item.productId);
    const pack = packages.get(item.packageId);
    if (!found || !pack) throw new Error('A cart item is no longer available.');
    if (found.category.id !== item.categoryId) throw new Error('A cart item no longer matches its category.');
    const quantity = Math.min(10, Math.max(1, Math.floor(Number(item.quantity) || 1)));
    const licence = found.category.licences?.[pack.id] ?? {};
    orderItems.push({
      productId: found.product.id,
      productName: found.product.name,
      categoryId: found.category.id,
      categoryName: found.category.name,
      packageId: pack.id,
      packageName: pack.name,
      priceCents: found.category.packagePrices?.[pack.id] ?? pack.priceCents,
      quantity,
      licence: {
        edition: licence.edition ?? 'Standard',
        seats: Number(licence.seats) || 1,
        termMonths: Number(licence.termMonths) || 12
      }
    });
  }

  const subtotalCents = orderItems.reduce((total, item) => total + item.priceCents * item.quantity, 0);
  const timestamp = now;
  return {
    id: id ?? `SW-${timestamp.toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    customerReference: `CUS-${timestamp.toString(36).toUpperCase()}`,
    email,
    currency: 'USD',
    items: orderItems,
    subtotalCents,
    paymentStatus,
    procurementStatus: 'awaiting_procurement',
    provisioningStatus: 'pending',
    deliveryStatus: 'pending',
    licenceReference: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    simulated: true,
    history: [{ status: paymentStatus === 'confirmed' ? 'payment_confirmed' : 'payment_pending', at: timestamp }]
  };
}

export function confirmPayment(order, now = Date.now()) {
  if (!order || order.paymentStatus === 'confirmed') return order;
  return {
    ...order,
    paymentStatus: 'confirmed',
    updatedAt: now,
    history: [...(order.history ?? []), { status: 'payment_confirmed', at: now }]
  };
}

export function advanceFulfilment(order, now = Date.now()) {
  if (!order || !FULFILMENT_SEQUENCE.includes(order.procurementStatus)) {
    throw new Error('This order cannot be advanced.');
  }
  const index = FULFILMENT_SEQUENCE.indexOf(order.procurementStatus);
  if (index === FULFILMENT_SEQUENCE.length - 1) return { order, emailEvent: null };
  const next = FULFILMENT_SEQUENCE[index + 1];
  const updated = {
    ...order,
    procurementStatus: next,
    provisioningStatus: next === 'procurement_processing' ? 'queued'
      : next === 'licence_provisioning' ? 'in_progress'
      : ['ready_for_delivery', 'delivered'].includes(next) ? 'provisioned' : order.provisioningStatus,
    deliveryStatus: next === 'ready_for_delivery' ? 'ready'
      : next === 'delivered' ? 'delivered' : order.deliveryStatus,
    updatedAt: now,
    history: [...(order.history ?? []), { status: next, at: now }]
  };
  if (next === 'licence_provisioning' && !updated.licenceReference) {
    updated.licenceReference = `VLT-${order.id.slice(-6)}`;
  }
  let emailEvent = null;
  if (next === 'delivered') {
    emailEvent = {
      orderId: order.id,
      to: order.email,
      subject: EMAIL_SUBJECT,
      sentAt: now,
      simulated: true,
      body: 'Your software licence details and activation instructions will be sent after procurement is complete.'
    };
    updated.deliveryStatus = 'delivered';
  }
  return { order: updated, emailEvent };
}

export function orderTotalLabel(order) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
    .format((order?.subtotalCents ?? 0) / 100);
}

export function loadOrders(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage?.getItem(ORDERS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export function saveOrder(order, storage = globalThis.localStorage) {
  const orders = loadOrders(storage).filter(existing => existing.id !== order.id);
  orders.unshift(order);
  try { storage?.setItem(ORDERS_KEY, JSON.stringify(orders.slice(0, 50))); } catch { /* Ignore unavailable storage. */ }
  return order;
}

export function loadEmails(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage?.getItem(EMAILS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export function saveEmail(event, storage = globalThis.localStorage) {
  const emails = loadEmails(storage).filter(existing => existing.orderId !== event.orderId);
  emails.unshift(event);
  try { storage?.setItem(EMAILS_KEY, JSON.stringify(emails.slice(0, 50))); } catch { /* Ignore unavailable storage. */ }
  return event;
}
