var WidgetMetadata = {
  id: "rex.cosxive.twixive",
  title: "CosXive · TwiXive",
  version: "1.1.1",
  requiredVersion: "0.0.7",
  contentType: "video",
  description: "CosXive（角色扮演）与 TwiXive（普通）的图片 / 视频榜单：排行、趋势、最新、用户",
  author: "老头",
  site: "https://cosxive.net",
  iconurl: "https://cosxive.net/images/cosxive-favicon.png",
  modules: [
    {
      id: "ranking",
      title: "排行",
      iconurl: "https://cosxive.net/images/cosxive-favicon.png",
      functionName: "loadRanking",
      cacheDuration: 600,
      params: [
        {
          name: "source", title: "站点", type: "enumeration",
          enumOptions: [
            { title: "角色扮演（CosXive）", value: "cosxive" },
            { title: "普通（TwiXive）", value: "twixive" }
          ]
        },
        {
          name: "period", title: "周期", type: "enumeration",
          enumOptions: [
            { title: "24小时", value: "24h" },
            { title: "3天", value: "3d" },
            { title: "7天", value: "7d" }
          ]
        },
        {
          name: "media", title: "类型", type: "enumeration",
          enumOptions: [
            { title: "全部", value: "all" },
            { title: "视频", value: "video" },
            { title: "图片", value: "image" }
          ],
          belongTo: { paramName: "source", value: ["cosxive"] }
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "trend",
      title: "趋势",
      iconurl: "https://cosxive.net/images/cosxive-favicon.png",
      functionName: "loadTrend",
      cacheDuration: 600,
      params: [
        {
          name: "source", title: "站点", type: "enumeration",
          enumOptions: [
            { title: "角色扮演（CosXive）", value: "cosxive" },
            { title: "普通（TwiXive）", value: "twixive" }
          ]
        },
        {
          name: "media", title: "类型", type: "enumeration",
          enumOptions: [
            { title: "全部", value: "all" },
            { title: "视频", value: "video" },
            { title: "图片", value: "image" }
          ],
          belongTo: { paramName: "source", value: ["cosxive"] }
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "new",
      title: "最新",
      iconurl: "https://cosxive.net/images/cosxive-favicon.png",
      functionName: "loadNew",
      cacheDuration: 300,
      params: [
        {
          name: "source", title: "站点", type: "enumeration",
          enumOptions: [
            { title: "角色扮演（CosXive）", value: "cosxive" },
            { title: "普通（TwiXive）", value: "twixive" }
          ]
        },
        {
          name: "media", title: "类型", type: "enumeration",
          enumOptions: [
            { title: "全部", value: "all" },
            { title: "视频", value: "video" },
            { title: "图片", value: "image" }
          ],
          belongTo: { paramName: "source", value: ["cosxive"] }
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    {
      id: "users",
      title: "用户",
      iconurl: "https://cosxive.net/images/cosxive-favicon.png",
      functionName: "loadUsers",
      cacheDuration: 600,
      params: [
        {
          name: "source", title: "站点", type: "enumeration",
          enumOptions: [
            { title: "角色扮演（CosXive）", value: "cosxive" },
            { title: "普通（TwiXive）", value: "twixive" }
          ]
        },
        {
          name: "userSort", title: "排序", type: "enumeration",
          enumOptions: [
            { title: "人气", value: "popular" },
            { title: "上升", value: "rising" }
          ],
          belongTo: { paramName: "source", value: ["cosxive"] }
        },
        {
          name: "keyword", title: "关键词", type: "input",
          placeholders: [{ title: "按名字或 @ID 筛选", value: "" }],
          belongTo: { paramName: "source", value: ["cosxive"] }
        },
        { name: "page", title: "页码", type: "page" }
      ]
    },
    { id: "loadResource", title: "播放资源", functionName: "loadResource", type: "stream", params: [] }
  ]
};

// ===== 常量 =====
var COS_ORIGIN = "https://cosxive.net";
var TWIX_ORIGIN = "https://twixive.net";
var TWIX_API = "https://api.twixive.net";
var TWIX_HEADERS = {
  "Accept": "application/json",
  "Origin": "https://twixive.net",
  "Referer": "https://twixive.net/"
};
var PAGE_SIZE = 50;

// ===== 通用工具 =====
function errText(e) {
  return String(e && e.message ? e.message : e);
}

function isRateLimitError(e) {
  var m = errText(e).toLowerCase();
  return m.indexOf("频繁") >= 0 || m.indexOf("too many") >= 0 || m.indexOf("rate limit") >= 0 || m.indexOf("ratelimit") >= 0 || m.indexOf("http 429") >= 0;
}

function isTimeoutError(e) {
  var m = errText(e).toLowerCase();
  return m.indexOf("超时") >= 0 || m.indexOf("timeout") >= 0 || m.indexOf("timed out") >= 0 || m.indexOf("取消") >= 0;
}

function isNetworkError(e) {
  var m = errText(e).toLowerCase();
  return m.indexOf("econnreset") >= 0 || m.indexOf("socket") >= 0 || m.indexOf("network") >= 0 || m.indexOf("fetch failed") >= 0 || m.indexOf("请求失败") >= 0 || m.indexOf("连接") >= 0;
}

function sleep(ms) {
  return new Promise(function (resolve) {
    if (typeof setTimeout === "function") {
      setTimeout(resolve, ms);
      return;
    }
    var end = Date.now() + ms;
    while (Date.now() < end) { /* 同步等待兜底 */ }
    resolve();
  });
}

function asJson(res) {
  var data = res && res.data;
  if (typeof data === "string") {
    try { return JSON.parse(data); } catch (e) { throw new Error("响应不是有效的 JSON"); }
  }
  return data;
}

// 统一请求入口：限流退避重试（最多 2 次），超时 / 网络错误各重试 1 次；超时上限 40 秒（应对 CosXive 大体积快照）
async function requestWithRetry(url, headers, mode) {
  var lastErr = null;
  var rateRetries = 0;
  var timeoutRetried = false;
  var networkRetried = false;
  while (true) {
    try {
      var res = await Widget.http.request({
        url: url,
        method: "GET",
        headers: headers || (mode === "text" ? { "Accept": "text/html,application/xhtml+xml" } : { "Accept": "application/json" }),
        timeout: 40
      });
      return mode === "text" ? (typeof res.data === "string" ? res.data : "") : asJson(res);
    } catch (e) {
      lastErr = e;
      if (isRateLimitError(e)) {
        if (rateRetries < 2) {
          var wait = rateRetries === 0 ? 1200 : 2500;
          rateRetries++;
          console.log("请求被限流，等待后重试（第 " + rateRetries + " 次）：" + errText(e));
          await sleep(wait);
          continue;
        }
        break;
      }
      if (!timeoutRetried && isTimeoutError(e)) {
        timeoutRetried = true;
        console.log("请求超时，稍后重试一次：" + errText(e));
        await sleep(800);
        continue;
      }
      if (!networkRetried && isNetworkError(e)) {
        networkRetried = true;
        console.log("网络请求失败，稍后重试一次：" + errText(e));
        await sleep(800);
        continue;
      }
      break;
    }
  }
  throw lastErr;
}

// 本地缓存（Widget.storage）：成功结果写入，限流/失败时可用旧缓存兜底
function cacheRead(key) {
  try {
    var v = Widget.storage.get(key);
    if (typeof v === "string") {
      try { v = JSON.parse(v); } catch (e) { return null; }
    }
    if (v && typeof v === "object" && typeof v.t === "number" && v.d !== undefined) return v;
  } catch (e) { /* 忽略读取错误 */ }
  return null;
}

function cacheGet(key, maxAgeMs) {
  var v = cacheRead(key);
  if (!v) return null;
  if (Date.now() - v.t > maxAgeMs) return null;
  return v.d;
}

function cacheSet(key, data) {
  try {
    Widget.storage.set(key, { t: Date.now(), d: data });
  } catch (e) {
    console.log("写入本地缓存失败：" + errText(e));
  }
}

function dateOnly(s) {
  return s ? String(s).slice(0, 10) : "";
}

function dateTime(s) {
  if (!s) return "";
  var str = String(s);
  var m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(str);
  return m ? m[1] + " " + m[2] : str.slice(0, 10);
}

function fmtScore(n) {
  if (n == null || isNaN(Number(n))) return "";
  var v = Number(n);
  if (Math.abs(v) >= 100) return String(Math.round(v));
  return String(Math.round(v * 10) / 10);
}

function uniqPush(arr, value) {
  if (value && arr.indexOf(value) < 0) arr.push(value);
}

// ===== base64url（UTF-8）用于把 TwiXive 视频信息放进 link =====
var B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function utf8Bytes(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c < 0x80) {
      out.push(c);
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      var c2 = str.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 <= 0xdfff) {
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        i++;
      } else {
        out.push(0xef, 0xbf, 0xbd);
      }
    } else if (c >= 0xd800 && c <= 0xdfff) {
      out.push(0xef, 0xbf, 0xbd);
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return out;
}

function utf8String(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length;) {
    var b = bytes[i];
    var cp;
    if (b < 0x80) { cp = b; i += 1; }
    else if ((b & 0xe0) === 0xc0 && i + 1 < bytes.length) { cp = ((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f); i += 2; }
    else if ((b & 0xf0) === 0xe0 && i + 2 < bytes.length) { cp = ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f); i += 3; }
    else if ((b & 0xf8) === 0xf0 && i + 3 < bytes.length) { cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f); i += 4; }
    else { cp = 0xfffd; i += 1; }
    if (cp > 0xffff) {
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += String.fromCharCode(cp);
    }
  }
  return out;
}

function b64urlEncode(str) {
  var bytes = utf8Bytes(String(str));
  var out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var b0 = bytes[i];
    var b1 = i + 1 < bytes.length ? bytes[i + 1] : -1;
    var b2 = i + 2 < bytes.length ? bytes[i + 2] : -1;
    out += B64URL.charAt(b0 >> 2);
    out += B64URL.charAt(((b0 & 3) << 4) | (b1 >= 0 ? b1 >> 4 : 0));
    if (b1 >= 0) {
      out += B64URL.charAt(((b1 & 15) << 2) | (b2 >= 0 ? b2 >> 6 : 0));
      if (b2 >= 0) out += B64URL.charAt(b2 & 63);
    }
  }
  return out;
}

function b64urlDecode(str) {
  var bytes = [];
  var buf = 0;
  var bits = 0;
  var s = String(str);
  for (var i = 0; i < s.length; i++) {
    var v = B64URL.indexOf(s.charAt(i));
    if (v < 0) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buf >> bits) & 0xff);
      buf = buf & ((1 << bits) - 1);
    }
  }
  return utf8String(bytes);
}

