import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reconcileUpdatedItems } from '../core/index.js'

const value = () => ({
  items: [
    { key: 'a', kind: 'update', status: 'new', sourceId: 's1', remote: '0.9.0' },
    { key: 'b', kind: 'update', status: 'new', sourceId: 's2', remote: '2.0.0' },
    { key: 'c', kind: 'update', status: 'new', sourceId: 's3', remote: '1.0.0' },
    { key: 'd', kind: 'discovery', status: 'new', sourceId: 's1', remote: '9.0.0' },
    { key: 'e', kind: 'update', status: 'updated', sourceId: 's1', remote: '0.9.0' },
  ],
  sources: [
    { id: 's1', name: 'pkg-a' },
    { id: 's2', name: 'pkg-b' },
    { id: 's3', name: 'pkg-c' },
  ],
})

test('装到位的更新自动收掉', () => {
  const data = value()
  const changed = reconcileUpdatedItems(data, {
    'pkg-a': { version: '0.9.0' },        // 到位
    'pkg-b': { version: '1.9.0' },        // 没到位
    'pkg-c': { version: '1.2.0' },        // 超过上游
  })
  assert.equal(changed, 3)               // a、c 收掉；e 只纠正本地版本
  const status = Object.fromEntries(data.items.map(item => [item.key, item.status]))
  assert.equal(status.a, 'updated')
  assert.equal(status.c, 'updated')
  assert.equal(status.b, 'new')
  assert.equal(status.d, 'new')           // 新发现不动
  assert.equal(status.e, 'updated')
  assert.equal(data.items.find(item => item.key === 'e').local, '0.9.0')
})

test('没有已安装版本时不动', () => {
  const data = value()
  assert.equal(reconcileUpdatedItems(data, {}), 0)
  assert.equal(data.items[0].status, 'new')
})

test('git 安装无版本号时跳过', () => {
  const data = value()
  const changed = reconcileUpdatedItems(data, { 'pkg-a': {} })
  assert.equal(changed, 0)
})
