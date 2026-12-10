/**
 * JAV Cosmos ForwardWidget / rex 模块
 * 站点: https://javcosmos.com/
 * 由 javverse.com 1.4.8 迁移而来（2026-11-23，见底部 CHANGELOG）
 * 1.0.2 已去掉账号登录功能（globalParams 的 site_cookie / site_username /
 * site_password / site_login_path 与 accountLogin 模块全部删除）；登录页是
 * /auth/login（/login 404），带 Cloudflare Turnstile，本模块不再处理登录。
 * 门禁 Cookie 名已确认（2026-11-23 用户 DevTools 截图）：site-gate=1、
 * __Host-site-gate（JWT）、__Host-site-browse（JWT）、sb-…（Supabase 登录会话）。
 * modules.rexnow.app 只是测试器，不是文档站，
 * 真正文档见 InchStudio/ForwardWidgets README。
 *
 * 列表/搜索/播放优先 JSON API；类别/详情/搜索没有公开 JSON API，只能走
 * 站点自身的 RSC/HTML（2026-11-23 逐个核查过，见下）。
 * 已核查存在、直接返回 JSON 的 API：
 * - GET  /api/works/random-pool（首页「抽一部 / 今晚看什么」同源；
 *   每条自带 actress{id,name}、code_display、title/title_zh、cover_url、delivery_date）
 * - GET  /api/cards?w=（作品 {code,title,title_zh,cover}；响应里还有
 *   actresses/makers 两个表，但实测 w=1、w=472401 时都是空对象，
 *   所以详情的女优/片商目前仍需 RSC/HTML 补，API 给了就直接用）
 * - GET  /api/works/{id}/magnets（原站继承；匿名爬虫测到 403 不是 404，
 *   说明路径存在、只是被 Cloudflare 拦，未再单独验证 JSON）
 * - POST /api/video/sessions → 代理 m3u8（direct=1）
 * 已核查不存在（2026-11-23 浏览器实测返回 404 HTML，不是 JSON）：
 * - GET  /api/works/{id}、/api/works?genre=、/api/works?search=、
 *   /api/works?q=、/api/search?q= —— 全部 404
 * - 首页/类别/详情/女优/片商页都是服务端渲染 HTML，首屏不调 /api/；
 *   站内搜索页自己的作品结果在站内也加载失败（两次 0 部），
 *   所以搜索目前只能按 random-pool 在本地过滤，没有服务端搜索 API 可换。
 * 因此：类别页仍按需抓 /genre/{id}（HTML 直连优先，RSC 回退），
 * 详情仍拉 /work/{id}（HTML，女优/类别/剧照），但先吃尽 API 给的数据：
 * cards 的 actresses/makers 表（有就用）、random-pool 缓存里的 actress。
 * 1.0.1 去掉了 HTML 代理 Worker：类别/详情全部直连，不再经过第三方 Worker；
 * 直连 403 时靠 WebView 门禁（softBrowseGate）重试一次，仍过不去就等拦截冷却过去。
 *
 * 请求强度（1.5.0 / 2026.11.23，降低对站点的压力）：
 * - 作品池本地缓存 30 分钟；「抽一部/搜索补拉」5 分钟内复用池，不再强制刷新
 * - 403 冷却 90 秒：被拦期间跳过「门禁+重试」，快速失败不放大请求
 * - 类别页拿到 ≥1 张卡片即停（不再换路径重打）；完全为空才补 RSC
 * - 类别 /api/cards 只补当前页展示条目（原固定 48 条）
 * - 新增全局节流：所有站点请求最小间隔默认 400ms（globalParams request_min_interval_ms 可调），
 *   并发请求串行化；random-pool 去掉 ?t= 时间戳缓存破坏；作品池 / cards 批量加单飞去重
 * - 429 按 Retry-After 退避（默认 120s），与 403 同走硬拦截冷却；
 *   代理 Worker 已去掉，不再有代理模式重试
 * - 详情仍并行拉 HTML+磁力，但 probe 只做一次且 10 分钟内复用结果
 * 2026.12.02 / 1.0.6 — 修复「类别分类无法正常加载数据」
 * - 根因：详情页每次都会打 /api/works/{id}/magnets（匿名实测必 403），
 *   fetchJson 对 403 统一 markHardBlock(90s) 全局冷却；fetchMagnets 虽然吞掉
 *   异常继续走 Sukebei 兜底，但冷却已被误触发。之后 90 秒内请求类别页时，
 *   fetchHtml/fetchGenreRsc 命中 inHardBlockBackoff() 直接快速失败（跳过门禁
 *   重试），类别必然报「直连被 Cloudflare 拦截」。
 * - 修复：fetchJson 新增 opt.expected403——预期会被拦的探测请求 403 时直接
 *   抛错，不写全局冷却、不再试门禁；磁力调用已标记 expected403。
 * 2026.12.02 / 1.0.7 — 类别页仍加载失败，改请求通道
 * - 实测复核：/genre/{id} 路径存在且格式正确（瞎猜路径 404，/genre 403）；
 *   详情 /work 同样 403 门禁但 rex 内能过，说明 /genre 门禁更严。
 * - fetchGenreHtmlCards / fetchGenreRsc 改三级兜底：直连 → 门禁+重试 →
 *   强制 WebView（safeGet requiresWebView，走真浏览器上下文）；
 * - 失败报错带上最后 HTTP 状态码，便于继续定位。
 * 2026.12.02 / 1.0.8 — 门禁协议按站内 JS 实测修正（类别修复的关键）
 * - 用户回传请求轨迹：POST /_browse/gate 在 rex 内也 403 → 门禁根本没过。
 *   拉主页源码找到站内真实门禁调用：
 *   fetch("/_browse/gate",{method:"POST",headers:{"x-site-gate":"1"},
 *   credentials:"same-origin"}) —— 只有 x-site-gate: 1 头、无特殊 body。
 *   模块此前用 x-jv-gate/x-jc-gate + Content-Type: text/plain（旧站猜测值），
 *   后端不认，门禁必 403，site-gate=1 Cookie 因此无效，类别页必 403。
 * - softBrowseGate 头改为 x-site-gate: 1；去掉实测 404 的 /zh-CN/genre 候选路径。
 * 2026.12.02 / 1.0.9 — 类别路径按用户指正改为 /genres
 * - 用户指正实际分类页是 https://javcosmos.com/genres（类别索引+筛选同页）。
 *   列表候选改为 /genres?genre={id} → /genres?id={id} → /genre/{id}（备选）；
 *   RSC 回退同步走 /genres?genre={id}&_rsc=…，Next-Url 与之一致。
 * 2026.12.02 / 1.1.0 — 用户确认 /genre/{id} 路径正确但仍 403：WAF 拦 App 原生
 *   请求指纹，requiresWebView 选项 rex 实测不生效（轨迹中无该请求），真浏览器
 *   门禁 JS 又无法在沙箱里跑。加回可选 HTML 反代通道（1.0.1 删过）：
 *   - 新增全局参数 html_proxy_base（选填，Cloudflare Worker 透传地址，落 storage）；
 *   - 类别 HTML/RSC 优先走反代，未配置则行为不变（直连→门禁→重试）；
 *   - 备选路径阶梯保留 /genres?genre → /genres?id → /genre/{id}。
 * 2026.12.02 / 1.1.1 — 用户部署 Worker 实测打通，补 Cookie 持久化
 * - 经 Worker 实测：POST /_browse/gate（x-site-gate: 1）→ 204 并签发
 *   site-gate=1 + __Host-site-gate(JWT) + __Host-site-browse(JWT)；
 *   三者齐带时 GET /genre/4111 → 200（48 workId，384 work-card）。
 *   只带 site-gate=1 仍 403。
 * - 新增 persistGateCookies/storedGateCookies：门禁成功后把签发 Cookie
 *   落 storage（jc.gate.cookies.v1，30 天），mergeCookieJar 自动带上。
 * - 路径候选按用户确认改回 /genre/{id} 优先、/genres?genre 备选。
 * 2026.12.02 / 1.1.2 — 列表提速（用户反馈 2 分钟+ / HTTP 0）
 * - 根因：类别 HTML 本身带番号+封面，但每次仍打一次 /api/cards?w=24个id
 *   补齐（实测 10s+，超时即 HTTP 0）；且反代请求 25s 超时太紧。
 * - 修复：本页条目都有封面时跳过 /api/cards 补齐；反代 GET 超时放宽到 45s。
 * 2026.12.02 / 1.1.3 — 类别列表补标题与日期
 * - 实测卡片结构：标题在 <h3 lang="ja">，日期在 work-card-bottom 的 span
 *   （如 2026-12-01），alt 里只有番号——此前列表只剩番号。
 * - parseGenreWorkCards 提取 h3 标题 + work-card-bottom 日期；
 *   needEnrich 改为缺封面或缺标题才调 /api/cards；日期进 releaseDate 与描述。
 * 2026.12.04 / 1.1.4 — 修复聚合按番号取详情返回 null（分类作品）
 * - 实测：聚合模块只传番号 id（jv:code:xxx）时，loadDetail 反查 workId 只靠
 *   200 条 random-pool，分类作品不在池里 → 返回 null，其他资源模块无法聚合。
 * - 站内搜索页 /search?q=<番号> 实测 200 且结果含 /work/<id>（经反代可达）。
 * - 新增 resolveWorkIdByCode：搜索页取候选 workId，逐个用 /api/cards 校验
 *   番号一致才采纳；命中后再走正常详情流程（id=番号）。
 */
WidgetMetadata = {
  id: "javverse.catalog", // 保持不变，避免已订阅用户失效；站点已换成 javcosmos
  title: "JAV Cosmos",
  version: "1.1.4",
  requiredVersion: "0.0.1",
  description:
    "JAV Cosmos：作品池 / 抽一部 / 千级类别（直连）/ 详情加速（门禁复用 + HTML/磁力并行）/ 光鸭按目录转存。站点在线流含私有 HLS Token，外置播放器不可播故不返回播放源。",
  author: "老头",
  site: "https://javcosmos.com/",
  icon: "https://javcosmos.com/apple-icon.png",
  iconUrl: "https://javcosmos.com/apple-icon.png",
  detailCacheDuration: 600,
  globalParams: [
    {
      name: "request_min_interval_ms",
      title: "请求最小间隔 ms",
      type: "input",
      value: "400",
      description: "两次站点请求最小间隔，防风控；0=不节流，默认 400ms。被 429/403 后会自动延长冷却，不用手动调大",
    },
    {
      name: "html_proxy_base",
      title: "HTML 反代地址（选填）",
      type: "input",
      value: "",
      description: "选填。站点 WAF 会拦 App 的原生请求（类别页 403 主因），填你的 Cloudflare Worker 反代地址（如 https://xxx.workers.dev）后，类别/详情走反代过验证；留空=全部直连",
    },
    {
      name: "page_size",
      title: "每页数量",
      type: "count",
      value: "24",
    },
  ],
  search: {
    title: "搜索",
    functionName: "searchJavverse",
    params: [
      {
        name: "keyword",
        title: "关键词",
        type: "input",
        value: "",
        description: "按番号/标题在作品池中过滤",
      },
      { name: "page", title: "页码", type: "page", value: "1" },
    ],
  },
  modules: [
    {
      id: "loadDiscover",
      title: "作品池",
      functionName: "loadDiscover",
      cacheDuration: 1800,
      params: [{ name: "page", title: "页码", type: "page", value: "1" }],
    },
    {
      id: "loadRankings",
      title: "热门池",
      functionName: "loadRankings",
      cacheDuration: 1800,
      params: [{ name: "page", title: "页码", type: "page", value: "1" }],
    },
    {
      id: "loadRandom",
      title: "今晚看什么·抽一部",
      functionName: "loadRandom",
      cacheDuration: 0,
      params: [
        {
          name: "count",
          title: "抽取数量",
          type: "enumeration",
          value: "1",
          enumOptions: [
            { title: "抽 1 部", value: "1" },
            { title: "抽 6 部", value: "6" },
            { title: "抽 12 部", value: "12" },
            { title: "抽 24 部", value: "24" },
          ],
          description: "客户端随机抽取；作品池 5 分钟内复用，降低请求强度",
        },
      ],
    },
    {
      id: "loadGenre",
      title: "类别",
      functionName: "loadGenreWorks",
      cacheDuration: 1800,
      // 类别页无 JSON API，必走 /genre HTML|RSC；非 WebView 会被 Cloudflare 必现 403
      requiresWebView: true,
      params: [
        {
          name: "genreId",
          title: "类别（≥1000 部）",
          type: "enumeration",
          belongTo: { section: "filter", index: 0 },
          enumOptions: [
          { value: "4025", title: "单体作品" },
          { value: "6533", title: "高清" },
          { value: "5001", title: "中出" },
          { value: "2001", title: "巨乳" },
          { value: "6548", title: "独家配信" },
          { value: "1039", title: "人妻・主妇" },
          { value: "1014", title: "熟女" },
          { value: "4024", title: "素人" },
          { value: "5002", title: "口交" },
          { value: "1027", title: "美少女" },
          { value: "6012", title: "4小时以上" },
          { value: "4106", title: "骑乘位" },
          { value: "1031", title: "痴女" },
          { value: "5022", title: "3P・4P" },
          { value: "6003", title: "精选・总集篇" },
          { value: "6004", title: "数码马赛克" },
          { value: "2006", title: "苗条" },
          { value: "102", title: "美乳" },
          { value: "79015", title: "4K" },
          { value: "5016", title: "潮吹" },
          { value: "5019", title: "乳交" },
          { value: "4010", title: "其他恋物" },
          { value: "4006", title: "搭讪" },
          { value: "6002", title: "POV自拍" },
          { value: "4030", title: "淫乱・激烈" },
          { value: "4111", title: "NTR" },
          { value: "4021", title: "偷拍・偷窥" },
          { value: "4007", title: "企划" },
          { value: "6793", title: "VR专用" },
          { value: "1018", title: "女子校生" },
          { value: "6995", title: "妄想族" },
          { value: "5008", title: "自慰" },
          { value: "5023", title: "颜射" },
          { value: "1033", title: "姐姐系" },
          { value: "4114", title: "剧情" },
          { value: "4023", title: "纪实" },
          { value: "4002", title: "近親相姦" },
          { value: "5004", title: "手交" },
          { value: "6925", title: "高画质VR" },
          { value: "1034", title: "辣妹" },
          { value: "1069", title: "出轨" },
          { value: "38", title: "舔阴" },
          { value: "1001", title: "OL" },
          { value: "28", title: "羞耻" },
          { value: "4013", title: "女同" },
          { value: "2024", title: "巨尻" },
          { value: "4019", title: "无毛" },
          { value: "6968", title: "高潮" },
          { value: "27", title: "辱め" },
          { value: "4031", title: "角色扮演" },
          { value: "5063", title: "POV" },
          { value: "4011", title: "臀控" },
          { value: "5066", title: "按摩棒" },
          { value: "1019", title: "女大学生" },
          { value: "5053", title: "手指插入" },
          { value: "5005", title: "肛交" },
          { value: "4059", title: "接吻" },
          { value: "1036", title: "风俗娘" },
          { value: "48", title: "制服" },
          { value: "4124", title: "按摩" },
          { value: "6006", title: "出道" },
          { value: "5025", title: "淫语" },
          { value: "1026", title: "职业" },
          { value: "4005", title: "乱交" },
          { value: "5068", title: "深喉" },
          { value: "3006", title: "连裤袜" },
          { value: "4118", title: "偶像・艺人" },
          { value: "25", title: "拘束" },
          { value: "6014", title: "写真偶像" },
          { value: "4020", title: "户外・露出" },
          { value: "5011", title: "放尿・失禁" },
          { value: "5057", title: "润滑・精油" },
          { value: "4009", title: "乳控" },
          { value: "5017", title: "玩具" },
          { value: "6608", title: "女优精选" },
          { value: "2005", title: "贫乳" },
          { value: "2008", title: "ミニ系" },
          { value: "4119", title: "美容按摩" },
          { value: "2007", title: "丰满" },
          { value: "1020", title: "少妻" },
          { value: "5006", title: "振动棒" },
          { value: "3011", title: "学生服" },
          { value: "3014", title: "内衣" },
          { value: "1032", title: "お母さん" },
          { value: "5009", title: "吞精" },
          { value: "5003", title: "大量颜射" },
          { value: "4001", title: "SM" },
          { value: "5021", title: "縛り・緊縛" },
          { value: "4057", title: "姉・妹" },
          { value: "3008", title: "泳装" },
          { value: "3002", title: "和服・浴衣" },
          { value: "1016", title: "女教师" },
          { value: "1013", title: "护士" },
          { value: "5020", title: "69" },
          { value: "307935", title: "8K VR" },
          { value: "4016", title: "内裤走光" },
          { value: "6958", title: "后入" },
          { value: "6996", title: "エマニエル" },
          { value: "4017", title: "特写" },
          { value: "4008", title: "腿控" },
          { value: "5074", title: "男性M" },
          { value: "5073", title: "巨根" },
          { value: "6017", title: "薄马赛克" },
          { value: "4014", title: "处男" },
          { value: "5062", title: "女同接吻" },
          { value: "4140", title: "温泉" },
          { value: "6967", title: "M女" },
          { value: "3009", title: "競泳・スクール水着" },
          { value: "4015", title: "ニューハーフ" },
          { value: "2004", title: "めがね" },
          { value: "4123", title: "情侣" },
          { value: "2012", title: "白人女优" },
          { value: "2002", title: "長身" },
          { value: "5067", title: "顔面騎乗" },
          { value: "6149", title: "超巨乳" },
          { value: "4022", title: "西洋・进口" },
          { value: "524", title: "義母" },
          { value: "6063", title: "独立制作" },
          { value: "5015", title: "ドラッグ" },
          { value: "3003", title: "セーラー服" },
          { value: "567", title: "鬼畜" },
          { value: "5075", title: "汗だく" },
          { value: "5048", title: "足コキ" },
          { value: "6005", title: "投稿" },
          { value: "3001", title: "体操着・ブルマ" },
          { value: "1008", title: "メイド" },
          { value: "5076", title: "アナルセックス" },
          { value: "3007", title: "ミニスカ" },
          { value: "4116", title: "着エロ" },
          { value: "2003", title: "小柄" },
          { value: "4122", title: "イタズラ" },
          { value: "4098", title: "セクシー" },
          { value: "3029", title: "即ハメ" },
          { value: "5071", title: "ハーレム" },
          { value: "81", title: "複数話" },
          { value: "5014", title: "浣腸" },
          { value: "3036", title: "女装・男の娘" },
          { value: "5018", title: "ローター" },
          { value: "5013", title: "脱糞" },
          { value: "1028", title: "黒人男優" },
          { value: "555", title: "恋愛" },
          { value: "4034", title: "特撮" },
          { value: "35", title: "女性向け" },
          { value: "4018", title: "スカトロ" },
          { value: "5059", title: "拷問" },
          { value: "1022", title: "家庭教師" },
          { value: "6609", title: "16時間以上作品" },
          { value: "6164", title: "ビッチ" },
          { value: "5010", title: "監禁" },
          { value: "7267", title: "セット商品" },
          { value: "309021", title: "アナルセックス（男の娘）" },
          { value: "6937", title: "ヘルス・ソープ" },
          { value: "1082", title: "女戦士" },
          { value: "5069", title: "くすぐり" },
          { value: "3035", title: "レオタード" },
          { value: "1025", title: "未亡人" },
          { value: "5060", title: "母乳" },
          { value: "514", title: "アクション・格闘" },
          { value: "4028", title: "妄想" },
          { value: "4026", title: "カーセックス" },
          { value: "6945", title: "女上司" },
          { value: "6941", title: "ディルド" },
          { value: "4096", title: "スポーツ" },
          { value: "5012", title: "飲尿" },
          { value: "4120", title: "逆ナン" },
          { value: "1015", title: "女医" },
          { value: "553", title: "学園もの" },
          { value: "6566", title: "FANZA配信限定" },
          { value: "1007", title: "スチュワーデス" }
          ],
        },
        { name: "page", title: "页码", type: "page", value: "1" },
      ],
    },
    {
      id: "loadResource",
      title: "播放资源",
      functionName: "loadResource",
      type: "stream",
      cacheDuration: 0,
      params: [],
    },
  ],
};

