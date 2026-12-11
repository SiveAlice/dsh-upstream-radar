/**
 * 更新委派指令：交给模型在会话里执行时用的提示词。
 * 纯函数，便于单测。
 */

import { UPDATE_RULES, profileFacts } from './playbook.js'

export function buildUpdatePrompt({ entries = [], backup = '', healthCheck = '', profile = null } = {}) {
  const list = entries.map((entry, index) => {
    const parts = [
      `${index + 1}. ${entry.name}  ${entry.from || '?'} → ${entry.to}  （${riskLabel(entry.risk)}）`,
      entry.why ? `   说明：${entry.why}` : '',
      entry.url ? `   来源：${entry.url}` : '',
    ]
    return parts.filter(Boolean).join('\n')
  })

  const facts = profileFacts(profile)

  return [
    '【上游雷达 · 更新执行】',
    `profile 已备份到：${backup}`,
    '',
    `要更新的清单（共 ${entries.length} 条，按顺序一条一条来）：`,
    list.join('\n') || '（空清单）',
    '',
    '执行规则：',
    '1. 只动上面清单里的包；绝不更新 dsh-upstream-radar 自身；',
    '2. 每条用 plugin_manager 的 updateBundle；某一条失败就立即停下，不要继续后面的；',
    '3. 不改任何配置、不装系统软件、不动注册表、不碰其他插件；',
    healthCheck
      ? `4. 全部结束后运行 ${healthCheck}，把退出码贴出来；`
      : '4. 本机未配置体检脚本，跳过体检，并在汇报里注明“未体检”；',
    '5. 最后按四段汇报：执行结果 / 失败原因 / 体检结论 / 备份路径。',
    '',
    UPDATE_RULES,
    facts ? `\n${facts}` : '',
  ].filter(Boolean).join('\n')
}

function riskLabel(risk) {
  if (risk === 'red') return '红：高风险，已确认'
  if (risk === 'yellow') return '黄：注意行为变化'
  return '绿：低风险'
}
