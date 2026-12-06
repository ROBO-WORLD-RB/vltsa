// Persists the cards SQLite database across serverless cold starts by snapshotting
// the whole file to Appwrite Storage. cards-store.mjs's SQL logic stays untouched —
// this just restores the file before it's opened, and re-uploads it after writes.
import { readFileSync, existsSync } from 'node:fs';

const FILE_ID = 'cards-latest';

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

export async function downloadCardsSnapshot(destPath, options = {}) {
  const { endpoint, project, key, bucket } = config(options);
  if (!endpoint || !project || !key) return false;
  const fetcher = options.fetcher ?? fetch;
  const response = await fetcher(`${endpoint}/storage/buckets/${bucket}/files/${FILE_ID}/view`, {
    headers: { 'X-Appwrite-Project': project, 'X-Appwrite-Key': key },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) return false; // no snapshot yet (404) or other issue: start fresh
  const bytes = Buffer.from(await response.arrayBuffer());
  const { writeFileSync } = await import('node:fs');
  writeFileSync(destPath, bytes);
  return true;
}

export async function uploadCardsSnapshot(srcPath, options = {}) {
  const { endpoint, project, key, bucket } = config(options);
  if (!endpoint || !project || !key || !existsSync(srcPath)) return false;
  const fetcher = options.fetcher ?? fetch;
  const headers = { 'X-Appwrite-Project': project, 'X-Appwrite-Key': key };
  // Appwrite Storage files are immutable blobs: replace by deleting then recreating the same id.
  await fetcher(`${endpoint}/storage/buckets/${bucket}/files/${FILE_ID}`, { method: 'DELETE', headers, signal: AbortSignal.timeout(15000) })
    .catch(() => {}); // ignore if it doesn't exist yet
  const bytes = readFileSync(srcPath);
  const form = new FormData();
  form.append('fileId', FILE_ID);
  form.append('file', new Blob([bytes], { type: 'application/x-sqlite3' }), 'cards.sqlite');
  const response = await fetcher(`${endpoint}/storage/buckets/${bucket}/files`, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(30000) });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    console.error('[cards-backup] upload failed', response.status, text.slice(0, 200));
    return false;
  }
  return true;
}
