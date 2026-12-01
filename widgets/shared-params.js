/**
 * SharedParams 参数配置模块（rex / ForwardWidget）
 *
 * 功能：在「全局参数」中手动填写 → 运行「保存参数」写入 rex 共享缓存，
 * 供其他 widget 通过 Widget.sharedCache 读取。
 *
 * 跨脚本共享：Widget.storage 是模块内存储，不与其他脚本共享；
 * 本模块写入 namespace 为 "shared.params" 的共享缓存，同时写一份本地 storage 兜底。
 *
 * 共享键名（与其他 widget 约定一致）：
 *   guangya_token / guangya_parent_id
 *   magnet_min_video_mb / magnet_block_patterns
 */

WidgetMetadata = {
  id: "laotou.sharedparams",
  title: "参数配置中心",
  version: "1.1.0",
  requiredVersion: "0.0.1",
  description: "在「全局参数」中填写参数，再运行「保存参数」写入 rex 共享缓存，供其他 widget 共享读取",
  author: "老头",
  site: "https://modules.rexnow.app/",
  globalParams: [
    { name: "guangya_token", title: "光鸭 Token", type: "input", value: "", placeholder: "填入光鸭 refresh_token（gy. 开头）" },
    { name: "guangya_parent_id", title: "光鸭 Parent ID", type: "input", value: "", placeholder: "留空=根目录" },
    { name: "magnet_min_video_mb", title: "磁力最小视频体积(MB)", type: "input", value: "0", placeholder: "过滤广告等小文件" },
    { name: "magnet_block_patterns", title: "磁力拦截正则", type: "input", value: "", placeholder: "分号分隔；留空用默认规则" }
  ],
  modules: [
    {
      id: "saveParams",
      title: "保存参数",
      functionName: "saveParams",
      description: "运行后把全局参数写入 rex 共享缓存",
      cacheDuration: 0,
      requiresWebView: false,
      params: []
    },
    {
      id: "viewParams",
      title: "查看已存参数",
      functionName: "viewParams",
      description: "读取当前共享缓存中的参数",
      cacheDuration: 0,
      requiresWebView: false,
      params: []
    },
    {
      id: "clearParams",
      title: "清空参数",
      functionName: "clearParams",
      description: "删除所有已保存的参数",
      cacheDuration: 0,
      requiresWebView: false,
      params: []
    }
  ]
};

// ====================== 内联参数缓存实现 ======================

var SP_KEYS = [
  'guangya_token', 'guangya_parent_id',
  'magnet_min_video_mb', 'magnet_block_patterns'
];

var SP_PREFIX = 'shared.params.';

function spStorageKey(key) {
  return SP_PREFIX + String(key).trim();
}

function spNormalize(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    var t = value.trim();
    return t === '' ? null : t;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  return String(value);
}

// 提取光鸭 token（支持粘贴整段内容自动截取 gy.xxx）
function spExtractGuangyaToken(raw) {
  if (!raw) return '';
  var m = String(raw).match(/gy\.[A-Za-z0-9_\-\.~+/=]{8,}/);
  return m ? m[0] : '';
}

// ---------- 跨脚本共享读写 ----------
// Widget.storage 是模块内存储，不与其他脚本共享；
// 必须用 Widget.sharedCache（namespace = "shared.params"）才能被其他 widget 读取
function spCacheGet(key) {
  try {
    if (Widget.sharedCache && typeof Widget.sharedCache.get === 'function') {
      var v = Widget.sharedCache.get('shared.params', key);
      if (v !== null && v !== undefined && v !== '') return v;
    }
  } catch (e) {}
  try { return Widget.storage.get(spStorageKey(key)); } catch (e2) { return null; }
}

function spCacheSet(key, value) {
  try {
    if (Widget.sharedCache && typeof Widget.sharedCache.set === 'function') {
      Widget.sharedCache.set('shared.params', key, value);
    }
  } catch (e) {}
  try { Widget.storage.set(spStorageKey(key), value); } catch (e2) {}
}

