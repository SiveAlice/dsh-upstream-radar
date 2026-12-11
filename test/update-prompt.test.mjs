import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildUpdatePrompt } from '../core/update-prompt.js'

const entries = [
  { name: 'dsh-video-storyboard', from: '0.8.5', to: '0.9.0', risk: 'yellow', why: '新增字幕导出', url: 'https://x' },
  { name: 'cixisound', from: '1.0.3', to: '1.0.4', risk: 'red' },
]

test('清单按顺序列出并带风险', () => {
  const prompt = buildUpdatePrompt({ entries, backup: 'D:/bak' })
  assert.ok(prompt.includes('1. dsh-video-storyboard  0.8.5 → 0.9.0'))
  assert.ok(prompt.includes('黄'))
  assert.ok(prompt.includes('2. cixisound'))
  assert.ok(prompt.includes('红'))
  assert.ok(prompt.includes('D:/bak'))
})

test('规则里包含禁止更新自身与失败即停', () => {
  const prompt = buildUpdatePrompt({ entries, backup: 'B', healthCheck: 'D:/scripts/health_check.ps1' })
  assert.ok(prompt.includes('dsh-upstream-radar'))
  assert.ok(prompt.includes('失败就立即停下'))
  assert.ok(prompt.includes('health_check.ps1'))
  assert.ok(prompt.includes('内置规范'))
})

test('没有体检脚本时明确写“跳过”，不冒充检查过', () => {
  const prompt = buildUpdatePrompt({ entries, backup: 'B' })
  assert.ok(prompt.includes('未配置体检脚本'))
  assert.ok(prompt.includes('未体检'))
})

test('空清单也能生成合法指令', () => {
  const prompt = buildUpdatePrompt({ entries: [], backup: 'B' })
  assert.ok(prompt.includes('（空清单）'))
})
