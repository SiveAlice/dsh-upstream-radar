/**
 * 巡检核心：加载来源 → 并发检查 → 判定 → 写账本。
 * 只依赖端口（ledger / checkers），可在任何宿主里跑。
 */

import { readFile } from 'node:fs/promises'
import { itemKey, compareVersions, riskOf, relevanceOf, summarize, behindScore, normalizeTag, isPrerelease, compareNumeric } from './rules.js'
import { checkSource, probeCommand } from './checkers.js'
import { probeLocalVersions } from './tools.js'
import { discoverRepos, applyOwnerAliases, resolveRepoIdentities } from './discover.js'
import { mergeSources, ORIGIN } from './sources.js'

const DEFAULT_SOURCES_FILE = ''

/** 有并发上限的 map。 */
async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(runners)
  return results
}

/**
 * 用已安装版本对账：装到位（本地 ≥ 上游）的更新条目自动收掉。
 * 返回改动的条数，供宿主决定是否落盘。
 */
export function reconcileUpdatedItems(value, installed = {}) {
  let changed = 0
  for (const item of value.items ?? []) {
    if (item.kind !== 'update') continue
    const source = (value.sources ?? []).find(entry => entry.id === item.sourceId)
    if (!source?.name) continue
    const hit = installed[String(source.name).toLowerCase()]
    if (!hit?.version) continue
    if (item.status === 'new' && compareNumeric(hit.version, item.remote) >= 0) {
      item.status = 'updated'
      item.local = hit.version
      item.resolvedAt = new Date().toISOString()
      item.resolvedBy = 'installed'
      changed += 1
    } else if (item.status === 'updated' && item.local !== hit.version) {
      // 已经收掉的条目，本地版本也顺手纠正，避免历史记录里显示旧值。
      item.local = hit.version
      changed += 1
    }
  }
  return changed
}

/** 把 tool-sources.json 的条目规范化成检查用来源。 */
export function normalizeSources(json) {
  const entries = Array.isArray(json?.entries) ? json.entries : []
  return entries
    .filter(entry => entry && entry.name)
    .map((entry, index) => {
      const isPlugin = entry.kind === 'plugin'
      return {
        id: `${entry.kind ?? 'source'}:${entry.name}:${index}`,
        type: isPlugin ? 'npm' : 'repo',
        kind: entry.kind ?? 'source',
        name: entry.name,
        repo: entry.repo ?? '',
        local: entry.version ?? '',
        url: isPlugin
          ? `https://www.npmjs.com/package/${entry.name}`
          : `https://github.com/${entry.repo ?? ''}`,
        group: entry.kind === 'plugin' ? '插件' : entry.kind === 'runtime' ? '工具' : '库与框架',
        cadence: '每次',
        muted: false,
        origin: ORIGIN.manifest,
      }
    })
}

/**
 * 历史裁剪：巡检与发现各自保留最近 keep 轮。
 * 不能按总轮次裁剪——连跑两次巡检会把发现那一轮挤掉，新发现列表就空了。
 */
export function pruneHistory(value, keep) {
  const buckets = new Map()
  for (const run of value.runs ?? []) {
    const bucket = run.scope === '新仓库' ? 'discovery' : 'check'
    if (!buckets.has(bucket)) buckets.set(bucket, [])
    buckets.get(bucket).push(run)
  }
  const kept = []
  for (const list of buckets.values()) kept.push(...list.slice(0, keep))
  kept.sort((a, b) => Date.parse(b.endedAt ?? b.startedAt ?? 0) - Date.parse(a.endedAt ?? a.startedAt ?? 0))
  value.runs = kept
  const ids = new Set(kept.map(run => run.id))
  value.items = value.items.filter(item => item.kind !== 'discovery' || (item.runId && ids.has(item.runId)))
  return value
}

