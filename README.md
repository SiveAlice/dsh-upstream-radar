# 上游雷达（Upstream Radar）

[![ci](https://github.com/SiveAlice/dsh-upstream-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/SiveAlice/dsh-upstream-radar/actions/workflows/ci.yml)

DSH 侧栏插件：盯住你装的插件、工具、库和相关仓库，发现新版本或新仓库，**能直接更新，失败能回滚**。

```
巡检 → 解读 → 更新（模型 / 程序）→ 体检 → 记账 → 回滚
```

## 功能

| 板块 | 做什么 |
|---|---|
| **巡检** | 并发检查来源，分「有更新 / 新发现」，按风险分绿黄红 |
| **更新** | 程序直接装（有进度、失败即停）或交给模型装（带备份与规范） |
| **收录** | 清单 + 已装插件自动收录 + 手动添加工具/仓库，三种来源合并 |
| **报告** | 把变化交给模型写成建议，存 md 并送进你指定的会话 |
| **设置** | 会话绑定、扫描节奏、保留策略、路径与执行偏好 |

特点：

- **不静默降级**：缺 `gh`、体检脚本或清单时，面板顶部明确提示；
- **旧数据优先**：已有账本/设置不会被迁移或重置；
- **内置规范**：更新前看变更、失败即停、装完验证，不依赖外部技能；
- **可回滚**：每次成功更新都留备份与记录，一条命令装回旧版。

## 界面

巡检页：按 Owner 分组、风险分级、每条可直接更新或解读。

![巡检面板](docs/images/panel.png)

更新页：选执行方式与报告会话，查看更新记录与回滚。

![更新面板](docs/images/update.png)

## 安装

要求：DSH 0.2.x（Windows 优先）、Node 20+。

1. 从 [Releases](https://github.com/SiveAlice/dsh-upstream-radar/releases) 下载 `dsh-upstream-radar-x.y.z.tgz`；
2. 在 DSH 里安装本地包：让 Agent 执行
   ```
   plugin_manager install_bundle <tgz 的绝对路径>
   ```
   或在插件管理界面选择「本地安装」；
3. 侧栏出现雷达图标，点开主面板。

首次打开会出现「首次使用」卡片：绑定会话 → 选执行方式 → 按需填来源清单。留空也能用（只自动收录已装插件）。

## 第一次使用

1. **绑定会话**：设置 → 报告会话，选一个打开着的会话（报告和解读会送到那里）；
2. **选执行方式**：更新页的「模型 / 程序」，随时可切；
3. **加来源**：收录页可以自动收录已装插件，也能手动加工具或仓库；
4. **跑一次巡检**：巡检页点「巡检」，看有多少条变化。

## 可选依赖

| 能力 | 依赖 | 缺失时 |
|---|---|---|
| GitHub 检查 | `gh` CLI 并已登录 | 顶部黄条提示，GitHub 类来源跳过 |
| 更新后体检 | `health_check.ps1` | 体检记 `skipped`，不会冒充通过 |
| PowerShell | `pwsh`（推荐 7+） | 回退 `powershell` |
| 本地版本 | profile 的 `package.json` | 回退清单里的版本 |

路径都能在「设置 → 路径」里手填，留空自动探测。

## 数据在哪

| 内容 | 位置 |
|---|---|
| 账本 | `<数据目录>/ledger.json` |
| 设置 | `<数据目录>/settings.json` |
| 报告 | `<数据目录>/reports/` |
| 备份 | `<数据目录>/backups/` |

数据目录解析顺序：`DSH_RADAR_DIR` → 旧安装目录（存在就沿用）→ `<profile>/upstream-radar`。

升级前会把 `settings.json` 和 `ledger.json` 复制到 `pre-upgrade-<版本>/`。

## 环境变量

| 变量 | 用途 |
|---|---|
| `DSH_PROFILE_DIR` | profile 目录 |
| `DSH_RADAR_DIR` | 数据目录 |
| `DSH_RADAR_SOURCES` | 来源清单路径 |
| `DSH_GH_PATH` | `gh` 路径 |
| `DSH_PWSH` | `pwsh` 路径 |

## 兼容性与权限

- 实测环境：DSH 0.2.2-rc.5 / Windows 11；Linux 与 macOS 未验证；
- **模型更新**需要会话具备调用 `plugin_manager` 的权限；没有权限时请用「程序」模式；
- 手动来源里的「探测命令」会真的执行，只填可信命令；
- 回滚只对 registry 安装的插件有效；git / tarball 安装的用备份恢复；
- 无遥测、不上传数据：账本、报告、备份全部留在本机。

## 它不做什么

- 不改 Windows 更新、不清理系统缓存；
- 不代点 UAC、不改注册表；
- 不装系统级软件（工具类只给手动指引）；
- 不内置任何凭据。

## 常见问题

**点「更新·模型」没反应？**
看顶部提示条：正常会显示「已交给会话」；提示「刚委派过」说明 10 分钟内已发过。

**更新后列表还在？**
装到位会在下一次读取状态时自动对账消失；没消失说明版本没变，去会话里看报错。

**会话下拉只有几个？**
只列运行中的会话；历史会话标「未打开」，需要先打开，或直接粘贴 `session-xxx`。

**工具类更新一直挂着？**
它们没有自动通道，更新完点「标记完成」收掉。

## 开发

```bash
node --test test/          # 37 条单测
node tools/smoke-host.mjs  # 用临时目录 + 假宿主跑一遍 Host 半
pnpm pack                  # 出 tgz
```

目录：

```
index.js      Host 半：路由、会话投递、插件管理器、体检、更新任务
client.js     Client 半：侧栏面板
core/         纯逻辑：来源合并、检查器、规则、提示词、账本、路径解析
docs/         使用说明与架构
test/         单元测试
tools/        开发辅助脚本
```

## 贡献

欢迎 Issue 和 PR。提交前请：

1. `node --test test/` 全过；
2. 升版本号并更新 `CHANGELOG.md`；
3. 不要在提交里带 `node_modules`、`*.tgz`、账本和个人数据。

## 许可

[MIT](LICENSE)
