/**
 * 本机版本探针：把清单里的静态版本换成真实版本。
 * 只探测明确知道命令的工具；探不到就保留原值，不猜。
 */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import { LEGACY } from './resolve.js'

const run = promisify(execFile)

/** 名称 → 探测命令与解析。路径写死的优先用已知安装位置。 */
const PROBES = {
  FFmpeg: {
    cmd: process.env.DSH_FFMPEG || LEGACY.ffmpeg || 'ffmpeg',
    args: ['-version'],
    parse: text => text.match(/ffmpeg version (\d+\.\d+(?:\.\d+)?)/i)?.[1],
  },
  PowerShell: {
    cmd: process.env.DSH_PWSH || LEGACY.pwsh || 'pwsh',
    args: ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'],
    parse: text => text.trim().split(/\s+/).pop(),
  },
  'Node.js': { cmd: 'node', args: ['-v'], parse: text => text.trim().replace(/^v/, '') },
  CPython: { cmd: 'python', args: ['--version'], parse: text => text.match(/Python (\d+\.\d+\.\d+)/)?.[1] },
  pnpm: { cmd: 'pnpm', args: ['-v'], parse: text => text.trim() },
  uv: { cmd: 'uv', args: ['--version'], parse: text => text.match(/uv (\d+\.\d+\.\d+)/)?.[1] },
  'Git for Windows': { cmd: 'git', args: ['--version'], parse: text => text.match(/git version (\d+\.\d+\.\d+)/)?.[1] },
  'yt-dlp': { cmd: 'yt-dlp', args: ['--version'], parse: text => text.trim() },
  Playwright: { cmd: 'npx', args: ['playwright', '--version'], parse: text => text.match(/Version (\d+\.\d+\.\d+)/)?.[1] ?? text.trim() },
}

export const PROBE_NAMES = Object.keys(PROBES)

/**
 * 并发探测本机版本。
 * @returns {Promise<Record<string, string>>} 名称 → 版本（探不到的键不出现）
 */
export async function probeLocalVersions(names = PROBE_NAMES, timeoutMs = 8000) {
  const found = {}
  const targets = names.filter(name => PROBES[name])
  let cursor = 0

  async function worker() {
    while (cursor < targets.length) {
      const name = targets[cursor]
      cursor += 1
      const probe = PROBES[name]
      try {
        const { stdout } = await run(probe.cmd, probe.args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 })
        const version = probe.parse?.(String(stdout)) ?? String(stdout).trim()
        if (version) found[name] = version
      } catch {
        // 探不到就算了，保留清单里的旧值。
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker))
  return found
}
