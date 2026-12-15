---
AIGC:
    Label: "1"
    ContentProducer: 001191440300708461136T1XGW3
    ProduceID: d22b4afc3da98387834fe63986158a76_b6bf0147f81911f1a94f525400de85a5
    ReservedCode1: vSUFkzwYR0PlmNxSE+v/T7SRhO42RSPTvVTLTOjNnFszteWqT3tpJ3W0HMf/JfgZiI/gUMVd5U30OYOxZgqQn86uGwrMqwMlVxrcstvFuVjyiZ2WsDZ1496fw94LvrvBtUqHCBXsUl8gB5nUM6NswL+aEwbf4MoCac1e7sOvirXkNeS21b6w8P9cjxs=
    ContentPropagator: 001191440300708461136T1XGW3
    PropagateID: d22b4afc3da98387834fe63986158a76_b6bf0147f81911f1a94f525400de85a5
    ReservedCode2: vSUFkzwYR0PlmNxSE+v/T7SRhO42RSPTvVTLTOjNnFszteWqT3tpJ3W0HMf/JfgZiI/gUMVd5U30OYOxZgqQn86uGwrMqwMlVxrcstvFuVjyiZ2WsDZ1496fw94LvrvBtUqHCBXsUl8gB5nUM6NswL+aEwbf4MoCac1e7sOvirXkNeS21b6w8P9cjxs=
---

# GitHub Desktop 中文补丁

GitHub Desktop 中文补丁（非官方界面汉化补丁）——为 GitHub Desktop 的**菜单栏与右键上下文菜单**提供简体中文译文的一键安装脚本。

> **非官方声明**：本项目是社区维护的第三方汉化补丁，与 GitHub, Inc. 没有任何隶属或合作关系，未获得其授权、认可或支持。"GitHub"、"GitHub Desktop" 及相关标识归 GitHub, Inc. 所有。本项目不修改应用的可执行文件，仅向应用资源目录注入一段翻译脚本。

## 汉化范围

本补丁作用于 GitHub Desktop 的 **Electron 主进程菜单**，具体包括：

- 仓库列表、分支列表、提交列表、文件列表等处的**右键上下文菜单**
- **菜单栏 / 应用菜单**（顶部菜单及 macOS 全局菜单栏）
- 由 `Menu.buildFromTemplate`、`Menu.prototype.popup`、`Menu.setApplicationMenu` 三条路径构建的菜单项

当前词典收录 90 条常用菜单项，位于 `zh-cn/context-zh.json`，涵盖仓库操作、分支操作、提交操作、文件操作、剪贴板与外部编辑器等条目。

**不在范围内**：窗口内的正文界面文案（按钮、标签、对话框、提示语等渲染进程内容）不在本补丁的处理范围。词典未收录的菜单项会**保持英文原样**，不会出现空标签或乱码。

## 适用版本

- 适用于使用 `app-X.Y.Z` 版本目录结构的 GitHub Desktop 桌面版（Windows / macOS / Linux 同构目录布局）。
- 脚本不绑定具体版本号：每次运行时扫描安装根目录下所有 `app-X.Y.Z` 目录，取出**版本号最大的一个**作为目标，旧版本目录一律不动。
- 已在 `app-4.0.0` 上验证安装、幂等重装与回滚流程。

### 安装目录探测逻辑

按以下顺序确定安装根目录，全程不写死绝对路径：

1. 命令行参数 `--dir <路径>`
2. 环境变量 `GITHUB_DESKTOP_HOME`
3. Windows：`%LOCALAPPDATA%\GitHubDesktop`
4. macOS：`%HOME%/Library/Application Support/GitHub Desktop`
5. Linux：`%HOME%/.config/GitHubDesktop`

若上述方式都无法定位目录，脚本会直接报错并提示改用 `--dir` 手动指定。

## 安装

需要 Node.js（建议 14 及以上；无需 `npm install`，脚本只用 Node 内置模块）。

```bash
# 1) 先探测：只打印安装目录、目标版本与将执行的动作，不写入任何文件
node install.js --dry-run

# 2) 完全退出 GitHub Desktop（含任务栏 / 菜单栏托盘图标），再执行安装
node install.js
```

