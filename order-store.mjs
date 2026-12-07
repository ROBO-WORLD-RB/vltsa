import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export function sqliteStore(dbPath) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  if(dbPath!==':memory:')mkdirSync(path.dirname(dbPath),{recursive:true});
  const db=new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, product_id TEXT NOT NULL,name TEXT NOT NULL,amount_cents INTEGER NOT NULL,email TEXT NOT NULL,status TEXT NOT NULL,track_id TEXT UNIQUE,payment_url TEXT,created_at INTEGER NOT NULL,expires_at INTEGER,paid_at INTEGER);
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_order ON orders(product_id) WHERE status NOT IN ('expired','failed');
    CREATE TABLE IF NOT EXISTS payment_events(digest TEXT PRIMARY KEY,order_id TEXT NOT NULL,status TEXT NOT NULL,received_at INTEGER NOT NULL);`);
  const columns=new Set(db.prepare('PRAGMA table_info(orders)').all().map(c=>c.name));
  if(!columns.has('payment_type'))db.exec("ALTER TABLE orders ADD COLUMN payment_type TEXT NOT NULL DEFAULT 'invoice'");
  if(!columns.has('payment_details'))db.exec('ALTER TABLE orders ADD COLUMN payment_details TEXT');
  const get=id=>db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  return {kind:'sqlite',db, get, byToken:token=>db.prepare('SELECT * FROM orders WHERE token=?').get(token),
    held:()=>db.prepare("SELECT * FROM orders WHERE status NOT IN ('expired','failed')").all(),
    reserve(order){const keys=Object.keys(order);db.prepare(`INSERT INTO orders(${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`).run(...keys.map(k=>order[k]));},
    async mutate(id,fn){db.exec('BEGIN IMMEDIATE');try{const next=fn(get(id));const keys=Object.keys(next).filter(k=>k!=='id');db.prepare(`UPDATE orders SET ${keys.map(k=>k+'=?').join(',')} WHERE id=?`).run(...keys.map(k=>next[k]),id);db.exec('COMMIT');return get(id);}catch(e){db.exec('ROLLBACK');throw e;}},
    hasEvent:digest=>!!db.prepare('SELECT digest FROM payment_events WHERE digest=?').get(digest),
    event:(digest,id,status)=>db.prepare('INSERT OR IGNORE INTO payment_events VALUES (?,?,?,?)').run(digest,id,status,Date.now())};
}

export function appwriteStore(config={}) {
  const endpoint=(config.endpoint??process.env.APPWRITE_ENDPOINT??'https://fra.cloud.appwrite.io/v1').replace(/\/$/,'');
  const project=config.project??process.env.APPWRITE_PROJECT_ID;
  const key=config.key??process.env.APPWRITE_API_KEY;
  const database=config.database??process.env.APPWRITE_DATABASE_ID;
  const orders=config.orders??process.env.APPWRITE_ORDERS_COLLECTION_ID;
  const reservations=config.reservations??process.env.APPWRITE_RESERVATIONS_TABLE_ID??'reservations';
  const events=config.events??process.env.APPWRITE_EVENTS_TABLE_ID??'payment_events';
  if(!project||!key||!database||!orders)throw Error('Appwrite server configuration is incomplete');
  const fetcher=config.fetcher??fetch;
  async function request(route,method='GET',body){const response=await fetcher(endpoint+route,{method,headers:{'Content-Type':'application/json','X-Appwrite-Project':project,'X-Appwrite-Key':key},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});const text=await response.text();const result=text?JSON.parse(text):{};if(!response.ok){const error=Error(`Appwrite request failed (${response.status}): ${result.type??'unknown'}`);error.status=response.status;throw error;}return result;}
  const rows=table=>`/tablesdb/${encodeURIComponent(database)}/tables/${encodeURIComponent(table)}/rows`;
  const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,36);
  const query=(method,attribute,values)=>JSON.stringify({method,attribute,values});
  const unpack=row=>row?(row.payload?JSON.parse(row.payload):{id:row.$id,product_id:row.productId,name:row.productName,amount_cents:row.amountCents,status:row.status,track_id:row.trackId||null,created_at:row.createdAt,legacy:true}):undefined;
  const pack=order=>({productId:order.product_id,productName:order.name,amountCents:order.amount_cents,status:order.status,trackId:order.track_id??'',createdAt:order.created_at,updatedAt:Date.now(),token:order.token,payload:JSON.stringify(order)});
  async function getRow(table,id,tx){try{return await request(rows(table)+'/'+encodeURIComponent(id)+(tx?'?transactionId='+encodeURIComponent(tx):''));}catch(e){if(e.status===404)return undefined;throw e;}}
  async function transaction(work){const tx=await request('/tablesdb/transactions','POST',{ttl:60});try{const result=await work(tx.$id);await request('/tablesdb/transactions/'+tx.$id,'PATCH',{commit:true});return result;}catch(e){await request('/tablesdb/transactions/'+tx.$id,'PATCH',{rollback:true}).catch(()=>{});throw e;}}
  async function list(table,queries=[]){const out=[];let cursor;do{const params=new URLSearchParams();for(const q of [...queries,JSON.stringify({method:'limit',values:[100]}),...(cursor?[JSON.stringify({method:'cursorAfter',values:[cursor]})]:[])])params.append('queries[]',q);const result=await request(rows(table)+'?'+params);out.push(...result.rows);cursor=result.rows.length===100?result.rows.at(-1).$id:null;}while(cursor);return out;}
  return {kind:'appwrite',request,rows,pack,transaction,
    get:async id=>unpack(await getRow(orders,id)),
    byToken:async token=>unpack((await list(orders,[query('equal','token',[token])]))[0]),
    held:async()=> (await list(orders,[query('notEqual','status',['expired']),query('notEqual','status',['failed'])])).map(unpack),
    reserve:order=>transaction(async tx=>{await request(rows(reservations),'POST',{rowId:hash(order.product_id),data:{orderId:order.id,productId:order.product_id},transactionId:tx});await request(rows(orders),'POST',{rowId:order.id,data:pack(order),transactionId:tx});}),
    async mutate(id,fn){for(let attempt=0;attempt<4;attempt++){try{return await transaction(async tx=>{const current=unpack(await getRow(orders,id,tx));if(!current)throw Error('Order not found');if(current.legacy)throw Error('Legacy mirror record requires recovery before modification');const next=fn(current);await request(rows(orders)+'/'+id,'PATCH',{data:pack(next),transactionId:tx});if(!['expired','failed'].includes(current.status)&&['expired','failed'].includes(next.status)){const lock=await getRow(reservations,hash(current.product_id),tx);if(lock?.orderId===id)await request(rows(reservations)+'/'+hash(current.product_id)+'?transactionId='+tx,'DELETE');}return next;});}catch(e){if(e.status!==409||attempt===3)throw e;}}},
    hasEvent:async digest=>!!await getRow(events,hash(digest)),
    async event(digest,id,status){try{await request(rows(events),'POST',{rowId:hash(digest),data:{digest,orderId:id,status,receivedAt:Date.now()}});}catch(e){if(e.status!==409)throw e;}},
    health:()=>request(`/tablesdb/${database}/tables/${orders}`)};
}

// Accounts and deposits share the Appwrite Orders table via row-id prefixes
// (u_ for users, d_ for deposits) and a JSON payload column, avoiding new
// collection schemas.
export function appwriteAccountStore(config={}) {
  const base = appwriteStore(config);
  const table = () => process.env.APPWRITE_ORDERS_COLLECTION_ID;
  const userRowId = email => 'u_' + createHash('sha256').update(email.toLowerCase().trim()).digest('hex').slice(0, 33);
  const depositRowId = id => 'd_' + String(id).replace(/-/g, '').slice(0, 33);
  const unpack = row => row && row.payload ? JSON.parse(row.payload) : undefined;
  return {
    kind: 'appwrite-accounts',
    async getUser(email, tx) {
      try { return unpack(await base.request(base.rows(table()) + '/' + userRowId(email) + (tx ? '?transactionId=' + encodeURIComponent(tx) : ''))); }
      catch (e) { if (e.status === 404) return undefined; throw e; }
    },
    async upsertUser(user, tx) {
      const rowId = userRowId(user.email);
      const data = { productId: 'user', productName: user.email.slice(0, 128), amountCents: Math.max(0, user.balanceCents | 0),
        status: 'paid', trackId: rowId, createdAt: user.joinedAt, updatedAt: Date.now(),
        token: rowId, payload: JSON.stringify(user) };
      try { await base.request(base.rows(table()) + '/' + rowId, 'PATCH', { data, ...(tx ? { transactionId: tx } : {}) }); return user; }
      catch (e) {
        if (e.status !== 404) throw e;
        await base.request(base.rows(table()), 'POST', { rowId, data, ...(tx ? { transactionId: tx } : {}) });
        return user;
      }
    },
    // Appwrite-transactional read-check-write: closes the cross-instance race a plain
    // getUser+upsertUser pair has (two processes — Vercel and the onion VPS both talk to
    // the same accounts table — can otherwise both read the same stale balance and both
    // pass a sufficiency check before either writes). minResult guards against going
    // negative (a debit whose balance check raced and lost should fail, not overdraw).
    // The transaction only staves off writing on top of a row another transaction already
    // changed — Appwrite detects that at commit time (409) rather than preventing the
    // concurrent read, so (like every other mutate() in this file) a losing transaction
    // must retry against the now-current balance, not surface a conflict as "insufficient".
    async adjustBalance(email, deltaCents, { minResult = 0 } = {}) {
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          return await base.transaction(async tx => {
            const user = await this.getUser(email, tx);
            if (!user) return { ok: false, reason: 'no-user' };
            const next = (user.balanceCents || 0) + deltaCents;
            if (next < minResult) return { ok: false, reason: 'insufficient', user };
            const updated = { ...user, balanceCents: next };
            await this.upsertUser(updated, tx);
            return { ok: true, user: updated };
          });
        } catch (e) { if (e.status !== 409 || attempt === 3) throw e; }
      }
    },
    async listUsers() {
      const params = new URLSearchParams();
      params.append('queries[]', JSON.stringify({ method: 'equal', attribute: 'productId', values: ['user'] }));
      params.append('queries[]', JSON.stringify({ method: 'limit', values: [200] }));
      const result = await base.request(base.rows(table()) + '?' + params);
      return (result.rows || []).map(unpack).filter(Boolean);
    },
    async createDeposit(record) {
      const rowId = depositRowId(record.id);
      const data = { productId: 'deposit', productName: record.email.slice(0, 128), amountCents: Math.max(0, record.amountCents | 0),
        status: record.status === 'credited' ? 'paid' : record.status === 'rejected' ? 'failed' : 'pending',
        trackId: rowId, createdAt: record.createdAt, updatedAt: Date.now(), token: rowId, payload: JSON.stringify(record) };
      await base.request(base.rows(table()), 'POST', { rowId, data });
      return record;
    },
    async getDeposit(id) {
      try { return unpack(await base.request(base.rows(table()) + '/' + depositRowId(id))); }
      catch (e) { if (e.status === 404) return undefined; throw e; }
    },
    async setDeposit(id, next) {
      const data = { status: next.status === 'credited' ? 'paid' : next.status === 'rejected' ? 'failed' : 'pending',
        updatedAt: Date.now(), payload: JSON.stringify(next) };
      await base.request(base.rows(table()) + '/' + depositRowId(id), 'PATCH', { data });
      return next;
    },
    async listDeposits() {
      const params = new URLSearchParams();
      params.append('queries[]', JSON.stringify({ method: 'equal', attribute: 'productId', values: ['deposit'] }));
      params.append('queries[]', JSON.stringify({ method: 'orderDesc', attribute: 'createdAt' }));
      params.append('queries[]', JSON.stringify({ method: 'limit', values: [200] }));
      const result = await base.request(base.rows(table()) + '?' + params);
      return (result.rows || []).map(unpack).filter(Boolean);
    }
  };
}

// Software orders share the Appwrite Orders table on serverless deployments,
// avoiding a local SQLite file in Netlify's read-only function bundle.
export function appwriteSoftwareStore(config={}) {
  const base=appwriteStore(config), prefix='sw_';
  const cache=new Map();
  const unpack=row=>row?.payload?JSON.parse(row.payload):undefined;
  const rowId=id=>prefix+id.replace(/-/g,'').slice(0,33);
  return {kind:'appwrite-software',
    async get(id){if(cache.has(id))return cache.get(id);const value=unpack(await base.request(base.rows(process.env.APPWRITE_ORDERS_COLLECTION_ID)+'/'+rowId(id)).catch(e=>e.status===404?undefined:Promise.reject(e)));if(value)cache.set(id,value);return value;},
    async byToken(token){const result=await base.request(base.rows(process.env.APPWRITE_ORDERS_COLLECTION_ID)+'?queries[]='+encodeURIComponent(JSON.stringify({method:'equal',attribute:'token',values:[token]})));return unpack(result.rows.find(row=>row.payload));},
    async create(order){await base.request(base.rows(process.env.APPWRITE_ORDERS_COLLECTION_ID), 'POST',{rowId:rowId(order.id),data:{token:order.token,payload:JSON.stringify(order),status:order.status,productId:'software',productName:'Software order',amountCents:order.amount_cents,trackId:'',createdAt:order.created_at,updatedAt:Date.now()}});cache.set(order.id,order);return order;},
    async setInvoice(id,data){const current=(await this.get(id))??{};const next={...current,track_id:data.trackId,payment_url:data.paymentUrl,expires_at:data.expiresAt,status:current.status==='creating'||!current.status?'pending':current.status};cache.set(id,next);await base.request(base.rows(process.env.APPWRITE_ORDERS_COLLECTION_ID)+'/'+rowId(id),'PATCH',{data:{payload:JSON.stringify(next),status:next.status,trackId:next.track_id,updatedAt:Date.now()}});return next;},
    async setStatus(id,status){const current=(await this.get(id))??{};const next={...current,status,paid_at:status==='paid'?(current.paid_at??Date.now()):current.paid_at};cache.set(id,next);await base.request(base.rows(process.env.APPWRITE_ORDERS_COLLECTION_ID)+'/'+rowId(id),'PATCH',{data:{payload:JSON.stringify(next),status,updatedAt:Date.now()}});return next;}
  };
}
