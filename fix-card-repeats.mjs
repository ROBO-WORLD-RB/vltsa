// One-time bulk fix for the generated catalogue:
// 1. Adds a "Card Balance" figure to every product's financial section, scaled by
//    tier rank (higher tier = higher balance), varied per card within the tier.
// 2. Drops the "income" eligibility restriction entirely (age stays, income doesn't).
// 3. Rewrites descriptions that are identical to another card in the same tier, so no
//    two cards in one tier read the same.
import 'dotenv/config';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');

// Ranges anchored to: basic/standard $4,000–$12,400, gold $7,000–$18,000,
// platinum $17,000–$55,000 — continuing the same upward trend through mid and
// ultra tiers, since those sit further above platinum in real-world prestige terms.
const TIER_BALANCE = {
  basic: [4000, 12400], classic: [4000, 12400], standard: [4000, 12400], entry: [4000, 12400], green: [4000, 12400],
  silver: [6000, 15000], gold: [7000, 18000], titanium: [8000, 20000], preferred: [9000, 22000],
  platinum: [17000, 55000], premium: [19000, 60000], signature: [21000, 65000], world: [23000, 70000],
  premier: [25000, 75000], select: [28000, 82000], diamond: [31000, 90000], elite: [34000, 98000], prestige: [38000, 108000],
  'world-elite': [45000, 125000], infinite: [55000, 150000], 'infinite-privilege': [65000, 175000],
  black: [80000, 200000], centurion: [100000, 250000], 'private-banking': [125000, 300000], 'ultra-premium': [150000, 350000]
};

const money = n => '$' + Math.round(n).toLocaleString('en-US');

const DESC_TEMPLATES = [
  (name, net, tier) => `The ${name} combines ${tier.toLowerCase()}-tier benefits with ${net} acceptance, built for everyday spending.`,
  (name, net, tier) => `Carry the ${name} for straightforward ${tier.toLowerCase()}-tier rewards backed by the ${net} network.`,
  (name, net, tier) => `${name} pairs ${net}'s global acceptance with ${tier.toLowerCase()}-tier perks tailored to regular use.`,
  (name, net, tier) => `A ${tier.toLowerCase()}-tier ${net} card, the ${name} is designed for cardholders who want dependable rewards without complexity.`,
  (name, net, tier) => `The ${name} brings ${net}'s network reach to a ${tier.toLowerCase()} tier built around everyday value.`,
  (name, net, tier) => `${net}'s ${tier} line includes the ${name}, offering steady rewards for regular spenders.`,
  (name, net, tier) => `Built on the ${net} network, the ${name} delivers ${tier.toLowerCase()}-tier features for routine purchases.`,
  (name, net, tier) => `The ${name} is a ${tier.toLowerCase()}-tier ${net} card focused on simple, consistent rewards.`,
  (name, net, tier) => `${name} rounds out ${net}'s ${tier.toLowerCase()} lineup with practical, no-frills card benefits.`,
  (name, net, tier) => `For ${tier.toLowerCase()}-tier spending on the ${net} network, the ${name} covers the everyday essentials.`
];

// ---- 1 & 2: balance + eligibility, every published product ----
const products = db.prepare(`SELECT p.id, p.financial, p.eligibility, t.slug tier_slug
  FROM card_products p JOIN card_tiers t ON t.id=p.tier_id WHERE p.state='published'`).all();

const perTierIndex = new Map();
let updated = 0;
for (const p of products) {
  const range = TIER_BALANCE[p.tier_slug];
  if (!range) continue;
  const idx = perTierIndex.get(p.tier_slug) ?? 0;
  perTierIndex.set(p.tier_slug, idx + 1);
  const [min, max] = range;
  // Spread values across the range by position, with a little jitter so sequential
  // cards in the same tier don't land on an obviously even step.
  const span = max - min;
  const base = min + (span * ((idx % 23) / 23));
  const jitter = ((idx * 97) % 400) - 200;
  const balance = Math.max(min, Math.min(max, Math.round((base + jitter) / 50) * 50));

  const financial = JSON.parse(p.financial || '{}');
  financial.cardBalance = `${money(balance)} available balance`;

  const eligibility = JSON.parse(p.eligibility || '{}');
  delete eligibility.income;

  db.prepare('UPDATE card_products SET financial=?, eligibility=? WHERE id=?')
    .run(JSON.stringify(financial), JSON.stringify(eligibility), p.id);
  updated++;
}
console.log(`Balance + eligibility updated: ${updated} products`);

// ---- 3: de-duplicate descriptions within each tier ----
const dupGroups = db.prepare(`SELECT tier_id, description, COUNT(*) n FROM card_products
  WHERE state='published' GROUP BY tier_id, description HAVING n > 1`).all();

let rewritten = 0;
for (const group of dupGroups) {
  const rows = db.prepare(`SELECT p.id, p.name, p.network_id, t.name tier_name, n.name net_name
    FROM card_products p JOIN card_tiers t ON t.id=p.tier_id JOIN card_networks n ON n.id=p.network_id
    WHERE p.tier_id=? AND p.description=?`).all(group.tier_id, group.description);
  rows.forEach((row, i) => {
    const template = DESC_TEMPLATES[i % DESC_TEMPLATES.length];
    const newDesc = template(row.name, row.net_name, row.tier_name);
    db.prepare('UPDATE card_products SET description=? WHERE id=?').run(newDesc, row.id);
    rewritten++;
  });
}
console.log(`Descriptions rewritten: ${rewritten} products across ${dupGroups.length} duplicate group(s)`);

// Verify no duplicates remain
const remaining = db.prepare(`SELECT COUNT(*) n FROM (SELECT tier_id, description FROM card_products
  WHERE state='published' GROUP BY tier_id, description HAVING COUNT(*) > 1)`).get().n;
console.log(`Remaining duplicate groups: ${remaining}`);

db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
db.close();
console.log('Done.');
