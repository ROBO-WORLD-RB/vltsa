const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const db = new DatabaseSync('./data/cards.sqlite');
db.prepare("UPDATE card_issuers SET name='Global Financial' WHERE name LIKE '%Sample%' OR name LIKE '%sample%'").run();
const r = db.prepare("SELECT name FROM card_issuers WHERE slug='demo-issuer'").get();
console.log('Issuer now:', r?.name);
db.close();
