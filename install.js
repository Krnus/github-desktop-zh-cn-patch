#!/usr/bin/env node
'use strict';
/**
 * GitHub Desktop 右键菜单汉化补丁 —— 一键安装 / 回滚脚本
 *
 * 用法：
 *   node install.js              安装补丁（自动探测 GitHub Desktop 与最新 app-X.Y.Z 版本）
 *   node install.js --dry-run    只探测环境与目标路径，不写入任何文件
 *   node install.js --restore    从备份回滚，恢复原始 main.js / index.html
 *   node install.js --help       查看帮助
 *
 * 设计约束：
 *   - 安装目录一律由环境变量推导（LOCALAPPDATA），不写死任何绝对路径；
 *   - 安装前把 main.js / index.html 备份到 <安装目录>/zh-cn-backup/app-X.Y.Z/；
 *   - 注入幂等，重复执行不会重复注入；
 *   - 除 GitHub Desktop 安装目录内的 main.js、index.html 与 zh-cn/ 补丁文件外，不修改任何内容。
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const PATCH_DIRNAME = 'zh-cn';
const PATCH_FILES = ['context-menu.js', 'context-zh.json'];
const BACKUP_DIRNAME = 'zh-cn-backup';
const MARKER = 'zh-cn-context-patch';
const INJECT_LINE = '/*' + MARKER + '*/require("./' + PATCH_DIRNAME + '/context-menu.js");';
const INJECT_RE = /require\s*\(\s*["'][^"']*zh-cn\/context-menu\.js["']\s*\)/;
const APP_RE = /^app-(\d+)\.(\d+)\.(\d+)$/;
const RESOURCE_SUBPATH = path.join('resources', 'app');

const C = process.stdout.isTTY
  ? { gray: '\u001b[90m', green: '\u001b[32m', yellow: '\u001b[33m', red: '\u001b[31m', reset: '\u001b[0m' }
  : { gray: '', green: '', yellow: '', red: '', reset: '' };

function line(prefix, msg, color) {
  console.log(color + prefix + C.reset + msg);
}
function info(msg) { line('  - ', msg, ''); }
function ok(msg) { line('  ✔ ', msg, C.green); }
function skip(msg) { line('  · ', msg, C.gray); }
function warn(msg) { line('  ! ', msg, C.yellow); }
function title(msg) { console.log('\n' + msg); }

function fail(msg) {
  line('  ✘ ', msg, C.red);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { restore: false, dryRun: false, force: false, help: false, dir: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--restore' || a === '-r') args.restore = true;
    else if (a === '--dry-run' || a === '-n') args.dryRun = true;
    else if (a === '--force' || a === '-f') args.force = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--dir') { args.dir = argv[++i] || ''; }
    else if (a.indexOf('--dir=') === 0) { args.dir = a.slice('--dir='.length); }
    else warn('忽略未知参数：' + a);
  }
  return args;
}

function printUsage() {
  console.log([
    '',
    'GitHub Desktop 右键菜单汉化补丁',
    '',
    '用法：node install.js [选项]',
    '',
    '  （无参数）      安装补丁：备份原文件、复制 zh-cn 资源、向 main.js 头部注入 require',
    '  --dry-run, -n   只探测安装目录、目标版本与将执行的动作，不写入任何文件',
    '  --restore, -r   回滚：从备份恢复 main.js / index.html，并移除本补丁的 zh-cn 文件',
    '  --force, -f     跳过“应用正在运行”检查（请自行确认已完全退出应用）',
    '  --dir <路径>    手动指定 GitHub Desktop 安装根目录（默认为 %LOCALAPPDATA%\\GitHubDesktop）',
    '  --help, -h      显示本帮助',
    '',
    '提示：安装或回滚后需要完全退出并重新启动 GitHub Desktop 才会生效。',
    '',
  ].join('\n'));
}

/**
 * 推导 GitHub Desktop 安装根目录：优先命令行，其次环境变量，最后回落到平台默认位置。
 * 全流程不使用任何写死的绝对路径。
 */
