/**
 * 1.1 Google 付款中心处理器（payments.google.com）
 * 覆盖主页面及内部 embedded iframe：
 * - 检测当前付款资料国家/地区
 * - 自动点击「国家/地区」编辑图标 -> 创建新的付款资料 -> 选择目标国家 -> 填充离线免税州合规地址 -> 自动提交或等待确认
 */
(function initPaymentsHandler(global) {
  const D = global.GRS_DOM;

  function cleanCountryCandidate(raw) {
    if (!raw) return '';
    return String(raw)
      .split(/\r?\n/)
      .map((line) => line.replace(/^(国家\/地区|國家\/地區|Country\/Region|Country)\s*[:：]?/i, '').trim())
      .map((line) => line.replace(/\b(编辑|修改|Edit|mode_edit|create)\b/gi, '').trim())
      .find((line) => line.length >= 2 && line.length <= 45 && !/^(付款资料|支付资料|设置|Settings|Payments profile)$/i.test(line)) || '';
  }

  function extractCountryFromPaymentsDom() {
    const rawText = document.body?.innerText || '';
    const bodyText = D.normalizeText(rawText);
    if (!bodyText) return null;

    // 1. 最强特征：Google Payments 标准的「国家/地区」紧随「国家名 (XX)」格式（如 美国 (US)、中国 (CN)、United States (US)）
    const isoNearLabel = rawText.match(
      /(?:国家\/地区|國家\/地區|Country\/Region|Country)[\s\S]{0,120}?([A-Za-z\u4e00-\u9fa5][A-Za-z\u4e00-\u9fa5\s·-]{0,30}\([A-Z]{2}\))/i
    );
    if (isoNearLabel && isoNearLabel[1]) {
      return D.normalizeText(isoNearLabel[1]);
    }

    // 2. 结构化 DOM 向上查最多 3 层祖先容器（兼容 Material / b3 嵌套 div）
    const labelNodes = D.queryAllDeep('div, span, dt, label, h2, h3, h4, p').filter(D.isVisible);
    for (const node of labelNodes) {
      const txt = D.getElementText(node);
      if (/^(国家\/地区|國家\/地區|Country\/Region|Country)$/i.test(txt)) {
        let container = node.parentElement;
        for (let depth = 0; depth < 3 && container; depth++) {
          const blockText = container.innerText || '';
          // 先匹配含 (XX) ISO 码的准确值
          const isoInBlock = blockText.match(
            /([A-Za-z\u4e00-\u9fa5][A-Za-z\u4e00-\u9fa5\s·-]{0,30}\([A-Z]{2}\))/
          );
          if (isoInBlock && isoInBlock[1]) {
            return D.normalizeText(isoInBlock[1]);
          }
          // 再清理标签本身取紧邻下一行文本
          const cleaned = cleanCountryCandidate(blockText.replace(txt, ''));
          if (cleaned) return cleaned;
          container = container.parentElement;
        }
      }
    }

    // 3. 通用正则兜底（按行拆分）
    const patterns = [
      /(?:国家\/地区|國家\/地區)\s*[:：]?\s*\n?\s*([^\n\r]{2,40})/i,
      /Country\/Region\s*[:：]?\s*\n?\s*([^\n\r]{2,40})/i,
      /Country\s*[:：]?\s*\n?\s*([^\n\r]{2,40})/i,
    ];
    for (const re of patterns) {
      const m = rawText.match(re);
      if (m && m[1]) {
        const val = cleanCountryCandidate(m[1]);
        if (val) return val;
      }
    }

    // 4. 在支付资料设置页里兜底直接匹配任意带 (XX) 的国家名（限定页面确实包含支付资料上下文）
    if (/支付资料|付款资料|payments profile|账号类型|account type/i.test(bodyText)) {
      const anyIso = rawText.match(
        /\b((?:美国|美國|中国|中國|中国大陆|日本|新加坡|香港|台湾|台灣|英国|加拿大|澳大利亚|德国|韩国|United States|China|Japan|Singapore|Hong Kong|Taiwan|United Kingdom|Canada|Australia)\s*\([A-Z]{2}\))/i
      );
      if (anyIso && anyIso[1]) {
        return D.normalizeText(anyIso[1]);
      }
    }

    // 5. 检查是否尚未添加付款方式 / 处于首次建立付款资料引导页（如 /home/signup 或 /paymentmethods）
    const href = String(global.location?.href || '');
    if (
      /\/home\/signup\b|\/paymentmethods\b/i.test(href) ||
      /尚未设置付款资料|尚未添加付款方式|尚未添加付款资料|还没有付款资料|提供付款方式，即可享受|添加支付方式|添加付款方式|设置付款资料|no payments profile|no payment methods|haven.?t added any payment methods|add a payment method|add payment method|create a payments profile/i.test(
        bodyText
      )
    ) {
      return '__NONE__';
    }

    return null;
  }

  function findCountryEditButton() {
    // 1. 通过 aria-label 精准找铅笔图标按钮
    const byAria = D.findElementByText(
      'button, [role="button"], a',
      [/编辑.*国家\/地区/i, /修改.*国家\/地区/i, /edit.*country/i, /国家\/地区.*编辑/i]
    );
    if (byAria) return byAria;

    // 2. 在「国家/地区」标题同一区块内找编辑按钮/图标
    const headers = D.queryAllDeep('div, span, h2, h3, dt, label').filter(D.isVisible);
    for (const h of headers) {
      const txt = D.getElementText(h);
      if (/^(国家\/地区|國家\/地區|Country\/Region)$/i.test(txt)) {
        let box = h.parentElement;
        for (let depth = 0; depth < 3 && box; depth++) {
          const btn = box.querySelector('button, [role="button"], a');
          if (btn && D.isVisible(btn)) return btn;
          box = box.parentElement;
        }
      }
    }
    return null;
  }

  async function fillAddressFields(address, targetRegion, targetSubRegion) {
    let filledCount = 0;

    // 先处理可能出现的“国家/地区”下拉框
    const countrySelect = D.queryAllDeep('select, [role="combobox"], [role="listbox"], [aria-haspopup="listbox"]')
      .filter(D.isVisible)
      .find((el) => {
        const lbl = D.getElementAccessibleLabel(el);
        return /国家|國家|country|region/i.test(lbl);
      });

    if (countrySelect) {
      const targetPatterns = [
        targetRegion.nameZh,
        targetRegion.nameEn,
        `${targetRegion.nameZh} (${targetRegion.code})`,
        targetRegion.code,
      ];
      const selected = await D.selectDropdownOption(countrySelect, targetPatterns);
      if (selected) {
        filledCount++;
        // 切换国家后等待地址字段根据新国家重新渲染
        await D.sleep(1000);
      }
    }

    const inputs = D.queryAllDeep('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])').filter(
      (el) => D.isVisible(el) && !el.disabled && !el.readOnly
    );

    const fieldMatchers = [
      {
        key: 'fullName',
        value: address.fullName,
        patterns: [/法定姓名|姓名|全名|name|legal name|recipient/i],
        exclude: [/国家|州|省|城市|街道|地址|邮编|country|state|city|street|address|zip|postal/i],
      },
      {
        key: 'street1',
        value: address.street1,
        patterns: [/街道地址|地址行\s*1|地址\s*1|street address|address line 1|^address$/i],
        exclude: [/地址行\s*2|line 2|apt|suite|楼层/i],
      },
      {
        key: 'street2',
        value: address.street2,
        patterns: [/公寓|套房|地址行\s*2|地址\s*2|apt|suite|unit|address line 2|building/i],
      },
      {
        key: 'city',
        value: address.city,
        patterns: [/城市|城镇|市|city|town|locality|市区町村/i],
        exclude: [/国家|州|省|postal|zip/i],
      },
      {
        key: 'postalCode',
        value: address.postalCode,
        patterns: [/邮政编码|邮编|zip|postal/i],
      },
      {
        key: 'stateInput',
        value: address.state,
        patterns: [/州|省|都道府县|state|province|prefecture/i],
      },
      {
        key: 'phone',
        value: address.phone,
        patterns: [/电话|手机|phone|tel/i],
      },
    ];

    for (const input of inputs) {
      const label = D.getElementAccessibleLabel(input);
      for (const fm of fieldMatchers) {
        if (!fm.value) continue;
        if (fm.exclude && fm.exclude.some((ex) => ex.test(label))) continue;
        if (fm.patterns.some((re) => re.test(label))) {
          await D.setInputValue(input, fm.value);
          filledCount++;
          break;
        }
      }
    }

    // 处理 州 / 省 / 都道府县 下拉框
    const stateDropdown = D.queryAllDeep('select, [role="combobox"], [role="listbox"], [aria-haspopup="listbox"]')
      .filter(D.isVisible)
      .find((el) => {
        const lbl = D.getElementAccessibleLabel(el);
        return /(州|省|都道府县|state|province|prefecture)/i.test(lbl) && !/国家|country/i.test(lbl);
      });

    if (stateDropdown && (targetSubRegion || address.state)) {
      const statePatterns = [
        targetSubRegion?.nameZh,
        targetSubRegion?.nameEn,
        address.stateZh,
        address.state,
        address.stateCode,
      ].filter(Boolean);
      const ok = await D.selectDropdownOption(stateDropdown, statePatterns);
      if (ok) filledCount++;
    }

    return filledCount;
  }

  async function handle(payload) {
    const auth = D.detectAuthRequired();
    if (auth) return auth;

    const { mode, runMode, targetRegion, targetSubRegion, address } = payload;

    // 等待页面或 iframe 呈现付款资料相关内容（外层已并发重试，单轮控制在 2.2 秒避免空白辅助帧拖慢）
    const detected = await D.waitFor(() => extractCountryFromPaymentsDom(), {
      timeout: 2200,
      interval: 220,
    });

    if (!detected) {
      // 该 frame 中不包含付款资料内容（例如空白外层壳或广告/统计子 frame），交由其他 frame 应答
      return { handled: false };
    }

    const isNone = detected === '__NONE__';
    const isTarget = !isNone && D.matchesTargetRegion(detected, targetRegion);
    const isChina = !isNone && D.looksLikeChina(detected);

    if (mode === 'inspect') {
      if (isNone) {
        return {
          handled: true,
          status: 'warn',
          detectedRegion: '需添加支付方式',
          needsManualUrl: String(global.location?.href || 'https://payments.google.com/gp/w/home/paymentmethods'),
          detail: `该账号尚未添加支付方式（当前处于付款资料引导页），此项不阻塞更改条款关联地区；如需消费可点「打开」添加 ${targetRegion.nameZh} 支付方式。`,
        };
      }
      if (isTarget && !isChina) {
        return {
          handled: true,
          status: 'ok',
          detectedRegion: detected,
          detail: `当前付款资料地区为「${detected}」，已符合目标地区 ${targetRegion.nameZh}。`,
        };
      }
      return {
        handled: true,
        status: isChina ? 'error' : 'warn',
        detectedRegion: detected,
        detail: isChina
          ? `检测到当前付款资料地区为「${detected}」（中国区），需要新增 ${targetRegion.nameZh} 付款资料！`
          : `当前付款资料地区为「${detected}」，与目标地区 ${targetRegion.nameZh} 不一致。`,
      };
    }

    // switch 模式
    if (isNone) {
      return {
        handled: true,
        status: 'warn',
        detectedRegion: '需添加支付方式',
        needsManualUrl: String(global.location?.href || 'https://payments.google.com/gp/w/home/paymentmethods'),
        detail: `该账号尚未添加支付方式（/home/signup 引导页），无法跳过绑卡直接建资料——此项不阻塞更改条款关联地区，已自动继续后续步骤；如需消费可稍后点「打开」添加 ${targetRegion.nameZh} 支付方式。`,
      };
    }

    if (isTarget && !isChina) {
      return {
        handled: true,
        status: 'ok',
        detectedRegion: detected,
        detail: `付款资料地区已是「${detected}」，无需重复新增。`,
      };
    }

    // 步骤 1：点击编辑国家/地区按钮，或直接点击“创建新的付款资料”
    let createEntry = D.findElementByText('button, a, [role="button"]', [
      '创建新的付款资料',
      '新增付款资料',
      'Create new profile',
      'Create payments profile',
    ]);

    if (!createEntry) {
      const editBtn = findCountryEditButton();
      if (editBtn) {
        await D.clickElement(editBtn);
        await D.sleep(800);
        createEntry = await D.waitFor(
          () =>
            D.findElementByText('button, a, [role="button"]', [
              '创建新的付款资料',
              '新增付款资料',
              'Create new profile',
              'Create a new payments profile',
            ]),
          { timeout: 4000, interval: 250 }
        );
      }
    }

    if (createEntry) {
      await D.clickElement(createEntry);
      await D.sleep(900);
    }

    // 可能会有一个“继续”引导步骤
    const continueBtn = await D.waitFor(
      () =>
        D.findElementByText('button, [role="button"]', [/^继续$/, /^Continue$/i], {
          exact: true,
        }),
      { timeout: 2500, interval: 250 }
    );
    if (continueBtn) {
      await D.clickElement(continueBtn);
      await D.sleep(1000);
    }

    // 步骤 2：等待地址表单出现并自动填写
    const formReady = await D.waitFor(
      () => {
        const inputs = D.queryAllDeep('input:not([type="hidden"])').filter(D.isVisible);
        return inputs.length >= 2 ? inputs : null;
      },
      { timeout: 6000, interval: 300 }
    );

    if (!formReady) {
      const displayRegion = isNone ? '需添加支付方式' : detected;
      return {
        handled: true,
        status: 'action_needed',
        detectedRegion: displayRegion,
        pauseForUser: true,
        detail: `当前付款资料为「${displayRegion}」。未能自动展开新付款资料表单（可能需先完成引导或界面结构变化），请在页面中点击「国家/地区」右侧铅笔 -> 创建新资料后继续。`,
      };
    }

    const filledCount = await fillAddressFields(address, targetRegion, targetSubRegion);
    await D.sleep(500);

    // 定位提交/创建按钮
    const submitBtn = D.findElementByText('button, [role="button"]', [
      /^提交$/,
      /^Submit$/i,
      /^创建$/,
      /^Create$/i,
      /^保存$/,
      /^Save$/i,
      /^继续$/,
      /^Continue$/i,
    ]);

    if (!submitBtn) {
      return {
        handled: true,
        status: 'action_needed',
        detectedRegion: detected,
        pauseForUser: true,
        detail: `已自动填写 ${filledCount} 项 ${targetRegion.nameZh} 地址字段（${address.formatted}），未找到最终提交按钮，请手动核对并点击提交后继续。`,
      };
    }

    if (runMode === 'confirm') {
      D.highlightElement(submitBtn, '核对地址后点击提交');
      return {
        handled: true,
        status: 'action_needed',
        detectedRegion: detected,
        pauseForUser: true,
        detail: `已自动填入 ${targetRegion.nameZh} 免税州地址（${address.formatted}）。请核对后点击页面高亮的「提交」按钮，再点侧边栏「继续执行」。`,
      };
    }

    await D.clickElement(submitBtn);
    await D.sleep(2000);

    // 部分美国地址会弹出 Google 地址标准化确认弹窗（Use recommended / Confirm / 确认）
    const confirmPopupBtn = D.findElementByText('button, [role="button"]', [
      /^确认$/,
      /^确定$/,
      /^Confirm$/i,
      /^继续$/,
      /^Continue$/i,
      /使用建议地址|Use.*address/i,
    ]);
    if (confirmPopupBtn) {
      await D.clickElement(confirmPopupBtn);
      await D.sleep(1500);
    }

    return {
      handled: true,
      status: 'ok',
      detectedRegion: `${targetRegion.nameZh} (${targetRegion.code})`,
      detail: `已自动创建 ${targetRegion.nameZh} 付款资料并提交（地址：${address.formatted}，共填写 ${filledCount} 项字段）。`,
    };
  }

  global.GRS_HANDLERS.payments = { handle };
})(globalThis);
