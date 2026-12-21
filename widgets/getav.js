// GetAV 影片库 - Rex 模块
// 数据源: https://getav.co （按站点左侧导航分类）
// 说明: 站点播放地址由服务端签名保护，模块详情页提供影片资料，
//       并尝试通过 client-state -> stream 接口取流（失败则忽略）。
// 登录: 模块内直连登录接口（自定义 Origin 绕过来源校验）；浏览/搜索无需登录。

var WidgetMetadata = {
  id: 'com.laotou.getav',
  title: 'GetAV 影片库',
  version: '1.3.3',
  requiredVersion: '0.0.7',
  description: 'GetAV(getav.co) 影片库：热门/最新/无码/字幕/4K/演员/题材/片商/系列/番号/导演/搜索；磁力转存光鸭云盘（token 与 javdb 模块共用缓存，自动发现）',
  author: '老头',
  site: 'https://getav.co',
  iconUrl: 'https://getav.co/brand/logo.png',
  globalParams: [
    { name: 'email', title: '登录邮箱', type: 'input' },
    { name: 'password', title: '登录密码', type: 'input' }
    // 光鸭 token / 目录 ID 不做输入参数：与 javdb 模块相同，从 sharedCache('shared.params')
    // 命名空间自动发现（javdb 转存时会把 guangya_token / guangya_parent_id 写入该共享缓存）
  ],
  globalActions: [
    { id: 'login', title: '账号登录', functionName: 'loginAccount' },
    { id: 'logout', title: '退出登录', functionName: 'logoutAccount' }
  ],
  modules: [
    { id: 'home', title: '首页', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh' }
      ] },
    { id: 'hot', title: '热门', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/hot' }
      ] },
    { id: 'latest', title: '最新', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/latest?sort=uploadDate' }
      ] },
    { id: 'censored', title: '有码', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/censored' }
      ] },
    { id: 'uncensored', title: '无码', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/uncensored' }
      ] },
    { id: 'aideno', title: 'AI 去码', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/censored?source=uc&sort=latest' }
      ] },
    { id: 'subtitle', title: '字幕', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/subtitle?type=refined' }
      ] },
    { id: 'uhd4k', title: '4K', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/4k' }
      ] },
    { id: 'stars', title: '演员', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/stars' }
      ] },
    { id: 'genres', title: '题材', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/genres' }
      ] },
    { id: 'studios', title: '片商', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/studios' }
      ] },
    { id: 'series', title: '系列', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/series' }
      ] },
    { id: 'codes', title: '番号', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/codes' }
      ] },
    { id: 'directors', title: '导演', functionName: 'loadList',
      params: [
        { name: 'page', title: '页码', type: 'page' },
        { name: 'path', title: '路径', type: 'constant', value: '/zh/directors' }
      ] }
  ],
  search: {
    id: 'search',
    title: '搜索',
    functionName: 'search',
    params: [{ name: 'page', title: '页码', type: 'page' }]
  }
};

var BASE = 'https://getav.co';

// ---------- 工具函数 ----------

function buildUrl(path, page) {
  var url = BASE + path;
  var n = Number(page) || 1;
  if (n > 1) {
    url += (path.indexOf('?') >= 0 ? '&' : '?') + 'page=' + n;
  }
  return url;
}

// 影片 slug（如 snos-525）转番号编码（SNOS-525）
function codeFromSlug(slug) {
  return String(slug).toUpperCase();
}

function isoDurationToText(iso) {
  var m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(String(iso || ''));
  if (!m) return null;
  var parts = [];
  if (m[1]) parts.push(m[1]);
  var min = m[2] ? (parts.length && m[2].length < 2 ? '0' + m[2] : m[2]) : (parts.length ? '00' : null);
  if (min) parts.push(min);
  if (m[3]) {
    var sec = m[3].length < 2 ? '0' + m[3] : m[3];
    parts.push(sec);
  } else if (parts.length && parts[0].indexOf(':') < 0 && m[1]) {
    parts.push('00'); // 有小时无秒时补足为 h:mm:ss
  }
  if (!parts.length) return null;
  return parts.join(':');
}

function isCloudflareChallenge(html) {
  return typeof html === 'string' &&
    (html.indexOf('__cf_chl_opt') >= 0 || html.indexOf('cf-challenge') >= 0 ||
      html.indexOf('Just a moment') >= 0 || html.indexOf('cf-browser-verification') >= 0);
}

async function fetchPage(url) {
  // 站点 Cloudflare 会拦脚本类 UA（curl 等直接 403），必须显式带浏览器 UA
  var headers = {
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9'
  };
  // 已登录时附带会话凭据（Cookie 或 Bearer Token）
  var session = Widget.storage.get('getavSession');
  if (session && session.value) {
    if (session.type === 'bearer') headers.Authorization = 'Bearer ' + session.value;
    else headers.Cookie = session.value;
  }
  var r;
  try {
    r = await Widget.http.get(url, { headers: headers });
  } catch (e) {
    throw new Error('请求失败：' + url + '（' + e.message + '）');
  }
  var html = r.data;
  if (isCloudflareChallenge(html)) {
    throw new Error('站点防护（Cloudflare）拦截了本次请求，请稍后重试或更换网络环境');
  }
  if (!html || String(html).length < 500) {
    throw new Error('页面返回为空：' + url);
  }
  return String(html);
}

// 解析影片卡片网格（列表页 / 搜索页 / 演员作品页通用）
// 结构: .site-catalog-grid .group > a(封面+img[alt]+角标+时长) + a > .site-card-copy > h3.site-card-title
function parseVideoCards($) {
  var items = [];
  var seen = {};
  $('div.site-card-copy').each(function () {
    var copy = $(this);
    // 兼容两种结构: 列表页 copy 外层是链接; 搜索页链接在 copy 内部
    var href = '';
    var inLink = copy.closest('a[href*="/videos/"]');
    if (inLink && inLink.length) {
      href = inLink.attr('href') || '';
    } else {
      var inner = copy.find('a[href*="/videos/"]').first();
      if (inner && inner.length) href = inner.attr('href') || '';
    }
    var m = /\/zh\/videos\/([a-z0-9\-]+)/i.exec(href);
    if (!m || seen[m[1]]) return;
    seen[m[1]] = true;
    var slug = m[1];

    var group = copy.closest('.group');
    if (!group || !group.length) group = copy.parent();
    var img = group.find('img').first();
    var coverUrl = (img.attr('src') || '').trim();
    var altTitle = (img.attr('alt') || '').trim();

    // 角标（无码 | 字幕 | 4K 等）
    var badges = [];
    group.find('div[aria-label]').each(function () {
      var label = ($(this).attr('aria-label') || '').trim();
      if (label && label.indexOf('/') < 0 && label.length < 30) {
        label.split('|').forEach(function (b) {
          b = b.trim();
          if (b && badges.indexOf(b) < 0) badges.push(b);
        });
      }
    });

    // 时长（封面右下角 div，文本形如 1:23:45）
    var durationText = null;
    group.find('div[class*="tabular-nums"]').each(function () {
      var t = $(this).text().trim();
      if (!durationText && /^\d{1,2}:\d{2}(:\d{2})?$/.test(t)) durationText = t;
    });

    var titleEl = copy.find('h3.site-card-title').first();
    var title = (titleEl.attr('title') || '').trim() || altTitle;
    if (!title) title = titleEl.text().replace(/\s+/g, ' ').trim();
    if (!title) return;
    items.push({
      id: slug,
      type: 'url',
      link: '/zh/videos/' + slug,
      title: title,
      coverUrl: coverUrl || undefined,
      coverRatio: 1.7778,
      subtitle: badges.join(' · ') || undefined,
      durationText: durationText || undefined
    });
  });
  return items;
}

