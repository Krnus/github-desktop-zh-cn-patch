'use strict';
/* GitHub Desktop 原生菜单（右键上下文菜单 / 编辑菜单）中文补丁 v2
 *
 * 原理：包装 Electron Menu 的 buildFromTemplate、Menu.prototype.popup 与
 *       Menu.setApplicationMenu，在菜单构建或弹出之前把英文 label 替换为中文。
 * 幂等：重复 require 不会重复包装（使用 Menu.__zhCnContextHookedV2 标记）。
 * 容错：任何异常都被吞掉，最坏情况是补丁不生效，不会影响应用启动。
 */
try {
  var electron = require('electron');
  var Menu = electron && electron.Menu;
  if (!Menu) throw new Error('no Menu');

  if (!Menu.__zhCnContextHookedV2) {
    var dict = require('./context-zh.json');

    // 把英文 label 翻译成中文；未命中词典时原样返回
    function tr(label) {
      if (typeof label !== 'string' || !label) return label;
      var raw = label.replace(/&/g, '').trim();
      if (!raw) return label;
      var hit = null;
      if (Object.prototype.hasOwnProperty.call(dict, raw)) hit = dict[raw];
      else {
        var base = raw.replace(/(\.\.\.|…)$/, '').trim();
        if (Object.prototype.hasOwnProperty.call(dict, base)) {
          hit = /(\.\.\.|…)$/.test(raw) ? dict[base] + '…' : dict[base];
        }
      }
      return hit || label;
    }

    // 就地翻译一个已构建 Menu 的 items（含任意层级 submenu）
    function fixItems(items) {
      if (!Array.isArray(items)) return;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it || typeof it !== 'object') continue;
        try {
          if (typeof it.label === 'string' && it.label) {
            var nz = tr(it.label);
            if (nz !== it.label) it.label = nz;
          }
        } catch {
          /* MenuItem.label 只读时忽略 */
        }
        try {
          if (Array.isArray(it.submenu)) fixItems(it.submenu);
          else if (it.submenu && Array.isArray(it.submenu.items)) fixItems(it.submenu.items);
        } catch {
          /* submenu 结构异常时忽略 */
        }
      }
    }

    // 复制一份模板再翻译，避免改动调用方传入的原始对象
    function fixTemplate(template) {
      if (!Array.isArray(template)) return template;
      return template.map(function (it) {
        if (!it || typeof it !== 'object') return it;
        var copy = Object.assign({}, it);
        if (typeof copy.label === 'string') copy.label = tr(copy.label);
        if (Array.isArray(copy.submenu)) copy.submenu = fixTemplate(copy.submenu);
        else if (copy.submenu && Array.isArray(copy.submenu.items)) {
          copy.submenu = Object.assign({}, copy.submenu, { items: fixTemplate(copy.submenu.items) });
        }
        return copy;
      });
    }

    // 1) 构建时翻译
    var origBuild = Menu.buildFromTemplate;
    Menu.buildFromTemplate = function (template) {
      try {
        return origBuild.call(this, fixTemplate(template));
      } catch {
        return origBuild.call(this, template);
      }
    };

    // 2) 弹出前翻译（覆盖 new Menu + append 的构造路径）
    var origPopup = Menu.prototype && Menu.prototype.popup;
    if (typeof origPopup === 'function') {
      Menu.prototype.popup = function () {
        try {
          fixItems(this.items);
        } catch {
          /* ignore */
        }
        return origPopup.apply(this, arguments);
      };
    }

    // 3) 应用菜单（顶部菜单栏）再兜一层
    var origSetAppMenu = Menu.setApplicationMenu;
    if (typeof origSetAppMenu === 'function') {
      Menu.setApplicationMenu = function (menu) {
        try {
          if (menu && Array.isArray(menu.items)) fixItems(menu.items);
        } catch {
          /* ignore */
        }
        return origSetAppMenu.call(this, menu);
      };
    }

    Menu.__zhCnContextHookedV2 = true;
  }

  module.exports = { ok: true, dict: Object.keys(require('./context-zh.json')).length };
} catch (e) {
  try {
    module.exports = { ok: false, error: String((e && e.message) || e) };
  } catch {
    /* ignore */
  }
}