// ===== 四大板块入口 =====
async function loadRanking(params) {
  return loadSection("ranking", params || {});
}

async function loadTrend(params) {
  return loadSection("trend", params || {});
}

async function loadNew(params) {
  return loadSection("new", params || {});
}

async function loadUsers(params) {
  params = params || {};
  var page = Math.max(1, Number(params.page) || 1);
  if (params.source === "twixive") {
    return twixUserList(page);
  }
  return cosUserList(params, page);
}

async function loadSection(view, params) {
  var page = Math.max(1, Number(params.page) || 1);
  if (params.source === "twixive") {
    var kind = view === "ranking" ? "day" : view;
    var days = view === "ranking" ? (params.period === "3d" ? 3 : params.period === "7d" ? 7 : 1) : 0;
    var raw = await twixVideoItems(kind, days, page);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var item = twixVideoToItem(raw[i]);
      if (item) out.push(item);
    }
    return out;
  }
  return cosPosts(view, params, page);
}

// ===== CosXive：列表 =====
function cosMediaCounts(media) {
  var images = 0, videos = 0, gifs = 0;
  for (var i = 0; i < media.length; i++) {
    var t = media[i] && media[i].mediaType;
    if (t === "image") images++;
    else if (t === "animated-gif") gifs++;
    else if (t === "video") videos++;
  }
  return { images: images, videos: videos, gifs: gifs };
}