console.log("[javcosmos] version: " + WidgetMetadata.version);

var SITE = "https://javcosmos.com";
var LINK_PREFIX = "jv:";
var MAGNET_LINK_PREFIX = "gy:";
var MAGNET_STORE_PREFIX = "jv.magnet.v1.";
var UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var POOL_CACHE_KEY = "jc_pool_cache_v1";
// 作品池缓存 30 分钟：列表/热门/搜索共用，翻页一致性也更好
var POOL_CACHE_TTL_MS = 30 * 60 * 1000;
// 「抽一部」/搜索补拉要求池更新鲜，但 5 分钟内也复用（抽取本身是客户端随机）
var RANDOM_DRAW_POOL_MAX_AGE_MS = 5 * 60 * 1000;
// ---- 请求节流 / 单飞去重（1.5.0，防风控）----
// 官方文档无节流参数，这里是模块内自实现的串行节流：所有 safeGet/safePost
// 共用一条 promise 链，保证两次站点请求之间至少间隔 requestMinIntervalMs()。
var _throttleLastAt = 0;
var _throttleChain = Promise.resolve();
var _poolInflight = null;
var _cardsInflight = {};
var _probeCache = {};
var LOGIN_RETRY_MS = 10 * 60 * 1000;
// 1.0.1：HTML 代理 Worker 已去掉，类别/详情改为直连（403 时走 WebView 门禁重试一次）
var GENRE_TITLE_MAP = {"25":"拘束","27":"辱め","28":"羞耻","35":"女性向け","38":"舔阴","48":"制服","81":"複数話","102":"美乳","514":"アクション・格闘","524":"義母","553":"学園もの","555":"恋愛","567":"鬼畜","1001":"OL","1007":"スチュワーデス","1008":"メイド","1013":"护士","1014":"熟女","1015":"女医","1016":"女教师","1018":"女子校生","1019":"女大学生","1020":"少妻","1022":"家庭教師","1025":"未亡人","1026":"职业","1027":"美少女","1028":"黒人男優","1031":"痴女","1032":"お母さん","1033":"姐姐系","1034":"辣妹","1036":"风俗娘","1039":"人妻・主妇","1069":"出轨","1082":"女戦士","2001":"巨乳","2002":"長身","2003":"小柄","2004":"めがね","2005":"贫乳","2006":"苗条","2007":"丰满","2008":"ミニ系","2012":"白人女优","2024":"巨尻","3001":"体操着・ブルマ","3002":"和服・浴衣","3003":"セーラー服","3006":"连裤袜","3007":"ミニスカ","3008":"泳装","3009":"競泳・スクール水着","3011":"学生服","3014":"内衣","3029":"即ハメ","3035":"レオタード","3036":"女装・男の娘","4001":"SM","4002":"近親相姦","4005":"乱交","4006":"搭讪","4007":"企划","4008":"腿控","4009":"乳控","4010":"其他恋物","4011":"臀控","4013":"女同","4014":"处男","4015":"ニューハーフ","4016":"内裤走光","4017":"特写","4018":"スカトロ","4019":"无毛","4020":"户外・露出","4021":"偷拍・偷窥","4022":"西洋・进口","4023":"纪实","4024":"素人","4025":"单体作品","4026":"カーセックス","4028":"妄想","4030":"淫乱・激烈","4031":"角色扮演","4034":"特撮","4057":"姉・妹","4059":"接吻","4096":"スポーツ","4098":"セクシー","4106":"骑乘位","4111":"NTR","4114":"剧情","4116":"着エロ","4118":"偶像・艺人","4119":"美容按摩","4120":"逆ナン","4122":"イタズラ","4123":"情侣","4124":"按摩","4140":"温泉","5001":"中出","5002":"口交","5003":"大量颜射","5004":"手交","5005":"肛交","5006":"振动棒","5008":"自慰","5009":"吞精","5010":"監禁","5011":"放尿・失禁","5012":"飲尿","5013":"脱糞","5014":"浣腸","5015":"ドラッグ","5016":"潮吹","5017":"玩具","5018":"ローター","5019":"乳交","5020":"69","5021":"縛り・緊縛","5022":"3P・4P","5023":"颜射","5025":"淫语","5048":"足コキ","5053":"手指插入","5057":"润滑・精油","5059":"拷問","5060":"母乳","5062":"女同接吻","5063":"POV","5066":"按摩棒","5067":"顔面騎乗","5068":"深喉","5069":"くすぐり","5071":"ハーレム","5073":"巨根","5074":"男性M","5075":"汗だく","5076":"アナルセックス","6002":"POV自拍","6003":"精选・总集篇","6004":"数码马赛克","6005":"投稿","6006":"出道","6012":"4小时以上","6014":"写真偶像","6017":"薄马赛克","6063":"独立制作","6149":"超巨乳","6164":"ビッチ","6533":"高清","6548":"独家配信","6566":"FANZA配信限定","6608":"女优精选","6609":"16時間以上作品","6793":"VR专用","6925":"高画质VR","6937":"ヘルス・ソープ","6941":"ディルド","6945":"女上司","6958":"后入","6967":"M女","6968":"高潮","6995":"妄想族","6996":"エマニエル","7267":"セット商品","79015":"4K","307935":"8K VR","309021":"アナルセックス（男の娘）"};
var lastRequestParams = null;
var memoryPool = { at: 0, works: [] };

function getText(v) {
  return String(v == null ? "" : v).trim();
}

function absUrl(u) {
  u = getText(u);
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.charAt(0) === "/") return SITE + u;
  return SITE + "/" + u;
}

function cleanImage(u) {
  u = absUrl(u);
  if (!u) return "";
  return u.replace(/&amp;/g, "&").replace(/\?w=\d+&f=webp/i, "").replace(/\?w=\d+/i, "");
}

function pageNum(params) {
  var n = Number((params && params.page) || 1);
  return n > 0 ? Math.floor(n) : 1;
}

function pageSize(params) {
  var n = Number((params && params.page_size) || 24);
  if (!(n > 0)) n = 24;
  return Math.min(48, Math.max(1, Math.floor(n)));
}

function buildOwnedLink(workId, code) {
  var id = String(workId || "").replace(/[^\d]/g, "");
  if (!id) return "";
  var c = normalizeCode(code) || getText(code).toUpperCase();
  // 必须用 jv:work:数字:番号（对齐 javranking 的 jvr:video:）
  // 若写成 jv:数字:番号，聚合工具会把 jv:数字 误识别成番号 JV-数字
  return LINK_PREFIX + "work:" + id + (c ? ":" + encodeURIComponent(c) : "");
}

function buildCodeLink(code) {
  var c = normalizeCode(code) || getText(code).toUpperCase();
  return c ? LINK_PREFIX + "code:" + encodeURIComponent(c) : "";
}

function parseOwnedLink(raw) {
  var s = getText(raw);
  if (!s) return null;
  var mag =
    s.match(/^gy:([0-9a-fA-F]{32,40})$/i) ||
    s.match(/^jv:magnet:([0-9a-fA-F]{32,40})$/i);
  if (mag) {
    return {
      kind: "magnet",
      hash: mag[1].toLowerCase(),
      link: MAGNET_LINK_PREFIX + mag[1].toLowerCase(),
    };
  }

  // jv:work:123:CODE 或兼容旧版 jv:123:CODE
  var work =
    s.match(/^jv:work:(\d+)(?::(.+))?$/i) ||
    s.match(/^jv:(\d+)(?::(.+))?$/i);
  if (work) {
    var workId = work[1];
    var codeHint = "";
    if (work[2]) {
      try {
        codeHint = decodeURIComponent(work[2]);
      } catch (e) {
        codeHint = work[2];
      }
    }
    return {
      kind: "work",
      workId: workId,
      code: normalizeCode(codeHint) || getText(codeHint).toUpperCase(),
      link: buildOwnedLink(workId, codeHint),
    };
  }

  var codeOnly = s.match(/^jv:code:(.+)$/i);
  if (codeOnly) {
    var decoded = codeOnly[1];
    try {
      decoded = decodeURIComponent(codeOnly[1]);
    } catch (e2) {}
    var asOwnedCode = normalizeCode(decoded) || getText(decoded).toUpperCase();
    return { kind: "code", code: asOwnedCode, workId: "", link: buildCodeLink(asOwnedCode) };
  }

  var m = s.match(
    /^https?:\/\/(?:www\.)?(?:javcosmos|javverse)\.com(?:\/(?:zh-CN|zh-Hant|en|ja))?\/work\/(\d+)/i
  );
  if (m) return { kind: "work", workId: m[1], code: "", link: buildOwnedLink(m[1]) };
  // 兼容聚合/宿主只传番号
  var asCode = normalizeCode(s);
  if (asCode && /^[A-Z0-9]+-\d+[A-Z]?$/.test(asCode)) {
    return { kind: "code", code: asCode, workId: "", link: buildCodeLink(asCode) };
  }
  return null;
}

function codeFromCoverUrl(url) {
  var u = getText(url);
  if (!u) return "";
  // .../h_068mxgs01451/h_068mxgs01451pl.jpg 或 .../1piyo00241/1piyo00241pl.jpg
  var m =
    u.match(/\/(h_\d+[a-z0-9]+)(?:[a-z]*)?(?:pl|ps|jm)?\.(?:jpg|webp)/i) ||
    u.match(/\/([0-9]*[a-z]+[0-9]+[a-z0-9]*)(?:pl|ps|jm)?\.(?:jpg|webp)/i) ||
    u.match(/\/(?:digital\/video\/)?(h_\d+[a-z0-9]+|[0-9]*[a-z]+[0-9]+)(?:\/|$)/i);
  if (!m) return "";
  return normalizeCode(m[1]);
}

function isStandardHinban(code) {
  code = getText(code).toUpperCase();
  return /^([A-Z]{2,15}|T28|R18|3DSVR)-[1-9]\d{0,7}[A-Z]?$/.test(code);
}

function resolveItemCode(row) {
  row = row || {};
  var candidates = [
    row.code_display,
    row.code,
    row.number,
    row.cid,
    row.content_id,
    row.contentId,
  ];
  var best = "";
  for (var i = 0; i < candidates.length; i++) {
    var raw = getText(candidates[i]);
    if (!raw) continue;
    var n = normalizeCode(raw);
    if (!n || /^JV[:\-]?\d+/i.test(n)) continue;
    if (isStandardHinban(n)) return n;
    if (!best) best = n;
  }
  if (best && isStandardHinban(best)) return best;
  if (!best) best = codeFromCoverUrl(row.coverUrl || row.cover || row.cover_url || "");
  if (!best || !isStandardHinban(best)) {
    var title = getText(row.title || row.title_zh || row.originalTitle);
    var tm = title.match(/\b([A-Z0-9]{2,15})[-_ ](\d{1,5}[A-Z]?)\b/i);
    if (tm) best = normalizeCode(tm[1] + "-" + tm[2]) || best;
  }
  if (best && /^JV[:\-]?\d+/i.test(best)) return "";
  return best || "";
}

function extractMagnetHash(magnet) {
  var text = String(magnet || "");
  var m = text.match(/btih:([0-9a-fA-F]{40}|[0-9a-zA-Z]{32,40})/i);
  return m ? m[1].toLowerCase() : "";
}

function cacheMagnet(hash, data) {
  try {
    Widget.storage.set(
      MAGNET_STORE_PREFIX + hash,
      JSON.stringify(Object.assign({ savedAt: Date.now() }, data || {}))
    );
  } catch (e) {}
}

