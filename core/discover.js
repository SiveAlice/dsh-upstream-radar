/**
 * 新仓库发现。
 *
 * 语义（重要）：
 * - 「窗口」= 仓库创建时间落在某个时间点之后，不是「最近 N 天内的活动」。
 * - 去重用 GitHub 数字 ID：仓库/owner 改名时 ID 不变，不会误报成新仓库。
 * - owner 改名会被检测出来，交给上层写进别名表，来源清单自动跟着改。
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const DAY_MS = 24 * 3600 * 1000

/** gh 路径：宿主按“设置 → 环境变量 → PATH”解析后注入。 */
let ghPath = process.env.DSH_GH_PATH || ''

export function configureDiscover({ ghPath: next } = {}) {
  if (typeof next === 'string') ghPath = next
}

function ghBin() {
  if (!ghPath) {
    const error = new Error('GH_UNAVAILABLE')
    error.code = 'GH_UNAVAILABLE'
    throw error
  }
  return ghPath
}

/** 从来源里收集需要观察的 owner（个人或组织）。 */
export function ownersOf(sources) {
  const repos = new Set()
  for (const source of sources ?? []) {
    if (source?.repo && String(source.repo).includes('/')) repos.add(String(source.repo).toLowerCase())
  }
  const owners = new Set()
  for (const repo of repos) owners.add(repo.split('/')[0])
  return [...owners]
}

/** 取一个 owner 最近创建的仓库（按创建时间倒序），带数字 ID。 */
async function recentRepos(owner, limit = 100, timeoutMs = 20000) {
  const { stdout } = await run(
    ghBin(),
    [
      'api',
      `users/${owner}/repos?sort=created&direction=desc&per_page=${limit}`,
      '--jq',
      '.[] | select(.fork == false) | [.id, .full_name, .html_url, .created_at, (.description // "")] | @tsv',
    ],
    { timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
  )
  return String(stdout).trim().split('\n').filter(Boolean).map(line => {
    const [id, fullName, url, createdAt, description] = line.split('\t')
    return { id: String(id), fullName, url, createdAt, description }
  })
}

/**
 * 找 cutoff 之后新建、且不在已知清单里的仓库。
 * @param {object} options
 * @param {Array} options.sources 已知来源
 * @param {number} [options.days] 首次运行的基线天数
 * @param {string} [options.since] 上次运行时间（ISO）；给了就用增量
 * @returns {Promise<{found: Array, cutoff: number, ownerAliases: Record<string,string>}>}
 */
export async function discoverRepos({ sources, days = 30, since, perOwner = 100, timeoutMs = 20000, exclude = [] } = {}) {
  const excluded = new Set((exclude ?? []).map(name => String(name).toLowerCase()))
  const owners = ownersOf(sources).filter(owner => !excluded.has(owner))
  const known = new Set((sources ?? []).map(source => String(source.repo ?? '').toLowerCase()).filter(Boolean))

  const sinceMs = since ? Date.parse(since) : Number.NaN
  // 增量时留一天重叠，避免时区/写入时间的边界漏项。
  const cutoff = Number.isFinite(sinceMs)
    ? Math.max(0, sinceMs - DAY_MS)
    : Date.now() - days * DAY_MS

  const found = []
  const ownerAliases = {}
  let cursor = 0

  async function worker() {
    while (cursor < owners.length) {
      const owner = owners[cursor]
      cursor += 1
      try {
        const repos = await recentRepos(owner, perOwner, timeoutMs)
        // owner 改名：查询用旧名，返回的全名带了新 owner。
        for (const repo of repos) {
          const actualOwner = String(repo.fullName).split('/')[0].toLowerCase()
          if (actualOwner && actualOwner !== owner) {
            ownerAliases[owner] = actualOwner
            break
          }
        }
        for (const repo of repos) {
          const key = String(repo.fullName).toLowerCase()
          if (known.has(key)) continue
          const created = Date.parse(repo.createdAt)
          if (!Number.isFinite(created) || created < cutoff) continue
          found.push({ owner, ...repo })
        }
      } catch {
        // 单个 owner 失败不影响整体。
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(4, owners.length) }, worker))
  found.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  return { found, cutoff, ownerAliases }
}

/** 把 owner 别名套到来源的 repo 上。 */
export function applyOwnerAliases(sources, aliases) {
  if (!aliases || Object.keys(aliases).length === 0) return sources
  return (sources ?? []).map(source => {
    if (!source?.repo || !String(source.repo).includes('/')) return source
    const full = String(source.repo).toLowerCase()
    // 先看整仓级别的别名（key 带斜杠），再看 owner 级别。
    if (aliases[full]) {
      const repo = aliases[full]
      return {
        ...source,
        repo,
        url: source.type === 'npm' ? source.url : `https://github.com/${repo}`,
      }
    }
    const [owner, rest] = String(source.repo).split('/')
    const next = aliases[owner.toLowerCase()]
    if (!next) return source
    const repo = `${next}/${rest}`
    return {
      ...source,
      repo,
      url: source.type === 'npm' ? source.url : `https://github.com/${repo}`,
    }
  })
}

/**
 * 逐仓库解析当前全名与数字 ID。
 * 仓库改名（owner 不变）靠这个抓：API 会返回新全名。
 * @returns {Promise<{aliases: Record<string,string>, ids: Record<string,string>}>}
 */
export async function resolveRepoIdentities(sources, { timeoutMs = 15000, concurrency = 6 } = {}) {
  const targets = [...new Set((sources ?? [])
    .map(source => String(source.repo ?? ''))
    .filter(repo => repo.includes('/')))]
  const aliases = {}
  const ids = {}
  let cursor = 0

  async function worker() {
    while (cursor < targets.length) {
      const repo = targets[cursor]
      cursor += 1
      try {
        const { stdout } = await run(
          ghBin(),
          ['api', `repos/${repo}`, '--jq', '[.id, .full_name] | @tsv'],
          { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 },
        )
        const [id, fullName] = String(stdout).trim().split('\t')
        if (!id || !fullName) continue
        ids[repo.toLowerCase()] = String(id)
        if (fullName.toLowerCase() !== repo.toLowerCase()) {
          aliases[repo.toLowerCase()] = fullName
        }
      } catch {
        // 单个仓库查不到就跳过（改名后旧名失效时会走到这里）。
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, worker))
  return { aliases, ids }
}
