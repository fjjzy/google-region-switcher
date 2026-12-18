/**
 * 全局常量、目标地区预设、多账号 URL 路由与任务步骤定义
 */

export const STORAGE_KEY = 'grs_state_v1';

export const STEP_IDS = {
  IP_CHECK: 'ip_check',
  PAYMENTS_PROFILE: 'payments_profile',
  PLAY_REGION: 'play_region',
  TERMS_FORM: 'terms_form',
  PERSONAL_INFO: 'personal_info',
  GOOGLE_ONE: 'google_one',
  ACTIVITY_CLEAR: 'activity_clear',
};

export const STEP_STATUS = {
  IDLE: 'idle',
  RUNNING: 'running',
  OK: 'ok',
  WARN: 'warn',
  ACTION_NEEDED: 'action_needed',
  ERROR: 'error',
  SKIPPED: 'skipped',
};

export const RUN_MODES = {
  AUTO: 'auto', // 尽可能全自动点击并提交
  CONFIRM: 'confirm', // 自动填表，最终提交由用户点击确认
};

export const TARGET_REGIONS = {
  US: {
    code: 'US',
    nameZh: '美国',
    nameEn: 'United States',
    recommended: true,
    currencySymbol: 'US$',
    currencyCodes: ['USD', 'US$'],
    aliases: ['美国', '美國', 'united states', 'usa', 'us', 'u.s.'],
    subRegionLabel: '免税州',
    defaultSubRegion: 'OR',
    subRegions: [
      { code: 'OR', nameZh: '俄勒冈州', nameEn: 'Oregon', taxFree: true },
      { code: 'DE', nameZh: '特拉华州', nameEn: 'Delaware', taxFree: true },
      { code: 'MT', nameZh: '蒙大拿州', nameEn: 'Montana', taxFree: true },
      { code: 'NH', nameZh: '新罕布什尔州', nameEn: 'New Hampshire', taxFree: true },
      { code: 'AK', nameZh: '阿拉斯加州', nameEn: 'Alaska', taxFree: true },
    ],
  },
  JP: {
    code: 'JP',
    nameZh: '日本',
    nameEn: 'Japan',
    recommended: true,
    currencySymbol: '¥',
    currencyCodes: ['JPY', 'JP¥', '円'],
    aliases: ['日本', 'japan', 'jp'],
    subRegionLabel: '都道府县',
    defaultSubRegion: 'TOKYO',
    subRegions: [
      { code: 'TOKYO', nameZh: '东京都', nameEn: 'Tokyo', taxFree: false },
      { code: 'OSAKA', nameZh: '大阪府', nameEn: 'Osaka', taxFree: false },
      { code: 'KANAGAWA', nameZh: '神奈川县', nameEn: 'Kanagawa', taxFree: false },
    ],
  },
  SG: {
    code: 'SG',
    nameZh: '新加坡',
    nameEn: 'Singapore',
    recommended: true,
    currencySymbol: 'S$',
    currencyCodes: ['SGD', 'S$', 'SG$'],
    aliases: ['新加坡', 'singapore', 'sg'],
    subRegionLabel: '子地区',
    defaultSubRegion: 'SG',
    subRegions: [
      { code: 'SG', nameZh: '新加坡', nameEn: 'Singapore', taxFree: false },
    ],
  },
  HK: {
    code: 'HK',
    nameZh: '香港',
    nameEn: 'Hong Kong',
    recommended: false,
    currencySymbol: 'HK$',
    currencyCodes: ['HKD', 'HK$'],
    aliases: ['香港', 'hong kong', 'hk'],
    subRegionLabel: '分区',
    defaultSubRegion: 'HKI',
    subRegions: [
      { code: 'HKI', nameZh: '香港岛', nameEn: 'Hong Kong Island', taxFree: true },
      { code: 'KLN', nameZh: '九龙', nameEn: 'Kowloon', taxFree: true },
      { code: 'NT', nameZh: '新界', nameEn: 'New Territories', taxFree: true },
    ],
  },
  TW: {
    code: 'TW',
    nameZh: '台湾',
    nameEn: 'Taiwan',
    recommended: false,
    currencySymbol: 'NT$',
    currencyCodes: ['TWD', 'NT$'],
    aliases: ['台湾', '台灣', 'taiwan', 'tw'],
    subRegionLabel: '县市',
    defaultSubRegion: 'TPE',
    subRegions: [
      { code: 'TPE', nameZh: '台北市', nameEn: 'Taipei City', taxFree: false },
      { code: 'NTPC', nameZh: '新北市', nameEn: 'New Taipei City', taxFree: false },
      { code: 'TXG', nameZh: '台中市', nameEn: 'Taichung City', taxFree: false },
    ],
  },
  GB: {
    code: 'GB',
    nameZh: '英国',
    nameEn: 'United Kingdom',
    recommended: false,
    currencySymbol: '£',
    currencyCodes: ['GBP', '£'],
    aliases: ['英国', '英國', 'united kingdom', 'uk', 'gb', 'great britain'],
    subRegionLabel: '地区',
    defaultSubRegion: 'LDN',
    subRegions: [
      { code: 'LDN', nameZh: '伦敦', nameEn: 'London', taxFree: false },
      { code: 'MAN', nameZh: '曼彻斯特', nameEn: 'Manchester', taxFree: false },
    ],
  },
  CA: {
    code: 'CA',
    nameZh: '加拿大',
    nameEn: 'Canada',
    recommended: false,
    currencySymbol: 'CA$',
    currencyCodes: ['CAD', 'CA$'],
    aliases: ['加拿大', 'canada', 'ca'],
    subRegionLabel: '省份',
    defaultSubRegion: 'AB',
    subRegions: [
      { code: 'AB', nameZh: '艾伯塔省', nameEn: 'Alberta', taxFree: true },
      { code: 'ON', nameZh: '安大略省', nameEn: 'Ontario', taxFree: false },
      { code: 'BC', nameZh: '不列颠哥伦比亚省', nameEn: 'British Columbia', taxFree: false },
    ],
  },
  AU: {
    code: 'AU',
    nameZh: '澳大利亚',
    nameEn: 'Australia',
    recommended: false,
    currencySymbol: 'A$',
    currencyCodes: ['AUD', 'A$'],
    aliases: ['澳大利亚', '澳洲', 'australia', 'au'],
    subRegionLabel: '州/领地',
    defaultSubRegion: 'NSW',
    subRegions: [
      { code: 'NSW', nameZh: '新南威尔士州', nameEn: 'New South Wales', taxFree: false },
      { code: 'VIC', nameZh: '维多利亚州', nameEn: 'Victoria', taxFree: false },
    ],
  },
  DE: {
    code: 'DE',
    nameZh: '德国',
    nameEn: 'Germany',
    recommended: false,
    currencySymbol: '€',
    currencyCodes: ['EUR', '€'],
    aliases: ['德国', '德國', 'germany', 'de'],
    subRegionLabel: '联邦州',
    defaultSubRegion: 'BE',
    subRegions: [
      { code: 'BE', nameZh: '柏林', nameEn: 'Berlin', taxFree: false },
      { code: 'BY', nameZh: '巴伐利亚州', nameEn: 'Bavaria', taxFree: false },
    ],
  },
  KR: {
    code: 'KR',
    nameZh: '韩国',
    nameEn: 'South Korea',
    recommended: false,
    currencySymbol: '₩',
    currencyCodes: ['KRW', '₩'],
    aliases: ['韩国', '韓國', 'south korea', 'korea', 'kr'],
    subRegionLabel: '市/道',
    defaultSubRegion: 'SEOUL',
    subRegions: [
      { code: 'SEOUL', nameZh: '首尔特别市', nameEn: 'Seoul', taxFree: false },
      { code: 'GG', nameZh: '京畿道', nameEn: 'Gyeonggi-do', taxFree: false },
    ],
  },
  CUSTOM: {
    code: 'CUSTOM',
    nameZh: '自定义地区',
    nameEn: 'Custom Region',
    recommended: false,
    currencySymbol: '',
    currencyCodes: [],
    aliases: [],
    subRegionLabel: '子地区（自定义）',
    defaultSubRegion: 'CUSTOM_SUB',
    subRegions: [
      { code: 'CUSTOM_SUB', nameZh: '由下方自定义', nameEn: '', taxFree: false },
    ],
  },
};

