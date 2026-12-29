import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = resolve(process.env.KIT_DATA_DIR || fileURLToPath(new URL('../.factory-data/', import.meta.url)));
const path = resolve(dir, 'factory.sqlite');
if (!existsSync(path)) throw Error('没有找到正式库，请检查 KIT_DATA_DIR');
const folder = resolve(dir, 'backups');
mkdirSync(folder, { recursive: true, mode: 0o700 });
const dest = resolve(folder, new Date().toISOString().replaceAll(':', '-') + '.sqlite');
const db = new DatabaseSync(path, { readOnly: true });
try {
  await backup(db, dest);
  const copy = new DatabaseSync(dest, { readOnly: true });
  try {
    if (copy.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
      throw Error('备份完整性检查未通过');
    console.log('备份已校验，请转存至受控位置', dest);
  } finally {
    copy.close();
  }
} finally {
  db.close();
}