function readMagnetCache(hash) {
  try {
    var raw = Widget.storage.get(MAGNET_STORE_PREFIX + hash);
    if (!raw) return null;
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch (e) {
    return null;
  }
}

function rememberParams(params) {
  if (params && typeof params === "object") lastRequestParams = params;
  try {
    if (params && getText(params.request_min_interval_ms) !== "") Widget.storage.set("jc.request_min_interval_ms", getText(params.request_min_interval_ms));
  } catch (e) {}
  // 列表请求时把全局光鸭参数落到 storage，供 loadDetail(仅 link) 转存使用
  try {
    var token =
      getText(params && params.guangya_token) ||
      getText(params && params.refresh_token) ||
      "";
    if (!token && params && params.global) {
      token = getText(params.global.guangya_token) || getText(params.global.refresh_token) || "";
    }
    if (!token && params && params.globalParams) {
      if (Array.isArray(params.globalParams)) {
        for (var i = 0; i < params.globalParams.length; i++) {
          var it = params.globalParams[i];
          if (!it) continue;
          var n = getText(it.name || it.key);
          if (n === "guangya_token" || n === "refresh_token") {
            token = getText(it.value != null ? it.value : it.val);
            if (token) break;
          }
        }
      } else {
        token =
          getText(params.globalParams.guangya_token) ||
          getText(params.globalParams.refresh_token) ||
          "";
      }
    }
    if (token && Widget.storage && typeof Widget.storage.set === "function") {
      Widget.storage.set("jv.guangya_token", token);
      try { gyWriteStore("shared.params.guangya_token", token); } catch (eShared) {}
    }
    var parentId =
      getText(params && params.guangya_parent_id) ||
      getText(params && params.parentId) ||
      "";
    if (!parentId && params && params.global) {
      parentId =
        getText(params.global.guangya_parent_id) ||
        getText(params.global.parentId) ||
        "";
    }
    if (!parentId && params && params.globalParams) {
      if (Array.isArray(params.globalParams)) {
        for (var j = 0; j < params.globalParams.length; j++) {
          var it2 = params.globalParams[j];
          if (!it2) continue;
          var n2 = getText(it2.name || it2.key);
          if (n2 === "guangya_parent_id" || n2 === "parentId" || n2 === "parent_id") {
            parentId = getText(it2.value != null ? it2.value : it2.val);
            if (parentId) break;
          }
        }
      } else {
        parentId =
          getText(params.globalParams.guangya_parent_id) ||
          getText(params.globalParams.parentId) ||
          "";
      }
    }
    if (parentId && Widget.storage && typeof Widget.storage.set === "function") {
      Widget.storage.set("jv.guangya_parent_id", parentId);
    }
    var minMb =
      getText(params && params.magnet_min_video_mb) ||
      getText(params && params.min_video_mb) ||
      "";
    if (!minMb && params && params.global) {
      minMb = getText(params.global.magnet_min_video_mb) || getText(params.global.min_video_mb) || "";
    }
    if (!minMb && params && params.globalParams) {
      if (Array.isArray(params.globalParams)) {
        for (var m = 0; m < params.globalParams.length; m++) {
          var it3 = params.globalParams[m];
          if (!it3) continue;
          var n3 = getText(it3.name || it3.key);
          if (n3 === "magnet_min_video_mb" || n3 === "min_video_mb") {
            minMb = getText(it3.value != null ? it3.value : it3.val);
            if (minMb !== "") break;
          }
        }
      } else {
        minMb =
          getText(params.globalParams.magnet_min_video_mb) ||
          getText(params.globalParams.min_video_mb) ||
          "";
      }
    }
    if (minMb !== "" && Widget.storage && typeof Widget.storage.set === "function") {
      Widget.storage.set("jv.magnet_min_video_mb", minMb);
    }
  } catch (e) {}
}

/** 合并 Cookie：只补门禁 site-gate=1（真名，已确认）；__Host-* 是 JWT 不能凭空补。
 *  1.0.2 已去掉登录功能，不再读 site_cookie。 */
function mergeCookieJar(extra) {
  var map = {};
  function eat(str) {
    String(str || "")
      .split(";")
      .forEach(function (part) {
        var p = getText(part);
        if (!p) return;
        var i = p.indexOf("=");
        if (i <= 0) return;
        var k = p.slice(0, i).trim();
        var v = p.slice(i + 1).trim();
        if (!k) return;
        if (/^(path|domain|expires|max-age|samesite|secure|httponly)$/i.test(k)) return;
        map[k] = v;
      });
  }
  eat(extra);
  // 1.1.1：带上门禁签发的持久化 Cookie（site-gate=1 + JWT），实测缺 JWT 类别页 403
  var gate = storedGateCookies();
  if (gate) {
    for (var gk in gate) {
      if (gk === "__at" || !gk) continue;
      if (!map[gk]) map[gk] = gate[gk];
    }
  }
  if (!map["site-gate"]) map["site-gate"] = "1";
  var out = [];
  for (var k in map) {
    if (Object.prototype.hasOwnProperty.call(map, k)) out.push(k + "=" + map[k]);
  }
  return out.join("; ");
}

function requestMinIntervalMs() {
  var raw = "";
  try {
    raw = getText(lastRequestParams && lastRequestParams.request_min_interval_ms) ||
      getText(Widget.storage && Widget.storage.get("jc.request_min_interval_ms")) || "";
  } catch (e) {}
  var n = Number(raw);
  if (!Number.isFinite(n)) n = 400;
  return Math.max(0, Math.min(5000, Math.floor(n)));
}

/** 1.1.0：读用户选填的 HTML 反代地址（Cloudflare Worker 透传）。
 *  站点 WAF 拦 App 原生请求（类别页 403 主因），反代从 Cloudflare 边缘回源可过。 */
function getHtmlProxyBase() {
  var raw = "";
  try {
    var gp = lastRequestParams && lastRequestParams.globalParams;
    raw = getText(gp && gp.html_proxy_base) ||
      // 验证站/部分宿主把全局参数平铺在顶层
      getText(lastRequestParams && lastRequestParams.html_proxy_base) || "";
  } catch (e) {}
  if (!raw) {
    try {
      raw = getText(Widget.storage && Widget.storage.get("jc.html_proxy_base")) || "";
    } catch (e2) {}
  }
  // 参数里有值就落到 storage，之后不依赖参数上下文
  if (raw && Widget.storage && typeof Widget.storage.set === "function") {
    try { Widget.storage.set("jc.html_proxy_base", raw); } catch (e3) {}
  }
  if (!/^https?:\/\//i.test(raw)) return "";
  return raw.replace(/\/+$/, "");
}

/** 反代 GET：把站点路径拼到反代域名后透传；未配置反代返回 null（调用方走直连） */
async function safeGetViaProxy(path, headers) {
  var base = getHtmlProxyBase();
  if (!base) return null;
  var url = base + path;
  // 1.1.2：门禁往返 + 整页 HTML 较重，25s 默认超时会掐成 HTTP 0，放宽到 45s
  var got = await safeGet(url, headers, { timeout: 45000 });
  if (isBlockedResponse(got)) {
    // 反代也被拦时重试一次（Worker 冷启动偶发）
    got = await safeGet(url, headers, { timeout: 45000 });
  }
  console.log("[javcosmos] via proxy:", path, "status=", got.status);
  return got;
}

function throttleOriginRequest() {
  var interval = requestMinIntervalMs();
  var run = _throttleChain.then(function () {
    if (!interval) return;
    var now = Date.now();
    var wait = interval - (now - _throttleLastAt);
    if (wait <= 0) {
      _throttleLastAt = Date.now();
      return;
    }
    return new Promise(function (resolve) {
      setTimeout(function () {
        _throttleLastAt = Date.now();
        resolve();
      }, wait);
    });
  });
  _throttleChain = run.catch(function () {});
  return run;
}

function apiHeaders(extra) {
  var h = {
    "User-Agent": UA,
    Accept: "application/json,text/plain,*/*",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    Referer: SITE + "/",
    Origin: SITE,
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
    Cookie: mergeCookieJar(""),
  };
  if (extra) {
    for (var k in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, k)) h[k] = extra[k];
    }
  }
  // 调用方若覆盖 Cookie，仍补门禁
  if (h.Cookie) h.Cookie = mergeCookieJar(h.Cookie);
  return h;
}

function htmlHeaders(referer) {
  return apiHeaders({
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    Referer: referer || SITE + "/",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "same-origin",
  });
}

function responseStatus(res) {
  if (!res || typeof res !== "object") return 0;
  return Number(res.status || res.statusCode || res.code || 0) || 0;
}

/** 1.1.1：读响应头（大小写不敏感；set-cookie 可能是数组） */
function responseHeader(res, name) {
  try {
    var h = (res && (res.headers || res.header || res.responseHeaders)) || {};
    var lower = String(name).toLowerCase();
    var out = "";
    for (var k in h) {
      if (!Object.prototype.hasOwnProperty.call(h, k)) continue;
      if (String(k).toLowerCase() !== lower) continue;
      var v = h[k];
      if (Array.isArray(v)) out += (out ? "\n" : "") + v.join("\n");
      else out += (out ? "\n" : "") + String(v);
    }
    return out;
  } catch (e) {
    return "";
  }
}

/** 1.1.1：从门禁 204 响应里提取签发的 Cookie 并落 storage。
 *  实测（经 Worker 门禁）：签发 site-gate=1 + __Host-site-gate(JWT) +
 *  __Host-site-browse(JWT)，三者齐带类别页才 200。 */
function persistGateCookies(res) {
  try {
    var raw = responseHeader(res, "set-cookie");
    if (!raw) return;
    var got = {};
    String(raw).split("\n").forEach(function (line) {
      var pair = String(line).split(";")[0];
      var i = pair.indexOf("=");
      if (i <= 0) return;
      var k = pair.slice(0, i).trim();
      var v = pair.slice(i + 1).trim();
      if (!k || !v) return;
      if (/^(site-gate|__Host-site-gate|__Host-site-browse|__Host-site-browse|__Secure-site-gate|__Secure-site-browse)$/i.test(k)) {
        got[k] = v;
      }
    });
    if (!Object.keys(got).length) return;
    var prev = {};
    try {
      var oldRaw = Widget.storage && Widget.storage.get("jc.gate.cookies.v1");
      if (oldRaw) prev = typeof oldRaw === "string" ? JSON.parse(oldRaw) : oldRaw;
    } catch (e2) {}
    for (var kk in got) prev[kk] = got[kk];
    prev.__at = Date.now();
    if (Widget.storage && typeof Widget.storage.set === "function") {
      Widget.storage.set("jc.gate.cookies.v1", JSON.stringify(prev));
    }
  } catch (e3) {}
}

/** 1.1.1：读持久化的门禁 Cookie（30 天内有效） */
function storedGateCookies() {
  try {
    var raw = Widget.storage && Widget.storage.get("jc.gate.cookies.v1");
    if (!raw) return null;
    var obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || Date.now() - Number(obj.__at || 0) > 30 * 24 * 3600 * 1000) return null;
    return obj;
  } catch (e) {
    return null;
  }
}

function responseBody(res) {
  if (res == null) return "";
  if (typeof res.data === "string") return res.data;
  if (res.data != null) return res.data;
  if (typeof res.body === "string") return res.body;
  if (typeof res === "string") return res;
  return "";
}

function responseJson(res) {
  var body = responseBody(res);
  if (body && typeof body === "object") return body;
  if (typeof body !== "string") return null;
  var t = getText(body);
  if (!t || (t.charAt(0) !== "{" && t.charAt(0) !== "[")) return null;
  try {
    return JSON.parse(t);
  } catch (e) {
    return null;
  }
}

function errorStatus(err) {
  if (!err) return 0;
  if (Number(err.status || err.statusCode)) return Number(err.status || err.statusCode);
  var msg = String(err.message || err || "");
  var m = msg.match(/\b(403|429|401|503|502|500)\b/);
  return m ? Number(m[1]) : 0;
}

function isForbiddenError(err) {
  var st = errorStatus(err);
  if (st === 403 || st === 429) return true;
  var msg = String((err && err.message) || err || "").toLowerCase();
  return msg.indexOf("403") !== -1 || msg.indexOf("forbidden") !== -1;
}

function isCloudflareChallenge(html) {
  var s = String(html || "");
  return (
    s.indexOf("Just a moment...") !== -1 ||
    s.indexOf("/cdn-cgi/challenge-platform/") !== -1 ||
    s.indexOf("Attention Required! | Cloudflare") !== -1 ||
    s.indexOf("浏览验证") !== -1
  );
}

function forbidHint(url) {
  return (
    "请求被拦截(HTTP 403)。直连被 Cloudflare 拦截，等拦截冷却过去再试。url=" + url
  );
}

// 1.0.1：HTML 代理 Worker 已去掉（getHtmlProxyWorkerBase / buildHtmlProxyUrl /
// fetchViaHtmlProxy / fetchViaProxyModes / fetchHtmlWithProxyFallback 全部删除）；
// 类别/详情改为直连，403 时由 fetchHtml / fetchGenreRsc 里的 WebView 门禁重试一次。

async function safeGet(url, headers, opt) {
  opt = opt || {};
  await throttleOriginRequest();
  try {
    var httpOpts = {
      headers: headers || apiHeaders(),
      timeout: opt.timeout || 25000,
      allow_redirects: true,
    };
    if (opt.requiresWebView) httpOpts.requiresWebView = true;
    var res = await Widget.http.get(url, httpOpts);
    return {
      ok: true,
      res: res,
      status: responseStatus(res),
      body: responseBody(res),
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      res: null,
      status: errorStatus(err) || 0,
      body: "",
      error: err,
    };
  }
}

async function safePost(url, body, headers, opt) {
  opt = opt || {};
  await throttleOriginRequest();
  try {
    var httpOpts = {
      headers: headers || apiHeaders(),
      timeout: opt.timeout || 25000,
      allow_redirects: true,
    };
    if (opt.requiresWebView) httpOpts.requiresWebView = true;
    var res = await Widget.http.post(url, body == null ? {} : body, httpOpts);
    return {
      ok: true,
      res: res,
      status: responseStatus(res),
      body: responseBody(res),
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      res: null,
      status: errorStatus(err) || 0,
      body: "",
      error: err,
    };
  }
}

// 详情慢的主因：每次 fetchJson/fetchHtml 都先 WebView 打门禁，且串行。
// 门禁短时复用；仅在 403 时再强制打一次。
var GATE_TTL_MS = 10 * 60 * 1000;
var _gateState = { at: 0, inflight: null };

// 连续被拦后的冷却期：期内直接快速失败，不再「门禁+重试」，也不打代理。
// 被拦状态下，原来每次调用会放大成 3-4 个请求，这是最大的请求来源。
var HARD_BLOCK_BACKOFF_MS = 90 * 1000;
var HARD_BLOCK_429_MS = 120 * 1000;
var _hardBlockAt = 0;
var _hardBlockUntil = 0;

function markHardBlock(ms) {
  _hardBlockAt = Date.now();
  _hardBlockUntil = Date.now() + (Number(ms) > 0 ? Number(ms) : HARD_BLOCK_BACKOFF_MS);
}

function parseRetryAfterMs(res) {
  try {
    var h = (res && (res.headers || res.header || res.responseHeaders)) || {};
    var v = h["retry-after"] || h["Retry-After"] || h["RETRY-AFTER"] || "";
    var n = Number(v);
    if (Number.isFinite(n) && n > 0) return Math.min(600, n) * 1000;
  } catch (e) {}
  return 0;
}

function hardBlockRemainSec() {
  var remain = _hardBlockUntil - Date.now();
  return remain > 0 ? Math.ceil(remain / 1000) : 0;
}

function inHardBlockBackoff() {
  return !!_hardBlockUntil && Date.now() < _hardBlockUntil;
}

async function softBrowseGate(force) {
  if (!force && _gateState.at && Date.now() - _gateState.at < GATE_TTL_MS) return true;
  if (_gateState.inflight) {
    try {
      await _gateState.inflight;
    } catch (e) {}
    return !!(_gateState.at && Date.now() - _gateState.at < GATE_TTL_MS);
  }
  _gateState.inflight = (async function () {
    // 1.0.8 修复：站内主页 JS 实测的门禁协议是
    //   fetch("/_browse/gate",{method:"POST",headers:{"x-site-gate":"1"},credentials:"same-origin"})
    // 只带 x-site-gate: 1 头、无特殊 body；此前的 x-jv-gate/x-jc-gate +
    // Content-Type: text/plain 是旧站猜测值，站点后端不认，门禁必 403。
    var headers = apiHeaders({
      "x-site-gate": "1",
      Referer: SITE + "/",
    });
    // 先普通请求（快）；失败/403 再 WebView（慢）
    var got = await safePost(SITE + "/_browse/gate", "", headers, { timeout: 8000 });
    if (
      got.status === 403 ||
      isCloudflareChallenge(got.body) ||
      (got.error && isForbiddenError(got.error))
    ) {
      got = await safePost(SITE + "/_browse/gate", "", headers, {
        requiresWebView: true,
        timeout: 20000,
      });
    }
    if (
      !(
        got.status === 403 ||
        isCloudflareChallenge(got.body) ||
        (got.error && isForbiddenError(got.error))
      )
    ) {
      _gateState.at = Date.now();
      // 1.1.1：门禁 204 会签发 site-gate=1 + JWT Cookie，落 storage 供后续请求带
      persistGateCookies(got.res);
    }
  })();
  try {
    await _gateState.inflight;
  } catch (e) {
  } finally {
    _gateState.inflight = null;
  }
  return !!(_gateState.at && Date.now() - _gateState.at < GATE_TTL_MS);
}

function isBlockedResponse(got, body) {
  var text = body != null ? body : got && got.body;
  return (
    (got && (got.status === 403 || got.status === 429)) ||
    isCloudflareChallenge(text) ||
    (got && got.error && isForbiddenError(got.error))
  );
}

async function fetchJson(pathOrUrl, opt) {
  opt = opt || {};
  var url = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : SITE + pathOrUrl;
  var headers = apiHeaders(
    Object.assign(
      {
        Referer: opt.referer || SITE + "/",
      },
      opt.headers || {}
    )
  );

  // 不再每次前置门禁；Cookie 已带 site-gate。仅 403 时补门禁再试一次。
  var got =
    opt.method === "POST"
      ? await safePost(url, opt.body == null ? {} : opt.body, headers)
      : await safeGet(url, headers);

  // 1.0.6 修复：磁力接口 /api/works/{id}/magnets 匿名必 403（已实测），
  // 此前它的 403 会触发全局 markHardBlock 冷却 90 秒，导致之后点「类别」
  // 直接快速失败（跳过门禁重试），表现为「类别分类无法正常加载数据」。
  // 现在预期 403 的探测请求（opt.expected403）不再写全局冷却，也不浪费门禁请求。
  if (isBlockedResponse(got)) {
    if (opt.expected403) {
      throw got.error || new Error("expected 403: " + url);
    }
    // 冷却期内快速失败：被拦时不再「门禁+重试」，避免每次调用放大成 3-4 个请求
    if (inHardBlockBackoff()) {
      throw new Error(
        forbidHint(url) + "（拦截冷却剩 " + hardBlockRemainSec() + "s，跳过门禁重试）"
      );
    }
    // 门禁本身都没过就不必重试原请求了
    if (await softBrowseGate(true)) {
      got =
        opt.method === "POST"
          ? await safePost(url, opt.body == null ? {} : opt.body, headers)
          : await safeGet(url, headers);
    }
  }

  if (got.status === 401) {
    // 1.0.2：已去掉账号登录功能，401 直接报错，不再尝试自动登录
    throw new Error("站点要求登录（HTTP 401），本模块已去掉登录功能。url=" + url);
  }

  if (isBlockedResponse(got)) {
    // 429 按 Retry-After 退避（默认 120s），403 用 90s；都加一点抖动，避免整点齐发再被拦
    var ra = parseRetryAfterMs(got.res);
    var backoff = got.status === 429 ? Math.max(HARD_BLOCK_429_MS, ra || 0) : HARD_BLOCK_BACKOFF_MS;
    markHardBlock(backoff + Math.floor(Math.random() * 500));
    throw new Error(forbidHint(url));
  }

  var json = responseJson(got.res || { data: got.body });
  if (!json && got.body && typeof got.body === "object") json = got.body;
  if (!json) throw got.error || new Error("空 JSON: " + url);
  return json;
}

