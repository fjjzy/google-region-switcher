/**
 * 通用 Google DOM 自动化工具集
 * 适配 Shadow DOM、Material Web Components、多语言（简/繁/英）与受控表单事件链
 */
(function initDomUtils(global) {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /**
   * 递归穿透 open Shadow DOM 查找所有匹配元素
   */
  function queryAllDeep(selector, root = document) {
    const results = [];
    const seen = new Set();

    function walk(node) {
      if (!node || !node.querySelectorAll) return;
      try {
        const matched = node.querySelectorAll(selector);
        for (const el of matched) {
          if (!seen.has(el)) {
            seen.add(el);
            results.push(el);
          }
        }
      } catch {
        // 忽略无效选择器
      }
      const all = node.querySelectorAll('*');
      for (const el of all) {
        if (el.shadowRoot) {
          walk(el.shadowRoot);
        }
      }
    }

    walk(root);
    return results;
  }

  function isVisible(el) {
    if (!el || !(el instanceof Element)) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const style = global.getComputedStyle ? global.getComputedStyle(el) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) {
      return false;
    }
    if (typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return false;
    }
    return true;
  }

  function normalizeText(str) {
    return String(str || '')
      .replace(/\u200B/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getElementText(el) {
    if (!el) return '';
    return normalizeText(
      el.innerText ||
        el.textContent ||
        el.getAttribute?.('aria-label') ||
        el.getAttribute?.('title') ||
        el.getAttribute?.('placeholder') ||
        ''
    );
  }

  function getElementAccessibleLabel(el) {
    if (!el) return '';
    const parts = [
      el.getAttribute?.('aria-label'),
      el.getAttribute?.('placeholder'),
      el.getAttribute?.('name'),
      el.getAttribute?.('title'),
      el.getAttribute?.('data-label'),
      el.getAttribute?.('autocomplete'),
    ];

    // 关联 <label for="id"> 或 aria-labelledby
    const id = el.getAttribute?.('id');
    if (id) {
      const escapedId = global.CSS?.escape ? global.CSS.escape(id) : id;
      const labelEl = document.querySelector(`label[for="${escapedId}"]`);
      if (labelEl) parts.push(labelEl.textContent);
    }
    const labelledBy = el.getAttribute?.('aria-labelledby');
    if (labelledBy) {
      for (const refId of labelledBy.split(/\s+/)) {
        const refEl = document.getElementById(refId);
        if (refEl) parts.push(refEl.textContent);
      }
    }
    // 向上寻找包裹的 label 或相邻标签文字
    const parentLabel = el.closest?.('label');
    if (parentLabel) parts.push(parentLabel.textContent);
    const parentContainer = el.closest?.('[role="group"], .VfPpkd-fmcmS-yrriRe, .b3-input-container, div');
    if (parentContainer && parentContainer.textContent && parentContainer.textContent.length < 160) {
      parts.push(parentContainer.textContent);
    }

    return normalizeText(parts.filter(Boolean).join(' '));
  }

  function matchesAnyPattern(text, patterns) {
    if (!text) return false;
    const lower = text.toLowerCase();
    return patterns.some((p) => {
      if (p instanceof RegExp) return p.test(text);
      return lower.includes(String(p).toLowerCase());
    });
  }

  /**
   * 按文本/aria-label 查找最合适的可见元素
   */
  function findElementByText(selector, patterns, { root = document, visibleOnly = true, exact = false } = {}) {
    const candidates = queryAllDeep(selector, root);
    const matched = [];
    for (const el of candidates) {
      if (visibleOnly && !isVisible(el)) continue;
      const text = getElementText(el);
      const aria = normalizeText(el.getAttribute?.('aria-label') || '');
      const hit = exact
        ? patterns.some((p) => {
            if (p instanceof RegExp) return p.test(text) || p.test(aria);
            const t = String(p).toLowerCase();
            return text.toLowerCase() === t || aria.toLowerCase() === t;
          })
        : matchesAnyPattern(text, patterns) || matchesAnyPattern(aria, patterns);
      if (hit) {
        matched.push({ el, len: (text || aria).length });
      }
    }
    // 优先选择文本最紧凑（最贴近目标控件本身而非外层大容器）的元素
    matched.sort((a, b) => a.len - b.len);
    return matched[0]?.el || null;
  }

  async function waitFor(predicate, { timeout = 8000, interval = 250 } = {}) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const val = await predicate();
      if (val) return val;
      await sleep(interval);
    }
    return null;
  }

  /**
   * 完整模拟真实用户点击事件链（兼容 Google Wiz / Closure / Material / Angular）
   */
  async function clickElement(el) {
    if (!el) return false;
    try {
      el.scrollIntoView?.({ behavior: 'instant', block: 'center', inline: 'center' });
    } catch {
      // ignore
    }
    await sleep(80);
    const rect = el.getBoundingClientRect?.() || { left: 10, top: 10, width: 10, height: 10 };
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;
    const opts = { bubbles: true, cancelable: true, view: global, clientX, clientY };

    try {
      el.focus?.();
      el.dispatchEvent(new PointerEvent('pointerdown', opts));
      el.dispatchEvent(new MouseEvent('mousedown', opts));
      el.dispatchEvent(new PointerEvent('pointerup', opts));
      el.dispatchEvent(new MouseEvent('mouseup', opts));
      el.click?.();
    } catch {
      el.click?.();
    }
    await sleep(150);
    return true;
  }

  /**
   * 为 input / textarea 设置值并触发框架可感知的完整事件流（适配 Google Wiz input:YPqjbf / focus / blur）
   */
  async function setInputValue(el, value) {
    if (!el) return false;
    try {
      el.scrollIntoView?.({ behavior: 'instant', block: 'center' });
    } catch {
      // ignore
    }
    el.focus?.();
    try {
      el.dispatchEvent(new Event('focus', { bubbles: true }));
    } catch {
      // ignore
    }
    await sleep(80);

    const proto =
      el.tagName === 'TEXTAREA'
        ? global.HTMLTextAreaElement?.prototype
        : global.HTMLInputElement?.prototype;
    const descriptor = proto && Object.getOwnPropertyDescriptor(proto, 'value');

    if (descriptor && typeof descriptor.set === 'function') {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }

    try {
      if (typeof global.InputEvent === 'function') {
        el.dispatchEvent(
          new global.InputEvent('input', {
            bubbles: true,
            composed: true,
            inputType: 'insertText',
            data: value,
          })
        );
      } else {
        el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      }
    } catch {
      el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await sleep(120);
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    await sleep(100);
    return true;
  }

  /**
   * 通用下拉框选择器：同时兼容原生 <select> 与 Google Material 自定义 listbox / combobox
   */
  async function selectDropdownOption(triggerEl, optionPatterns) {
    if (!triggerEl) return false;

    // 情况 1：原生 <select>
    if (triggerEl.tagName === 'SELECT') {
      const options = Array.from(triggerEl.options || []);
      const targetOpt =
        options.find((o) =>
          optionPatterns.some((p) =>
            p instanceof RegExp
              ? p.test(o.text) || p.test(o.value)
              : normalizeText(o.text).toLowerCase() === String(p).toLowerCase() ||
                normalizeText(o.value).toLowerCase() === String(p).toLowerCase()
          )
        ) ||
        options.find((o) =>
          matchesAnyPattern(`${o.text} ${o.value}`, optionPatterns)
        );
      if (!targetOpt) return false;
      triggerEl.value = targetOpt.value;
      triggerEl.dispatchEvent(new Event('input', { bubbles: true }));
      triggerEl.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(200);
      return true;
    }

    // 情况 2：Google Material / ARIA 自定义下拉框（支持 aria-controls 精准锁定对应 listbox）
    const currentLabel = getElementText(triggerEl);
    if (
      currentLabel &&
      optionPatterns.some((p) =>
        p instanceof RegExp
          ? p.test(currentLabel)
          : currentLabel.toLowerCase() === String(p).toLowerCase()
      )
    ) {
      return true;
    }

    await clickElement(triggerEl);
    await sleep(350);

    const controlledId = triggerEl.getAttribute?.('aria-controls');
    const optionSelector =
      '[role="option"], [role="menuitem"], [role="menuitemradio"], li[data-value], .goog-menuitem';
    const foundOpt = await waitFor(
      () => {
        const scopedRoot = (controlledId && document.getElementById(controlledId)) || document;
        let items = queryAllDeep(optionSelector, scopedRoot).filter(isVisible);
        if (items.length === 0 && scopedRoot !== document) {
          items = queryAllDeep(optionSelector, document).filter(isVisible);
        }
        // 优先精确匹配，其次包含匹配
        const exactMatch = items.find((item) => {
          const text = getElementText(item);
          const dataVal = normalizeText(item.getAttribute?.('data-value') || '');
          return optionPatterns.some((p) => {
            if (p instanceof RegExp) return p.test(text);
            const kw = String(p).toLowerCase();
            return text.toLowerCase() === kw || dataVal.toLowerCase() === kw;
          });
        });
        if (exactMatch) return exactMatch;

        return (
          items.find((item) => {
            const text = getElementText(item);
            const dataVal = normalizeText(item.getAttribute?.('data-value') || '');
            return matchesAnyPattern(`${text} ${dataVal}`, optionPatterns);
          }) || null
        );
      },
      { timeout: 5000, interval: 200 }
    );

    if (!foundOpt) {
      // 关闭可能遗留的弹窗
      document.body?.click?.();
      return false;
    }

    await clickElement(foundOpt);
    await sleep(350);
    return true;
  }

  /**
   * 检测当前页是否处于 Google 登录 / 密码二次验证 / 2FA / 风控验证
   * 关键红线：仅在顶层窗口（window === window.top）判定！
   * Google 页面常内嵌隐形 accounts.google.com 子 iframe（如 RotateCookiesPage / CheckConnection），
   * 绝不可将隐形子帧误判为整页需要登录验证。
   */
  function detectAuthRequired() {
    if (global.window !== global.top) return null;

    const href = String(global.location?.href || '');
    if (href.includes('accounts.google.com')) {
      // 排除极少数非交互端点
      if (/RotateCookies|CheckConnection|ListAccounts/i.test(href)) return null;
      return {
        authRequired: true,
        detail: '当前页面位于 Google 账号登录/身份验证页，请在网页中完成验证。',
      };
    }

    const bodyText = normalizeText(document.body?.innerText || '').slice(0, 1200);
    const hasPwd = Boolean(
      queryAllDeep('input[type="password"]').find((el) => isVisible(el))
    );
    if (hasPwd) {
      return {
        authRequired: true,
        detail: '检测到页面弹出密码验证输入框，请完成验证后继续。',
      };
    }

    const authHints = [
      '请先登录',
      '输入您的密码',
      'enter your password',
      'sign in to continue',
      '2-step verification',
    ];
    if (authHints.some((h) => bodyText.toLowerCase().includes(h))) {
      const hasSignInBtn = Boolean(
        findElementByText('a, button', [/^登录$/, /^sign in$/i, /^下一步$/, /^next$/i], {
          exact: true,
        })
      );
      if (bodyText.length < 400 && hasSignInBtn) {
        return {
          authRequired: true,
          detail: '检测到 Google 身份验证/重新登录提示，请先在当前页面完成验证。',
        };
      }
    }
    return null;
  }

  /**
   * 高亮目标按钮/控件，便于人工确认
   */
  function highlightElement(el, badgeText = '请确认此处') {
    if (!el) return;
    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.style.outline = '3px solid #2563eb';
      el.style.outlineOffset = '3px';
      el.style.boxShadow = '0 0 0 6px rgba(37, 99, 235, 0.22)';
      el.setAttribute('data-grs-highlighted', badgeText);
    } catch {
      // ignore
    }
  }

  /**
   * 在顶层页面渲染极简悬浮进度条（仅 top frame）
   */
  function showHud(text, tone = 'info') {
    if (global.window !== global.top) return;
    const HUD_ID = 'grs-floating-hud';
    let hud = document.getElementById(HUD_ID);
    if (!hud) {
      hud = document.createElement('div');
      hud.id = HUD_ID;
      Object.assign(hud.style, {
        position: 'fixed',
        right: '20px',
        bottom: '20px',
        zIndex: '2147483647',
        maxWidth: '380px',
        padding: '10px 14px',
        borderRadius: '12px',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        fontSize: '13px',
        lineHeight: '1.45',
        color: '#ffffff',
        boxShadow: '0 10px 30px rgba(15, 23, 42, 0.25)',
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        backdropFilter: 'blur(8px)',
        transition: 'all 0.2s ease',
      });
      document.documentElement.appendChild(hud);
    }

    const palette = {
      info: 'rgba(15, 23, 42, 0.92)',
      success: 'rgba(5, 122, 85, 0.94)',
      warn: 'rgba(180, 83, 9, 0.94)',
      error: 'rgba(185, 28, 28, 0.94)',
    };
    hud.style.background = palette[tone] || palette.info;
    hud.textContent = '';

    const dot = document.createElement('span');
    Object.assign(dot.style, {
      width: '8px',
      height: '8px',
      borderRadius: '50%',
      background: '#60a5fa',
      flexShrink: '0',
    });
    if (tone === 'success') dot.style.background = '#34d399';
    if (tone === 'warn') dot.style.background = '#fbbf24';
    if (tone === 'error') dot.style.background = '#f87171';

    const label = document.createElement('span');
    label.textContent = `Google 地区助手 · ${text}`;
    label.style.flex = '1';

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '×';
    Object.assign(closeBtn.style, {
      background: 'transparent',
      border: 'none',
      color: 'rgba(255,255,255,0.8)',
      fontSize: '16px',
      cursor: 'pointer',
      padding: '0 2px',
      lineHeight: '1',
    });
    closeBtn.onclick = () => hud.remove();

    hud.appendChild(dot);
    hud.appendChild(label);
    hud.appendChild(closeBtn);
  }

  /**
   * 检测当前 Google 页面激活的账号邮箱与 authuser 索引
   * 覆盖 One Google Bar 右上角头像 aria-label、SignOutOptions 链接与 URL 路由
   */
  function detectCurrentPageAccount() {
    const emailRe = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;
    let email = '';
    let name = '';

    // 1. 优先查 One Google Bar 头像按钮（最准确反映当前页面实际生效账号）
    const accountButtons = queryAllDeep(
      'a[aria-label*="Google 账号"], a[aria-label*="Google 帳戶"], a[aria-label*="Google Account"], a[href*="SignOutOptions"], button[aria-label*="Google 账号"], button[aria-label*="Google Account"]'
    );
    for (const btn of accountButtons) {
      const aria = normalizeText(btn.getAttribute?.('aria-label') || '');
      const m = aria.match(emailRe);
      if (m) {
        email = m[1];
        // 提取括号前的姓名（例如 "Google 账号：Alex Miller (alex@gmail.com)"）
        const nameMatch = aria.match(/(?:Google\s*(?:账号|帳戶|Account)\s*[:：]\s*)([^(\n]+)/i);
        if (nameMatch) name = nameMatch[1].trim();
        break;
      }
    }

    // 2. 正文明示当前登录账号（如 country-association-form 顶部「您目前登录的账号为 xxx@gmail.com」）
    if (!email) {
      const bodyHead = normalizeText(document.body?.innerText || '').slice(0, 600);
      const inlineMatch = bodyHead.match(
        /(?:您目前登录的账号为|您目前登入的帳戶為|signed in as|logged in as)\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i
      );
      if (inlineMatch) {
        email = inlineMatch[1];
      }
    }

    // 3. 兜底查带邮箱的可见头像按钮或顶部信息
    if (!email) {
      const altEls = queryAllDeep('[aria-label*="@"], [title*="@"], [data-email*="@"]');
      for (const el of altEls) {
        const raw = `${el.getAttribute?.('data-email') || ''} ${el.getAttribute?.('aria-label') || ''} ${el.getAttribute?.('title') || ''}`;
        const m = raw.match(emailRe);
        if (m) {
          email = m[1];
          break;
        }
      }
    }

    // 3. 解析 URL 中的 /u/{n}/ 或 authuser={n}
    let authIndex = null;
    const href = String(global.location?.href || '');
    const uMatch = href.match(/\/u\/(\d+)(?:\/|$|\?)/);
    if (uMatch) {
      authIndex = Number(uMatch[1]);
    } else {
      try {
        const param = new URL(href).searchParams.get('authuser');
        if (param !== null && /^\d+$/.test(param)) authIndex = Number(param);
      } catch {
        // ignore
      }
    }

    return { email, name, authIndex };
  }

  /**
   * 在当前页面执行操作前强制校验并尝试主动切换至目标 Google 账号
   * 仅在顶层窗口执行（子 iframe 共享顶层会话）
   */
  async function ensureTargetAccount(targetAccount, allowSwitch = true) {
    if (global.window !== global.top) return { ok: true };
    const expectedEmail = String(targetAccount?.email || '').trim().toLowerCase();
    if (!expectedEmail) {
      const cur = detectCurrentPageAccount();
      return { ok: true, activeEmail: cur.email || null };
    }

    const cur = detectCurrentPageAccount();
    const currentEmail = (cur.email || '').toLowerCase();

    // 若当前页面已明确匹配目标邮箱 -> 直接放行
    if (currentEmail && currentEmail === expectedEmail) {
      return { ok: true, activeEmail: cur.email };
    }

    // 如果页面本身未展示头像（例如部分精简表单页）但 URL 已显式携带目标 authuser，视为 URL 级绑定已生效
    if (!currentEmail) {
      const href = String(global.location?.href || '').toLowerCase();
      const idx = targetAccount?.index;
      if (
        href.includes(`authuser=${encodeURIComponent(expectedEmail)}`) ||
        href.includes(`authuser=${expectedEmail}`) ||
        (idx !== undefined && idx !== null && (href.includes(`/u/${idx}/`) || href.includes(`authuser=${idx}`)))
      ) {
        return { ok: true, activeEmail: targetAccount.email };
      }
      if (!allowSwitch) {
        return { ok: true, activeEmail: targetAccount.email };
      }
      return {
        ok: false,
        accountSwitchNeeded: true,
        currentEmail: '',
        targetEmail: targetAccount.email,
      };
    }

    // 当前页明确登录了另一个账号！
    if (!allowSwitch) {
      return {
        ok: false,
        accountMismatchHardStop: true,
        currentEmail: cur.email,
        targetEmail: targetAccount.email,
        detail: `防改错号拦截：当前页面仍为 ${cur.email}，与目标账号 ${targetAccount.email} 不一致。请手动在页面右上角切换为目标账号后继续。`,
      };
    }

    // 尝试点击右上角 Google 账号头像并在弹出的切换器中点击目标邮箱
    const avatarBtn = findElementByText(
      'a, button',
      [/Google 账号/i, /Google 帳戶/i, /Google Account/i, cur.email],
      { visibleOnly: true }
    );
    if (avatarBtn) {
      await clickElement(avatarBtn);
      await sleep(700);
      const targetItem = await waitFor(
        () =>
          findElementByText('a, button, [role="menuitem"], [role="listitem"], div[data-email]', [
            expectedEmail,
          ]),
        { timeout: 2500, interval: 250 }
      );
      if (targetItem) {
        await clickElement(targetItem);
        await sleep(600);
        return {
          ok: false,
          accountSwitched: true,
          currentEmail: cur.email,
          targetEmail: targetAccount.email,
        };
      }
    }

    // 头像菜单里没直接找到（或 iframe 隔离了 One Google Bar 浮层），交由 Background 走 AccountChooser 强制切号
    return {
      ok: false,
      accountSwitchNeeded: true,
      currentEmail: cur.email,
      targetEmail: targetAccount.email,
    };
  }

  /**
   * 地区字符串辅助判断（Content Script 侧共享，无需 ESM import）
   */
  function matchesTargetRegion(text, targetRegion) {
    if (!text || !targetRegion) return false;
    const lower = normalizeText(text).toLowerCase();
    const aliases = targetRegion.aliases || [targetRegion.nameZh, targetRegion.nameEn, targetRegion.code];
    return aliases.some((a) => lower.includes(String(a).toLowerCase()));
  }

  function looksLikeChina(text) {
    if (!text) return false;
    const lower = normalizeText(text).toLowerCase();
    const cnKeywords = [
      '中国', '中國', '中国大陆', 'china', '(cn)', ' cn', 'prc', 'cn¥', 'cny', 'rmb',
      '北京市', '上海市', '广州市', '深圳市', '杭州市', '成都市', '海淀区', '朝阳区', '广东省', '浙江省',
    ];
    if (
      (lower.includes('hong kong') || lower.includes('香港') || lower.includes('台湾') || lower.includes('taiwan')) &&
      !lower.includes('中国大陆') &&
      !lower.includes('mainland')
    ) {
      return false;
    }
    return cnKeywords.some((k) => lower.includes(k));
  }

  global.GRS_DOM = {
    sleep,
    queryAllDeep,
    isVisible,
    normalizeText,
    getElementText,
    getElementAccessibleLabel,
    matchesAnyPattern,
    findElementByText,
    waitFor,
    clickElement,
    setInputValue,
    selectDropdownOption,
    detectAuthRequired,
    detectCurrentPageAccount,
    ensureTargetAccount,
    highlightElement,
    showHud,
    matchesTargetRegion,
    looksLikeChina,
  };
  global.GRS_HANDLERS = global.GRS_HANDLERS || {};
})(globalThis);