// 解析资料目录卡片（演员/片商/系列/番号/导演/题材）
function parseCatalogCards($, kind) {
  var items = [];
  var seen = {};
  var re = new RegExp('/zh/' + kind + '/([A-Za-z0-9\\-_%]+)');
  $('a[href*="/zh/' + kind + '/"]').each(function () {
    var a = $(this);
    var href = a.attr('href') || '';
    var m = re.exec(href);
    if (!m || seen[m[1]]) return;
    seen[m[1]] = true;

    var text = a.text().replace(/\s+/g, ' ').trim();
    if (!text) return;
    // 去掉末尾的数量统计（"张三 80" / "内射 2.4万" / "S1(...)4591 部作品" / "JUR895 影片"）
    var title = text
      .replace(/\s*(部作品|影片)\s*$/, '')
      .replace(/([\s)）])(\d[\d,.]*)\s*(万)?\s*$/, '$1')
      .trim() || text;

    var img = a.find('img').first();
    var coverUrl = (img.attr('src') || '').trim();

    items.push({
      id: kind + ':' + m[1],
      type: 'url',
      link: '/zh/' + kind + '/' + m[1],
      title: title,
      coverUrl: coverUrl || undefined,
      coverRatio: coverUrl ? 1 : undefined
    });
  });
  return items;
}

function extractKindFromPath(path) {
  var m = /\/zh\/(stars|studios|series|codes|directors|genres)/.exec(path || '');
  return m ? m[1] : null;
}

// ---------- 入口 ----------

async function loadList(params) {
  cacheGuangyaParamsFromList(params);
  var page = Number(params.page) || 1;
  var path = params.path || '/zh/hot';
  var url = buildUrl(path, page);
  console.log('loadList:', url);

  var html = await fetchPage(url);
  var $ = Widget.html.load(html);

  var items = parseVideoCards($);
  if (items.length > 0) return items;

  // 无影片卡片时按资料目录解析（演员/片商/系列/番号/导演/题材）
  var kind = extractKindFromPath(path);
  if (kind) {
    var catalog = parseCatalogCards($, kind);
    if (catalog.length > 0) return catalog;
  }

  if (page > 1) return [];
  throw new Error('未能从页面解析到内容，站点结构可能已变化');
}

async function search(params) {
  cacheGuangyaParamsFromList(params);
  var keyword = String(params.keyword || '').trim();
  if (!keyword) return [];
  var page = Number(params.page) || 1;
  var url = BASE + '/zh/search?q=' + encodeURIComponent(keyword) + (page > 1 ? '&page=' + page : '');
  console.log('search:', url);

  var html = await fetchPage(url);
  var $ = Widget.html.load(html);
  return parseVideoCards($);
}

// 详情: 影片页返回完整资料；演员/片商/系列/题材/番号/导演页返回作品列表
async function loadDetail(link) {
  console.log('loadDetail:', link);
  // 磁力条目（与 javdb 一致: 点击即转存光鸭云盘）
  if (link && String(link).indexOf(GY_MAGNET_LINK_PREFIX) === 0) {
    return handleGuangyaMagnetSave(String(link).slice(GY_MAGNET_LINK_PREFIX.length));
  }
  if (!link || String(link).indexOf('/zh/') !== 0) {
    throw new Error('无法识别的详情链接: ' + link);
  }
  var html = await fetchPage(BASE + link);
  var $ = Widget.html.load(html);

  var vm = /\/zh\/videos\/([a-z0-9\-]+)/i.exec(link);
  if (vm) {
    var magnetHash = /magnet=([A-Fa-f0-9]{40})/.exec(link);
    if (magnetHash) return buildMagnetDetail(vm[1], link, magnetHash[1], html);
    return buildVideoDetail($, vm[1], link, html);
  }

  // 资料页（演员/片商/系列/题材/番号/导演）→ 作品列表
  var h1 = ($('h1').first().text() || '').replace(/\s+/g, ' ').trim()
    .replace(/\s*(女优|女優|片商|导演|導演|系列|番号|题材|題材)\s*$/, '');
  var works = parseVideoCards($);
  if (!h1 && works.length === 0) {
    throw new Error('无法解析该页面: ' + link);
  }
  var avatar = '';
  $('img[src*="avatars"]').each(function () {
    if (!avatar) avatar = ($(this).attr('src') || '').trim();
  });
  return {
    id: link,
    type: 'url',
    link: link,
    title: h1 || '资料页',
    coverUrl: avatar || undefined,
    childItems: works
  };
}

