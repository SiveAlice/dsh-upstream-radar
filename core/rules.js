/**
 * 判定规则：版本比较、风险分级、相关性、噪音合并。
 * 纯函数，不依赖任何宿主 API（core 层可移植）。
 */

const RELEVANCE_KEYWORDS = [
  '字幕', '转写', 'asr', 'whisper', '语音', '音色', 'tts', '卡点', 'bpm',
  '浏览器', 'browser', '桌面', 'desktop', '配对', 'pairing', '缓存', 'cache',
  'cuda', 'gpu', '路径', 'path', '视频', 'video', '图片', 'image', '窗口',
]

/** 解析语义化版本；容忍前缀 v、预发布后缀与纯数字缺位。 */
export function parseVersion(value) {
  const raw = String(value ?? '').trim().replace(/^v/i, '')
  const match = raw.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/)
  if (!match) return null
  return {
    major: Number(match[1] ?? 0),
    minor: Number(match[2] ?? 0),
    patch: Number(match[3] ?? 0),
    raw,
  }
}

/** 比较两个版本：返回 'major' | 'minor' | 'patch' | 'same' | 'unknown'。 */
export function compareVersions(local, remote) {
  const a = parseVersion(local)
  const b = parseVersion(remote)
  if (!a || !b) return 'unknown'
  if (a.major !== b.major) return 'major'
  if (a.minor !== b.minor) return 'minor'
  if (a.patch !== b.patch) return 'patch'
  return 'same'
}

/** 落后分数，用于排序：大版本权重远高于小补丁。 */
export function behindScore(level, ageDays = 0) {
  const base = level === 'major' ? 100 : level === 'minor' ? 10 : level === 'patch' ? 1 : 0
  return ageDays > 14 ? base * 1.5 : base
}

/**
 * 风险分级。
 * 红：跨大版本、本机有本地补丁、说明含 breaking、仓库归档。
 * 黄：次版本更新、改了默认行为、近期频繁发版。
 * 绿：补丁级且来源正常。
 */
export function riskOf({ level, source, patched = false, notes = '', recentReleases = 0 }) {
  const text = String(notes).toLowerCase()
  if (patched) return { risk: 'red', reason: '本机打过补丁，升级会覆盖' }
  if (level === 'major') return { risk: 'red', reason: '跨大版本，改动可能不兼容' }
  if (/breaking|不兼容|breaking change/.test(text)) return { risk: 'red', reason: '说明里含不兼容改动' }
  if (source === 'tool') return { risk: 'yellow', reason: '工具类更新装法不统一，需手动处理' }
  if (level === 'minor') {
    if (recentReleases >= 3) return { risk: 'yellow', reason: '近期发版频繁，先看说明' }
    return { risk: 'yellow', reason: '次版本更新，可能有行为变化' }
  }
  if (level === 'patch') return { risk: 'green', reason: '补丁级更新' }
  return { risk: 'yellow', reason: '版本无法比较，需人工确认' }
}

/** 命中你实际在用的能力才算「相关」。 */
export function relevanceOf(notes, name = '') {
  const haystack = `${notes} ${name}`.toLowerCase()
  const hits = RELEVANCE_KEYWORDS.filter(keyword => haystack.includes(keyword.toLowerCase()))
  return [...new Set(hits)]
}

/** 把更新说明压成一行；没有说明时返回空串。 */
export function summarize(notes, maxLength = 120) {
  const text = String(notes ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text
}

/** 去重键：来源 + 目标版本。 */
export function itemKey(sourceId, version) {
  return `${sourceId}@${version}`
}

/** 把 tag 规范化成纯版本号：去仓库名前缀、v 前缀、FFmpeg 的 n 前缀。 */
export function normalizeTag(tag, hints = []) {
  let value = String(tag ?? '').trim()
  for (const hint of hints) {
    if (!hint) continue
    const prefix = `${String(hint).toLowerCase()}-`
    if (value.toLowerCase().startsWith(prefix)) value = value.slice(prefix.length)
  }
  value = value.replace(/^v/i, '')
  value = value.replace(/^n(?=\d)/i, '')
  const match = value.match(/\d+(?:\.\d+)*/)
  return match ? match[0] : value
}

/** 预发布版本不该被当成「有新版本」。 */
export function isPrerelease(version) {
  return /(?:^|[-._])(alpha|beta|rc|pre|dev)/i.test(String(version ?? ''))
}

/** 数值比较：返回 -1 / 0 / 1；无法比较时返回 0。 */
export function compareNumeric(a, b) {
  const left = String(a ?? '').match(/\d+(?:\.\d+)*/)?.[0]
  const right = String(b ?? '').match(/\d+(?:\.\d+)*/)?.[0]
  if (!left || !right) return 0
  const la = left.split('.').map(Number)
  const rb = right.split('.').map(Number)
  for (let index = 0; index < Math.max(la.length, rb.length); index += 1) {
    const x = la[index] ?? 0
    const y = rb[index] ?? 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}
