/** Run with Studio closed: node scripts/install-moody.mjs <path to existing AI-Cut/app.db> */
import { DatabaseSync } from 'node:sqlite'
import { realpathSync } from 'node:fs'
import { moodyProfiles } from './moody-profiles.mjs'

if (!process.argv[2]) throw new Error('请指定剧流现有 app.db 的完整路径')
const db = new DatabaseSync(realpathSync(process.argv[2]))
try {
  db.exec('BEGIN IMMEDIATE')
  const row = db.prepare("SELECT value FROM kv WHERE key='settings'").get()
  const settings = JSON.parse(row?.value ?? 'null')
  if (!Array.isArray(settings?.images)) throw new Error('未找到剧流图片接入列表')
  const added = moodyProfiles.filter(p => !settings.images.some(old => old.id === p.id || old.name === p.name))
  if (added.length) {
    settings.images.push(...added)
    db.prepare("UPDATE kv SET value=?, updated_at=? WHERE key='settings'").run(JSON.stringify(settings), Date.now())
  }
  db.exec('COMMIT')
  console.log('新增接入', added.map(p => p.name), '图片接入总数', settings.images.length)
} finally {
  db.close()
}
