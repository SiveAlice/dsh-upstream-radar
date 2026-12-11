import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyOwnerAliases, ownersOf } from '../core/discover.js'

const sources = [
  { id: 'a', type: 'repo', name: 'Old', repo: 'oldowner/repo', url: 'https://github.com/oldowner/repo' },
  { id: 'b', type: 'npm', name: 'pkg', repo: 'other/pkg', url: 'https://www.npmjs.com/package/pkg' },
]

test('ownersOf 去重', () => {
  assert.deepEqual(ownersOf(sources).sort(), ['oldowner', 'other'])
})

test('别名把 owner 换成新名', () => {
  const next = applyOwnerAliases(sources, { oldowner: 'newowner' })
  assert.equal(next[0].repo, 'newowner/repo')
  assert.equal(next[0].url, 'https://github.com/newowner/repo')
  assert.equal(next[1].repo, 'other/pkg')
})

test('没有别名时原样返回', () => {
  const next = applyOwnerAliases(sources, {})
  assert.equal(next[0].repo, 'oldowner/repo')
})
