# Upstream Radar

[简体中文](README.md) · **English**

[![ci](https://github.com/SiveAlice/dsh-upstream-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/SiveAlice/dsh-upstream-radar/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/SiveAlice/dsh-upstream-radar?label=release)](https://github.com/SiveAlice/dsh-upstream-radar/releases)
[![license](https://img.shields.io/github/license/SiveAlice/dsh-upstream-radar)](LICENSE)
[![platform](https://img.shields.io/badge/platform-Windows%20%C2%B7%20DSH%200.2.x-2563eb)](https://github.com/SiveAlice/dsh-upstream-radar#compatibility)

A DSH sidebar plugin that watches your installed plugins, tools, libraries and repos for upstream releases — and can install updates, with a rollback path.

```
Scan → Explain → Update (model / program) → Verify → Record → Rollback
```

![Panel](docs/images/panel.png)

## Features

| Tab | What it does |
|---|---|
| **Scan** | Concurrent source checks, split into “updates” and “new repos”, risk-tagged green/yellow/red |
| **Update** | Program mode (progress, stop on first failure) or model mode (backup first, with a built-in playbook) |
| **Sources** | Manifest + auto-collected installed plugins + manually added tools/repos |
| **Report** | Hands changes to a model, writes a markdown report and delivers it to a session |
| **Settings** | Session binding, scan cadence, retention, paths, execution preferences |

Design notes:

- **No silent degradation** — missing `gh`, health script or manifest is shown in the UI;
- **Existing data wins** — an existing ledger/settings is never migrated or reset;
- **Built-in playbook** — review changes, stop on failure, verify after install; no external skill required;
- **Rollback** — every successful update keeps a backup and a record.

## Install

Requirements: DSH 0.2.x (Windows first), Node 20+.

**Option A — Release (recommended)**

1. Download `dsh-upstream-radar-x.y.z.tgz` from [Releases](https://github.com/SiveAlice/dsh-upstream-radar/releases/latest);
2. In DSH, install the local bundle:
   ```
   plugin_manager install_bundle <absolute path to the tgz>
   ```
3. The radar icon appears in the sidebar.

**Option B — From source**

```bash
git clone https://github.com/SiveAlice/dsh-upstream-radar.git
cd dsh-upstream-radar
pnpm pack
plugin_manager install_bundle "$PWD/dsh-upstream-radar-1.0.3.tgz"
```

Upgrading: install the new tgz; existing data is reused.

## First run

1. Bind a session (Settings → report session);
2. Pick an execution mode (model / program);
3. Add sources (auto-collect installed plugins, or add tools/repos manually);
4. Run a scan.

## Configuration

| Item | Notes |
|---|---|
| Report session | Where reports and explanations are delivered |
| Execution mode | Model (hand off to a session) or program (host installs) |
| Scan cadence | Manual window, auto interval (1–30 days) |
| Retention | Scan history 1–5, reports 10/30/50 |
| Paths | Manifest / `gh` / `pwsh` / health script; empty = auto-detect |
| Environment profile | Install roots, forbidden paths, red-flag policy, installer retention |

Environment variables: `DSH_PROFILE_DIR`, `DSH_RADAR_DIR`, `DSH_RADAR_SOURCES`, `DSH_GH_PATH`, `DSH_PWSH`.

Data lives in `<data dir>/ledger.json`, `settings.json`, `reports/`, `backups/`. See the [Chinese manual](docs/使用说明.md) for details.

## Compatibility

| Item | Requirement |
|---|---|
| DSH | `>= 0.2.2-rc.2` |
| Node | `>= 20` |
| OS | Windows 10/11 tested; Linux/macOS untested |
| Optional | `gh`, `pwsh`, `health_check.ps1` |

Model-mode updates require the target session to be allowed to call `plugin_manager`; otherwise use program mode.

## Docs

- [Usage guide (Chinese)](docs/使用说明.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Changelog](CHANGELOG.md)
- [Discussions](https://github.com/SiveAlice/dsh-upstream-radar/discussions)
- [Issues](https://github.com/SiveAlice/dsh-upstream-radar/issues)

## FAQ

**“Update · model” seems to do nothing.** Check the message bar: it should say “handed to session”; “already delegated” means it was sent within the last 10 minutes.

**The item is still listed after an update.** It is reconciled on the next state read once the installed version matches; otherwise the session log has the error.

**Only a few sessions in the picker.** Only live sessions are listed; closed ones are marked “not open”. You can also paste a `session-…` id.

**Tool items never disappear.** They have no auto-update path; click “mark done” after updating manually.

## Development

```bash
node --test                 # 37 unit tests
node tools/smoke-host.mjs   # 9 smoke checks with temp dirs
pnpm pack                   # build the tgz
```

## Contributing

Issues and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). For questions, use [Discussions](https://github.com/SiveAlice/dsh-upstream-radar/discussions).

## Security

No credentials are stored, nothing is uploaded. See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 SiveAlice