function resolveBaseDir(cliDir) {
  if (cliDir) return path.resolve(cliDir);
  if (process.env.GITHUB_DESKTOP_HOME) {
    return path.resolve(process.env.GITHUB_DESKTOP_HOME);
  }
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, 'GitHubDesktop');
  }
  if (process.platform === 'darwin' && process.env.HOME) {
    return path.join(process.env.HOME, 'Library', 'Application Support', 'GitHub Desktop');
  }
  if (process.env.HOME) {
    return path.join(process.env.HOME, '.config', 'GitHubDesktop');
  }
  fail('无法从环境变量推导 GitHub Desktop 安装目录，请用 --dir 手动指定。');
  return '';
}

/** 列出安装根目录下所有 app-X.Y.Z 目录，按版本号从新到旧排序 */
function listAppVersions(baseDir) {
  let entries = [];
  try {
    entries = fs.readdirSync(baseDir);
  } catch {
    fail('无法读取安装目录：' + baseDir);
  }
  return entries
    .map(function (name) {
      const m = APP_RE.exec(name);
      if (!m) return null;
      const dir = path.join(baseDir, name);
      try {
        if (!fs.statSync(dir).isDirectory()) return null;
      } catch {
        return null;
      }
      return {
        name: name,
        dir: dir,
        version: m[1] + '.' + m[2] + '.' + m[3],
        nums: [Number(m[1]), Number(m[2]), Number(m[3])],
      };
    })
    .filter(Boolean)
    .sort(function (a, b) {
      for (let i = 0; i < 3; i++) {
        if (a.nums[i] !== b.nums[i]) return b.nums[i] - a.nums[i];
      }
      return 0;
    });
}

/** GitHub Desktop 是否在运行（仅 Windows 做检查，失败时一律视为未运行） */
function isDesktopRunning() {
  if (process.platform !== 'win32') return false;
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq GitHubDesktop.exe', '/NH'], {
      encoding: 'utf8',
      windowsHide: true,
    });
    return /githubdesktop\.exe/i.test(out);
  } catch {
    return false;
  }
}

