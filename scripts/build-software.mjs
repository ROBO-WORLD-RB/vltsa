import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const catalog = JSON.parse(readFileSync(path.join(root, 'data', 'software-catalog.json'), 'utf8'));
mkdirSync(path.join(root, 'public', 'api'), { recursive: true });
writeFileSync(path.join(root, 'public', 'api', 'software-catalog.json'), JSON.stringify(catalog));

const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));
const money = cents => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100);

const icons = {
  grid: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/><circle cx="12" cy="12" r="3"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>'
};
const icon = key => `<svg class="sw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[key] ?? icons.grid}</svg>`;

const categories = catalog.categories;
const packages = catalog.packages;

function layout({ title, description, current = '', body, page }) {
  const navLink = (href, label, id) => `<a class="text-gray-300 hover:text-white transition-colors" href="${href}"${current === id ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<!DOCTYPE html>
<html lang="en" data-scroll-behavior="smooth">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/assets/3jpqb1d9mfbc3.css" data-precedence="next">
<link rel="stylesheet" href="/assets/420zewa7gv993.css" data-precedence="next">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/assets/vltstore.svg">
<link rel="stylesheet" href="/store.css">
<link rel="stylesheet" href="/payments.css">
<link rel="stylesheet" href="/software.css">
</head>
<body class="inter_5901b7c6-module__ec5Qua__variable exo_2_682c0a5b-module__VgsVka__variable noto_sans_26ab0e50-module__JSRYOa__variable font-sans min-h-screen" data-sw-page="${page}">
<div class="relative z-10 flex flex-col min-h-screen">
<nav class="sticky top-0 z-50 bg-black/40 backdrop-blur-md border-b border-gray-800/50">
  <div class="container mx-auto px-4 py-3">
    <div class="flex items-center">
      <a class="flex items-center" href="/">
        <div class="group mr-3 flex items-center justify-center overflow-visible">
          <img alt="Vltstore Logo" loading="lazy" width="32" height="32" decoding="async" style="color:transparent" src="/assets/vltstore.svg">
        </div>
        <span class="text-2xl mr-8 font-bold font-exo2 tracking-wide" style="text-shadow:0 2px 8px rgba(255, 215, 0, 0.15)"><span class="brand-gold">Vlt</span><span class="text-white">store</span></span>
      </a>
      <div class="hidden md:flex items-center space-x-6 flex-1">
        ${navLink('/', 'Home', 'home')}
        ${navLink('/discord', 'Discord', 'discord')}
        ${navLink('/minecraft', 'Minecraft', 'minecraft')}
        ${navLink('/hytale', 'Hytale', 'hytale')}
        ${navLink('/twitter', 'X / Twitter', 'twitter')}
        ${navLink('/instagram', 'Instagram', 'instagram')}
        ${navLink('/tiktok', 'TikTok', 'tiktok')}
        ${navLink('/software', 'Software Catalog', 'software')}
        ${navLink('/#reviews', 'Reviews', 'reviews')}
        ${navLink('/#faq', 'FAQ', 'faq')}
      </div>
      <a class="sw-nav-cart" href="/cart">Cart<span id="nav-cart-count" class="sw-cart-count" hidden></span></a>
      <div class="md:hidden ml-auto">
        <button class="inline-flex items-center justify-center rounded-md h-10 w-10 text-white" aria-label="Open navigation" aria-expanded="false" data-menu>
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16"></path><path d="M4 12h16"></path><path d="M4 19h16"></path></svg>
        </button>
      </div>
    </div>
  </div>
  <div id="mobile-menu" hidden>
    <a href="/">Home</a><a href="/discord">Discord</a><a href="/minecraft">Minecraft</a><a href="/hytale">Hytale</a>
    <a href="/twitter">X / Twitter</a><a href="/instagram">Instagram</a><a href="/tiktok">TikTok</a>
    <a href="/software">Software Catalog</a><a href="/cart">Cart</a><a href="/#reviews">Reviews</a><a href="/#faq">FAQ</a>
  </div>
</nav>
<main id="main" class="sw-main">${body}</main>
<footer class="sw-footer">
  <div class="sw-footer-inner">
    <p><span class="brand-gold">Vlt</span>store — software procurement with guided implementation.</p>
    <p class="sw-footer-links"><a href="/">Usernames</a><a href="/software">Software Catalog</a><a href="/cart">Cart</a></p>
  <p class="sw-footer-note">Licence editions, seat allowances and terms are confirmed during procurement.</p>
  </div>
</footer>
</div>
<dialog id="sw-dialog" aria-labelledby="sw-dialog-title">
  <button type="button" class="dialog-close" aria-label="Close dialog">×</button>
  <h2 id="sw-dialog-title"></h2>
  <p id="sw-dialog-body"></p>
  <div id="sw-dialog-actions" class="sw-dialog-actions"></div>
</dialog>
<div id="sw-toast" class="sw-toast" role="status" aria-live="polite" hidden></div>
<script type="module" src="/software.mjs"></script>
</body>
</html>`;
}

