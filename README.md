# GitHub Desktop 右键菜单汉化补丁

一个轻量的 Node.js 补丁工程，用于把 GitHub Desktop 的**原生菜单**（右键上下文菜单、编辑菜单、顶部应用菜单）从英文替换为中文。

补丁只做一件事：在 Electron 主进程加载时接管 `Menu`，翻译菜单项的 `label`。它不修改应用业务代码，不联网，不收集任何数据，可随时一键回滚。

## 特性

- **一键安装**：`node install.js` 自动从环境变量定位 GitHub Desktop 安装目录，并自动选取最新的 `app-X.Y.Z` 版本目录。
- **自动备份**：安装前把 `main.js` 与 `index.html` 备份到 `<安装目录>/zh-cn-backup/app-X.Y.Z/`，原文件可完整还原。
- **幂等注入**：向 `main.js` 头部注入 `require("./zh-cn/context-menu.js")` 前会检测注入标记，重复执行不会重复注入。
- **一键回滚**：`node install.js --restore` 从备份恢复原文件，并移除本补丁写入的 `zh-cn/` 资源。
- **只探测不写入**：`node install.js --dry-run` 打印将执行的每一步，不做任何改动，适合先验证环境。
- **运行保护**：检测到 GitHub Desktop 正在运行时中止操作，避免写入被占用文件（可用 `--force` 跳过）。
- **不写死路径**：安装目录全部由 `process.env.LOCALAPPDATA` 等环境变量推导，换台机器可直接运行。
- **失败不致命**：补丁模块内部吞掉所有异常，最坏情况是菜单不翻译，不会导致应用无法启动。

## 环境要求

- Windows 10 / 11（脚本同时兼容 macOS / Linux 的目录推导，但仅在 Windows 上验证过）
- Node.js 16 及以上
- 已安装 GitHub Desktop（3.x / 4.x 均已适配，版本目录名形如 `app-4.0.0`）

## 安装

```bash
# 1. 完全退出 GitHub Desktop（包括任务栏托盘图标）
# 2. 在工程根目录执行
node install.js
```

先看一遍将要执行的动作，不写入任何文件：

```bash
node install.js --dry-run
```

安装脚本会依次完成：

1. 定位安装根目录：`%LOCALAPPDATA%\GitHubDesktop`（可用 `--dir` 或环境变量 `GITHUB_DESKTOP_HOME` 覆盖）
2. 扫描并选取最新的 `app-X.Y.Z` 目录
3. 备份 `resources/app/main.js` 与 `resources/app/index.html` 到 `zh-cn-backup/app-X.Y.Z/`
4. 复制 `zh-cn/context-menu.js`、`zh-cn/context-zh.json` 到 `resources/app/zh-cn/`
5. 在 `main.js` 头部注入 `/*zh-cn-context-patch*/require("./zh-cn/context-menu.js");`
6. 重启 GitHub Desktop，右键菜单即显示中文

安装后目录结构示意：

```
%LOCALAPPDATA%\GitHubDesktop\
├── app-4.0.0\
│   └── resources\app\
│       ├── main.js                  # 头部多了一行 require 注入
│       ├── index.html
│       └── zh-cn\
│           ├── context-menu.js      # 补丁逻辑
│           └── context-zh.json      # 英文 → 中文词典
└── zh-cn-backup\
    └── app-4.0.0\
        ├── main.js                  # 安装前的原始备份
        ├── index.html
        └── manifest.json            # 安装记录（版本、时间、注入标记）
```

## 回滚

```bash
node install.js --restore          # 从备份恢复
node install.js --restore --dry-run  # 只预览回滚动作
```

回滚会：

1. 用 `zh-cn-backup/app-X.Y.Z/main.js`、`index.html` 覆盖回 `resources/app/`
2. 删除 `resources/app/zh-cn/context-menu.js` 与 `context-zh.json`
3. 若 `zh-cn/` 目录已空则一并移除

> 注意：`index.html` 会被还原为安装前状态。如果你另外安装过界面（renderer）汉化补丁，那份补丁对 `index.html` 的改动也会被一并还原，需要重新执行对应补丁。

## 升级 GitHub Desktop 之后