function readFileSafe(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function copyFileIfExists(src, dst) {
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  return true;
}

/* ---------------------------------- 安装 ---------------------------------- */

function install(baseDir, args) {
  const apps = listAppVersions(baseDir);
  if (!apps.length) {
    fail('安装目录下未找到 app-X.Y.Z 版本目录：' + baseDir + '（请确认 GitHub Desktop 已安装）');
  }

  const target = apps[0];
  const resDir = path.join(target.dir, RESOURCE_SUBPATH);
  const mainJs = path.join(resDir, 'main.js');
  const indexHtml = path.join(resDir, 'index.html');

  title('探测结果');
  info('安装根目录：' + baseDir);
  info('已安装版本：' + apps.map(function (a) { return a.name; }).join('、'));
  info('目标版本：' + target.name + (apps.length > 1 ? '（取最新版本）' : ''));
  info('资源目录：' + resDir);

  if (!fs.existsSync(resDir)) {
    fail('目标版本缺少应用资源目录：' + resDir);
  }
  if (!fs.existsSync(mainJs)) {
    fail('目标版本缺少 main.js：' + mainJs + '（该版本目录可能已损坏或尚未下载完成）');
  }

  const patchSrcDir = path.join(__dirname, PATCH_DIRNAME);
  PATCH_FILES.forEach(function (f) {
    if (!fs.existsSync(path.join(patchSrcDir, f))) {
      fail('工程文件缺失：' + path.join(patchSrcDir, f));
    }
  });

  if (isDesktopRunning()) {
    if (args.dryRun) {
      warn('GitHub Desktop 正在运行；dry-run 不写入文件，故仅作提示。');
    } else if (!args.force) {
      fail('检测到 GitHub Desktop 正在运行，请先完全退出（含任务栏托盘图标）后重试；确认已退出可加 --force。');
    }
  }

  const backupDir = path.join(baseDir, BACKUP_DIRNAME, target.name);
  const backupMain = path.join(backupDir, 'main.js');
  const backupIndex = path.join(backupDir, 'index.html');

  title(args.dryRun ? '将执行的动作（dry-run，不写入）' : '执行安装');

  // 1) 备份原始文件（已存在备份则复用，避免把打过补丁的文件当作原始备份）
  if (fs.existsSync(backupMain)) {
    skip('备份已存在，复用既有备份：' + backupDir);
  } else if (args.dryRun) {
    info('[dry-run] 备份 ' + path.basename(mainJs) + ' → ' + backupDir);
    if (fs.existsSync(indexHtml)) info('[dry-run] 备份 ' + path.basename(indexHtml) + ' → ' + backupDir);
  } else {
    const raw = readFileSafe(mainJs);
    if (raw.indexOf('/*' + MARKER + '*/') !== -1 || INJECT_RE.test(raw)) {
      warn('当前 main.js 已包含汉化注入，本次备份可能不是纯净原文件；如需纯净备份请先执行 --restore。');
    }
    fs.mkdirSync(backupDir, { recursive: true });
    fs.copyFileSync(mainJs, backupMain);
    ok('已备份 main.js → ' + backupMain);
    if (copyFileIfExists(indexHtml, backupIndex)) {
      ok('已备份 index.html → ' + backupIndex);
    } else {
      warn('未找到 index.html，跳过该文件备份。');
    }
  }

  // 2) 复制补丁资源到 resources/app/zh-cn/
  const patchDstDir = path.join(resDir, PATCH_DIRNAME);
  if (args.dryRun) {
    info('[dry-run] 复制补丁文件到 ' + patchDstDir);
  } else {
    fs.mkdirSync(patchDstDir, { recursive: true });
    PATCH_FILES.forEach(function (f) {
      fs.copyFileSync(path.join(patchSrcDir, f), path.join(patchDstDir, f));
      ok('已写入 ' + path.join(PATCH_DIRNAME, f));
    });
  }

  // 3) 向 main.js 头部幂等注入 require
  const original = readFileSafe(mainJs);
  const hasBom = original.charCodeAt(0) === 0xfeff;
  const body = hasBom ? original.slice(1) : original;

  if (body.indexOf('/*' + MARKER + '*/') !== -1) {
    skip('main.js 已包含本补丁注入标记，无需重复注入。');
  } else if (INJECT_RE.test(body)) {
    skip('main.js 已存在指向 zh-cn/context-menu.js 的引用，直接复用现有注入。');
  } else if (args.dryRun) {
    info('[dry-run] 在 main.js 头部注入：' + INJECT_LINE);
  } else {
    fs.writeFileSync(mainJs, (hasBom ? '\ufeff' : '') + INJECT_LINE + '\n' + body, 'utf8');
    ok('已在 main.js 头部注入：' + INJECT_LINE);
  }

  // 4) 写入安装记录（不含任何绝对路径与用户信息）
  if (!args.dryRun) {
    const manifest = {
      patch: 'github-desktop-zh-cn-patch',
      appVersion: target.version,
      appDir: target.name,
      installedAt: new Date().toISOString(),
      injectedMarker: MARKER,
      files: PATCH_FILES,
    };
    fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    ok('已写入安装记录 manifest.json');
  }

  if (args.dryRun) {
    title('dry-run 结束：以上动作均未真正执行');
    return;
  }

  title('安装完成');
  info('请完全退出并重新启动 GitHub Desktop，右键菜单与编辑菜单将显示中文。');
  info('回滚：node install.js --restore');
}

/* ---------------------------------- 回滚 ---------------------------------- */

function restore(baseDir, args) {
  const backupRoot = path.join(baseDir, BACKUP_DIRNAME);
  const apps = listAppVersions(baseDir);

  title('探测结果');
  info('安装根目录：' + baseDir);

  const withBackup = apps.filter(function (a) {
    return fs.existsSync(path.join(backupRoot, a.name, 'main.js'));
  });

  let chosen = null;
  if (withBackup.length) {
    chosen = withBackup[0];
  } else {
    // 备份存在但对应版本目录已消失（例如应用升级后旧版本被清理）
    let names = [];
    try {
      names = fs.readdirSync(backupRoot).filter(function (n) { return APP_RE.test(n); });
    } catch {
      names = [];
    }
    if (!names.length) {
      fail('未找到可用备份：' + backupRoot + '（本补丁可能尚未安装过）');
    }
    const latest = names
      .map(function (n) {
        const m = APP_RE.exec(n);
        return { name: n, nums: [Number(m[1]), Number(m[2]), Number(m[3])] };
      })
      .sort(function (a, b) {
        for (let i = 0; i < 3; i++) {
          if (a.nums[i] !== b.nums[i]) return b.nums[i] - a.nums[i];
        }
        return 0;
      })[0];
    warn('安装目录下已无 ' + latest.name + '（应用可能已升级并清理旧版本），本次仍按该备份回滚。');
    chosen = { name: latest.name, dir: path.join(baseDir, latest.name), version: latest.name.replace(/^app-/, '') };
  }

  const backupDir = path.join(backupRoot, chosen.name);
  const backupMain = path.join(backupDir, 'main.js');
  const backupIndex = path.join(backupDir, 'index.html');
  const resDir = path.join(chosen.dir, RESOURCE_SUBPATH);
  const mainJs = path.join(resDir, 'main.js');
  const indexHtml = path.join(resDir, 'index.html');

  info('回滚目标版本：' + chosen.name);
  info('备份目录：' + backupDir);

  if (!fs.existsSync(resDir)) {
    fail('目标版本资源目录不存在：' + resDir);
  }
  if (isDesktopRunning()) {
    if (args.dryRun) {
      warn('GitHub Desktop 正在运行；dry-run 不写入文件，故仅作提示。');
    } else if (!args.force) {
      fail('检测到 GitHub Desktop 正在运行，请先完全退出后重试；确认已退出可加 --force。');
    }
  }

  title(args.dryRun ? '将执行的动作（dry-run，不写入）' : '执行回滚');

  if (args.dryRun) {
    info('[dry-run] 恢复 main.js ← ' + backupMain);
    if (fs.existsSync(backupIndex)) info('[dry-run] 恢复 index.html ← ' + backupIndex);
    PATCH_FILES.forEach(function (f) {
      info('[dry-run] 删除 ' + path.join(resDir, PATCH_DIRNAME, f));
    });
    title('dry-run 结束：以上动作均未真正执行');
    return;
  }

  fs.copyFileSync(backupMain, mainJs);
  ok('已恢复 main.js');

  if (fs.existsSync(backupIndex)) {
    fs.copyFileSync(backupIndex, indexHtml);
    ok('已恢复 index.html');
  } else {
    warn('备份中没有 index.html，跳过该文件恢复。');
  }

  PATCH_FILES.forEach(function (f) {
    const p = path.join(resDir, PATCH_DIRNAME, f);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      ok('已移除 ' + path.join(PATCH_DIRNAME, f));
    } else {
      skip('不存在，无需移除：' + path.join(PATCH_DIRNAME, f));
    }
  });

  // 仅在目录已空时移除补丁目录，避免误删其它汉化资源
  const patchDstDir = path.join(resDir, PATCH_DIRNAME);
  try {
    if (fs.existsSync(patchDstDir) && fs.readdirSync(patchDstDir).length === 0) {
      fs.rmdirSync(patchDstDir);
      skip('已移除空的 ' + PATCH_DIRNAME + '/ 目录');
    }
  } catch {
    /* 目录非空或被占用时保留 */
  }

  title('回滚完成');
  info('请完全退出并重新启动 GitHub Desktop。');
  if (fs.existsSync(backupIndex)) {
    warn('index.html 已还原为安装前版本；若你另外安装过界面（renderer）汉化补丁，需要重新执行那部分补丁。');
  }
}

/* ---------------------------------- 入口 ---------------------------------- */

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const baseDir = resolveBaseDir(args.dir);
  console.log('GitHub Desktop 汉化补丁 —— ' + (args.restore ? '回滚' : '安装') + (args.dryRun ? '（dry-run 模式）' : ''));

  if (!fs.existsSync(baseDir)) {
    fail('未找到 GitHub Desktop 安装目录：' + baseDir + '\n    请确认已安装 GitHub Desktop，或用 --dir 指定安装根目录。');
  }

  if (args.restore) restore(baseDir, args);
  else install(baseDir, args);
}

main();