/**
 * 将当前配置（含预设地区或 CUSTOM 自定义地区）解析为统一的 { region, subRegion } 对象
 */
export function resolveTargetRegion(config = {}) {
  const code = config.targetRegion || 'US';
  if (code === 'CUSTOM') {
    const c = config.customRegion || {};
    const nameZh = String(c.nameZh || '').trim() || '自定义地区';
    const nameEn = String(c.nameEn || '').trim() || nameZh;
    const isoCode = String(c.countryCode || '').trim().toUpperCase();
    const subZh = String(c.subRegionZh || '').trim();
    const subEn = String(c.subRegionEn || '').trim() || subZh;
    const currencyCode = String(c.currencyCode || '').trim().toUpperCase();
    const aliases = [nameZh, nameEn, isoCode].filter(Boolean);

    const region = {
      code: isoCode || 'CUSTOM',
      isCustom: true,
      nameZh,
      nameEn,
      currencySymbol: currencyCode,
      currencyCodes: currencyCode ? [currencyCode] : [],
      aliases,
      subRegionLabel: '子地区',
      defaultSubRegion: subEn || subZh || '',
      subRegions: subZh || subEn ? [{ code: subEn || subZh, nameZh: subZh || subEn, nameEn: subEn || subZh, taxFree: false }] : [],
    };
    const subRegion =
      subZh || subEn
        ? { code: subEn || subZh, nameZh: subZh || subEn, nameEn: subEn || subZh, taxFree: false }
        : null;
    return { region, subRegion };
  }

  const preset = TARGET_REGIONS[code] || TARGET_REGIONS.US;
  const subRegion =
    preset.subRegions.find((sr) => sr.code === config.targetSubRegion) || preset.subRegions[0] || null;
  return { region: preset, subRegion };
}

