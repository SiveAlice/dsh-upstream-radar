/**
 * 来源检查器：npm 包与 GitHub 仓库。
 * 网络只在这里发生，宿主适配层负责把结果写进账本。
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { compareNumeric } from './rules.js'

const run = promisify(execFile)

/** 已登录的便携版 gh；可用环境变量覆盖。 */
/** gh 路径：由宿主按“设置 → 环境变量 → PATH”解析后注入。 */
let ghPath = process.env.DSH_GH_PATH || ''

export function configureCheckers({ ghPath: next } = {}) {
  if (typeof next === 'string') ghPath = next
}

function requireGh() {
  if (!ghPath) {
    const error = new Error('GH_UNAVAILABLE')
    error.code = 'GH_UNAVAILABLE'
    throw error
  }
  return ghPath
}

async function fetchJson(url, timeoutMs) {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'dsh-upstream-radar' },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
  return response.json()
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** npm 包的最新版本；超时或网络抖动重试一次。 */
export async function npmLatest(name, timeoutMs = 12000) {
  const encoded = String(name).replace('/', '%2f')
  const url = `https://registry.npmjs.org/${encoded}/latest`
  let lastError
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const data = await fetchJson(url, timeoutMs)
      if (!data?.version) throw new Error('npm 未返回版本')
      return {
        version: String(data.version),
        url: `https://www.npmjs.com/package/${name}`,
        notes: typeof data.description === 'string' ? data.description : '',
        publishedAt: data.time ?? null,
      }
    } catch (error) {
      lastError = error
      if (error?.status === 404) break
      await sleep(400)
    }
  }
  throw lastError
}

/** 走一次 gh CLI，返回 jq 处理后的文本。 */
async function gh(apiPath, jq, timeoutMs) {
  const { stdout } = await run(
    requireGh(),
    ['api', apiPath, '--jq', jq],
    { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
  )
  return String(stdout).trim()
}

/** 网络抖动（TLS/EOF/超时）重试一次；404 这类确定结果不重试。 */
async function ghWithRetry(apiPath, jq, timeoutMs, attempts = 2) {
  let lastError
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await gh(apiPath, jq, timeoutMs)
    } catch (error) {
      lastError = error
      const text = String(error?.stderr ?? error?.message ?? '')
      const flaky = /timeout|EOF|TLS|connection reset|temporarily unavailable/i.test(text)
      if (!flaky || attempt === attempts - 1) break
      await sleep(600)
    }
  }
  throw lastError
}

function describeGhError(error) {
  const text = String(error?.stderr ?? error?.message ?? '')
  if (/403|rate limit/i.test(text)) return 'GitHub 限流，稍后重试'
  if (/404|Not Found/i.test(text)) return '没有 release'
  if (/timeout|EOF|TLS|connection reset/i.test(text)) return '网络超时'
  return text.slice(0, 160) || '未知错误'
}

/**
 * GitHub 仓库的最新版本：先 release（含一次重试），无 release 退 tag。
 * 不退回匿名 REST —— 那是 60/h 的额度，只会把「能查到」变成 403。
 */
export async function ghLatest(repo, timeoutMs = 15000, localVersion = '') {
  if (!repo) throw new Error('缺少仓库名')

  try {
    const text = await ghWithRetry(
      `repos/${repo}/releases/latest`,
      '[.tag_name, .html_url, .published_at, .body] | @tsv',
      timeoutMs,
    )
    const [tag, url, publishedAt, body] = text.split('\t')
    if (!tag) throw new Error('没有 release')
    const version = String(tag).replace(/^v/i, '')
    // 有些项目的 latest release 是多年前的旧版（FFmpeg 就是）；比本地还旧就去看 tag。
    if (localVersion && compareNumeric(version, localVersion) < 0) {
      throw new Error('release 比本地旧')
    }
    return {
      version,
      url: url || `https://github.com/${repo}/releases`,
      publishedAt: publishedAt || null,
      notes: decodeJq(body ?? ''),
    }
  } catch (releaseError) {
    // 很多老项目只打 tag、不发 release（CPython 的版本都标 prerelease）。
    try {
      const text = await ghWithRetry(`repos/${repo}/tags?per_page=1`, '.[0].name', timeoutMs)
      if (!text || text === 'null') throw new Error(describeGhError(releaseError))
      return {
        version: String(text).replace(/^v/i, ''),
        url: `https://github.com/${repo}/tags`,
        publishedAt: null,
        notes: '来自 tag（该项目不发 release）',
      }
    } catch {
      throw new Error(describeGhError(releaseError))
    }
  }
}

/** jq @tsv 会把换行与制表符转义回字面量。 */
function decodeJq(value) {
  return String(value ?? '')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\r/g, '')
}

/** 手动添加的工具：跑用户给的命令，取第一个版本号。 */
export async function probeCommand(command, timeoutMs = 15000) {
  const text = String(command ?? '').trim()
  if (!text) throw new Error('没有配置探测命令')
  const [cmd, ...args] = text.split(/\s+/)
  const { stdout } = await run(cmd, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 })
  const version = String(stdout).match(/\d+\.\d+(?:\.\d+)?/)?.[0]
  if (!version) throw new Error('命令没有输出可识别的版本号')
  return {
    version,
    url: '',
    notes: String(stdout).trim().slice(0, 200),
    publishedAt: null,
  }
}

/**
 * 按来源类型选择检查器。
 * 返回 { skipped: true, reason } 表示这类来源不适用（如 git 安装的插件）。
 */
export async function checkSource(source, timeoutMs) {
  try {
    return await checkSourceInner(source, timeoutMs)
  } catch (error) {
    if (error?.code === 'GH_UNAVAILABLE') {
      return { skipped: true, reason: 'GitHub 检查不可用（未找到 gh）' }
    }
    throw error
  }
}

async function checkSourceInner(source, timeoutMs) {
  // 工具来源本身只提供「本地版本」；要查上游必须在来源里填仓库。
  if (source.type === 'tool') {
    if (source.repo) return ghLatest(source.repo, timeoutMs, source.local)
    return { skipped: true, reason: '工具来源只探测本地版本；要查上游请填写仓库地址' }
  }
  if (source.type === 'npm') {
    try {
      return await npmLatest(source.name, timeoutMs)
    } catch (error) {
      if (error?.status === 404) {
        return { skipped: true, reason: 'npm 上没有这个包（可能是 git/目录安装）' }
      }
      throw error
    }
  }
  return ghLatest(source.repo, timeoutMs, source.local)
}