function spCacheRemove(key) {
  try {
    if (Widget.sharedCache && typeof Widget.sharedCache.remove === 'function') {
      Widget.sharedCache.remove('shared.params', key);
    }
  } catch (e) {}
  try { Widget.storage.remove(spStorageKey(key)); } catch (e2) {}
}

// ====================== 处理函数 ======================

/**
 * 保存参数模块：把全局参数写入 rex 共享缓存
 */
async function saveParams(params) {
  params = params || {};

  // 兜底：如果客户端没有把 globalParams 合并进 params，手动拉取一次
  try {
    var gp = typeof Widget.getGlobalParams === 'function' ? Widget.getGlobalParams() : Widget.globalParams;
    if (gp && typeof gp.then === 'function') gp = await gp;
    if (gp && typeof gp === 'object') {
      if (Array.isArray(gp)) {
        for (var g = 0; g < gp.length; g++) {
          var item = gp[g];
          if (item && item.name && params[item.name] === undefined) {
            params[item.name] = item.value !== undefined ? item.value : item.val;
          }
        }
      } else {
        for (var gk in gp) if (gp.hasOwnProperty(gk) && params[gk] === undefined) params[gk] = gp[gk];
      }
    }
  } catch (eGet) {}

  var saved = [];
  var skipped = [];

  for (var i = 0; i < SP_KEYS.length; i++) {
    var key = SP_KEYS[i];
    var raw = params[key];

    // 光鸭 token 支持自动提取
    if (key === 'guangya_token' && raw && String(raw).trim()) {
      var extracted = spExtractGuangyaToken(raw);
      if (extracted) raw = extracted;
    }

    var norm = spNormalize(raw);
    try {
      if (raw === undefined || raw === null) {
        // 未填写的参数：跳过，不改动缓存
        skipped.push(key);
      } else if (norm === null) {
        // 显式填空字符串：清除该项
        spCacheRemove(key);
        skipped.push(key);
      } else {
        spCacheSet(key, norm);
        saved.push(key);
      }
    } catch (e) {
      console.error('[SharedParams] 写入失败 ' + key + ': ' + (e.message || e));
    }
  }

  if (saved.length === 0) {
    throw new Error('没有填写任何参数，未保存任何内容');
  }

  return {
    type: 'url',
    id: 'save-result',
    title: '✅ 参数保存完成',
    description: '已写入 ' + saved.length + ' 项' + (skipped.length ? ('，清除 ' + skipped.length + ' 项（' + skipped.join(', ') + '）') : '') + '。已保存：' + saved.join(', '),
    coverUrl: ''
  };
}

/**
 * 查看已存参数
 */
async function viewParams(params) {
  params = params || {};
  var lines = [];
  for (var i = 0; i < SP_KEYS.length; i++) {
    var key = SP_KEYS[i];
    var val = null;
    try { val = spCacheGet(key); } catch (e) {}
    var norm = spNormalize(val);
    if (norm !== null && norm !== '') {
      var display = String(norm);
      if (key === 'guangya_token') {
        // token 类参数脱敏显示
        display = display.length > 8 ? display.slice(0, 6) + '****' + display.slice(-4) : '****';
      }
      lines.push(key + ' = ' + display);
    }
  }
  if (lines.length === 0) {
    return {
      type: 'url', id: 'view-empty', title: '缓存为空',
      description: '尚未保存任何参数，请先运行「保存参数」', coverUrl: ''
    };
  }
  return {
    type: 'url', id: 'view-result', title: '📋 当前已存参数（' + lines.length + ' 项）',
    description: lines.join('\n'), coverUrl: ''
  };
}

/**
 * 清空参数
 */
async function clearParams(params) {
  var removed = [];
  for (var i = 0; i < SP_KEYS.length; i++) {
    try {
      spCacheRemove(SP_KEYS[i]);
      removed.push(SP_KEYS[i]);
    } catch (e) {
      console.error('[SharedParams] 删除失败 ' + SP_KEYS[i] + ': ' + (e.message || e));
    }
  }
  return {
    type: 'url', id: 'clear-result', title: '🗑️ 已清空参数',
    description: '已删除 ' + removed.length + ' 项参数', coverUrl: ''
  };
}
