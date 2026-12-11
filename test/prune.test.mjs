import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pruneHistory } from '../core/index.js'

function ledgerWith(runs, items) {
  return { schemaVersion: 1, sources: [], runs, items, actions: [] }
}

const run = (id, scope, at) => ({ id, scope, startedAt: at, endedAt: at })

test('巡检与发现各自保留，巡检不会挤掉发现', () => {
  const value = ledgerWith(
    [run('c3', '全量', '2026-12-10T03:00:00Z'), run('c2', '全量', '2026-12-10T02:00:00Z'), run('c1', '全量', '2026-12-10T01:00:00Z'), run('d1', '新仓库', '2026-12-10T00:30:00Z')],
    [
      { key: 'd:1', kind: 'discovery', runId: 'd1' },
      { key: 'u:1', kind: 'update', runId: 'c3' },
    ],
  )
  pruneHistory(value, 2)
  assert.deepEqual(value.runs.map(item => item.id), ['c3', 'c2', 'd1'])
  assert.equal(value.items.length, 2, '发现条目要活着')
})

test('被裁掉的发现轮次，其条目一起清掉', () => {
  const value = ledgerWith(
    [run('d2', '新仓库', '2026-12-10T02:00:00Z'), run('d1', '新仓库', '2026-12-10T01:00:00Z')],
    [
      { key: 'd:2', kind: 'discovery', runId: 'd2' },
      { key: 'd:1', kind: 'discovery', runId: 'd1' },
    ],
  )
  pruneHistory(value, 1)
  assert.deepEqual(value.runs.map(item => item.id), ['d2'])
  assert.deepEqual(value.items.map(item => item.key), ['d:2'])
})

test('更新条目不受轮次裁剪影响', () => {
  const value = ledgerWith([run('c1', '全量', '2026-12-10T01:00:00Z')], [{ key: 'u:old', kind: 'update', runId: 'gone' }])
  pruneHistory(value, 1)
  assert.equal(value.items.length, 1)
})