function cosKindLabel(images, videos, gifs) {
  var parts = [];
  if (videos > 0) parts.push("视频");
  if (gifs > 0 && videos === 0) parts.push("动图");
  if (images > 0) parts.push("图片");
  return parts.join(" + ") || "媒体";
}

async function cosPosts(view, params, page) {
  var media = params.media === "image" || params.media === "video" ? params.media : "all";
  var period = params.period === "3d" || params.period === "7d" ? params.period : "24h";
  var q = [];
  if (view === "ranking") q.push("period=" + period);
  q.push("media=" + media);
  if (page <= 1) q.push("initial=1");
  var cacheKey = "coslist:" + view + ":" + (view === "ranking" ? period : "-") + ":" + media + ":" + page;
  var cacheable = page <= 1;
  if (cacheable) {
    var fresh = cacheGet(cacheKey, 300000);
    if (fresh && Array.isArray(fresh)) return fresh;
  }
  var url = COS_ORIGIN + "/api/adult/snapshots/post/" + view + "?" + q.join("&");
  try {
    var body = await requestWithRetry(url, null, "json");
    if (!body || !Array.isArray(body.items)) throw new Error("CosXive 返回数据异常");
    var start = (page - 1) * PAGE_SIZE;
    var out = [];
    var slice = body.items.slice(start, start + PAGE_SIZE);
    for (var i = 0; i < slice.length; i++) {
      var item = cosPostToItem(slice[i]);
      if (item) out.push(item);
    }
    if (cacheable) cacheSet(cacheKey, out);
    return out;
  } catch (e) {
    if (cacheable) {
      var stale = cacheGet(cacheKey, 6 * 3600000);
      if (stale && Array.isArray(stale)) {
        console.log("CosXive 列表请求失败，使用本地缓存：" + errText(e));
        return stale;
      }
    }
    throw new Error("获取 CosXive 列表失败：" + errText(e));
  }
}

function cosPostToItem(post) {
  if (!post) return null;
  var media = Array.isArray(post.media) ? post.media : [];
  if (!media.length) return null;
  var first = media[0] || {};
  var counts = cosMediaCounts(media);
  var label = cosKindLabel(counts.images, counts.videos, counts.gifs);
  var thumb = first.thumbnailUrl || first.sourceUrl || "";
  var stills = [];
  for (var i = 0; i < media.length; i++) {
    var m = media[i] || {};
    var u = m.mediaType === "image" ? (m.sourceUrl || m.thumbnailUrl) : (m.thumbnailUrl || "");
    uniqPush(stills, u);
  }
  var stats = [];
  if (post.likeCount != null) stats.push("点赞 " + post.likeCount);
  if (post.repostCount != null) stats.push("转发 " + post.repostCount);
  if (post.bookmarkCount != null) stats.push("收藏 " + post.bookmarkCount);
  return {
    id: String(post.id),
    type: "url",
    link: "cosxive:media:" + String(first.id || ""),
    title: post.cosplayerDisplayName || post.cosplayerUsername || "CosXive",
    subtitle: "@" + (post.cosplayerUsername || "") + " · " + label,
    posterPath: thumb,
    backdropPath: thumb,
    backdropPaths: stills,
    description: stats.join(" · "),
    releaseDate: dateOnly(post.providerPublishedAt)
  };
}

// ===== CosXive：用户目录 =====
async function cosUserDirectory() {
  var fresh = cacheGet("cosusers", 600000);
  if (fresh && Array.isArray(fresh)) return fresh;
  try {
    var body = await requestWithRetry(COS_ORIGIN + "/api/adult/cosplayers", null, "json");
    if (!body || !Array.isArray(body.groups)) throw new Error("CosXive 用户目录返回数据异常");
    var compact = [];
    for (var i = 0; i < body.groups.length; i++) {
      var g = body.groups[i];
      if (!g || !g.cosplayer) continue;
      var c = g.cosplayer;
      compact.push({
        id: c.id, slug: c.slug, displayName: c.displayName, username: c.username,
        avatarUrl: c.avatarUrl, score: c.score, risingScore: c.risingScore,
        eligiblePostCount: c.eligiblePostCount, risingPostCount: c.risingPostCount,
        downloads: c.downloads, postArchives: c.postArchives,
        pc: Array.isArray(g.posts) ? g.posts.length : 0
      });
    }
    cacheSet("cosusers", compact);
    return compact;
  } catch (e) {
    var stale = cacheGet("cosusers", 24 * 3600000);
    if (stale && Array.isArray(stale)) {
      console.log("CosXive 用户目录请求失败，使用本地缓存：" + errText(e));
      return stale;
    }
    throw new Error("获取 CosXive 用户目录失败：" + errText(e));
  }
}