async function fetchHtml(pathOrUrl, referer) {
  var url = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : SITE + pathOrUrl;
  var got = await safeGet(url, htmlHeaders(referer || SITE + "/"));
  if (isBlockedResponse(got)) {
    if (inHardBlockBackoff()) {
      throw new Error(
        forbidHint(url) + "（拦截冷却剩 " + hardBlockRemainSec() + "s，跳过门禁重试）"
      );
    }
    // 门禁本身都没过就不必重试原请求了
    if (await softBrowseGate(true)) {
      got = await safeGet(url, htmlHeaders(referer || SITE + "/"));
    }
  }
  var html = typeof got.body === "string" ? got.body : String(got.body || "");
  if (isBlockedResponse(got, html)) {
    var ra2 = parseRetryAfterMs(got.res);
    var backoff2 = got.status === 429 ? Math.max(HARD_BLOCK_429_MS, ra2 || 0) : HARD_BLOCK_BACKOFF_MS;
    markHardBlock(backoff2 + Math.floor(Math.random() * 500));
    throw new Error(forbidHint(url));
  }
  if (!html || html.length < 200) throw got.error || new Error("空 HTML: " + url);
  return html;
}

function rscHeaders(referer, nextUrl) {
  return apiHeaders({
    Accept: "text/x-component",
    RSC: "1",
    Referer: referer || SITE + "/",
    // 必须指向当前类别路径；Next-Url=/ 且带 Prefetch 时会返回空壳 RSC（无 workId）
    "Next-Url": nextUrl || "/",
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
  });
}

function decodeRscText(text) {
  return String(text || "")
    .replace(/\\u002f/gi, "/")
    .replace(/\\\//g, "/");
}

function parseGenreRscPayload(text) {
  text = decodeRscText(text);
  var items = [];
  var seen = {};
  var meta = {};

  // 先建立 workId → cover/code 索引（字段顺序/嵌套不固定）
  var m;
  var reCover = /"workId":(\d+)[\s\S]{0,240}?"cover":"([^"]+)"/g;
  while ((m = reCover.exec(text))) {
    var id1 = m[1];
    if (!meta[id1]) meta[id1] = {};
    if (!meta[id1].cover) meta[id1].cover = cleanImage(m[2]);
  }
  var reCode = /"workId":(\d+)[\s\S]{0,2200}?"code":"([^"]+)"/g;
  while ((m = reCode.exec(text))) {
    var id2 = m[1];
    if (!meta[id2]) meta[id2] = {};
    if (!meta[id2].code) meta[id2].code = m[2];
  }
  // 列表主路径：出现 scope=list 的 work-card
  var reList = /"className":"work-card"[^\{]{0,80}"workId":(\d+)/g;
  while ((m = reList.exec(text))) {
    var wid = m[1];
    if (seen[wid]) continue;
    seen[wid] = true;
    var info = meta[wid] || {};
    items.push({
      workId: wid,
      coverUrl: info.cover || "",
      code: info.code || "",
      title: "",
      playable: false,
    });
  }
  if (items.length) return items;

  // 兜底：所有 workId+cover
  for (var id in meta) {
    if (!meta[id] || !meta[id].cover || seen[id]) continue;
    seen[id] = true;
    items.push({
      workId: id,
      coverUrl: meta[id].cover || "",
      code: meta[id].code || "",
      title: "",
      playable: false,
    });
  }
  return items;
}

function buildGenreRscPath(genreId, page) {
  // 1.0.9：RSC 也走 /genres 主路径（与列表页同源），_rsc 是 Next 客户端导航参数
  var parts = ["_rsc=" + Date.now().toString(36)];
  if (page > 1) parts.unshift("page=" + page);
  return "/genres?genre=" + encodeURIComponent(genreId) + "&" + parts.join("&");
}

function genrePathCandidates(genreId, page) {
  // 1.1.0：用户确认真实路径是 /genre/{id}（如 /genre/4111），403 是 WAF 拦
  // 请求上下文而非路径错误；/genres?genre 作备选（万一站点调整）
  var id = encodeURIComponent(genreId);
  var pq = page > 1 ? "&page=" + page : "";
  return [
    "/genre/" + id + (page > 1 ? "?page=" + page : ""),
    "/genres?genre=" + id + pq,
  ];
}

async function fetchGenreRsc(genreId, page) {
  // 1.0.7：直连 → 门禁+重试 → 强制 WebView 逐级兜底（类别页 403 门禁
  // 之外更严，实测详情 /work 能过而 /genre 过不去，最后用 requiresWebView
  // 让请求走真浏览器上下文）
  var path = buildGenreRscPath(genreId, page);
  var url = SITE + path;
  // Next-Url 必须与请求路径一致，指向 /genre 会返回空壳 RSC（无 workId）
  var nextUrl = "/genres?genre=" + encodeURIComponent(genreId);
  var hdrs = rscHeaders(SITE + "/", nextUrl);
  try {
    var got = await safeGetViaProxy(path, hdrs);
    if (!got) got = await safeGet(url, hdrs);
    if (isBlockedResponse(got)) {
      if (!inHardBlockBackoff() && (await softBrowseGate(true))) {
        got = await safeGet(url, hdrs);
      }
    }
    var body = typeof got.body === "string" ? got.body : String(got.body || "");
    if ((!body || body.indexOf("workId") === -1) && isBlockedResponse(got)) {
      // 最后兜底：强制 WebView 直取
      got = await safeGet(url, hdrs, { requiresWebView: true });
      body = typeof got.body === "string" ? got.body : String(got.body || "");
    }
    if (!body || body.length < 80 || body.indexOf("workId") === -1) {
      console.log("[javcosmos] genre RSC no payload, status=", got.status);
      return null;
    }
    var items = parseGenreRscPayload(body);
    return items.length ? items : null;
  } catch (e) {
    console.log("[javcosmos] genre RSC direct skip:", path, (e && e.message) || e);
    return null;
  }
}

/**
 * FANZA/DMM cid → 标准品番
 * 1piyo00241 → PIYO-241
 * h_068mxgs01451 → MXGS-1451
 * ssis00999 → SSIS-999
 * 42vrpn00022 → VRPN-22
 * 已是 PIYO-241 则原样规范化
 */
function normalizeCode(code) {
  code = getText(code).toUpperCase();
  if (!code) return "";

  // 已是标准品番（含数字片商前缀如 T28 / 3DSVR）
  var hy = code.match(/^([A-Z]{2,15}|T28|R18|3DSVR)-0*([0-9]+)([A-Z]?)$/);
  if (hy) return hy[1] + "-" + String(parseInt(hy[2], 10)) + (hy[3] || "");

  // 去掉包装：cid=、AI 重制后缀、非字母数字分隔
  code = code.replace(/^CID[=:]?/i, "");
  code = code.replace(/[-_]?AI$/i, "");
  // h_068mxgs01451 / h_1240milk00308
  code = code.replace(/^H_\d+/i, "");
  code = code.replace(/[^A-Z0-9]+/g, "");
  if (!code) return "";

  // 特殊：片商代号本身含数字
  var special = code.match(/^(T28|R18|3DSVR)0*([0-9]+)([A-Z]?)$/);
  if (special) {
    return special[1] + "-" + String(parseInt(special[2], 10)) + (special[3] || "");
  }

  // 典型 cid：可选开头数字(配信/片商区分) + 英字 + 零填充流水号 + 可选末尾字母
  // 1PIYO00241 / 42VRPN00022 / SSIS00999 / MXGS01451
  var m = code.match(/^(\d{0,4})([A-Z]{2,15})0*([0-9]{1,8})([A-Z]?)$/);
  if (m && m[2] && m[3] && String(parseInt(m[3], 10)) !== "0") {
    return m[2] + "-" + String(parseInt(m[3], 10)) + (m[4] || "");
  }

  // 兜底：已是 LETTERS-DIGITS
  if (/^[A-Z0-9]+-\d+[A-Z]?$/.test(code)) return code;
  return code;
}

function toLandscapeCover(u) {
  u = cleanImage(u);
  if (!u) return "";
  return u.replace(/ps\.jpg(\?|$)/i, "pl.jpg$1");
}

function toPortraitCover(u) {
  u = cleanImage(u);
  if (!u) return "";
  return u.replace(/pl\.jpg(\?|$)/i, "ps.jpg$1");
}

function stillsFromCover(cover, maxN) {
  cover = cleanImage(cover);
  var m = cover.match(/^(https?:\/\/[^?]+\/)([^\/]+)(pl|ps)\.jpg/i);
  if (!m) return [];
  var base = m[1];
  var id = m[2];
  var out = [];
  var n = Math.max(1, Math.min(Number(maxN) || 12, 16));
  for (var i = 1; i <= n; i++) out.push(base + id + "jp-" + i + ".jpg");
  return out;
}

function buildCoverBundle(cover, mode) {
  var landscape = toLandscapeCover(cover) || cleanImage(cover);
  var portrait = toPortraitCover(cover) || landscape;
  // 列表横图位：只填 backdropPath/coverUrl，不填 posterPath，避免走竖图位海报墙
  if (mode === "list") {
    return {
      coverUrl: landscape || undefined,
      backdropPath: landscape || undefined,
      posterPath: undefined,
      detailPoster: undefined,
    };
  }
  // 详情：顶部横图位 + 可选竖海报
  return {
    coverUrl: landscape || undefined,
    backdropPath: landscape || undefined,
    posterPath: portrait || landscape || undefined,
    detailPoster: portrait || landscape || undefined,
  };
}

function toVideoItem(row) {
  var workId = String(row.workId || "").replace(/[^\d]/g, "");
  var code = resolveItemCode(row);
  var link = buildOwnedLink(workId, code);
  var title = getText(row.title) || code || "作品 " + workId;
  if (code && title.toUpperCase().indexOf(code) !== 0) title = code + " " + title;
  var covers = buildCoverBundle(row.coverUrl || row.cover || "", "list");
  // 聚合工具依赖 id=纯番号（不能是 jv:…）；站点内部 workId 放 videoId / link
  // 列表一律横图位：backdropPath → coverUrl（不设 posterPath）
  var itemId = code || "";
  if (!itemId || /^(jv:|JV[:\-])/i.test(itemId)) itemId = workId;
  return {
    id: itemId,
    type: "url",
    mediaType: "movie",
    title: title,
    originalTitle: code || title,
    videoId: workId || undefined,
    coverUrl: covers.coverUrl,
    backdropPath: covers.backdropPath,
    releaseDate: getText(row.releaseDate) || undefined,
    description: row.description || (code ? "番号: " + code : undefined),
    link: link,
  };
}

function dedupeItems(list) {
  var out = [];
  var seen = {};
  for (var i = 0; i < list.length; i++) {
    var it = list[i];
    if (!it || !it.link || seen[it.link]) continue;
    seen[it.link] = true;
    out.push(it);
  }
  return out;
}

function itemsFromPool(works, offset, limit) {
  var items = [];
  works = works || [];
  for (var i = offset; i < works.length && items.length < limit; i++) {
    var w = works[i] || {};
    items.push(
      toVideoItem({
        workId: w.id,
        code: w.code_display || w.code,
        title: w.title_zh || w.title,
        coverUrl: w.cover_url || w.cover,
        releaseDate: w.delivery_date,
      })
    );
  }
  return dedupeItems(items);
}

function readPoolCache(maxAgeMs) {
  var ttl = Number(maxAgeMs) > 0 ? Number(maxAgeMs) : POOL_CACHE_TTL_MS;
  if (memoryPool.works.length && Date.now() - memoryPool.at < ttl) {
    return memoryPool.works;
  }
  try {
    var raw = Widget.storage && Widget.storage.get(POOL_CACHE_KEY);
    if (!raw) return null;
    var obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || !Array.isArray(obj.works)) return null;
    if (Date.now() - Number(obj.at || 0) > ttl) return null;
    memoryPool = { at: Number(obj.at || Date.now()), works: obj.works };
    return obj.works;
  } catch (e) {
    return null;
  }
}

function writePoolCache(works) {
  memoryPool = { at: Date.now(), works: works || [] };
  try {
    if (Widget.storage && typeof Widget.storage.set === "function") {
      Widget.storage.set(
        POOL_CACHE_KEY,
        JSON.stringify({ at: memoryPool.at, works: memoryPool.works })
      );
    }
  } catch (e) {}
}

async function fetchRandomPoolWorks(force, maxAgeMs) {
  if (!force) {
    var cached = readPoolCache(maxAgeMs);
    if (cached && cached.length) return cached;
  }
  if (_poolInflight) return _poolInflight;
  _poolInflight = (async function () {
    // 1.5.0：去掉 ?t= 时间戳缓存破坏，本地 30 分钟缓存已足够；时间戳只会逼网关每次回源
    var json = await fetchJson("/api/works/random-pool");
    var works = (json && json.works) || [];
    writePoolCache(works);
    return works;
  })();
  try {
    return await _poolInflight;
  } finally {
    _poolInflight = null;
  }
}

