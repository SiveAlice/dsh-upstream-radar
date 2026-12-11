/**
 * 来源合并：清单（人工）→ 已安装插件（自动）→ 手动添加（工具等）。
 * 纯函数，便于单测。
 */

export const ORIGIN = {
  manifest: 'manifest',
  installed: 'installed',
  manual: 'manual',
}

/** 从 package.json 的 repository 字段推导 GitHub owner/repo。 */
export function repoFromUrl(url) {
  const text = String(url ?? '').trim()
  if (!text) return ''
  // 覆盖 git+https://、https://、ssh://git@、git:// 等形态
  const match = text.match(/github\.com[\/:]([^\/\s:]+)\/([^\/\s#?]+?)(?:\.git)?(?:[#?].*)?$/i)
  return match ? `${match[1]}/${match[2]}` : ''
}

/**
 * 合并三路来源。
 * 优先级：manifest > installed > manual；exclude 只作用于自动/手动。
 */
export function mergeSources({ manifest = [], installed = [], manual = [], exclude = [], autoInclude = true } = {}) {
  const excluded = new Set((exclude ?? []).map(name => String(name).toLowerCase()))
  const byName = new Map()

  for (const source of manifest) {
    byName.set(String(source.name).toLowerCase(), { ...source, origin: source.origin ?? ORIGIN.manifest })
  }

  if (autoInclude) {
    for (const source of installed) {
      const key = String(source.name).toLowerCase()
      if (byName.has(key) || excluded.has(key)) continue
      byName.set(key, source)
    }
  }

  for (const source of manual) {
    const key = String(source.name).toLowerCase()
    if (byName.has(key) || excluded.has(key)) continue
    byName.set(key, source)
  }

  return [...byName.values()]
}
