/**
 * Content Script 统一调度入口（支持顶层窗口与所有嵌入式 iframe）
 * 执行前统一运行「多账号强校验与主动切号守卫」
 */
(function initRunner(global) {
  if (global.__GRS_RUNNER_INSTALLED__) return;
  global.__GRS_RUNNER_INSTALLED__ = true;

  const D = global.GRS_DOM;
  const H = global.GRS_HANDLERS || {};

  function resolveHandler(stepId) {
    switch (stepId) {
      case 'payments_profile':
        return H.payments;
      case 'play_region':
        return H.play;
      case 'terms_form':
        return H.terms;
      case 'personal_info':
        return H.personalInfo;
      case 'google_one':
        return H.googleOne;
      case 'activity_clear':
        return H.activity;
      default:
        return null;
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return;

    if (message.type === 'GRS_PING') {
      sendResponse({ ok: true, isTop: global.window === global.top, url: global.location?.href });
      return;
    }

    if (message.type === 'GRS_DETECT_ACCOUNT') {
      if (global.window === global.top) {
        sendResponse(D.detectCurrentPageAccount());
      } else {
        sendResponse(null);
      }
      return;
    }

    if (message.type === 'GRS_CHECK_AUTH_CLEARED') {
      if (global.window === global.top) {
        const auth = D.detectAuthRequired();
        sendResponse({ cleared: !auth, url: global.location?.href || '' });
      } else {
        sendResponse(null);
      }
      return;
    }

    if (message.type === 'GRS_HUD') {
      if (global.window === global.top) {
        D.showHud(message.text || '', message.tone || 'info');
      }
      sendResponse({ ok: true });
      return;
    }

    if (message.type === 'GRS_RUN') {
      const payload = message.payload || {};
      const handler = resolveHandler(payload.stepId);
      if (!handler || typeof handler.handle !== 'function') {
        sendResponse({ handled: false });
        return;
      }

      (async () => {
        // 1. 身份验证页优先拦截
        const auth = D.detectAuthRequired();
        if (auth) return auth;

        // 2. 顶层窗口执行多账号强校验 + 主动切换守卫（绝不改错号）
        const guard = await D.ensureTargetAccount(
          payload.targetAccount,
          payload.allowAccountSwitch !== false
        );
        if (!guard.ok) {
          return guard;
        }

        const res = await handler.handle(payload);
        if (res && guard.activeEmail && !res.activeEmail) {
          res.activeEmail = guard.activeEmail;
        }
        return res || { handled: false };
      })()
        .then((res) => sendResponse(res || { handled: false }))
        .catch((err) => {
          sendResponse({
            handled: true,
            status: 'error',
            detail: `页面脚本执行异常：${err?.message || String(err)}`,
          });
        });
      return true;
    }
  });
})(globalThis);