function shuffleInPlace(list) {
  var arr = list || [];
  for (var i = arr.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function readRecentDrawIds() {
  try {
    var raw = Widget.storage && Widget.storage.get("jv.random.recent.v1");
    var arr = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch (e) {
    return [];
  }
}

function writeRecentDrawIds(ids) {
  try {
    if (Widget.storage && typeof Widget.storage.set === "function") {
      Widget.storage.set("jv.random.recent.v1", JSON.stringify((ids || []).slice(0, 60)));
    }
  } catch (e) {}
}

/** 对齐官网抽一部：从 random-pool 客户端随机抽 N 部，尽量避开刚抽过的 */
function pickRandomWorks(works, count) {
  works = (works || []).slice();
  if (!works.length) return [];
  count = Math.max(1, Math.min(48, Number(count) || 1));
  var recent = readRecentDrawIds();
  var recentSet = {};
  for (var r = 0; r < recent.length; r++) recentSet[recent[r]] = 1;

  shuffleInPlace(works);
  var preferred = [];
  var fallback = [];
  for (var i = 0; i < works.length; i++) {
    var w = works[i] || {};
    var id = String(w.id || "");
    if (!id) continue;
    if (recentSet[id]) fallback.push(w);
    else preferred.push(w);
  }
  var picked = preferred.concat(fallback).slice(0, count);
  var pickedIds = picked.map(function (w) {
    return String(w.id);
  });
  writeRecentDrawIds(pickedIds.concat(recent));
  return picked;
}

async function fetchCardsFull(workId) {
  // /api/cards 完整 JSON：{works:{...}, actresses:{...}, makers:{...}}。
  // 实测（2026-11-23，w=1 / w=472401）actresses/makers 目前都是空对象，
  // 详情仍需 HTML 补女优和片商；这里原样带回，站点以后填了这两个表，
  // 详情就能直接用 API，不用改请求逻辑。
  var json = await fetchJson("/api/cards?w=" + encodeURIComponent(workId), {
    referer: SITE + "/work/" + workId,
  });
  return json || {};
}

async function fetchCardsDetail(workId) {
  var json = await fetchCardsFull(workId);
  var works = (json && json.works) || {};
  return {
    card: works[String(workId)] || works[workId] || null,
    actresses: (json && json.actresses) || {},
    makers: (json && json.makers) || {},
  };
}

// /api/cards 的 actresses/makers 表是 {id: 名字} 或 {id: {name/title}}，
// 实测一直是空对象所以具体形状未验证，这里两种形状都兼容，取不到就返回空。
function linksFromApiMap(map) {
  var out = [];
  map = map || {};
  for (var k in map) {
    if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
    var v = map[k];
    var title =
      typeof v === "string" ? getText(v) : getText(v && (v.name || v.title || v.title_zh));
    if (!title) continue;
    out.push({ id: String(k), title: title });
  }
  return out;
}

async function fetchCardsBatch(workIds) {
  workIds = (workIds || []).filter(Boolean);
  if (!workIds.length) return {};
  var key = workIds.join(",");
  if (_cardsInflight[key]) return _cardsInflight[key];
  _cardsInflight[key] = (async function () {
    var json = await fetchJson("/api/cards?w=" + encodeURIComponent(key), {
      referer: SITE + "/",
    });
    return (json && json.works) || {};
  })();
  try {
    return await _cardsInflight[key];
  } finally {
    delete _cardsInflight[key];
  }
}

/** 从详情页 HTML/RSC 载荷里直接抽磁力（API 匿名 403 时的兜底，不发额外请求） */
function parseMagnetsFromHtml(html) {
  var out = [];
  if (!html) return out;
  var re = /magnet:\?xt=urn:btih:([0-9a-fA-F]{32,40})/g;
  var seen = {};
  var m;
  while ((m = re.exec(html))) {
    var hash = m[1].toLowerCase();
    if (seen[hash]) continue;
    seen[hash] = 1;
    var tail = html.slice(re.lastIndex, re.lastIndex + 400);
    var sizeMatch = tail.match(/(\d+(?:\.\d+)?)\s?(TB|GB|MB)/i);
    var qMatch = tail.match(/(4K|2160|1080|720)/i);
    out.push({
      magnet: "magnet:?xt=urn:btih:" + hash,
      hash: hash,
      title: "",
      size: sizeMatch ? sizeMatch[1] + sizeMatch[2].toUpperCase() : "",
      quality: qMatch ? qMatch[1] : "",
    });
  }
  return out;
}

/** Sukebei（nyaa）RSS 兜底：免登录公共源，按番号搜种子并构造磁力 */
function parseSukebeiRss(xml) {
  var out = [];
  if (!xml) return out;
  var items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  for (var i = 0; i < items.length && out.length < 30; i++) {
    var it = items[i];
    var hash = (it.match(/<nyaa:infoHash>([0-9a-fA-F]{32,40})<\/nyaa:infoHash>/) || [])[1];
    if (!hash) continue;
    hash = hash.toLowerCase();
    var title = (it.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "";
    var size = (it.match(/<nyaa:size>([\s\S]*?)<\/nyaa:size>/) || [])[1] || "";
    var seeders = (it.match(/<nyaa:seeders>(\d+)<\/nyaa:seeders>/) || [])[1] || "0";
    title = title.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
    var quality = (title.match(/(4K|2160|1080|720)/i) || [])[1] || "";
    out.push({
      magnet: "magnet:?xt=urn:btih:" + hash + "&dn=" + encodeURIComponent(title),
      hash: hash,
      title: title,
      size: size,
      seeders: seeders,
      quality: quality,
    });
  }
  return out;
}

async function fetchMagnetsFromSukebei(code) {
  try {
    var q = getText(code);
    if (!q) return [];
    var url =
      "https://sukebei.nyaa.si/?page=rss&q=" +
      encodeURIComponent(q) +
      "&s=size&o=desc";
    var resp = await Widget.http.get(url, {
      headers: { "user-agent": "Mozilla/5.0", accept: "application/rss+xml, application/xml, text/xml, */*" },
      timeout: 15000,
    });
    var xml = resp && (typeof resp.data === "string" ? resp.data : resp.body || resp.text || "");
    return parseSukebeiRss(xml);
  } catch (e) {
    console.log("[javcosmos] sukebei skip:", (e && e.message) || e);
    return [];
  }
}

async function fetchMagnets(workId) {
  try {
    var json = await fetchJson("/api/works/" + encodeURIComponent(workId) + "/magnets", {
      referer: SITE + "/work/" + workId,
      // 该接口匿名必 403（实测确认），属预期失败：不触发全局拦截冷却、不再试门禁
      expected403: true,
    });
    // 响应结构未核实过（匿名测到 403，没见过真 JSON）：兼容多种包法与字段名
    var list = null;
    if (Array.isArray(json)) list = json;
    else if (json && Array.isArray(json.items)) list = json.items;
    else if (json && Array.isArray(json.data)) list = json.data;
    else if (json && Array.isArray(json.results)) list = json.results;
    else if (json && Array.isArray(json.magnets)) list = json.magnets;
    if (!list) return [];
    return list
      .map(function (it) {
        it = it || {};
        var m = getText(it.magnet || it.magnet_link || it.magnetLink || it.url || it.link);
        if (!m) {
          var h = getText(it.hash || it.infohash || it.id);
          if (/^[0-9a-fA-F]{32,40}$/.test(h)) m = "magnet:?xt=urn:btih:" + h.toLowerCase();
        }
        if (m) it.magnet = m;
        return it;
      })
      .filter(function (it) {
        return !!getText(it.magnet);
      });
  } catch (e) {
    console.log("[javcosmos] magnets skip:", (e && e.message) || e);
    return [];
  }
}

function parseSizeToMb(sizeText) {
  var s = getText(sizeText).toUpperCase().replace(/,/g, "");
  if (!s) return 0;
  var m = s.match(/([\d.]+)\s*(TB|GB|MB|KB|B)?/);
  if (!m) return 0;
  var n = Number(m[1]);
  if (!isFinite(n)) return 0;
  var unit = m[2] || "MB";
  if (unit === "TB") return n * 1024 * 1024;
  if (unit === "GB") return n * 1024;
  if (unit === "MB") return n;
  if (unit === "KB") return n / 1024;
  return n / (1024 * 1024);
}

/** LTX（AI 无码破解）磁力：按独立单词识别（与 javdb / javranking 一致） */
function magnetHasLtx(item) {
  item = item || {};
  var magnet = getText(item.magnet || item.url || item.link);
  var dn = "";
  try { dn = decodeURIComponent(magnet.replace(/\+/g, " ")); } catch (e) { dn = magnet; }
  return /(?:^|[^a-z])ltx(?:[^a-z]|$)/i.test([item.title, item.name, dn].map(getText).join(" "));
}

function sortMagnetsBySizeDesc(items) {
  // LTX（AI 无码破解）磁力置顶（与 javdb 同步），其余仍按体积从大到小
  return (items || []).slice().sort(function (a, b) {
    var ltxDiff = (magnetHasLtx(b) ? 1 : 0) - (magnetHasLtx(a) ? 1 : 0);
    if (ltxDiff) return ltxDiff;
    return parseSizeToMb(b && b.size) - parseSizeToMb(a && a.size);
  });
}

function buildMagnetRelatedItems(items, ctx) {
  ctx = ctx || {};
  var cover = ctx.cover || "";
  var list = sortMagnetsBySizeDesc(items).slice(0, 20);
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var it = list[i] || {};
    var magnet = getText(it.magnet || it.url || it.link);
    if (!magnet) continue;
    var hash = extractMagnetHash(magnet);
    if (!hash) continue;
    var bits = [];
    if (it.quality) bits.push(it.quality);
    if (it.subtitle) bits.push("字幕");
    if (it.uncensored) bits.push("无码");
    var name = bits.join(" / ") || getText(it.title) || "磁力 " + (i + 1);
    if (magnetHasLtx(it)) name = "LTX · " + name;
    var sizeText = getText(it.size);
    cacheMagnet(hash, {
      magnet: magnet,
      hash: hash,
      name: name,
      size: sizeText,
      quality: it.quality || "",
      code: ctx.code || "",
      title: ctx.title || "",
      cover: cover || "",
      workId: ctx.workId || "",
    });
    var magCover = toLandscapeCover(cover) || cleanImage(cover) || undefined;
    out.push({
      id: hash,
      type: "url",
      mediaType: "movie",
      title: name,
      description: sizeText || undefined,
      link: MAGNET_LINK_PREFIX + hash,
      coverUrl: magCover,
      backdropPath: magCover,
    });
  }
  return out;
}

function extractLinks(html, kind) {
  var re =
    kind === "genre"
      ? /href="(\/(?:(?:zh-CN|zh-Hant|en|ja)\/)?genre\/(\d+)[^"]*)"[^>]*>([^<]{1,40})</gi
      : kind === "actress"
        ? /href="(\/(?:(?:zh-CN|zh-Hant|en|ja)\/)?actress\/(\d+)[^"]*)"[^>]*>([^<]{1,40})</gi
        : /href="(\/(?:(?:zh-CN|zh-Hant|en|ja)\/)?maker\/(\d+)[^"]*)"[^>]*>([^<]{1,40})</gi;
  var out = [];
  var seen = {};
  var m;
  while ((m = re.exec(html))) {
    var id = m[2];
    var title = getText(m[3]);
    if (!id || !title || seen[id]) continue;
    if (/浏览验证|请稍等|加载中/.test(title)) continue;
    seen[id] = true;
    out.push({ id: id, title: title });
  }
  return out;
}

function extractStillsFromHtml(html) {
  var out = [];
  var seen = {};
  var re = /https?:\/\/awsimgsrc\.dmm\.co\.jp[^"'\s>]+jp-\d+\.jpg/gi;
  var m;
  while ((m = re.exec(html))) {
    var u = cleanImage(m[0]);
    if (!u || seen[u]) continue;
    seen[u] = true;
    out.push(u);
  }
  return out;
}

function parseGenreWorkCards(html) {
  html = String(html || "");
  var items = [];
  var seen = {};
  var m;

  // 标准卡片：属性顺序以官网为准，但放宽匹配
  var re =
    /<a\b([^>]*\bwork-card\b[^>]*)>([\s\S]*?)<\/a>/gi;
  while ((m = re.exec(html))) {
    var attrs = m[1] || "";
    var inner = m[2] || "";
    var hm = attrs.match(/href="\/(?:(?:zh-CN|zh-Hant|en|ja)\/)?work\/(\d+)"/i);
    if (!hm) continue;
    var workId = hm[1];
    if (seen[workId]) continue;
    seen[workId] = true;
    var playable = /data-work-playable="true"/i.test(attrs);
    var alt = "";
    var am = inner.match(/alt="([^"]*?)"/i);
    if (am) alt = getText(am[1]).replace(/\s*封面$/, "");
    var code = "";
    var title = alt;
    var cm = alt.match(/^([A-Z0-9]+-\d+[A-Z]?)\s*(.*)$/i);
    if (cm) {
      code = normalizeCode(cm[1]) || cm[1];
      title = getText(cm[2]) || alt;
    }
    var src = "";
    var sm = inner.match(/src="(https?:\/\/[^"]+)"/i);
    if (sm) src = cleanImage(sm[1]);
    // 1.1.3：卡片自带标题（h3，日文/中文原题）与日期（work-card-bottom span），
    // alt 里只有番号；优先用 h3，缺了再退回 alt 尾巴
    var h3 = inner.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
    if (h3) {
      var h3t = getText(h3[1]);
      if (h3t) title = h3t;
    }
    var dm = inner.match(/work-card-bottom[\s\S]{0,120}?<span[^>]*>([^<]{6,20})<\/span>/i);
    var date = dm ? getText(dm[1]) : "";
    items.push({
      workId: workId,
      code: code,
      title: title || code || "作品 " + workId,
      coverUrl: src,
      releaseDate: date,
      playable: playable,
    });
  }
  if (items.length) return items;

  // fallback: href + cover nearby
  var re2 =
    /href="\/(?:(?:zh-CN|zh-Hant|en|ja)\/)?work\/(\d+)"[\s\S]{0,800}?src="(https?:\/\/[^"]+?(?:pl|ps)\.jpg[^"]*)"/gi;
  while ((m = re2.exec(html))) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    items.push({
      workId: m[1],
      code: "",
      title: "作品 " + m[1],
      coverUrl: cleanImage(m[2]),
      playable: false,
    });
  }
  return items;
}

var _genreLastStatus = 0;

async function fetchGenreHtmlCards(genreId, page) {
  var _genreCacheKey = "jc.genre." + genreId + "." + page;
  _genreLastStatus = 0;
  try {
    var _raw = Widget.storage && Widget.storage.get(_genreCacheKey);
    if (_raw) {
      var _obj = typeof _raw === "string" ? JSON.parse(_raw) : _raw;
      if (_obj && Array.isArray(_obj.items) && Date.now() - Number(_obj.at || 0) < 30 * 60 * 1000) return _obj.items;
    }
  } catch (e) {}
  // 直连：先打主路径，失败再试 /zh-CN/ 前缀路径；每条路径
  // 直连 → 门禁+重试 → 强制 WebView 三级兜底（1.0.7）
  var paths = genrePathCandidates(genreId, page);
  var best = [];
    for (var j = 0; j < paths.length; j++) {
    try {
      var html = null;
      // 1.1.0：配置了反代先走反代（Worker 从 CF 边缘回源，过 WAF）
      var got = await safeGetViaProxy(paths[j], htmlHeaders(SITE + "/"));
      if (!got) got = await safeGet(SITE + paths[j], htmlHeaders(SITE + "/"));
      _genreLastStatus = got.status || _genreLastStatus;
      if (!isBlockedResponse(got)) {
        html = typeof got.body === "string" ? got.body : "";
      } else {
        if (!inHardBlockBackoff() && (await softBrowseGate(true))) {
          got = await safeGet(SITE + paths[j], htmlHeaders(SITE + "/"));
          _genreLastStatus = got.status || _genreLastStatus;
        }
        if (!isBlockedResponse(got)) {
          html = typeof got.body === "string" ? got.body : "";
        } else {
          // 最后兜底：强制 WebView 直取（走真浏览器上下文，绕过指纹拦截）
          got = await safeGet(SITE + paths[j], htmlHeaders(SITE + "/"), { requiresWebView: true });
          _genreLastStatus = got.status || _genreLastStatus;
          if (!isBlockedResponse(got)) {
            html = typeof got.body === "string" ? got.body : "";
          }
        }
      }
      if (html) {
        var htmlCards = parseGenreWorkCards(html);
        if (!htmlCards.length && html.indexOf("workId") !== -1) {
          htmlCards = parseGenreRscPayload(html);
        }
        if (htmlCards.length > best.length) best = htmlCards;
        // 拿到 ≥1 张即收手：末页/小类目本来就可能只有几条，不再换路径重打
        if (best.length > 0) {
          try { Widget.storage.set(_genreCacheKey, JSON.stringify({ at: Date.now(), items: best })); } catch (e4) {}
          return best;
        }
      }
    } catch (e3) {
      console.log("[javcosmos] genre direct skip:", paths[j], (e3 && e3.message) || e3);
    }
  }
  console.log("[javcosmos] genre all paths failed, lastStatus=", _genreLastStatus);
  return best.length ? best : null;
}

function genreTitleById(id) {
  id = String(id || "");
  return GENRE_TITLE_MAP[id] || id;
}

function resolveGenreId(params) {
  params = params || {};
  var raw = params.genreId != null ? params.genreId : params.genre_id;
  if (raw && typeof raw === "object") {
    raw = raw.value != null ? raw.value : raw.id != null ? raw.id : raw.title;
  }
  raw = getText(raw);
  if (!raw) return "";
  // "id|title" or plain id
  if (raw.indexOf("|") >= 0) raw = raw.split("|")[0];
  if (/^\d+$/.test(raw)) return raw;
  // title match
  for (var id in GENRE_TITLE_MAP) {
    if (GENRE_TITLE_MAP[id] === raw) return id;
  }
  return "";
}

function filterWorksByKeyword(works, keyword) {
  keyword = getText(keyword).toLowerCase();
  if (!keyword) return works || [];
  var out = [];
  for (var i = 0; i < (works || []).length; i++) {
    var w = works[i] || {};
    var hay = [w.code_display, w.code, w.title, w.title_zh, w.actress && w.actress.name]
      .map(function (x) {
        return getText(x).toLowerCase();
      })
      .join(" ");
    if (hay.indexOf(keyword) !== -1) out.push(w);
  }
  return out;
}

async function loadApiPage(params) {
  params = params || {};
  var works = await fetchRandomPoolWorks(false);
  var size = pageSize(params);
  var page = pageNum(params);
  return itemsFromPool(works, (page - 1) * size, size);
}

async function loadDiscover(params) {
  try {
    params = params || {};
    rememberParams(params);
    return await loadApiPage(params);
  } catch (error) {
    console.error("[javcosmos/loadDiscover] 失败:", error.message || error);
    throw error;
  }
}

async function loadRankings(params) {
  try {
    params = params || {};
    rememberParams(params);
    var works = await fetchRandomPoolWorks(false);
    var size = pageSize(params);
    var page = pageNum(params);
    var offset = ((page - 1) * size + 40) % Math.max(works.length, 1);
    return itemsFromPool(works, offset, size);
  } catch (error) {
    console.error("[javcosmos/loadRankings] 失败:", error.message || error);
    throw error;
  }
}

async function loadRandom(params) {
  try {
    params = params || {};
    rememberParams(params);
    var count = Math.max(1, Math.min(48, Number(params.count || 1) || 1));
    // 与官网「抽一部」同源；但池 5 分钟内复用（抽取本身是客户端随机的），
    // 原先每次强制拉 random-pool，连续抽会反复敲站点
    var works = await fetchRandomPoolWorks(false, RANDOM_DRAW_POOL_MAX_AGE_MS);
    var picked = pickRandomWorks(works, count);
    return dedupeItems(
      picked.map(function (w) {
        return toVideoItem({
          workId: w.id,
          code: w.code_display || w.code,
          title: w.title_zh || w.title,
          coverUrl: w.cover_url || w.cover,
          releaseDate: w.delivery_date,
          description: "今晚看什么 · 抽一部",
        });
      })
    );
  } catch (error) {
    console.error("[javcosmos/loadRandom] 失败:", error.message || error);
    throw error;
  }
}

async function loadGenreWorks(params) {
  try {
    params = params || {};
    rememberParams(params);
    var genreId = resolveGenreId(params);
    if (!genreId) {
      console.warn("[javcosmos/loadGenreWorks] 未选择类别");
      return [];
    }
    var page = pageNum(params);
    var cards = null;

    // 类别页：直连拉取（代理 Worker 已去掉）；403 时靠 fetchHtml 的 WebView 门禁重试
    try {
      cards = await fetchGenreHtmlCards(genreId, page);
      console.log(
        "[javcosmos] genre direct HTML id=",
        genreId,
        "page=",
        page,
        "n=",
        cards ? cards.length : 0
      );
    } catch (e2) {
      console.log("[javcosmos] genre direct HTML skip:", (e2 && e2.message) || e2);
    }

    // 完全没拿到卡片才补直连 RSC（原先 <8 条就补，末页只有几条时会白打请求）
    if (!cards || !cards.length) {
      try {
        var rscCards = await fetchGenreRsc(genreId, page);
        if (rscCards && rscCards.length > (cards ? cards.length : 0)) {
          cards = rscCards;
          console.log("[javcosmos] genre direct RSC id=", genreId, "n=", cards.length);
        }
      } catch (e) {
        console.log("[javcosmos] genre direct RSC skip:", (e && e.message) || e);
      }
    }

    // 不再用 random-pool 按类别名关键词弱过滤（只会得到四五部，误导用户）
    if (!cards || !cards.length) {
      throw new Error(
        "类别 " +
          genreId +
          "(" +
          genreTitleById(genreId) +
          ") 第 " +
          page +
          " 页加载失败（已试直连/门禁/强制 WebView 三级）。最后状态 HTTP " +
          _genreLastStatus +
          "。若持续失败请把此提示发我排查。"
      );
    }

    var size = pageSize(params);
    // 先切页再补齐：只对本页将展示的 size 条调 /api/cards（原先固定 enrich 48 条）
    var shown = cards.slice(0, size);
    // 1.1.2 提速：类别页 HTML 本来就带番号/封面/标题/日期，仅当本页有缺封面
    // 或缺标题的条目才调 /api/cards 补齐（该请求实测 10s+，是列表加载慢的主因之一）
    var needEnrich = shown.some(function (c) { return !c.coverUrl || !c.title; });
    if (needEnrich) {
      try {
      var batch = await fetchCardsBatch(
        shown.map(function (c) {
          return c.workId;
        })
      );
      for (var i = 0; i < shown.length; i++) {
        var c = shown[i];
        var rich = batch[String(c.workId)] || batch[c.workId];
        if (!rich) continue;
        if (rich.cover) c.coverUrl = rich.cover;
        if (rich.title_zh || rich.title) c.title = rich.title_zh || rich.title;
        if (rich.code) c.code = normalizeCode(rich.code) || rich.code;
      }
    } catch (e3) {
      console.log("[javcosmos] genre cards enrich skip:", (e3 && e3.message) || e3);
    }
    }

    var items = [];
    for (var j = 0; j < shown.length; j++) {
      var row = shown[j];
      var desc = "类别: " + genreTitleById(genreId);
      // 1.1.3：卡片自带的发行日期放进描述（原来只有类别名）
      if (row.releaseDate) desc = row.releaseDate + " · " + desc;
      items.push(
        toVideoItem({
          workId: row.workId,
          code: row.code,
          title: row.title || row.code || "作品 " + row.workId,
          coverUrl: row.coverUrl,
          releaseDate: row.releaseDate || undefined,
          description: desc,
        })
      );
    }
    return dedupeItems(items);
  } catch (error) {
    console.error("[javcosmos/loadGenreWorks] 失败:", error.message || error);
    throw error;
  }
}