async function cosUserList(params, page) {
  var dir = await cosUserDirectory();
  var sort = params.userSort === "rising" ? "rising" : "popular";
  var kw = String(params.keyword || "").trim().toLowerCase();
  var list = [];
  for (var i = 0; i < dir.length; i++) {
    var c = dir[i];
    if (!c) continue;
    if (kw) {
      var name = String(c.displayName || "").toLowerCase();
      var uname = String(c.username || "").toLowerCase();
      if (name.indexOf(kw) < 0 && uname.indexOf(kw) < 0) continue;
    }
    list.push(c);
  }
  list.sort(function (ca, cb) {
    var cntA = sort === "popular" ? (ca.eligiblePostCount || 0) : (ca.risingPostCount || 0);
    var cntB = sort === "popular" ? (cb.eligiblePostCount || 0) : (cb.risingPostCount || 0);
    if ((cntA > 0) !== (cntB > 0)) return cntA > 0 ? -1 : 1;
    var sa = sort === "popular" ? (ca.score || 0) : (ca.risingScore || 0);
    var sb = sort === "popular" ? (cb.score || 0) : (cb.risingScore || 0);
    if (sb !== sa) return sb - sa;
    var ida = String(ca.id || ""), idb = String(cb.id || "");
    return ida < idb ? -1 : ida > idb ? 1 : 0;
  });
  var start = (page - 1) * PAGE_SIZE;
  var slice = list.slice(start, start + PAGE_SIZE);
  var out = [];
  for (var j = 0; j < slice.length; j++) {
    var item = cosUserToItem(slice[j]);
    if (item) out.push(item);
  }
  return out;
}

function cosUserToItem(c) {
  if (!c) return null;
  var stats = [];
  if (c.score != null) stats.push("人气 " + fmtScore(c.score));
  if (c.risingScore != null && c.risingScore > 0) stats.push("上升 " + fmtScore(c.risingScore));
  if (c.downloads != null && c.downloads > 0) stats.push("下载 " + c.downloads);
  if (c.postArchives != null && c.postArchives > 0) stats.push("帖子 " + c.postArchives);
  if (c.pc) stats.push("近期作品 " + c.pc);
  var uname = c.username || c.slug || "";
  return {
    id: String(c.id || c.slug),
    type: "url",
    link: "cosxive:cosplayer:" + c.slug,
    title: c.displayName || uname,
    subtitle: "@" + uname,
    posterPath: c.avatarUrl || "",
    backdropPath: c.avatarUrl || "",
    description: stats.join(" · ")
  };
}

// ===== TwiXive：列表 =====
function twixFlightText(html) {
  var out = "";
  var re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  var m;
  while ((m = re.exec(html))) {
    try { out += JSON.parse('"' + m[1] + '"'); } catch (e) { out += m[1]; }
  }
  return out;
}