async function buildVideoDetail($, slug, link, html) {
  // JSON-LD VideoObject
  var ld = null;
  $('script[type="application/ld+json"]').each(function () {
    if (ld) return;
    try {
      var obj = JSON.parse($(this).text());
      var arr = Array.isArray(obj) ? obj : [obj];
      for (var i = 0; i < arr.length; i++) {
        if (arr[i] && arr[i]['@type'] === 'VideoObject') { ld = arr[i]; break; }
      }
    } catch (e) { /* 忽略非法 JSON */ }
  });

  var title = (ld && ld.name) || ($('h1').first().text() || '').trim();
  if (!title) throw new Error('影片详情解析失败: ' + link);

  var peoples = [];
  if (ld && Array.isArray(ld.actor)) {
    ld.actor.forEach(function (p) {
      var id = '';
      if (p.url) {
        var pm = /\/zh\/stars\/([^\/?#]+)/.exec(p.url);
        if (pm) id = pm[1];
      }
      peoples.push({ id: id || p.name, title: p.name });
    });
  }

  var genreItems = [];
  if (ld && Array.isArray(ld.genre)) {
    ld.genre.forEach(function (g, i) {
      genreItems.push({ id: String(i), title: String(g) });
    });
  }

  var studio = (ld && ld.productionCompany && ld.productionCompany.name) || '';
  var durationText = isoDurationToText(ld && ld.duration);
  var coverUrl = (ld && ld.thumbnailUrl) || '';
  var releaseDate = ld && ld.uploadDate ? String(ld.uploadDate).slice(0, 10) : undefined;

  // 尝试取播放地址（站点有服务端签名保护，失败属正常，忽略即可）
  var videoUrl = await tryGetVideoUrl(codeFromSlug(slug));

  var descParts = [];
  if (studio) descParts.push('片商: ' + studio);
  if (ld && ld.description) descParts.push(String(ld.description));

  // 磁力下载（来自页面数据载荷），放入相关内容栏；与 javdb 一致，点击即转存光鸭
  var magnets = extractMagnets(html || '');
  var relatedItems = [];
  for (var mi = 0; mi < magnets.length; mi++) {
    var mg = magnets[mi];
    await gyCacheMagnet(mg.hash, {
      magnet: mg.magnet,
      size: mg.size,
      title: mg.title,
      backdropPath: coverUrl || ''
    });
    relatedItems.push({
      id: 'magnet:' + mg.hash,
      type: 'url',
      link: GY_MAGNET_LINK_PREFIX + mg.hash,
      title: '磁力下载' + (mg.size ? ' · ' + mg.size : ''),
      subtitle: mg.title || undefined,
      coverUrl: coverUrl || undefined
    });
  }

  return {
    id: link,
    type: 'url',
    link: link,
    title: title,
    description: descParts.join('\n\n') || undefined,
    coverUrl: coverUrl || undefined,
    backdropPaths: coverUrl ? [coverUrl] : undefined,
    releaseDate: releaseDate,
    peoples: peoples.length ? peoples : undefined,
    genreItems: genreItems.length ? genreItems : undefined,
    durationText: durationText || undefined,
    videoUrl: videoUrl || undefined,
    playerType: videoUrl ? 'system' : undefined,
    relatedItems: relatedItems.length ? relatedItems : undefined
  };
}

// 从页面数据载荷中提取磁力信息
// 载荷形如: \"magnets\":[{\"id\":\"<btih>\",\"link\":\"magnet:?xt=...\u0026dn=...\",\"title\":\"...\",\"size\":\"8.3 GB\",...
function extractMagnets(html) {
  if (!html || html.indexOf('magnet:?') < 0) return [];
  var start = html.indexOf('magnets');
  if (start < 0) return [];
  var seg = html.slice(start, start + 40000);
  var items = [];
  var re = /magnet:\?xt=urn:btih:([A-Fa-f0-9]{40})/g;
  var m;
  while ((m = re.exec(seg)) !== null) {
    // link 字段值以转义引号 \" 结束
    var rest = seg.slice(re.lastIndex, re.lastIndex + 4000);
    var end = rest.indexOf('\\"');
    var paramPart = end >= 0 ? rest.slice(0, end) : rest.split('"')[0];
    var magnetUri = 'magnet:?xt=urn:btih:' + m[1] + decodeEscapes(paramPart);
    var size = (rest.match(/size\\?"?\s*:\s*\\?"([^"\\]{1,24})/) || [])[1] || '';
    var mTitle = (rest.match(/title\\?"?\s*:\s*\\?"([^"\\]{1,300})/) || [])[1] || '';
    if (!items.some(function (x) { return x.hash === m[1].toUpperCase(); })) {
      items.push({ hash: m[1].toUpperCase(), magnet: magnetUri, size: size, title: mTitle });
    }
  }
  return items;
}

function decodeEscapes(s) {
  return String(s)
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/')
    .replace(/\\u003[fd]/gi, '');
}

// 磁力详情: 展示完整磁力串供复制使用
function buildMagnetDetail(slug, link, hash, html) {
  var magnets = extractMagnets(html);
  var mg = magnets.filter(function (x) { return x.hash === hash.toUpperCase(); })[0];
  if (!mg) {
    // 未匹配到指定哈希时返回第一条兜底
    mg = magnets[0];
  }
  if (!mg) throw new Error('未找到磁力信息: ' + hash);

  var lines = [mg.magnet];
  if (mg.title) lines.push('原名: ' + mg.title);
  if (mg.size) lines.push('大小: ' + mg.size);

  return {
    id: link,
    type: 'url',
    link: link,
    title: '磁力 ' + codeFromSlug(slug) + (mg.size ? ' · ' + mg.size : ''),
    description: lines.join('\n\n')
  };
}

// 尝试 client-state -> stream 接口（需站点未对该请求加防护才能成功）
async function tryGetVideoUrl(code) {
  try {
    var cs = await Widget.http.get(BASE + '/api/movies/' + code + '/client-state', { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' } });
    var token = cs.data && cs.data.data && cs.data.data.viewToken;
    if (!token) return null;
    var r = await Widget.http.get(BASE + '/api/movies/' + code + '/stream?token=' + encodeURIComponent(token), { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' } });
    var body = r.data;
    var text = typeof body === 'string' ? body : JSON.stringify(body);
    var m = /https?:\\?\/\\?\/[^"'\s\\]+\.(?:mp4|m3u8)[^"'\s\\]*/.exec(text);
    return m ? m[0].replace(/\\\//g, '/') : null;
  } catch (e) {
    console.log('stream 接口不可用（站点有防护）:', e.message);
    return null;
  }
}

// ---------- 账号登录（模块设置页操作） ----------
// 说明: getav 的登录接口 POST /api/auth/login 只接受 Origin 为站点自身的
// 请求（外部网页会被 403 拒绝），但原生 HTTP 请求可自定义 Origin 头通过
// 校验，因此模块可以像 javdb 助手页方案一样直接登录，无需部署中转页。
// 站点登录表单的 Turnstile 人机验证仅在浏览器表单层面，接口探测未强制。

function findHeader(headers, name) {
  if (!headers) return null;
  var lower = String(name).toLowerCase();
  for (var k in headers) {
    if (String(k).toLowerCase() === lower) return headers[k];
  }
  return null;
}

async function loginAccount(params) {
  var email = String((params && params.email) || '').trim();
  var password = String((params && params.password) || '').trim();
  if (!email || !password) {
    return { message: '请先在模块全局参数中填写「登录邮箱」和「登录密码」' };
  }

  var r;
  try {
    r = await Widget.http.post(BASE + '/api/auth/login',
      { email: email, password: password },
      {
        headers: {
          'Content-Type': 'application/json',
          'Origin': 'https://getav.co',
          'Referer': BASE + '/zh/login',
          'Accept': 'application/json',
          'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
        }
      });
  } catch (e) {
    var msg = String((e && e.message) || e);
    if (msg.indexOf('401') >= 0) {
      return { message: '登录失败：邮箱或密码错误' };
    }
    if (msg.indexOf('403') >= 0) {
      return { message: '登录失败：请求来源校验未通过（站点可能已调整防护）' };
    }
    if (msg.indexOf('429') >= 0) {
      return { message: '登录失败：请求过于频繁，请稍后再试' };
    }
    return { message: '登录请求失败：' + msg };
  }

  var body = r.data || {};
  var ok = body.success !== false;
  if (!ok) {
    return { message: '登录失败：' + (body.error || '未知错误') };
  }

  // 会话凭据: 优先响应体里的 token（data.token / data.sessionToken），否则取 Set-Cookie
  var data = body.data || body;
  var token = data.token || data.sessionToken || data.accessToken || '';
  var cookie = findHeader(r.headers, 'set-cookie') || '';
  if (Array.isArray(cookie)) cookie = cookie.join('; ');

  if (token) {
    Widget.storage.set('getavSession', { type: 'bearer', value: String(token) });
    return { message: '登录成功（Token 已保存）', refresh: true };
  }
  if (cookie) {
    Widget.storage.set('getavSession', { type: 'cookie', value: String(cookie) });
    return { message: '登录成功（会话 Cookie 已保存）', refresh: true };
  }
  return { message: '登录接口已响应，但未返回可用的会话凭据（响应结构: ' + JSON.stringify(body).slice(0, 120) + '）' };
}

function logoutAccount() {
  Widget.storage.remove('getavSession');
  return { message: '已退出登录并清除会话', refresh: true };
}

// ========================= 光鸭云盘磁力转存（移植自 javdb 模块） =========================
// 与 javdb 模块保持一致的参数名与流程:
//   guangya_token (gy.- 开头的 refresh_token) / guangya_parent_id (可选目标目录)
//   点击相似作品栏的磁力条目 -> loadDetail('gy:<hash>') -> 解析磁力文件 -> 过滤 -> create_task 转存

var GUANGYA_ACCOUNT_URL = "https://account.guangyapan.com";
var GUANGYA_API_BASE = "https://api.guangyapan.com";
var GUANGYA_SITE = "https://www.guangyapan.com";
var GUANGYA_CLIENT_ID = "aMe-8VSlkrbQXpUR";
var GUANGYA_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
var GY_MAGNET_LINK_PREFIX = "gy:";
var GY_MAGNET_STORE_PREFIX = "getav.magnet.v1.";
var GY_ACCESS_STORE = "getav.guangya.access.v1";
var GY_DID_STORE = "getav.guangya.did.v1";
var GY_TOKEN_ALIASES = ["guangya_token", "GUANGYA_REFRESH_TOKEN", "guangya_refresh_token", "guangyaRefreshToken"];
var GY_PARENT_ALIASES = ["guangya_parent_id", "GUANGYA_PARENT_ID", "guangyaParentId"];
var _gyTokenRefreshInflight = null;
var _gyAutoIndex = 10000;
var GY_VIDEO_EXTS = {
  mp4: 1, mkv: 1, avi: 1, wmv: 1, mov: 1, m4v: 1, ts: 1, flv: 1, rmvb: 1, webm: 1, "3gp": 1
};
var GY_DEFAULT_BLOCK_PATTERNS = [
  "广告|推广|宣传|加群|更多资源|最新地址|影视大站|草榴|91porn|91\\.tv|1024\\.org|1024la|直播|社[區区]|情[報报]|信誉|uu美少女",
  "(?:^|[/\\\\_.\\-\\s])(?:sample|preview|trailer|预告|预览|样片|精彩花絮)(?:[/\\\\_.\\-\\s]|\\.|$)",
  "\\.(txt|url|nfo|htm|html|jpg|jpeg|png|gif|exe|apk|torrent)$"
];

/* ---------- 基础存储与工具 ---------- */

function gySafeText(value) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
}

function gyNormalizeStoreValue(val) {
  if (val === undefined || val === null) return "";
  if (typeof val === "string") return val.trim();
  if (typeof val === "number" || typeof val === "boolean") return String(val).trim();
  if (typeof val === "object") {
    if (typeof val.value === "string" && val.value.trim()) return val.value.trim();
    if (typeof val.token === "string" && val.token.trim()) return val.token.trim();
    if (typeof val.refresh_token === "string" && val.refresh_token.trim()) return val.refresh_token.trim();
    if (typeof val.access_token === "string" && val.access_token.trim()) return val.access_token.trim();
    if (typeof val.then === "function") return "";
  }
  return "";
}

function gyIsPromiseLike(val) {
  return !!(val && typeof val === "object" && typeof val.then === "function");
}

async function gyUnwrapStoreValue(val) {
  if (gyIsPromiseLike(val)) {
    try { val = await val; } catch (e) { return ""; }
  }
  return gyNormalizeStoreValue(val);
}

function gyScanRefreshToken(text) {
  var m = String(text || "").match(/gy\.[A-Za-z0-9_\-\.~+/=]{8,}/);
  return m ? m[0] : "";
}

function gyNormalizeToken(raw) {
  var token = gyNormalizeStoreValue(raw);
  if (!token) return "";
  var scanned = gyScanRefreshToken(token);
  return scanned || token;
}

function gySharedCacheParts(key) {
  var prefix = "shared.params.";
  return String(key).indexOf(prefix) === 0 ? ["shared.params", key.slice(prefix.length)] : null;
}

function gySharedCacheGet(key) {
  var p = gySharedCacheParts(key);
  if (!p) return undefined;
  try {
    if (Widget.sharedCache && typeof Widget.sharedCache.get === "function") {
      var v = Widget.sharedCache.get(p[0], p[1]);
      if (v !== null && v !== undefined && v !== "") return v;
    }
  } catch (e) {}
  return undefined;
}

function gySharedCacheSet(key, value) {
  var p = gySharedCacheParts(key);
  if (!p) return;
  try {
    if (Widget.sharedCache && typeof Widget.sharedCache.set === "function") {
      Widget.sharedCache.set(p[0], p[1], value);
    }
  } catch (e) {}
}

function gyReadStore(key) {
  var sc = gySharedCacheGet(key);
  if (sc !== undefined) return gyNormalizeStoreValue(sc);
  try {
    return gyNormalizeStoreValue(Widget.storage.get(key));
  } catch (e) {
    return "";
  }
}

async function gyReadStoreAsync(key) {
  var sc = gySharedCacheGet(key);
  if (sc !== undefined) return gyNormalizeStoreValue(sc);
  try {
    return await gyUnwrapStoreValue(Widget.storage.get(key));
  } catch (e) {
    return "";
  }
}

async function gyReadStorageRawAsync(key) {
  try {
    var val = Widget.storage.get(key);
    if (gyIsPromiseLike(val)) val = await val;
    return val;
  } catch (e) {
    return null;
  }
}

function gyWriteStore(key, value) {
  gySharedCacheSet(key, value);
  try {
    Widget.storage.set(key, value);
  } catch (e) {}
}

async function gyWriteStoreAsync(key, value) {
  gySharedCacheSet(key, value);
  try {
    var ret = Widget.storage.set(key, value);
    if (gyIsPromiseLike(ret)) await ret;
  } catch (e) {}
}

// 全局参数只在列表/搜索调用的 params 里出现，loadDetail 收不到；
// 在列表调用时把 token / 目录 ID 落到本模块存储，供磁力转存时读取
function cacheGuangyaParamsFromList(params) {
  params = params || {};
  var token = gyNormalizeToken((function () {
    for (var i = 0; i < GY_TOKEN_ALIASES.length; i++) {
      if (params[GY_TOKEN_ALIASES[i]]) return params[GY_TOKEN_ALIASES[i]];
    }
    return "";
  })());
  if (token) {
    gyWriteStore("guangya_token", token);
    // 与 javdb 模块共用 shared.params 命名空间，两边可互读对方持久化的最新 token
    gyWriteStore("shared.params.guangya_token", token);
  }
  var parentId = (function () {
    for (var i = 0; i < GY_PARENT_ALIASES.length; i++) {
      if (params[GY_PARENT_ALIASES[i]]) return gySafeText(params[GY_PARENT_ALIASES[i]]);
    }
    return "";
  })();
  if (parentId) {
    gyWriteStore("guangya_parent_id", parentId);
    gyWriteStore("shared.params.guangya_parent_id", parentId);
  }
}

async function resolveGuangyaTokenAsync(params) {
  params = params || {};
  for (var i = 0; i < GY_TOKEN_ALIASES.length; i++) {
    var fromParams = gyNormalizeToken(params[GY_TOKEN_ALIASES[i]]);
    if (fromParams) return fromParams;
  }
  var keys = ["guangya_token", "guangya_refresh_token", "gy_refresh_token", "shared.params.guangya_token", "getav.global.guangya_token"];
  for (var k = 0; k < keys.length; k++) {
    var fromStore = gyNormalizeToken(await gyReadStoreAsync(keys[k]));
    if (fromStore) return fromStore;
  }
  // 最后兜底: 扫描本模块存储的所有键值（只接受 gy. 开头的 refresh_token 形态）
  try {
    var all = Widget.storage.keys();
    for (var j = 0; j < all.length; j++) {
      var raw = await gyReadStorageRawAsync(all[j]);
      var found = gyScanRefreshToken(typeof raw === "string" ? raw : JSON.stringify(raw));
      if (found) return found;
    }
  } catch (e) {}
  return "";
}

/* ---------- 设备号与访问令牌 ---------- */

function gyRandomHex(len) {
  var out = "";
  for (var i = 0; i < len; i++) out += ((Math.random() * 16) | 0).toString(16);
  return out;
}

async function ensureGuangyaDeviceId() {
  var id = String((await gyReadStoreAsync(GY_DID_STORE)) || "").trim().toLowerCase();
  if (id) return id;
  id = gyRandomHex(16);
  await gyWriteStoreAsync(GY_DID_STORE, id);
  return id;
}

async function gyReadSessionAsync() {
  try {
    var raw = await gyReadStorageRawAsync(GY_ACCESS_STORE);
    if (!raw) raw = await gyReadStoreAsync(GY_ACCESS_STORE);
    if (!raw) return null;
    var entry = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!entry || typeof entry !== "object" || gyIsPromiseLike(entry)) return null;
    return {
      refreshToken: gyNormalizeToken(entry.refreshToken),
      sourceRefreshToken: gyNormalizeToken(entry.sourceRefreshToken),
      accessToken: String(entry.accessToken || "").trim(),
      expiresAt: Number(entry.expiresAt || 0)
    };
  } catch (e) {
    return null;
  }
}

async function gyWriteSessionAsync(session) {
  session = session || {};
  await gyWriteStoreAsync(GY_ACCESS_STORE, JSON.stringify({
    refreshToken: gyNormalizeToken(session.refreshToken),
    sourceRefreshToken: gyNormalizeToken(session.sourceRefreshToken || session.refreshToken),
    accessToken: String(session.accessToken || "").trim(),
    expiresAt: Number(session.expiresAt || 0)
  }));
}

function gyAccountHeaders(did) {
  return {
    accept: "*/*",
    "content-type": "application/json",
    origin: GUANGYA_SITE,
    referer: GUANGYA_SITE + "/",
    "user-agent": GUANGYA_UA,
    "x-client-id": GUANGYA_CLIENT_ID,
    "x-client-version": "0.0.1",
    "x-device-id": did,
    "x-device-model": "iphone%2F18.0",
    "x-device-name": "iPhone",
    "x-device-sign": "wdi10." + did + gyRandomHex(32),
    "x-net-work-type": "NONE",
    "x-os-version": "iPhone OS 18.0",
    "x-platform-version": "1",
    "x-protocol-version": "301",
    "x-provider-name": "NONE",
    "x-sdk-version": "9.0.2",
    "x-action": "401"
  };
}

function gyApiHeaders(token, did) {
  return {
    accept: "application/json, text/plain, */*",
    authorization: "Bearer " + token,
    "content-type": "application/json",
    Did: did,
    did: did,
    Dt: "4",
    dt: "4",
    origin: GUANGYA_SITE,
    referer: GUANGYA_SITE + "/",
    "user-agent": GUANGYA_UA
  };
}

function gyExtractHttpStatus(item) {
  if (!item || typeof item !== "object") return 0;
  return Number(item.status || item.statusCode || item.status_code || 0) || 0;
}

function gyIsHttpStatus400(err) {
  return /(?:\b400\b|status code was unacceptable)/i.test(String((err && err.message) || err || ""));
}

function gyParseHttpPayload(resp) {
  if (!resp) return null;
  var data = resp.data;
  if (data === undefined || data === null) {
    if (resp.body === undefined || resp.body === null) return null;
    data = resp.body;
  }
  if (typeof data === "string") {
    var text = data.trim();
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return text; }
  }
  return data;
}

function gyApiErrorText(data, status) {
  if (!data) return "HTTP " + status;
  if (typeof data === "string" && data.trim()) return data.trim().slice(0, 240);
  return (
    gySafeText(data.msg || data.message || data.error_description || data.error || data.detail) ||
    "HTTP " + status
  );
}

function gyIsRotatedTokenError(err, data) {
  var text = String((err && err.message) || err || "");
  if (data && typeof data === "object") {
    text += " " + String(data.error || "") + " " + String(data.error_description || data.msg || "");
  }
  return /invalid_grant|refreshed by other|invalid_token|expired/i.test(text);
}

function gyAuthErrorText(err, data, status) {
  var msg = String((err && err.message) || "");
  if (gyIsRotatedTokenError(err, data) || Number(status) === 400 || /\bHTTP\s*400\b/i.test(msg)) {
    return "光鸭 refresh_token 已失效（每次换票都会作废旧 token）。请到 www.guangyapan.com 登录后重新复制最新 refresh_token";
  }
  return msg || gyApiErrorText(data, status) || "刷新光鸭 token 失败";
}

async function gyHttpPost(url, headers, bodyObj, timeoutMs) {
  var body = bodyObj || {};
  var resp;
  try {
    resp = await Widget.http.post(url, body, { headers: headers, allow_redirects: true });
  } catch (error) {
    // Rex 引擎对 4xx 抛异常且拿不到响应体，交给上层按错误信息处理
    throw error;
  }
  var status = gyExtractHttpStatus(resp);
  var data = gyParseHttpPayload(resp);
  if (status >= 400) {
    throw new Error(gyApiErrorText(data, status));
  }
  return data;
}

async function ensureGuangyaAccessToken(refreshToken, did) {
  refreshToken = gyNormalizeToken(refreshToken);
  if (!refreshToken) throw new Error("未配置光鸭 refresh_token");
  if (_gyTokenRefreshInflight) return _gyTokenRefreshInflight;

  _gyTokenRefreshInflight = (async function () {
    try {
      var session = await gyReadSessionAsync();
      var live = gyNormalizeToken(refreshToken);
      if (session && session.refreshToken) {
        // refresh_token 是一次性的: 界面值与已轮换值不同时, 以缓存里最新的为准
        if (refreshToken !== session.refreshToken && refreshToken !== session.sourceRefreshToken) {
          live = refreshToken;
        } else {
          live = session.refreshToken;
        }
      }
      var accessValid =
        session &&
        session.accessToken &&
        Number(session.expiresAt || 0) > Date.now() + 60000 &&
        (session.refreshToken === live || session.sourceRefreshToken === refreshToken);
      if (accessValid) return session.accessToken;

      var data = await gyHttpPost(
        GUANGYA_ACCOUNT_URL + "/v1/auth/token",
        gyAccountHeaders(did),
        { client_id: GUANGYA_CLIENT_ID, grant_type: "refresh_token", refresh_token: live },
        25000
      );
      if (!data || !data.access_token) {
        throw new Error(gyAuthErrorText(null, data, 0));
      }
      var newRefresh = gyNormalizeToken(data.refresh_token) || live;
      var source =
        session && session.sourceRefreshToken && live === session.refreshToken
          ? session.sourceRefreshToken
          : refreshToken;
      await gyWriteSessionAsync({
        refreshToken: newRefresh,
        sourceRefreshToken: source,
        accessToken: data.access_token,
        expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000
      });
      await gyWriteStoreAsync("guangya_token", newRefresh);
      await gyWriteStoreAsync("shared.params.guangya_token", newRefresh);
      return data.access_token;
    } catch (err) {
      throw new Error(gyAuthErrorText(err, null, 0));
    } finally {
      _gyTokenRefreshInflight = null;
    }
  })();

  return _gyTokenRefreshInflight;
}

/* ---------- 磁力缓存 ---------- */

function gyMagnetStoreKey(hash) {
  return GY_MAGNET_STORE_PREFIX + String(hash || "").trim().toLowerCase();
}

async function gyCacheMagnet(hash, data) {
  hash = String(hash || "").trim().toLowerCase();
  if (!hash) return;
  var payload = data || {};
  payload.savedAt = Date.now();
  await gyWriteStoreAsync(gyMagnetStoreKey(hash), JSON.stringify(payload));
}

async function gyLoadMagnetEntry(hash) {
  hash = String(hash || "").trim().toLowerCase();
  if (!hash) return null;
  try {
    var raw = await gyReadStorageRawAsync(gyMagnetStoreKey(hash));
    if (!raw) return null;
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch (e) {
    return null;
  }
}

/* ---------- 解析磁力文件与过滤 ---------- */

function gyToNumber(v) {
  var n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function gyPickName(values) {
  for (var i = 0; i < values.length; i++) {
    var s = String(values[i] || "").trim();
    if (s) return s;
  }
  return "";
}

function gyNormalizeResolvedEntry(obj, fallbackIndex) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  var indexRaw =
    obj.fileIndex != null ? obj.fileIndex :
    obj.file_index != null ? obj.file_index :
    obj.index != null ? obj.index :
    obj.idx != null ? obj.idx :
    obj.fileNo != null ? obj.fileNo :
    obj.file_no != null ? obj.file_no :
    obj.seq != null ? obj.seq : null;
  var index = gyToNumber(indexRaw);
  var finalIndex = index != null && index >= 0 ? index : fallbackIndex != null ? fallbackIndex : _gyAutoIndex++;
  var name = gyPickName([
    obj.name, obj.fileName, obj.file_name, obj.filename, obj.path,
    obj.filePath, obj.file_path, obj.fullPath, obj.full_path,
    obj.relativePath, obj.relative_path, obj.resName, obj.resourceName,
    obj.title, obj.label, obj.displayName
  ]);
  var size = gyToNumber(
    obj.fileSize != null ? obj.fileSize :
    obj.file_size != null ? obj.file_size :
    obj.filesize != null ? obj.filesize :
    obj.size != null ? obj.size :
    obj.length != null ? obj.length : obj.bytes
  );
  return { index: finalIndex, name: name, size: size == null ? 0 : size, raw: obj };
}

function gyDedupeResolvedEntries(entries) {
  var seen = {};
  return (entries || [])
    .filter(function (item) {
      if (!item) return false;
      if (item.index >= 10000) return true;
      if (seen[item.index]) return false;
      seen[item.index] = true;
      return true;
    })
    .sort(function (a, b) {
      return Number(a.index || 0) - Number(b.index || 0);
    });
}

function gyExtractBtSubfiles(payload) {
  var data = payload && payload.data;
  var bt = data && data.btResInfo;
  var subs = bt && bt.subfiles;
  if (!Array.isArray(subs) || !subs.length) return null;
  var entries = [];
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i] || {};
    var idx = gyToNumber(
      s.fileIndex != null ? s.fileIndex : s.file_index != null ? s.file_index : s.index != null ? s.index : i
    );
    if (idx == null || idx < 0) idx = i;
    var name = gyPickName([s.fileName, s.file_name, s.name, s.path, s.title]);
    var size = gyToNumber(s.fileSize != null ? s.fileSize : s.file_size != null ? s.file_size : s.size);
    entries.push({ index: idx, name: name, size: size == null ? 0 : size, raw: s });
  }
  entries = gyDedupeResolvedEntries(entries);
  return entries.length ? entries : null;
}

function gyIsValidFileIndex(idx) {
  var n = Number(idx);
  return Number.isFinite(n) && n >= 0 && n < 10000;
}

function gySanitizeFileIndexes(indexes) {
  if (!indexes || !indexes.length) return null;
  var out = [];
  var seen = {};
  for (var i = 0; i < indexes.length; i++) {
    var n = Number(indexes[i]);
    if (!gyIsValidFileIndex(n) || seen[n]) continue;
    seen[n] = true;
    out.push(n);
  }
  return out.length ? out : null;
}

function gyExtractResolvedEntries(payload) {
  _gyAutoIndex = 10000;
  var btEntries = gyExtractBtSubfiles(payload);
  if (btEntries && btEntries.length) return btEntries;

  var data = payload && payload.data;
  var directList =
    (data &&
      (data.list || data.files || data.fileList || data.resList || data.items ||
        data.fileInfos || data.file_list || data.file_list_info || data.result || data.details)) ||
    null;
  if (Array.isArray(directList) && directList.length) {
    var entries = [];
    for (var i = 0; i < directList.length; i++) {
      var entry = gyNormalizeResolvedEntry(directList[i], i);
      if (entry) entries.push(entry);
    }
    entries = gyDedupeResolvedEntries(entries);
    if (entries.length) return entries;
  }
  var total = gyToNumber(
    (data && (data.fileCount || data.file_count || data.totalCount || data.total_count || data.count || data.total)) ||
      null
  );
  if (total != null && total > 0) {
    var out = [];
    for (var t = 0; t < total; t++) out.push({ index: t, name: "", size: 0, raw: null });
    return out;
  }
  return [];
}

function gyParseRegexSource(raw) {
  var s = String(raw || "").trim();
  if (!s) return null;
  if (s.charAt(0) === "/") {
    var last = s.lastIndexOf("/");
    if (last > 0) {
      try { return new RegExp(s.slice(1, last), s.slice(last + 1) || "i"); } catch (e) {}
    }
  }
  try { return new RegExp(s, "i"); } catch (e2) { return null; }
}

function gyParseBlockPatterns(cfg) {
  var raw = String((cfg && cfg.magnet_block_patterns) || "").trim();
  var sources = raw
    ? raw.split(/[;|]/).map(function (s) { return String(s || "").trim(); }).filter(Boolean)
    : GY_DEFAULT_BLOCK_PATTERNS.slice();
  var patterns = [];
  for (var i = 0; i < sources.length; i++) {
    var re = gyParseRegexSource(sources[i]);
    if (re) patterns.push(re);
  }
  return patterns;
}

function gyBasename(name) {
  var s = String(name || "").replace(/\\/g, "/");
  var idx = s.lastIndexOf("/");
  return idx >= 0 ? s.slice(idx + 1) : s;
}

function gyIsVideoFileName(name) {
  var base = gyBasename(name);
  var parts = base.split(".");
  if (parts.length < 2) return false;
  return !!GY_VIDEO_EXTS[parts.pop().toLowerCase()];
}

function gyIsObviousJunk(name) {
  return /\.(txt|url|nfo|htm|html|jpg|jpeg|png|gif|exe|apk|torrent|srt|ass)$/i.test(gyBasename(name));
}

function gyIsLikelyVideo(entry) {
  if (gyIsVideoFileName(entry.name)) return true;
  if (Number(entry.size || 0) >= 50 * 1024 * 1024) return true;
  var raw = entry.raw;
  if (raw) {
    var t = raw.resType != null ? raw.resType : raw.fileType;
    if (t === 1 || t === "1" || String(raw.type || "").toLowerCase() === "video") return true;
  }
  return false;
}

function gyMaxVideoSize(entries) {
  var max = 0;
  for (var i = 0; i < entries.length; i++) {
    if (!gyIsLikelyVideo(entries[i])) continue;
    max = Math.max(max, Number(entries[i].size || 0));
  }
  return max;
}

function gyIsMultiPartName(name) {
  var n = String(name || "").toLowerCase();
  return (
    /(?:^|[\._\-])p(?:art)?[\._-]?\d+(?:[\._\-]|$)/.test(n) ||
    /(?:^|[\._\-])cd[\._-]?\d+(?:[\._\-]|$)/.test(n) ||
    /(?:^|[\._\-])disc[\._-]?\d+(?:[\._\-]|$)/.test(n) ||
    /(?:^|[\._\-])vol[\._-]?\d+(?:[\._\-]|$)/.test(n) ||
    /分段|第[\d一二三四五六七八九十]+[部分集段]/.test(n)
  );
}

function gyShouldBlock(entry, patterns, minVideoMb, videoOnly, maxVideoSize) {
  var name = String(entry.name || "");
  if (gyIsObviousJunk(name)) return { blocked: true, reason: "junk" };
  for (var i = 0; i < patterns.length; i++) {
    if (patterns[i].test(name)) return { blocked: true, reason: "pattern" };
  }
  if (videoOnly && name && !gyIsLikelyVideo(entry)) return { blocked: true, reason: "non-video" };
  var size = Number(entry.size || 0);
  var isVideo = gyIsLikelyVideo(entry);
  if (isVideo && size > 0 && maxVideoSize > 0 && size < maxVideoSize * 0.12 && !gyIsMultiPartName(name)) {
    return { blocked: true, reason: "small-video" };
  }
  if (
    minVideoMb > 0 &&
    isVideo &&
    size > 0 &&
    maxVideoSize > 0 &&
    size < minVideoMb * 1024 * 1024 &&
    size < maxVideoSize * 0.35
  ) {
    return { blocked: true, reason: "size" };
  }
  return { blocked: false, reason: "" };
}

function gyPruneDominantVideo(kept, blocked) {
  if (kept.length <= 1) return { kept: kept, blocked: blocked };
  var videos = kept.filter(gyIsLikelyVideo);
  if (videos.length <= 1) return { kept: kept, blocked: blocked };
  var hasMultipart = videos.some(function (e) { return gyIsMultiPartName(e.name); });
  var maxSize = Math.max.apply(null, videos.map(function (e) { return Number(e.size || 0); }));
  var floor = hasMultipart ? maxSize * 0.45 : maxSize * 0.3;
  var survivors = kept.filter(function (e) {
    if (!gyIsLikelyVideo(e)) return true;
    return gyIsMultiPartName(e.name) || Number(e.size || 0) >= floor;
  });
  if (survivors.length >= kept.length) return { kept: kept, blocked: blocked };
  var survivorMap = {};
  survivors.forEach(function (e) { survivorMap[e.index] = 1; });
  var newBlocked = blocked.slice();
  kept.forEach(function (e) {
    if (!survivorMap[e.index]) newBlocked.push({ entry: e, reason: "pruned" });
  });
  return { kept: survivors, blocked: newBlocked };
}

function gyPickVideoFallback(entries, patterns) {
  var candidates = [];
  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i];
    var name = String(entry.name || "");
    if (gyIsObviousJunk(name)) continue;
    var hit = false;
    for (var p = 0; p < patterns.length; p++) {
      if (patterns[p].test(name)) { hit = true; break; }
    }
    if (hit) continue;
    candidates.push(entry);
  }
  if (!candidates.length) candidates = entries.filter(gyIsLikelyVideo);
  if (!candidates.length) candidates = entries.slice();
  candidates.sort(function (a, b) { return Number(b.size || 0) - Number(a.size || 0); });
  return candidates[0] || null;
}

function gyFilterResolvedFiles(entries, cfg) {
  var patterns = gyParseBlockPatterns(cfg);
  var minVideoMb = Number(cfg.magnet_min_video_mb || 0);
  if (!Number.isFinite(minVideoMb) || minVideoMb < 0) minVideoMb = 0;
  var videoOnly = String(cfg.magnet_video_only || "1") !== "0";
  var maxVideoSize = gyMaxVideoSize(entries);
  var kept = [];
  var blocked = [];
  for (var i = 0; i < entries.length; i++) {
    var verdict = gyShouldBlock(entries[i], patterns, minVideoMb, videoOnly, maxVideoSize);
    if (verdict.blocked) blocked.push({ entry: entries[i], reason: verdict.reason });
    else kept.push(entries[i]);
  }
  if (!kept.length && entries.length) {
    var fallback = gyPickVideoFallback(entries, patterns);
    if (fallback) {
      kept = [fallback];
      blocked = entries
        .filter(function (e) { return e.index !== fallback.index; })
        .map(function (e) { return { entry: e, reason: "fallback" }; });
    }
  }
  return gyPruneDominantVideo(kept, blocked);
}

function gyFormatEntryPreview(entries, limit) {
  var max = limit || 8;
  var lines = [];
  for (var i = 0; i < entries.length && i < max; i++) {
    lines.push(entries[i].name || "#" + entries[i].index);
  }
  if (entries.length > max) lines.push("… 另有 " + (entries.length - max) + " 个");
  return lines.join("\n");
}

function gyFormatBlockedPreview(blocked, limit) {
  var max = limit || 6;
  var lines = [];
  for (var i = 0; i < blocked.length && i < max; i++) {
    var item = blocked[i];
    var tag =
      item.reason === "size" ? " (过小)" :
      item.reason === "small-video" ? " (小广告)" :
      item.reason === "pruned" ? " (冗余)" :
      item.reason === "non-video" ? " (非视频)" :
      item.reason === "pattern" ? " (规则)" :
      item.reason === "junk" ? " (junk)" : "";
    lines.push((item.entry.name || "#" + item.entry.index) + tag);
  }
  if (blocked.length > max) lines.push("… 另有 " + (blocked.length - max) + " 个");
  return lines.join("\n");
}

function gySanitizeTaskName(name) {
  name = gySafeText(name)
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  if (!name || name === "." || name === "..") return "";
  if (name.length > 180) name = name.slice(0, 180);
  return name;
}

function gySanitizeParentId(parentId) {
  parentId = gySafeText(parentId);
  if (!parentId) return "";
  if (!/^[0-9a-zA-Z_-]{4,64}$/.test(parentId)) return "";
  return parentId;
}

/* ---------- 转存主流程 ---------- */

async function gyGuangyaResolveResource(accessToken, did, magnet) {
  return gyHttpPost(
    GUANGYA_API_BASE + "/nd.bizcloudcollection.s/v1/resolve_res",
    gyApiHeaders(accessToken, did),
    { url: magnet },
    45000
  );
}

function gyIsGuangyaTaskOk(task) {
  if (!task) return false;
  var msg = String(task.msg || "").toLowerCase();
  if (msg === "success" || msg === "") return true;
  if (task.code === 0) return true;
  return !!task.data;
}

function gyResolvedTaskUrl(resolved, magnet) {
  var data = resolved && resolved.data;
  var url = gySafeText(data && data.url);
  return url || magnet;
}

function gyResolvedTaskName(resolved, magnet) {
  var data = resolved && resolved.data;
  var btName = gySafeText(data && data.btResInfo && data.btResInfo.fileName);
  if (btName) return btName;
  var dnMatch = String(magnet || "").match(/(?:^|[?&])dn=([^&]+)/i);
  if (dnMatch) {
    try { return gySafeText(decodeURIComponent(String(dnMatch[1]).replace(/\+/g, " "))); } catch (e) {}
  }
  return "offline";
}

async function gyGuangyaCreateTask(accessToken, did, taskInput) {
  taskInput = taskInput || {};
  var body = {
    url: String(taskInput.url || "").trim(),
    parentId: gySanitizeParentId(taskInput.parentId)
  };
  var newName = gySanitizeTaskName(taskInput.newName);
  if (newName) body.newName = newName;
  var indexes = gySanitizeFileIndexes(taskInput.fileIndexes);
  if (indexes && indexes.length) body.fileIndexes = indexes;
  return gyHttpPost(
    GUANGYA_API_BASE + "/nd.bizcloudcollection.s/v1/create_task",
    gyApiHeaders(accessToken, did),
    body,
    30000
  );
}

async function gySubmitMagnetTask(accessToken, did, magnet, cfg, filtered, resolved) {
  var magnetUrl = String(magnet || "").trim();
  var resolvedUrl = gyResolvedTaskUrl(resolved, magnetUrl);
  var taskName = gyResolvedTaskName(resolved, magnetUrl);
  var parentId = gySanitizeParentId(cfg.guangya_parent_id);
  var indexes = gySanitizeFileIndexes(
    filtered.kept.map(function (e) {
      return e.index;
    })
  );
  var attempts = [
    { url: resolvedUrl, parentId: parentId, newName: taskName, fileIndexes: indexes, label: "filtered" },
    { url: resolvedUrl, parentId: parentId, newName: taskName, fileIndexes: null, label: "no-indexes" },
    { url: magnetUrl, parentId: parentId, newName: taskName, fileIndexes: null, label: "raw-magnet" },
    { url: resolvedUrl, parentId: "", newName: taskName, fileIndexes: null, label: "root-dir" },
    { url: magnetUrl, parentId: "", newName: "", fileIndexes: null, label: "minimal" }
  ];
  var lastErr = null;
  for (var i = 0; i < attempts.length; i++) {
    try {
      var task = await gyGuangyaCreateTask(accessToken, did, attempts[i]);
      if (gyIsGuangyaTaskOk(task)) return { task: task, attempt: attempts[i].label };
      lastErr = new Error(gyApiErrorText(task, 0) || "光鸭 create_task 失败");
    } catch (err) {
      lastErr = err;
      if (!gyIsHttpStatus400(err)) throw err;
    }
  }
  throw lastErr || new Error("光鸭 create_task 失败");
}

async function gySaveMagnet(magnet, cfg) {
  var did = await ensureGuangyaDeviceId();
  var accessToken;
  try {
    accessToken = await ensureGuangyaAccessToken(cfg.guangya_token, did);
  } catch (err) {
    throw new Error("换票失败: " + String((err && err.message) || err || "未知错误"));
  }
  var resolved = null;
  var entries = [];
  try {
    resolved = await gyGuangyaResolveResource(accessToken, did, magnet);
    entries = gyExtractResolvedEntries(resolved);
  } catch (err) {
    if (!gyIsHttpStatus400(err)) throw new Error("解析磁力失败: " + String((err && err.message) || err));
  }
  var filtered = { kept: [], blocked: [] };
  if (entries.length) {
    filtered =
      String(cfg.magnet_filter || "1") !== "0"
        ? gyFilterResolvedFiles(entries, cfg)
        : { kept: entries, blocked: [] };
    if (!filtered.kept.length) throw new Error("过滤后没有可转存文件");
  }
  var submitted;
  try {
    submitted = await gySubmitMagnetTask(accessToken, did, magnet, cfg, filtered, resolved);
  } catch (err) {
    throw new Error("提交任务失败: " + String((err && err.message) || err));
  }
  return {
    ok: true,
    keptCount: filtered.kept.length,
    blockedCount: filtered.blocked.length,
    keptPreview: gyFormatEntryPreview(filtered.kept),
    blockedPreview: filtered.blocked.length ? gyFormatBlockedPreview(filtered.blocked) : "",
    task: submitted.task,
    attempt: submitted.attempt
  };
}

// 光鸭 token 不做模块入参：与 javdb 相同的发现式读取——
//   优先 sharedCache('shared.params') 共享缓存（javdb 转存后自动轮换回写），
//   其次本模块存储（轮换副本），最后全库扫描 gy. 形态
async function gyGetConfig() {
  var token = await resolveGuangyaTokenAsync({});
  var parentId = (await gyReadStoreAsync("shared.params.guangya_parent_id")) || gyReadStore("guangya_parent_id");
  return {
    guangya_token: token,
    guangya_parent_id: parentId,
    magnet_filter: gyReadStore("magnet_filter") || "1",
    magnet_video_only: gyReadStore("magnet_video_only") || "1",
    magnet_min_video_mb: gyReadStore("magnet_min_video_mb") || "0",
    magnet_block_patterns: gyReadStore("magnet_block_patterns") || ""
  };
}

// 磁力条目点击入口: loadDetail('gy:<hash>')
async function handleGuangyaMagnetSave(hash) {
  hash = String(hash || "").trim().toLowerCase();
  var entry = await gyLoadMagnetEntry(hash);
  var link = GY_MAGNET_LINK_PREFIX + hash;
  if (!entry || !entry.magnet) {
    return {
      id: hash,
      type: "url",
      title: "转存失败",
      description: "找不到磁力缓存，请返回影片详情页重新加载后再试",
      link: link
    };
  }
  var cfg = await gyGetConfig();
  if (!cfg.guangya_token) {
    return {
      id: hash,
      type: "url",
      title: "未配置光鸭",
      description: "未在共享缓存中发现光鸭 refresh_token。请先在 javdb 模块成功转存一次光鸭（会自动写入共享缓存），或在模块设置中配置后重试",
      link: link
    };
  }
  try {
    var result = await gySaveMagnet(entry.magnet, cfg);
    var lines = [];
    if (entry.size) lines.push("大小: " + entry.size);
    lines.push("保留: " + result.keptCount + " 个文件");
    lines.push("过滤: " + result.blockedCount + " 个文件");
    if (entry.title) lines.push("名称: " + entry.title);
    if (result.keptPreview) lines.push("已提交:\n" + result.keptPreview);
    if (result.blockedPreview) lines.push("已过滤:\n" + result.blockedPreview);
    lines.push("\n磁力:\n" + entry.magnet);
    return {
      id: hash,
      type: "url",
      title: "光鸭转存已提交",
      description: lines.join("\n"),
      link: link,
      backdropPath: entry.backdropPath || undefined
    };
  } catch (err) {
    return {
      id: hash,
      type: "url",
      title: "光鸭转存失败",
      description: String((err && err.message) || err || "未知错误") + "\n\n磁力:\n" + (entry.magnet || ""),
      link: link,
      backdropPath: entry.backdropPath || undefined
    };
  }
}