export const DISALLOWED_CHINA_ALIASES = [
  '中国',
  '中國',
  '中国大陆',
  '中國大陸',
  'china',
  'cn',
  'prc',
  'mainland china',
  'cn¥',
  'cny',
  'rmb',
];

export const GOOGLE_URLS = {
  PAYMENTS_SETTINGS: 'https://payments.google.com/gp/w/home/settings',
  PAYMENTS_METHODS: 'https://payments.google.com/gp/w/home/paymentmethods',
  PLAY_SETTINGS: 'https://play.google.com/settings',
  PLAY_PAYMENT_METHODS: 'https://play.google.com/store/paymentmethods',
  TERMS_CN: 'https://policies.google.cn/terms',
  TERMS_COM: 'https://policies.google.com/terms',
  COUNTRY_FORM: 'https://policies.google.com/country-association-form',
  PERSONAL_INFO: 'https://myaccount.google.com/personal-info',
  GOOGLE_ONE_AI: 'https://one.google.com/ai',
  MY_ACTIVITY: 'https://myactivity.google.com/myactivity',
  GOOGLE_SEARCH_WARMUP: 'https://www.google.com/search?q=Google+Developer+Documentation',
  LIST_ACCOUNTS:
    'https://accounts.google.com/ListAccounts?gpsia=1&source=ogb&mo=1&origin=https://www.google.com',
  MYACCOUNT_SLOT_BASE: 'https://myaccount.google.com/u/{index}/email',
  ONE_SLOT_BASE: 'https://one.google.com/u/{index}/',
  OGS_ACCOUNT_WIDGET_BASE:
    'https://ogs.google.com/u/{index}/widget/account?origin=https://myaccount.google.com&cn=account&pid=1&spid=1&hl=zh-CN',
  ACCOUNT_CHOOSER:
    'https://accounts.google.com/AccountChooser?continue=https://myaccount.google.com/',
};

export const CHECKLIST_STEPS = [
  {
    id: STEP_IDS.IP_CHECK,
    order: 0,
    code: '0',
    title: '出口 IP 节点',
    description: '核查浏览器网络出口，避免在国内直连或非目标区 IP 下提交变更。',
    inspectUrl: null,
    actionUrl: null,
    automatedSwitch: false,
  },
  {
    id: STEP_IDS.PAYMENTS_PROFILE,
    order: 1,
    code: '1',
    title: '付款资料地区',
    description: '检测 Google 付款中心地区，非目标区自动创建免税州付款资料。',
    inspectUrl: GOOGLE_URLS.PAYMENTS_SETTINGS,
    actionUrl: GOOGLE_URLS.PAYMENTS_SETTINGS,
    secondaryUrl: GOOGLE_URLS.PAYMENTS_METHODS,
    secondaryLabel: '支付方式',
    automatedSwitch: true,
  },
  {
    id: STEP_IDS.PLAY_REGION,
    order: 2,
    code: '2',
    title: 'Play 商店地区',
    description: '检测商店与家庭组地区，并在新付款资料就绪后自动切换。',
    inspectUrl: GOOGLE_URLS.PLAY_SETTINGS,
    actionUrl: GOOGLE_URLS.PLAY_SETTINGS,
    secondaryUrl: GOOGLE_URLS.PLAY_PAYMENT_METHODS,
    secondaryLabel: '支付方式',
    automatedSwitch: true,
  },
  {
    id: STEP_IDS.PERSONAL_INFO,
    order: 3,
    code: '3',
    title: '个人信息地址',
    description: '核查住址、工作地址与其他地址是否含中国信息并自动清理。',
    inspectUrl: GOOGLE_URLS.PERSONAL_INFO,
    actionUrl: GOOGLE_URLS.PERSONAL_INFO,
    automatedSwitch: true,
  },
  {
    id: STEP_IDS.GOOGLE_ONE,
    order: 4,
    code: '4',
    title: 'Google One 币种',
    description: '访问 Google One AI 页面，验收展示币种与代理节点是否一致。',
    inspectUrl: GOOGLE_URLS.GOOGLE_ONE_AI,
    actionUrl: GOOGLE_URLS.GOOGLE_ONE_AI,
    automatedSwitch: false,
  },
  {
    id: STEP_IDS.TERMS_FORM,
    order: 5,
    code: '5',
    title: '条款关联地区（最后申请）',
    description: '前面全部改好后压轴执行：确认清活动记录、留痕并提交变更表单。',
    inspectUrl: GOOGLE_URLS.COUNTRY_FORM,
    actionUrl: GOOGLE_URLS.COUNTRY_FORM,
    automatedSwitch: true,
  },
];

