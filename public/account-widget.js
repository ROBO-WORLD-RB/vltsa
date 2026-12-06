(function () {
  if (window.__vltAccountWidget) return;
  window.__vltAccountWidget = true;

  const money = c => '$' + ((c || 0) / 100).toFixed(2);

  async function api(path, opts = {}) {
    try {
      const r = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...opts });
      const body = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, body };
    } catch { return { ok: false, status: 0, body: {} }; }
  }

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else n.setAttribute(k, v);
    }
    for (const k of kids) n.append(k?.nodeType ? k : document.createTextNode(k ?? ''));
    return n;
  }

  function buildFab(user) {
    const initial = (user?.email || '?').charAt(0).toUpperCase();
    const fab = el('button', { id: 'vlt-acc-fab', type: 'button', 'aria-label': 'Open account' },
      el('span', { class: 'avatar' }, initial),
      user ? el('span', { class: 'bal' }, money(user.balanceCents)) : el('span', { class: 'label' }, 'Sign in')
    );
    fab.addEventListener('click', () => user ? openSide(user) : (location.href = '/account/signin'));
    return fab;
  }

  function buildSide(user) {
    const overlay = el('div', { id: 'vlt-acc-overlay' });
    overlay.addEventListener('click', closeSide);
    const side = el('aside', { id: 'vlt-acc-side', 'aria-hidden': 'true' },
      el('div', { class: 'head' },
        el('a', { class: 'brand', href: '/' },
          el('span', { class: 'gold' }, 'Vlt'), el('span', {}, 'store')
        ),
        el('button', { class: 'close-btn', type: 'button', 'aria-label': 'Close' }, '×')
      ),
      el('div', { class: 'card' },
        el('p', { class: 'label-sm' }, 'Available balance'),
        el('p', { class: 'bal-big', id: 'vlt-side-bal' }, money(user.balanceCents)),
        el('p', { class: 'email' }, user.email)
      ),
      el('nav', { class: 'menu' },
        el('a', { class: 'primary', href: '/account' }, '＋  Add funds'),
        el('a', { href: '/account?tab=history' }, '⟲  Deposit history'),
        el('a', { href: '/account?tab=profile' }, '👤  Profile'),
        el('div', { class: 'sep' }),
        el('a', { href: '/software' }, '🧩  Software catalog'),
        el('a', { href: '/cart' }, '🛒  Cart'),
        el('div', { class: 'sep' }),
        el('button', { type: 'button', id: 'vlt-side-signout' }, '⎋  Sign out')
      ),
      el('p', { class: 'foot' }, 'Vltstore account')
    );
    side.querySelector('.close-btn').addEventListener('click', closeSide);
    side.querySelector('#vlt-side-signout').addEventListener('click', async () => {
      await api('/api/auth/signout', { method: 'POST' });
      location.reload();
    });
    document.body.append(overlay, side);
    return side;
  }

  function openSide() {
    document.getElementById('vlt-acc-overlay')?.classList.add('open');
    const s = document.getElementById('vlt-acc-side');
    s?.classList.add('open');
    s?.setAttribute('aria-hidden', 'false');
  }
  function closeSide() {
    document.getElementById('vlt-acc-overlay')?.classList.remove('open');
    const s = document.getElementById('vlt-acc-side');
    s?.classList.remove('open');
    s?.setAttribute('aria-hidden', 'true');
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSide(); });

  function injectNavLinks(user) {
    const label = user ? 'Account (' + money(user.balanceCents) + ')' : 'Sign in';
    const href = user ? '/account' : '/account/signin';
    const cardsLink = () => { const c = document.createElement('a'); c.href = '/cards'; c.textContent = 'Cards'; c.setAttribute('data-vlt-cards', '1'); return c; };
    // Mobile hamburger dropdown
    const mobile = document.getElementById('mobile-menu');
    if (mobile && !mobile.querySelector('[data-vlt-cards]')) mobile.appendChild(cardsLink());
    if (mobile && !mobile.querySelector('[data-vlt-acc]')) {
      const a = document.createElement('a');
      a.href = href; a.textContent = label; a.setAttribute('data-vlt-acc','1');
      a.style.cssText = 'color:#f5b942;font-weight:700';
      mobile.appendChild(a);
    }
    // Desktop nav row (first md:flex group of links)
    const desktop = document.querySelector('nav .hidden.md\\:flex');
    if (desktop && !desktop.querySelector('[data-vlt-cards]')) { const c = cardsLink(); c.className = 'text-gray-300 hover:text-white transition-colors'; desktop.appendChild(c); }
    if (desktop && !desktop.querySelector('[data-vlt-acc]')) {
      const a = document.createElement('a');
      a.href = href; a.textContent = label; a.setAttribute('data-vlt-acc','1');
      a.className = 'transition-colors';
      a.style.cssText = 'color:#f5b942;font-weight:700;margin-left:auto';
      desktop.appendChild(a);
    }
  }

  async function init() {
    if (location.pathname.startsWith('/account') || location.pathname.startsWith('/admin')) return;
    const { ok, body } = await api('/api/me');
    const user = ok ? body : null;
    injectNavLinks(user);
    // React rehydrates the mobile menu, wiping appended links. Reinject on DOM change.
    new MutationObserver(() => injectNavLinks(user)).observe(document.body, { childList: true, subtree: true });
    document.body.append(buildFab(user));
    if (user) buildSide(user);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