async function searchJavverse(params) {
  try {
    params = params || {};
    rememberParams(params);
    var keyword = getText(params.keyword);
    if (!keyword) return [];
    var works = await fetchRandomPoolWorks(false);
    var filtered = filterWorksByKeyword(works, keyword);
    if (!filtered.length) {
      // 池内未命中才补拉一次；5 分钟内拉过的不再重复打
      works = await fetchRandomPoolWorks(false, RANDOM_DRAW_POOL_MAX_AGE_MS);
      filtered = filterWorksByKeyword(works, keyword);
    }
    var size = pageSize(params);
    var page = pageNum(params);
    return itemsFromPool(filtered, (page - 1) * size, size);
  } catch (error) {
    console.error("[javcosmos/search] 失败:", error.message || error);
    throw error;
  }
}


async function loadMagnetDetail(owned, params) {
  if (typeof handleGuangyaMagnetSave === "function") {
    return await handleGuangyaMagnetSave(owned.hash, params || lastRequestParams || {});
  }
  var cached = readMagnetCache(owned.hash);
  if (!cached || !cached.magnet) return null;
  var magCover = toLandscapeCover(cached.cover) || cleanImage(cached.cover) || undefined;
  return {
    id: owned.hash,
    type: "url",
    title: cached.name || cached.code || "磁力",
    link: MAGNET_LINK_PREFIX + owned.hash,
    description: getText(cached.size) || undefined,
    coverUrl: magCover,
    backdropPath: magCover,
  };
}

/** 1.1.4：按番号反查 workId（聚合模块只传番号 id 时的详情解析）。
 *  站内搜索页 /search?q=<番号> 实测 200 且结果含 /work/<id> 链接；
 *  经反代拉取，逐个候选用 /api/cards 校验番号一致才采纳（防模糊匹配）。 */
async function resolveWorkIdByCode(code) {
  code = normalizeCode(code);
  if (!code) return "";
  try {
    var path = "/search?q=" + encodeURIComponent(code);
    var html = "";
    var got = await safeGetViaProxy(path, htmlHeaders(SITE + "/"));
    if (got && !isBlockedResponse(got)) {
      html = typeof got.body === "string" ? got.body : "";
    }
    if (!html) html = await fetchHtml(path, SITE + "/");
    if (!html) return "";
    var ids = [];
    var re = /href="\/work\/(\d+)"/gi;
    var m;
    var seen = {};
    while ((m = re.exec(html))) {
      if (!seen[m[1]]) {
        seen[m[1]] = 1;
        ids.push(m[1]);
      }
    }
    for (var i = 0; i < ids.length && i < 5; i++) {
      try {
        var card = await fetchCardsDetail(ids[i]);
        var c = card && card.card && card.card.code;
        console.log("[javcosmos] code→workId candidate:", ids[i], "code=", c, "want=", code);
        if (normalizeCode(c) === code) return ids[i];
      } catch (e2) {}
    }
  } catch (e) {
    console.log("[javcosmos] code→workId search skip:", (e && e.message) || e);
  }
  return "";
}

async function loadDetail(link, params) {  try {
    params = params || lastRequestParams || {};
    rememberParams(params);
    var owned = parseOwnedLink(link != null ? link : params.link || params.id);
    if (!owned) return null;
    if (owned.kind === "magnet") {
      return await loadMagnetDetail(owned, params);
    }

    var workId = owned.workId || "";
    var card = null;
    var cardActresses = {};
    var cardMakers = {};
    if (workId) {
      var cardRes = await fetchCardsDetail(workId);
      card = cardRes && cardRes.card;
      cardActresses = (cardRes && cardRes.actresses) || {};
      cardMakers = (cardRes && cardRes.makers) || {};
    }
    if (!card && owned.code) {
      // 宿主/聚合只传了番号：先站内搜索反查 workId（1.1.4，分类作品不在
      // random-pool 里时此前直接返回 null，聚合模块拿不到详情/id）
      try {
        var sid = await resolveWorkIdByCode(owned.code);
        if (sid) workId = String(sid);
      } catch (eS) {
        console.log("[javcosmos] code→workId search skip:", (eS && eS.message) || eS);
      }
      if (workId && !card) {
        var cardRes0 = await fetchCardsDetail(workId);
        card = cardRes0 && cardRes0.card;
        cardActresses = (cardRes0 && cardRes0.actresses) || {};
        cardMakers = (cardRes0 && cardRes0.makers) || {};
      }
      if (!card) {
        // 搜索没命中再退到作品池反查
        try {
          var pool = await fetchRandomPoolWorks(false);
        var hit = null;
        var want = owned.code;
        for (var pi = 0; pi < pool.length; pi++) {
          var pw = pool[pi] || {};
          var pc = resolveItemCode(pw);
          if (pc && pc === want) {
            hit = pw;
            break;
          }
        }
        if (hit && hit.id) {
          workId = String(hit.id);
          var cardRes2 = await fetchCardsDetail(workId);
          card = cardRes2 && cardRes2.card;
          cardActresses = (cardRes2 && cardRes2.actresses) || {};
          cardMakers = (cardRes2 && cardRes2.makers) || {};
          if (!card) {
            card = {
              code: hit.code_display || hit.code || want,
              title: hit.title_zh || hit.title || want,
              cover: hit.cover_url || hit.cover || "",
            };
          }
        }
      } catch (e0) {
        console.log("[javcosmos] code→workId skip:", (e0 && e0.message) || e0);
      }
      }
    }
    if (!card || !workId) return null;

    var code =
      resolveItemCode({
        code: card.code || card.code_display || owned.code || params.id || params.code,
        title: card.title_zh || card.title,
        coverUrl: card.cover,
      }) || owned.code || "";
    var title = card.title_zh || card.title || code;
    var covers = buildCoverBundle(card.cover || "", "detail");
    var ownedLink = buildOwnedLink(workId, code);

    // HTML（女优/类别/剧照）与磁力互不依赖，并行拉取，避免串行加倍耗时
    var html = "";
    var magnets = [];
    var detailPair = await Promise.all([
      (async function () {
        try {
          return await fetchHtml("/work/" + workId, SITE + "/");
        } catch (e) {
          console.log("[javcosmos] detail html skip:", (e && e.message) || e);
          return "";
        }
      })(),
      fetchMagnets(workId),
    ]);
    html = detailPair[0] || "";
    magnets = detailPair[1] || [];
    // 磁力 API 匿名 403 → 从详情页 HTML/RSC 载荷兜底抽取
    if (!magnets.length && html) magnets = parseMagnetsFromHtml(html);
    // HTML 也没有 → Sukebei RSS 按番号搜种子（免登录公共源）
    if (!magnets.length && code) magnets = await fetchMagnetsFromSukebei(code);

    var genres = extractLinks(html, "genre");
    var actresses = extractLinks(html, "actress");
    var makers = extractLinks(html, "maker");
    var stills = extractStillsFromHtml(html);
    // API 兜底，不发新请求：cards 的 actresses/makers 表（实测目前是空的，
    // 站点填了就能用），再退到 random-pool 本地缓存里这部作品的 actress。
    if (!actresses.length) actresses = linksFromApiMap(cardActresses);
    if (!makers.length) makers = linksFromApiMap(cardMakers);
    if (!actresses.length) {
      try {
        var cachedPool = readPoolCache() || [];
        for (var pi2 = 0; pi2 < cachedPool.length; pi2++) {
          var pw2 = cachedPool[pi2] || {};
          if (String(pw2.id || "") === String(workId) && pw2.actress && pw2.actress.id) {
            actresses = [{ id: String(pw2.actress.id), title: getText(pw2.actress.name) }];
            break;
          }
        }
      } catch (e5) {}
    }
    if (!stills.length) stills = stillsFromCover(card.cover, 12);

    var relatedItems = buildMagnetRelatedItems(magnets, {
      workId: workId,
      code: code,
      title: title,
      cover: covers.backdropPath || covers.coverUrl,
    });

    var peoples = actresses.map(function (a) {
      return { id: String(a.id), title: a.title, role: "actress" };
    });

    var genreItems = genres.map(function (g) {
      return {
        id: String(g.id),
        title: genreTitleById(g.id) || g.title,
      };
    });

    var makerName = makers.length ? makers[0].title : "";
    if (makerName && !genreItems.some(function (g) { return g.title === makerName; })) {
      genreItems.unshift({ id: "maker:" + makers[0].id, title: makerName });
    }

    var descParts = [];
    if (code) descParts.push("番号: " + code);
    if (makerName) descParts.push("片商: " + makerName);
    if (magnets.length) descParts.push("磁力×" + magnets.length + "（相似作品区点击转存光鸭）");
    if (actresses.length) {
      descParts.push(
        "女优: " +
          actresses
            .slice(0, 4)
            .map(function (a) {
              return a.title;
            })
            .join(" / ")
      );
    }

    var detailId = code || "";
    if (!detailId || /^(jv:|JV[:\-])/i.test(detailId)) detailId = workId;
    return {
      id: detailId,
      type: "url",
      mediaType: "movie",
      title: code && String(title).toUpperCase().indexOf(code) !== 0 ? code + " " + title : title,
      originalTitle: code || title,
      videoId: workId,
      link: ownedLink,
      coverUrl: covers.coverUrl,
      posterPath: covers.posterPath,
      detailPoster: covers.detailPoster,
      backdropPath: covers.backdropPath,
      backdropPaths: stills.length ? stills : undefined,
      description: descParts.join(" · ") || undefined,
      genreItems: genreItems.length ? genreItems : undefined,
      genreTitle: makerName || undefined,
      peoples: peoples.length ? peoples : undefined,
      relatedItems: relatedItems.length ? relatedItems : undefined,
    };
  } catch (error) {
    console.error("[javcosmos/loadDetail] 失败:", error.message || error);
    throw error;
  }
}

function ensureDirectPlayUrl(playlistUrl) {
  var u = getText(playlistUrl);
  if (!u) return "";
  if (u.indexOf("direct=") === -1) u += (u.indexOf("?") >= 0 ? "&" : "?") + "direct=1";
  return u;
}

function decodeTicketPayload(ticket) {
  try {
    var part = String(ticket || "").split(".")[0] || "";
    if (!part) return null;
    var b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    // atob may be unavailable in some runtimes
    var json;
    if (typeof atob === "function") {
      json = atob(b64);
    } else if (typeof Buffer !== "undefined") {
      json = Buffer.from(b64, "base64").toString("utf8");
    } else {
      return null;
    }
    return JSON.parse(json);
  } catch (e) {
    return null;
  }
}

async function probePlayableStream(playlistUrl, workId) {
  var cacheKey = String(workId || "") + "|" + String(playlistUrl || "");
  var cachedProbe = _probeCache[cacheKey];
  if (cachedProbe && Date.now() - cachedProbe.at < 10 * 60 * 1000) return cachedProbe.result;
  var _probeResult = await probePlayableStreamInner(playlistUrl, workId);
  _probeCache[cacheKey] = { at: Date.now(), result: _probeResult };
  return _probeResult;
}

async function probePlayableStreamInner(playlistUrl, workId) {
  var playUrl = absUrl(ensureDirectPlayUrl(playlistUrl));
  try {
    var got = await safeGet(
      playUrl,
      apiHeaders({
        Accept: "application/vnd.apple.mpegurl,*/*",
        Referer: SITE + "/work/" + workId,
      })
    );
    var body = typeof got.body === "string" ? got.body : "";
    if (!body || body.indexOf("#EXTM3U") === -1) {
      return { ok: false, reason: "empty-or-non-m3u8", url: playUrl };
    }
    // 站点私有 #EXT-X-TOKEN，外置播放器无法解密分片，视为不可播
    if (/#EXT-X-TOKEN/i.test(body)) {
      return { ok: false, reason: "private-ext-x-token", url: playUrl };
    }
    var lines = body.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = getText(lines[i]);
      if (!line || line.charAt(0) === "#") continue;
      if (/\/api\/video\/media\/stream\?ticket=/i.test(line) || /\.m3u8/i.test(line)) {
        var mediaUrl = absUrl(ensureDirectPlayUrl(line));
        try {
          var mediaGot = await safeGet(
            mediaUrl,
            apiHeaders({
              Accept: "application/vnd.apple.mpegurl,*/*",
              Referer: SITE + "/work/" + workId,
            })
          );
          var mediaBody = typeof mediaGot.body === "string" ? mediaGot.body : "";
          if (/#EXT-X-TOKEN/i.test(mediaBody)) {
            return { ok: false, reason: "private-ext-x-token-media", url: mediaUrl };
          }
          if (mediaBody && mediaBody.indexOf("#EXTM3U") !== -1) {
            return { ok: true, url: mediaUrl };
          }
        } catch (e2) {}
        return { ok: true, url: mediaUrl };
      }
      // 直接分片 URL
      if (/^https?:\/\//i.test(line)) {
        return { ok: true, url: playUrl };
      }
    }
    return { ok: false, reason: "no-media-line", url: playUrl };
  } catch (e) {
    return { ok: false, reason: String((e && e.message) || e || "probe-failed"), url: playUrl };
  }
}

async function createPlaySession(workId) {
  var json = await fetchJson("/api/video/sessions", {
    method: "POST",
    body: { workId: Number(workId) },
    referer: SITE + "/work/" + workId,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  });
  if (!json || !json.success || !json.playlistUrl) {
    throw new Error((json && json.error) || "创建播放会话失败");
  }
  return json;
}

function playHeaders(workId) {
  var headers = {
    "User-Agent": UA,
    Referer: SITE + "/work/" + workId,
    Origin: SITE,
    Accept: "*/*",
    "X-Forward-Skip-Redirect-Probe": "1",
  };
  return headers;
}

async function loadResource(params) {
  try {
    params = params || {};
    rememberParams(params);
    var raw = params.link != null ? params.link : params.id;
    var owned = parseOwnedLink(raw);
    // 仅本站 jv: 作品；不按番号去光鸭网盘搜索
    if (!owned || owned.kind === "magnet") return [];
    if (!owned.workId && owned.kind === "code") {
      // 详情 id 为番号时，宿主可能把 id 当作 link 传入
      try {
        var detail = await loadDetail(owned.code, params);
        if (detail && detail.link) owned = parseOwnedLink(detail.link);
      } catch (e) {}
    }
    if (!owned || !owned.workId) return [];

    var sess;
    try {
      sess = await createPlaySession(owned.workId);
    } catch (e) {
      console.log("[javcosmos] 无在线播放会话，跳过播放源:", (e && e.message) || e);
      return [];
    }
    if (!sess || !sess.playlistUrl) return [];

    var probed = await probePlayableStream(sess.playlistUrl, owned.workId);
    if (!probed || !probed.ok) {
      console.log(
        "[javcosmos] 在线流不可被外置播放器播放，不返回播放源:",
        (probed && probed.reason) || "unknown"
      );
      return [];
    }

    var name = "JAV Verse";
    if (sess.variant) name += " · " + sess.variant;
    if (sess.code) name += " · " + normalizeCode(sess.code);

    return [
      {
        name: name,
        description: "HLS | workId=" + owned.workId,
        url: probed.url,
        customHeaders: playHeaders(owned.workId),
        headers: playHeaders(owned.workId),
        playerType: "app",
      },
    ];
  } catch (error) {
    console.error("[javcosmos/loadResource] 失败:", error.message || error);
    // 播放失败不抛错，避免详情页整页失败
    return [];
  }
}