function breadcrumb(items) {
  return `<nav class="sw-breadcrumb" aria-label="Breadcrumb">${items.map((item, index) =>
    item.href ? `<a href="${item.href}">${escape(item.label)}</a>` : `<span aria-current="page">${escape(item.label)}</span>`
  ).join('<span aria-hidden="true">/</span>')}</nav>`;
}

function priceCards(category, product) {
  return `<div class="sw-price-grid">${packages.map(pack => {
    pack = { ...pack, priceCents: category.packagePrices?.[pack.id] ?? pack.priceCents };
    const licence = category.licences?.[pack.id] ?? {};
    return `<article class="sw-price-card${pack.id === 'business-plus' ? ' sw-price-featured' : ''}" data-tier="${pack.id}">
      <div class="sw-price-head">
        <h3>${escape(pack.name)}</h3>
        ${pack.id === 'business-plus' ? '<span class="sw-badge">Most complete</span>' : ''}
        <p class="sw-price">${money(pack.priceCents)}<span> one-time package</span></p>
        <p class="sw-price-target">${escape(pack.target)}</p>
      </div>
      <p class="sw-price-summary">${escape(pack.summary)}</p>
      <p class="sw-licence">${escape(licence.edition ?? 'Standard')} · ${licence.seats ?? 1} seat${(licence.seats ?? 1) === 1 ? '' : 's'} · ${licence.termMonths ?? 12} months</p>
      <ul class="sw-benefits">${pack.benefits.map(benefit => `<li>${escape(benefit)}</li>`).join('')}</ul>
      <p class="sw-tier-value">${escape(product.tierValue?.[pack.id] ?? '')}</p>
      <button type="button" class="sw-button sw-add" data-sw-add data-product="${escape(product.id)}" data-category="${escape(category.id)}" data-package="${escape(pack.id)}">Add ${escape(pack.name)} to cart</button>
    </article>`;
  }).join('')}</div>`;
}

function categoryCard(category) {
  const from = Math.min(...packages.map(pack => category.packagePrices?.[pack.id] ?? pack.priceCents));
  return `<a class="sw-category-card" href="/software/${escape(category.id)}">
    <span class="sw-category-icon">${icon(category.icon)}</span>
    <h3>${escape(category.name)}</h3>
    <p class="sw-category-short">${escape(category.short)}</p>
    <p>${escape(category.summary)}</p>
    <span class="sw-category-meta">${category.products.length} solution${category.products.length === 1 ? '' : 's'} · from ${money(from)}</span>
    <span class="sw-arrow">Explore category →</span>
  </a>`;
}

function productCard(category, product) {
  const from = Math.min(...packages.map(pack => category.packagePrices?.[pack.id] ?? pack.priceCents));
  return `<a class="sw-product-card" href="/software/${escape(category.id)}/${escape(product.id)}">
    <span class="sw-product-tag">${escape(category.name)}</span>
    <h3>${escape(product.name)}</h3>
    <p class="sw-product-tagline">${escape(product.tagline)}</p>
    <p>${escape(product.summary)}</p>
    <span class="sw-category-meta">Four packages · from ${money(from)}</span>
    <span class="sw-arrow">View packages →</span>
  </a>`;
}

function landingPage() {
  const body = `
  <section class="sw-hero">
    <div class="sw-wrap">
      <p class="sw-eyebrow">Software Catalog</p>
      <h1>Software, procured and <span class="brand-gold">properly implemented</span>.</h1>
      <p class="sw-lede">Choose a software category, compare four transparent packages and add the right level of implementation support to your cart. Licence editions, seat allowances and terms are confirmed during procurement.</p>
      <div class="sw-hero-actions"><a class="sw-button" href="#categories">Browse categories</a><a class="sw-button sw-button-quiet" href="/cart">View cart</a></div>
    </div>
  </section>
  <section class="sw-section" id="categories">
    <div class="sw-wrap">
      <div class="sw-section-head"><h2>Four categories, one procurement process</h2><p>Every category uses the same four package levels, with vendor-specific licence entitlements and implementation scope.</p></div>
      <div class="sw-category-grid">${categories.map(categoryCard).join('')}</div>
    </div>
  </section>
  <section class="sw-section sw-section-muted">
    <div class="sw-wrap">
      <div class="sw-section-head"><h2>Four package levels</h2><p>Higher tiers add more implementation, configuration and automation support. Prices are fixed in the central catalogue.</p></div>
      <div class="sw-tier-strip">${packages.map(pack => `<div class="sw-tier"><strong>${escape(pack.name)}</strong><span>${money(pack.priceCents)}</span><p>${escape(pack.target)}</p></div>`).join('')}</div>
    </div>
  </section>`;
  return layout({
    title: 'Software Catalog — Vltstore',
    description: 'Compare Microsoft 365, ScreenConnect, productivity software and enterprise solutions across four implementation packages.',
    current: 'software',
    page: 'landing',
    body
  });
}

