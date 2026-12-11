# 上游雷达（Upstream Radar）

**简体中文** · [English](README.en.md)

[![ci](https://github.com/SiveAlice/dsh-upstream-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/SiveAlice/dsh-upstream-radar/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/SiveAlice/dsh-upstream-radar?label=release)](https://github.com/SiveAlice/dsh-upstream-radar/releases)
[![license](https://img.shields.io/github/license/SiveAlice/dsh-upstream-radar)](LICENSE)
[![platform](https://img.shields.io/badge/platform-Windows%20%C2%B7%20DSH%200.2.x-2563eb)](https://github.com/SiveAlice/dsh-upstream-radar#兼容性)

DSH 侧栏插件：盯住你装的插件、工具、库和相关仓库，发现新版本或新仓库，**能直接更新，失败能回滚**。

```
巡检 → 解读 → 更新（模型 / 程序）→ 体检 → 记账 → 回滚
```

![巡检面板](docs/images/panel.png)

## 目录

- [功能](#功能)
- [安装](#安装)
- [第一次使用](#第一次使用)
- [界面](#界面)
- [配置](#配置)
- [兼容性](#兼容性)
- [文档](#文档)
- [常见问题](#常见问题)
- [开发](#开发)
- [贡献](#贡献)
- [安全](#安全)
- [许可](#许可)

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

## 安装

要求：DSH 0.2.x（Windows 优先）、Node 20+。

**方式一：下载 Release（推荐）**

1. 打开 [Releases](https://github.com/SiveAlice/dsh-upstream-radar/releases/latest)，下载 `dsh-upstream-radar-x.y.z.tgz`；
2. 在 DSH 里安装本地包：让 Agent 执行
   ```
   plugin_manager install_bundle <tgz 的绝对路径>
   ```
   或在插件管理界面选择「本地安装」；
3. 侧栏出现雷达图标，点开主面板。

**方式二：从源码打包**

```bash
git clone https://github.com/SiveAlice/dsh-upstream-radar.git
cd dsh-upstream-radar
pnpm pack
plugin_manager install_bundle "$PWD/dsh-upstream-radar-1.0.3.tgz"
```

升级：重复上面的步骤安装新 tgz，旧数据会自动沿用。

## 第一次使用

1. **绑定会话**：设置 → 报告会话，选一个打开着的会话（报告和解读会送到那里）；
2. **选执行方式**：更新页的「模型 / 程序」，随时可切；
3. **加来源**：收录页可以自动收录已装插件，也能手动加工具或仓库；
4. **跑一次巡检**：巡检页点「巡检」，看有多少条变化。

## 界面

巡检页：按 Owner 分组、风险分级、每条可直接更新或解读。

![巡检面板](docs/images/panel.png)

更新页：选执行方式与报告会话，查看更新记录与回滚。

![更新面板](docs/images/update.png)

## 配置

| 项 | 说明 |
|---|---|
| 报告会话 | 报告与解读送到哪个会话；可下拉选、可粘贴 ID |
| 执行方式 | 模型（交给会话）或程序（宿主直接装） |
| 扫描节奏 | 手动窗口天数、定时间隔天数（1–30） |
| 保留策略 | 扫描历史 1–5 次、报告 10/30/50 份 |
| 路径 | 清单 / gh / pwsh / 体检脚本，留空自动探测 |
| 环境画像 | 安装位置、禁止触碰目录、红标判定、安装包去留 |

数据位置见 [使用说明 · 数据与文件](docs/使用说明.md#九数据与文件)。

环境变量：

| 变量 | 用途 |
|---|---|
| `DSH_PROFILE_DIR` | profile 目录 |
| `DSH_RADAR_DIR` | 数据目录 |
| `DSH_RADAR_SOURCES` | 来源清单路径 |
| `DSH_GH_PATH` | `gh` 路径 |
| `DSH_PWSH` | `pwsh` 路径 |

## 兼容性

| 项 | 要求 |
|---|---|
| DSH | `>= 0.2.2-rc.2`（声明于 `dsh.engines`） |
| Node | `>= 20` |
| 系统 | Windows 10/11 实测；Linux / macOS 未验证 |
| 可选依赖 | `gh`（GitHub 检查）、`pwsh`、`health_check.ps1`（体检） |

模型更新需要会话具备调用 `plugin_manager` 的权限；没有权限时请用「程序」模式。

## 文档

| 文档 | 内容 |
|---|---|
| [使用说明](docs/使用说明.md) | 五个板块、两种更新、收录、报告、FAQ |
| [架构](docs/ARCHITECTURE.md) | 分层、数据流、任务与降级 |
| [更新记录](CHANGELOG.md) | 每版改了什么 |
| [Discussions](https://github.com/SiveAlice/dsh-upstream-radar/discussions) | 使用问题、想法、配置分享 |
| [Issues](https://github.com/SiveAlice/dsh-upstream-radar/issues) | 报 bug、提需求 |
| [Releases](https://github.com/SiveAlice/dsh-upstream-radar/releases) | 安装包与版本说明 |

## 常见问题

**点「更新·模型」没反应？**
看顶部提示条：正常会显示「已交给会话」；提示「刚委派过」说明 10 分钟内已发过。

**更新后列表还在？**
装到位会在下一次读取状态时自动对账消失；没消失说明版本没变，去会话里看报错。

**会话下拉只有几个？**
只列运行中的会话；历史会话标「未打开」，需要先打开，或直接粘贴 `session-xxx`。

**工具类更新一直挂着？**
它们没有自动通道，更新完点「标记完成」收掉。

更多见 [使用说明 · 常见问题](docs/使用说明.md#十一常见问题)。

## 开发

```bash
node --test            # 37 条单测
node tools/smoke-host.mjs   # 临时目录 + 假宿主，9 项冒烟
pnpm pack              # 出 tgz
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

欢迎 Issue 和 PR，提交前请先看 [贡献指南](CONTRIBUTING.md)。

## 安全

插件不存密钥、不上传数据。漏洞报告方式见 [SECURITY.md](SECURITY.md)。

## 许可

[MIT](LICENSE) © 2026 SiveAlice
