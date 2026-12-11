import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { findOnPath, resolveRuntime } from '../core/resolve.js'

/** 造一套空的 legacy 路径，避免测试依赖本机真实目录。 */
async function emptyLegacy(root) {
  return {
    profileDir: join(root, 'profile'),
    dataDir: join(root, 'data'),
    sourcesFile: join(root, 'sources.json'),
    scriptsDir: join(root, 'scripts'),
    pwsh: join(root, 'pwsh.exe'),
    gh: join(root, 'gh.exe'),
  }
}

test('旧账本存在 → 数据目录沿用旧路径', async () => {
  const root = await mkdtemp(join(tmpdir(), 'radar-resolve-'))
  const legacy = await emptyLegacy(root)
  await mkdir(legacy.dataDir, { recursive: true })
  await writeFile(join(legacy.dataDir, 'ledger.json'), '{}', 'utf8')
  await mkdir(legacy.profileDir, { recursive: true })
  await writeFile(join(legacy.profileDir, 'package.json'), '{}', 'utf8')

  const runtime = resolveRuntime({ legacy, env: { PATH: '' } })
  assert.equal(runtime.dataDir, legacy.dataDir)
  assert.equal(runtime.sourcesFile, '')
  assert.ok(runtime.degraded.some(item => item.capability === 'github'))
  assert.ok(runtime.degraded.some(item => item.capability === 'manifest'))
  await rm(root, { recursive: true, force: true })
})

test('没有旧账本 → 新用户数据放在 profile 旁', async () => {
  const root = await mkdtemp(join(tmpdir(), 'radar-resolve-'))
  const legacy = await emptyLegacy(root)
  await mkdir(legacy.profileDir, { recursive: true })
  await writeFile(join(legacy.profileDir, 'package.json'), '{}', 'utf8')

  const runtime = resolveRuntime({ legacy, env: { PATH: '' } })
  assert.equal(runtime.dataDir, join(legacy.profileDir, 'upstream-radar'))
  await rm(root, { recursive: true, force: true })
})

test('旧清单存在 → 用它；环境变量优先', async () => {
  const root = await mkdtemp(join(tmpdir(), 'radar-resolve-'))
  const legacy = await emptyLegacy(root)
  await mkdir(legacy.profileDir, { recursive: true })
  await writeFile(join(legacy.profileDir, 'package.json'), '{}', 'utf8')
  await writeFile(legacy.sourcesFile, '{"entries":[]}', 'utf8')

  assert.equal(resolveRuntime({ legacy, env: { PATH: '' } }).sourcesFile, legacy.sourcesFile)
  assert.equal(resolveRuntime({ legacy, env: { PATH: '', DSH_RADAR_SOURCES: 'X:/sources.json' } }).sourcesFile, 'X:/sources.json')
  await rm(root, { recursive: true, force: true })
})

test('PATH 里能找到 gh 时不算降级', async () => {
  const root = await mkdtemp(join(tmpdir(), 'radar-resolve-'))
  const legacy = await emptyLegacy(root)
  await writeFile(legacy.gh, '', 'utf8')
  const found = findOnPath('gh', { PATH: root, PATHEXT: '.EXE' })
  assert.equal(found.toLowerCase(), legacy.gh.toLowerCase())
  await rm(root, { recursive: true, force: true })
})