安装完成后重新启动 GitHub Desktop，菜单即显示中文。

完整参数：

| 参数 | 说明 |
| --- | --- |
| 无参数 | 安装：备份原文件、复制 `zh-cn/` 资源、向 `main.js` 头部注入 `require` |
| `--dry-run`, `-n` | 只探测目录与目标版本、列出将执行的动作，不写入任何文件 |
| `--restore`, `-r` | 回滚：从备份恢复 `main.js` / `index.html`，并移除本补丁写入的 `zh-cn/` 文件 |
| `--force`, `-f` | 跳过"应用正在运行"检查（请自行确认已完全退出应用） |
| `--dir <路径>` | 手动指定 GitHub Desktop 安装根目录 |
| `--help`, `-h` | 显示帮助 |

安装时脚本会：

1. 把目标版本的 `resources/app/main.js`、`index.html` 备份到安装根目录下的 `zh-cn-backup/app-X.Y.Z/`，并写入 `manifest.json` 记录版本、时间与注入标记（记录内不含用户名与绝对路径）；备份已存在时复用既有备份，避免把已打补丁的文件当作原文件。
2. 把 `zh-cn/context-menu.js`、`zh-cn/context-zh.json` 复制到 `resources/app/zh-cn/`。
3. 在 `main.js` **最前面**注入一行：

   ```js
   /*zh-cn-context-patch*/require("./zh-cn/context-menu.js");
   ```

4. 注入是**幂等**的：`main.js` 中已有本补丁标记，或已存在指向 `zh-cn/context-menu.js` 的 `require` 时，脚本只提示并复用现有注入，不会重复插入。

检测到 `GitHubDesktop.exe` 正在运行时，脚本会中止写入（`--force` 可跳过，不推荐）；`--dry-run` 下仅作提示。

## 卸载与回滚

```bash
node install.js --restore             # 从备份恢复
node install.js --restore --dry-run   # 只预览回滚动作
```

回滚会：

1. 用 `zh-cn-backup/app-X.Y.Z/main.js`、`index.html` 覆盖回 `resources/app/`
2. 删除本补丁写入的 `resources/app/zh-cn/context-menu.js` 与 `context-zh.json`
3. 仅当 `zh-cn/` 目录已空时一并移除该目录，避免误删其它汉化资源
4. 保留 `zh-cn-backup/` 备份目录，便于再次安装或人工核对

两点提示：

- `index.html` 会被还原为安装前状态。如果你另外装过界面（渲染进程）汉化补丁，那份补丁对 `index.html` 的改动也会被一并还原，需要重新执行对应补丁。
- 若应用升级后旧版本目录已被清理，脚本会退回到 `zh-cn-backup/` 中版本号最高的备份继续回滚，并给出提示。

回滚后同样需要完全退出并重新启动 GitHub Desktop 才生效。

## 升级 GitHub Desktop 之后

GitHub Desktop 每次更新都会安装到**新的** `app-X.Y.Z` 目录，新目录中的 `main.js` 是未打补丁的原始文件，因此升级后汉化会失效（而不是出错）。重做一次即可：

```bash
node install.js
```

脚本会自动选中新的最新版本目录并对其应用补丁。旧版本的备份仍保留在 `zh-cn-backup/` 下，脚本不会自动删除，可按需手工清理不再使用的 `app-X.Y.Z` 备份目录。

## 原理简述

1. `main.js` 是 Electron 主进程入口。把 `require` 放在文件**最前面**，可确保补丁在应用创建任何菜单之前完成 hook。
2. `zh-cn/context-menu.js` 加载后包装三个菜单入口：
   - `Menu.buildFromTemplate`：在菜单构建前翻译模板，复制模板再翻译，不改动调用方传入的对象
   - `Menu.prototype.popup`：在弹出前就地翻译已构建的 `items`，覆盖 `new Menu()` + `append()` 这类构造路径
   - `Menu.setApplicationMenu`：对顶部菜单栏再兜一层