/* ========================= 光鸭磁力转存（精简自 javdb） ========================= */
var GUANGYA_ACCOUNT_URL = "https://account.guangyapan.com";
var GUANGYA_API_BASE = "https://api.guangyapan.com";
var GUANGYA_SITE = "https://www.guangyapan.com";
var GUANGYA_CLIENT_ID = "aMe-8VSlkrbQXpUR";
var GUANGYA_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
var GY_LINK_PREFIX = "gy:";
var GY_ACCESS_STORE = "jv.guangya.access.v1";
var GY_DID_STORE = "jv.guangya.did.v1";
var _gyTokenRefreshInflight = null;
var GY_VIDEO_EXTS = { mp4: 1, mkv: 1, avi: 1, wmv: 1, mov: 1, m4v: 1, ts: 1, flv: 1, rmvb: 1, webm: 1, "3gp": 1 };
var GY_DEFAULT_BLOCK_PATTERNS = [
  "广告|推广|宣传|加群|更多资源|最新地址|影视大站|草榴|91porn|91\\.tv|1024\\.org|1024la|直播|社[區区]|情[報报]|信誉|uu美少女",
  "(?:^|[/\\\\_.\\-\\s])(?:sample|preview|trailer|预告|预览|样片|精彩花絮)(?:[/\\\\_.\\-\\s]|\\.|$)",
  "\\.(txt|url|nfo|htm|html|jpg|jpeg|png|gif|exe|apk|torrent)$",
];
var GY_AUTO_INDEX = 10000;

function gyRandomHex(len) {
  var out = "";
  for (var i = 0; i < len; i++) out += ((Math.random() * 16) | 0).toString(16);
  return out;
}

function gySafeText(v) {
  return String(v == null ? "" : v).replace(/\s+/g, " ").trim();
}

function gyNormalizeToken(token) {
  token = gySafeText(token);
  if (!token) return "";
  if (token.indexOf("gy.") === 0 || token.indexOf("gy-") === 0) return token;
  return token;
}

// shared.params.* 键需经 Widget.sharedCache 跨脚本共享（storage 是模块内存储）
function gySharedCacheParts(key) {
  var prefix = "shared.params.";
  return String(key).indexOf(prefix) === 0 ? ["shared.params", key.slice(prefix.length)] : null;
}

function gyReadStore(key) {
  try {
    var sp = gySharedCacheParts(key);
    if (sp && Widget.sharedCache && typeof Widget.sharedCache.get === "function") {
      var v = Widget.sharedCache.get(sp[0], sp[1]);
      if (v !== null && v !== undefined && v !== "") return v;
    }
    return Widget.storage.get(key);
  } catch (e) {
    return "";
  }
}

function gyWriteStore(key, value) {
  try {
    var sp = gySharedCacheParts(key);
    if (sp && Widget.sharedCache && typeof Widget.sharedCache.set === "function") {
      Widget.sharedCache.set(sp[0], sp[1], value);
    }
  } catch (e) {}
  try {
    Widget.storage.set(key, value);
  } catch (e) {}
}

async function gyEnsureDid() {
  var id = gySafeText(gyReadStore(GY_DID_STORE)).toLowerCase();
  if (id) return id;
  id = gyRandomHex(16);
  gyWriteStore(GY_DID_STORE, id);
  return id;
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
    "x-action": "401",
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
    "user-agent": GUANGYA_UA,
  };
}

function gyExtractStatus(resp) {
  if (!resp || typeof resp !== "object") return 0;
  return Number(resp.status || resp.statusCode || resp.status_code || 0) || 0;
}

function gyParsePayload(resp) {
  if (!resp) return null;
  if (resp.data !== undefined) return resp.data;
  if (resp.body !== undefined) {
    if (typeof resp.body === "string") {
      try {
        return JSON.parse(resp.body);
      } catch (e) {
        return resp.body;
      }
    }
    return resp.body;
  }
  return resp;
}

async function gyHttpPost(url, headers, bodyObj, timeoutMs) {
  var body = bodyObj || {};
  var opts = {
    headers: headers,
    allow_redirects: true,
    timeout: timeoutMs || 30000,
    validate_status: false,
  };
  var resp = await Widget.http.post(url, body, opts);
  var status = gyExtractStatus(resp);
  var data = gyParsePayload(resp);
  if (status >= 400) {
    var msg =
      (data && (data.message || data.msg || data.error_description || data.error)) ||
      "HTTP " + status;
    throw new Error(String(msg));
  }
  return data;
}

function gyReadSession() {
  try {
    var raw = gyReadStore(GY_ACCESS_STORE);
    if (!raw) return null;
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch (e) {
    return null;
  }
}

function gyWriteSession(session) {
  gyWriteStore(GY_ACCESS_STORE, JSON.stringify(session || {}));
}

async function gyEnsureAccessToken(refreshToken, did) {
  refreshToken = gyNormalizeToken(refreshToken);
  if (!refreshToken) throw new Error("未配置光鸭 refresh_token");
  if (_gyTokenRefreshInflight) return _gyTokenRefreshInflight;
  _gyTokenRefreshInflight = (async function () {
    try {
      var session = gyReadSession();
      if (
        session &&
        session.accessToken &&
        Number(session.expiresAt || 0) > Date.now() + 60000 &&
        (session.refreshToken === refreshToken || session.sourceRefreshToken === refreshToken)
      ) {
        return session.accessToken;
      }
      var live =
        session && session.refreshToken && session.sourceRefreshToken === refreshToken
          ? session.refreshToken
          : refreshToken;
      var data = await gyHttpPost(
        GUANGYA_ACCOUNT_URL + "/v1/auth/token",
        gyAccountHeaders(did),
        { client_id: GUANGYA_CLIENT_ID, grant_type: "refresh_token", refresh_token: live },
        25000
      );
      if (!data || !data.access_token) throw new Error("刷新光鸭 token 失败");
      var newRefresh = gyNormalizeToken(data.refresh_token) || live;
      gyWriteSession({
        refreshToken: newRefresh,
        sourceRefreshToken: refreshToken,
        accessToken: data.access_token,
        expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
      });
      try {
        Widget.storage.set("jv.guangya_token", newRefresh);
        gyWriteStore("shared.params.guangya_token", newRefresh);
      } catch (e) {}
      return data.access_token;
    } finally {
      _gyTokenRefreshInflight = null;
    }
  })();
  return _gyTokenRefreshInflight;
}

function gyToNumber(v) {
  var n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function gyPickName(values) {
  for (var i = 0; i < values.length; i++) {
    var s = gySafeText(values[i]);
    if (s) return s;
  }
  return "";
}

function gyExtractBtSubfiles(payload) {
  var data = payload && payload.data;
  var bt = data && data.btResInfo;
  var subs = bt && bt.subfiles;
  if (!Array.isArray(subs) || !subs.length) return [];
  var entries = [];
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i] || {};
    var idx = gyToNumber(s.fileIndex != null ? s.fileIndex : s.index != null ? s.index : i);
    if (idx == null || idx < 0) idx = i;
    entries.push({
      index: idx,
      name: gyPickName([s.fileName, s.file_name, s.name, s.path]),
      size: gyToNumber(s.fileSize != null ? s.fileSize : s.size) || 0,
    });
  }
  return entries;
}

function gyIsVideoName(name) {
  var ext = String(name || "")
    .split(".")
    .pop()
    .toLowerCase();
  return !!GY_VIDEO_EXTS[ext];
}

function gyParseRegexSource(raw) {
  var s = String(raw || "").trim();
  if (!s) return null;
  if (s.charAt(0) === "/") {
    var last = s.lastIndexOf("/");
    if (last > 0) {
      try {
        return new RegExp(s.slice(1, last), s.slice(last + 1) || "i");
      } catch (e) {}
    }
  }
  try {
    return new RegExp(s, "i");
  } catch (e2) {
    return null;
  }
}

function gyParseBlockPatterns(cfg) {
  var raw = String((cfg && cfg.magnet_block_patterns) || "").trim();
  var sources = raw
    ? raw.split(/[;|]/).map(function (s) {
        return String(s || "").trim();
      }).filter(Boolean)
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
  if (!entry) return false;
  if (gyIsVideoFileName(entry.name) || gyIsVideoName(entry.name)) return true;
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
  for (var i = 0; i < (entries || []).length; i++) {
    if (!gyIsLikelyVideo(entries[i])) continue;
    max = Math.max(max, Number(entries[i].size || 0));
  }
  return max;
}

function gyIsMultiPartName(name) {
  var n = String(name || "").toLowerCase();
  return (
    /(?:^|[\._\-])p(?:art)?[\._\-]?\d+(?:[\._\-]|$)/.test(n) ||
    /(?:^|[\._\-])cd[\._\-]?\d+(?:[\._\-]|$)/.test(n) ||
    /(?:^|[\._\-])disc[\._\-]?\d+(?:[\._\-]|$)/.test(n) ||
    /(?:^|[\._\-])vol[\._\-]?\d+(?:[\._\-]|$)/.test(n) ||
    /分段|第[\d一二三四五六七八九十]+[部分集段]/.test(n)
  );
}

function gyShouldBlock(entry, patterns, minVideoMb, videoOnly, maxVideoSize) {
  var name = String((entry && entry.name) || "");
  if (gyIsObviousJunk(name)) return { blocked: true, reason: "junk" };
  for (var i = 0; i < patterns.length; i++) {
    if (patterns[i].test(name)) return { blocked: true, reason: "pattern" };
  }
  if (videoOnly && name && !gyIsLikelyVideo(entry)) return { blocked: true, reason: "non-video" };
  var size = Number((entry && entry.size) || 0);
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
  var hasMultipart = videos.some(function (e) {
    return gyIsMultiPartName(e.name);
  });
  var maxSize = Math.max.apply(
    null,
    videos.map(function (e) {
      return Number(e.size || 0);
    })
  );
  var floor = hasMultipart ? maxSize * 0.45 : maxSize * 0.3;
  var survivors = kept.filter(function (e) {
    if (!gyIsLikelyVideo(e)) return true;
    return gyIsMultiPartName(e.name) || Number(e.size || 0) >= floor;
  });
  if (survivors.length >= kept.length) return { kept: kept, blocked: blocked };
  var survivorMap = {};
  survivors.forEach(function (e) {
    survivorMap[e.index] = 1;
  });
  var newBlocked = blocked.slice();
  kept.forEach(function (e) {
    if (!survivorMap[e.index]) newBlocked.push({ entry: e, reason: "pruned" });
  });
  return { kept: survivors, blocked: newBlocked };
}

function gyPickVideoFallback(entries, patterns) {
  var candidates = [];
  for (var i = 0; i < (entries || []).length; i++) {
    var entry = entries[i];
    var name = String((entry && entry.name) || "");
    if (gyIsObviousJunk(name)) continue;
    var hit = false;
    for (var p = 0; p < patterns.length; p++) {
      if (patterns[p].test(name)) {
        hit = true;
        break;
      }
    }
    if (hit) continue;
    candidates.push(entry);
  }
  if (!candidates.length) candidates = (entries || []).filter(gyIsLikelyVideo);
  if (!candidates.length) candidates = (entries || []).slice();
  candidates.sort(function (a, b) {
    return Number(b.size || 0) - Number(a.size || 0);
  });
  return candidates[0] || null;
}

function gyFilterVideoFiles(entries, cfg) {
  cfg = cfg || {};
  entries = entries || [];
  if (!entries.length) return { kept: [], blocked: [] };
  var patterns = gyParseBlockPatterns(cfg);
  var minVideoMb = Number(cfg.magnet_min_video_mb || 0);
  if (!Number.isFinite(minVideoMb) || minVideoMb < 0) minVideoMb = 0;
  var videoOnly = String(cfg.magnet_video_only || "1") !== "0";
  var maxVideoSize = gyMaxVideoSize(entries);
  var kept = [];
  var blocked = [];
  for (var i = 0; i < entries.length; i++) {
    if (!entries[i]) continue;
    var verdict = gyShouldBlock(entries[i], patterns, minVideoMb, videoOnly, maxVideoSize);
    if (verdict.blocked) blocked.push({ entry: entries[i], reason: verdict.reason });
    else kept.push(entries[i]);
  }
  if (!kept.length && entries.length) {
    var fallback = gyPickVideoFallback(entries, patterns);
    if (fallback) {
      kept = [fallback];
      blocked = entries
        .filter(function (e) {
          return e && e.index !== fallback.index;
        })
        .map(function (e) {
          return { entry: e, reason: "fallback" };
        });
    }
  }
  return gyPruneDominantVideo(kept, blocked);
}

async function gyResolveResource(accessToken, did, magnet) {
  return gyHttpPost(
    GUANGYA_API_BASE + "/nd.bizcloudcollection.s/v1/resolve_res",
    gyApiHeaders(accessToken, did),
    { url: magnet },
    45000
  );
}

async function gyCreateTask(accessToken, did, taskInput) {
  var body = {
    url: String(taskInput.url || "").trim(),
    parentId: gySafeText(taskInput.parentId),
  };
  if (taskInput.newName) body.newName = String(taskInput.newName).slice(0, 180);
  if (taskInput.fileIndexes && taskInput.fileIndexes.length) body.fileIndexes = taskInput.fileIndexes;
  return gyHttpPost(
    GUANGYA_API_BASE + "/nd.bizcloudcollection.s/v1/create_task",
    gyApiHeaders(accessToken, did),
    body,
    30000
  );
}

function gyTaskOk(task) {
  if (!task) return false;
  var msg = String(task.msg || "").toLowerCase();
  if (msg === "success" || msg === "") return true;
  if (task.code === 0) return true;
  return !!task.data;
}

