/**
 * 1.3 Google 账号关联地区（条款地区）体检与全自动变更处理器
 * 基于线上真实 https://policies.google.com/country-association-form DOM 与文案实测校准：
 * - 真实地区展示句式：「根据 Google 的《服务条款》，您的账号关联地区为：\n美国 - 加利福尼亚州」
 * - 严格排除说明段泛指词（「某个地区」「a region」「which region」等）
 * - 实测控件选择器：
 *   - 国家/子地区下拉框：div[jsname="oYxtQd"][role="combobox"][aria-haspopup="listbox"]（排除 footer 语言选择器）
 *   - 「其他原因」复选框：input#reason-none-applicable / label[for="reason-none-applicable"] / [data-reason="1"] / [jsname="i1UFAf"]
 *   - 「其他原因」自由输入框：input#user-freeform-text（单行 input[type="text"]，不是 textarea！）
 *   - VPN 复选框（强禁勾选）：input#reason-vpn / [data-reason="7"]
 *   - 提交按钮：button[jsname="M2UYVd"]
 */
(function initTermsHandler(global) {
  const D = global.GRS_DOM;

  // 说明段落中可能出现的泛指占位词，严禁被当作真实国家/地区名
  const GENERIC_PLACEHOLDERS = [
    '某个地区',
    '某個地區',
    '某个国家',
    '哪个地区',
    '哪個地區',
    '此地区',
    '这个地区',
    '其他地区',
    '该地区',
    '以下地区',
    '以下国家/地区',
    'a region',
    'a country',
    'a specific region',
    'which region',
    'this region',
    'another region',
    'some region',
  ];

  function isGenericPlaceholder(val) {
    if (!val) return true;
    const norm = D.normalizeText(val).toLowerCase();
    if (norm.length < 2 || norm.length > 48) return true;
    return GENERIC_PLACEHOLDERS.some((p) => norm === p || norm.startsWith(`${p} `) || norm.includes('某个地区'));
  }

  /**
   * 从 country-association-form（或 /terms）页面精准提取当前账号实际关联的国家/地区
   */
  function extractAssociationFromFormPage() {
    const raw = document.body?.innerText || '';
    const norm = D.normalizeText(raw);
    if (!norm) return null;

    // 1. 优先识别“正在审核 / 已有待处理申请”
    if (/已提交.*(?:请求|申请)|正在审核您的|pending request|being reviewed|already submitted/i.test(norm)) {
      return { pending: true, region: '变更申请审核中' };
    }

    // 2. 按优先级严格匹配线上真实展示句式（支持换行后紧跟「美国 - 加利福尼亚州」等值）
    const highConfidencePatterns = [
      // 简中实测原文：「根据 Google 的《服务条款》，您的账号关联地区为：\n美国 - 加利福尼亚州」
      /(?:根据\s*Google\s*的?《?服务条款》?[，,]?\s*)?您的(?:Google\s*)?账号关联(?:的)?(?:国家\/)?地区(?:为|是)\s*[:：]\s*\n?\s*([^\n。，,；;]+)/i,
      // 简中备选句式：「您的 Google 账号目前与以下国家/地区相关联：中国」
      /您的(?:\s*Google\s*)?账号(?:目前|当前)?与以下(?:国家\/)?地区(?:相关联|关联)\s*[:：]\s*\n?\s*([^\n。，,；;]+)/i,
      // 繁中对应句式
      /(?:根據\s*Google\s*的?《?服務條款》?[，,]?\s*)?您的(?:Google\s*)?帳戶相關聯(?:的)?(?:國家\/)?地區(?:為|是)\s*[:：]\s*\n?\s*([^\n。，,；;]+)/i,
      // 英文对应句式：「According to Google's Terms of Service, your account is associated with:\nUnited States - California」
      /(?:According to Google['’]s Terms of Service,?\s*)?your\s+(?:Google\s+)?account\s+is\s+(?:currently\s+)?associated\s+with\s*[:：]\s*\n?\s*([^\n.;]+)/i,
      /your\s+(?:Google\s+)?account\s+is\s+currently\s+associated\s+with\s+([A-Z][^\n.;]{1,42})/i,
      /(?:当前|目前)关联(?:的)?(?:国家\/)?地区\s*[:：]\s*\n?\s*([^\n。，,；;]+)/i,
      /(?:current\s+(?:country\/region|country|region)|associated\s+(?:country\/region|region))\s*[:：]\s*\n?\s*([^\n.;]+)/i,
      // 兼容 /terms 页面
      /国家\/地区版本\s*[:：]\s*([^\n\r]{2,36})/i,
      /Country\s*(?:\/Region)?\s*version\s*[:：]\s*([^\n\r]{2,36})/i,
    ];

    for (const re of highConfidencePatterns) {
      const m = raw.match(re);
      if (m && m[1]) {
        const cleaned = D.normalizeText(m[1])
          .replace(/^(the\s+|以下地区|以下国家\/地区)\s*/i, '')
          .trim();
        if (!isGenericPlaceholder(cleaned)) {
          return { pending: false, region: cleaned };
        }
      }
    }

    // 3. 若页面已明确加载出变更表单但没有明文显示当前地区
    if (/若要更改账号关联地区|您希望将账号关联到哪个地区|request to change your country|which region would you like/i.test(norm)) {
      return { pending: false, region: null, formLoaded: true };
    }

    return null;
  }

  function isFooterLanguageSelector(el) {
    if (!el) return false;
    try {
      if (el.closest?.('footer, [role="contentinfo"]')) return true;
    } catch {
      // ignore
    }
    const label = `${D.getElementAccessibleLabel(el)} ${D.getElementText(el)}`;
    return /更改语言|选择语言|change language|select language/i.test(label);
  }

  function findRegionDropdowns() {
    // 优先使用实测精准选择器：div[jsname="oYxtQd"][role="combobox"]，并排除页脚语言选择器
    const exact = D.queryAllDeep('div[jsname="oYxtQd"][role="combobox"]').filter(
      (el) => D.isVisible(el) && !isFooterLanguageSelector(el)
    );
    if (exact.length > 0) return exact;

    return D.queryAllDeep(
      'select, [role="combobox"], [role="listbox"], [aria-haspopup="listbox"]'
    ).filter((el) => D.isVisible(el) && !isFooterLanguageSelector(el));
  }

  /**
   * 精准定位勾选「其他原因」后动态展开的自由原因输入框：
   * 线上实测为单行 <input type="text" id="user-freeform-text" jsname="YPqjbf">（包裹于 div[jsname="K8GQPc"]），
   * 同时向下兼容可能出现的 textarea。
   */
  function findOtherReasonInput() {
    const byId = document.getElementById?.('user-freeform-text');
    if (byId && D.isVisible(byId) && !byId.disabled && !byId.readOnly) {
      return byId;
    }

    const exactList = D.queryAllDeep(
      '#user-freeform-text, div[jsname="K8GQPc"] input[jsname="YPqjbf"], input[id*="freeform"], input[aria-describedby*="counter"], input[placeholder*="进行这项变更"], input[placeholder*="requesting this change"], textarea'
    ).filter((el) => D.isVisible(el) && !el.disabled && !el.readOnly);
    if (exactList.length > 0) return exactList[0];

    // 兜底：表单内带 maxlength="500" 的可见文本输入框
    const byMaxLen = D.queryAllDeep('input[type="text"][maxlength="500"], input[maxlength="500"]').filter(
      (el) => D.isVisible(el) && !el.disabled && !el.readOnly
    );
    return byMaxLen[0] || null;
  }

  function isCheckboxChecked(el) {
    if (!el) return false;
    if (el.tagName === 'INPUT') return Boolean(el.checked);
    const inner = el.querySelector?.('input[type="checkbox"]');
    if (inner) return Boolean(inner.checked);
    return el.getAttribute('aria-checked') === 'true';
  }

  /**
   * 穿透 Google Material 3 复选框（<input class="VfPpkd-muHVFf-bMcfAe"> 默认 opacity: 0）：
   * 绝不能用 isVisible() 过滤原生 <input type="checkbox">，而是以可见外层容器为基准，
   * 依次尝试点击原生 input、外层容器与同行 label，并严格校验最终 checked 状态！
   */
  async function ensureCheckboxState(containerOrInput, shouldBeChecked) {
    if (!containerOrInput) return false;
    const inputEl =
      containerOrInput.tagName === 'INPUT'
        ? containerOrInput
        : containerOrInput.querySelector?.('input[type="checkbox"]') || null;
    const containerEl =
      containerOrInput.tagName === 'INPUT'
        ? containerOrInput.closest?.('[data-reason], .VfPpkd-MPu53c, label') || containerOrInput.parentElement
        : containerOrInput;

    const readChecked = () => (inputEl ? Boolean(inputEl.checked) : isCheckboxChecked(containerEl));
    if (readChecked() === shouldBeChecked) return true;

    const clickTargets = [];
    if (inputEl) clickTargets.push(inputEl);
    const id = inputEl?.getAttribute?.('id');
    if (id) {
      const escapedId = global.CSS?.escape ? global.CSS.escape(id) : id;
      const lbl = document.querySelector(`label[for="${escapedId}"]`);
      if (lbl) clickTargets.push(lbl);
    }
    if (containerEl && containerEl !== inputEl) clickTargets.push(containerEl);
    const parentLbl = containerEl?.closest?.('label');
    if (parentLbl) clickTargets.push(parentLbl);

    for (const target of clickTargets) {
      await D.clickElement(target);
      await D.sleep(300);
      if (readChecked() === shouldBeChecked) return true;
    }

    // 极端兜底：直接设置原生 input.checked 并派发 input + change（触发 Wiz jsaction="change:WPi0i;"）
    if (inputEl && readChecked() !== shouldBeChecked) {
      inputEl.checked = shouldBeChecked;
      inputEl.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      inputEl.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      await D.sleep(300);
    }

    return readChecked() === shouldBeChecked;
  }

  /**
   * 精准勾选「其他原因」（input#reason-none-applicable / [data-reason="1"] / [jsname="i1UFAf"]，穿透 opacity: 0），
   * 并强制取消 VPN 复选框（input#reason-vpn / [data-reason="7"] 或文案含 VPN）
   */
  async function selectOtherReasonSafely() {
    // 1. 强禁 VPN 复选框（#reason-vpn / data-reason="7"）
    const vpnById = document.getElementById?.('reason-vpn');
    if (vpnById) {
      await ensureCheckboxState(vpnById, false);
    }
    const vpnWraps = D.queryAllDeep('[data-reason="7"]');
    for (const vpnWrap of vpnWraps) {
      await ensureCheckboxState(vpnWrap, false);
    }

    // 2. 扫描所有复选框（不以 isVisible 过滤 opacity:0 的原生 input，而是检查其外层可见性）
    const allInputs = D.queryAllDeep('input[type="checkbox"], [role="checkbox"]');
    let otherTarget = document.getElementById?.('reason-none-applicable') || null;

    for (const cb of allInputs) {
      const wrap = cb.closest?.('[data-reason], .VfPpkd-MPu53c, .KGC9Kd-MPu53c, label, li, [role="listitem"], div') || cb.parentElement;
      if (wrap && !D.isVisible(wrap) && !D.isVisible(cb)) continue;

      const cbId = cb.getAttribute?.('id') || '';
      const reasonCode = wrap?.getAttribute?.('data-reason') || cb.getAttribute?.('data-reason') || '';
      const rowBox = wrap?.parentElement || wrap;
      const labelText = D.normalizeText(
        `${D.getElementAccessibleLabel(cb)} ${wrap ? D.getElementText(wrap) : ''} ${rowBox ? D.getElementText(rowBox) : ''}`
      );

      if (cbId === 'reason-vpn' || reasonCode === '7' || /vpn|虚拟专用网|虛擬專用網|virtual private network/i.test(labelText)) {
        await ensureCheckboxState(wrap || cb, false);
        continue;
      }

      if (!otherTarget && (cbId === 'reason-none-applicable' || reasonCode === '1' || /其他原因|other reason/i.test(labelText))) {
        otherTarget = cb.tagName === 'INPUT' ? cb : wrap || cb;
      }
    }

    // 3. 精准实测选择器兜底：[data-reason="1"] 或 [jsname="i1UFAf"]
    if (!otherTarget) {
      otherTarget = D.queryAllDeep('[data-reason="1"], [jsname="i1UFAf"]').find((el) => D.isVisible(el)) || null;
    }

    if (otherTarget) {
      const ok = await ensureCheckboxState(otherTarget, true);
      if (ok) return true;
    }

    // 4. 按「其他原因」文字标签点击兜底
    const labelNode =
      document.querySelector?.('label[for="reason-none-applicable"]') ||
      D.findElementByText('label, span, div', [/^其他原因$/, /^Other reason$/i, /^其他$/, /^Other$/i], {
        exact: true,
      });
    if (labelNode) {
      await D.clickElement(labelNode);
      await D.sleep(350);
      const verifyInput = document.getElementById?.('reason-none-applicable');
      if (verifyInput) return Boolean(verifyInput.checked);
      const verifyWrap = D.queryAllDeep('[data-reason="1"], [jsname="i1UFAf"]')[0];
      if (verifyWrap) return isCheckboxChecked(verifyWrap);
      return Boolean(findOtherReasonInput());
    }

    return false;
  }

  function evaluateDetectedRegion(info, targetRegion) {
    if (info.pending) {
      return {
        handled: true,
        status: 'warn',
        detectedRegion: '审核中',
        detail: '该账号已有正在审核中的地区变更申请，请留意 Gmail 邮箱通知（通常 30 分钟～2 天）。',
      };
    }

    if (!info.region) {
      return {
        handled: true,
        status: 'warn',
        detectedRegion: '未明文显示当前区',
        detail: `已加载变更表单（页面未明文标注当前地区），如需变更为 ${targetRegion.nameZh} 可直接点击「切换」。`,
      };
    }

    const isChina = D.looksLikeChina(info.region);
    const isTarget = D.matchesTargetRegion(info.region, targetRegion);

    if (isChina) {
      return {
        handled: true,
        status: 'error',
        detectedRegion: info.region,
        detail: `当前账号关联地区为「${info.region}」（不支持 Antigravity），需提交变更申请至 ${targetRegion.nameZh}。`,
      };
    }

    if (isTarget) {
      return {
        handled: true,
        status: 'ok',
        detectedRegion: info.region,
        detail: `当前账号关联地区为「${info.region}」，已符合目标地区 ${targetRegion.nameZh}。`,
      };
    }

    return {
      handled: true,
      status: 'warn',
      detectedRegion: info.region,
      detail: `当前账号关联地区为「${info.region}」（非中国，一般已可用，与所选目标 ${targetRegion.nameZh} 不同）。`,
    };
  }

  async function handleInspect(payload) {
    const { targetRegion } = payload;
    const info = await D.waitFor(() => extractAssociationFromFormPage(), {
      timeout: 6000,
      interval: 300,
    });

    if (!info) {
      return {
        handled: true,
        status: 'warn',
        detectedRegion: null,
        detail: '未能从账号关联地区页面读取状态，请确认页面已完整加载且已登录目标账号。',
      };
    }
    return evaluateDetectedRegion(info, targetRegion);
  }

  async function handleCountryFormSwitch(payload) {
    const { runMode, targetRegion, targetSubRegion, appealReason } = payload;

    const preInfo = await D.waitFor(() => extractAssociationFromFormPage(), {
      timeout: 5500,
      interval: 300,
    });

    if (preInfo?.pending) {
      return evaluateDetectedRegion(preInfo, targetRegion);
    }

    if (
      preInfo?.region &&
      D.matchesTargetRegion(preInfo.region, targetRegion) &&
      !D.looksLikeChina(preInfo.region)
    ) {
      return {
        handled: true,
        status: 'ok',
        detectedRegion: preInfo.region,
        detail: `当前账号关联地区已是「${preInfo.region}」，无需重复提交变更申请。`,
      };
    }

    // 1. 选择目标地区（第 1 个 combobox）
    const dropdowns = await D.waitFor(
      () => {
        const list = findRegionDropdowns();
        return list.length > 0 ? list : null;
      },
      { timeout: 6000, interval: 300 }
    );

    if (!dropdowns) {
      return {
        handled: true,
        status: 'action_needed',
        detectedRegion: preInfo?.region || null,
        pauseForUser: true,
        detail: '未在变更表单页找到地区下拉框，请确认已登录目标 Google 账号且页面加载完成。',
      };
    }

    const countryDropdown = dropdowns[0];
    const countryPatterns = [targetRegion.nameZh, targetRegion.nameEn, targetRegion.code];
    const countrySelected = await D.selectDropdownOption(countryDropdown, countryPatterns);
    if (!countrySelected) {
      return {
        handled: true,
        status: 'action_needed',
        detectedRegion: preInfo?.region || null,
        pauseForUser: true,
        detail: `未能自动选中「${targetRegion.nameZh} / ${targetRegion.nameEn}」，请手动选择后继续。`,
      };
    }

    // 2. 等待子地区下拉框动态出现（第 2 个 combobox）
    await D.sleep(900);
    if (targetSubRegion && targetSubRegion.nameEn !== targetRegion.nameEn) {
      const subDropdown = await D.waitFor(
        () => {
          const all = findRegionDropdowns();
          if (all.length >= 2) return all[1];
          return all.find((el) =>
            /子地区|sub-region|state|州/i.test(`${D.getElementText(el)} ${D.getElementAccessibleLabel(el)}`)
          );
        },
        { timeout: 3500, interval: 250 }
      );

      if (subDropdown) {
        const subPatterns = [targetSubRegion.nameZh, targetSubRegion.nameEn, targetSubRegion.code].filter(Boolean);
        await D.selectDropdownOption(subDropdown, subPatterns);
        await D.sleep(400);
      }
    }

    // 3. 勾选「其他原因」（穿透 opacity: 0 严格校验已勾中），勾选后页面才会动态挂载 #user-freeform-text
    const checkedOther = await selectOtherReasonSafely();
    if (!checkedOther) {
      return {
        handled: true,
        status: 'error',
        pauseForUser: true,
        detail: '未能成功勾选「其他原因」复选框，已中止提交（不会盲目点击提交）。请手动勾选「其他原因」并填入理由后提交。',
      };
    }
    await D.sleep(500);

    // 4. 强制校验动态挂载的自由原因输入框（线上为单行 input#user-freeform-text，兼顾 textarea），并写入单行有效理由
    const safeReason = String(appealReason || '')
      .replace(/\r?\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 495);
    if (safeReason.length < 10) {
      return {
        handled: true,
        status: 'error',
        pauseForUser: true,
        detail: '「其他原因」申诉正文过短或为空（Google 要求至少 10 个字符），已中止提交。请在侧边栏复制 AI 提示词生成理由填入后再提交。',
      };
    }

    const reasonInput = await D.waitFor(() => findOtherReasonInput(), {
      timeout: 5500,
      interval: 250,
    });

    if (!reasonInput) {
      return {
        handled: true,
        status: 'error',
        pauseForUser: true,
        detail: '已勾选「其他原因」，但页面未弹出理由输入框（#user-freeform-text），已中止提交。请核对页面后手动填写并提交。',
      };
    }

    // 先点击输入框聚焦激活 Material 浮动标签，再写入值并触发 Wiz input:YPqjbf
    await D.clickElement(reasonInput);
    await D.setInputValue(reasonInput, safeReason);
    await D.sleep(350);

    // 若 Wiz 字符计数器仍为 0/500 或 aria-invalid="true"，补发一次原生聚焦+输入事件确保框架状态同步
    const counterEl = document.querySelector?.('span[jsname="bn57Zb"]');
    const counterText = counterEl ? D.normalizeText(counterEl.textContent) : '';
    if (
      String(reasonInput.value || '').trim().length < 10 ||
      reasonInput.getAttribute?.('aria-invalid') === 'true' ||
      /^0\s*\/\s*500$/.test(counterText)
    ) {
      reasonInput.focus?.();
      try {
        document.execCommand?.('selectAll', false);
        document.execCommand?.('insertText', false, safeReason);
      } catch {
        // ignore
      }
      if (String(reasonInput.value || '').trim().length < 10) {
        await D.setInputValue(reasonInput, safeReason);
      } else {
        reasonInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        reasonInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      }
      await D.sleep(350);
    }

    // 读回校验确实写入了输入框
    const writtenText = String(reasonInput.value || '').trim();
    if (writtenText.length < 10) {
      return {
        handled: true,
        status: 'error',
        pauseForUser: true,
        detail: '向理由输入框写入文字失败（当前输入框仍为空），已中止提交。请手动粘贴理由并提交。',
      };
    }

    // 5. 定位提交按钮（优先实测 button[jsname="M2UYVd"]）
    const submitBtn =
      D.queryAllDeep('button[jsname="M2UYVd"]').find(D.isVisible) ||
      D.findElementByText('button, [role="button"], input[type="submit"]', [
        /^提交$/,
        /^Submit$/i,
        /^发送$/,
        /^Send$/i,
      ]);

    if (!submitBtn) {
      return {
        handled: true,
        status: 'action_needed',
        pauseForUser: true,
        detail: `已成功勾选「其他原因」并填入 ${writtenText.length} 字理由，但未定位到提交按钮，请手动点击提交。`,
      };
    }

    if (runMode === 'confirm') {
      D.highlightElement(submitBtn, '核对无误后点击提交');
      return {
        handled: true,
        status: 'action_needed',
        detectedRegion: `待提交 -> ${targetRegion.nameZh}`,
        pauseForUser: true,
        detail: `已选好「${targetRegion.nameZh}${targetSubRegion ? ` / ${targetSubRegion.nameZh}` : ''}」、勾选「其他原因」并写入 ${writtenText.length} 字理由。核对后请点击高亮「提交」。`,
      };
    }

    const isDisabled = submitBtn.disabled || submitBtn.getAttribute('aria-disabled') === 'true';
    if (isDisabled) {
      D.highlightElement(submitBtn, '按钮仍不可点，请检查必填项');
      return {
        handled: true,
        status: 'error',
        pauseForUser: true,
        detail: '已勾选「其他原因」并写入理由，但「提交」按钮仍不可点击（可能缺少子地区或触发校验），已暂停请检查页面。',
      };
    }

    await D.clickElement(submitBtn);

    // 6. 严禁谎报成功：必须真实检测到提交成功提示或表单卸载，否则明确报失败并暂停！
    const submitResult = await D.waitFor(
      () => {
        const text = D.normalizeText(document.body?.innerText || '');
        if (/感谢您提交|已收到您的|您的请求已提交|我们会在审核后|thank you for submitting|request has been submitted|we.?ll review your request/i.test(text)) {
          return { ok: true, reason: 'success-banner' };
        }
        // 检查是否出现了表单校验错误提示
        const currentInput = findOtherReasonInput();
        const inputInvalid = currentInput?.getAttribute?.('aria-invalid') === 'true';
        if (
          inputInvalid ||
          /请填写|必须填写|请选择|请为这项更改选择至少一个原因|此字段为必填|required|enter a reason|select at least one/i.test(text)
        ) {
          if (currentInput) return { ok: false, reason: 'validation-error' };
        }
        // 如果原提交按钮与输入框均已从页面移除，说明已跳转成功态
        const stillHasBtn = D.queryAllDeep('button[jsname="M2UYVd"]').some(D.isVisible);
        if (!stillHasBtn && !currentInput && text.length > 20) {
          return { ok: true, reason: 'form-cleared' };
        }
        return null;
      },
      { timeout: 7500, interval: 400 }
    );

    if (submitResult?.ok) {
      return {
        handled: true,
        status: 'ok',
        detectedRegion: `已申请 -> ${targetRegion.nameZh}`,
        vpnKeepRegion: targetRegion.nameZh,
        detail: `已成功提交账号关联地区变更申请（目标：${targetRegion.nameZh}${targetSubRegion ? ` · ${targetSubRegion.nameZh}` : ''}，已填入 ${writtenText.length} 字理由），请留意 Gmail 邮箱审核结果（30 分钟～2 天）。重要提醒：审核期间使用此 Google 账号时，请最好保持先开启「${targetRegion.nameZh}」节点的 VPN。`,
      };
    }

    D.highlightElement(submitBtn, '提交未确认成功，请核对');
    return {
      handled: true,
      status: 'error',
      pauseForUser: true,
      detail:
        submitResult?.reason === 'validation-error'
          ? '点击「提交」后页面提示存在未完成的必填校验项，提交未成功！请检查页面红字提示后手动提交。'
          : '点击「提交」后未检测到 Google 的提交成功反馈（页面仍停留在表单），请核对页面是否缺少必填项（如子地区）后手动提交。',
    };
  }

  async function handle(payload) {
    if (global.window !== global.top) return { handled: false };

    const auth = D.detectAuthRequired();
    if (auth) return auth;

    if (payload.mode === 'inspect') {
      return handleInspect(payload);
    }
    return handleCountryFormSwitch(payload);
  }

  global.GRS_HANDLERS.terms = { handle };
})(globalThis);
