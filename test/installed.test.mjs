import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { exactVersion, readInstalledVersions } from '../core/installed.js'

test('只有精确版本被接受', () => {
  assert.equal(exactVersion('0.9.0'), '0.9.0')
  assert.equal(exactVersion('1.2'), '1.2')
  assert.equal(exactVersion('^0.9.0'), null)
  assert.equal(exactVersion('latest'), null)
  assert.equal(exactVersion('github:CixiSVesper/dsh-soundtry'), null)
  assert.equal(exactVersion('file:D:/x.tgz'), null)
})

test('profile 精确版本优先，规格项回退 node_modules', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'radar-inst-'))
  await writeFile(join(dir, 'package.json'), JSON.stringify({
    dependencies: {
      'dsh-exact': '1.2.3',
      'dsh-git': 'github:foo/bar',
      'dsh-missing': '^2.0.0',
    },
  }), 'utf8')
  await mkdir(join(dir, 'node_modules', 'dsh-git'), { recursive: true })
  await writeFile(join(dir, 'node_modules', 'dsh-git', 'package.json'), JSON.stringify({ name: 'dsh-git', version: '3.1.4' }), 'utf8')

  const { versions } = await readInstalledVersions({ profileDir: dir })
  assert.equal(versions['dsh-exact'].version, '1.2.3')
  assert.equal(versions['dsh-exact'].source, 'profile')
  assert.equal(versions['dsh-git'].version, '3.1.4')
  assert.equal(versions['dsh-git'].source, 'node_modules')
  assert.equal(versions['dsh-missing'], undefined)
  await rm(dir, { recursive: true, force: true })
})

test('profile 缺失时返回空对象', async () => {
  const { versions } = await readInstalledVersions({ profileDir: 'D:/definitely/not/here' })
  assert.deepEqual(versions, {})
})
