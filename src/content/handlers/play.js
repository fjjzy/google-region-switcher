/**
 * 1.2 Google Play 商店地区处理器（play.google.com/settings）
 * 多策略高精度识别：
 * 1) 定位并按需展开「国家/地区和个人资料 / Country and profiles」区块（支持向上 4 层与兄弟容器）
 * 2) 扫描区块内文本与国旗 img[alt]（覆盖 30+ 常见国家简/繁/英）
 * 3) 兜底解析 Play 商店页脚地区（如「美国 (中文)」「United States (English)」）与页面 gl 国家码
 */
(function initPlayHandler(global) {
  const D = global.GRS_DOM;

  const KNOWN_COUNTRIES = [
    { label: '美国', aliases: ['美国', '美國', 'united states', 'usa'] },
    { label: '中国', aliases: ['中国大陆', '中國大陸', '中国', '中國', 'china'] },
    { label: '日本', aliases: ['日本', 'japan'] },
    { label: '新加坡', aliases: ['新加坡', 'singapore'] },
    { label: '香港', aliases: ['香港', 'hong kong'] },
    { label: '台湾', aliases: ['台湾', '台灣', 'taiwan'] },
    { label: '英国', aliases: ['英国', '英國', 'united kingdom'] },
    { label: '加拿大', aliases: ['加拿大', 'canada'] },
    { label: '澳大利亚', aliases: ['澳大利亚', '澳洲', 'australia'] },
    { label: '德国', aliases: ['德国', '德國', 'germany'] },
    { label: '法国', aliases: ['法国', '法國', 'france'] },
    { label: '韩国', aliases: ['韩国', '韓國', 'south korea', 'korea'] },
    { label: '印度', aliases: ['印度', 'india'] },
    { label: '土耳其', aliases: ['土耳其', 'turkey', 'türkiye'] },
    { label: '巴西', aliases: ['巴西', 'brazil'] },
    { label: '马来西亚', aliases: ['马来西亚', '馬來西亞', 'malaysia'] },
    { label: '菲律宾', aliases: ['菲律宾', '菲律賓', 'philippines'] },
    { label: '泰国', aliases: ['泰国', '泰國', 'thailand'] },
    { label: '印度尼西亚', aliases: ['印度尼西亚', '印尼', 'indonesia'] },
  ];

  const GL_CODE_MAP = {
    US: '美国 (US)',
    CN: '中国 (CN)',
    JP: '日本 (JP)',
    SG: '新加坡 (SG)',
    HK: '香港 (HK)',
    TW: '台湾 (TW)',
    GB: '英国 (GB)',
    CA: '加拿大 (CA)',
    AU: '澳大利亚 (AU)',
    DE: '德国 (DE)',
    KR: '韩国 (KR)',
    IN: '印度 (IN)',
    TR: '土耳其 (TR)',
  };

  function matchKnownCountry(text) {
    if (!text) return null;
    const norm = D.normalizeText(text);
    const lower = norm.toLowerCase();

    // 优先整词/独立行匹配
    for (const entry of KNOWN_COUNTRIES) {
      for (const alias of entry.aliases) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(?:^|[\\s:：·•\\(（])${escaped}(?:$|[\\s\\)），,。])`, 'i');
        if (re.test(norm)) {
          return entry.label;
        }
      }
    }

    // 其次包含匹配
    for (const entry of KNOWN_COUNTRIES) {
      for (const alias of entry.aliases) {
        if (lower.includes(alias.toLowerCase())) {
          return entry.label;
        }
      }
    }
    return null;
  }

  async function findAndExpandCountrySection() {
    const headings = D.queryAllDeep('h1, h2, h3, h4, button, div, span, section').filter(D.isVisible);
    for (const el of headings) {
      const txt = D.getElementText(el);
      if (/^(国家\/地区和个人资料|國家\/地區和個人資料|Country and profiles|国家\/地区|Country\/Region)$/i.test(txt)) {
        // 如果该标题本身位于折叠面板触发按钮内，先点开它
        const toggle = el.closest?.('[aria-expanded="false"], button[aria-expanded="false"]');
        if (toggle) {
          await D.clickElement(toggle);
          await D.sleep(400);
        }

        // 向上最多 4 层找包含足够正文内容的区块容器
        let box = el.closest?.('section, article, [role="region"]');
        if (!box) {
          let cur = el.parentElement;
          for (let i = 0; i < 4 && cur; i++) {
            const curText = D.normalizeText(cur.innerText || '');
            if (curText.length > txt.length + 2 && curText.length < 1200) {
              box = cur;
              break;
            }
            cur = cur.parentElement;
          }
        }
        return { heading: el, container: box || el.parentElement || el };
      }
    }
    return null;
  }

  function extractPlayRegion(sectionInfo) {
    // 策略 1：优先从「国家/地区和个人资料」区块及紧邻兄弟元素中提取
    if (sectionInfo) {
      const candidates = [
        sectionInfo.container,
        sectionInfo.container?.nextElementSibling,
        sectionInfo.heading?.nextElementSibling,
      ].filter(Boolean);

      for (const node of candidates) {
        // 检查国旗图片 alt 属性（Google Play 网页常放国旗 <img alt="美国">）
        const imgs = node.querySelectorAll ? Array.from(node.querySelectorAll('img[alt]')) : [];
        for (const img of imgs) {
          const hit = matchKnownCountry(img.getAttribute('alt'));
          if (hit) return { region: hit, source: 'profile-flag' };
        }
        const hitText = matchKnownCountry(node.innerText || node.textContent || '');
        if (hitText) return { region: hitText, source: 'profile-section' };
      }
    }

    // 策略 2：从整页正文中定位「国家/地区和个人资料」后 400 字符窗口
    const rawBody = document.body?.innerText || '';
    const idx = rawBody.search(/国家\/地区和个人资料|國家\/地區和個人資料|Country and profiles/i);
    if (idx !== -1) {
      const snippet = rawBody.slice(idx, idx + 420);
      const hit = matchKnownCountry(snippet);
      if (hit) return { region: hit, source: 'body-window' };
    }

    // 策略 3：解析 Google Play 页脚地区（如「美国 (中文)」「新加坡 (简体中文)」「United States (English)」）
    const footer = document.querySelector('footer, [role="contentinfo"]');
    const footerText = footer?.innerText || rawBody.slice(-500);
    const footerLocaleMatch = footerText.match(
      /([A-Za-z\u4e00-\u9fa5\s]{2,24})\s*[（(]\s*(?:中文|简体中文|繁體中文|English|日本語|한국어)[^）)]*[）)]/i
    );
    if (footerLocaleMatch && footerLocaleMatch[1]) {
      const hit = matchKnownCountry(footerLocaleMatch[1]);
      if (hit) return { region: hit, source: 'footer' };
    }

    // 策略 4：兜底从 URL gl 参数或页面 HTML 的 WIZ_global_data 提取 Play 区域码
    try {
      const urlGl = new URL(global.location.href).searchParams.get('gl');
      if (urlGl && GL_CODE_MAP[urlGl.toUpperCase()]) {
        return { region: GL_CODE_MAP[urlGl.toUpperCase()], source: 'url-gl' };
      }
    } catch {
      // ignore
    }

    const scripts = Array.from(document.querySelectorAll('script')).slice(0, 15);
    for (const sc of scripts) {
      const txt = sc.textContent || '';
      if (!txt || txt.length > 200000) continue;
      const glMatch = txt.match(/"(?:gl|countryCode|FdrFJe)"\s*:\s*"([A-Z]{2})"/);
      if (glMatch && GL_CODE_MAP[glMatch[1]]) {
        return { region: GL_CODE_MAP[glMatch[1]], source: 'wiz-gl' };
      }
    }

    return null;
  }

  async function handle(payload) {
    if (global.window !== global.top) return { handled: false };

    const auth = D.detectAuthRequired();
    if (auth) return auth;

    const { mode, runMode, targetRegion } = payload;

    const sectionInfo = await D.waitFor(() => findAndExpandCountrySection(), {
      timeout: 3500,
      interval: 300,
    });

    const extracted = extractPlayRegion(sectionInfo);
    const detected = extracted?.region || null;

    if (!detected) {
      return {
        handled: true,
        status: 'warn',
        detectedRegion: null,
        needsManualUrl: 'https://play.google.com/store/paymentmethods',
        detail:
          'Play 设置页未展示「国家/地区和个人资料」区块（通常说明该账号尚未添加付款资料或暂未触发网页端换区入口），可先完成 1.1 付款资料或打开支付方式页核查。',
      };
    }

    const isTarget = D.matchesTargetRegion(detected, targetRegion);
    const isChina = D.looksLikeChina(detected);
    const sourceNote = extracted.source === 'footer' || extracted.source === 'wiz-gl' ? '（通过 Play 商店页脚/区域码识别）' : '';

    if (mode === 'inspect') {
      if (isTarget && !isChina) {
        return {
          handled: true,
          status: 'ok',
          detectedRegion: detected,
          detail: `Google Play 商店当前地区为「${detected}」${sourceNote}，已符合目标地区 ${targetRegion.nameZh}。`,
        };
      }
      return {
        handled: true,
        status: isChina ? 'error' : 'warn',
        detectedRegion: detected,
        detail: isChina
          ? `检测到 Google Play 商店地区为「${detected}」（中国区）${sourceNote}，新增 ${targetRegion.nameZh} 付款资料后需在此切换！`
          : `Google Play 当前地区为「${detected}」${sourceNote}，与目标地区 ${targetRegion.nameZh} 不一致。`,
      };
    }

    // switch 模式
    if (isTarget && !isChina) {
      return {
        handled: true,
        status: 'ok',
        detectedRegion: detected,
        detail: `Google Play 商店地区已是「${detected}」，无需切换。`,
      };
    }

    const switchPatterns = [
      new RegExp(`切换到.*${targetRegion.nameZh}`, 'i'),
      new RegExp(`switch to.*${targetRegion.nameEn}`, 'i'),
      new RegExp(`${targetRegion.nameZh}.*Play`, 'i'),
      new RegExp(`${targetRegion.nameEn}.*Play`, 'i'),
      targetRegion.nameZh,
      targetRegion.nameEn,
    ];

    const switchBtn = D.findElementByText(
      'button, a, [role="button"], [role="radio"], [role="listitem"]',
      switchPatterns,
      { root: sectionInfo?.container || document }
    );

    if (!switchBtn) {
      return {
        handled: true,
        status: 'action_needed',
        detectedRegion: detected,
        pauseForUser: true,
        needsManualUrl: 'https://play.google.com/store/paymentmethods',
        detail: `Play 商店当前地区为「${detected}」，页面暂未显示「切换到 ${targetRegion.nameZh}」入口（可能刚新增的付款资料未同步、需绑卡或 12 个月内已切换过）。请核查支付方式页后继续。`,
      };
    }

    if (runMode === 'confirm') {
      D.highlightElement(switchBtn, `点击切换至 ${targetRegion.nameZh}`);
      return {
        handled: true,
        status: 'action_needed',
        detectedRegion: detected,
        pauseForUser: true,
        detail: `已定位到「切换到 ${targetRegion.nameZh} Play 商店」入口并高亮，请点击确认后继续。`,
      };
    }

    await D.clickElement(switchBtn);
    await D.sleep(1000);

    const pageTextAfter = D.normalizeText(document.body?.innerText || '');
    if (/添加信用卡|借记卡|add credit or debit card|add payment method|绑定付款方式/i.test(pageTextAfter)) {
      return {
        handled: true,
        status: 'action_needed',
        detectedRegion: detected,
        pauseForUser: true,
        needsManualUrl: 'https://play.google.com/store/paymentmethods',
        detail: `已触发切换到 ${targetRegion.nameZh}，但 Google Play 要求绑定目标地区支付方式（工具不会自动填银行卡）。请完成绑定后继续。`,
      };
    }

    const confirmBtn = await D.waitFor(
      () =>
        D.findElementByText('button, [role="button"]', [
          /^继续$/,
          /^确认$/,
          /^切换$/,
          /^Continue$/i,
          /^Confirm$/i,
          /^Switch$/i,
        ]),
      { timeout: 3000, interval: 250 }
    );
    if (confirmBtn) {
      await D.clickElement(confirmBtn);
      await D.sleep(1500);
    }

    return {
      handled: true,
      status: 'ok',
      detectedRegion: targetRegion.nameZh,
      detail: `已自动触发 Google Play 商店地区切换至 ${targetRegion.nameZh}（生效通常需几分钟至 48 小时）。`,
    };
  }

  global.GRS_HANDLERS.play = { handle };
})(globalThis);
