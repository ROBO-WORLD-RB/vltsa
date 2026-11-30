import {
  addItem, cartCount, clearCart, loadCart, removeItem, saveCart, setQuantity
} from '/software-cart.mjs';
import {
  FULFILMENT_SEQUENCE, STATUS_LABELS, advanceFulfilment, confirmPayment, createOrder, loadEmails,
  loadOrders, saveEmail, saveOrder
} from '/software-order.mjs';

const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));
const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
  .format((Number(cents) || 0) / 100);
const dateLabel = value => value ? new Date(value).toLocaleString('en-US', {
  dateStyle: 'medium', timeStyle: 'short'
}) : '—';

let catalogPromise;
function catalogue() {
  if (!catalogPromise) {
    catalogPromise = fetch('/api/software-catalog', { headers: { Accept: 'application/json' } })
      .then(response => {
        if (!response.ok) throw new Error('The software catalogue is temporarily unavailable.');
        return response.json();
      });
  }
  return catalogPromise;
}

function pricedPack(category, pack) {
  return { ...pack, priceCents: category.packagePrices?.[pack.id] ?? pack.priceCents };
}

function updateCartBadge() {
  const count = cartCount(loadCart());
  document.querySelectorAll('#nav-cart-count').forEach(element => {
    element.textContent = String(count);
    element.hidden = count === 0;
  });
}

let toastTimer;
function toast(message) {
  const element = document.getElementById('sw-toast');
  if (!element) return;
  element.innerHTML = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 4200);
}

const dialog = document.getElementById('sw-dialog');
function closeDialog() { dialog?.close(); }
function openDialog({ title, body, actions = [] }) {
  if (!dialog) return;
  dialog.querySelector('#sw-dialog-title').textContent = title;
  dialog.querySelector('#sw-dialog-body').textContent = body;
  const container = dialog.querySelector('#sw-dialog-actions');
  container.innerHTML = '';
  for (const action of actions) {
    const element = action.href ? document.createElement('a') : document.createElement('button');
    element.className = `sw-button${action.quiet ? ' sw-button-quiet' : ''}`;
    element.textContent = action.label;
    if (action.href) element.href = action.href;
    else element.type = 'button';
    element.addEventListener('click', event => {
      if (action.onClick) action.onClick(event);
      if (action.close !== false) closeDialog();
    });
    container.append(element);
  }
  dialog.showModal();
}

function setupChrome() {
  updateCartBadge();
  const button = document.querySelector('[data-menu]');
  const menu = document.getElementById('mobile-menu');
  button?.addEventListener('click', () => {
    if (!menu) return;
    menu.hidden = !menu.hidden;
    button.setAttribute('aria-expanded', String(!menu.hidden));
  });
  menu?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    menu.hidden = true;
    button?.setAttribute('aria-expanded', 'false');
  }));
  document.querySelector('.dialog-close')?.addEventListener('click', closeDialog);
  dialog?.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog();
  });
}

function findProduct(catalog, productId) {
  for (const category of catalog.categories) {
    const product = category.products.find(candidate => candidate.id === productId);
    if (product) return { category, product };
  }
  return null;
}

function addToCart(button) {
  const { product, category, package: packageId } = button.dataset;
  const cart = addItem(loadCart(), {
    productId: product, categoryId: category, packageId, quantity: 1
  });
  saveCart(cart);
  updateCartBadge();
  toast(`Added to cart. <a href="/cart">View cart</a>`);
  const original = button.textContent;
  button.textContent = 'Added to cart';
  button.disabled = true;
  setTimeout(() => {
    if (!button.isConnected) return;
    button.disabled = false;
    button.textContent = original;
  }, 1600);
}

function productPage() {
  document.querySelectorAll('[data-sw-add]').forEach(button => {
    button.addEventListener('click', () => addToCart(button));
  });
}

