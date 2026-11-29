# 从 Fork 迁移回官方 Antigravity Console

本说明面向 `shinelinxx/paseo-antigravity-console` 的现有用户，帮助你直接切回原作者官方仓库 [`Kel077/paseo-antigravity-console`](https://github.com/Kel077/paseo-antigravity-console)，无需重新登录账号，也不会丢失用量看板与历史记录。

## 哪些数据天然兼容、哪些需要适配

- **天然兼容（无需改动）**：
  - `profiles/` 账号登录凭据与符号链接
  - `conversation-accounts.json` / `conversation-turn-accounts.json`（历史会话归属）
  - `pricing.json`（自定义价格）与用量统计看板
  - 默认账号（`defaultAccountId`）、账号顺序（`order`）、备注与官方 `fallback` 字段
- **唯一需要清理的 Fork 专有字段（仅在 `accounts.json` 内）**：
  - 移除 `routing`、`systemWeight` 和单账号 `weight`
  - 将 `fallback.strategy: "weighted"` 改为官方支持的 `"order"`

## 迁移步骤

### 1. 备份并清理 `accounts.json`（可选，推荐）

先只读预览将要清理的字段（不会修改文件）：

```bash
node scripts/migrate-to-official.cjs
```

确认无误后执行（会自动在同目录生成 `accounts.json.fork-backup-<时间戳>` 备份，权限 `0600`）：

```bash
node scripts/migrate-to-official.cjs --apply
```

> 若自定义了 Paseo 数据目录，可追加 `--home <PASEO_HOME>`。

### 2. 切换插件源码到官方仓库

保持插件运行 ID 仍为 `antigravity-accounts`，即可直接沿用 `~/.paseo/plugin-data/antigravity-accounts` 下的全部数据：

- **如果你是本地 Git 目录安装**：

```bash
cd <你的插件目录>
git remote add upstream https://github.com/Kel077/paseo-antigravity-console.git 2>/dev/null || true
git fetch upstream main
git checkout -B official-main upstream/main
paseo plugin reload antigravity-accounts
```

- **如果你是 Paseo 托管 Git 安装（`git:shinelinxx/paseo-antigravity-console`）**：

```bash
paseo plugin install git:Kel077/paseo-antigravity-console --id antigravity-accounts
paseo plugin reload antigravity-accounts
```

> 注：切换后如提示同名已安装，先备份 `~/.paseo/plugin-settings/antigravity-accounts` 再 `paseo plugin remove antigravity-accounts` 并重新安装官方源（`plugin-data/antigravity-accounts` 中的登录与看板数据不会被删除）。

### 3. 关于官方 `v0.3.1`（`acee7e8`）的模型族 ID 兼容提示

官方 `v0.3.1`（`acee7e8`）存在一处已知问题：Paseo 传入无强度后缀的基础模型 ID（如 `gemini-4-neon`），而 `agy models` 返回带后缀 ID（如 `gemini-4-neon-high`），导致部分会话打开时误报 `No healthy account is available`。

- 如果官方 `main` 尚未合入修复，只需在 `server/orchestrator.ts` 的 `cachedModelIds()` 中补充 `id.replace(EFFORT_SUFFIX, "")`（1 行改动）再执行 `paseo plugin reload antigravity-accounts` 即可恢复正常。
- 一旦官方发布包含该修复的新版本，直接 `git pull` / `paseo plugin update` 即可，不再需要任何本地补丁。

## 回退方式

如需恢复原始 `accounts.json`（切回 fork 分支前）：

```bash
node scripts/migrate-to-official.cjs --rollback "<备份文件路径>"
```