async function saveMagnetToGuangya(magnet, cfg) {
  cfg = cfg || {};
  var did = await gyEnsureDid();
  var accessToken = await gyEnsureAccessToken(cfg.guangya_token || cfg.refresh_token, did);
  var resolved = null;
  var entries = [];
  try {
    resolved = await gyResolveResource(accessToken, did, magnet);
    entries = gyExtractBtSubfiles(resolved);
  } catch (e) {
    console.warn("[javcosmos][guangya] resolve 失败，尝试直接提交:", e && e.message);
  }
  var filtered = entries.length ? gyFilterVideoFiles(entries, cfg) : { kept: [], blocked: [] };
  var resolvedUrl = gySafeText(resolved && resolved.data && resolved.data.url) || magnet;
  var taskName =
    gySafeText(resolved && resolved.data && resolved.data.btResInfo && resolved.data.btResInfo.fileName) ||
    "javverse-magnet";
  var parentId = gySafeText(cfg.guangya_parent_id || cfg.parentId);
  var indexes = filtered.kept
    .map(function (e) {
      return e.index;
    })
    .filter(function (n) {
      return Number.isFinite(Number(n)) && Number(n) >= 0;
    });
  var attempts = [
    { url: resolvedUrl, parentId: parentId, newName: taskName, fileIndexes: indexes.length ? indexes : null },
    { url: resolvedUrl, parentId: parentId, newName: taskName, fileIndexes: null },
    { url: magnet, parentId: parentId, newName: taskName, fileIndexes: null },
  ];
  // 仅当未配置目录时才允许落到根目录；避免“填了目录 ID 却存到根”
  if (!parentId) {
    attempts.push({ url: magnet, parentId: "", newName: "", fileIndexes: null });
  }
  var lastErr = null;
  for (var i = 0; i < attempts.length; i++) {
    try {
      var task = await gyCreateTask(accessToken, did, attempts[i]);
      if (gyTaskOk(task)) {
        return {
          ok: true,
          keptCount: filtered.kept.length || 1,
          blockedCount: filtered.blocked.length,
          parentId: parentId || "",
          task: task,
        };
      }
      lastErr = new Error("create_task 失败");
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("光鸭转存失败");
}

var GY_TOKEN_ALIASES = [
  "guangya_token",
  "GUANGYA_REFRESH_TOKEN",
  "guangya_refresh_token",
  "guangyaRefreshToken",
  "refresh_token",
];
var GY_PARENT_ALIASES = [
  "guangya_parent_id",
  "GUANGYA_PARENT_ID",
  "guangyaParentId",
  "parentId",
  "parent_id",
];
var GY_MIN_VIDEO_MB_ALIASES = ["magnet_min_video_mb", "min_video_mb", "magnetMinVideoMb"];

function gyIsPromiseLike(val) {
  return !!(val && typeof val === "object" && typeof val.then === "function");
}

function gyScanRefreshToken(text) {
  var m = String(text || "").match(/gy\.[A-Za-z0-9_\-\.~+/=]{8,}/);
  return m ? m[0] : "";
}

function gyNormalizeParamValue(val) {
  if (val === undefined || val === null) return "";
  if (typeof val === "string") return val.trim();
  if (typeof val === "number" || typeof val === "boolean") return String(val).trim();
  if (typeof val === "object") {
    if (gyIsPromiseLike(val)) return "";
    if (typeof val.value === "string" && val.value.trim()) return val.value.trim();
    if (typeof val.token === "string" && val.token.trim()) return val.token.trim();
    if (typeof val.refresh_token === "string" && val.refresh_token.trim()) return val.refresh_token.trim();
  }
  return "";
}

function gyPickFromObject(obj, aliases) {
  if (!obj || typeof obj !== "object" || gyIsPromiseLike(obj)) return "";
  if (Array.isArray(obj)) {
    for (var a = 0; a < aliases.length; a++) {
      var want = String(aliases[a] || "");
      if (!want) continue;
      for (var i = 0; i < obj.length; i++) {
        var item = obj[i];
        if (!item || typeof item !== "object") continue;
        var itemName = String(item.name || item.key || item.id || "").trim();
        if (itemName !== want) continue;
        var fromItem = gyNormalizeParamValue(
          item.value !== undefined ? item.value : item.val !== undefined ? item.val : item.data
        );
        if (fromItem) return fromItem;
      }
    }
    return "";
  }
  for (var j = 0; j < aliases.length; j++) {
    if (obj[aliases[j]] === undefined || obj[aliases[j]] === null) continue;
    var val = gyNormalizeParamValue(obj[aliases[j]]);
    if (val) return val;
  }
  return "";
}

function gyPickFromParamsTree(params, aliases) {
  params = params || {};
  return (
    gyPickFromObject(params, aliases) ||
    gyPickFromObject(params.global, aliases) ||
    gyPickFromObject(params.globalParams, aliases) ||
    gyPickFromObject(params.settings, aliases) ||
    ""
  );
}

function gyWidgetId() {
  try {
    return (WidgetMetadata && WidgetMetadata.id) || "javverse.catalog";
  } catch (e) {
    return "javverse.catalog";
  }
}

function gyStorageKeysFor(name) {
  var id = gyWidgetId();
  var keys = [
    "shared.params." + name,
    id + ".globalParams." + name,
    id + ".global." + name,
    "forward." + id + ".globalParams." + name,
    "jv." + name,
    name,
  ];
  // 仅 token 别名额外查兼容旧 key；勿把 token key 混进 parent 查询
  if (/token|refresh/i.test(name)) {
    keys.push("jv.guangya_token", "guangya_refresh_token");
  }
  if (/parent/i.test(name)) {
    keys.push("jv.guangya_parent_id");
  }
  if (/magnet_min|min_video/i.test(name)) {
    keys.push("jv.magnet_min_video_mb");
  }
  return keys;
}

function gyReadStorageBlob(key) {
  try {
    var raw = Widget.storage.get(key);
    if (raw == null || raw === "") return null;
    if (typeof raw === "string") {
      try {
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    }
    if (typeof raw === "object" && !gyIsPromiseLike(raw)) return raw;
  } catch (e2) {}
  return null;
}

function gyPickFromStorage(aliases) {
  var id = gyWidgetId();
  var blobKeys = [id + ".globalParams", id + ".global", "globalParams", "forward." + id + ".globalParams"];
  var b;
  for (var i = 0; i < blobKeys.length; i++) {
    b = gyReadStorageBlob(blobKeys[i]);
    var hit = gyPickFromObject(b, aliases);
    if (hit) return hit;
  }
  for (var a = 0; a < aliases.length; a++) {
    var keys = gyStorageKeysFor(aliases[a]);
    for (var k = 0; k < keys.length; k++) {
      var v = gyNormalizeParamValue(gyReadStore(keys[k]));
      if (v) return v;
    }
  }
  return "";
}

async function gyAwaitMaybe(val) {
  if (gyIsPromiseLike(val)) {
    try {
      return await val;
    } catch (e) {
      return null;
    }
  }
  return val;
}

async function resolveGuangyaTokenAsync(params) {
  params = params || {};
  var raw = gyPickFromParamsTree(params, GY_TOKEN_ALIASES) || "";
  if (!raw) {
    try {
      if (typeof Widget !== "undefined" && typeof Widget.getGlobalParams === "function") {
        var all = await gyAwaitMaybe(Widget.getGlobalParams());
        raw = gyPickFromObject(all, GY_TOKEN_ALIASES);
      }
    } catch (e) {}
  }
  if (!raw) {
    try {
      if (typeof Widget !== "undefined" && Widget.globalParams) {
        var gp = await gyAwaitMaybe(Widget.globalParams);
        raw = gyPickFromObject(gp, GY_TOKEN_ALIASES);
      }
    } catch (e2) {}
  }
  if (!raw) raw = gyPickFromStorage(GY_TOKEN_ALIASES);
  var token = gyNormalizeToken(raw) || gyNormalizeToken(gyScanRefreshToken(raw));
  if (token) {
    try {
      Widget.storage.set("jv.guangya_token", token);
      gyWriteStore("shared.params.guangya_token", token);
    } catch (e3) {}
  }
  return token;
}

async function resolveGuangyaParentIdAsync(params) {
  params = params || {};
  var raw = gyPickFromParamsTree(params, GY_PARENT_ALIASES) || "";
  if (!raw) {
    try {
      if (typeof Widget !== "undefined" && typeof Widget.getGlobalParams === "function") {
        var all = await gyAwaitMaybe(Widget.getGlobalParams());
        raw = gyPickFromObject(all, GY_PARENT_ALIASES);
      }
    } catch (e) {}
  }
  if (!raw) {
    try {
      if (typeof Widget !== "undefined" && Widget.globalParams) {
        var gp = await gyAwaitMaybe(Widget.globalParams);
        raw = gyPickFromObject(gp, GY_PARENT_ALIASES);
      }
    } catch (e2) {}
  }
  if (!raw) raw = gyPickFromStorage(GY_PARENT_ALIASES);
  raw = gySafeText(raw);
  if (raw) {
    try {
      Widget.storage.set("jv.guangya_parent_id", raw);
    } catch (e3) {}
  }
  return raw;
}

function gyNormalizeMinVideoMb(raw) {
  var s = String(raw == null ? "" : raw).trim();
  if (s === "") return "0";
  var n = Number(s);
  if (!Number.isFinite(n) || n < 0) return "0";
  return String(n);
}

async function resolveGuangyaMinVideoMbAsync(params) {
  params = params || {};
  var raw = gyPickFromParamsTree(params, GY_MIN_VIDEO_MB_ALIASES) || "";
  if (!raw && raw !== 0) {
    try {
      if (typeof Widget !== "undefined" && typeof Widget.getGlobalParams === "function") {
        var all = await gyAwaitMaybe(Widget.getGlobalParams());
        raw = gyPickFromObject(all, GY_MIN_VIDEO_MB_ALIASES);
      }
    } catch (e) {}
  }
  if (!raw && raw !== 0) {
    try {
      if (typeof Widget !== "undefined" && Widget.globalParams) {
        var gp = await gyAwaitMaybe(Widget.globalParams);
        raw = gyPickFromObject(gp, GY_MIN_VIDEO_MB_ALIASES);
      }
    } catch (e2) {}
  }
  if (!raw && raw !== 0) raw = gyPickFromStorage(GY_MIN_VIDEO_MB_ALIASES);
  raw = gyNormalizeMinVideoMb(raw);
  try {
    Widget.storage.set("jv.magnet_min_video_mb", raw);
  } catch (e3) {}
  return raw;
}

function resolveGuangyaTokenFromParams(params) {
  return (
    gyNormalizeToken(gyPickFromParamsTree(params || {}, GY_TOKEN_ALIASES)) ||
    gyNormalizeToken(gyPickFromStorage(GY_TOKEN_ALIASES)) ||
    ""
  );
}

function resolveGuangyaParentId(params) {
  return (
    gySafeText(gyPickFromParamsTree(params || {}, GY_PARENT_ALIASES)) ||
    gySafeText(gyPickFromStorage(GY_PARENT_ALIASES)) ||
    ""
  );
}

async function handleGuangyaMagnetSave(hash, params) {
  hash = String(hash || "")
    .trim()
    .toLowerCase();
  var entry = null;
  try {
    if (typeof readMagnetCache === "function") entry = readMagnetCache(hash);
  } catch (e) {}
  if (!entry) {
    try {
      var raw = Widget.storage.get((typeof MAGNET_STORE_PREFIX !== "undefined" ? MAGNET_STORE_PREFIX : "jv.magnet.v1.") + hash);
      entry = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (e2) {}
  }
  var link = GY_LINK_PREFIX + hash;
  if (!entry || !entry.magnet) {
    return {
      id: hash,
      type: "url",
      title: "转存失败",
      description: "找不到磁力缓存，请返回影片详情页重新加载后再试",
      link: link,
    };
  }
  // loadDetail 通常不带 params，必须从 Widget.globalParams / storage 异步取参
  var token = await resolveGuangyaTokenAsync(params);
  var parentId = await resolveGuangyaParentIdAsync(params);
  var minVideoMb = await resolveGuangyaMinVideoMbAsync(params);
  console.log(
    "[javcosmos][guangya] token?",
    token ? "yes(" + token.slice(0, 6) + "...)" : "no",
    "parentId?",
    parentId || "(root)",
    "minVideoMb=",
    minVideoMb
  );
  if (!token) {
    return {
      id: hash,
      type: "url",
      title: "未配置光鸭",
      description:
        "未读到光鸭 refresh_token。请在模块「全局参数」填写 guangya_token（gy. 开头），保存后重新打开详情再点磁力转存。",
      link: link,
      coverUrl: entry.cover || undefined,
      backdropPath: entry.cover || undefined,
    };
  }
  try {
    var result = await saveMagnetToGuangya(entry.magnet, {
      guangya_token: token,
      guangya_parent_id: parentId,
      magnet_min_video_mb: minVideoMb,
    });
    return {
      id: hash,
      type: "url",
      title: "光鸭转存已提交",
      description:
        "名称: " +
        (entry.name || entry.code || hash) +
        "\n体积: " +
        (entry.size || "-") +
        "\n目录: " +
        (parentId || "根目录") +
        "\n最小视频: " +
        minVideoMb +
        " MB" +
        "\n保留文件: " +
        result.keptCount +
        "\n过滤: " +
        result.blockedCount +
        "\n\n已提交到光鸭云盘离线任务",
      link: link,
      coverUrl: entry.cover || undefined,
      backdropPath: entry.cover || undefined,
    };
  } catch (err) {
    return {
      id: hash,
      type: "url",
      title: "光鸭转存失败",
      description: String((err && err.message) || err || "未知错误"),
      link: link,
      coverUrl: entry.cover || undefined,
      backdropPath: entry.cover || undefined,
    };
  }
}


/* ========================= CHANGELOG =========================
 * 2026.11.23 / 1.5.0 — javverse.com -> javcosmos.com
 * - SITE / WidgetMetadata.site / icon 改为 https://javcosmos.com/；
 *   parseOwnedLink 同时接受 javcosmos.com 和旧 javverse.com 的 /work/{id} 链接；
 *   WidgetMetadata.id 保持 javverse.catalog，避免已订阅失效；title 改为 JAV Cosmos
 * - 请求频率（防风控）：
 *   * 新增全局节流：safeGet/safePost 共用 promise 链，最小间隔默认 400ms
 *     （globalParams request_min_interval_ms 可调 0-5000ms）
 *   * random-pool 去掉 ?t= 时间戳；作品池 /api/cards 批量加单飞去重
 *   * 429 按 Retry-After 退避（默认 120s），403 冷却 90s，均加 0-500ms 抖动
 *   * 代理模式默认只试 browse+html（去掉 fetch）；类别页缓存 30 分钟；
 *     播放 m3u8 probe 10 分钟内复用
 *   * 原有保留：作品池 30 分钟缓存、抽一部 5 分钟复用、类别 >=1 张即停、
 *     类别 cards 只补当前页、门禁 10 分钟复用 + 单飞
 * - 账号登录（官方文档无登录章节，见 custom-skills/rex-forward-widgets）：
 *   * 新增 globalParams：site_username / site_password / site_login_path
 *     + 新增模块 accountLogin（loadAccountLogin）显示登录状态
 *   * 最稳：浏览器登录后把 Cookie 填 site_cookie；自动登录仅在
 *     site_login_path 已填且 401 时 10 分钟内试一次，成功后存 jc_site_cookie
 *   * 密码只从当次 params 读，绝不写 storage；用户名/登录路径可持久化
 *   * site_login_path 默认留空，因为 javcosmos 真实登录 endpoint 未经核查，
 *     已核查（2026-11-23 浏览器只读检查）：真实登录页是 /auth/login，/login 404；
 *     字段只有用户名（3-32 字母/数字/下划线）+密码，无邮箱，无第三方登录；
 *     带 Cloudflare Turnstile，登录按钮初始 disabled；注册 /auth/sign-up，
 *     找回密码 /auth/forgot-password（用户名+恢复代码+新密码）；
 *     /account 未登录会重定向到 /auth/login?next=%2Faccount；
 *     提交 endpoint 与登录后凭证名均未确认，不猜测
 *     填之前请先在浏览器核查 /login 的 form action / 网络请求
 *   * gate cookie 名已确认（2026-11-23 用户 DevTools 截图）：
 *     site-gate=1、__Host-site-gate（JWT）、__Host-site-browse（JWT）、
 *     sb-…（Supabase 登录会话）；1.0.2 起 mergeCookieJar 只补 site-gate=1，
 *     不再发猜测的 jc-gate/jv-gate/jc-adult/jv-adult；__Host-* 是 JWT 不能凭空补，
 *     靠用户粘贴的完整 Cookie 自带；
 *     HTML 代理 Worker 默认曾是旧站的 javverse-html-proxy（1.0.1 已去掉，不用再配）
 * 2026.11.23 / 1.5.1 — API 优先（用户要求“改成 API 请求”）
 * - 逐个核查（2026-11-23 浏览器只读 + 直接读接口）：
 *   * 存在且返回 JSON：GET /api/works/random-pool、GET /api/cards?w=
 *     （后者响应含 actresses/makers 表，实测 w=1、w=472401 时均为空对象）
 *   * 404（返回“没有这个页面”HTML）：/api/works/{id}、/api/works?genre=、
 *     /api/works?search=、/api/works?q=、/api/search?q=
 *   * /api/works/{id}/magnets 匿名测到 403 不是 404，路径存在，沿用原站接口
 *   * 首页/类别/详情/女优/片商页均为服务端渲染 HTML，首屏不调 /api/；
 *     站内搜索页自己的作品结果在站内也两次加载失败（0 部）
 * - 结论：类别列表、详情、搜索没有可换的 JSON API，不能硬改；
 *   硬试不存在的接口只会多打 404 请求、更招风控，所以不加
 * - 已改成 API 的部分：
 *   * fetchCardsDetail 改为取 /api/cards 完整 JSON（works + actresses + makers），
 *     不再只取 works 表；详情优先用 API 表里的女优/片商（目前是空表，
 *     站点填了就直接生效，不用改代码）
 *   * 详情女优再退到 random-pool 本地缓存（每条自带 actress{id,name}），
 *     只读缓存，不发新请求
 *   * 列表/抽一部/搜索/类别补齐/磁力/播放会话本来就已经是 API，不动
 *   * 类别页仍走 /genre/{id} RSC/HTML + /api/cards 补齐；搜索仍按
 *     random-pool 本地过滤（没有服务端搜索 API 可换）
 * 2026.11.23 / 1.5.2 — WidgetMetadata 增加 iconUrl（站点 logo，
 *   与 icon 同值 https://javcosmos.com/apple-icon.png），供 Module Hub
 *   上传时解析模块图标；聚合进 nfsw.rex 只需做一次，以后改动只同步
 *   上传仓库即可，不用重复聚合
 * - 版本号按用户要求改为 1.0.0（此前为日期版 2026.11.23.2）
 * 2026.11.23 / 1.0.1 — 去掉 HTML 代理 Worker + Scrapling 登录研究
 * - 删除：globalParam html_proxy_worker、HTML_PROXY_WORKER_DEFAULT、
 *   getHtmlProxyWorkerBase / fetchViaHtmlProxy / fetchViaProxyModes /
 *   fetchHtmlWithProxyFallback；类别/详情改为直连，403 时由 fetchHtml /
 *   fetchGenreRsc 里的 WebView 门禁重试一次；仍过不去请填含 cf_clearance 的 Cookie
 * - Scrapling 结论：Turnstile 靠 StealthyFetcher（Playwright 真浏览器 +
 *   solve_cloudflare=True）过，纯 HTTP 过不了；模块是 JS 沙箱跑不了 Python，
 *   所以登录仍以手动 Cookie 为主；另附电脑上跑的 Scrapling 取 Cookie 脚本
 *   workspace/javcosmos/scrapling_login.py（登录页填账号密码、自动过 Turnstile、
 *   导出 Cookie 填 site_cookie）
 * - 待核查：/login 真实 endpoint、
 *   Widget.http 能否读 Set-Cookie、cosmos 是否有 Cloudflare 质询
 * - 1.0.2 — 门禁 Cookie 名按实测修正：site-gate 替代猜测的 jc-gate/jv-gate，
 *   另见上条；其余逻辑与 1.0.1 相同，只需仓库同步上传覆盖，无需重新聚合。
 * 2026.11.23 / 1.0.2 — 去掉账号登录功能 + 磁力容错（用户要求）
 * - 删除：globalParams 的 site_cookie / site_username / site_password /
 *   site_login_path、accountLogin 模块（loadAccountLogin）、
 *   getSiteCookie / persistSiteCookie / persistCookiesFromResponse /
 *   getAccountUsername / getAccountPassword / getLoginPath /
 *   trySiteLoginOnce / checkSiteLoginStatus；401 不再自动登录，直接报错；
 *   playHeaders 不再带 Cookie；403/类别报错文案不再提填 Cookie
 * - 类别 403 实测：匿名 curl 测到 /genre/{id}、/work/{id}、
 *   /api/works/{id}/magnets 均为 403，/api/works/random-pool 与
 *   /api/cards?w= 均为 200；类别无公开 JSON API，仍走 HTML 直连 + RSC 回退，
 *   门禁只补实测确认的 site-gate=1；直连仍被拦时只能等冷却
 * - 磁力：功能本来就有（fetchMagnets 拉 /api/works/{id}/magnets，
 *   详情「相似作品区」出磁力条目，点进转存光鸭）；因该接口匿名 403、
 *   真实 JSON 结构从没见过，这次只做容错：兼容 items/data/results/
 *   magnets/顶层数组五种包法与 magnet/magnet_link/url/link/裸 hash
 *   多种字段名；接口仍 403 时磁力为空，不阻塞详情
 * - 版本号已是 1.0.2（门禁修正时已升版），这次改完同步上传覆盖即可，无需重新聚合
 */