function matchJsonEnd(text, start) {
  var depth = 0, inStr = false, esc = false;
  for (var i = start; i < text.length; i++) {
    var ch = text.charAt(i);
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function twixFlightJson(html, key) {
  var text = twixFlightText(html);
  var marker = '"' + key + '":';
  var from = 0;
  while (true) {
    var at = text.indexOf(marker, from);
    if (at < 0) return null;
    var start = at + marker.length;
    while (start < text.length && /\s/.test(text.charAt(start))) start++;
    var first = text.charAt(start);
    if (first === "{" || first === "[") {
      var end = matchJsonEnd(text, start);
      if (end > start) {
        try { return JSON.parse(text.slice(start, end + 1)); } catch (e) { /* 跳过非法片段 */ }
      }
    }
    from = at + marker.length;
  }
}

async function twixVideoItems(kind, days, page) {
  var offset = (page - 1) * PAGE_SIZE;
  var cacheKey = "twixvideo:" + kind + ":" + (kind === "day" ? days : "-") + ":" + page;
  var cacheable = page <= 1;
  if (cacheable) {
    var fresh = cacheGet(cacheKey, 180000);
    if (fresh && Array.isArray(fresh)) return fresh;
  }
  var url = TWIX_API + "/api/rankings/video?kind=" + kind +
    (kind === "day" ? "&days=" + days : "") +
    "&limit=" + PAGE_SIZE + "&offset=" + offset;
  var lastErr = null;
  var limited = false;
  try {
    var body = await requestWithRetry(url, TWIX_HEADERS, "json");
    if (body && Array.isArray(body.items)) {
      if (cacheable) cacheSet(cacheKey, body.items);
      return body.items;
    }
  } catch (e) {
    lastErr = e;
    limited = isRateLimitError(e);
    if (!limited) console.log("TwiXive 接口请求失败，改用页面解析：" + errText(e));
  }
  // 被限流时不再发页面回退请求，避免继续消耗配额；直接看本地缓存
  if (!limited && offset === 0) {
    try {
      var pageUrl;
      if (kind === "day") {
        pageUrl = TWIX_ORIGIN + "/ranking/" + (days === 3 ? "3days" : days === 7 ? "7days" : "24h");
      } else if (kind === "trend") {
        pageUrl = TWIX_ORIGIN + "/trend/videos";
      } else {
        pageUrl = TWIX_ORIGIN + "/new";
      }
      var html = await requestWithRetry(pageUrl, null, "text");
      var data = twixFlightJson(html, kind === "trend" ? "initialVideoData" : "initialData");
      var items = data && Array.isArray(data.items) ? data.items : [];
      if (cacheable && items.length) cacheSet(cacheKey, items);
      return items;
    } catch (e2) {
      lastErr = e2;
      console.log("TwiXive 页面解析失败：" + errText(e2));
    }
  }
  if (cacheable) {
    var stale = cacheGet(cacheKey, 6 * 3600000);
    if (stale && Array.isArray(stale) && stale.length) {
      console.log("TwiXive 列表请求失败，使用本地缓存：" + (lastErr ? errText(lastErr) : "无数据"));
      return stale;
    }
  }
  if (limited) throw new Error("TwiXive 请求过于频繁（被限流），请稍后重试");
  throw new Error("获取 TwiXive 列表失败：" + (lastErr ? errText(lastErr) : "返回数据异常"));
}

function twixVideoLink(v, metrics) {
  var a = v.author || {};
  var payload = {
    i: String(v.id),
    p: v.postId != null ? String(v.postId) : "",
    u: v.url || "",
    t: v.thumbnail || "",
    w: v.width || 0,
    h: v.height || 0,
    c: v.createdAt || "",
    a: [a.id != null ? String(a.id) : "", a.username || "", a.name || "", a.avatar || ""],
    m: metrics ? [metrics.downloads || 0, metrics.archives || 0, metrics.score || 0] : null
  };
  return "twixive:video:" + b64urlEncode(JSON.stringify(payload));
}

function twixVideoToItem(entry) {
  var v = entry && entry.video ? entry.video : entry;
  if (!v || !v.id) return null;
  var author = v.author || {};
  var metrics = entry && entry.metrics ? entry.metrics : null;
  var stats = [];
  if (metrics) {
    if (metrics.downloads != null) stats.push("下载 " + metrics.downloads);
    if (metrics.archives != null) stats.push("归档 " + metrics.archives);
    if (metrics.score != null) stats.push("热度 " + fmtScore(metrics.score));
  }
  return {
    id: String(v.id),
    type: "url",
    link: twixVideoLink(v, metrics),
    title: author.name || (author.username ? "@" + author.username : "X 视频"),
    subtitle: "@" + (author.username || "") + " · 视频",
    posterPath: v.thumbnail || "",
    backdropPath: v.thumbnail || "",
    description: stats.join(" · "),
    releaseDate: dateOnly(v.createdAt)
  };
}

// ===== TwiXive：用户 =====
async function twixUserList(page) {
  var offset = (page - 1) * PAGE_SIZE;
  var cacheKey = "twixusers:" + page;
  var cacheable = page <= 1;
  if (cacheable) {
    var fresh = cacheGet(cacheKey, 180000);
    if (fresh && Array.isArray(fresh)) return fresh;
  }
  var url = TWIX_API + "/api/rankings/user?kind=trend&limit=" + PAGE_SIZE + "&offset=" + offset;
  var lastErr = null;
  var limited = false;
  try {
    var body = await requestWithRetry(url, TWIX_HEADERS, "json");
    if (body && Array.isArray(body.items)) {
      var out = [];
      for (var i = 0; i < body.items.length; i++) {
        var item = twixUserToItem(body.items[i]);
        if (item) out.push(item);
      }
      if (cacheable) cacheSet(cacheKey, out);
      return out;
    }
  } catch (e) {
    lastErr = e;
    limited = isRateLimitError(e);
    if (!limited) console.log("TwiXive 用户接口请求失败，改用页面解析：" + errText(e));
  }
  if (!limited && offset === 0) {
    try {
      var html = await requestWithRetry(TWIX_ORIGIN + "/trend/users", null, "text");
      var data = twixFlightJson(html, "initialUserData");
      if (data && Array.isArray(data.items)) {
        var list = [];
        for (var j = 0; j < data.items.length; j++) {
          var it = twixUserToItem(data.items[j]);
          if (it) list.push(it);
        }
        if (cacheable && list.length) cacheSet(cacheKey, list);
        return list;
      }
    } catch (e2) {
      lastErr = e2;
      console.log("TwiXive 用户页面解析失败：" + errText(e2));
    }
  }
  if (cacheable) {
    var stale = cacheGet(cacheKey, 6 * 3600000);
    if (stale && Array.isArray(stale) && stale.length) {
      console.log("TwiXive 用户列表请求失败，使用本地缓存：" + (lastErr ? errText(lastErr) : "无数据"));
      return stale;
    }
  }
  if (limited) throw new Error("TwiXive 请求过于频繁（被限流），请稍后重试");
  throw new Error("获取 TwiXive 用户列表失败：" + (lastErr ? errText(lastErr) : "返回数据异常"));
}

function twixUserToItem(entry) {
  var u = entry && entry.user ? entry.user : entry;
  if (!u || !u.username) return null;
  var m = entry && entry.metrics ? entry.metrics : null;
  var stats = [];
  if (m) {
    if (m.downloads != null) stats.push("下载 " + m.downloads);
    if (m.archives != null) stats.push("归档 " + m.archives);
    if (m.score != null) stats.push("热度 " + fmtScore(m.score));
  }
  if (u.followersCount != null) stats.push("粉丝 " + u.followersCount);
  if (u.videoCount != null) stats.push("视频 " + u.videoCount);
  return {
    id: String(u.id || u.username),
    type: "url",
    link: "twixive:user:" + u.username,
    title: u.name || ("@" + u.username),
    subtitle: "@" + u.username,
    posterPath: u.avatar || "",
    backdropPath: u.avatar || "",
    description: stats.join(" · ")
  };
}

// ===== 详情 =====
async function loadDetail(link) {
  var s = String(link || "");
  if (s.indexOf("cosxive:media:") === 0) return cosMediaDetail(s);
  if (s.indexOf("cosxive:cosplayer:") === 0) return cosCosplayerDetail(s);
  if (s.indexOf("twixive:video:") === 0) return twixVideoDetail(s);
  if (s.indexOf("twixive:user:") === 0) return twixUserDetail(s);
  throw new Error("无法识别的详情链接");
}

// --- CosXive 媒体详情（图片帖：全部图片放剧照；视频帖：视频 + 剧照）---
// 获取 CosXive 媒体原始帖子（带本地缓存 + 限流退避）
async function cosPostRaw(mediaId) {
  var cacheKey = "cospost:" + mediaId;
  var fresh = cacheGet(cacheKey, 1800000);
  if (fresh && fresh.post) return fresh;
  try {
    var body = await requestWithRetry(COS_ORIGIN + "/api/adult/media/" + encodeURIComponent(mediaId), null, "json");
    var post = body && body.post ? body.post : body;
    if (!post || !Array.isArray(post.media) || !post.media.length) throw new Error("CosXive 媒体不存在或已删除");
    var data = { post: post };
    cacheSet(cacheKey, data);
    return data;
  } catch (e) {
    var msg = errText(e);
    if (msg.indexOf("HTTP 404") >= 0) throw new Error("CosXive 媒体不存在或已删除");
    var stale = cacheGet(cacheKey, 24 * 3600000);
    if (stale && stale.post) {
      console.log("CosXive 媒体请求失败，使用本地缓存：" + msg);
      return stale;
    }
    throw new Error("获取 CosXive 媒体失败：" + msg);
  }
}

async function cosMediaDetail(link) {
  var mediaId = link.slice("cosxive:media:".length);
  if (!mediaId) throw new Error("无法识别的 CosXive 媒体链接");
  var raw = await cosPostRaw(mediaId);
  return cosPostDetail(raw.post, link);
}

function cosPostDetail(post, link) {
  var media = post.media;
  var counts = cosMediaCounts(media);
  var label = cosKindLabel(counts.images, counts.videos, counts.gifs);
  var stills = [];
  var videoMedia = [];
  for (var i = 0; i < media.length; i++) {
    var m = media[i] || {};
    if (m.mediaType === "image") {
      uniqPush(stills, m.sourceUrl || m.thumbnailUrl);
    } else if (m.mediaType === "video" || m.mediaType === "animated-gif") {
      if (m.sourceUrl) videoMedia.push(m);
    }
  }
  for (var j = 0; j < media.length; j++) {
    var mm = media[j] || {};
    if (mm.mediaType !== "image") uniqPush(stills, mm.thumbnailUrl);
  }
  var first = media[0] || {};
  var thumb = first.thumbnailUrl || first.sourceUrl || "";
  var displayName = post.cosplayerDisplayName || post.cosplayerUsername || "CosXive";
  var username = post.cosplayerUsername || "";
  var typeParts = [];
  if (counts.images > 0) typeParts.push(counts.images + " 张图片");
  if (counts.videos > 0) typeParts.push(counts.videos + " 个视频");
  if (counts.gifs > 0) typeParts.push(counts.gifs + " 个动图");
  var typeText = label + (typeParts.length ? "（" + typeParts.join("，") + "）" : "");
  var lines = [];
  lines.push("类型：" + typeText);
  lines.push("作者：" + displayName + (username ? "（@" + username + "）" : ""));
  if (post.providerPublishedAt) lines.push("发布：" + dateTime(post.providerPublishedAt));
  if (post.canonicalUrl) lines.push("原帖：" + post.canonicalUrl);
  var item = {
    id: String(post.id),
    type: "url",
    link: link,
    title: displayName,
    subtitle: (username ? "@" + username + " · " : "") + label,
    posterPath: thumb,
    backdropPath: thumb,
    backdropPaths: stills,
    description: lines.join("\n"),
    releaseDate: dateOnly(post.providerPublishedAt),
    genreItems: [{ id: label, title: label }]
  };
  if (videoMedia.length) item.videoUrl = videoMedia[0].sourceUrl;
  if (videoMedia.length > 1) {
    var eps = [];
    for (var k = 0; k < videoMedia.length; k++) {
      var vm = videoMedia[k];
      eps.push({
        id: String(vm.id || (post.id + ":" + (k + 1))),
        type: "url",
        title: "视频 " + (k + 1),
        episode: k + 1,
        posterPath: vm.thumbnailUrl || thumb,
        videoUrl: vm.sourceUrl
      });
    }
    item.episodeItems = eps;
  }
  if (post.cosplayerId || displayName) {
    item.peoples = [{
      id: post.cosplayerId || post.cosplayerSlug || username || displayName,
      title: displayName,
      avatar: post.cosplayerAvatarUrl || "",
      role: "Cosplayer"
    }];
  }
  return item;
}

// --- CosXive 用户详情（作品列表）---
function cosProfileCompact(profile) {
  var account = profile.account || {};
  var posts = Array.isArray(profile.posts) ? profile.posts : [];
  var out = [];
  for (var i = 0; i < posts.length; i++) {
    var p = posts[i] || {};
    var media = Array.isArray(p.media) ? p.media : [];
    var pm = [];
    for (var j = 0; j < media.length; j++) {
      var m = media[j] || {};
      pm.push({ id: m.id, mediaType: m.mediaType, sourceUrl: m.sourceUrl, thumbnailUrl: m.thumbnailUrl });
    }
    out.push({ id: p.id, providerPublishedAt: p.providerPublishedAt, media: pm });
  }
  return {
    id: profile.id, slug: profile.slug, displayName: profile.displayName,
    avatarSourceUrl: profile.avatarSourceUrl, imageCount: profile.imageCount, videoCount: profile.videoCount,
    account: { username: account.username, profileUrl: account.profileUrl },
    posts: out
  };
}

async function cosCosplayerDetail(link) {
  var slug = link.slice("cosxive:cosplayer:".length);
  if (!slug) throw new Error("无法识别的 CosXive 用户链接");
  var cacheKey = "cosperson:" + slug;
  var fresh = cacheGet(cacheKey, 600000);
  if (fresh && fresh.profile) {
    return cosCosplayerDetailFromProfile(fresh.profile, link);
  }
  var profile = null;
  try {
    var raw = await requestWithRetry(COS_ORIGIN + "/api/adult/cosplayers/" + encodeURIComponent(slug) + "?media=all", null, "json");
    if (!raw || !raw.id) throw new Error("CosXive 用户不存在");
    profile = cosProfileCompact(raw);
    cacheSet(cacheKey, { profile: profile });
  } catch (e) {
    var msg = errText(e);
    if (msg.indexOf("HTTP 404") >= 0) throw new Error("CosXive 用户不存在");
    var stale = cacheGet(cacheKey, 24 * 3600000);
    if (stale && stale.profile) {
      console.log("CosXive 用户请求失败，使用本地缓存：" + msg);
      profile = stale.profile;
    } else {
      throw new Error("获取 CosXive 用户失败：" + msg);
    }
  }
  return cosCosplayerDetailFromProfile(profile, link);
}

function cosCosplayerDetailFromProfile(profile, link) {
  var account = profile.account || {};
  var username = account.username || profile.slug || "";
  var displayName = profile.displayName || username;
  var posts = Array.isArray(profile.posts) ? profile.posts : [];
  var stats = [];
  if (profile.imageCount != null) stats.push("图片 " + profile.imageCount);
  if (profile.videoCount != null) stats.push("视频 " + profile.videoCount);
  var lines = [];
  lines.push("@" + username);
  if (stats.length) lines.push(stats.join(" · "));
  if (account.profileUrl) lines.push("主页：" + account.profileUrl);
  var episodes = [];
  for (var i = 0; i < posts.length; i++) {
    var p = posts[i];
    if (!p) continue;
    var media = Array.isArray(p.media) ? p.media : [];
    if (!media.length) continue;
    var counts = cosMediaCounts(media);
    var label = cosKindLabel(counts.images, counts.videos, counts.gifs);
    var thumb = media[0].thumbnailUrl || media[0].sourceUrl || "";
    var title = (p.providerPublishedAt ? dateOnly(p.providerPublishedAt) + " · " : "") + label;
    if (counts.images > 1) title += " ×" + counts.images;
    episodes.push({
      id: String(p.id),
      type: "url",
      link: "cosxive:media:" + String(media[0].id || ""),
      title: title,
      episode: episodes.length + 1,
      posterPath: thumb,
      backdropPath: thumb
    });
  }
  return {
    id: String(profile.id),
    type: "url",
    link: link,
    title: displayName,
    subtitle: "@" + username,
    posterPath: profile.avatarSourceUrl || "",
    backdropPath: profile.avatarSourceUrl || "",
    description: lines.join("\n"),
    peoples: [{
      id: String(profile.id),
      title: displayName,
      avatar: profile.avatarSourceUrl || "",
      role: "Cosplayer"
    }],
    episodeItems: episodes
  };
}

// --- TwiXive 视频详情（从 link 携带的数据还原，无需再请求）---
function twixVideoDetail(link) {
  var payload;
  try {
    payload = JSON.parse(b64urlDecode(link.slice("twixive:video:".length)));
  } catch (e) {
    throw new Error("无效的 TwiXive 视频链接");
  }
  if (!payload || !payload.u) throw new Error("TwiXive 视频数据缺失");
  var a = Array.isArray(payload.a) ? payload.a : ["", "", "", ""];
  var username = a[1] || "";
  var name = a[2] || (username ? "@" + username : "X 视频");
  var lines = [];
  lines.push("作者：" + name + (username ? "（@" + username + "）" : ""));
  if (payload.c) lines.push("发布：" + String(payload.c).replace("T", " ").slice(0, 19));
  if (payload.m) {
    lines.push("下载 " + payload.m[0] + " · 归档 " + payload.m[1] + " · 热度 " + fmtScore(payload.m[2]));
  }
  if (payload.w && payload.h) lines.push("分辨率：" + payload.w + "×" + payload.h);
  if (payload.p && username) lines.push("原帖：https://x.com/" + username + "/status/" + payload.p);
  var item = {
    id: String(payload.i),
    type: "url",
    link: link,
    title: name,
    subtitle: (username ? "@" + username + " · " : "") + "视频",
    posterPath: payload.t || "",
    backdropPath: payload.t || "",
    backdropPaths: payload.t ? [payload.t] : [],
    videoUrl: payload.u,
    description: lines.join("\n"),
    releaseDate: dateOnly(payload.c),
    genreItems: [{ id: "video", title: "视频" }]
  };
  if (a[0] || name) {
    item.peoples = [{
      id: a[0] || username || name,
      title: name,
      avatar: a[3] || "",
      role: "Author"
    }];
  }
  return item;
}

// --- TwiXive 用户详情（该用户的视频列表）---
async function twixUserDetail(link) {
  var username = link.slice("twixive:user:".length);
  if (!username) throw new Error("无法识别的 TwiXive 用户链接");
  var cacheKey = "twixuservideos:" + username;
  var fresh = cacheGet(cacheKey, 300000);
  if (fresh && fresh.user) return twixUserDetailFromBody(fresh, link);
  var body = null;
  var lastErr = null;
  var limited = false;
  try {
    body = await requestWithRetry(TWIX_API + "/api/users/" + encodeURIComponent(username) + "/videos?limit=50", TWIX_HEADERS, "json");
  } catch (e) {
    lastErr = e;
    limited = isRateLimitError(e);
    if (!limited) console.log("TwiXive 用户接口请求失败，改用页面解析：" + errText(e));
  }
  if ((!body || !body.user) && !limited) {
    try {
      var html = await requestWithRetry(TWIX_ORIGIN + "/user/" + encodeURIComponent(username), null, "text");
      var data = twixFlightJson(html, "initialData");
      if (data && data.user) body = data;
    } catch (e2) {
      lastErr = e2;
      console.log("TwiXive 用户页面解析失败：" + errText(e2));
    }
  }
  if (body && body.user) {
    cacheSet(cacheKey, body);
    return twixUserDetailFromBody(body, link);
  }
  var stale = cacheGet(cacheKey, 24 * 3600000);
  if (stale && stale.user) {
    console.log("TwiXive 用户详情请求失败，使用本地缓存：" + (lastErr ? errText(lastErr) : "无数据"));
    return twixUserDetailFromBody(stale, link);
  }
  if (limited) throw new Error("TwiXive 请求过于频繁（被限流），请稍后重试");
  throw new Error("无法获取 TwiXive 用户信息" + (lastErr ? "：" + errText(lastErr) : ""));
}

function twixUserDetailFromBody(body, link) {
  var u = body.user;
  var videos = Array.isArray(body.videos) ? body.videos : [];
  var uname = u.username || "";
  var name = u.name || ("@" + uname);
  var meta = [];
  if (u.followersCount != null) meta.push("粉丝 " + u.followersCount);
  if (u.followingCount != null) meta.push("关注 " + u.followingCount);
  var total = body.pageInfo && body.pageInfo.totalCount != null ? body.pageInfo.totalCount : videos.length;
  meta.push("视频 " + total);
  var lines = ["@" + uname];
  if (meta.length) lines.push(meta.join(" · "));
  if (uname) lines.push("主页：https://x.com/" + uname);
  var episodes = [];
  for (var i = 0; i < videos.length; i++) {
    var v = videos[i];
    if (!v || !v.url) continue;
    var title = (v.createdAt ? dateOnly(v.createdAt) + " · " : "") + "视频 " + (episodes.length + 1);
    episodes.push({
      id: String(v.id),
      type: "url",
      title: title,
      episode: episodes.length + 1,
      posterPath: v.thumbnail || "",
      videoUrl: v.url
    });
  }
  return {
    id: String(u.id || uname),
    type: "url",
    link: link,
    title: name,
    subtitle: "@" + uname,
    posterPath: u.avatar || "",
    backdropPath: u.avatar || "",
    description: lines.join("\n"),
    peoples: [{
      id: String(u.id || uname),
      title: name,
      avatar: u.avatar || "",
      role: "Author"
    }],
    episodeItems: episodes
  };
}

// ===== 播放资源（仅视频返回线路；图片帖返回空数组）=====
async function loadResource(params) {
  var p = params || {};
  var link = p.link ? String(p.link) : "";
  if (link.indexOf("twixive:video:") === 0) {
    var payload;
    try { payload = JSON.parse(b64urlDecode(link.slice("twixive:video:".length))); }
    catch (e) { return []; }
    if (!payload || !payload.u) return [];
    return [{ name: "X 视频", url: payload.u, description: "TwiXive", playerType: "system" }];
  }
  if (link.indexOf("cosxive:media:") === 0) {
    var mediaId = link.slice("cosxive:media:".length);
    var raw;
    try {
      raw = await cosPostRaw(mediaId);
    } catch (e) {
      console.log("获取 CosXive 播放资源失败：" + errText(e));
      return [];
    }
    var media = raw.post && Array.isArray(raw.post.media) ? raw.post.media : [];
    var streams = [];
    for (var i = 0; i < media.length; i++) {
      var m = media[i] || {};
      if (m.mediaType !== "video" && m.mediaType !== "animated-gif") continue;
      if (!m.sourceUrl) continue;
      var isCurrent = String(m.id) === String(mediaId);
      streams.push({
        name: (m.mediaType === "animated-gif" ? "动图" : "视频") + " " + (streams.length + 1) + (isCurrent ? "（当前）" : ""),
        url: m.sourceUrl,
        description: m.width && m.height ? m.width + "×" + m.height : "Twitter 视频",
        playerType: "system"
      });
    }
    // 图片帖：media 里没有视频，streams 为空 → 不提供影视资源（图片已在剧照板块）
    return streams;
  }
  return [];
}