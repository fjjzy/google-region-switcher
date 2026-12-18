/**
 * 清空 Google 我的活动记录（myactivity.google.com/myactivity）
 * - 仅在用户已在扩展弹窗中清楚了解清空范围并明确同意（userConfirmedClear === true）且处于全自动模式时，
 *   自动点击「删除 → 所有时间 → 下一步 → 删除」并等待清理完成；
 * - 若用户未开启全自动或未显式确认，则高亮最终红色删除按钮由用户手点确认。
 */
(function initActivityHandler(global) {
  const D = global.GRS_DOM;

  async function handle(payload = {}) {
    if (global.window !== global.top) return { handled: false };

    const auth = D.detectAuthRequired();
    if (auth) return auth;

    const autoExecute = Boolean(payload.userConfirmedClear && payload.runMode !== 'confirm');

    // 先检查该账号是否本身就已经没有任何活动记录
    const initText = D.normalizeText(document.body?.innerText || '');
    if (/没有活动记录|暂无活动记录|no activity/i.test(initText)) {
      return {
        handled: true,
        status: 'ok',
        detail: '当前账号活动记录本身已为空，无需再次清理。',
      };
    }

    // 1. 找到页面上的「删除 / Delete」下拉按钮
    const deleteMenuBtn = await D.waitFor(
      () =>
        D.findElementByText('button, [role="button"]', [
          /^删除$/,
          /^Delete$/i,
          /删除活动记录|Delete activity/i,
        ]),
      { timeout: 6000, interval: 300 }
    );

    if (!deleteMenuBtn) {
      return {
        handled: true,
        status: 'action_needed',
        pauseForUser: true,
        detail: '未在「我的活动记录」页找到「删除」按钮，请手动点击「删除 → 所有时间」完成清理后继续。',
      };
    }

    await D.clickElement(deleteMenuBtn);
    await D.sleep(600);

    // 2. 点击「所有时间 / All time」
    const allTimeOpt = await D.waitFor(
      () =>
        D.findElementByText('[role="menuitem"], [role="option"], li, button, div', [
          /^所有时间$/,
          /^全部时间$/,
          /^不限时间$/,
          /^All time$/i,
          /^Always$/i,
        ]),
      { timeout: 4000, interval: 250 }
    );

    if (!allTimeOpt) {
      return {
        handled: true,
        status: 'action_needed',
        pauseForUser: true,
        detail: '已点击「删除」，但未找到「所有时间」选项，请手动选择「所有时间」完成清理后继续。',
      };
    }

    await D.clickElement(allTimeOpt);
    await D.sleep(800);

    // 3. 若弹出「选择要删除的活动记录」步骤，点击「下一步 / Next」
    const nextBtn = await D.waitFor(
      () =>
        D.findElementByText('button, [role="button"]', [/^下一步$/, /^Next$/i], {
          exact: true,
        }),
      { timeout: 3500, interval: 250 }
    );

    if (nextBtn) {
      await D.clickElement(nextBtn);
      await D.sleep(700);
    }

    // 4. 定位弹窗内最终确认「删除 / Delete」按钮
    const finalDelBtn = await D.waitFor(
      () => {
        const dialogs = D.queryAllDeep('[role="dialog"], [aria-modal="true"]').filter(D.isVisible);
        const root = dialogs[dialogs.length - 1] || document;
        return D.findElementByText('button, [role="button"]', [/^删除$/, /^Delete$/i], {
          root,
          exact: true,
        });
      },
      { timeout: 3500, interval: 250 }
    );

    if (!finalDelBtn) {
      return {
        handled: true,
        status: 'action_needed',
        pauseForUser: true,
        detail: '已展开「所有时间」删除向导，未定位到最终确认删除按钮，请在弹窗中核对并点击删除后继续。',
      };
    }

    // 用户尚未在弹窗中明确同意自动删除，或处于「待确认」模式 -> 高亮暂停交给用户手点
    if (!autoExecute) {
      D.highlightElement(finalDelBtn, '请确认最终删除');
      return {
        handled: true,
        status: 'action_needed',
        pauseForUser: true,
        detail: '已定位到「删除 → 所有时间」最终确认按钮并高亮。请核对后点击页面高亮「删除」，完成后点继续。',
      };
    }

    // 用户已明确知情同意清空范围且为全自动模式 -> 自动执行删除并等待「删除完毕 / Deletion complete」
    await D.clickElement(finalDelBtn);

    const cleared = await D.waitFor(
      () => {
        const txt = D.normalizeText(document.body?.innerText || '');
        if (/删除完毕|已删除|deletion complete|activity deleted|知道了|got it/i.test(txt)) {
          return true;
        }
        return null;
      },
      { timeout: 7000, interval: 350 }
    );

    // 若弹出「知道了 / Got it」完成提示按钮，顺手关闭
    const gotItBtn = D.findElementByText('button, [role="button"]', [/^知道了$/, /^确定$/, /^Got it$/i, /^OK$/i], {
      exact: true,
    });
    if (gotItBtn) {
      await D.clickElement(gotItBtn);
      await D.sleep(400);
    }

    if (cleared) {
      return {
        handled: true,
        status: 'ok',
        detail: '已按你的同意自动清空该账号的历史活动记录（搜索/网页应用/YouTube/位置记录）。',
      };
    }

    return {
      handled: true,
      status: 'action_needed',
      pauseForUser: true,
      detail: '已点击最终删除按钮，但未收到页面「删除完毕」确认（可能触发了二次验证），请核对页面后继续。',
    };
  }

  global.GRS_HANDLERS.activity = { handle };
})(globalThis);
