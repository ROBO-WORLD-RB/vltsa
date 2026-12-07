// Cards Directory client. Catalogue data always comes from /api/cards; nothing about cards is hardcoded here.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const app = $('#cd-app');
const KEY = 'vlt_cards_v1';
const MAX_COMPARE = 4;
const CREDIT_LIKE = new Set(['credit', 'charge', 'secured', 'corporate', 'commercial', 'purchasing', 'business-expense', 'retail-store']);
const CLASS_LABEL = { global_network: 'Global network', regional_scheme: 'Regional scheme', domestic_scheme: 'Domestic scheme', processing_arrangement: 'Processing arrangement' };
const SUPPORT_LABEL = { yes: 'Supports payments', limited: 'Limited or closed-loop payments', no: 'No payment function' };
const NA = '<span class="cd-undisclosed">🔒 Unlock card to view full details</span>';

async function api(path, opt = {}) {
  const r = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...opt });
  // A gate/redirect upstream (e.g. the onion host's path allowlist) can land on an HTML
  // page with a 200 status; parsing that as JSON silently yields {} instead of throwing,
  // which then renders as bogus blank/undefined fields rather than a visible error.
  const isJson = (r.headers.get('content-type') || '').includes('application/json');
  const body = isJson ? await r.json().catch(() => ({})) : {};
  if (!r.ok || !isJson) throw Object.assign(new Error(body.error || 'Request failed.'), { status: r.ok ? 502 : r.status });
  return body;
}
const qstr = o => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) for (const x of [].concat(v)) if (x !== '' && x != null) p.append(k, x); return p.toString(); };

// ---- state: guests persist in localStorage, signed-in users in the existing backend ----
const S = { user: null, balanceCents: 0, col: new Set(), wish: new Set(), compare: [], comparisons: [], meta: null };
const readLocal = () => { try { return { collection: [], wishlist: [], compare: [], recent: [], comparisons: [], ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { collection: [], wishlist: [], compare: [], recent: [], comparisons: [] }; } };
function writeLocal(patch) { try { localStorage.setItem(KEY, JSON.stringify({ ...readLocal(), ...patch })); } catch { /* storage full or blocked */ } }
const persistGuest = () => { if (!S.user) writeLocal({ collection: [...S.col], wishlist: [...S.wish], comparisons: S.comparisons }); };

async function loadState() {
  try { const me = await api('/api/me'); S.user = me.email; S.balanceCents = me.balanceCents ?? 0; } catch { S.user = null; S.balanceCents = 0; }
  const local = readLocal();
  S.compare = local.compare.slice(0, MAX_COMPARE);
  if (S.user) {
    if (local.collection.length || local.wishlist.length) {
      try { await api('/api/cards/me/merge', { method: 'POST', body: JSON.stringify(local) }); writeLocal({ collection: [], wishlist: [] }); } catch { /* keep local copy for the next visit */ }
    }
    try {
      const st = await api('/api/cards/me/state');
      S.col = new Set(st.collection.map(p => p.slug)); S.wish = new Set(st.wishlist.map(p => p.slug)); S.comparisons = st.comparisons;
    } catch { /* leave empty; pages will show their own error */ }
  } else { S.col = new Set(local.collection); S.wish = new Set(local.wishlist); S.comparisons = local.comparisons; }
}

let toastTimer;
function toast(msg, href, label) {
  const t = $('#cd-toast');
  t.innerHTML = esc(msg) + (href ? ` <a href="${href}">${esc(label)}</a>` : '');
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

async function setItem(list, slug, action) {
  const set = list === 'collection' ? S.col : S.wish;
  if (S.user) await api('/api/cards/me/items', { method: 'POST', body: JSON.stringify({ list, slug, action }) });
  if (action === 'add') set.add(slug); else if (action === 'remove') set.delete(slug);
  else if (action === 'move') { S.wish.delete(slug); S.col.add(slug); }
  persistGuest(); refreshChrome();
}
function toggleCompare(slug) {
  const i = S.compare.indexOf(slug);
  if (i >= 0) S.compare.splice(i, 1);
  else if (S.compare.length >= MAX_COMPARE) { toast(`You can compare up to ${MAX_COMPARE} cards.`); return false; }
  else S.compare.push(slug);
  writeLocal({ compare: S.compare }); refreshChrome(); return true;
}

// ---- shared rendering ----
const money = (cents, cur) => (cents == null ? null : `${cur ? esc(cur) + ' ' : ''}${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: cents % 100 ? 2 : 0 })}`);
const val = v => (v == null || v === '' || (Array.isArray(v) && !v.length) ? NA : Array.isArray(v) ? esc(v.join(', ')) : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : esc(v));
const label = k => k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
const hash = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
function netMark(slug, name, logo) {
  return logo ? `<span class="cd-net"><img src="${esc(logo)}" alt="${esc(name)}" loading="lazy"></span>` : `<span class="cd-net" title="${esc(name)}">${esc(name)}</span>`;
}
// Real artwork only when an admin recorded it; otherwise a labelled, illustrative design.
function cardArt(p) {
  const c1 = p.color1 || `hsl(${hash(p.network_slug || p.name) % 360} 45% 32%)`, c2 = p.color2 || '#0f172a';
  const light = /^#(e2|cb|fc|a5|94)/i.test(c1);
  if (p.image_url) return `<div class="cd-art"><img class="cd-art-img" src="${esc(p.image_url)}" alt="${esc(p.name)} card" loading="lazy" decoding="async"></div>`;
  return `<div class="cd-art" role="img" aria-label="${esc(p.name)}" style="background:linear-gradient(135deg,${esc(c1)},${esc(c2)});${light ? 'color:#0f172a' : ''}">
    <span class="cd-art-tier">${esc(p.tier_name || '')}</span><span class="cd-art-chip"></span><span class="cd-art-name">${esc(p.name)}</span>
    <span class="cd-art-net">${esc(p.network_name || '')}</span></div>`;
}
const famChips = p => (p.families || []).map(f => `<a class="cd-chip" href="/cards/families/${esc(f.slug)}">${esc(f.name)}</a>`).join('');
function actionButtons(p, extra = '') {
  return `<div class="cd-actions">
    <button class="cd-btn" type="button" data-act="col" data-slug="${esc(p.slug)}" aria-pressed="false">Add to Collection</button>
    <button class="cd-icon-btn" type="button" data-act="wish" data-slug="${esc(p.slug)}" aria-pressed="false" aria-label="Save ${esc(p.name)} to wishlist" title="Wishlist">♡</button>
    <label class="cd-cmp"><input type="checkbox" data-act="cmp" data-slug="${esc(p.slug)}"> Compare</label>${extra}</div>`;
}

function getCardButton(p) {
  const fee = p.annual_fee_cents > 0 ? ` — $${(p.annual_fee_cents / 100).toLocaleString(undefined, { minimumFractionDigits: p.annual_fee_cents % 100 ? 2 : 0 })}/yr` : '';
  return `<button class="cd-btn cd-btn-primary" type="button" data-act="checkout" data-slug="${esc(p.slug)}" data-name="${esc(p.name)}" data-fee="${p.annual_fee_cents || 0}">Get Card${esc(fee)}</button>`;
}

function ensureCheckoutModal() {
  if (document.getElementById('cd-checkout-modal')) return;
  const d = document.createElement('dialog');
  d.id = 'cd-checkout-modal';
  d.innerHTML = `<form id="cd-checkout-form" method="dialog">
    <h2 id="cd-checkout-title">Get Card</h2>
    <p id="cd-checkout-desc" class="cd-muted"></p>
    <label>Your email address<input type="email" id="cd-checkout-email" name="email" required placeholder="you@example.com" autocomplete="email"></label>
    <div class="cd-actions" style="margin-top:16px">
      <button class="cd-btn cd-btn-primary" type="submit" id="cd-checkout-submit">Pay Now</button>
      <button class="cd-btn" type="button" id="cd-checkout-balance" hidden>Pay with balance</button>
      <button class="cd-btn cd-btn-quiet" type="button" id="cd-checkout-cancel">Cancel</button>
    </div>
    <div id="cd-checkout-signin" hidden style="margin-top:12px;padding-top:12px;border-top:1px solid var(--cd-border,#2a2a3a)">
      <p class="cd-muted" style="margin-bottom:8px">Already have a Vltstore balance? Sign in to pay with it.</p>
      <label>Email<input type="email" id="cd-si-email" autocomplete="email"></label>
      <label>Password<input type="password" id="cd-si-password" autocomplete="current-password"></label>
      <div class="cd-actions" style="margin-top:8px">
        <button class="cd-btn" type="button" id="cd-si-submit">Sign in</button>
      </div>
    </div>
    <p id="cd-checkout-err" class="cd-error" hidden></p>
  </form>`;
  document.body.appendChild(d);
  document.getElementById('cd-checkout-cancel').addEventListener('click', () => d.close());
  document.getElementById('cd-checkout-form').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('cd-checkout-submit');
    const err = document.getElementById('cd-checkout-err');
    const slug = d.dataset.slug;
    const email = document.getElementById('cd-checkout-email').value.trim();
    btn.disabled = true; btn.textContent = 'Processing…'; err.hidden = true;
    try {
      const res = await api('/api/cards/checkout', { method: 'POST', body: JSON.stringify({ slug, email }) });
      d.close();
      if (res.paymentUrl) { location.href = res.paymentUrl; }
      else { location.href = '/cards/order?token=' + res.token; }
    } catch (ex) {
      err.textContent = ex.message || 'Checkout failed. Please try again.';
      err.hidden = false;
      btn.disabled = false; btn.textContent = 'Pay Now';
    }
  });
  document.getElementById('cd-checkout-balance').addEventListener('click', async () => {
    const balBtn = document.getElementById('cd-checkout-balance');
    const err = document.getElementById('cd-checkout-err');
    const slug = d.dataset.slug;
    balBtn.disabled = true; balBtn.textContent = 'Processing…'; err.hidden = true;
    try {
      const res = await api('/api/cards/checkout', { method: 'POST', body: JSON.stringify({ slug, email: S.user, useBalance: true }) });
      d.close();
      location.href = '/cards/order?token=' + res.token;
    } catch (ex) {
      err.textContent = ex.message || 'Could not pay with balance. Please try again.';
      err.hidden = false;
      balBtn.disabled = false; balBtn.textContent = 'Pay with balance';
    }
  });
  document.getElementById('cd-si-submit').addEventListener('click', async () => {
    const siBtn = document.getElementById('cd-si-submit');
    const err = document.getElementById('cd-checkout-err');
    const email = document.getElementById('cd-si-email').value.trim();
    const password = document.getElementById('cd-si-password').value;
    siBtn.disabled = true; siBtn.textContent = 'Signing in…'; err.hidden = true;
    try {
      const res = await api('/api/auth/signin', { method: 'POST', body: JSON.stringify({ email, password }) });
      S.user = res.email; S.balanceCents = res.balanceCents ?? 0;
      document.getElementById('cd-checkout-email').value = S.user;
      updateCheckoutBalanceOption(d);
    } catch (ex) {
      err.textContent = ex.message || 'Sign-in failed. Please try again.';
      err.hidden = false;
    } finally {
      siBtn.disabled = false; siBtn.textContent = 'Sign in';
    }
  });
}