/**
 * 根据目标账号（email / index）为各 Google 站点构造原生绑定账号的 URL
 */
export function buildAccountUrl(rawUrl, targetAccount) {
  if (!rawUrl || !targetAccount) return rawUrl;
  const email = String(targetAccount.email || '').trim();
  const hasIndex =
    targetAccount.index !== undefined &&
    targetAccount.index !== null &&
    targetAccount.index !== '' &&
    !Number.isNaN(Number(targetAccount.index));
  const idx = hasIndex ? Number(targetAccount.index) : null;

  // 若既无邮箱也未显式指定非 0 索引（默认当前会话模式），不强改 URL
  if (!email && (idx === null || targetAccount.mode === 'default')) {
    return rawUrl;
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }

  const host = parsed.hostname.toLowerCase();
  const authUserParam = email || String(idx);

  // payments.google.com/gp/w/home/... -> /gp/w/u/{idx}/home/...
  if (host === 'payments.google.com' && idx !== null) {
    if (parsed.pathname.startsWith('/gp/w/home/')) {
      parsed.pathname = parsed.pathname.replace('/gp/w/home/', `/gp/w/u/${idx}/home/`);
    } else if (/^\/gp\/w\/u\/\d+\//.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(/^\/gp\/w\/u\/\d+\//, `/gp/w/u/${idx}/`);
    }
  }

  // myaccount.google.com/personal-info -> /u/{idx}/personal-info
  if (host === 'myaccount.google.com' && idx !== null) {
    if (/^\/u\/\d+\//.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(/^\/u\/\d+\//, `/u/${idx}/`);
    } else {
      parsed.pathname = `/u/${idx}${parsed.pathname.startsWith('/') ? '' : '/'}${parsed.pathname}`;
    }
  }

  // one.google.com/ai -> /u/{idx}/ai
  if (host === 'one.google.com' && idx !== null) {
    if (/^\/u\/\d+\//.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(/^\/u\/\d+\//, `/u/${idx}/`);
    } else {
      parsed.pathname = `/u/${idx}${parsed.pathname.startsWith('/') ? '' : '/'}${parsed.pathname}`;
    }
  }

  // Google 搜索优先传数字 authuser
  if (host === 'www.google.com') {
    if (idx !== null) {
      parsed.searchParams.set('authuser', String(idx));
    } else if (email) {
      parsed.searchParams.set('authuser', email);
    }
    return parsed.toString();
  }

  // 全站统一附加 authuser 查询参数做双保险（Google Play / Policies / MyActivity / Payments 均识别）
  if (authUserParam) {
    parsed.searchParams.set('authuser', authUserParam);
  }

  return parsed.toString();
}

/**
 * 构造 Google 官方 AccountChooser 强制切号跳转地址
 */
export function buildAccountChooserUrl(email, continueUrl) {
  if (!email || !continueUrl) return continueUrl;
  const chooser = new URL('https://accounts.google.com/AccountChooser');
  chooser.searchParams.set('Email', email.trim());
  chooser.searchParams.set('continue', continueUrl);
  return chooser.toString();
}

