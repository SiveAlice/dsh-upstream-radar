# 贡献指南

## 报问题

用 [Issue 模板](https://github.com/SiveAlice/dsh-upstream-radar/issues/new/choose)，尽量带上：

- 插件版本、DSH 版本；
- 复现步骤、预期与实际；
- 面板顶部是否有降级提示；
- 相关日志（账本 `actions` 片段、会话报错原文）。

## 提问

使用问题、想法、配置分享请去 [Discussions](https://github.com/SiveAlice/dsh-upstream-radar/discussions)，Issue 留给可复现的 bug。

## 提代码

1. Fork 并新建分支（`fix/...` 或 `feat/...`）；
2. 只改必要文件，不要提交 `node_modules`、`*.tgz`、账本、个人路径；
3. 本地必须通过：

   ```bash
   node --test
   node tools/smoke-host.mjs
   ```

4. 升版本号并更新 `CHANGELOG.md`；
5. 提交信息用 `fix: / feat: / docs: / ci:` 前缀，说明“为什么”；
6. 提 PR，描述里写清动机和测试方式。

## 发布流程（维护者）

```bash
# 1. 改代码 → 测试 → 更新 CHANGELOG → 升 package.json 版本
node --test
pnpm pack

# 2. 提交并打签名 tag
git add -A
git commit -m "chore: x.y.z"
git tag -s vX.Y.Z -m "vX.Y.Z"
git push && git push --tags

# 3. 发 Release，附 tgz
gh release create vX.Y.Z dsh-upstream-radar-X.Y.Z.tgz --title "vX.Y.Z" --notes-file release-notes.md
```

## 约定

- 界面文案用中文，代码注释尽量写“为什么”；
- 不引入系统级依赖，不代点 UAC、不改注册表；
- 新增来源类型时，同步更新 `core/sources.js`、使用说明与示例。
