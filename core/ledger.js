/**
 * 账本：唯一事实源。纯 JSON，原子写，写前备份。
 * 不依赖宿主 API，路径由调用方给出。
 */

import { mkdir, readFile, writeFile, rename, copyFile, readdir, unlink } from 'node:fs/promises'
import { join, dirname } from 'node:path'

const EMPTY = { schemaVersion: 1, sources: [], runs: [], items: [], actions: [], reports: [] }

export function createLedger(paths) {
  const { file } = paths

  async function read() {
    try {
      const raw = await readFile(file, 'utf8')
      const parsed = JSON.parse(raw)
      return migrate(parsed)
    } catch (error) {
      if (error?.code === 'ENOENT') return structuredClone(EMPTY)
      // 账本损坏：保留现场，返回空账本，由上层提示。
      throw Object.assign(new Error('账本读取失败'), { cause: error, corrupt: true })
    }
  }

  async function write(ledger) {
    await mkdir(dirname(file), { recursive: true })
    await backup()
    const temp = `${file}.tmp`
    await writeFile(temp, JSON.stringify(ledger, null, 2), 'utf8')
    await rename(temp, file)
  }

  async function backup() {
    try {
      await copyFile(file, `${file}.bak-${new Date().toISOString().slice(0, 10)}`)
    } catch {
      // 首次写入没有旧文件，忽略。
    }
  }

  /** 只保留最近 7 份备份。 */
  async function pruneBackups() {
    try {
      const dir = dirname(file)
      const names = (await readdir(dir)).filter(name => name.startsWith('ledger.json.bak-')).sort()
      const extra = names.slice(0, Math.max(0, names.length - 7))
      for (const name of extra) await unlink(join(dir, name))
    } catch {
      // 清理失败不影响主流程。
    }
  }

  return { read, write, backup, pruneBackups }
}

/** 结构迁移：以后每改一次 schema 追加一步。 */
export function migrate(ledger) {
  const next = { ...EMPTY, ...ledger }
  if (!Array.isArray(next.sources)) next.sources = []
  if (!Array.isArray(next.runs)) next.runs = []
  if (!Array.isArray(next.items)) next.items = []
  if (!Array.isArray(next.actions)) next.actions = []
  if (!Array.isArray(next.reports)) next.reports = []
  next.schemaVersion = next.schemaVersion ?? 1
  return next
}
