const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync('./data/cards.sqlite');

// Strip "Demo " prefix from product names
const products = db.prepare("SELECT id, name FROM card_products WHERE name LIKE 'Demo %'").all();
for (const p of products) {
  const newName = p.name.replace(/^Demo /, '');
  db.prepare("UPDATE card_products SET name=? WHERE id=?").run(newName, p.id);
  console.log(`Product: "${p.name}" -> "${newName}"`);
}

// Fix description
db.prepare("UPDATE card_products SET description=NULL WHERE description LIKE 'Demonstration record%'").run();
console.log('Cleared demo descriptions');

// Fix issuer name
db.prepare("UPDATE card_issuers SET name='Sample Issuer' WHERE slug='demo-issuer'").run();
console.log('Issuer renamed to Sample Issuer');

db.close();