function categoryPage(category) {
  const body = `
  ${breadcrumb([{ label: 'Home', href: '/' }, { label: 'Software Catalog', href: '/software' }, { label: category.name }])}
  <section class="sw-category-hero">
    <div class="sw-wrap sw-category-hero-grid">
      <div>
        <span class="sw-category-icon sw-category-icon-lg">${icon(category.icon)}</span>
        <p class="sw-eyebrow">${escape(category.short)}</p>
        <h1>${escape(category.name)}</h1>
        <p class="sw-lede">${escape(category.introduction)}</p>
      </div>
      <div class="sw-hero-panel">
        <h2>What this category covers</h2>
        <ul class="sw-benefits">${category.benefits.map(benefit => `<li>${escape(benefit)}</li>`).join('')}</ul>
      </div>
    </div>
  </section>
  <section class="sw-section">
    <div class="sw-wrap">
      <div class="sw-section-head"><h2>Available solutions</h2><p>Open a solution to compare its four packages in detail.</p></div>
      <div class="sw-product-grid">${category.products.map(product => productCard(category, product)).join('')}</div>
    </div>
  </section>
  <section class="sw-section sw-section-muted">
    <div class="sw-wrap">
      <div class="sw-section-head"><h2>Who it is for</h2><p>Implementation support scales from a single professional to a full enterprise rollout.</p></div>
      <div class="sw-use-grid">${category.useCases.map(use => `<div class="sw-use"><h3>${escape(use.audience)}</h3><p>${escape(use.description)}</p></div>`).join('')}</div>
    </div>
  </section>
  <section class="sw-section">
    <div class="sw-wrap">
      <div class="sw-section-head"><h2>Package comparison</h2><p>Every solution in this category uses the same four package levels.</p></div>
      <div class="sw-compare">${packages.map(pack => {
        pack = { ...pack, priceCents: category.packagePrices?.[pack.id] ?? pack.priceCents };
        const licence = category.licences?.[pack.id] ?? {};
        return `<div class="sw-compare-card"><h3>${escape(pack.name)}</h3><p class="sw-price">${money(pack.priceCents)}</p><p>${escape(licence.edition ?? 'Standard')} · ${licence.seats ?? 1} seat${(licence.seats ?? 1) === 1 ? '' : 's'} · ${licence.termMonths ?? 12} months</p><ul class="sw-benefits">${pack.benefits.slice(0, 4).map(benefit => `<li>${escape(benefit)}</li>`).join('')}</ul><a class="sw-button" href="/software/${escape(category.id)}/${escape(category.products[0].id)}#packages">Choose ${escape(pack.name)}</a></div>`;
      }).join('')}</div>
    </div>
  </section>`;
  return layout({
    title: `${category.name} — Software Catalog — Vltstore`,
    description: category.summary,
    current: 'software',
    page: 'category',
    body
  });
}

function productPage(category, product) {
  const body = `
  ${breadcrumb([{ label: 'Home', href: '/' }, { label: 'Software Catalog', href: '/software' }, { label: category.name, href: `/software/${category.id}` }, { label: product.name }])}
  <section class="sw-product-hero">
    <div class="sw-wrap sw-product-hero-grid">
      <div>
        <span class="sw-product-tag">${escape(category.name)}</span>
        <h1>${escape(product.name)}</h1>
        <p class="sw-product-tagline">${escape(product.tagline)}</p>
        <p class="sw-lede">${escape(product.introduction)}</p>
        <div class="sw-hero-actions"><a class="sw-button" href="#packages">Compare packages</a><a class="sw-button sw-button-quiet" href="/software/${escape(category.id)}">Back to ${escape(category.name)}</a></div>
      </div>
      <aside class="sw-hero-panel">
        <h2>Key benefits</h2>
        <ul class="sw-benefits">${product.benefits.map(benefit => `<li>${escape(benefit)}</li>`).join('')}</ul>
      </aside>
    </div>
  </section>
  <section class="sw-section sw-section-muted">
    <div class="sw-wrap">
      <div class="sw-section-head"><h2>Use cases</h2><p>How this solution is applied at each stage of a business.</p></div>
      <div class="sw-use-grid">${category.useCases.map(use => `<div class="sw-use"><h3>${escape(use.audience)}</h3><p>${escape(use.description)}</p></div>`).join('')}</div>
    </div>
  </section>
  <section class="sw-section" id="packages">
    <div class="sw-wrap">
      <div class="sw-section-head"><h2>Available packages</h2><p>Select a package to add it to your cart. The cart total is recalculated from this catalogue.</p></div>
      ${priceCards(category, product)}
    </div>
  </section>`;
  return layout({
    title: `${product.name} — ${category.name} — Vltstore`,
    description: product.summary,
    current: 'software',
    page: 'product',
    body
  });
}