export function createRadar({
  ledger,
  sourcesFile = DEFAULT_SOURCES_FILE,
  log = () => {},
  getAliases = () => ({}),
  getRepoIds = () => ({}),
  getInstalledVersions = async () => ({}),
  getInstalledSources = async () => [],
  getSourceOptions = () => ({}),
}) {
  async function loadSources() {
    const file = typeof sourcesFile === 'function' ? sourcesFile() : sourcesFile
    // 清单可以不存在（新用户只靠自动收录），读失败按空清单处理，不炸巡检。
    let manifestJson = { entries: [] }
    if (file) {
      try {
        manifestJson = JSON.parse(await readFile(file, 'utf8'))
      } catch (error) {
        log?.(`来源清单读取失败（${file}）：${error?.message ?? error}`)
      }
    }
    const options = getSourceOptions?.() ?? {}
    const manual = (options.manualSources ?? []).map((entry, index) => ({
      id: `manual:${entry.name}:${index}`,
      type: entry.type === 'tool' ? 'tool' : entry.type === 'npm' ? 'npm' : 'repo',
      kind: entry.type === 'tool' ? 'runtime' : 'plugin',
      name: entry.name,
      repo: entry.repo ?? '',
      probe: entry.probe ?? '',
      local: entry.version ?? '',
      url: entry.repo ? `https://github.com/${entry.repo}` : `https://www.npmjs.com/package/${entry.name}`,
      group: entry.type === 'tool' ? '工具' : '插件',
      cadence: '每次',
      muted: false,
      origin: ORIGIN.manual,
    }))

    const installedSources = options.autoInclude === false ? [] : ((await getInstalledSources?.()) ?? [])
    // 三路合并：清单 > 自动收录 > 手动添加
    const merged = mergeSources({
      manifest: normalizeSources(manifestJson),
      installed: installedSources,
      manual,
      exclude: options.excludeNames ?? [],
      autoInclude: options.autoInclude !== false,
    })

    // owner 改名后，用别名把旧名纠正成新名。
    const sources = applyOwnerAliases(merged, getAliases())
    // 把上次核对到的仓库数字 ID 挂上（没有就不挂）。
    const ids = getRepoIds() ?? {}
    for (const source of sources) {
      const id = ids[String(source.repo ?? '').toLowerCase()]
      if (id) source.repoId = id
    }
    // 插件本地版本以实际安装为准；读不到才回退清单值。
    const installed = (await getInstalledVersions?.()) ?? {}
    for (const source of sources) {
      if (source.kind !== 'plugin') continue
      const hit = installed[String(source.name).toLowerCase()]
      if (hit?.version) {
        source.local = hit.version
        source.localSource = hit.source
      }
    }
    return sources
  }

  /**
   * 跑一次巡检。返回本次 run 摘要。
   * @param {{scope?: string, limit?: number, sources?: Array, sourceIds?: string[]}} options
   */
  async function check({ limit = 0, sources: injected, sourceIds, keepRuns = 2 } = {}) {
    const startedAt = new Date().toISOString()
    const ledgerValue = await ledger.read()
    const sources = injected ?? (await loadSources())
    // 已卸载的自动收录来源：保留并标 missing，连续两轮后才丢弃。
    // 关闭自动收录、或名称被排除时，不做 missing 判定（那不是卸载）。
    const sourceOptions = getSourceOptions?.() ?? {}
    const autoInclude = sourceOptions.autoInclude !== false
    const excluded = new Set((sourceOptions.excludeNames ?? []).map(name => String(name).toLowerCase()))
    const stale = autoInclude
      ? (ledgerValue.sources ?? []).filter(source =>
        source.origin === ORIGIN.installed
        && String(source.name) !== String(sourceOptions.selfName ?? '')
        && !excluded.has(String(source.name).toLowerCase())
        && !sources.some(current => current.origin === ORIGIN.installed
          && String(current.name).toLowerCase() === String(source.name).toLowerCase()))
      : []
    for (const old of stale) {
      const missCount = (Number(old.missCount) || 0) + 1
      if (missCount >= 2) continue
      sources.push({ ...old, missing: true, missCount })
    }

    // 用本机真实版本覆盖清单里的静态值；探不到就保留。
    const probed = await probeLocalVersions(sources.map(source => source.name))
    for (const source of sources) {
      if (probed[source.name]) source.local = probed[source.name]
    }
    // 手动添加的工具：跑它自己的探测命令拿本地版本。
    for (const source of sources) {
      if (source.type !== 'tool' || !source.probe) continue
      try {
        const info = await probeCommand(source.probe)
        if (info?.version) source.local = info.version
      } catch {
        // 探测失败就保留空版本。
      }
    }
    let targets = (limit > 0 ? sources.slice(0, limit) : sources).filter(source => !source.missing)
    if (Array.isArray(sourceIds) && sourceIds.length > 0) {
      const wanted = new Set(sourceIds)
      targets = targets.filter(source => wanted.has(source.id))
    }

    ledgerValue.sources = sources

    const results = await mapLimit(targets, 6, async source => {
      if (source.muted) return { source, skipped: true }
      try {
        const remote = await checkSource(source)
        return { source, remote }
      } catch (error) {
        return { source, error: error?.message ?? String(error) }
      }
    })

    const runId = `run-${Date.now()}`
    const errors = []
    const skipped = []
    const seen = new Set()
    let found = 0

    for (const result of results) {
      if (result.skipped) continue
      const { source, remote, error } = result
      if (error) {
        errors.push({ sourceId: source.id, name: source.name, reason: error })
        continue
      }
      if (remote?.skipped) {
        skipped.push({ sourceId: source.id, name: source.name, reason: remote.reason })
        continue
      }
      if (source.kind === 'core') {
        skipped.push({ sourceId: source.id, name: source.name, reason: 'DSH 核心不监控' })
        continue
      }
      if (isPrerelease(remote.version)) {
        skipped.push({ sourceId: source.id, name: source.name, reason: `预发布版本 ${remote.version}` })
        continue
      }

      const hints = [source.name, String(source.repo ?? '').split('/').pop()]
      const remoteVersion = normalizeTag(remote.version, hints)
      if (!remoteVersion) {
        skipped.push({ sourceId: source.id, name: source.name, reason: '版本号无法识别' })
        continue
      }
      // 上游 tag 常比本地旧（老项目的 latest release）；不报倒退。
      if (compareNumeric(remoteVersion, source.local) <= 0) continue

      const level = compareVersions(source.local, remoteVersion)
      if (level === 'same') continue

      const key = itemKey(source.id, remoteVersion)
      const existing = ledgerValue.items.find(item => item.key === key)
      if (existing) {
        // 同一版本已经报过：保留原状态，只刷新说明。
        existing.summary = summarize(remote.notes) || existing.summary
        seen.add(key)
        continue
      }

      const relevant = relevanceOf(remote.notes, source.name)
      const { risk, reason } = riskOf({ level, source: source.kind, notes: remote.notes })
      ledgerValue.items.unshift({
        key,
        runId,
        sourceId: source.id,
        name: source.name,
        kind: 'update',
        local: source.local,
        remote: remoteVersion,
        level,
        behind: behindScore(level),
        summary: summarize(remote.notes),
        relevant,
        risk,
        riskReason: reason,
        url: remote.url ?? source.url,
        firstSeen: startedAt,
        status: 'new',
      })
      found += 1
      seen.add(key)
    }

    // 全量扫描时，这一轮没再出现的更新视为已解决，从列表退出。
    const fullScan = !Array.isArray(sourceIds) || sourceIds.length === 0
    if (fullScan) {
      for (const item of ledgerValue.items) {
        if (item.kind === 'update' && item.status === 'new' && !seen.has(item.key)) {
          item.status = 'resolved'
        }
      }
    }

    ledgerValue.items = ledgerValue.items.slice(0, 300)

    const run = {
      id: runId,
      startedAt,
      endedAt: new Date().toISOString(),
      scope: '全量',
      total: targets.length,
      found,
      newThings: 0,
      failed: errors.length,
      skipped: skipped.length,
      skippedReasons: skipped,
      errors,
    }
    ledgerValue.runs.unshift(run)
    // 巡检与发现各自保留最近 keepRuns 轮；被裁掉的发现轮次，其条目一并清掉。
    const keep = Math.min(5, Math.max(1, Number(keepRuns) || 2))
    pruneHistory(ledgerValue, keep)
    ledgerValue.runs = ledgerValue.runs.slice(0, 100)
    ledgerValue.updatedAt = run.endedAt

    await ledger.write(ledgerValue)
    await ledger.pruneBackups?.()
    log(`[upstream-radar] 巡检完成：${targets.length} 源，${found} 条变化，${errors.length} 失败`)

    return { run, ledger: ledgerValue }
  }

  /** 忽略某个版本：只影响这一条，上游发新版会重新出现。 */
  async function ignore(key) {
    const value = await ledger.read()
    const item = value.items.find(entry => entry.key === key)
    if (!item) return { ok: false, error: '没有这条记录' }
    item.status = 'ignored'
    await ledger.write(value)
    return { ok: true }
  }

  /** 找最近新建的仓库，写进「新仓库」。增量：给 since 就只看这之后。 */
  async function discover({ days = 30, perOwner = 100, since, exclude = [], keepRuns = 2 } = {}) {
    const value = await ledger.read()
    const stored = (value.sources ?? []).filter(source => !source.missing)
    const sources = stored.length ? stored : await loadSources()
    const runId = `discover-${Date.now()}`
    let outcome
    try {
      outcome = await discoverRepos({ sources, days, perOwner, since, exclude })
    } catch (error) {
      return { ok: false, error: error?.message ?? String(error) }
    }
    const found = outcome.found ?? []
    // 逐仓库核对当前全名：抓 owner 不变、仓库改名的情况。
    let identity = { aliases: {}, ids: {} }
    try {
      identity = await resolveRepoIdentities(sources)
    } catch {
      // 核对失败不影响本轮发现。
    }
    const aliases = { ...(outcome.ownerAliases ?? {}), ...(identity.aliases ?? {}) }

    let added = 0
    for (const repo of found) {
      // 用数字 ID 做键：仓库或 owner 改名不会变成「新发现」。
      const key = `discovery:${repo.id}`
      const existing = value.items.find(item => item.key === key)
      if (existing) {
        existing.name = repo.fullName
        existing.url = repo.url
        continue
      }
      value.items.unshift({
        key,
        runId,
        repoId: repo.id,
        sourceId: 'discovery',
        name: repo.fullName,
        kind: 'discovery',
        local: '',
        remote: String(repo.createdAt).slice(0, 10),
        level: 'new',
        behind: 0,
        summary: summarize(repo.description || ''),
        relevant: relevanceOf(repo.description || '', repo.fullName),
        risk: 'green',
        riskReason: '新出现的仓库',
        url: repo.url,
        firstSeen: new Date().toISOString(),
        status: 'new',
      })
      added += 1
    }

    value.runs.unshift({
      id: runId,
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      scope: '新仓库',
      cutoff: outcome.cutoff,
      total: (sources ?? []).length,
      found: added,
      newThings: added,
      failed: 0,
      errors: [],
    })
    // 只留最近 keepRuns 轮（巡检/发现分开算）；被裁掉的发现轮次，其条目一并清理。
    const keep = Math.min(5, Math.max(1, Number(keepRuns) || 2))
    pruneHistory(value, keep)
    await ledger.write(value)
    return { ok: true, added, scanned: found.length, cutoff: outcome.cutoff, aliases, repoIds: identity.ids ?? {}, ownerAliases: aliases }
  }

  return { check, discover, ignore, loadSources }
}
