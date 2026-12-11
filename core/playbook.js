/**
 * 内置规范：把“有技能的人会做的事”写成固定段落，注入提示词。
 * 对方没装技能、会话里没有记忆，也按这套规矩走。
 */

export const UPDATE_RULES = [
  '执行规范（来自插件内置规范）：',
  '1. 只动清单里列出的包，不额外升级别的插件；',
  '2. 动之前确认已备份（宿主已完成，不要重复备份）；',
  '3. 先看新版本的变更说明，判断是否跨大版本、是否有破坏性变更；',
  '4. 一条失败就立即停止，不要继续后面的；',
  '5. 装完核对版本号，能启动/能加载才算完成；',
  '6. 不碰 Windows 更新、不改系统设置、不代点 UAC、不动注册表。',
].join('\n')

export const REPORT_RULES = [
  '判断规范（来自插件内置规范）：',
  '1. 先说结论：这轮要不要动，动哪个；',
  '2. 判断依据用版本跨度、破坏性变更、本机补丁、依赖关系，不要凭感觉；',
  '3. 不确定的写“不确定”，不要编造 changelog 内容；',
  '4. 不推荐系统级改动（Windows 更新、系统清理、注册表）。',
].join('\n')

/** 环境画像 → 可读的事实段落；没填就返回空串。 */
export function profileFacts(profile) {
  if (!profile || typeof profile !== 'object') return ''
  const lines = []
  if (Array.isArray(profile.installRoots) && profile.installRoots.length) {
    lines.push(`- 安装位置：${profile.installRoots.join('、')}`)
  }
  if (Array.isArray(profile.forbiddenPaths) && profile.forbiddenPaths.length) {
    lines.push(`- 不许触碰：${profile.forbiddenPaths.join('、')}`)
  }
  if (profile.redPolicy === 'major') lines.push('- 红标判定：跨大版本视为高风险')
  if (profile.redPolicy === 'stopped') lines.push('- 红标判定：长期停更视为高风险')
  if (profile.redPolicy === 'manual') lines.push('- 红标判定：由用户手动标记高风险')
  if (profile.keepInstallers === false) lines.push('- 安装包：装完即可删（官网可重下）')
  if (profile.keepInstallers === true) lines.push('- 安装包：保留，便于回滚')
  if (profile.autoUpdate === 'off') lines.push('- 自动更新：关闭，一律先确认')
  return lines.length ? `用户环境画像：\n${lines.join('\n')}` : ''
}
