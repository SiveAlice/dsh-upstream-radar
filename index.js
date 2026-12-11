/**
 * 上游雷达 · Host 半。
 * 职责：装配核心、暴露 /api/upstream-radar 路由、投递报告、执行更新。
 * 只在这一层认识 DSH 的 API（agents / webServer / pluginManager），核心层保持可移植。
 *
 * 路由两种：GET 用 resource（Fetch 风格），POST 用原生 handler
 * （宿主对 resource 路由只放行 GET/HEAD）。
 */

import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, readFile, writeFile, copyFile, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createLedger } from './core/ledger.js'
import { createRadar, reconcileUpdatedItems } from './core/index.js'
import { buildReportPrompt } from './core/report.js'
import { buildUpdatePrompt } from './core/update-prompt.js'
import { installedVersions, invalidateInstalledVersions } from './core/installed.js'
import { installedPluginSources } from './core/installed-sources.js'
import { existsSync } from 'node:fs'
import { resolveRuntime, LEGACY } from './core/resolve.js'
import { configureCheckers } from './core/checkers.js'
import { configureDiscover } from './core/discover.js'

const run = promisify(execFile)

export const name = 'upstream-radar'
export const inject = ['webServer']

const API_BASE = '/api/upstream-radar'
const SELF_NAME = 'dsh-upstream-radar'
const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url))

