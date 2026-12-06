const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync('./data/cards.sqlite');
db.prepare("UPDATE card_issuers SET name='Demo Issuer' WHERE slug='demo-issuer'").run();
const r = db.prepare("SELECT name FROM card_issuers WHERE slug='demo-issuer'").get();
console.log('Updated to:', r.name);
db.close();
