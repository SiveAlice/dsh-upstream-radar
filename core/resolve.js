/**
 * 运行时路径解析：设置 → 环境变量 → PATH 探测 → 旧路径（存在才用）→ 不可用。
 * 关键约束：旧数据存在时永远优先沿用，不迁移、不重建。
 */

import { existsSync } from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'

// 历史安装的固定位置：本机值来自 legacy.local.js（不进仓库），
// 公开版只有空模板，靠环境变量与设置解析。
const example = await import('./legacy.example.js')
let local = null
try {
  local = await import('./legacy.local.js')
} catch {
  local = null
}
export const LEGACY = { ...example.LEGACY, ...(local?.LEGACY ?? {}) }

function exists(path) {
  if (!path) return false
  try {
    return existsSync(path)
  } catch {
    return false
  }
}

/** 在 PATH 里找可执行文件（Windows 会补 PATHEXT 扩展名）。 */
export function findOnPath(command, env = process.env) {
  const exts = String(env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)
  const dirs = String(env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)
  for (const dir of dirs) {
    for (const ext of ['', ...exts, ...exts.map(item => item.toLowerCase())]) {
      const candidate = join(dir, command + ext)
      if (exists(candidate)) return candidate
    }
  }
  return ''
}

/** 插件装在 <profile>/node_modules/<pkg>，据此反推 profile。 */
function deriveProfileDir(pluginDir) {
  if (!pluginDir) return ''
  const guess = resolve(pluginDir, '..', '..')
  return exists(join(guess, 'package.json')) ? guess : ''
}

/**
 * 解析一次运行时路径。
 * @returns {{profileDir:string, dataDir:string, sourcesFile:string, pwsh:string, gh:string,
 *            healthCheck:string, degraded:Array<{capability:string,reason:string,fix:string}>}}
 */
export function resolveRuntime({ env = process.env, pluginDir = '', home = '', legacy = LEGACY } = {}) {
  const profileCandidates = [
    env.DSH_PROFILE_DIR,
    deriveProfileDir(pluginDir),
    exists(join(legacy.profileDir, 'package.json')) ? legacy.profileDir : '',
  ].filter(Boolean)
  const profileDir = profileCandidates.find(dir => exists(join(dir, 'package.json'))) ?? profileCandidates[0] ?? ''

  // 数据目录：旧账本存在就永远用它；否则新装用户放在 profile 旁边。
  const dataDir = env.DSH_RADAR_DIR
    || (exists(join(legacy.dataDir, 'ledger.json')) ? legacy.dataDir : join(profileDir || home || process.cwd(), 'upstream-radar'))

  const sourcesFile = env.DSH_RADAR_SOURCES
    || (exists(legacy.sourcesFile) ? legacy.sourcesFile : '')

  const pwsh = env.DSH_PWSH
    || (exists(legacy.pwsh) ? legacy.pwsh : '')
    || findOnPath('pwsh', env)
    || findOnPath('powershell', env)
    || 'powershell'

  const gh = env.DSH_GH_PATH
    || (exists(legacy.gh) ? legacy.gh : '')
    || findOnPath('gh', env)

  const healthScript = join(legacy.scriptsDir, 'health_check.ps1')
  const healthCheck = exists(healthScript) ? healthScript : ''

  const degraded = []
  if (!gh) degraded.push({ capability: 'github', reason: '找不到 gh 可执行文件', fix: '安装 GitHub CLI，或在设置里填写 gh 路径' })
  if (!healthCheck) degraded.push({ capability: 'health', reason: '未配置体检脚本', fix: '在设置里填写 health_check.ps1 路径，或忽略（更新后不做体检）' })
  if (!sourcesFile) degraded.push({ capability: 'manifest', reason: '没有来源清单', fix: '在收录页添加来源，或填写 tool-sources.json 路径' })

  return { profileDir, dataDir, sourcesFile, pwsh, gh, healthCheck, degraded }
}
