import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { repoFromUrl, mergeSources } from '../core/sources.js'
import { installedPluginSources } from '../core/installed-sources.js'

test('仓库地址三种形态都能解析', () => {
  assert.equal(repoFromUrl('git+https://github.com/owner/repo.git'), 'owner/repo')
  assert.equal(repoFromUrl('https://github.com/owner/repo'), 'owner/repo')
  assert.equal(repoFromUrl('ssh://git@github.com/owner/repo.git'), 'owner/repo')
  assert.equal(repoFromUrl('https://github.com/owner/repo#readme'), 'owner/repo')
  assert.equal(repoFromUrl('https://gitlab.com/owner/repo'), '')
  assert.equal(repoFromUrl(''), '')
})

test('三路合并：清单优先，自动次之，手动最后', () => {
  const merged = mergeSources({
    manifest: [{ name: 'a', origin: 'manifest' }],
    installed: [{ name: 'a', origin: 'installed' }, { name: 'b', origin: 'installed' }],
    manual: [{ name: 'b', origin: 'manual' }, { name: 'c', origin: 'manual' }],
  })
  const map = Object.fromEntries(merged.map(item => [item.name, item.origin]))
  assert.deepEqual(map, { a: 'manifest', b: 'installed', c: 'manual' })
})

test('关闭自动收录与排除名单生效', () => {
  const off = mergeSources({
    manifest: [{ name: 'a', origin: 'manifest' }],
    installed: [{ name: 'b', origin: 'installed' }],
    autoInclude: false,
  })
  assert.deepEqual(off.map(item => item.name), ['a'])

  const excluded = mergeSources({
    manifest: [],
    installed: [{ name: 'b', origin: 'installed' }],
    exclude: ['B'],
  })
  assert.deepEqual(excluded, [])
})

test('已安装插件来源：只收有 dsh 字段的包并推导仓库', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'radar-src-'))
  await writeFile(join(dir, 'package.json'), JSON.stringify({
    dependencies: { 'dsh-real': '1.0.0', 'plain-lib': '2.0.0' },
  }), 'utf8')
  await mkdir(join(dir, 'node_modules', 'dsh-real'), { recursive: true })
  await writeFile(join(dir, 'node_modules', 'dsh-real', 'package.json'), JSON.stringify({
    name: 'dsh-real', version: '1.0.0', dsh: { bundle: { patch: './x.yml' } },
    repository: { type: 'git', url: 'git+https://github.com/acme/dsh-real.git' },
  }), 'utf8')
  await mkdir(join(dir, 'node_modules', 'plain-lib'), { recursive: true })
  await writeFile(join(dir, 'node_modules', 'plain-lib', 'package.json'), JSON.stringify({ name: 'plain-lib', version: '2.0.0' }), 'utf8')

  const sources = await installedPluginSources({ profileDir: dir })
  assert.equal(sources.length, 1)
  assert.equal(sources[0].name, 'dsh-real')
  assert.equal(sources[0].repo, 'acme/dsh-real')
  assert.equal(sources[0].origin, 'installed')
  await rm(dir, { recursive: true, force: true })
})