/**
 * 解析 Google ListAccounts 接口返回的原始文本
 * 支持：
 * - 标准 XSSI JSON：)]}'\n["gaia.l.a.r",[["gaia.l.a",1,"Name","email@gmail.com","https://avatar...",...]]]
 * - 二次字符串转义或嵌套结构
 */
export function parseListAccountsResponse(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  const cleaned = rawText.replace(/^\)\]\}'\s*/, '').trim();
  if (!cleaned) return [];

  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
    if (typeof parsed === 'string') {
      parsed = JSON.parse(parsed);
    }
  } catch {
    parsed = null;
  }

  const accounts = [];
  const seenEmails = new Set();

  const pushAccount = ({ email, name = '', avatar = '', index = accounts.length, isDefault = false }) => {
    const normEmail = String(email || '').trim();
    if (!normEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) return;
    // 过滤非用户邮箱的示例/系统域名
    if (/@(?:example\.com|gstatic\.com|googleusercontent\.com)$/i.test(normEmail)) return;
    const key = normEmail.toLowerCase();
    if (seenEmails.has(key)) return;
    seenEmails.add(key);
    accounts.push({
      index: Number.isFinite(Number(index)) ? Number(index) : accounts.length,
      name: (name && String(name).trim()) || normEmail.split('@')[0],
      email: normEmail,
      avatar: avatar && /^https?:\/\//.test(avatar) ? avatar : '',
      isDefault: Boolean(isDefault || accounts.length === 0),
    });
  };

  if (parsed) {
    const rows = Array.isArray(parsed?.[1]) ? parsed[1] : Array.isArray(parsed) ? parsed : [];
    rows.forEach((entry, idx) => {
      if (!Array.isArray(entry)) return;
      let email = typeof entry[3] === 'string' && entry[3].includes('@') ? entry[3].trim() : '';
      if (!email) {
        const found = entry.find((v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
        if (found) email = found.trim();
      }
      if (!email) return;
      const name = typeof entry[2] === 'string' ? entry[2].trim() : '';
      const avatar = typeof entry[4] === 'string' ? entry[4] : '';
      const isDefault = Boolean(entry[8] === 1 || idx === 0);
      pushAccount({ email, name, avatar, index: idx, isDefault });
    });
  }

  // 若 JSON 结构有变动，用 gaia.l.a 条目正则兜底提取
  if (accounts.length === 0) {
    const gaiaRe = /"gaia\.l\.a"\s*,\s*\d+\s*,\s*"([^"]*)"\s*,\s*"([^"\s@]+@[^"\s@]+\.[^"\s@]+)"/g;
    let m;
    let idx = 0;
    while ((m = gaiaRe.exec(cleaned)) !== null) {
      pushAccount({ email: m[2], name: m[1], index: idx, isDefault: idx === 0 });
      idx++;
    }
  }

  return accounts;
}

/**
 * 从单个 /u/{slotIndex}/ 页面 HTML 中提取当前槽位唯一激活的主账号
 * 权威优先级：
 * 1) Google Wiz 全局官方键 WIZ_global_data["oPEP7c"]（绝对唯一代表当前 /u/{slot}/ 登录邮箱，绝不混入其他账号）
 * 2) 顶栏 One Google Bar 的 aria-label="Google 账号：Name (email)"
 * 严禁在此处匹配「其他账号切换列表」的 lh3 头像三元组，彻底杜绝吞掉 u/0、错标 u/1！
 */
export function parsePrimaryAccountFromSlotHtml(htmlText, slotIndex) {
  if (!htmlText || typeof htmlText !== 'string') return null;

  const decodeEscapes = (str) =>
    String(str || '')
      .replace(/\\u003d/gi, '=')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u0040/gi, '@')
      .replace(/\\x40/gi, '@')
      .replace(/\\"/g, '"');

  const text = decodeEscapes(htmlText);

  // 辅助提取昵称（从 aria-label）
  const ariaRe =
    /Google\s*(?:账号|帳戶|Account)\s*[:：]\s*([^("<>\n]{1,50}?)\s*\(([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\)/i;
  const ariaM = text.match(ariaRe);
  const ariaName = ariaM ? ariaM[1].trim() : '';
  const ariaEmail = ariaM ? ariaM[2].trim() : '';

  // 1. 最高权威：Google Wiz 全局键 "oPEP7c":"user@gmail.com"（所有 myaccount / one / payments / play 均使用）
  const wizEmailMatch = text.match(
    /"oPEP7c"\s*:\s*"([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})"/
  );
  if (wizEmailMatch && !/@(?:example\.com|gstatic\.com|googleusercontent\.com)$/i.test(wizEmailMatch[1])) {
    const email = wizEmailMatch[1].trim();
    const matchedName =
      ariaEmail && ariaEmail.toLowerCase() === email.toLowerCase() && ariaName
        ? ariaName
        : email.split('@')[0];
    return {
      index: slotIndex,
      name: matchedName,
      email,
      avatar: '',
      isDefault: slotIndex === 0,
      indexVerified: true,
    };
  }

  // 2. 次高权威：页面顶栏 Google 账号 aria-label
  if (ariaEmail && !/@(?:example\.com|gstatic\.com|googleusercontent\.com)$/i.test(ariaEmail)) {
    return {
      index: slotIndex,
      name: ariaName || ariaEmail.split('@')[0],
      email: ariaEmail,
      avatar: '',
      isDefault: slotIndex === 0,
      indexVerified: true,
    };
  }

  // 3. 兜底：页面正文明文「您目前登录的账号为 xxx@gmail.com」
  const inlineM = text.match(
    /(?:您目前登录的账号为|您目前登入的帳戶為|signed in as|logged in as)\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i
  );
  if (inlineM && !/@(?:example\.com|gstatic\.com|googleusercontent\.com)$/i.test(inlineM[1])) {
    const email = inlineM[1].trim();
    return {
      index: slotIndex,
      name: email.split('@')[0],
      email,
      avatar: '',
      isDefault: slotIndex === 0,
      indexVerified: true,
    };
  }

  return null;
}

/**
 * 通过 ogs/u/0/widget/account 与 ogs/u/1/widget/account 的「其他账号列表」做集合对称差，
 * 100% 精确还原完整账号全集及 u/0, u/1, u/2, u/3... 官方序号：
 * - L0 = S \ {u/0}（来自 ogs/u/0）
 * - L1 = S \ {u/1}（来自 ogs/u/1）
 * - L1 \ L0 = {u/0}；L0 \ L1 = {u/1}；L0 ∩ L1 按 L0 原顺序依次为 u/2, u/3...
 */
export function reconcileOgsPairAccounts(ogs0List, ogs1List) {
  const list0 = Array.isArray(ogs0List) ? ogs0List : [];
  const list1 = Array.isArray(ogs1List) ? ogs1List : [];
  if (list0.length === 0 && list1.length === 0) return [];

  const keyOf = (a) => String(a?.email || '').trim().toLowerCase();
  const map0 = new Map(list0.map((a) => [keyOf(a), a]));
  const map1 = new Map(list1.map((a) => [keyOf(a), a]));

  const onlyIn1 = list1.filter((a) => !map0.has(keyOf(a))); // 缺失于 ogs/u/0 => 必为 u/0
  const onlyIn0 = list0.filter((a) => !map1.has(keyOf(a))); // 缺失于 ogs/u/1 => 必为 u/1
  const common = list0.filter((a) => map1.has(keyOf(a))); // 两者共有 => u/2, u/3...

  // 仅当对称差清晰命中（各 1 个，即典型多账号会话）时，按官方槽位精确赋 index
  if (onlyIn1.length === 1 && onlyIn0.length === 1) {
    const result = [];
    result.push({
      ...onlyIn1[0],
      index: 0,
      isDefault: true,
      indexVerified: true,
    });
    result.push({
      ...onlyIn0[0],
      index: 1,
      isDefault: false,
      indexVerified: true,
    });
    common.forEach((item, offset) => {
      const idx = item.indexVerified && item.index !== null && item.index >= 2 ? item.index : offset + 2;
      result.push({
        ...item,
        index: idx,
        isDefault: false,
        indexVerified: true,
      });
    });
    return result;
  }

  // 若两者完全相同（例如账号只有 1 个导致 u/1 重定向回 u/0），直接返回合并去重结果
  const merged = [];
  const seen = new Set();
  for (const item of [...list0, ...list1]) {
    const k = keyOf(item);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    merged.push(item);
  }
  return merged;
}

/**
 * 从 Google 官方账号页面 HTML 中提取已登录账号列表
 * 支持 OGS Widget 三元组、显式 /u/N & authuser=N 链接、HTML 文本邮箱与 data-email
 */
export function parseAccountsFromHtml(htmlText, { includeLooseEmails = false } = {}) {
  if (!htmlText || typeof htmlText !== 'string') return [];

  const accounts = [];
  const byEmail = new Map();

  const decodeEscapes = (str) =>
    String(str || '')
      .replace(/\\u003d/gi, '=')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u0040/gi, '@')
      .replace(/\\x40/gi, '@')
      .replace(/\\"/g, '"');

  const upsert = (email, name = '', index = null) => {
    const cleanEmail = decodeEscapes(email).trim();
    if (!/^[^\s@"'<>\\]+@[^\s@"'<>\\]+\.[a-zA-Z]{2,}$/.test(cleanEmail)) return;
    if (
      /@(?:example\.com|gstatic\.com|googleusercontent\.com|google\.com\.invalid|w3\.org|schema\.org)$/i.test(
        cleanEmail
      )
    ) {
      return;
    }
    const key = cleanEmail.toLowerCase();
    const validIdx =
      index !== null && index !== undefined && !Number.isNaN(Number(index)) ? Number(index) : null;
    const existing = byEmail.get(key);
    if (existing) {
      if (existing.index === null && validIdx !== null) {
        existing.index = validIdx;
        existing.isDefault = validIdx === 0;
        existing.indexVerified = true;
      }
      if ((!existing.name || existing.name === existing.email.split('@')[0]) && name) {
        existing.name = decodeEscapes(name).trim();
      }
      return;
    }
    const item = {
      index: validIdx,
      name: (name && decodeEscapes(name).trim()) || cleanEmail.split('@')[0],
      email: cleanEmail,
      avatar: '',
      isDefault: validIdx === 0,
      indexVerified: validIdx !== null,
    };
    byEmail.set(key, item);
    accounts.push(item);
  };

  const text = decodeEscapes(htmlText);

  // 1. 显式带有 /u/N/ 或 authuser=N 映射关系的邮箱（限定在同一标签/片段内不跨 < >）
  const authLinkRe =
    /(?:\/u\/(\d+)\/|authuser=(\d+))[^<>]{0,180}?([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;
  let m;
  while ((m = authLinkRe.exec(text)) !== null) {
    const idx = Number(m[1] ?? m[2]);
    upsert(m[3], '', idx);
  }

  // 2. OGS / AF_initDataCallback 元组（保留原始渲染顺序）
  const ogsTupleRe =
    /"([^"\\]{1,60})"\s*,\s*"([^"\\\s@]+@[^"\\\s@]+\.[a-zA-Z]{2,})"\s*,\s*"https?:\/\/lh\d\.googleusercontent\.com/gi;
  while ((m = ogsTupleRe.exec(text)) !== null) {
    upsert(m[2], m[1], null);
  }

  // 3. AccountChooser / OGS 标准属性
  const attrRe = /data-(?:identifier|email)\s*=\s*["']([^"'\s@]+@[^"'\s@]+\.[^"'\s@]+)["']/gi;
  while ((m = attrRe.exec(text)) !== null) {
    upsert(m[1], '', null);
  }

  // 4. Google 账号 aria-label
  const ariaRe =
    /Google\s*(?:账号|帳戶|Account)\s*[:：]\s*([^("<>\n]{1,50}?)\s*\(([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\)/gi;
  while ((m = ariaRe.exec(text)) !== null) {
    upsert(m[2], m[1], null);
  }

  // 5. 宽松提取（用于单账号 OGS 顶部明文邮箱 >user@gmail.com< 或 AccountChooser 兜底）
  if (includeLooseEmails || (accounts.length === 0 && /AccountChooser|gaia|SignOutOptions|ogs\.google\.com/i.test(text))) {
    const tagEmailRe = />\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\s*</g;
    while ((m = tagEmailRe.exec(text)) !== null) {
      upsert(m[1], '', null);
    }
    const jsonEmailRe = /"([a-zA-Z0-9._%+-]+@(?:gmail\.com|googlemail\.com))"/g;
    while ((m = jsonEmailRe.exec(text)) !== null) {
      upsert(m[1], '', null);
    }
  }

  return accounts;
}

/**
 * 判断提取到的地区字符串是否属于目标地区
 */
export function matchesTargetRegion(text, targetRegionCode) {
  if (!text) return false;
  const normalized = String(text).trim().toLowerCase();
  const preset = TARGET_REGIONS[targetRegionCode];
  if (!preset) return false;
  return preset.aliases.some((alias) => normalized.includes(alias.toLowerCase()));
}

/**
 * 判断文本是否包含中国大陆特征（含常见国内省市与币种）
 */
export function looksLikeChinaRegion(text) {
  if (!text) return false;
  const normalized = String(text).trim().toLowerCase();
  if (DISALLOWED_CHINA_ALIASES.some((alias) => normalized.includes(alias))) {
    if (
      (normalized.includes('hong kong') || normalized.includes('香港')) &&
      !normalized.includes('mainland') &&
      !normalized.includes('中国大陆')
    ) {
      return false;
    }
    return true;
  }
  const cnAddressHints = [
    '北京市', '上海市', '广州市', '深圳市', '杭州市', '成都市', '南京市',
    '武汉市', '西安市', '苏州市', '天津市', '重庆市', '海淀区', '朝阳区',
    '浦东新区', '南山区', '福田区', '广东省', '浙江省', '江苏省', '四川省',
    '湖北省', '山东省', '河南省', '福建省', 'beijing', 'shanghai', 'shenzhen',
    'guangzhou', 'hangzhou', 'haidian',
  ];
  return cnAddressHints.some((hint) => normalized.includes(hint));
}

/**
 * 综合判断是否可购买 Google One（核心判据：1.3 条款关联地区不是中国即可，
 * 辅以出口 IP、付款资料与家庭组成员态给出精准行动提示）
 */
export function evaluateGoogleOneReadiness(state) {
  const steps = state?.steps || {};
  const terms = steps[STEP_IDS.TERMS_FORM] || {};
  const ip = steps[STEP_IDS.IP_CHECK] || {};
  const pay = steps[STEP_IDS.PAYMENTS_PROFILE] || {};
  const gOne = steps[STEP_IDS.GOOGLE_ONE] || {};

  const termsRegion = String(terms.detectedRegion || '').trim();

  // 1. 尚未体检条款地区或未明文读出具体国家
  if (
    !termsRegion ||
    terms.status === STEP_STATUS.IDLE ||
    /未明文显示|待提交|已点击提交|已申请/.test(termsRegion)
  ) {
    if (/已申请|已点击提交/.test(termsRegion)) {
      const keepRegion =
        terms.vpnKeepRegion ||
        termsRegion.replace(/^已(?:申请|点击提交)\s*->\s*/, '').trim() ||
        '目标地区';
      return {
        level: 'warn',
        badge: '待审核后可购',
        message: `已提交条款地区变更申请，审核通过后即可购买 Google One；审核期间使用此账号时请最好保持「${keepRegion}」节点 VPN。`,
        canBuyNow: false,
      };
    }
    return {
      level: 'idle',
      badge: '购买资格待检测',
      message: '请先体检「5. 条款关联地区」，只要条款地区不是中国即可购买 Google One。',
      canBuyNow: false,
    };
  }

  // 2. 审核中
  if (/审核中/.test(termsRegion)) {
    return {
      level: 'warn',
      badge: '变更审核中',
      message: '条款关联地区变更正在审核（通常 30 分钟～2 天），通过且非中国后即可购买 Google One。',
      canBuyNow: false,
    };
  }

  // 3. 一票否决：条款关联地区仍是中国
  if (looksLikeChinaRegion(termsRegion)) {
    return {
      level: 'error',
      badge: '暂不可购买 Google One',
      message: `条款关联地区仍为「${termsRegion}」，需先完成「5. 条款关联地区」变更并等待审核通过。`,
      canBuyNow: false,
    };
  }

  // 4. 条款地区已明确非中国 -> 具备购买资格，再结合家庭组 / IP / 付款资料给出细化提示
  if (/家庭组/.test(String(gOne.detectedRegion || ''))) {
    return {
      level: 'ok',
      badge: '已享 Google One 家庭组',
      message: `条款地区为「${termsRegion}」（非中国）且已在家庭组会员内，无需单独购买。`,
      canBuyNow: false,
    };
  }

  if (ip.status === STEP_STATUS.ERROR || state?.ipInfo?.countryCode === 'CN') {
    return {
      level: 'warn',
      badge: '切节点后可购买',
      message: `条款地区已是「${termsRegion}」（非中国），请先切换非中国代理节点后再前往购买 Google One。`,
      canBuyNow: true,
    };
  }

  if (pay.status === STEP_STATUS.ERROR || looksLikeChinaRegion(pay.detectedRegion)) {
    return {
      level: 'warn',
      badge: '可购买（建议先切付款区）',
      message: `条款地区已是「${termsRegion}」（非中国）满足条件，建议先将「1. 付款资料」切至目标区再结账。`,
      canBuyNow: true,
    };
  }

  return {
    level: 'ok',
    badge: '可购买 Google One',
    message: `条款地区为「${termsRegion}」（非中国），满足 Google One 购买与 Antigravity 使用条件。`,
    canBuyNow: true,
  };
}
