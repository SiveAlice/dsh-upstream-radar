/**
 * 已安装插件 → 来源。只读 profile 与 node_modules，不跑包管理器。
 */

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { repoFromUrl, ORIGIN } from './sources.js'

/** 一个包是否算 DSH 插件：manifest 里有 dsh 字段。 */
function isPlugin(meta) {
  return Boolean(meta && typeof meta === 'object' && meta.dsh)
}

/**
 * 列出 profile 里已安装的插件来源。
 * @returns {Promise<Array>} 合并用的来源数组
 */
export async function installedPluginSources({ profileDir }) {
  let deps = {}
  try {
    const raw = JSON.parse(await readFile(join(profileDir, 'package.json'), 'utf8'))
    deps = raw.dependencies ?? {}
  } catch {
    return []
  }

  const sources = []
  for (const name of Object.keys(deps)) {
    // 本插件自己不稳定发布在 npm 上，扫描它只会多一条 skip。
    if (name === 'dsh-upstream-radar') continue
    try {
      const meta = JSON.parse(await readFile(join(profileDir, 'node_modules', name, 'package.json'), 'utf8'))
      if (!isPlugin(meta)) continue
      const repo = repoFromUrl(meta.repository?.url ?? meta.repository ?? meta.homepage)
      sources.push({
        id: `auto:${name}`,
        type: 'npm',
        kind: 'plugin',
        name,
        repo,
        local: String(meta.version ?? ''),
        url: repo ? `https://github.com/${repo}` : `https://www.npmjs.com/package/${name}`,
        group: '插件',
        cadence: '每次',
        muted: false,
        origin: ORIGIN.installed,
      })
    } catch {
      // 没装或读不到，跳过。
    }
  }
  return sources
}