async function cartPage() {
  const root = document.getElementById('cart-root');
  if (!root) return;
  let catalog;
  try { catalog = await catalogue(); }
  catch (error) {
    root.innerHTML = `<div class="sw-empty"><h2>Catalogue unavailable</h2><p>${escape(error.message)}</p><a class="sw-button" href="/software">Back to Software Catalog</a></div>`;
    return;
  }
  let payTimer;
  let pendingOrder;

  function resolve(cart) {
    return cart.map(item => {
      const found = findProduct(catalog, item.productId);
      const basePack = catalog.packages.find(candidate => candidate.id === item.packageId);
      const pack = basePack ? pricedPack(category, basePack) : null;
      if (!found || !pack || found.category.id !== item.categoryId) return null;
      return { item, category: found.category, product: found.product, pack };
    }).filter(Boolean);
  }

  // A checkout that already reached OxaPay is resumed from this browser.
  function pendingPayment() {
    if (!pendingOrder) {
      pendingOrder = loadOrders().find(candidate =>
        ['payment_pending', 'failed'].includes(candidate.paymentStatus) && candidate.paymentToken && candidate.paymentUrl) ?? null;
    }
    return pendingOrder;
  }

  function renderPayment() {
    const order = pendingPayment();
    const token = encodeURIComponent(order.paymentToken);
    const failed = order.paymentStatus === 'failed';
    root.innerHTML = `
      <div class="sw-order-card">
        <p class="sw-eyebrow">${failed ? 'Payment not completed' : 'Payment'}</p>
        <h2 style="font-family:var(--font-exo-2),sans-serif;font-size:28px;font-weight:700;color:#f8fafc">${failed ? 'Payment was not completed' : 'Complete payment with OxaPay'}</h2>
        <p class="sw-lede" style="font-size:15px;margin-top:12px">Order <strong>${escape(order.id)}</strong> for <strong>${money(order.subtotalCents)}</strong> is saved. ${failed
          ? 'OxaPay did not confirm this payment. Start a new checkout if you were charged in error.'
          : 'Pay on the secure OxaPay page, then return here — the payment status updates automatically.'}</p>
        <div class="sw-order-meta">
          <span>Order reference <strong>${escape(order.id)}</strong></span>
          <span>Total <strong>${money(order.subtotalCents)}</strong></span>
          <span>Payment <strong>${escape(STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus)}</strong></span>
        </div>
        <div class="sw-actions-row">
          ${failed ? '' : `<a class="sw-button" href="${escape(order.paymentUrl)}" target="_blank" rel="noopener">Open OxaPay payment page</a>
          <button class="sw-button sw-button-quiet" type="button" id="sw-check-payment">Check payment status</button>`}
          <a class="sw-button sw-button-quiet" href="/software">Continue browsing</a>
        </div>
        ${failed ? '' : `<p class="sw-checkout-hint" id="sw-payment-note" role="status" aria-live="polite">Waiting for OxaPay confirmation.</p>
        <p class="sw-checkout-hint"><a href="/software/order?id=${encodeURIComponent(order.id)}&token=${token}">View order status</a></p>`}
      </div>`;
    if (failed) return;
    const note = root.querySelector('#sw-payment-note');
    const check = async () => {
      try {
        const response = await fetch(`/api/software/orders/${encodeURIComponent(order.paymentToken)}`);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Payment status is temporarily unavailable.');
        if (data.status === 'payment_confirmed') {
          clearInterval(payTimer);
          pendingOrder = confirmPayment(order);
          saveOrder(pendingOrder);
          location.href = `/software/order?id=${encodeURIComponent(order.id)}&token=${token}`;
        } else if (data.status === 'failed') {
          clearInterval(payTimer);
          pendingOrder = { ...order, paymentStatus: 'failed', updatedAt: Date.now() };
          saveOrder(pendingOrder);
          renderPayment();
        } else if (note) {
          note.textContent = 'Payment Pending — waiting for OxaPay confirmation. If you just paid, allow a few moments.';
        }
      } catch (error) {
        if (note) note.textContent = error.message;
      }
    };
    root.querySelector('#sw-check-payment')?.addEventListener('click', check);
    clearInterval(payTimer);
    payTimer = setInterval(check, 6000);
    check();
  }

  function render() {
    if (pendingPayment() && resolve(loadCart()).length === 0) { renderPayment(); return; }
    const rows = resolve(loadCart());
    if (rows.length === 0) {
      root.innerHTML = `<div class="sw-empty"><h2>Your cart is empty</h2><p>Choose a software category and add a package to continue.</p><a class="sw-button" href="/software">Browse Software Catalog</a></div>`;
      updateCartBadge();
      return;
    }
    const subtotal = rows.reduce((total, row) => total + row.pack.priceCents * row.item.quantity, 0);
    root.innerHTML = `
      <div class="sw-cart-list">${rows.map(row => `<article class="sw-cart-item">
        <div>
          <h3>${escape(row.product.name)} — ${escape(row.pack.name)}</h3>
          <p>${escape(row.category.name)} · ${escape(row.product.tagline)}</p>
          <p>Licence: ${escape(row.category.licences?.[row.pack.id]?.edition ?? 'Standard')} · ${row.category.licences?.[row.pack.id]?.seats ?? 1} seat(s) · ${row.category.licences?.[row.pack.id]?.termMonths ?? 12} months</p>
        </div>
        <div class="sw-cart-side">
          <div class="sw-qty" aria-label="Quantity for ${escape(row.pack.name)}">
            <button type="button" data-dec data-product="${escape(row.product.id)}" data-package="${escape(row.pack.id)}" aria-label="Decrease quantity">−</button>
            <span>${row.item.quantity}</span>
            <button type="button" data-inc data-product="${escape(row.product.id)}" data-package="${escape(row.pack.id)}" aria-label="Increase quantity">+</button>
          </div>
          <span class="sw-line-total">${money(row.pack.priceCents * row.item.quantity)}</span>
          <button type="button" class="sw-remove" data-remove data-product="${escape(row.product.id)}" data-package="${escape(row.pack.id)}">Remove</button>
        </div>
      </article>`).join('')}</div>
      <div class="sw-subtotal"><span>Subtotal (${rows.reduce((total, row) => total + row.item.quantity, 0)} item(s))</span><strong>${money(subtotal)}</strong></div>
      <form class="sw-checkout" id="software-checkout" novalidate>
        <h2>Complete your software order</h2>
        <p class="sw-checkout-notice">Payments are strictly secure.</p>
        <label for="software-email">Your email <span style="color:#f87171">*</span>
          <input type="email" id="software-email" name="email" autocomplete="email" maxlength="254" required placeholder="you@example.com">
        </label>
        <p class="sw-checkout-hint">We use this address for your order reference and delivery updates.</p>
        <p class="sw-error" id="software-error" role="alert"></p>
        <button class="sw-button" type="submit" id="software-pay">Complete Checkout</button>
        <a class="sw-button sw-button-quiet" href="/software">Continue browsing</a>
      </form>`;

    root.querySelectorAll('[data-inc]').forEach(button => button.addEventListener('click', () => {
      const rowsNow = resolve(loadCart());
      const row = rowsNow.find(candidate => candidate.product.id === button.dataset.product && candidate.pack.id === button.dataset.package);
      saveCart(setQuantity(loadCart(), button.dataset.product, button.dataset.package, (row?.item.quantity ?? 1) + 1));
      render();
    }));
    root.querySelectorAll('[data-dec]').forEach(button => button.addEventListener('click', () => {
      const rowsNow = resolve(loadCart());
      const row = rowsNow.find(candidate => candidate.product.id === button.dataset.product && candidate.pack.id === button.dataset.package);
      saveCart(setQuantity(loadCart(), button.dataset.product, button.dataset.package, (row?.item.quantity ?? 1) - 1));
      render();
    }));
    root.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', () => {
      saveCart(removeItem(loadCart(), button.dataset.product, button.dataset.package));
      render();
    }));
    root.querySelector('#software-checkout').addEventListener('submit', async event => {
      event.preventDefault();
      const error = root.querySelector('#software-error');
      error.textContent = '';
      const email = event.currentTarget.elements.email.value.trim();
      const button = root.querySelector('#software-pay');
      button.disabled = true;
      button.textContent = 'Starting secure payment…';
      try {
        const cart = loadCart();
        const response = await fetch('/api/software/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, items: cart.map(({ productId, categoryId, packageId, quantity }) =>
            ({ productId, categoryId, packageId, quantity })) })
        });
        const payment = await response.json().catch(() => ({}));
        if (!response.ok || !payment.paymentUrl) throw new Error(payment.error || 'Unable to start payment. Please try again.');
        pendingOrder = {
          ...createOrder({ items: cart, catalog, email, id: payment.id, paymentStatus: 'payment_pending' }),
          paymentToken: payment.token,
          paymentUrl: payment.paymentUrl,
          expiresAt: payment.expiresAt ?? null,
          simulated: false
        };
        saveOrder(pendingOrder);
        saveCart(clearCart());
        updateCartBadge();
        render();
      } catch (exception) {
        error.textContent = exception.message;
        button.disabled = false;
        button.textContent = 'Complete Checkout';
      }
    });
  }

  render();
}

