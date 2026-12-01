/**
 * javdb.js - javdb 模块打包入口
 *
 * 此文件作为 javdb 模块的打包产物，导出 JavDBStorage 供全局使用
 * 实际逻辑在 javdb/modules/04-storage-cache-adapter.js
 */

// 如果是模块环境，导出供打包器使用
if (typeof exports === 'object' && typeof module !== 'undefined') {
  try {
    var adapter = require('./javdb/modules/04-storage-cache-adapter.js');
    module.exports = adapter;
    module.exports.default = adapter;
  } catch (e) {
    // 在浏览器环境下忽略
  }
}

// 浏览器环境：JavDBStorage 已由 04-storage-cache-adapter.js 挂载到 window
// 此文件仅作兼容占位，确保 import './javdb.js' 不报错
if (typeof window !== 'undefined' && !window.JavDBStorage) {
  console.warn('[javdb.js] JavDBStorage 未找到，请确保已先加载 javdb/modules/04-storage-cache-adapter.js');
}