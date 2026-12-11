# 架构

三层，可移植优先。

```
core/     纯逻辑：来源合并、检查器、规则、报告/更新提示词、账本
index.js  Host 半：路由、会话投递、插件管理器、体检、任务
client.js Client 半：侧栏面板（巡检 / 更新 / 收录 / 报告 / 设置）
```

## 数据流

```
来源清单 + 已装插件 + 手动来源
        │  mergeSources（清单 > 自动 > 手动）
        ▼
   check / discover  ──gh / npm──▶  条目（账本 items）
        │
        ├─ 解读 ─▶ buildReportPrompt ─▶ 会话（模型）＋ md 文件
        └─ 更新 ─▶ 程序任务(job) 或 交给模型（delegate）
                       │
                       ├─ 备份 profile
                       ├─ 逐条安装（失败即停）
                       ├─ 体检（可降级为 skipped）
                       └─ 记账（actions）
```

## 关键模块

| 文件 | 职责 |
|---|---|
| `core/index.js` | 加载来源、并发检查、判定、写账本、对账（装到位自动收掉） |
| `core/sources.js` | 三路合并、仓库 URL 解析 |
| `core/installed-sources.js` | 已安装插件 → 来源 |
| `core/installed.js` | 已安装版本（profile → node_modules → 清单） |
| `core/resolve.js` | 运行时路径解析与降级项 |
| `core/playbook.js` | 内置规范、环境画像文本 |
| `core/update-prompt.js` / `core/report.js` | 提示词构造 |
| `core/checkers.js` / `core/discover.js` | gh / npm 检查、仓库发现 |
| `core/ledger.js` | 账本读写与裁剪 |

## 路径解析

优先级：设置 → `DSH_*` 环境变量 → 探测（PATH / 插件安装位置）→ 旧路径（存在才用）→ 不可用。

**旧数据优先**：只要旧数据目录里有 `ledger.json`，就一直用它，不迁移、不重建。

## 更新任务

- 同一时间只允许一个 job；
- 逐条串行，失败即停；
- 结束后体检；体检不可用记 `skipped`，不冒充 `pass`；
- 记账后刷新已安装版本缓存。

## 降级

`state.degraded[]` 由 `resolveRuntime` 与当前设置共同计算：

- `github`：找不到 gh；
- `health`：未配置体检脚本；
- `manifest`：没有来源清单。

界面顶部黄条展示，缺一项不影响其他功能。

## 测试

`node --test test/`：规则、账本、报告、发现、裁剪、已安装版本、三路合并、对账、路径解析、提示词。
