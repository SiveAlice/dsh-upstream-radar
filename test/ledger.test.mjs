import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLedger, migrate } from '../core/ledger.js'

test('账本原子写与读回', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'radar-'))
  const file = join(dir, 'ledger.json')
  const ledger = createLedger({ file })
  const empty = await ledger.read()
  assert.deepEqual(empty.items, [])

  empty.items.push({ key: 'a@1.0.0', status: 'new' })
  await ledger.write(empty)
  const back = await ledger.read()
  assert.equal(back.items.length, 1)
  assert.equal(back.items[0].key, 'a@1.0.0')
  await rm(dir, { recursive: true, force: true })
})

test('损坏账本保留现场并抛错', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'radar-'))
  const file = join(dir, 'ledger.json')
  const { writeFile } = await import('node:fs/promises')
  await writeFile(file, '{oops', 'utf8')
  const ledger = createLedger({ file })
  await assert.rejects(() => ledger.read())
  await rm(dir, { recursive: true, force: true })
})

test('迁移补齐缺失字段', () => {
  const value = migrate({ items: [{ key: 'x@1' }] })
  assert.deepEqual(value.runs, [])
  assert.deepEqual(value.actions, [])
  assert.equal(value.schemaVersion, 1)
})
