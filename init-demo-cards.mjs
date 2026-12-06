import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'node:url';
import { cardsStore } from './cards-store.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.CARDS_DATABASE_PATH ?? path.join(root, 'data', 'cards.sqlite');
const demo = process.env.CARDS_DEMO_SEED === 'true';

console.log(`Initializing cards database...`);
console.log(`Path: ${dbPath}`);
console.log(`Demo seed: ${demo}`);

const store = cardsStore(dbPath, { demo });

const meta = store.meta();
console.log(`\nCards database initialized!`);
console.log(`Families: ${meta.families.length}`);
console.log(`Networks: ${meta.networks.length}`);

if (demo) {
  const products = store.listProducts({ limit: 100 });
  console.log(`\nDemo products seeded: ${products.total}`);
  products.items.forEach(p => {
    console.log(`  - ${p.name} (${p.network_name} ${p.tier_name})`);
  });
}

store.close();
console.log('\nDone.');
