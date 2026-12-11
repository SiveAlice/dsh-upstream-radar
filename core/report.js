import { REPORT_RULES, profileFacts } from './playbook.js'

/**
 * 报告提示词构造：喂给会话的输入。
 * 只放变化项，不放全量；格式固定四段，便于稳定产出。
 */

const FORMAT = [
  '按下面四段回复，不要寒暄、不要复述清单、不要自我评价：',
  '1. 一句结论（这轮到底要不要动、动哪个）',
  '2. 最该动的三条，每条带版本变化、理由、链接',
  '3. 别碰的，以及为什么（本机有补丁、跨大版本、通道关键）',
  '4. 记录文件路径',
].join('\n')

const SCOPE_LABEL = {
  all: '全部变化',
  update: '有更新',
  discovery: '新发现',
}

/** 把账本里的变化压成提示词。keys 非空时只讲这几条。 */
export function buildReportPrompt({ ledger, run, scope = 'all', keys, ledgerPath, profile = null, facts = '' }) {
  const items = (ledger.items ?? []).filter(item => item.status === 'new')
  const wantedAll = scope === 'all' ? items : items.filter(item => item.kind === (scope === 'update' ? 'update' : 'discovery'))
  const onlyThese = Array.isArray(keys) && keys.length > 0
  const wanted = onlyThese ? items.filter(item => keys.includes(item.key)) : wantedAll
  const label = onlyThese
    ? `只看 ${wanted.length} 条`
    : (SCOPE_LABEL[scope] ?? scope)

  const lines = wanted.map((item, index) => {
    const parts = [
      `${index + 1}. [${item.risk}] ${item.name} ${item.local ?? '?'} → ${item.remote}`,
      item.summary ? `   说明：${item.summary}` : '',
      item.relevant?.length ? `   相关：${item.relevant.join('、')}` : '',
      `   理由：${item.riskReason ?? ''}`,
      item.url ? `   链接：${item.url}` : '',
    ]
    return parts.filter(Boolean).join('\n')
  })

  const unchanged = (ledger.sources?.length ?? 0) - new Set(wanted.map(item => item.sourceId)).size

  return [
    `【上游雷达】${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    onlyThese
      ? `范围：${label}（用户只点了这几条，别的不谈）。`
      : `范围：${label}；共 ${wanted.length} 条待看，其余 ${Math.max(0, unchanged)} 个来源无变化。`,
    '',
    lines.length ? lines.join('\n') : '（没有可讲的条目）',
    '',
    `账本：${ledgerPath}`,
    '',
    onlyThese
      ? `${FORMAT}\n\n这次只讲上面这几条：直接给结论和处理建议，不要提到清单之外的来源。`
      : FORMAT,
    '',
    REPORT_RULES,
    profileFacts(profile),
    facts ? `\n本机事实：\n${facts}` : '',
  ].filter(Boolean).join('\n')
}
