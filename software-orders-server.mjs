// Server-side software orders. Payment truth comes from OxaPay; procurement and
// delivery stay simulated in the browser.
import { mkdirSync } from 'node:fs';
import path from 'node:path';

// OxaPay payment states translated to the customer-facing payment status.
export const SOFTWARE_PAYMENT_STATUS = {
  creating: 'payment_pending',
  invoice_unknown: 'payment_pending',
  pending: 'payment_pending',
  paying: 'payment_pending',
  underpaid: 'payment_pending',
  paid: 'payment_confirmed',
  expired: 'failed',
  failed: 'failed',
  refunded: 'failed'
};

export function sqliteSoftwareStore(dbPath) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  if (dbPath !== ':memory:') mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS software_orders(
      id TEXT PRIMARY KEY,
      token TEXT UNIQUE NOT NULL,
      email TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      items TEXT NOT NULL,
      status TEXT NOT NULL,
      track_id TEXT,
      payment_url TEXT,
      created_at INTEGER NOT NULL,
      expires_at INTEGER,
      paid_at INTEGER
    );`);
  const get = id => db.prepare('SELECT * FROM software_orders WHERE id=?').get(id);
  const byToken = token => db.prepare('SELECT * FROM software_orders WHERE token=?').get(token);
  return {
    kind: 'software-sqlite',
    db,
    get,
    byToken,
    create(order) {
      db.prepare('INSERT INTO software_orders(id,token,email,amount_cents,items,status,created_at) VALUES (?,?,?,?,?,?,?)')
        .run(order.id, order.token, order.email, order.amount_cents, JSON.stringify(order.items), order.status, order.created_at);
      return get(order.id);
    },
    setInvoice(id, { trackId, paymentUrl, expiresAt }) {
      db.prepare("UPDATE software_orders SET track_id=?, payment_url=?, expires_at=?, status=CASE WHEN status='creating' THEN 'pending' ELSE status END WHERE id=?")
        .run(trackId, paymentUrl, expiresAt, id);
      return get(id);
    },
    setStatus(id, status) {
      db.prepare("UPDATE software_orders SET status=?, paid_at=CASE WHEN ?='paid' AND paid_at IS NULL THEN ? ELSE paid_at END WHERE id=?")
        .run(status, status, Date.now(), id);
      return get(id);
    },
    close() { db.close(); }
  };
}
