import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseVersion, compareVersions, riskOf, relevanceOf, behindScore, itemKey, normalizeTag, isPrerelease, compareNumeric } from '../core/rules.js'

test('parseVersion 容忍 v 前缀与缺位', () => {
  assert.deepEqual(parseVersion('v0.8.5'), { major: 0, minor: 8, patch: 5, raw: '0.8.5' })
  assert.deepEqual(parseVersion('2.1'), { major: 2, minor: 1, patch: 0, raw: '2.1' })
  assert.equal(parseVersion('dev'), null)
})

test('compareVersions 分级正确', () => {
  assert.equal(compareVersions('0.8.5', '0.9.0'), 'minor')
  assert.equal(compareVersions('0.8.5', '1.0.0'), 'major')
  assert.equal(compareVersions('1.2.3', '1.2.4'), 'patch')
  assert.equal(compareVersions('1.2.3', '1.2.3'), 'same')
  assert.equal(compareVersions('x', '1.0.0'), 'unknown')
})

test('风险分级：红黄绿', () => {
  assert.equal(riskOf({ level: 'major' }).risk, 'red')
  assert.equal(riskOf({ level: 'minor' }).risk, 'yellow')
  assert.equal(riskOf({ level: 'patch' }).risk, 'green')
  assert.equal(riskOf({ level: 'patch', patched: true }).risk, 'red')
  assert.equal(riskOf({ level: 'minor', notes: 'breaking change' }).risk, 'red')
})

test('相关性命中关键词', () => {
  const hits = relevanceOf('修复了字幕导出与 ASR 超时', 'video')
  assert.ok(hits.includes('字幕'))
  assert.ok(hits.includes('asr'))
})

test('落后分数与去重键', () => {
  assert.ok(behindScore('major') > behindScore('minor'))
  assert.equal(behindScore('patch', 30), 1.5)
  assert.equal(itemKey('npm:x', '1.0.0'), 'npm:x@1.0.0')
})

test('tag 规范化：仓库名前缀、v、FFmpeg 的 n', () => {
  assert.equal(normalizeTag('lxml-6.2.1', ['lxml']), '6.2.1')
  assert.equal(normalizeTag('v0.2.3-alpha.4', ['dsh']), '0.2.3')
  assert.equal(normalizeTag('n7.1', []), '7.1')
  assert.equal(normalizeTag('lxml-6.2.1', []), '6.2.1')
})

test('预发布识别与数值比较', () => {
  assert.equal(isPrerelease('0.2.3-alpha.4'), true)
  assert.equal(isPrerelease('1.0.0-rc1'), true)
  assert.equal(isPrerelease('2.56.0'), false)
  assert.equal(compareNumeric('8.0', '4.4'), 1)
  assert.equal(compareNumeric('2.56.0', '2.56.0'), 0)
  assert.equal(compareNumeric('0.6.1', '9.1'), -1)
})
