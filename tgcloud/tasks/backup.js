// tasks/backup.js — daily owner backup (see tgcloud.jsonc, cron "0 4 * * *").
// Fiona parity: scheduled backups with /backupstatus + /startbackup /stopbackup.
// Telegram keeps the DM history, so no local rotation is needed (Fiona kept 3 files).
// Sends a full JSON export of the database to the owner.
import { api, InputFile } from 'sdk';
import { store } from '../lib/core.js';
import { getOwnerId } from '../lib/config.js';

export default async function () {
  const enabled = await store.metaGet('backup_enabled').catch(() => null);
  if (enabled === '0') return { skipped: 'disabled' };
  const ownerId = await getOwnerId(store);
  if (!ownerId) return { skipped: 'no-owner' };
  const dump = await store.exportAll();
  const bytes = new TextEncoder().encode(JSON.stringify(dump, null, 2));
  await store.metaSet('backup_lastrun', String(Math.floor(Date.now() / 1000)));
  try {
    const rawLog = await store.metaGet('backup_log').catch(() => null);
    const blog = rawLog ? JSON.parse(rawLog) : [];
    blog.push({ at: Math.floor(Date.now() / 1000), size: bytes.length, kind: 'auto' });
    await store.metaSet('backup_log', JSON.stringify(blog.slice(-12)));
  } catch { /* non-fatal */ }
  await api.sendDocument({
    chat_id: ownerId,
    document: new InputFile(bytes, `summon-backup-${new Date().toISOString().slice(0, 10)}.json`),
    caption: '💾 Daily Summon Bot backup (auto). Check /backupstatus · disable with /stopbackup.',
  });
  return { sent: bytes.length };
}
