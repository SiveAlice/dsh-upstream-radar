# 安全策略

## 报告漏洞

请**不要**公开提 Issue。用以下任意方式：

- GitHub 私密漏洞报告：仓库 Security → Report a vulnerability；
- 或邮件：silvermusic114514@gmail.com。

请在报告里写清版本、复现步骤和影响范围。48 小时内会回复。

## 范围

适用：插件本体（`index.js`、`client.js`、`core/`）及其发布包。

## 设计上的安全边界

- 插件**不保存**任何账号、token、API key；
- 账本、报告、备份全部留在本机，无遥测、无上传；
- 「工具」类型的来源会执行你填写的探测命令，只填可信命令；
- 模型更新需要会话具备 `plugin_manager` 权限，请自行评估授予范围；
- 插件不会代替你点 UAC、不改注册表、不碰 Windows 更新。

## 依赖

运行时只依赖 Node 内置模块和 DSH 宿主 API；`gh`、`pwsh`、`health_check.ps1` 为可选项，缺失时降级并提示。
