// Prices every card's annual fee from its Card Balance: higher balance, higher price.
// Anchored to $5,000 balance -> $150 (floor) and $50,000 balance -> ~$800, linear in
// between and beyond, so the highest ultra-premium balances price noticeably higher
// still, consistent with "the higher the tier, the higher the price" overall.
import 'dotenv/config';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync(process.env.CARDS_DATABASE_PATH ?? './data/cards.sqlite');

const FLOOR_BALANCE = 5000, FLOOR_PRICE = 150;
const SLOPE = 0.0144; // dollars of price per dollar of balance above the floor

function priceFor(balance) {
  const price = FLOOR_PRICE + Math.max(0, balance - FLOOR_BALANCE) * SLOPE;
  return Math.max(FLOOR_PRICE, Math.round(price));
}

const rows = db.prepare(`SELECT id, financial FROM card_products WHERE state='published'`).all();
let updated = 0, skipped = 0;
for (const row of rows) {
  const financial = JSON.parse(row.financial || '{}');
  const match = /\$([\d,]+)\s+available balance/.exec(financial.cardBalance || '');
  if (!match) { skipped++; continue; }
  const balance = Number(match[1].replace(/,/g, ''));
  const priceDollars = priceFor(balance);
  db.prepare('UPDATE card_products SET annual_fee_cents=? WHERE id=?').run(priceDollars * 100, row.id);
  updated++;
}

db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
db.close();
console.log(`Priced ${updated} cards (${skipped} skipped, no Card Balance found).`);
console.log(`Floor: $${FLOOR_PRICE} at $${FLOOR_BALANCE} balance, ~$${priceFor(50000)} at $50,000 balance.`);