function cartPage() {
  const body = `
  <section class="sw-section sw-first-section">
    <div class="sw-wrap sw-narrow">
      ${breadcrumb([{ label: 'Home', href: '/' }, { label: 'Software Catalog', href: '/software' }, { label: 'Cart' }])}
      <div class="sw-section-head sw-section-head-left"><h1>Your software cart</h1><p>Review packages, adjust quantities and pay securely with OxaPay.</p></div>
      <div id="cart-root" class="sw-cart-root" aria-live="polite"><p class="sw-muted">Loading cart…</p></div>
    </div>
  </section>`;
  return layout({
    title: 'Software Cart — Vltstore',
    description: 'Review selected software packages and complete checkout with OxaPay.',
    current: 'cart',
    page: 'cart',
    body
  });
}

function orderPage() {
  const body = `
  <section class="sw-section sw-first-section">
    <div class="sw-wrap sw-narrow">
      ${breadcrumb([{ label: 'Home', href: '/' }, { label: 'Software Catalog', href: '/software' }, { label: 'Order' }])}
      <div class="sw-section-head sw-section-head-left"><h1>Your software order</h1><p>Track payment and procurement progress.</p></div>
      <div id="order-root" class="sw-order-root" aria-live="polite"><p class="sw-muted">Loading order…</p></div>
    </div>
  </section>`;
  return layout({
    title: 'Software Order — Vltstore',
    description: 'Track payment, procurement and delivery for your software order.',
    current: 'software',
    page: 'order',
    body
  });
}

// Validate before writing so a broken catalogue cannot silently ship.
if (categories.length !== 4) throw new Error('Software catalogue must define exactly four categories');
if (packages.length !== 4) throw new Error('Software catalogue must define exactly four packages');
packages.forEach((pack, index) => {
  if (!Number.isSafeInteger(pack.priceCents) || pack.priceCents < 100) throw new Error(`Invalid price for ${pack.id}`);
  if (index > 0 && pack.priceCents <= packages[index - 1].priceCents) throw new Error('Package prices must increase by tier');
});
const ids = new Set();
for (const category of categories) {
  if (ids.has(category.id)) throw new Error(`Duplicate category id: ${category.id}`);
  ids.add(category.id);
  for (const product of category.products) {
    if (ids.has(product.id)) throw new Error(`Duplicate product id: ${product.id}`);
    ids.add(product.id);
    for (const pack of packages) if (!product.tierValue?.[pack.id]) throw new Error(`Missing ${pack.id} value for ${product.id}`);
  }
}

mkdirSync(path.join(root, 'public', 'software'), { recursive: true });
mkdirSync(path.join(root, 'public', 'cart'), { recursive: true });
writeFileSync(path.join(root, 'public', 'software', 'index.html'), landingPage());
writeFileSync(path.join(root, 'public', 'software', 'order.html'), orderPage());
writeFileSync(path.join(root, 'public', 'cart', 'index.html'), cartPage());
for (const category of categories) {
  const categoryHtml = categoryPage(category);
  writeFileSync(path.join(root, 'public', 'software', `${category.id}.html`), categoryHtml);
  const directory = path.join(root, 'public', 'software', category.id);
  mkdirSync(directory, { recursive: true });
  // Directory copies let static hosts (Netlify) resolve clean URLs without redirect rules.
  writeFileSync(path.join(directory, 'index.html'), categoryHtml);
  for (const product of category.products) {
    const productHtml = productPage(category, product);
    writeFileSync(path.join(directory, `${product.id}.html`), productHtml);
    mkdirSync(path.join(directory, product.id), { recursive: true });
    writeFileSync(path.join(directory, product.id, 'index.html'), productHtml);
  }
}
mkdirSync(path.join(root, 'public', 'software', 'order'), { recursive: true });
writeFileSync(path.join(root, 'public', 'software', 'order', 'index.html'), orderPage());
console.log(`Built Software Catalog: ${categories.length} categories, ${categories.reduce((total, category) => total + category.products.length, 0)} solutions, ${packages.length} packages.`);