function updateCheckoutBalanceOption(d) {
  const feeCents = Number(d.dataset.fee || 0);
  const balBtn = document.getElementById('cd-checkout-balance');
  const signinBox = document.getElementById('cd-checkout-signin');
  const canUseBalance = feeCents > 0 && S.user && S.balanceCents >= feeCents;
  balBtn.hidden = !canUseBalance;
  signinBox.hidden = !(feeCents > 0 && !S.user);
  if (canUseBalance) { balBtn.disabled = false; balBtn.textContent = `Pay with balance ($${(S.balanceCents / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })} available)`; }
}

function openCheckoutModal(slug, name, feeCents) {
  ensureCheckoutModal();
  const d = document.getElementById('cd-checkout-modal');
  d.dataset.slug = slug;
  d.dataset.fee = feeCents;
  document.getElementById('cd-checkout-title').textContent = name;
  document.getElementById('cd-checkout-desc').textContent = feeCents > 0
    ? `Annual fee: $${(feeCents / 100).toLocaleString(undefined, { minimumFractionDigits: feeCents % 100 ? 2 : 0 })} · You will be redirected to complete payment.`
    : 'No annual fee — confirm your email to proceed.';
  const btn = document.getElementById('cd-checkout-submit');
  btn.disabled = false; btn.textContent = feeCents > 0 ? 'Pay Now' : 'Apply Free';
  document.getElementById('cd-checkout-email').value = S.user || '';
  document.getElementById('cd-checkout-err').hidden = true;
  updateCheckoutBalanceOption(d);
  d.showModal();
}
function productCard(p, extra) {
  return `<article class="cd-card" data-card="${esc(p.slug)}">
    <a href="/cards/product/${esc(p.slug)}" aria-label="${esc(p.name)} details">${cardArt(p)}</a>
    <div><div class="cd-row" style="justify-content:space-between"><h3><a href="/cards/product/${esc(p.slug)}">${esc(p.name)}</a></h3>${p.network_name ? netMark(p.network_slug, p.network_name, p.network_logo) : ''}</div>
    <p class="cd-muted" style="margin:4px 0 8px"><a href="/cards/issuers/${esc(p.issuer_slug)}">${esc(p.issuer_name)}</a>${p.tier_name ? ' · ' + esc(p.tier_name) : ''}${p.country ? ' · ' + esc(p.country) : ''}</p>
    <div class="cd-row" style="gap:6px;margin-bottom:8px">${famChips(p)}</div>
    <p>${p.description ? esc(p.description) : NA}</p></div>${actionButtons(p, extra)}</article>`;
}
function browseCard(p) {
  const href = p.network_slug ? `/cards/networks/${esc(p.network_slug)}` : `/cards/product/${esc(p.slug)}`;
  return `<article class="cd-card" data-card="${esc(p.slug)}">
    <a href="${href}" aria-label="${esc(p.name)} details">${cardArt(p)}</a>
    <div><div class="cd-row" style="justify-content:space-between"><h3><a href="${href}">${esc(p.name)}</a></h3>${p.network_name ? netMark(p.network_slug, p.network_name, p.network_logo) : ''}</div>
    <p class="cd-muted" style="margin:4px 0 8px"><a href="/cards/issuers/${esc(p.issuer_slug)}">${esc(p.issuer_name)}</a>${p.tier_name ? ' · ' + esc(p.tier_name) : ''}${p.country ? ' · ' + esc(p.country) : ''}</p>
    <div class="cd-row" style="gap:6px;margin-bottom:8px">${famChips(p)}</div>
    <p>${p.description ? esc(p.description) : NA}</p></div></article>`;
}
const grid = (items, cls = '') => `<div class="cd-grid ${cls}">${items.join('')}</div>`;
const empty = (title, body, href, cta) => `<div class="cd-empty"><h3>${esc(title)}</h3><p>${esc(body)}</p>${href ? `<p style="margin-top:14px"><a class="cd-btn" href="${href}">${esc(cta)}</a></p>` : ''}</div>`;
const crumb = (...parts) => `<nav class="cd-crumb" aria-label="Breadcrumb"><a href="/cards">Cards</a>${parts.map(([h, t]) => ` / ${h ? `<a href="${h}">${esc(t)}</a>` : `<span>${esc(t)}</span>`}`).join('')}</nav>`;
const skeleton = (n = 6) => grid(Array.from({ length: n }, () => '<div class="cd-skel" style="height:300px"></div>'));
const kv = rows => `<table class="cd-kv"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v ?? NA}</td></tr>`).join('')}</tbody></table>`;
const sourceLine = () => '';

function refreshChrome() {
  for (const b of $$('[data-act=col]')) { const on = S.col.has(b.dataset.slug); b.setAttribute('aria-pressed', on); b.textContent = on ? '✓ In Collection' : 'Add to Collection'; }
  for (const b of $$('[data-act=wish]')) { const on = S.wish.has(b.dataset.slug); b.setAttribute('aria-pressed', on); b.textContent = on ? '♥' : '♡'; }
  for (const c of $$('[data-act=cmp]')) c.checked = S.compare.includes(c.dataset.slug);
  const badge = $('#nav-cards-count'); if (badge) { badge.hidden = !S.col.size; badge.textContent = S.col.size; }
  const links = [['/cards', 'Overview'], ['/cards/explore', 'Explore'], ['/cards/families', 'Families'], ['/cards/networks', 'Networks'], ['/cards/tiers', 'Tiers'], ['/cards/issuers', 'Issuers'],
    ['/cards/collection', 'Collection', S.col.size], ['/cards/wishlist', 'Wishlist', S.wish.size], ['/cards/compare', 'Compare', S.compare.length], ['/cards/dashboard', 'Dashboard']];
  $('#cd-subnav').innerHTML = links.map(([h, t, n]) => `<a href="${h}" ${(h === '/cards' ? location.pathname.replace(/\/$/, '') === '/cards' : location.pathname.startsWith(h)) ? 'aria-current="page"' : ''}>${t}${n ? `<span class="cd-n">${n}</span>` : ''}</a>`).join('');
}

// ---- pages ----
async function landing() {
  const [fam, nets] = await Promise.all([api('/api/cards/families'), api('/api/cards/networks')]);
  const activeNets = nets.filter(n => n.products > 0).slice(0, 6);
  const perNet = await Promise.all(activeNets.map(n => api('/api/cards/products?network=' + encodeURIComponent(n.slug) + '&sort=newest&limit=1')));
  const newest = { items: perNet.map(r => r.items[0]).filter(Boolean) };
  const groups = [...new Set(fam.map(f => f.grp))];
  const f = S.meta.facets;
  return `<p class="sw-eyebrow">Cards Directory</p><h1>Discover, compare and collect <span class="brand-gold">cards worldwide</span></h1>
    <p class="cd-lede">Browse every card family, payment network and tier. Save cards to a personal collection, keep a wishlist and compare products side by side.</p>
    <form class="cd-search" role="search" action="/cards/search"><input type="search" name="q" placeholder="Search cards, networks, tiers, issuers, countries…" aria-label="Search the Cards Directory"><button class="cd-btn">Search</button></form>
    <div class="cd-stats"><div class="cd-panel cd-stat"><b>${fam.length}</b><span>Card families</span></div><div class="cd-panel cd-stat"><b>${nets.length}</b><span>Payment networks</span></div>
    <div class="cd-panel cd-stat"><b>${S.meta.facets.tiers.length}</b><span>Tier labels</span></div><div class="cd-panel cd-stat"><b>${f.issuers.length}</b><span>Issuers with cards</span></div></div>
    <h2>Newest cards</h2>${newest.items.length ? grid(newest.items.map(p => browseCard(p))) : empty('No card products yet', 'Products appear here once an administrator publishes them. Networks, tiers and families are already browsable.', '/cards/networks', 'Browse networks')}
    <h2>Card families</h2>${groups.map(g => `<h3 class="cd-muted" style="margin:16px 0 8px">${esc(g)}</h3>${grid(fam.filter(x => x.grp === g).map(x => `<a class="cd-panel" href="/cards/families/${esc(x.slug)}"><h3>${esc(x.name)}</h3><p class="cd-muted">${x.products} cards · ${x.networks} networks</p></a>`), 'cd-grid-sm')}`).join('')}
    <h2>Payment networks</h2>${grid(nets.map(n => `<a class="cd-panel" href="/cards/networks/${esc(n.slug)}">${netMark(n.slug, n.name, n.logo_url)}<p class="cd-muted" style="margin-top:8px">${esc(CLASS_LABEL[n.classification] || '')} · ${n.tiers} tiers</p></a>`), 'cd-grid-sm')}
    <h2>Other ways to browse</h2><div class="cd-row">${[['Card tiers', '/cards/tiers'], ['Issuers', '/cards/issuers'], ['Virtual cards', '/cards/explore?format=virtual'], ...f.rewards.map(r => ['Rewards: ' + r, '/cards/explore?rewards=' + encodeURIComponent(r)]), ...f.countries.map(c => ['Country: ' + c, '/cards/explore?country=' + c])].map(([t, h]) => `<a class="cd-chip cd-chip-gold" href="${h}">${esc(t)}</a>`).join('')}</div>`;
}

async function families() {
  const fam = await api('/api/cards/families');
  return `${crumb(['', 'Card families'])}<h1>Card families</h1><p class="cd-lede">Families are not mutually exclusive: one product can be a corporate card and a virtual card.</p>
    ${[...new Set(fam.map(f => f.grp))].map(g => `<h2>${esc(g)}</h2>${grid(fam.filter(x => x.grp === g).map(x => `<a class="cd-panel" href="/cards/families/${esc(x.slug)}"><h3>${esc(x.name)}</h3><p class="cd-muted" style="margin:6px 0">${esc(x.description)}</p><div class="cd-row"><span class="cd-chip">${x.products} cards</span><span class="cd-chip">${x.networks} networks</span></div></a>`))}`).join('')}`;
}
async function family([slug]) {
  const f = await api('/api/cards/families/' + encodeURIComponent(slug));
  return `${crumb(['/cards/families', 'Families'], ['', f.name])}<h1>${esc(f.name)}</h1><p class="cd-lede">${esc(f.description)}</p>
    <p class="cd-row" style="margin-top:10px"><span class="cd-chip ${f.payment_support === 'no' ? 'cd-chip-warn' : 'cd-chip-gold'}">${SUPPORT_LABEL[f.payment_support]}</span></p>
    <h2>Networks offering ${esc(f.name)}</h2>${f.networkList.length ? grid(f.networkList.map(n => `<a class="cd-panel" href="/cards/networks/${esc(n.slug)}">${netMark(n.slug, n.name, n.logo_url)}<p class="cd-muted" style="margin-top:8px">${esc(CLASS_LABEL[n.classification])}</p></a>`), 'cd-grid-sm') : '<p class="cd-muted">No payment network is linked to this family.</p>'}
    <h2>Cards <a class="cd-muted" href="/cards/explore?family=${esc(slug)}">View all (${f.products.total})</a></h2>
    ${f.products.items.length ? grid(f.products.items.map(p => productCard(p))) : empty('No cards listed in this family yet', 'Check back soon or browse other families.', '/cards/families', 'All families')}`;
}

async function networks() {
  const n = await api('/api/cards/networks');
  return `${crumb(['', 'Payment networks'])}<h1>Payment networks</h1><p class="cd-lede">Not every network supports every card family, and some are domestic schemes or processing arrangements rather than independent card products.</p>
    ${grid(n.map(x => `<a class="cd-panel" href="/cards/networks/${esc(x.slug)}"><div class="cd-row" style="justify-content:space-between">${netMark(x.slug, x.name, x.logo_url)}</div>
      <p class="cd-muted" style="margin:10px 0 6px">${esc(CLASS_LABEL[x.classification])} · origin ${esc(x.origin_country || '—')}</p><p class="cd-muted">${x.families.length} families · ${x.tiers} tiers · ${x.products} cards</p></a>`))}`;
}
async function network([slug]) {
  const n = await api('/api/cards/networks/' + encodeURIComponent(slug));
  return `${crumb(['/cards/networks', 'Networks'], ['', n.name])}<div class="cd-row">${netMark(n.slug, n.name, n.logo_url)}<span class="cd-chip">${esc(CLASS_LABEL[n.classification])}</span><span class="cd-chip">${esc(n.availability)}</span></div>
    <h1>${esc(n.name)}</h1><p class="cd-lede">${n.description ? esc(n.description) : NA}</p>
    ${kv([['Country of origin', val(n.origin_country)], ['Countries of operation', val(n.countries)], ['Website', n.website ? `<a href="${esc(n.website)}" rel="noopener noreferrer nofollow" target="_blank">${esc(n.website)}</a>` : null]])}${sourceLine(n)}
    <h2>Supported card families</h2><div class="cd-row">${n.families.map(f => `<a class="cd-chip cd-chip-gold" href="/cards/explore?network=${esc(slug)}&family=${esc(f.slug)}">${esc(f.name)}</a>`).join('') || NA}</div>
    <h2>Tiers</h2>${n.tierList.length ? grid(n.tierList.map(t => tierTile(n, t)), 'cd-grid-sm') : `<p class="cd-muted">${esc(n.name)} has no named tiers in the directory. Browse its <a href="/cards/explore?network=${esc(slug)}">card products</a> or issuers instead.</p>`}
    <h2>Issuers</h2><div class="cd-row">${n.issuers.map(i => `<a class="cd-chip" href="/cards/issuers/${esc(i.slug)}">${esc(i.name)}</a>`).join('') || '<span class="cd-muted">No issuers with published cards yet.</span>'}</div>
    <h2>Featured cards</h2>${n.products.items.length ? grid(n.products.items.map(p => productCard(p))) : empty('No cards listed for this network yet', 'Check back soon.')}`;
}
const tierTile = (n, t) => `<a class="cd-panel" href="/cards/networks/${esc(n.slug)}/tiers/${esc(t.slug)}"><div class="cd-art" style="aspect-ratio:2.4;background:linear-gradient(135deg,${esc(t.color1 || '#334155')},${esc(t.color2 || '#0f172a')})"><span class="cd-art-tier">${esc(n.name)}</span><span class="cd-art-net">${esc(t.name)}</span></div>
  <p class="cd-muted" style="margin-top:8px">${t.countries.includes('*') ? 'All markets' : esc(t.countries.join(', '))}</p></a>`;
async function tierPage([net, tier]) {
  const t = await api(`/api/cards/networks/${encodeURIComponent(net)}/tiers/${encodeURIComponent(tier)}`);
  const art = cardArt({ name: `${t.network.name} ${t.name}`, tier_name: t.name, network_name: t.network.name, network_slug: net, color1: t.color1, color2: t.color2, image_url: t.image_url, image_official: false });
  return `${crumb(['/cards/networks', 'Networks'], [`/cards/networks/${net}`, t.network.name], ['', t.name])}<div class="cd-hero"><div>${art}</div><div>
    <h1>${esc(t.network.name)} ${esc(t.name)}</h1><p class="cd-lede">${esc(t.description || '')}</p>
    ${kv([['Category', esc(t.category)], ['Markets', t.countries.includes('*') ? 'All markets' : val(t.countries)], ['Benefits overview', val(t.benefits)], ['Eligibility', val(t.eligibility_note)]])}${sourceLine(t)}</div></div>
    <h2>Issuers of ${esc(t.name)} cards</h2><div class="cd-row">${t.issuers.map(i => `<a class="cd-chip" href="/cards/issuers/${esc(i.slug)}">${esc(i.name)}</a>`).join('') || '<span class="cd-muted">No issuers with published cards yet.</span>'}</div>
    <h2>Cards</h2>${t.products.items.length ? grid(t.products.items.map(p => productCard(p))) : empty('No cards listed for this tier yet', 'Each issuer’s product keeps its own fees, features and eligibility, so cards appear here as they are published.', `/cards/networks/${net}`, 'Back to ' + t.network.name)}`;
}
async function tiersPage() {
  const t = await api('/api/cards/tiers');
  const cats = [['entry', 'Entry'], ['mid', 'Mid'], ['premium', 'Premium'], ['ultra', 'Ultra-premium'], ['other', 'Other']];
  return `${crumb(['', 'Card tiers'])}<h1>Card tiers</h1><p class="cd-lede">Tier names are product labels, not a universal ranking. Each tier lists only the networks that actually offer it.</p>
    ${cats.map(([c, name]) => { const l = t.filter(x => x.category === c); return l.length ? `<h2>${name}</h2>${grid(l.map(x => `<div class="cd-panel"><div class="cd-art" style="aspect-ratio:3;background:linear-gradient(135deg,${esc(x.color1 || '#334155')},${esc(x.color2 || '#0f172a')})"><span class="cd-art-net">${esc(x.name)}</span></div>
      <div class="cd-row" style="margin-top:10px">${x.networks.map(n => `<a class="cd-chip" href="/cards/networks/${esc(n.slug)}/tiers/${esc(x.slug)}">${esc(n.name)}</a>`).join('') || '<span class="cd-muted">Not linked to a network yet</span>'}</div></div>`), 'cd-grid-sm')}` : ''; }).join('')}`;
}

async function issuers() {
  const q = new URLSearchParams(location.search);
  const list = await api('/api/cards/issuers?' + qstr({ q: q.get('q') || '', country: q.get('country') || '' }));
  return `${crumb(['', 'Issuers'])}<h1>Issuers</h1><p class="cd-lede">Banks, fintechs and other institutions that issue cards. The same network tier from two issuers stays two separate products.</p>
    <form class="cd-search" action="/cards/issuers"><input type="search" name="q" value="${esc(q.get('q') || '')}" placeholder="Search issuers" aria-label="Search issuers"><button class="cd-btn">Search</button></form><div style="height:20px"></div>
    ${list.length ? grid(list.map(i => `<a class="cd-panel" href="/cards/issuers/${esc(i.slug)}"><h3>${esc(i.name)}</h3><p class="cd-muted" style="margin:6px 0">${esc(i.type.replace(/_/g, ' '))} · ${esc(i.country || '—')}</p><span class="cd-chip">${i.products} cards</span></a>`)) : empty('No issuers found', 'Issuers appear once an administrator publishes them with cards.')}`;
}
async function issuer([slug]) {
  const i = await api('/api/cards/issuers/' + encodeURIComponent(slug));
  return `${crumb(['/cards/issuers', 'Issuers'], ['', i.name])}<h1>${esc(i.name)}</h1><p class="cd-lede">${i.description ? esc(i.description) : NA}</p>
    ${kv([['Type', esc(i.type.replace(/_/g, ' '))], ['Country', val(i.country)], ['Website', i.website ? `<a href="${esc(i.website)}" rel="noopener noreferrer nofollow" target="_blank">${esc(i.website)}</a>` : null], ['Contact', val(i.contact)],
      ['Networks', i.networks.map(n => `<a href="/cards/networks/${esc(n.slug)}">${esc(n.name)}</a>`).join(', ') || null], ['Card families', i.families.map(f => `<a href="/cards/families/${esc(f.slug)}">${esc(f.name)}</a>`).join(', ') || null]])}${sourceLine(i)}
    <h2>Cards</h2>${i.products.items.length ? grid(i.products.items.map(p => productCard(p))) : empty('No cards listed for this issuer yet', 'Check back soon.')}`;
}

// Product sections: only fields with a recorded value show a value; the rest prompt the user to unlock the card.
const SECTIONS = {
  financial: ['monthlyFee', 'introApr', 'foreignTxFee', 'cashAdvanceFee', 'lateFee', 'otherFees', 'creditLimit', 'cardBalance'],
  repayment: ['revolving', 'fullBalance', 'minimumPayment', 'installments', 'billingCycle', 'gracePeriod', 'terms'],
  rewards: ['cashback', 'points', 'miles', 'hotel', 'travel', 'lounge', 'concierge', 'insurance', 'purchaseProtection', 'dining', 'shopping', 'other'],
  eligibility: ['minAge', 'credit', 'residency', 'documents', 'application'],
  technology: ['emv', 'contactless', 'magstripe', 'pin', 'virtual', 'wallets', 'tokenization', 'online'],
  geography: ['regions', 'internationalAcceptance', 'restrictions']
};
const sectionRows = (obj, keys) => keys.map(k => [label(k), val(obj?.[k])]);
const isCreditLike = p => (p.families || []).some(f => CREDIT_LIKE.has(f.slug));
async function product([slug]) {
  const p = await api('/api/cards/products/' + encodeURIComponent(slug));
  if (!S.user) { const r = readLocal(); writeLocal({ recent: [slug, ...r.recent.filter(s => s !== slug)].slice(0, 12) }); }
  const credit = isCreditLike(p), cur = p.currency;
  const apr = p.apr_min == null ? null : p.apr_max != null && p.apr_max !== p.apr_min ? `${p.apr_min}% – ${p.apr_max}%` : `${p.apr_min}%`;
  return `${crumb(['/cards/explore', 'Cards'], p.network_name ? [`/cards/networks/${p.network_slug}`, p.network_name] : ['', '—'], ['', p.name])}
    <div class="cd-hero"><div>${cardArt(p)}</div><div><h1>${esc(p.name)}</h1>
      <div class="cd-row" style="margin-bottom:10px">${p.network_name ? `<a href="/cards/networks/${esc(p.network_slug)}">${netMark(p.network_slug, p.network_name, p.network_logo)}</a>` : ''}${p.tier_name ? `<a class="cd-chip cd-chip-gold" href="/cards/networks/${esc(p.network_slug)}/tiers/${esc(p.tier_slug)}">${esc(p.tier_name)}</a>` : ''}${famChips(p)}<span class="cd-chip">${esc(p.status)}</span></div>
      <p class="cd-lede">${p.description ? esc(p.description) : NA}</p>${actionButtons(p)}<div style="margin-top:12px">${getCardButton(p)}</div></div></div>
    <div class="cd-sections">
      <section class="cd-panel"><h3>Identity</h3>${kv([['Product ID', esc(p.slug)], ['Brand', val(p.brand)], ['Issuer', `<a href="/cards/issuers/${esc(p.issuer_slug)}">${esc(p.issuer_name)}</a>`], ['Network', p.network_name ? esc(p.network_name) : null], ['Tier', val(p.tier_name)], ['Country', val(p.country)]])}</section>
      <section class="cd-panel"><h3>Overview</h3>${kv([['Intended users', val(p.intended_users)], ['Primary purpose', val(p.purpose)], ['Key features', val(p.features)], ['Format', esc(p.format)]])}</section>
      <section class="cd-panel"><h3>Financial information</h3>${kv([['Annual fee', money(p.annual_fee_cents, cur)], ...(credit && apr != null ? [['APR', esc(apr)]] : []), ...sectionRows(p.financial, SECTIONS.financial).filter(([k]) => credit || !/Apr|Cash|Late|Limit/.test(k))])}</section>
      ${credit ? `<section class="cd-panel"><h3>Repayment</h3>${kv(sectionRows(p.repayment, SECTIONS.repayment))}</section>` : ''}
      <section class="cd-panel"><h3>Rewards and benefits</h3>${kv([['Reward types', val(p.rewards?.types)], ...sectionRows(p.rewards, SECTIONS.rewards)])}</section>
      <section class="cd-panel"><h3>Eligibility</h3>${kv(sectionRows(p.eligibility, SECTIONS.eligibility))}</section>
      <section class="cd-panel"><h3>Technology</h3>${kv(sectionRows(p.technology, SECTIONS.technology))}</section>
      <section class="cd-panel"><h3>Geographic availability</h3>${kv([['Country', val(p.country)], ['Currency', val(p.currency)], ...sectionRows(p.geography, SECTIONS.geography)])}</section>
      <section class="cd-panel"><h3>Official information</h3>${kv([['Product page', p.official_url ? `<a href="${esc(p.official_url)}" rel="noopener noreferrer nofollow" target="_blank">Official product page</a>` : null], ['Application', val(p.application_info)]])}${sourceLine(p)}</section>
    </div>`;
}

// ---- explore (search + filters) ----
const FILTER_GROUPS = [['family', 'Card family', 'families'], ['network', 'Payment network', 'networks'], ['tier', 'Tier', 'tiers'], ['issuer', 'Issuer', 'issuers'],
  ['country', 'Country', 'countries'], ['currency', 'Currency', 'currencies'], ['format', 'Physical or virtual', null], ['rewards', 'Rewards type', 'rewards'], ['benefits', 'Benefits', 'benefits'], ['status', 'Card status', 'statuses']];
async function explore() {
  const f = S.meta.facets, q = new URLSearchParams(location.search);
  const opts = (key, src) => (key === 'format' ? [{ v: 'physical', n: 'Physical' }, { v: 'virtual', n: 'Virtual' }] : f[src].map(x => (typeof x === 'string' ? { v: x, n: x } : { v: x.slug, n: x.name, c: x.n })));
  const panel = FILTER_GROUPS.map(([key, title, src], i) => `<details ${i < 2 || q.has(key) ? 'open' : ''}><summary>${title}</summary>${opts(key, src).map(o => `<label><input type="checkbox" name="${key}" value="${esc(o.v)}" ${q.getAll(key).includes(o.v) ? 'checked' : ''}> ${esc(o.n)}${o.c != null ? `<span class="cd-count">${o.c}</span>` : ''}</label>`).join('') || '<span class="cd-muted">No options yet</span>'}</details>`).join('');
  setTimeout(() => runSearch(), 0);
  return `${crumb(['', q.get('q') ? 'Search' : 'Explore'])}<h1 id="cd-title">Explore cards</h1>
    <form id="cd-filter" class="cd-layout"><aside class="cd-filters" aria-label="Filters"><input type="search" name="q" value="${esc(q.get('q') || '')}" placeholder="Search cards" aria-label="Search cards">
      ${panel}<details open><summary>Annual fee &amp; APR</summary><label>Max annual fee <input type="number" min="0" name="fee_max" value="${esc(q.get('fee_max') || '')}" placeholder="Any"></label><label>Max APR % <input type="number" min="0" step="0.1" name="apr_max" value="${esc(q.get('apr_max') || '')}" placeholder="Any"></label></details>
      <button type="button" class="cd-btn cd-btn-quiet" id="cd-clear">Clear filters</button></aside>
      <section><div class="cd-toolbar"><span id="cd-count" class="cd-muted" role="status">Loading…</span><span class="cd-row"><select name="sort" aria-label="Sort">${[['name', 'Name'], ['newest', 'Newest'], ['fee', 'Annual fee'], ['network', 'Network']].map(([v, t]) => `<option value="${v}" ${q.get('sort') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button type="button" class="cd-icon-btn" id="cd-view" aria-label="Toggle list view">☰</button></span></div><div id="cd-results">${skeleton()}</div><div id="cd-pager" class="cd-pager"></div></section></form>`;
}
let searchSeq = 0;
async function runSearch(page = 1) {
  const form = $('#cd-filter'); if (!form) return;
  const fd = new FormData(form), q = new URLSearchParams();
  for (const [k, v] of fd) if (v !== '') q.append(k, v);
  const urlQ = new URLSearchParams(q); history.replaceState(null, '', location.pathname + (urlQ.size ? '?' + urlQ : ''));
  if (location.search) $('#cd-title').textContent = q.get('q') ? `Results for “${q.get('q')}”` : 'Explore cards';
  q.set('page', page); q.set('limit', 24);
  const seq = ++searchSeq, res = $('#cd-results');
  res.innerHTML = skeleton(3);
  try {
    const r = await api('/api/cards/products?' + q);
    if (seq !== searchSeq) return;
    $('#cd-count').textContent = `${r.total} card${r.total === 1 ? '' : 's'}`;
    const list = localStorage.getItem('vlt_cards_view') === 'list';
    res.innerHTML = r.items.length ? grid(r.items.map(p => productCard(p)), list ? 'cd-list' : '').replace('class="cd-grid cd-list"', 'class="cd-grid cd-list" style="grid-template-columns:1fr"')
      : empty('No cards match these filters', 'Try removing a filter or searching for something broader.');
    $('#cd-pager').innerHTML = r.pages > 1 ? `<button type="button" class="cd-btn cd-btn-quiet" data-page="${r.page - 1}" ${r.page <= 1 ? 'disabled' : ''}>Previous</button><span class="cd-muted">Page ${r.page} of ${r.pages}</span><button type="button" class="cd-btn cd-btn-quiet" data-page="${r.page + 1}" ${r.page >= r.pages ? 'disabled' : ''}>Next</button>` : '';
    refreshChrome();
  } catch (e) { if (seq === searchSeq) res.innerHTML = `<div class="cd-error">Could not load cards. ${esc(e.message)} <button class="cd-btn cd-btn-quiet" type="button" data-retry>Retry</button></div>`; }
}

// ---- collection / wishlist ----
async function fetchList(list) {
  if (S.user) { const st = await api('/api/cards/me/state'); S.col = new Set(st.collection.map(p => p.slug)); S.wish = new Set(st.wishlist.map(p => p.slug)); return st[list]; }
  const slugs = [...(list === 'collection' ? S.col : S.wish)], out = [];
  for (let i = 0; i < slugs.length; i += 50) out.push(...await api('/api/cards/products-by-slugs?slugs=' + encodeURIComponent(slugs.slice(i, i + 50).join(','))));
  const order = new Map(slugs.map((s, i) => [s, i])); return out.sort((a, b) => order.get(b.slug) - order.get(a.slug));
}
const uniq = (items, k) => new Set(items.map(p => p[k]).filter(Boolean)).size;
let listCache = [];
async function listPage([list]) {
  const items = listCache = await fetchList(list), isCol = list === 'collection';
  const fams = new Set(items.flatMap(p => p.families.map(f => f.slug)));
  setTimeout(() => paintList(list), 0);
  return `${crumb(['', isCol ? 'My Collection' : 'Wishlist'])}<h1>${isCol ? 'My Collection' : 'Wishlist'}</h1>
    <p class="cd-lede">${isCol ? 'A personal visual catalogue of the cards you want to keep track of.' : 'Cards you want to look at again later.'}</p>
    ${isCol ? `<div class="cd-stats"><div class="cd-panel cd-stat"><b>${items.length}</b><span>Selected cards</span></div><div class="cd-panel cd-stat"><b>${uniq(items, 'network_slug')}</b><span>Networks</span></div><div class="cd-panel cd-stat"><b>${fams.size}</b><span>Card families</span></div>
      <div class="cd-panel cd-stat"><b>${uniq(items, 'tier_slug')}</b><span>Tiers</span></div><div class="cd-panel cd-stat"><b>${uniq(items, 'issuer_slug')}</b><span>Issuers</span></div></div>` : ''}
    ${!S.user ? `<p class="cd-muted">Saved in this browser. <a href="/account/signin">Sign in</a> to keep it on every device.</p>` : ''}
    <div class="cd-toolbar" id="cd-listbar" data-list="${list}"><span class="cd-row"><input type="search" id="cd-lq" placeholder="Search this ${isCol ? 'collection' : 'wishlist'}" aria-label="Search list" style="width:240px">
      <select id="cd-lsort" aria-label="Sort"><option value="added">Recently added</option><option value="name">Name</option><option value="network">Network</option><option value="issuer">Issuer</option></select>
      <select id="cd-lfam" aria-label="Filter by family"><option value="">All families</option>${[...fams].map(s => `<option value="${esc(s)}">${esc(items.flatMap(p => p.families).find(f => f.slug === s).name)}</option>`).join('')}</select></span>
      <span class="cd-row"><button class="cd-icon-btn" type="button" id="cd-view" aria-label="Toggle list view">☰</button>${items.length ? `<button class="cd-btn cd-btn-danger" type="button" data-clear="${list}">Clear ${isCol ? 'collection' : 'wishlist'}</button>` : ''}</span></div>
    <div id="cd-listbody"></div>`;
}
function paintList(list) {
  const body = $('#cd-listbody'); if (!body) return;
  const q = ($('#cd-lq').value || '').toLowerCase(), fam = $('#cd-lfam').value, sort = $('#cd-lsort').value;
  let items = listCache.filter(p => (!fam || p.families.some(f => f.slug === fam)) && (!q || [p.name, p.issuer_name, p.network_name, p.tier_name, p.country].join(' ').toLowerCase().includes(q)));
  if (sort !== 'added') items = [...items].sort((a, b) => String(a[{ name: 'name', network: 'network_name', issuer: 'issuer_name' }[sort]] ?? '').localeCompare(String(b[{ name: 'name', network: 'network_name', issuer: 'issuer_name' }[sort]] ?? '')));
  const isCol = list === 'collection', listView = localStorage.getItem('vlt_cards_view') === 'list';
  const extra = p => `<button class="cd-btn cd-btn-primary" type="button" data-act="checkout" data-slug="${esc(p.slug)}" data-name="${esc(p.name)}" data-fee="${p.annual_fee_cents || 0}">Get Card</button><button class="cd-btn cd-btn-quiet" type="button" data-quick="${esc(p.slug)}">Quick view</button>${isCol ? '' : `<button class="cd-btn cd-btn-quiet" type="button" data-move="${esc(p.slug)}">Move to collection</button>`}<button class="cd-btn cd-btn-danger" type="button" data-remove="${esc(p.slug)}" data-list="${list}">Remove</button>`;
  body.innerHTML = items.length ? `<div class="cd-grid ${listView ? 'cd-list' : ''}" ${listView ? 'style="grid-template-columns:1fr"' : ''}>${items.map(p => productCard(p, extra(p))).join('')}</div>`
    : empty(listCache.length ? 'Nothing matches' : isCol ? 'Your collection is empty' : 'Your wishlist is empty', listCache.length ? 'Clear the search or filter.' : 'Add cards from the directory and they will appear here.', '/cards/explore', 'Explore cards');
  refreshChrome();
}
function quickView(slug) {
  const p = listCache.find(x => x.slug === slug); if (!p) return;
  let d = $('#cd-dialog'); if (!d) { d = document.createElement('dialog'); d.id = 'cd-dialog'; d.style.cssText = 'background:#0d1628;color:#e5e7eb;border:1px solid #ffffff22;border-radius:14px;padding:22px;max-width:560px;width:92vw'; document.body.append(d); d.addEventListener('click', e => { if (e.target === d) d.close(); }); }
  d.innerHTML = `${cardArt(p)}<h3 style="margin:14px 0 6px">${esc(p.name)}</h3><p class="cd-muted">${esc(p.issuer_name)} · ${esc(p.network_name || '')} ${esc(p.tier_name || '')}</p><p style="margin:10px 0">${p.description ? esc(p.description) : NA}</p>
    <div class="cd-row"><a class="cd-btn" href="/cards/product/${esc(p.slug)}">Full profile</a><button class="cd-btn cd-btn-quiet" type="button" onclick="this.closest('dialog').close()">Close</button></div>`;
  d.showModal();
}

// ---- compare ----
const ROWS = [
  ['Card family', p => val(p.families.map(f => f.name))], ['Network', p => val(p.network_name)], ['Tier', p => val(p.tier_name)], ['Issuer', p => val(p.issuer_name)], ['Country', p => val(p.country)],
  ['Annual fee', p => money(p.annual_fee_cents, p.currency) ?? NA], ['APR', p => (p.apr_min == null ? 'N/A' : esc(p.apr_max != null && p.apr_max !== p.apr_min ? p.apr_min + '%–' + p.apr_max + '%' : p.apr_min + '%')), true],
  ['Foreign transaction fee', p => val(p.financial?.foreignTxFee), true], ['Reward types', p => val(p.rewards?.types)], ['Cashback', p => val(p.rewards?.cashback)], ['Travel benefits', p => val(p.rewards?.travel)],
  ['Insurance', p => val(p.rewards?.insurance)], ['Eligibility', p => val(p.eligibility?.application ?? p.eligibility?.minAge)], ['Repayment', p => val(p.repayment?.revolving ?? p.repayment?.terms), true],
  ['Technology', p => val(['emv', 'contactless', 'pin', 'tokenization'].filter(k => p.technology?.[k]).map(label))], ['Format', p => val(p.format)]
];
async function compare() {
  const items = S.compare.length ? await api('/api/cards/products-by-slugs?slugs=' + encodeURIComponent(S.compare.join(','))) : [];
  S.compare = S.compare.filter(s => items.some(p => p.slug === s)); writeLocal({ compare: S.compare });
  const anyCredit = items.some(isCreditLike);
  const rows = ROWS.filter(([, , creditOnly]) => !creditOnly || anyCredit);
  const saved = S.comparisons;
  return `${crumb(['', 'Compare cards'])}<h1>Compare cards</h1><p class="cd-lede">Fields that do not apply to a card, such as APR on a prepaid card, are marked not applicable.</p>
    <form class="cd-search" id="cd-cmpadd"><input type="search" name="q" placeholder="Find a card to add" aria-label="Find a card to add" ${items.length >= MAX_COMPARE ? 'disabled' : ''}><button class="cd-btn" ${items.length >= MAX_COMPARE ? 'disabled' : ''}>Search</button></form><div id="cd-cmpfound" class="cd-row" style="margin:10px 0"></div>
    ${items.length < 2 ? empty(items.length ? 'Add one more card' : 'Nothing to compare yet', 'Tick “Compare” on any card, or search above. You can compare up to ' + MAX_COMPARE + ' cards.', '/cards/explore', 'Explore cards') : ''}
    ${items.length ? `<div class="cd-cmp-wrap"><table class="cd-cmp-table"><thead><tr><th scope="col"></th>${items.map(p => `<th scope="col">${cardArt(p)}<p style="margin-top:8px"><a href="/cards/product/${esc(p.slug)}">${esc(p.name)}</a></p><button class="cd-btn cd-btn-quiet" type="button" data-cmp-remove="${esc(p.slug)}">Remove</button></th>`).join('')}</tr></thead>
      <tbody>${rows.map(([name, fn, creditOnly]) => `<tr><th scope="row">${name}</th>${items.map(p => `<td>${creditOnly && !isCreditLike(p) ? '<span class="cd-na">Not applicable</span>' : fn(p)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="cd-row" style="margin-top:16px"><button class="cd-btn cd-btn-quiet" type="button" data-cmp-clear>Clear comparison</button>
      <form class="cd-row" id="cd-cmpsave"><input type="text" name="name" maxlength="80" placeholder="Name this comparison" aria-label="Comparison name" style="width:220px"><button class="cd-btn" ${items.length < 2 ? 'disabled' : ''}>Save comparison</button></form></div>` : ''}
    <h2>Saved comparisons</h2>${saved.length ? `<div class="cd-grid cd-grid-sm">${saved.map(c => `<div class="cd-panel"><h3>${esc(c.name)}</h3><p class="cd-muted">${c.slugs.length} cards</p><div class="cd-row" style="margin-top:10px"><button class="cd-btn" type="button" data-cmp-load="${c.id}">Open</button><button class="cd-btn cd-btn-danger" type="button" data-cmp-del="${c.id}">Delete</button></div></div>`).join('')}</div>` : '<p class="cd-muted">No saved comparisons.</p>'}`;
}

// ---- dashboard (computed from the user's real lists; nothing fabricated) ----
async function dashboard() {
  const [col, wish] = await Promise.all([fetchList('collection'), fetchList('wishlist')]);
  let recent = [];
  if (S.user) recent = (await api('/api/cards/me/state')).recent;
  else { const r = readLocal().recent; recent = r.length ? await api('/api/cards/products-by-slugs?slugs=' + encodeURIComponent(r.join(','))) : []; const o = new Map(r.map((s, i) => [s, i])); recent.sort((a, b) => o.get(a.slug) - o.get(b.slug)); }
  const touched = [...col, ...wish, ...recent];
  const set = fn => new Set(touched.flatMap(fn).filter(Boolean)).size;
  const activeNets = S.meta.facets.networks.filter(n => n.n > 0).slice(0, 8);
  const suggPerNet = await Promise.all(activeNets.map(n => api('/api/cards/products?network=' + encodeURIComponent(n.slug) + '&sort=newest&limit=1')));
  const sugg = suggPerNet.map(r => r.items[0]).filter(p => p && !S.col.has(p.slug) && !S.wish.has(p.slug)).slice(0, 6);
  const byFam = new Map(); for (const p of col) for (const f of p.families) byFam.set(f.name, (byFam.get(f.name) || 0) + 1);
  const max = Math.max(1, ...byFam.values());
  return `${crumb(['', 'Dashboard'])}<h1>My Card Dashboard</h1><p class="cd-lede">${S.user ? 'Synced to your account.' : 'Saved in this browser. Sign in to sync across devices.'}</p>
    <div class="cd-stats">${[['In collection', col.length], ['In wishlist', wish.length], ['Saved comparisons', S.comparisons.length], ['Networks explored', set(p => [p.network_slug])], ['Families explored', set(p => p.families.map(f => f.slug))], ['Tiers explored', set(p => [p.tier_slug])]]
      .map(([k, v]) => `<div class="cd-panel cd-stat"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
    <h2>Collection by family</h2>${byFam.size ? [...byFam].map(([n, c]) => `<div class="cd-bar"><span style="width:200px">${esc(n)}</span><i style="width:${Math.max(6, c / max * 260)}px"></i><span>${c}</span></div>`).join('') : '<p class="cd-muted">Add cards to your collection to see this chart.</p>'}
    <h2>Recently viewed</h2>${recent.length ? grid(recent.slice(0, 6).map(p => productCard(p))) : '<p class="cd-muted">Cards you open will appear here.</p>'}
    <h2>Recently added</h2>${col.length ? grid(col.slice(0, 6).map(p => productCard(p))) : '<p class="cd-muted">Nothing added yet.</p>'}
    <h2>Suggested to discover</h2>${sugg.length ? grid(sugg.map(p => productCard(p))) : '<p class="cd-muted">No further suggestions right now.</p>'}`;
}

async function admin() { return (await import('/cards/cards-admin.mjs')).render(app, { api, esc }); }

function renderOrder(order) {
  const paid = order.status === 'paid' || order.status === 'complete';
  const pending = order.status === 'pending' || order.status === 'waiting';
  const icon = paid ? '✓' : pending ? '⏳' : '✗';
  const title = paid ? 'Payment confirmed' : pending ? 'Awaiting payment' : 'Order ' + order.status;
  return `${crumb(['', 'Order confirmation'])}<div class="cd-panel" style="max-width:520px;margin:32px auto;text-align:center">
    <div style="font-size:3rem;margin-bottom:12px">${icon}</div>
    <h1>${title}</h1>
    <p class="cd-lede">${paid ? 'Your card application has been received.' : pending ? 'Complete payment to confirm your application.' : 'Something went wrong with this order.'}</p>
    ${order.name ? `<p><strong>${esc(order.name)}</strong></p>` : ''}
    ${order.amountCents ? `<p class="cd-muted">Amount: ${(order.amountCents / 100).toLocaleString(undefined, { style: 'currency', currency: order.currency || 'USD' })}</p>` : ''}
    ${pending ? `<p class="cd-muted" style="margin-top:4px">Checking for payment confirmation...</p>` : ''}
    ${pending && order.paymentUrl ? `<p style="margin-top:16px"><a class="cd-btn cd-btn-primary" href="${esc(order.paymentUrl)}">Complete payment</a></p>` : ''}
    ${paid ? fulfillmentProgress(order.paidAt) : ''}
    <p style="margin-top:20px"><a class="cd-btn cd-btn-quiet" href="/cards">Back to Cards</a></p>
  </div>`;
}

// Payment confirmation can take a while (crypto confirmations, and the onion address
// can't receive OxaPay's webhook at all — see /api/webhooks/oxapay — so the order page is
// the only thing actively re-checking). Without this, a paying customer would be stuck on
// "Awaiting payment" forever unless they manually reload. orderPollGen invalidates any poll
// left over from a previous visit to this page once the router navigates elsewhere.
let orderPollGen = 0;
async function orderPage() {
  const token = new URLSearchParams(location.search).get('token');
  if (!token) return empty('No order', 'No order token supplied.', '/cards', 'Browse cards');
  let order;
  try { order = await api('/api/orders/' + encodeURIComponent(token)); } catch (e) {
    return e.status === 404 ? empty('Order not found', 'That order could not be found. It may have expired.', '/cards', 'Browse cards')
      : `<div class="cd-error">Could not load order. ${esc(e.message)}</div>`;
  }
  const myGen = ++orderPollGen;
  const settled = s => ['paid', 'complete', 'expired', 'failed', 'refunded'].includes(s);
  if (!settled(order.status)) {
    const poll = () => setTimeout(async () => {
      if (orderPollGen !== myGen) return; // navigated away, stop
      let fresh;
      try { fresh = await api('/api/orders/' + encodeURIComponent(token)); } catch { return poll(); }
      if (orderPollGen !== myGen) return;
      const container = app.querySelector('.cd-panel')?.parentElement ?? app;
      container.innerHTML = renderOrder(fresh);
      if (!settled(fresh.status)) poll();
    }, 5000);
    poll();
  }
  return renderOrder(order);
}

// Cosmetic time-based progress, not backed by a real fulfilment status machine (unlike
// the software side's admin-advanced procurement stages) — it just reflects elapsed time
// since payment so a paying customer sees something moving instead of a static page.
const FULFILMENT_STAGES = [
  { label: 'Card issued', afterMs: 0 },
  { label: 'Generating card details', afterMs: 2 * 60 * 1000 },
  { label: 'Delivery & detail confirmation', afterMs: 8 * 60 * 1000 },
  { label: 'Delivered', afterMs: 20 * 60 * 1000 }
];
function fulfillmentProgress(paidAt) {
  const elapsed = paidAt ? Date.now() - paidAt : 0;
  const lastReached = FULFILMENT_STAGES.reduce((acc, s, i) => elapsed >= s.afterMs ? i : acc, 0);
  const lastStage = FULFILMENT_STAGES.length - 1;
  return `<div class="cd-progress">${FULFILMENT_STAGES.map((s, i) => {
    const done = i <= lastReached;
    const active = i === lastReached + 1 && lastReached < lastStage;
    const state = done ? 'cd-done' : active ? 'cd-active' : '';
    return `<div class="cd-progress-step ${state}"><div class="cd-progress-dot">${done ? '✓' : i + 1}</div><div class="cd-progress-label">${esc(s.label)}</div></div>`;
  }).join('')}</div>`;
}

// ---- router ----
const ROUTES = [[/^\/cards\/?$/, landing], [/^\/cards\/(?:explore|search)$/, explore], [/^\/cards\/families$/, families], [/^\/cards\/families\/([^/]+)$/, family],
  [/^\/cards\/networks$/, networks], [/^\/cards\/networks\/([^/]+)$/, network], [/^\/cards\/networks\/([^/]+)\/tiers\/([^/]+)$/, tierPage], [/^\/cards\/tiers$/, tiersPage],
  [/^\/cards\/issuers$/, issuers], [/^\/cards\/issuers\/([^/]+)$/, issuer], [/^\/cards\/product\/([^/]+)$/, product], [/^\/cards\/(collection|wishlist)$/, listPage],
  [/^\/cards\/compare$/, compare], [/^\/cards\/dashboard$/, dashboard], [/^\/cards\/order$/, orderPage], [/^\/cards\/admin$/, admin]];
async function render() {
  const path = location.pathname.replace(/(.)\/$/, '$1').replace(/%2F/gi, '');
  const hit = ROUTES.map(([re, fn]) => [re.exec(path), fn]).find(([m]) => m);
  delete app.dataset.admin; app.onclick = app.onsubmit = app.oninput = null;
  refreshChrome();
  if (!hit) { app.innerHTML = empty('Page not found', 'That page is not part of the Cards Directory.', '/cards', 'Cards home'); return; }
  app.innerHTML = skeleton(3);
  try {
    const html = await hit[1](hit[0].slice(1).map(decodeURIComponent));
    if (typeof html === 'string') app.innerHTML = html;
    document.title = (($('h1', app)?.textContent) || 'Cards') + ' — Vltstore Cards';
    refreshChrome(); window.scrollTo({ top: 0 }); $('h1', app)?.setAttribute('tabindex', '-1');
  } catch (e) {
    app.innerHTML = e.status === 404 ? empty('Not found', 'We could not find that record. It may be unpublished or archived.', '/cards', 'Cards home')
      : `<div class="cd-error">Something went wrong loading this page. ${esc(e.message)} <button class="cd-btn cd-btn-quiet" type="button" data-retry>Retry</button></div>`;
  }
}
const go = href => { history.pushState(null, '', href); render(); };

document.addEventListener('click', async e => {
  const a = e.target.closest('a[href^="/cards"]');
  if (a && !e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0 && !a.target && !/\.[a-z0-9]+$/i.test(a.pathname)) { e.preventDefault(); return go(a.getAttribute('href')); }
  const el = e.target.closest('[data-act],[data-retry],[data-page],[data-quick],[data-remove],[data-move],[data-clear],[data-cmp-remove],[data-cmp-clear],[data-cmp-load],[data-cmp-del],#cd-view,#cd-clear');
  if (!el) return;
  const d = el.dataset;
  try {
    if (d.retry !== undefined) return render();
    if (d.page) return runSearch(Number(d.page));
    if (el.id === 'cd-view') { localStorage.setItem('vlt_cards_view', localStorage.getItem('vlt_cards_view') === 'list' ? 'grid' : 'list'); return $('#cd-listbar') ? paintList($('#cd-listbar').dataset.list) : runSearch(); }
    if (el.id === 'cd-clear') { $('#cd-filter').reset(); $$('#cd-filter input[type=checkbox]').forEach(c => { c.checked = false; }); $$('#cd-filter input:not([type=checkbox])').forEach(i => { i.value = ''; }); return runSearch(); }
    if (d.act === 'checkout') { return openCheckoutModal(d.slug, d.name, Number(d.fee || 0)); }
    if (d.act === 'col') { if (S.col.has(d.slug)) return toast('Already in your collection.', '/cards/collection', 'View collection'); await setItem('collection', d.slug, 'add'); return toast('Added to your collection.', '/cards/collection', 'View'); }
    if (d.act === 'wish') { const on = S.wish.has(d.slug); await setItem('wishlist', d.slug, on ? 'remove' : 'add'); return toast(on ? 'Removed from wishlist.' : 'Saved to wishlist.'); }
    if (d.act === 'cmp') { if (!toggleCompare(d.slug)) el.checked = false; return; }
    if (d.quick) return quickView(d.quick);
    if (d.remove) { await setItem(d.list, d.remove, 'remove'); listCache = listCache.filter(p => p.slug !== d.remove); return paintList(d.list); }
    if (d.move) { await setItem('wishlist', d.move, 'move'); listCache = listCache.filter(p => p.slug !== d.move); toast('Moved to your collection.'); return paintList('wishlist'); }
    if (d.clear) {
      if (!confirm('Remove every card from this list?')) return;
      if (S.user) await api('/api/cards/me/clear', { method: 'POST', body: JSON.stringify({ list: d.clear }) });
      (d.clear === 'collection' ? S.col : S.wish).clear(); persistGuest(); return render();
    }
    if (d.cmpRemove) { toggleCompare(d.cmpRemove); return render(); }
    if (el.dataset.cmpClear !== undefined) { S.compare = []; writeLocal({ compare: [] }); return render(); }
    if (d.cmpLoad) { S.compare = S.comparisons.find(c => String(c.id) === d.cmpLoad)?.slugs.slice(0, MAX_COMPARE) ?? []; writeLocal({ compare: S.compare }); return render(); }
    if (d.cmpDel) {
      if (S.user) await api('/api/cards/me/comparisons/' + d.cmpDel, { method: 'DELETE' });
      S.comparisons = S.comparisons.filter(c => String(c.id) !== d.cmpDel); persistGuest(); return render();
    }
  } catch (err) { toast(err.status === 401 ? 'Please sign in again.' : err.message); }
});
document.addEventListener('change', e => { if (e.target.closest('#cd-filter')) runSearch(); if (e.target.closest('#cd-listbar')) paintList($('#cd-listbar').dataset.list); });
document.addEventListener('input', e => { if (e.target.id === 'cd-lq') paintList($('#cd-listbar').dataset.list); });
document.addEventListener('submit', async e => {
  const form = e.target;
  if (form.id === 'cd-filter') { e.preventDefault(); return runSearch(); }
  if (form.matches('.cd-search[action]')) { e.preventDefault(); return go(form.getAttribute('action') + '?' + new URLSearchParams(new FormData(form))); }
  if (form.id === 'cd-cmpadd') {
    e.preventDefault();
    const r = await api('/api/cards/products?' + qstr({ q: new FormData(form).get('q'), limit: 8 }));
    $('#cd-cmpfound').innerHTML = r.items.length ? r.items.map(p => `<button type="button" class="cd-chip cd-chip-gold" data-act="cmp-add" data-slug="${esc(p.slug)}">+ ${esc(p.name)}</button>`).join('') : '<span class="cd-muted">No cards found.</span>';
  }
  if (form.id === 'cd-cmpsave') {
    e.preventDefault();
    try {
      const name = new FormData(form).get('name') || undefined;
      if (S.user) { const { id } = await api('/api/cards/me/comparisons', { method: 'POST', body: JSON.stringify({ name, slugs: S.compare }) }); S.comparisons.unshift({ id, name: name || 'Comparison', slugs: [...S.compare] }); }
      else { S.comparisons.unshift({ id: Date.now(), name: name || 'Comparison ' + new Date().toISOString().slice(0, 10), slugs: [...S.compare] }); persistGuest(); }
      toast('Comparison saved.'); render();
    } catch (err) { toast(err.message); }
  }
});
document.addEventListener('click', e => { const b = e.target.closest('[data-act=cmp-add]'); if (b && toggleCompare(b.dataset.slug)) render(); });
addEventListener('popstate', render);
$('[data-menu]')?.addEventListener('click', e => { const m = $('#mobile-menu'); m.hidden = !m.hidden; e.currentTarget.setAttribute('aria-expanded', String(!m.hidden)); });

(async () => {
  try { S.meta = await api('/api/cards/meta'); } catch { S.meta = { facets: { families: [], networks: [], tiers: [], issuers: [], countries: [], currencies: [], rewards: [], benefits: [], statuses: [] } }; }
  await loadState();
  render();
})();
