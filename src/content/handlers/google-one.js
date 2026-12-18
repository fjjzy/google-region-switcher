/**
 * 1.5 Google One AI 支付币种验收处理器（one.google.com/ai）
 * 检测页面展示的订阅方案币种（如 US$19.99 /月），验证付款资料与代理节点是否一致生效
 */
(function initGoogleOneHandler(global) {
  const D = global.GRS_DOM;

  const CURRENCY_RULES = [
    { code: 'USD', label: '美元 (US$)', re: /US\$\s?\d+(?:\.\d+)?|USD\s?\d+(?:\.\d+)?|\$\s?(?:4\.99|19\.99|99\.99|199\.99)/i },
    { code: 'CNY', label: '人民币 (CN¥)', re: /(?:CN¥|RMB|人民币)\s?\d+(?:\.\d+)?/i },
    { code: 'HKD', label: '港币 (HK$)', re: /HK\$\s?\d+(?:\.\d+)?|HKD\s?\d+/i },
    { code: 'SGD', label: '新加坡元 (S$)', re: /(?:S\$|SG\$|SGD)\s?\d+(?:\.\d+)?/i },
    { code: 'TWD', label: '新台币 (NT$)', re: /(?:NT\$|TWD)\s?\d+/i },
    { code: 'CAD', label: '加元 (CA$)', re: /(?:CA\$|CAD)\s?\d+(?:\.\d+)?/i },
    { code: 'AUD', label: '澳元 (A$)', re: /(?:A\$|AU\$|AUD)\s?\d+(?:\.\d+)?/i },
    { code: 'KRW', label: '韩元 (₩)', re: /(?:₩|KRW)\s?\d[\d,]*/i },
    { code: 'JPY', label: '日元 (¥)', re: /(?:JP¥|JPY|￥|¥)\s?\d{3,6}|(?:\d{3,6})\s?円/i },
    { code: 'EUR', label: '欧元 (€)', re: /€\s?\d+(?:[.,]\d+)?/i },
    { code: 'GBP', label: '英镑 (£)', re: /£\s?\d+(?:\.\d+)?/i },
  ];

  function detectCurrencyFromPage() {
    const text = D.normalizeText(document.body?.innerText || '');
    if (!text) return null;

    if (
      /与您的方案管理员联系|由方案管理员.*管理|contact your plan manager|managed by your plan manager/i.test(
        text
      )
    ) {
      return { code: 'FAMILY_MEMBER', label: 'Google One 家庭组成员', sample: '' };
    }

    const hits = [];
    for (const rule of CURRENCY_RULES) {
      const m = text.match(rule.re);
      if (m) {
        hits.push({ code: rule.code, label: rule.label, sample: m[0] });
      }
    }

    // 兜底捕获通用 $xx.xx（仅在没命中 HK$/S$/NT$ 时归为 USD）
    if (hits.length === 0) {
      const usdFallback = text.match(/(?<![A-Z])\$\s?\d+(?:\.\d{2})?/);
      if (usdFallback) {
        hits.push({ code: 'USD', label: '美元 ($)', sample: usdFallback[0] });
      }
    }

    return hits[0] || null;
  }

  async function handle(payload) {
    if (global.window !== global.top) return { handled: false };

    const auth = D.detectAuthRequired();
    if (auth) return auth;

    const { targetRegion } = payload;

    const hit = await D.waitFor(() => detectCurrencyFromPage(), {
      timeout: 6000,
      interval: 350,
    });

    if (hit?.code === 'FAMILY_MEMBER') {
      return {
        handled: true,
        status: 'ok',
        detectedRegion: 'Google One 家庭组成员',
        detail:
          '当前账号已加入 Google One 家庭组（由方案管理员管理，不展示独立套餐标价卡片），属正常可用状态。',
      };
    }

    if (!hit) {
      const bodyText = D.normalizeText(document.body?.innerText || '');
      if (
        /与您的方案管理员联系|由方案管理员.*管理|contact your plan manager|managed by your plan manager/i.test(
          bodyText
        )
      ) {
        return {
          handled: true,
          status: 'ok',
          detectedRegion: 'Google One 家庭组成员',
          detail:
            '当前账号已加入 Google One 家庭组（由方案管理员管理，不展示独立套餐标价卡片），属正常可用状态。',
        };
      }
      if (/not available in your country|您所在的国家\/地区暂不支持|不可用/i.test(bodyText)) {
        return {
          handled: true,
          status: 'error',
          detectedRegion: '页面提示地区不可用',
          detail: 'Google One AI 页面提示当前所在地区暂不支持！请检查代理节点是否为全局美国/目标地区节点。',
        };
      }
      return {
        handled: true,
        status: 'warn',
        detectedRegion: '未检测到币种',
        detail: '已打开 Google One AI 页面，但未识别到价格币种卡片（可能已订阅或页面仍在渲染）。',
      };
    }

    const expectedCodes = targetRegion.currencyCodes || ['USD'];
    const isExpected = expectedCodes.some((c) => c.toUpperCase().includes(hit.code) || hit.code === c.toUpperCase());

    if (hit.code === 'CNY') {
      return {
        handled: true,
        status: 'error',
        detectedRegion: `${hit.label} · ${hit.sample}`,
        detail: `检测到 Google One 显示人民币计费（${hit.sample}），说明代理节点或付款资料仍受中国区影响！`,
      };
    }

    if (isExpected) {
      return {
        handled: true,
        status: 'ok',
        detectedRegion: `${hit.label} · ${hit.sample}`,
        detail: `验收通过！Google One AI 页面正常显示 ${hit.label}（样例：${hit.sample}），与目标地区 ${targetRegion.nameZh} 一致。`,
      };
    }

    return {
      handled: true,
      status: 'warn',
      detectedRegion: `${hit.label} · ${hit.sample}`,
      detail: `当前 Google One 显示 ${hit.label}（${hit.sample}），与目标地区 ${targetRegion.nameZh} 的默认币种不一致，受当前加速器节点属地影响。`,
    };
  }

  global.GRS_HANDLERS.googleOne = { handle };
})(globalThis);
