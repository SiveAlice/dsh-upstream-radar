/**
 * 已安装版本解析：profile 精确版本 → node_modules package.json → （交给上层回退清单）。
 * 只读文件，不执行包管理器。
 */

import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** 只认 x.y / x.y.z 这类精确版本；范围、标签、git/file 规格一律不认。 */
export function exactVersion(spec) {
  const text = String(spec ?? '').trim()
  return /^\d+(?:\.\d+){1,3}$/.test(text) ? text : null
}

/** 扫描 profile，返回 { 小写包名: { version, source } }。 */
export async function readInstalledVersions({ profileDir, concurrency = 6 } = {}) {
  const versions = {}
  let mtimeMs = 0
  let deps = {}
  try {
    const pkgPath = join(profileDir, 'package.json')
    mtimeMs = (await stat(pkgPath)).mtimeMs
    const raw = JSON.parse(await readFile(pkgPath, 'utf8'))
    deps = raw.dependencies ?? {}
  } catch {
    return { versions, mtimeMs: 0 }
  }

  const pending = []
  for (const [name, spec] of Object.entries(deps)) {
    const exact = exactVersion(spec)
    if (exact) versions[name.toLowerCase()] = { version: exact, source: 'profile' }
    else pending.push(name)
  }

  let cursor = 0
  async function worker() {
    while (cursor < pending.length) {
      const name = pending[cursor]
      cursor += 1
      try {
        const meta = JSON.parse(await readFile(join(profileDir, 'node_modules', name, 'package.json'), 'utf8'))
        const version = exactVersion(meta?.version)
        if (version) versions[name.toLowerCase()] = { version, source: 'node_modules' }
      } catch {
        // 没装或读不到就跳过。
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker))
  return { versions, mtimeMs }
}

/** mtime 级缓存：profile 文件没变就不重复扫 node_modules。 */
let cache = { mtimeMs: -1, versions: {} }

export async function installedVersions(profileDir) {
  let mtimeMs = 0
  try {
    mtimeMs = (await stat(join(profileDir, 'package.json'))).mtimeMs
  } catch {
    return {}
  }
  if (mtimeMs === cache.mtimeMs) return cache.versions
  const result = await readInstalledVersions({ profileDir })
  cache = { mtimeMs, versions: result.versions }
  return cache.versions
}

/** 更新完成后调用，让下一次读取重新扫。 */
export function invalidateInstalledVersions() {
  cache = { mtimeMs: -1, versions: {} }
}