function orderPage() {
  const root = document.getElementById('order-root');
  if (!root) return;
  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  const tokenParam = params.get('token');
  const orders = loadOrders();
  let order = orders.find(candidate => candidate.id === id);
  if (!order) {
    root.innerHTML = `<div class="sw-empty"><h2>Order not found</h2><p>This order reference is not stored in this browser. Orders stay on the device that created them, so keep the private order link.</p><a class="sw-button" href="/software">Back to Software Catalog</a></div>`;
    return;
  }
  if (tokenParam && !order.paymentToken) {
    order = { ...order, paymentToken: tokenParam };
    saveOrder(order);
  }
  let payTimer;
  let announced = false;

  async function checkPayment() {
    if (!order.paymentToken || order.paymentStatus !== 'payment_pending') return;
    const note = root.querySelector('#sw-payment-note');
    try {
      const response = await fetch(`/api/software/orders/${encodeURIComponent(order.paymentToken)}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Payment status is temporarily unavailable.');
      if (data.status === 'payment_confirmed') {
        clearInterval(payTimer);
        order = confirmPayment(order);
        saveOrder(order);
        render();
        if (!announced) {
          announced = true;
          openDialog({
            title: 'Payment Successful!',
            body: 'Your order has been received successfully. We are processing your software purchase. Please keep an eye on your email for updates and delivery information.',
            actions: [{ label: 'View order status', quiet: true }]
          });
        }
      } else if (data.status === 'failed') {
        clearInterval(payTimer);
        order = { ...order, paymentStatus: 'failed', updatedAt: Date.now() };
        saveOrder(order);
        render();
      } else if (note) {
        note.textContent = 'Waiting for OxaPay confirmation. If you just paid, allow a few moments.';
      }
    } catch (error) {
      if (note) note.textContent = error.message;
    }
  }

  function render() {
    clearInterval(payTimer);
    const paid = order.paymentStatus === 'confirmed';
    const pending = order.paymentStatus === 'payment_pending';
    const failed = order.paymentStatus === 'failed';
    const currentIndex = FULFILMENT_SEQUENCE.indexOf(order.procurementStatus);
    const delivered = order.procurementStatus === 'delivered';
    const email = loadEmails().find(event => event.orderId === order.id);
  const providerNote = 'Payment verified with OxaPay.';
    root.innerHTML = `
      <div class="sw-order-card">
        <p class="sw-eyebrow">Software order</p>
        <h2 style="font-family:var(--font-exo-2),sans-serif;font-size:30px;font-weight:700;color:#f8fafc">${delivered ? 'Your Software Is Ready!' : paid ? 'Order received' : failed ? 'Payment not completed' : 'Payment pending'}</h2>
        <p class="sw-lede" style="font-size:15px;margin-top:12px">${delivered
          ? 'Your purchase has been successfully completed. Please check your email for your software licence details and activation instructions.'
          : paid
            ? 'Your order has been received successfully. We are processing your software purchase. Keep this page for status updates.'
            : failed
              ? 'OxaPay did not confirm this payment. Start a new checkout if you were charged in error, or contact support with your order reference.'
              : 'Your order is saved. Complete payment on the secure OxaPay page to start procurement.'}</p>
        <div class="sw-order-meta">
          <span>Order reference <strong>${escape(order.id)}</strong></span>
          <span>Customer reference <strong>${escape(order.customerReference)}</strong></span>
          <span>Email <strong>${escape(order.email)}</strong></span>
          <span>Created <strong>${escape(dateLabel(order.createdAt))}</strong></span>
          <span>Payment <strong>${escape(STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus)}</strong></span>
          <span>Total <strong>${money(order.subtotalCents)}</strong></span>
        </div>
      </div>
      ${pending ? `<div class="sw-order-card">
        <h2>Complete payment <span class="sw-status-pill">Payment Pending</span></h2>
        <p>Total due: <strong>${money(order.subtotalCents)}</strong>. Pay on the secure OxaPay page, then return to this page — the status updates automatically.</p>
        <div class="sw-actions-row">
          <a class="sw-button" href="${escape(order.paymentUrl ?? '')}" target="_blank" rel="noopener">Open OxaPay payment page</a>
          <button class="sw-button sw-button-quiet" type="button" id="sw-check-payment">Check payment status</button>
        </div>
        <p class="sw-checkout-hint" id="sw-payment-note" role="status" aria-live="polite">Waiting for OxaPay confirmation.</p>
      </div>` : ''}
      <div class="sw-order-card">
        <h2>Fulfilment status <span class="sw-status-pill">${escape(STATUS_LABELS[order.procurementStatus] ?? order.procurementStatus)}</span></h2>
        <div class="sw-timeline">
          <div class="sw-step" data-done="${paid}"><span class="sw-dot">${paid ? '✓' : '1'}</span><div><h3>Payment Confirmed</h3><p>${paid ? escape(providerNote) : 'Awaiting confirmation from OxaPay.'}</p></div></div>
          ${FULFILMENT_SEQUENCE.map((step, index) => `<div class="sw-step" data-done="${index < currentIndex}" data-current="${index === currentIndex}"><span class="sw-dot">${index < currentIndex ? '✓' : index + 2}</span><div><h3>${escape(STATUS_LABELS[step])}</h3><p>${escape(stepDescription(step))}</p></div></div>`).join('')}
        </div>
        ${order.licenceReference ? `<p class="sw-checkout-hint">Licence reference: <code>${escape(order.licenceReference)}</code></p>` : ''}
        ${paid ? `<div class="sw-actions-row"><a class="sw-button sw-button-quiet" href="/software">Continue browsing</a></div>` : `<p class="sw-checkout-hint">Procurement begins after OxaPay confirms payment.</p>`}
      </div>
      <div class="sw-order-card">
        <h2>Items</h2>
        ${order.items.map(item => `<div class="sw-cart-item" style="margin-top:10px">
          <div><h3>${escape(item.productName)} — ${escape(item.packageName)}</h3><p>${escape(item.categoryName)} · ${escape(item.licence.edition)} · ${item.licence.seats} seat(s) · ${item.licence.termMonths} months</p></div>
          <div class="sw-cart-side"><span class="sw-muted">Qty ${item.quantity}</span><span class="sw-line-total">${money(item.priceCents * item.quantity)}</span></div>
        </div>`).join('')}
      </div>
      ${email ? `<div class="sw-order-card sw-email"><h3>Order contact</h3><p>To: ${escape(email.to)}<br>Subject: ${escape(email.subject)}<br>Sent: ${escape(dateLabel(email.sentAt))}</p><p>${escape(email.body)}</p></div>` : ''}`;
    if (pending) {
      root.querySelector('#sw-check-payment')?.addEventListener('click', checkPayment);
      payTimer = setInterval(checkPayment, 6000);
    }
  }

  render();
}

function stepDescription(step) {
  return {
    awaiting_procurement: 'Order accepted and queued for supplier procurement.',
    procurement_processing: 'Supplier order is being processed.',
    licence_provisioning: 'Licence entitlement is being provisioned for the selected seats and term.',
    ready_for_delivery: 'Licence is ready and the delivery message is being prepared.',
    delivered: 'Procurement is complete. Licence details are available in your order contact.'
  }[step] ?? '';
}

setupChrome();
const page = document.body.dataset.swPage;
if (page === 'product') productPage();
else if (page === 'cart') cartPage();
else if (page === 'order') orderPage();