3. 翻译时先按完整 `label` 查 `context-zh.json`；未命中时去掉结尾的 `...` / `…` 再查一次，命中后补回省略号。
4. 用 `Menu.__zhCnContextHookedV2` 标记保证模块被重复 `require` 时不会重复包装。
5. 补丁内部异常一律自吞（静默降级），保证任何翻译失败都不会影响 GitHub Desktop 正常启动。

## 自定义词条

直接编辑 `zh-cn/context-zh.json`，键为英文 `label`（不含 `&` 助记符），值为中文译文：

```json
{
  "Copy repo path": "复制仓库路径",
  "Reset to commit": "重置到该提交"
}
```

修改后重新执行 `node install.js` 把新词典复制进应用目录，再重启 GitHub Desktop 生效。

## 换行符（CRLF / LF）注意事项

- 工程内所有文件（`install.js`、`zh-cn/context-menu.js`、`zh-cn/context-zh.json`、`README.md`）均以 **LF** 保存。安装脚本用二进制方式复制 `zh-cn/` 下的两个补丁文件，**不做换行转换**。
- 注入 `main.js` 时，脚本以 LF 写入注入行，并保留文件原有的 BOM 状态。若原始 `main.js` 使用 CRLF，注入后该文件会变成"首行为 LF、其余为 CRLF"的混合换行——Node.js 与 Electron 均可正常解析，**不影响功能**，但用文本编辑器或 `git diff` 查看时会看到首行换行符与其余行不同，属预期现象。
- `zh-cn/context-zh.json` 必须是 **UTF-8 无 BOM** 的合法 JSON。带 BOM 会导致 `JSON.parse` 报错，从而词典整体失效（此时菜单保持英文）；也不要用 UTF-16 保存。用 Windows 记事本或某些编辑器修改后，请确认另存格式为「UTF-8」而非「带 BOM 的 UTF-8」。
- 若在 Windows 上用 Git 克隆本仓库，`.gitattributes` 中的 `text=auto` 可能把文本文件转换为 CRLF。这对 JavaScript 与 JSON 的运行没有影响；如需要逐字节保持 LF，可在 `.gitattributes` 中为本项目文件显式指定 `eol=lf`。

## 常见问题

**菜单没有变成中文？**

1. 确认已完全退出应用（含托盘图标）后重新启动——Electron 主进程不会热加载 `main.js`。
2. 用 `node install.js --dry-run` 确认脚本选中的是最新 `app-X.Y.Z` 目录，且 `main.js` 显示为已注入。
3. 检查 `resources/app/zh-cn/` 下 `context-menu.js`、`context-zh.json` 两个文件是否都存在。
4. 用开发者工具（`Ctrl+Shift+I` / `Cmd+Opt+I`）查看 Console 是否有报错；可临时重命名 `zh-cn/context-menu.js` 以排除补丁影响。

**提示文件被占用 / 写入失败？**

GitHub Desktop 仍在运行。完全退出应用后重试。

**菜单文字变成空白或乱码？**

`context-zh.json` 编码或格式有误，按上文「换行符注意事项」重新保存为 UTF-8 无 BOM 的合法 JSON。

**升级后汉化消失？**

正常现象，新版本目录是干净的，重新执行 `node install.js` 即可。

## 免责声明

- 本工程为非官方社区补丁，与 GitHub, Inc. 无任何关联，未获其授权或背书。
- 补丁通过修改 GitHub Desktop 安装目录内的 `main.js` 实现汉化，属于对第三方应用文件的非官方改动。应用更新可能覆盖或使本补丁失效，官方不对此类改动提供任何支持。
- 使用前请阅读 `install.js` 源码。脚本仅改动 `resources/app/main.js`、`resources/app/index.html`（仅回滚时）、`resources/app/zh-cn/` 与安装根目录下的 `zh-cn-backup/`，不会触碰你的仓库、提交历史或 Git 配置。
- 本项目按 MIT 许可「按现状」提供，不附带任何明示或暗示的担保。因使用本补丁导致的任何数据丢失、应用异常或其他损失，由使用者自行承担。
- 若你所在组织的政策禁止修改第三方应用文件，请勿使用本补丁。

## 许可

本项目以 [MIT 许可](LICENSE) 发布，Copyright (c) 2026 github-desktop-zh-cn-patch contributors。
*（内容由AI生成，仅供参考）*
