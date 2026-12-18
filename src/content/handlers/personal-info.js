/**
 * 1.4 Google 个人信息地址处理器（myaccount.google.com/personal-info & /address/*）
 * - 检测「住址 / 工作地址 / 其他地址」是否存在中国地区地址
 * - 自动进入含中国地址的编辑页执行清空（默认）或替换为目标区地址
 */
(function initPersonalInfoHandler(global) {
  const D = global.GRS_DOM;

  const ADDRESS_ROWS = [
    { key: 'home', labelZh: '住址', patterns: [/^住址$/, /^家庭住址$/, /^Home$/i, /^Home address$/i], hrefHint: '/address/home' },
    { key: 'work', labelZh: '工作地址', patterns: [/^工作地址$/, /^单位地址$/, /^Work$/i, /^Work address$/i], hrefHint: '/address/work' },
    { key: 'other', labelZh: '其他地址', patterns: [/^其他地址$/, /^Other addresses$/i], hrefHint: '/address/other' },
  ];

  function inspectPersonalInfoAddresses() {
    const items = [];
    const links = D.queryAllDeep('a[href*="/address/"], [role="link"], div[role="listitem"]').filter(D.isVisible);

    for (const def of ADDRESS_ROWS) {
      let rowEl = links.find((el) => (el.getAttribute?.('href') || '').includes(def.hrefHint));
      if (!rowEl) {
        const labelNode = D.findElementByText('div, span, h3', def.patterns, { exact: true });
        if (labelNode) {
          rowEl = labelNode.closest('a, [role="link"], [role="listitem"]') || labelNode.parentElement?.parentElement;
        }
      }

      if (rowEl) {
        const raw = D.getElementText(rowEl);
        // 去掉标签本身
        let value = raw
          .replace(/^(住址|家庭住址|工作地址|单位地址|其他地址|Home address|Home|Work address|Work|Other addresses)\s*/i, '')
          .trim();
        const isNotSet = !value || /^(未设置|尚未设置|Not set|None|—|-)$/i.test(value);
        items.push({
          ...def,
          el: rowEl,
          value: isNotSet ? '未设置' : value,
          isNotSet,
          isChina: !isNotSet && D.looksLikeChina(value),
        });
      }
    }
    return items;
  }

  async function clearOrReplaceOnAddressEditor(action, address, runMode) {
    // 等待地址编辑页加载
    await D.sleep(1000);

    // 如果要清空且页面直接有“移除/删除”按钮
    if (action === 'clear') {
      const removeBtn = await D.waitFor(
        () =>
          D.findElementByText('button, [role="button"]', [
            /^移除$/,
            /^删除$/,
            /^清除$/,
            /^Remove$/i,
            /^Delete$/i,
            /^Clear$/i,
          ]),
        { timeout: 3000, interval: 250 }
      );

      if (removeBtn) {
        if (runMode === 'confirm') {
          D.highlightElement(removeBtn, '点击移除中国地址');
          return { paused: true, detail: '已定位到旧中国地址的「移除」按钮并高亮，请点击确认后继续。' };
        }
        await D.clickElement(removeBtn);
        await D.sleep(800);
        // 可能有二次确认弹窗
        const confirmDel = D.findElementByText('button, [role="button"]', [
          /^移除$/,
          /^删除$/,
          /^确定$/,
          /^Remove$/i,
          /^Delete$/i,
          /^Confirm$/i,
        ]);
        if (confirmDel && confirmDel !== removeBtn) {
          await D.clickElement(confirmDel);
          await D.sleep(800);
        }
        return { ok: true, detail: '已自动移除个人信息中的中国地区地址。' };
      }
    }

    // 否则查找地址输入框进行清空或替换为目标区地址
    const input = await D.waitFor(
      () =>
        D.queryAllDeep('input[type="text"], input:not([type])').find(
          (el) => D.isVisible(el) && !el.disabled
        ) || null,
      { timeout: 4000, interval: 250 }
    );

    if (!input) {
      return { paused: true, detail: '未能定位地址输入框，请在当前页面手动清空或修改中国地址后继续。' };
    }

    const newVal = action === 'replace' && address?.formatted ? address.formatted : '';
    await D.setInputValue(input, newVal);
    await D.sleep(400);

    const saveBtn = D.findElementByText('button, [role="button"]', [
      /^保存$/,
      /^Save$/i,
      /^确定$/,
      /^Done$/i,
    ]);
    if (!saveBtn) {
      return { paused: true, detail: '已更新地址输入框内容，未找到保存按钮，请手动点击保存后继续。' };
    }

    if (runMode === 'confirm') {
      D.highlightElement(saveBtn, '点击保存地址更改');
      return { paused: true, detail: '已修改地址字段并高亮「保存」按钮，请确认后继续。' };
    }

    await D.clickElement(saveBtn);
    await D.sleep(1000);
    return {
      ok: true,
      detail: newVal ? `已将个人信息地址替换为 ${newVal}。` : '已清空个人信息中的中国地区地址。',
    };
  }

  async function handle(payload) {
    if (global.window !== global.top) return { handled: false };

    const auth = D.detectAuthRequired();
    if (auth) return auth;

    const { mode, runMode, address, personalInfoAction = 'clear' } = payload;
    const href = String(global.location?.href || '');

    // 如果当前已经在具体地址编辑页（如恢复后停在 /address/home）
    if (href.includes('/address/')) {
      const editRes = await clearOrReplaceOnAddressEditor(personalInfoAction, address, runMode);
      return {
        handled: true,
        status: editRes.ok ? 'ok' : 'action_needed',
        pauseForUser: Boolean(editRes.paused),
        detail: editRes.detail,
      };
    }

    // 在 /personal-info 扫描三项地址
    const rows = await D.waitFor(
      () => {
        const list = inspectPersonalInfoAddresses();
        return list.length > 0 ? list : null;
      },
      { timeout: 5500, interval: 300 }
    );

    if (!rows) {
      return {
        handled: true,
        status: 'warn',
        detectedRegion: '未定位到地址项',
        detail: '未在个人信息页找到「住址 / 工作地址 / 其他地址」，页面可能仍在加载或布局有变。',
      };
    }

    const cnRows = rows.filter((r) => r.isChina);
    const summary = rows.map((r) => `${r.labelZh}:${r.isNotSet ? '未设置' : r.value.slice(0, 18)}`).join(' | ');

    if (cnRows.length === 0) {
      return {
        handled: true,
        status: 'ok',
        detectedRegion: '无中国地址',
        detail: `个人信息地址合规（${summary}）。`,
      };
    }

    if (mode === 'inspect') {
      return {
        handled: true,
        status: 'error',
        detectedRegion: `含中国地址 (${cnRows.map((r) => r.labelZh).join('/')})`,
        detail: `检测到以下个人信息字段包含中国地址：${cnRows.map((r) => `${r.labelZh}「${r.value}」`).join('、')}，建议清空或改为目标地区！`,
      };
    }

    // switch 模式：点击第一项含中国地址的入口进入编辑
    const targetRow = cnRows[0];
    await D.clickElement(targetRow.el);

    // 跳转到编辑页（可能是 SPA 路由切换，也可能是整页导航）
    const enteredEditor = await D.waitFor(
      () =>
        global.location.href.includes('/address/') ||
        Boolean(D.findElementByText('button, [role="button"]', [/^移除$/, /^删除$/, /^Remove$/i, /^Delete$/i])),
      { timeout: 5000, interval: 250 }
    );

    if (!enteredEditor) {
      return {
        handled: true,
        status: 'action_needed',
        pauseForUser: true,
        detail: `检测到「${targetRow.labelZh}」含中国地址，请手动点击该行清空或修改后继续。`,
      };
    }

    const editRes = await clearOrReplaceOnAddressEditor(personalInfoAction, address, runMode);
    if (editRes.paused) {
      return {
        handled: true,
        status: 'action_needed',
        pauseForUser: true,
        detail: editRes.detail,
      };
    }

    return {
      handled: true,
      status: cnRows.length > 1 ? 'warn' : 'ok',
      detectedRegion: cnRows.length > 1 ? '已处理 1 项，仍有其他项' : '已清理',
      detail:
        cnRows.length > 1
          ? `已处理「${targetRow.labelZh}」，还有 ${cnRows.length - 1} 项含中国地址，建议再次单步运行本步骤清理剩余项。`
          : `已成功清理「${targetRow.labelZh}」中的中国地址。`,
    };
  }

  global.GRS_HANDLERS.personalInfo = { handle };
})(globalThis);
