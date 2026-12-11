import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildReportPrompt } from '../core/report.js'

const ledger = {
  sources: [{ id: 's1' }, { id: 's2' }],
  items: [
    { key: 'a', status: 'new', sourceId: 's1', name: 'Alpha', local: '1.0.0', remote: '1.1.0', risk: 'green', summary: '修了一个小问题', relevant: ['字幕'], url: 'https://x/a' },
    { key: 'b', status: 'new', sourceId: 's2', name: 'Beta', local: '2.0.0', remote: '3.0.0', risk: 'red', summary: 'Breaking', riskReason: '跨大版本' },
  ],
}

test('全量提示词包含两条', () => {
  const prompt = buildReportPrompt({ ledger, scope: 'all', ledgerPath: 'L' })
  assert.ok(prompt.includes('Alpha'))
  assert.ok(prompt.includes('Beta'))
  assert.ok(prompt.includes('四段'))
})

test('keys 指定后只讲那一条', () => {
  const prompt = buildReportPrompt({ ledger, scope: 'items', keys: ['a'], ledgerPath: 'L' })
  assert.ok(prompt.includes('Alpha'))
  assert.ok(!prompt.includes('Beta'))
  assert.ok(prompt.includes('只看 1 条'))
})

test('空账本给出可读文案', () => {
  const prompt = buildReportPrompt({ ledger: { sources: [], items: [] }, ledgerPath: 'L' })
  assert.ok(prompt.includes('没有可讲的条目'))
})