GitHub Desktop 每次更新都会安装到新的 `app-X.Y.Z` 目录，旧的 `main.js` 注入自然失效（新版本目录是干净的）。升级后重做一次即可：

```bash
node install.js
```

脚本会自动选中最新版本目录并对它应用补丁，旧版本的备份仍保留在 `zh-cn-backup/` 下，可随时清理。

若想清理旧版本残留，手动删除 `zh-cn-backup/` 下不再使用的 `app-X.Y.Z` 目录即可，脚本不会自动删除备份。

## 目录结构（本工程）

```
github-desktop-zh-cn-patch/
├── install.js               # 安装 / 回滚 / 探测脚本
├── zh-cn/
│   ├── context-menu.js      # 主进程菜单翻译补丁（幂等，异常自吞）
│   └── context-zh.json      # 菜单词条词典（英文 label → 中文）
├── README.md
└── LICENSE
```

## 工作原理

1. `install.js` 把 `zh-cn/` 复制进应用资源目录，并在 `main.js` **最前面**注入一行 `require`，确保补丁在应用创建任何菜单之前完成 hook。
2. `context-menu.js` 加载后包装三个入口：
   - `Menu.buildFromTemplate`：在菜单构建前翻译模板（复制模板再翻译，不改调用方对象）
   - `Menu.prototype.popup`：在菜单弹出前就地翻译已构建的 `items`，覆盖 `new Menu()` + `append()` 的构造路径
   - `Menu.setApplicationMenu`：对顶部菜单栏再兜一层
3. 翻译时先按完整 `label` 匹配 `context-zh.json`；未命中时去掉结尾的 `...` / `…` 再匹配一次，并在命中后保留该省略号。
4. 用 `Menu.__zhCnContextHookedV2` 标记保证重复 `require` 不会重复包装。
5. 词典未收录的菜单项保持英文原样，不会出现空标签。

## 自定义词条

直接编辑 `zh-cn/context-zh.json`，键为英文 label（不含 `&` 助记符），值为中文译文：

```json
{
  "Copy repo path": "复制仓库路径",
  "Reset to commit": "重置到该提交"
}
```

修改后重新执行 `node install.js` 把新词典复制到应用目录，再重启 GitHub Desktop 生效。新增词条也欢迎提交 PR。

## 常见问题

**菜单没有变成中文？**

1. 确认已完全退出应用（含托盘图标）后重新启动，Electron 主进程不会热加载 `main.js`。
2. 用 `node install.js --dry-run` 确认脚本选中的是最新 `app-X.Y.Z` 目录，且 `main.js` 显示为已注入。
3. 检查 `resources/app/zh-cn/` 下两个文件是否都存在。
4. 开发工具（`Ctrl+Shift+I`）的 Console 里如有报错，可临时 rename 掉 `zh-cn/context-menu.js` 排除补丁影响。

**提示文件被占用 / 写入失败？**

GitHub Desktop 仍在运行。完全退出应用后重试，或加 `--force` 强制继续（不推荐）。

**菜单文字变成空白或乱码？**

`context-zh.json` 必须是 UTF-8 无 BOM 编码的合法 JSON，可用任意编辑器的「UTF-8」格式另存。

## 免责声明

- 本工程为非官方社区补丁，与 GitHub, Inc. 无任何关联，未获其授权或背书。
- 补丁通过修改 GitHub Desktop 安装目录内的 `main.js` 实现汉化，属于对应用文件的非官方改动。GitHub Desktop 的自动更新可能覆盖或失效本补丁，官方亦不对此类改动提供支持。
- 使用前请阅读 `install.js` 源码；脚本只改动 `resources/app/main.js`、`resources/app/index.html`（仅在回滚时）、`resources/app/zh-cn/` 与 `zh-cn-backup/`，不会触碰你的仓库、提交历史或 Git 配置。
- 本项目按 MIT 许可「按现状」提供，不附带任何明示或暗示的担保。因使用本补丁导致的任何数据丢失、应用异常或其他损失，由使用者自行承担。
- 若你所在组织的政策禁止修改第三方应用文件，请勿使用本补丁。

## 许可

[MIT](LICENSE)