export function apply(ctx, config = {}) {
  // 路径解析：旧数据优先，其次环境变量，最后新装默认。
  const runtime = resolveRuntime({
    pluginDir: PLUGIN_DIR,
    home: process.env.USERPROFILE ?? process.env.HOME ?? '',
  })
  const dir = runtime.dataDir
  const WORKSPACE = process.env.DSH_WORKSPACE || LEGACY.workspace || (process.env.USERPROFILE ?? process.cwd())
  const PROFILE_DIR = runtime.profileDir
  const ledgerPath = join(dir, 'ledger.json')
  const settingsPath = join(dir, 'settings.json')
  const backupDir = join(dir, 'backups')

  const ledger = createLedger({ file: ledgerPath })

  // 升级前留一份原样快照，出问题可直接盖回。
  void (async () => {
    try {
      const markerDir = join(dir, 'pre-upgrade-1.0.1')
      if (existsSync(join(markerDir, '.done'))) return
      await mkdir(markerDir, { recursive: true })
      for (const file of ['settings.json', 'ledger.json']) {
        try {
          await copyFile(join(dir, file), join(markerDir, file))
        } catch {
          // 文件不存在就跳过。
        }
      }
      await writeFile(join(markerDir, '.done'), new Date().toISOString(), 'utf8')
    } catch {
      // 备份失败不影响启动。
    }
  })()
  // owner 改名别名：扫描时自动累积，来源里的旧名会被纠正成新名。
  const radar = createRadar({
    ledger,
    // 清单路径可配置；为空表示新用户只靠自动收录。
    sourcesFile: () => settings.sourcesFile?.trim() || runtime.sourcesFile,
    getAliases: () => settings.repoAliases ?? {},
    getRepoIds: () => settings.repoIds ?? {},
    getInstalledVersions: () => installedVersions(PROFILE_DIR),
    getInstalledSources: () => installedPluginSources({ profileDir: PROFILE_DIR }),
    getSourceOptions: () => ({
      autoInclude: settings.autoIncludePlugins !== false,
      excludeNames: settings.excludeNames ?? [],
      manualSources: settings.manualSources ?? [],
      selfName: SELF_NAME,
    }),
  })

  /** 当前生效的 gh / pwsh / 体检脚本。 */
  const ghBin = () => settings.ghPath?.trim() || runtime.gh
  const pwshBin = () => settings.pwshPath?.trim() || runtime.pwsh
  const healthScript = () => settings.healthCheckPath?.trim() || runtime.healthCheck

  let settings = {
    reportSessionId: '',
    autoUpdateGreen: false,
    keepBackups: 3,
    // 更新执行方式：model 交给会话里的模型 / program 由程序直接装
    updateMode: 'model',
    // 更新相关汇报到哪个会话；空则回退到 reportSessionId
    updateSessionId: '',
    // 发现模式：manual 手动 / auto 定时
    autoMode: 'auto',
    // 手动扫描的天数（1–30），默认 7
    manualDays: 7,
    // 定时扫描的天数（1–30），同时也是间隔天数，默认 7
    autoDays: 7,
    // 上一次自动扫描的时间（用于补扫错过的天数）
    lastAutoScanAt: '',
    // 保留最近几次扫描历史（1–5），默认 2
    keepRuns: 2,
    // 保留最近几份报告（5–100），默认 30
    keepReports: 30,
    // 自动收录已安装插件
    autoIncludePlugins: true,
    // 不参与自动收录的包名
    excludeNames: [],
    // 手动添加的来源（工具、私有仓库等）
    manualSources: [],
    // 列表排版：1 单列 / 2 双列（默认双列）
    columns: 2,
    // owner 改名别名：旧名 → 新名
    repoAliases: {},
    // 来源仓库的数字 ID：repo（小写）→ id
    repoIds: {},
    // 彻底不扫描的 owner（默认没有）
    excludeOwners: [],
    // 照常扫描，但默认折叠、不占主视野的 owner（默认没有）
    collapsedOwners: [],
    // 可移植路径：留空表示按“环境变量 → 探测 → 旧路径”解析
    sourcesFile: '',
    ghPath: '',
    pwshPath: '',
    healthCheckPath: '',
    // 首次配置完成时间（存在即不再提示）
    firstRunAt: '',
    // 环境画像：注入提示词，帮助没有本地规范的会话做判断
    profile: {
      installRoots: [],
      forbiddenPaths: [],
      redPolicy: 'major',
      keepInstallers: true,
      autoUpdate: 'off',
    },
  }
  let settingsLoaded = false
  let settingsExistedAtBoot = false
  let discovering = false

  const DAY = 24 * 3600 * 1000

  /** 把天数钳到 1–30。 */
  function clampDays(value, fallback = 7) {
    const days = Number(value)
    if (!Number.isFinite(days)) return fallback
    return Math.min(30, Math.max(1, Math.round(days)))
  }

  async function loadSettings() {
    if (settingsLoaded) return settings
    // 老用户（已有 settings.json）永远不弹首启向导。
    settingsExistedAtBoot = existsSync(settingsPath)
    try {
      const raw = await readFile(settingsPath, 'utf8')
      settings = { ...settings, ...JSON.parse(raw) }
    } catch {
      // 首次运行没有设置文件。
    }
    // 旧版把节奏写成 daily / weekly，统一迁到 auto（间隔由 autoDays 决定）。
    if (settings.autoMode === 'daily' || settings.autoMode === 'weekly') {
      settings = { ...settings, autoMode: 'auto' }
    }
    settingsLoaded = true
    return settings
  }

  async function saveSettings(patch) {
    settings = { ...settings, ...patch }
    await mkdir(dirname(settingsPath), { recursive: true })
    await writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf8')
    return settings
  }

  function liveSessions() {
    try {
      const agents = ctx.get('agents')
      if (!agents?.list) return []
      return agents.list().map(agent => ({
        id: agent?.session?.id ?? '',
        cwd: agent?.session?.header?.cwd ?? '',
      }))
    } catch {
      return []
    }
  }

  /**
   * 报告投递：先把文本落成 md 并记账，再投进会话。
   * 会话不在线也算成功一半——文件和记录都在，可以稍后重发。
   */
  async function deliverReport(prompt, meta = {}) {
    const current = await loadSettings()
    const reportsDir = join(dir, 'reports')
    await mkdir(reportsDir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const reportPath = join(reportsDir, `report-${stamp}.md`)
    await writeFile(reportPath, prompt, 'utf8')

    const value = await ledger.read()
    const record = {
      id: `report-${Date.now()}`,
      at: new Date().toISOString(),
      scope: meta.scope ?? 'all',
      count: meta.count ?? 0,
      path: reportPath,
      sessionId: current.reportSessionId ?? '',
      delivered: false,
    }
    value.reports.unshift(record)
    // 只留最近 N 份：记录连同 md 文件一起清，避免磁盘只增不减。
    const keepReports = Math.min(100, Math.max(5, Number(current.keepReports) || 30))
    const dropped = value.reports.slice(keepReports)
    value.reports = value.reports.slice(0, keepReports)
    for (const old of dropped) {
      try {
        if (old?.path) await unlink(old.path)
      } catch {
        // 文件可能已被手动删掉。
      }
    }

    let delivered = false
    let error = ''
    if (!current.reportSessionId) {
      error = '还没有指定报告会话，报告已存成文件'
    } else {
      const agent = ctx.get('agents')?.get?.(current.reportSessionId)
      if (!agent?.followup) {
        error = '报告会话当前不在线，报告已存成文件'
      } else {
        agent.followup({
          role: 'user',
          id: randomUUID(),
          content: [{ type: 'text', text: prompt }],
          source: { kind: 'user' },
        })
        delivered = true
      }
    }

    record.delivered = delivered
    // 记下哪些条目已经解读过（同一版本不重复花钱）。
    if (delivered && Array.isArray(meta.keys)) {
      const at = new Date().toISOString()
      for (const item of value.items ?? []) {
        if (!meta.keys.includes(item.key)) continue
        item.briefedAt = at
        item.briefedVersion = item.remote
      }
    }
    await ledger.write(value)
    return { ok: delivered, delivered, sessionId: current.reportSessionId ?? '', path: reportPath, error }
  }

  /** 当前降级项：能力缺失必须让人看见。 */
  function degradedNow() {
    const list = []
    const gh = ghBin()
    if (!gh) list.push({ capability: 'github', reason: '找不到 gh 可执行文件', fix: '安装 GitHub CLI，或在设置里填写路径' })
    else if (settings.ghPath && !existsSync(settings.ghPath)) {
      list.push({ capability: 'github', reason: '设置的 gh 路径不存在', fix: '检查设置里的 gh 路径' })
    }
    if (!healthScript()) {
      list.push({ capability: 'health', reason: '未配置体检脚本', fix: '在设置里填写 health_check.ps1 路径，或忽略（更新后不体检）' })
    }
    const file = settings.sourcesFile?.trim() || runtime.sourcesFile
    if (!file) list.push({ capability: 'manifest', reason: '没有来源清单，仅自动收录', fix: '在收录页添加来源，或填写清单路径' })
    else if (!existsSync(file)) {
      list.push({ capability: 'manifest', reason: '来源清单文件不存在', fix: '检查路径' })
    }
    return list
  }

  /** 本机事实：给没有记忆的新会话一点依据。 */
  function machineFacts(value) {
    const items = value.items ?? []
    const update = items.filter(item => item.kind === 'update' && item.status === 'new').length
    const discovery = items.filter(item => item.kind === 'discovery' && item.status === 'new').length
    const lines = [`- 当前待更新 ${update} 条、新发现 ${discovery} 条`]
    const last = (value.actions ?? [])[0]
    if (last) lines.push(`- 最近一次动作：${last.verb} ${last.at ?? ''}`)
    return lines.join('\n')
  }

  async function state() {
    const current = await loadSettings()
    let ledgerValue
    try {
      ledgerValue = await ledger.read()
    } catch (error) {
      return { ok: false, error: error?.message ?? '账本读取失败', corrupt: true }
    }
    // 装到位的条目自动收掉（模型装完不会回写账本，这里对账兜底）。
    try {
      const installed = await installedVersions(PROFILE_DIR)
      if (reconcileUpdatedItems(ledgerValue, installed) > 0) await ledger.write(ledgerValue)
    } catch {
      // 对账失败不影响展示。
    }
    return {
      ok: true,
      settings: current,
      // 实际生效的更新汇报会话（未单独设置时回退到报告会话）
      updateTarget: current.updateSessionId || current.reportSessionId || '',
      ledger: ledgerValue,
      sessions: liveSessions(),
      job: jobSnapshot(updateJob),
      degraded: degradedNow(),
      firstRun: !settingsExistedAtBoot && !settings.firstRunAt,
      paths: { dir, ledger: ledgerPath, backups: backupDir },
    }
  }

  /** 常见工具的手动更新指引；没有命中就给来源页。 */
  function guidanceFor(source, item) {
    const table = {
      FFmpeg: 'winget upgrade Gyan.FFmpeg，或下载官方 zip 覆盖',
      PowerShell: 'winget upgrade Microsoft.PowerShell',
      'Node.js': 'winget upgrade OpenJS.NodeJS',
      CPython: 'winget upgrade Python.Python.3.14（或在 uv 里换版本）',
      pnpm: 'npm i -g pnpm@latest',
      uv: 'winget upgrade astral-sh.uv',
      'Git for Windows': 'winget upgrade Git.Git',
      'Windows-MCP': 'pip install -U windows-mcp（或其 venv 里的 uv 安装）',
      Playwright: 'npm i -D @playwright/test@latest && npx playwright install',
    }
    if (table[source.name]) return table[source.name]
    const lib = source.kind === 'lib' ? `pip install -U ${source.name}（在用到它的 venv 里）` : ''
    return lib || `打开来源页按官方说明更新：${item.url ?? source.url ?? ''}`
  }

  /**
   * 生成更新计划。
   * 原则：风险决定「要几步」，不决定「能不能进计划」。
   * - 插件（registry 安装）：mode=auto，绿可批量、黄逐条、红需显式确认
   * - 工具 / 库：mode=manual，给命令或来源页，执行由你决定
   * - 不兼容的版本仍然跳过（装了会坏，不是风险问题）
   */
  async function planUpdates() {
    const value = await ledger.read()
    const pm = ctx.get('pluginManager')
    if (!pm?.listVersions) return { ok: false, error: '插件管理器不可用' }

    const plan = []
    const skipped = []
    const candidates = (value.items ?? []).filter(item => item.status === 'new' && item.kind === 'update')

    for (const item of candidates) {
      const source = (value.sources ?? []).find(entry => entry.id === item.sourceId)
      if (!source) { skipped.push({ name: item.name, reason: '来源已不在清单里' }); continue }
      if (source.name === SELF_NAME) { skipped.push({ name: item.name, reason: '不更新自己' }); continue }

      const warning = item.risk === 'red'
        ? `红标：${item.riskReason || '跨大版本或本机有补丁'}。装了可能不兼容，确认再动。`
        : ''

      // 非插件来源：进计划，但走手动。
      if (source.kind !== 'plugin' || source.type !== 'npm') {
        plan.push({
          key: item.key,
          name: source.name,
          title: item.name,
          from: item.local,
          to: item.remote,
          risk: item.risk,
          mode: 'manual',
          why: item.summary || item.riskReason || '',
          verify: '手动确认新版可用',
          rollback: '按官方说明装回旧版',
          warning,
          guidance: guidanceFor(source, item),
          url: item.url ?? source.url ?? '',
        })
        continue
      }

      try {
        let listed = await pm.listVersions(source.name)
        if (listed?.status !== 'listed' && listed?.problem === 'network') {
          await new Promise(resolve => setTimeout(resolve, 800))
          listed = await pm.listVersions(source.name)
        }
        if (listed?.status !== 'listed') {
          const detail = [listed?.problem, listed?.reason].filter(Boolean).join('：')
          skipped.push({ name: item.name, reason: `registry 查不到更新${detail ? `（${detail}）` : ''}` })
          continue
        }
        const target = listed.versions.find(version => version.version === item.remote) ?? listed.versions[0]
        if (!target) { skipped.push({ name: item.name, reason: '没有可用版本' }); continue }
        if (target.incompatible) {
          skipped.push({ name: item.name, reason: `与当前 DSH ${target.incompatible.runtimeVersion} 不兼容，装了会坏` })
          continue
        }
        plan.push({
          key: item.key,
          name: source.name,
          title: item.name,
          from: listed.installed ?? item.local,
          to: target.version,
          risk: item.risk,
          mode: 'auto',
          why: item.summary || item.riskReason || '',
          verify: 'health_check.ps1',
          rollback: `失败会自动还原；手动可装回 ${listed.installed ?? item.local}`,
          warning,
          url: item.url ?? source.url ?? '',
        })
      } catch (error) {
        skipped.push({ name: item.name, reason: error?.message ?? String(error) })
      }
    }

    const order = { red: 0, yellow: 1, green: 2 }
    const modeOrder = { auto: 0, manual: 1 }
    plan.sort((a, b) => (modeOrder[a.mode] - modeOrder[b.mode]) || (order[a.risk] - order[b.risk]))
    return { ok: true, plan, skipped }
  }

  /** 备份 profile 里跟安装有关的文件。 */
  async function backupProfile() {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const target = join(backupDir, stamp)
    await mkdir(target, { recursive: true })
    for (const file of ['package.json', 'pnpm-lock.yaml', 'cordis.yml', 'cordis.patch.yml']) {
      try {
        await copyFile(join(PROFILE_DIR, file), join(target, file))
      } catch {
        // 没有这个文件就跳过。
      }
    }
    return target
  }

  /** 更新后跑一遍环境体检；没有配置脚本时明确跳过，不冒充通过。 */
  async function healthCheck(timeoutMs = 180000) {
    const script = healthScript()
    if (!script) return { ok: true, skipped: true, reason: '未配置体检脚本' }
    try {
      const { stdout, stderr } = await run(
        pwshBin(),
        ['-NoProfile', '-NonInteractive', '-File', script],
        { timeout: timeoutMs, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      )
      return { ok: true, code: 0, output: `${stdout}\n${stderr}`.trim().slice(-2000) }
    } catch (error) {
      return {
        ok: false,
        code: typeof error?.code === 'number' ? error.code : -1,
        output: `${error?.stdout ?? ''}\n${error?.stderr ?? ''}`.trim().slice(-2000) || String(error?.message ?? error),
      }
    }
  }

  /** 从账本里按 key 组装更新条目，不查 registry（快）。 */
  function lightChosen(value, keys) {
    const wanted = new Set(Array.isArray(keys) ? keys : [])
    const auto = []
    const manual = []
    for (const item of value.items ?? []) {
      if (!wanted.has(item.key) || item.status !== 'new' || item.kind !== 'update') continue
      const source = (value.sources ?? []).find(entry => entry.id === item.sourceId)
      if (!source) continue
      const entry = {
        key: item.key,
        name: source.name,
        title: item.name,
        from: item.local,
        to: item.remote,
        risk: item.risk,
        why: item.summary || item.riskReason || '',
        url: item.url ?? source.url ?? '',
      }
      if (source.kind === 'plugin' && source.type === 'npm' && source.name !== SELF_NAME) auto.push(entry)
      else manual.push(entry)
    }
    return { auto, manual }
  }

  /** 进行中的程序更新任务；同一时间只允许一个。 */
  let updateJob = null

  function jobSnapshot(job) {
    if (!job) return null
    return {
      id: job.id,
      dryRun: job.dryRun,
      total: job.total,
      index: job.index,
      current: job.current,
      results: job.results,
      verify: job.verify,
      backup: job.backup,
      done: job.done,
      cancelled: job.cancelled,
      error: job.error,
      startedAt: job.startedAt,
    }
  }

  async function startUpdate(keys, dryRun = false) {
    const pm = ctx.get('pluginManager')
    if (!pm?.updateBundle) return { ok: false, error: '插件管理器不可用' }
    if (updateJob && !updateJob.done) {
      return { ok: false, error: '已有更新在跑，等它结束或点取消', job: jobSnapshot(updateJob) }
    }

    const value = await ledger.read()
    const { auto, manual } = lightChosen(value, keys)
    if (auto.length === 0) {
      return { ok: false, error: manual.length ? '选中的都是手动项，按指引处理即可（不需要执行）' : '没有选中任何更新' }
    }

    const backup = await backupProfile()
    const job = {
      id: `job-${Date.now()}`,
      total: auto.length,
      index: 0,
      current: '',
      results: [],
      verify: null,
      backup,
      done: false,
      cancelled: false,
      dryRun,
      error: '',
      startedAt: new Date().toISOString(),
    }
    updateJob = job
    runUpdateJob(job, auto, value).catch(error => {
      job.error = error?.message ?? String(error)
      job.done = true
    })
    return { ok: true, job: jobSnapshot(job) }
  }

  /** 逐条装、失败即停、结束跑体检、记账。 */
  async function runUpdateJob(job, auto, value) {
    const pm = ctx.get('pluginManager')
    for (const entry of auto) {
      if (job.cancelled) break
      job.index += 1
      job.current = entry.name
      if (job.dryRun) {
        job.results.push({ key: entry.key, name: entry.name, from: entry.from, to: entry.to, ok: true, step: 'dry-run' })
        continue
      }
      try {
        const outcome = await pm.updateBundle(entry.name, entry.to)
        const failed = outcome?.result?.application === 'failed'
        job.results.push({
          key: entry.key,
          name: entry.name,
          from: entry.from,
          to: entry.to,
          ok: !failed,
          step: outcome?.step ?? '',
          application: outcome?.result?.application ?? '',
          error: failed ? outcome?.result?.error?.diagnostic ?? '' : '',
        })
        if (failed) {
          job.error = '安装失败，已停止后续'
          break
        }
      } catch (error) {
        job.results.push({ key: entry.key, name: entry.name, from: entry.from, to: entry.to, ok: false, error: error?.message ?? String(error) })
        job.error = error?.message ?? String(error)
        break
      }
    }

    if (job.dryRun) { job.done = true; job.current = ''; return }
    job.verify = await healthCheck()
    const at = new Date().toISOString()
    for (const result of job.results) {
      const item = (value.items ?? []).find(entry => entry.key === result.key)
      if (item) item.status = result.ok ? 'updated' : 'failed'
      value.actions.unshift({
        runId: `update-${Date.now()}`,
        key: result.key,
        name: result.name,
        verb: 'update',
        from: result.from,
        to: result.to,
        backup: job.backup,
        verify: job.verify.skipped ? 'skipped' : job.verify.ok ? 'pass' : 'fail',
        at,
        ok: result.ok,
        error: result.error ?? '',
      })
    }
    value.actions = value.actions.slice(0, 100)
    await ledger.write(value)
    invalidateInstalledVersions()
    job.done = true
    job.current = ''
  }

  /** 插件管理器的安装结果是否失败（它常用“返回失败”而不是抛错）。 */
  function installFailed(outcome) {
    if (!outcome) return true
    if (outcome.application === 'failed') return true
    if (outcome.changed === false && outcome.error) return true
    return false
  }

  /** 回滚：把这一条装回更新前的版本（只对 registry 插件有效）。 */
  async function rollback(key) {
    const pm = ctx.get('pluginManager')
    if (!pm?.installBundle) return { ok: false, error: '插件管理器不可用' }

    const value = await ledger.read()
    const record = (value.actions ?? []).find(entry => entry.verb === 'update' && entry.key === key && entry.ok)
    if (!record) return { ok: false, error: '没有这条更新的成功记录' }

    const item = (value.items ?? []).find(entry => entry.key === key)
    const source = (value.sources ?? []).find(entry => entry.id === item?.sourceId)
    if (!source?.name) return { ok: false, error: '找不到对应的包名' }

    const backup = await backupProfile()
    const spec = `${source.name}@${record.from}`
    try {
      // 先直接装指定版本；被“已安装”拒绝时，走 卸载 → 安装。
      let outcome = await pm.installBundle(spec, { saveExact: true })
      if (installFailed(outcome)) {
        if (!pm.removeBundle) throw new Error('已安装且管理器不支持卸载，无法回退')
        await pm.removeBundle(source.name)
        outcome = await pm.installBundle(spec, { saveExact: true })
        if (installFailed(outcome)) {
          throw new Error(outcome?.error?.diagnostic ?? outcome?.error?.code ?? '回退安装失败')
        }
      }
      // 装完必须确认版本真的退回去了。
      invalidateInstalledVersions()
      const installed = await installedVersions(PROFILE_DIR)
      const got = installed[String(source.name).toLowerCase()]?.version
      if (got && got !== record.from) {
        throw new Error(`版本未回退到位（当前 ${got}，期望 ${record.from}）`)
      }
      const verify = await healthCheck()
      value.actions.unshift({
        runId: `rollback-${Date.now()}`,
        key,
        verb: 'rollback',
        name: source.name,
        from: record.to,
        to: record.from,
        backup,
        verify: verify.skipped ? 'skipped' : verify.ok ? 'pass' : 'fail',
        at: new Date().toISOString(),
        ok: true,
      })
      value.actions = value.actions.slice(0, 100)
      const target = (value.items ?? []).find(entry => entry.key === key)
      if (target) target.status = 'new'
      await ledger.write(value)
      return { ok: true, result: outcome, verify, backup, installed: got }
    } catch (error) {
      // 失败也要留痕，否则面板看不到为什么没退回去。
      value.actions.unshift({
        runId: `rollback-${Date.now()}`,
        key,
        verb: 'rollback',
        name: source.name,
        from: record.to,
        to: record.from,
        backup,
        at: new Date().toISOString(),
        ok: false,
        error: error?.message ?? String(error),
      })
      value.actions = value.actions.slice(0, 100)
      await ledger.write(value)
      return { ok: false, error: error?.message ?? String(error) }
    }
  }

  /**
   * 定时扫描：间隔 = autoDays 天，窗口也 = autoDays 天。
   * 若长时间没打开而错过，下次打开以 lastAutoScanAt 为起点补扫中间所有天。
   * 纯程序，不叫模型。
   */
  async function maybeAutoDiscover(reason) {
    if (discovering) return
    const current = await loadSettings()
    if (current.autoMode === 'manual') return

    const days = clampDays(current.autoDays, 7)
    const period = days * DAY
    const last = Date.parse(current.lastAutoScanAt ?? '')
    if (Number.isFinite(last) && Date.now() - last < period) return

    // 有上次时间就从上次补扫（能覆盖错过的多天）；没有就按天数基线。
    const since = Number.isFinite(last)
      ? new Date(last).toISOString()
      : new Date(Date.now() - period).toISOString()

    discovering = true
    configureDiscover({ ghPath: ghBin() })
    try {
      const result = await radar.discover({
        days,
        since,
        exclude: current.excludeOwners ?? [],
        keepRuns: Math.min(5, Math.max(1, Number(current.keepRuns) || 2)),
      })
      if (result.ok) {
        // 定时不仅找新仓库，也刷一遍版本。
        try {
          await radar.check({ keepRuns: Math.min(5, Math.max(1, Number(current.keepRuns) || 2)) })
        } catch (error) {
          console.warn(`[upstream-radar] 定时巡检失败：${error?.message ?? error}`)
        }
        const patch = {
          lastAutoScanAt: new Date().toISOString(),
          lastDiscoveryAt: new Date().toISOString(),
        }
        const aliases = result.ownerAliases ?? {}
        if (Object.keys(aliases).length > 0) {
          patch.repoAliases = { ...(current.repoAliases ?? {}), ...aliases }
          console.log(`[upstream-radar] 检测到来源改名：${JSON.stringify(aliases)}`)
        }
        if (result.repoIds && Object.keys(result.repoIds).length > 0) {
          patch.repoIds = { ...(current.repoIds ?? {}), ...result.repoIds }
        }
        await saveSettings(patch)
        if (result.added > 0) console.log(`[upstream-radar] 定时扫描（${reason}）：新增 ${result.added} 个仓库`)
      }
    } catch (error) {
      console.warn(`[upstream-radar] 定时扫描失败：${error?.message ?? error}`)
    } finally {
      discovering = false
    }
  }

  /**
   * 模型执行：宿主先备份，再把带清单的指令投进更新会话，由模型逐条装。
   * 与程序执行互斥使用，取决于 settings.updateMode。
   */
  async function delegateUpdate(keys) {
    const current = await loadSettings()
    const value = await ledger.read()
    const { auto } = lightChosen(value, keys)
    if (auto.length === 0) {
      return { ok: false, error: '选中的条目没有可自动更新的（手动项请按更新页的指引处理）' }
    }

    // 10 分钟内同一 key 已经委派过，就不再重复发指令。
    const recent = new Set(
      (value.actions ?? [])
        .filter(entry => entry.verb === 'delegate' && Date.now() - Date.parse(entry.at ?? 0) < 10 * 60 * 1000)
        .flatMap(entry => entry.keys ?? []),
    )
    const chosen = auto.filter(entry => !recent.has(entry.key))
    if (chosen.length === 0) {
      return { ok: false, error: '这条刚委派过，等模型装完（或 10 分钟后再试）' }
    }

    const sessionId = current.updateSessionId || current.reportSessionId || ''
    if (!sessionId) return { ok: false, error: '还没有指定更新会话，请先在更新页选择' }

    const agent = ctx.get('agents')?.get?.(sessionId)
    if (!agent?.followup) return { ok: false, error: '更新会话当前不在线，请先打开那个会话再试' }

    // 备份一定要发生，不依赖模型自觉。
    const backup = await backupProfile()
    const prompt = buildUpdatePrompt({ entries: chosen, backup, healthCheck: healthScript(), profile: settings.profile })
    agent.followup({
      role: 'user',
      id: randomUUID(),
      content: [{ type: 'text', text: prompt }],
      source: { kind: 'user' },
    })

    for (const entry of chosen) {
      const item = (value.items ?? []).find(record => record.key === entry.key)
      if (item) {
        item.delegatedAt = new Date().toISOString()
        item.delegateSessionId = sessionId
      }
    }
    value.actions.unshift({
      runId: `delegate-${Date.now()}`,
      verb: 'delegate',
      keys: chosen.map(entry => entry.key),
      names: chosen.map(entry => entry.name),
      sessionId,
      backup,
      at: new Date().toISOString(),
      mode: 'model',
      ok: true,
    })
    value.actions = value.actions.slice(0, 100)
    await ledger.write(value)

    return { ok: true, sessionId, backup, count: chosen.length }
  }

  async function action(payload) {
    switch (payload.type) {
      case 'check': {
        const current = await loadSettings()
        configureCheckers({ ghPath: ghBin() })
        const outcome = await radar.check({
          limit: Number(payload.limit) || 0,
          sourceIds: Array.isArray(payload.sourceIds) ? payload.sourceIds : undefined,
          keepRuns: Math.min(5, Math.max(1, Number(current.keepRuns) || 2)),
        })
        return { ok: true, run: outcome.run }
      }
      case 'ignore':
        return radar.ignore(String(payload.key ?? ''))
      case 'settings':
        return { ok: true, settings: await saveSettings(payload.patch ?? {}) }
      case 'report': {
        const value = await ledger.read()
        const scope = ['all', 'update', 'discovery'].includes(payload.scope) ? payload.scope : 'all'
        const keys = Array.isArray(payload.keys) && payload.keys.length ? payload.keys : undefined
        const targets = keys
          ? value.items.filter(item => keys.includes(item.key))
          : value.items.filter(item => item.status === 'new' && (scope === 'all' || item.kind === (scope === 'update' ? 'update' : 'discovery')))
        const targetKeys = targets.map(item => item.key)
        const prompt = buildReportPrompt({ ledger: value, scope, keys: keys ?? targetKeys, ledgerPath, profile: settings.profile, facts: machineFacts(value) })
        const count = targets.length
        return deliverReport(prompt, { scope, count, keys: targetKeys })
      }
      case 'plan':
        return planUpdates()
      case 'update':
        return startUpdate(payload.keys, Boolean(payload.dryRun))
      case 'updateStatus':
        return { ok: true, job: jobSnapshot(updateJob) }
      case 'cancelUpdate':
        if (updateJob && !updateJob.done) {
          updateJob.cancelled = true
          return { ok: true, job: jobSnapshot(updateJob) }
        }
        return { ok: false, error: '没有进行中的更新' }
      case 'markDone':
      case 'markUndone': {
        const keys = new Set((Array.isArray(payload.keys) ? payload.keys : [payload.key]).filter(Boolean))
        if (keys.size === 0) return { ok: false, error: '缺少 key' }
        const value = await ledger.read()
        let count = 0
        for (const item of value.items ?? []) {
          if (!keys.has(item.key)) continue
          if (payload.type === 'markDone' && item.status === 'new') {
            item.status = 'done'
            item.doneAt = new Date().toISOString()
            count += 1
          }
          if (payload.type === 'markUndone' && item.status === 'done') {
            item.status = 'new'
            delete item.doneAt
            count += 1
          }
        }
        if (count > 0) {
          value.actions.unshift({
            runId: `${payload.type}-${Date.now()}`,
            verb: payload.type === 'markDone' ? 'manual-done' : 'manual-undo',
            keys: [...keys],
            at: new Date().toISOString(),
            ok: true,
          })
          value.actions = value.actions.slice(0, 100)
          await ledger.write(value)
        }
        return { ok: true, count }
      }
      case 'delegateUpdate':
        return delegateUpdate(payload.keys)
      case 'rollback':
        return rollback(String(payload.key ?? ''))
      case 'discover': {
        const current = await loadSettings()
        configureDiscover({ ghPath: ghBin() })
        // 手动扫描：窗口 = manualDays 天，与定时扫描的游标无关。
        const days = clampDays(payload.days ?? current.manualDays, 7)
        const since = new Date(Date.now() - days * DAY).toISOString()
        const result = await radar.discover({
          days,
          since,
          perOwner: Number(payload.perOwner) || 100,
          exclude: current.excludeOwners ?? [],
          keepRuns: Math.min(5, Math.max(1, Number(current.keepRuns) || 2)),
        })
        if (result.ok) {
          const patch = { lastDiscoveryAt: new Date().toISOString() }
          const aliases = result.ownerAliases ?? {}
          if (Object.keys(aliases).length > 0) {
            patch.repoAliases = { ...(current.repoAliases ?? {}), ...aliases }
            console.log(`[upstream-radar] 检测到来源改名：${JSON.stringify(aliases)}`)
          }
          if (result.repoIds && Object.keys(result.repoIds).length > 0) {
            patch.repoIds = { ...(current.repoIds ?? {}), ...result.repoIds }
          }
          await saveSettings(patch)
        }
        return { ...result, days }
      }
      case 'newSession': {
        const agents = ctx.get('agents')
        if (!agents?.create) return { ok: false, error: '宿主没有创建会话的接口' }
        const sessionId = `session-${randomUUID()}`
        try {
          await agents.create({ sessionId, meta: { cwd: WORKSPACE } })
        } catch (error) {
          return { ok: false, error: error?.message ?? String(error) }
        }
        // 关键：会话要挂进工作区，侧栏才会列出来。
        let attached = false
        try {
          const workspace = await ctx.get('workspaceRegistry')?.resolveByPath?.(WORKSPACE)
          if (workspace?.attachSession) {
            await workspace.attachSession(sessionId)
            attached = true
          }
        } catch (error) {
          console.warn(`[upstream-radar] 会话挂载失败：${error?.message ?? error}`)
        }
        await saveSettings({ reportSessionId: sessionId })
        return { ok: true, sessionId, attached }
      }
      case 'bindSession': {
        const sessionId = String(payload.sessionId ?? '')
        if (!sessionId) return { ok: false, error: '缺少 sessionId' }
        let attached = false
        try {
          const workspace = await ctx.get('workspaceRegistry')?.resolveByPath?.(WORKSPACE)
          if (workspace?.attachSession) {
            await workspace.attachSession(sessionId)
            attached = true
          }
        } catch (error) {
          return { ok: false, error: error?.message ?? String(error) }
        }
        await saveSettings({ reportSessionId: sessionId })
        return { ok: true, sessionId, attached }
      }
      case 'trashSession': {
        const sessionId = String(payload.sessionId ?? '')
        if (!sessionId) return { ok: false, error: '缺少 sessionId' }
        try {
          await ctx.get('workspaceRegistry')?.archiveSession?.(sessionId, { stopActivity: true })
        } catch (error) {
          return { ok: false, error: error?.message ?? String(error) }
        }
        const current = await loadSettings()
        if (current.reportSessionId === sessionId) await saveSettings({ reportSessionId: '' })
        return { ok: true, sessionId }
      }
      case 'addSource': {
        const name = String(payload.name ?? '').trim()
        if (!name) return { ok: false, error: '缺少名称' }
        const sourceType = ['npm', 'repo', 'tool'].includes(payload.sourceType) ? payload.sourceType : 'repo'
        const entry = {
          name,
          type: sourceType,
          repo: String(payload.repo ?? '').trim(),
          version: String(payload.version ?? '').trim(),
          probe: String(payload.probe ?? '').trim(),
        }
        const current = await loadSettings()
        const list = [
          ...(current.manualSources ?? []).filter(item => String(item.name).toLowerCase() !== name.toLowerCase()),
          entry,
        ]
        return { ok: true, settings: await saveSettings({ manualSources: list }) }
      }
      case 'removeSource': {
        const name = String(payload.name ?? '').trim().toLowerCase()
        const current = await loadSettings()
        const list = (current.manualSources ?? []).filter(item => String(item.name).toLowerCase() !== name)
        return { ok: true, settings: await saveSettings({ manualSources: list }) }
      }
      case 'health':
        return { ok: true, verify: await healthCheck() }
      case 'setupDone':
        return { ok: true, settings: await saveSettings({ firstRunAt: new Date().toISOString() }) }
      default:
        return { ok: false, error: `unknown action: ${payload.type ?? ''}` }
    }
  }

  // GET：Fetch 风格的 resource。
  ctx.effect(
    () => ctx.webServer.register({
      kind: 'prefix',
      path: API_BASE,
      resource: async request => {
        try {
          const url = new URL(request.url)
          if (url.pathname.endsWith('/report')) {
            const id = url.searchParams.get('id') ?? ''
            const value = await ledger.read()
            const record = (value.reports ?? []).find(entry => entry.id === id)
            if (!record) return Response.json({ ok: false, error: '没有这条报告' }, { status: 404 })
            const text = await readFile(record.path, 'utf8')
            return Response.json({ ok: true, text, at: record.at, path: record.path })
          }
          return Response.json(await state(), { headers: { 'cache-control': 'no-store' } })
        } catch (error) {
          return Response.json({ ok: false, error: error?.message ?? String(error) }, { status: 500 })
        }
      },
    }),
    'upstream-radar: state route',
  )

  // POST：原生 handler（resource 路由不放行非 GET）。
  ctx.effect(
    () => ctx.webServer.register({
      kind: 'exact',
      path: `${API_BASE}/action`,
      handler: async (req, res) => {
        try {
          const chunks = []
          for await (const chunk of req) chunks.push(chunk)
          const raw = Buffer.concat(chunks).toString('utf8')
          const payload = raw ? JSON.parse(raw) : {}
          const result = await action(payload)
          res.statusCode = 200
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end(JSON.stringify(result))
        } catch (error) {
          res.statusCode = 500
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ ok: false, error: error?.message ?? String(error) }))
        }
      },
    }),
    'upstream-radar: action route',
  )

  // 定时发现：启动 30 秒后检查一次，之后每 15 分钟看是不是到点。纯程序、只读。
  ctx.effect(() => {
    const first = setTimeout(() => { void maybeAutoDiscover('启动') }, 30000)
    const tick = setInterval(() => { void maybeAutoDiscover('定时') }, 15 * 60 * 1000)
    return () => {
      clearTimeout(first)
      clearInterval(tick)
    }
  }, 'upstream-radar: auto discover')
}
