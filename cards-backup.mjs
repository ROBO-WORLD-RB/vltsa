// Persists the cards SQLite database across serverless cold starts by snapshotting
// the whole file to Appwrite Storage. cards-store.mjs's SQL logic stays untouched —
// this just restores the file before it's opened, and re-uploads it after writes.
//
// Each snapshot gets a unique file id (never overwritten in place), and "latest" is
// whichever file has the newest $createdAt. This avoids ever having a window with zero
// good copies: a failed upload just leaves the previous snapshot as the latest. Older
// snapshots are pruned only after a new one is confirmed stored.
import { readFileSync, existsSync, writeFileSync } from 'node:fs';

const KEEP = 3; // snapshots to retain

function config(options = {}) {
  const endpoint = (options.endpoint ?? process.env.APPWRITE_ENDPOINT ?? '').replace(/\/$/, '');
  const project = options.project ?? process.env.APPWRITE_PROJECT_ID;
  const key = options.key ?? process.env.APPWRITE_API_KEY;
  const bucket = options.bucket ?? process.env.APPWRITE_CARDS_BACKUP_BUCKET_ID ?? 'cards_backups';
  return { endpoint, project, key, bucket };
}

export function cardsBackupEnabled(options = {}) {
  const c = config(options);
  return !!(c.endpoint && c.project && c.key && c.bucket);
}

// Vercel's "regions" pin in vercel.json isn't honored on every plan tier — a cold
// start can still land far from Appwrite's single-region endpoint (observed: Cape
// Town, ~180ms+ round trips). One attempt at a fixed timeout means an unlucky region
// or a brief network blip fails the whole request; retrying a couple of times is
// cheap against Vercel's generous function duration budget and catches most of it.
async function request(cfg, fetcher, route, init = {}, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fetcher(`${cfg.endpoint}${route}`, {
        ...init,
        headers: { 'X-Appwrite-Project': cfg.project, 'X-Appwrite-Key': cfg.key, ...(init.headers || {}) },
        signal: AbortSignal.timeout(init.timeout ?? 30000)
      });
    } catch (e) {
      lastError = e;
      if (i < attempts - 1) await new Promise(r => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw lastError;
}

async function listSnapshots(cfg, fetcher) {
  const params = new URLSearchParams();
  params.append('queries[]', JSON.stringify({ method: 'orderDesc', attribute: '$createdAt' }));
  params.append('queries[]', JSON.stringify({ method: 'limit', values: [20] }));
  const response = await request(cfg, fetcher, `/storage/buckets/${cfg.bucket}/files?${params}`);
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const error = new Error(`Appwrite list files failed (${response.status}): ${text.slice(0, 200)}`);
    error.status = response.status;
    throw error;
  }
  const body = await response.json();
  return body.files ?? [];
}

// Returns true if a snapshot was restored, false if there genuinely is none yet (first
// ever run). Throws on any real failure (auth, network, bucket missing) — callers must
// NOT treat a thrown error as "fresh start", since that would silently serve an empty
// catalogue over a perfectly good existing snapshot that was just unreachable.
export async function downloadCardsSnapshot(destPath, options = {}) {
  const cfg = config(options);
  if (!cfg.endpoint || !cfg.project || !cfg.key) return false;
  const fetcher = options.fetcher ?? fetch;
  const files = await listSnapshots(cfg, fetcher);
  if (files.length === 0) return false; // legitimately nothing backed up yet
  const latest = files[0];
  const response = await request(cfg, fetcher, `/storage/buckets/${cfg.bucket}/files/${latest.$id}/view`, { timeout: 45000 });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const error = new Error(`Appwrite file download failed (${response.status}): ${text.slice(0, 200)}`);
    error.status = response.status;
    throw error;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  writeFileSync(destPath, bytes);
  return true;
}

export async function uploadCardsSnapshot(srcPath, options = {}) {
  const cfg = config(options);
  if (!cfg.endpoint || !cfg.project || !cfg.key) return false;
  if (!existsSync(srcPath)) throw new Error('cards-backup: source file does not exist');
  const fetcher = options.fetcher ?? fetch;
  const fileId = `cards-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const bytes = readFileSync(srcPath);
  const form = new FormData();
  form.append('fileId', fileId);
  form.append('file', new Blob([bytes], { type: 'application/x-sqlite3' }), 'cards.sqlite');
  const response = await request(cfg, fetcher, `/storage/buckets/${cfg.bucket}/files`, { method: 'POST', body: form, timeout: 60000 });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    const error = new Error(`Appwrite upload failed (${response.status}): ${text.slice(0, 200)}`);
    error.status = response.status;
    throw error;
  }
  // Only now, with the new snapshot confirmed stored, prune old ones beyond KEEP.
  try {
    const files = await listSnapshots(cfg, fetcher);
    for (const stale of files.slice(KEEP)) {
      await request(cfg, fetcher, `/storage/buckets/${cfg.bucket}/files/${stale.$id}`, { method: 'DELETE', timeout: 15000 }).catch(() => {});
    }
  } catch { /* pruning is best-effort; a missed cleanup never loses data */ }
  return true;
}
