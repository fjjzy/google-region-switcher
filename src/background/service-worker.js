/**
 * Google 全区切换助手 - Background Service Worker
 * 负责：多账号扫描与三层强校验切号、出口 IP 体检、全项体检编排、全自动跨页状态机、iframe 多帧通信
 */

import {
  CHECKLIST_STEPS,
  GOOGLE_URLS,
  STEP_IDS,
  STEP_STATUS,
  buildAccountChooserUrl,
  buildAccountUrl,
  parseAccountsFromHtml,
  parseListAccountsResponse,
  parsePrimaryAccountFromSlotHtml,
  reconcileOgsPairAccounts,
  resolveTargetRegion,
} from '../shared/constants.js';
import { appendLog, loadState, resetAccountScopedSteps, updateState } from '../shared/storage.js';
import { AUTO_CHECK_INTERVAL_MS, fetchLatestUpdate } from '../shared/updater.js';

let workTabId = null;
let abortRequested = false;
let autoResumeTimer = null;
let authWatchInterval = null;
let authResumeInFlight = false;

function stopAuthWatcher() {
  if (authWatchInterval) {
    clearInterval(authWatchInterval);
    authWatchInterval = null;
  }
  if (autoResumeTimer) {
    clearTimeout(autoResumeTimer);
    autoResumeTimer = null;
  }
}

async function triggerAutoResumeFromAuth(reasonText) {
  if (authResumeInFlight) return;
  const fresh = await loadState();
  const { pipeline } = fresh;
  if (pipeline.running || !pipeline.pausedReason || pipeline.pauseKind !== 'auth' || !pipeline.queue?.length) {
    stopAuthWatcher();
    return;
  }
  authResumeInFlight = true;
  stopAuthWatcher();
  await appendLog('success', `${reasonText}，即将自动继续执行...`, pipeline.currentStepId);
  if (pipeline.pausedTabId) {
    await showPageHud(pipeline.pausedTabId, '已检测到身份验证完成，自动继续执行...', 'success');
  }
  autoResumeTimer = setTimeout(async () => {
    try {
      const latest = await loadState();
      if (!latest.pipeline.running && latest.pipeline.pauseKind === 'auth' && latest.pipeline.queue?.length) {
        executeQueue(latest.pipeline.kind || 'switch', latest.pipeline.queue, true);
      }
    } finally {
      authResumeInFlight = false;
    }
  }, 1100);
}

/**
 * 身份验证/登录暂停后自动轮询检测：
 * 一旦用户完成登录跳回目标页，或当前页密码/验证弹窗消失，无需手点「我已完成」，自动无缝续跑。
 */
function startAuthWatcher(tabId) {
  stopAuthWatcher();
  if (!tabId) return;
  const startedAt = Date.now();
  const MAX_WAIT_MS = 5 * 60 * 1000;

  authWatchInterval = setInterval(async () => {
    if (Date.now() - startedAt > MAX_WAIT_MS) {
      stopAuthWatcher();
      return;
    }
    const state = await loadState();
    const { pipeline } = state;
    if (pipeline.running || pipeline.pauseKind !== 'auth' || pipeline.pausedTabId !== tabId) {
      stopAuthWatcher();
      return;
    }

    let tab;
    try {
      tab = await chrome.tabs.get(tabId);
    } catch {
      stopAuthWatcher();
      return;
    }
    if (!tab?.url || tab.status !== 'complete') return;

    // 情况 1：页面已经从 accounts.google.com 跳回目标 Google 域名
    if (!tab.url.includes('accounts.google.com') && tab.url.includes('google.')) {
      try {
        const resp = await chrome.tabs.sendMessage(tabId, { type: 'GRS_CHECK_AUTH_CLEARED' }, { frameId: 0 });
        if (resp?.cleared) {
          await triggerAutoResumeFromAuth('已自动检测到 Google 身份验证完成');
          return;
        }
      } catch {
        // 即使新页面尚未响应脚本，只要已明确跳离 accounts.google.com 且之前停在 accounts.google.com，也触发续跑
        if (pipeline.pausedUrl?.includes('accounts.google.com')) {
          await triggerAutoResumeFromAuth('已检测到登录跳转完成');
        }
      }
    }
  }, 1500);
}

function enableSidePanelOnActionClick() {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
}

enableSidePanelOnActionClick();
chrome.runtime.onInstalled.addListener(() => {
  enableSidePanelOnActionClick();
  // 扩展安装或更新后自动后台静默预热账号列表，避免首次打开仍看到旧缓存
  scanGoogleAccounts().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  enableSidePanelOnActionClick();
  scanGoogleAccounts().catch(() => {});
  checkForAppUpdate({ force: false }).catch(() => {});
});

let updateCheckInFlight = false;
export async function checkForAppUpdate({ force = false } = {}) {
  const currentState = await loadState();
  const prevUpdate = currentState.update || {};
  const currentVersion = chrome.runtime.getManifest?.().version || '1.5.2';

  if (updateCheckInFlight) return currentState;
  if (
    !force &&
    prevUpdate.checkedAt &&
    !prevUpdate.error &&
    Date.now() - prevUpdate.checkedAt < AUTO_CHECK_INTERVAL_MS
  ) {
    return currentState;
  }

  updateCheckInFlight = true;
  try {
    await updateState((s) => ({
      ...s,
      update: { ...s.update, checking: true, error: null },
    }));

    const result = await fetchLatestUpdate({ currentVersion });
    const nextState = await updateState((s) => {
      const prev = s.update || {};
      if (!result.ok) {
        return {
          ...s,
          update: {
            ...prev,
            checking: false,
            checkedAt: result.checkedAt,
            error: result.error,
          },
        };
      }
      const keepDismissed =
        prev.dismissedVersion && prev.dismissedVersion === result.latestVersion
          ? prev.dismissedVersion
          : '';
      return {
        ...s,
        update: {
          checking: false,
          checkedAt: result.checkedAt,
          source: result.source,
          hasUpdate: result.hasUpdate,
          latestVersion: result.latestVersion,
          versionCode: result.versionCode,
          force: result.force,
          publishedAt: result.publishedAt,
          changelog: result.changelog,
          sha256: result.sha256,
          downloads: result.downloads,
          extra: result.extra,
          dismissedVersion: keepDismissed,
          error: null,
        },
      };
    });

    if (result.ok && result.hasUpdate && prevUpdate.latestVersion !== result.latestVersion) {
      await appendLog(
        'info',
        `发现扩展新版本 v${result.latestVersion}（当前 v${currentVersion}，来源：${result.source}），可在顶栏版本号处查看更新日志与下载。`
      );
    }
    return nextState;
  } finally {
    updateCheckInFlight = false;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchTextWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      ...options,
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status, url: res.url || url, text: '' };
    return { ok: true, status: res.status, url: res.url || url, text: await res.text() };
  } catch (err) {
    return { ok: false, status: 0, url, text: '', error: String(err?.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 权威逐槽位探测 u/0..u/9：
 * 直接请求 myaccount.google.com/u/{slot}/（备源 one.google.com/u/{slot}/），
 * 读取页面中 Google Wiz 全局官方当前账号键 WIZ_global_data["oPEP7c"]。
 * 该字段 100% 只代表当前槽位本身，绝不混入其他切换账号，彻底杜绝 u/0 被吞或 u/1 错标！
 */
async function probeGoogleAccountSlots(maxSlots = 10) {
  const verifiedSlots = [];
  const seenEmails = new Set();

  for (let slot = 0; slot < maxSlots; slot++) {
    let primary = null;
    let hitBoundary = false;

    const slotUrls = [
      GOOGLE_URLS.MYACCOUNT_SLOT_BASE.replace('{index}', String(slot)),
      GOOGLE_URLS.ONE_SLOT_BASE.replace('{index}', String(slot)),
    ];

    for (const url of slotUrls) {
      const res = await fetchTextWithTimeout(url, { method: 'GET' }, 5000);
      if (!res.ok) continue;

      // 若被 Google 重定向到登录页 -> 说明该槽位未登录
      if (res.url.includes('accounts.google.com')) {
        hitBoundary = true;
        break;
      }

      // 若被 Google 重定向到其他槽位（如 /u/4/ 越界被重定向回 /u/0/）-> 立即终止
      const redirMatch = res.url.match(/\/u\/(\d+)(?:\/|$|\?)/);
      if (redirMatch && Number(redirMatch[1]) !== slot) {
        hitBoundary = true;
        break;
      }

      primary = parsePrimaryAccountFromSlotHtml(res.text, slot);
      if (primary) break;
    }

    if (hitBoundary || !primary) {
      break;
    }

    const emailKey = primary.email.toLowerCase();
    // 越界槽位若回落返回已见过的 u/0 相同邮箱，立即终止探测
    if (seenEmails.has(emailKey)) {
      break;
    }

    seenEmails.add(emailKey);
    verifiedSlots.push(primary);
  }

  return verifiedSlots;
}

function mergeAccountLists(lists) {
  const map = new Map();
  for (const list of lists) {
    for (const acc of list || []) {
      const email = String(acc?.email || '').trim();
      if (!email) continue;
      const key = email.toLowerCase();
      const hasValidIdx =
        acc.index !== null &&
        acc.index !== undefined &&
        acc.index !== '' &&
        !Number.isNaN(Number(acc.index));
      const incomingIdx = hasValidIdx ? Number(acc.index) : null;
      const incomingVerified = Boolean(acc.indexVerified && incomingIdx !== null);

      const prev = map.get(key);
      if (!prev) {
        map.set(key, {
          index: incomingIdx,
          indexVerified: incomingVerified,
          name: acc.name || email.split('@')[0],
          email,
          avatar: acc.avatar || '',
          isDefault: incomingIdx === 0,
        });
      } else {
        // 已验证的槽位序号永远优先于未验证序号，防止被误覆盖
        if (incomingVerified && (!prev.indexVerified || prev.index === null)) {
          prev.index = incomingIdx;
          prev.indexVerified = true;
          prev.isDefault = incomingIdx === 0;
        } else if (prev.index === null && incomingIdx !== null) {
          prev.index = incomingIdx;
          prev.isDefault = incomingIdx === 0;
        }
        if ((!prev.name || prev.name === prev.email.split('@')[0]) && acc.name) {
          prev.name = acc.name;
        }
        if (!prev.avatar && acc.avatar) prev.avatar = acc.avatar;
      }
    }
  }
  const merged = Array.from(map.values());
  merged.sort((a, b) => {
    const ai = a.index === null ? 999 : a.index;
    const bi = b.index === null ? 999 : b.index;
    return ai - bi;
  });
  return merged;
}

/**
 * 通过 OGS u/0 与 u/1 双页集合对称差精准还原全部已登录账号与官方 u/0..u/N 顺序
 */
async function probeOgsAccountPair() {
  const url0 = GOOGLE_URLS.OGS_ACCOUNT_WIDGET_BASE.replace('{index}', '0');
  const url1 = GOOGLE_URLS.OGS_ACCOUNT_WIDGET_BASE.replace('{index}', '1');
  const [res0, res1] = await Promise.all([
    fetchTextWithTimeout(url0, { method: 'GET' }, 5000),
    fetchTextWithTimeout(url1, { method: 'GET' }, 5000),
  ]);

  // 用严格模式（不含顶部松散文本）抓出两页各自的“其他账号列表”做对称差
  const list0 = res0.ok && !res0.url.includes('accounts.google.com') ? parseAccountsFromHtml(res0.text) : [];
  const list1 = res1.ok && !res1.url.includes('accounts.google.com') ? parseAccountsFromHtml(res1.text) : [];

  const reconciled = reconcileOgsPairAccounts(list0, list1);
  if (reconciled.length > 0) {
    // 顺便检查 ogs0 中是否有单账号顶栏明文邮箱未被覆盖（例如单账号时 list0/list1 均为空）
    return reconciled;
  }

  // 单账号场景：list0/list1 无“其他账号”，直接用宽松模式抓 ogs/u/0 顶部唯一的当前账号
  if (res0.ok && !res0.url.includes('accounts.google.com')) {
    const loose0 = parseAccountsFromHtml(res0.text, { includeLooseEmails: true });
    if (loose0.length === 1) {
      return [{ ...loose0[0], index: 0, isDefault: true, indexVerified: true }];
    }
    return loose0;
  }
  return [];
}

/**
 * 多通道权威账号扫描引擎：
 * 1) OGS u/0 + u/1 双页对称差（最快且数学上 100% 还原 u/0、u/1、u/2、u/3... 完整全集）
 * 2) 逐槽位探测 myaccount.google.com/u/{i}/email（直接读 WIZ_global_data["oPEP7c"] 交叉校准）
 * 3) accounts.google.com/ListAccounts（GET + POST）
 * 4) AccountChooser / OpenTabs 兜底
 */
export async function scanGoogleAccounts() {
  await updateState((s) => ({
    ...s,
    accounts: { ...s.accounts, scanning: true, error: null },
  }));

  const collected = [];
  const hitSources = [];

  // 通道 1（首选·极速精准）：OGS u/0 + u/1 双页集合对称差，2 次并发请求还原全部 u/0..u/N
  const ogsPair = await probeOgsAccountPair();
  if (ogsPair.length > 0) {
    collected.push(ogsPair);
    hitSources.push(`OGSPair(${ogsPair.length})`);
  }

  // 通道 2：逐槽位探测 myaccount/one 的 WIZ_global_data["oPEP7c"]（补全或验证 u/0..u/9）
  const verifiedSlots = await probeGoogleAccountSlots(10);
  if (verifiedSlots.length > 0) {
    collected.push(verifiedSlots);
    hitSources.push(`SlotProbe(${verifiedSlots.length})`);
  }

  // 通道 3：ListAccounts（官方数组下标即真实 authuser 序号）
  if (mergeAccountLists(collected).length === 0) {
    const listGet = await fetchTextWithTimeout(GOOGLE_URLS.LIST_ACCOUNTS, { method: 'GET' });
    let fromList = listGet.ok ? parseListAccountsResponse(listGet.text) : [];
    if (fromList.length === 0) {
      const listPost = await fetchTextWithTimeout(GOOGLE_URLS.LIST_ACCOUNTS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: '',
      });
      if (listPost.ok) {
        fromList = parseListAccountsResponse(listPost.text);
      }
    }
    if (fromList.length > 0) {
      collected.push(fromList.map((a) => ({ ...a, indexVerified: true })));
      hitSources.push(`ListAccounts(${fromList.length})`);
    }
  }

  // 通道 4：仅当以上均未命中时用 AccountChooser 降级
  if (mergeAccountLists(collected).length === 0) {
    const chooserRes = await fetchTextWithTimeout(GOOGLE_URLS.ACCOUNT_CHOOSER, { method: 'GET' });
    if (chooserRes.ok) {
      const fromChooser = parseAccountsFromHtml(chooserRes.text, { includeLooseEmails: true });
      if (fromChooser.length > 0) {
        collected.push(fromChooser);
        hitSources.push(`AccountChooser(${fromChooser.length})`);
      }
    }
  }

  // 通道 4：chrome.scripting.executeScript 扫描已打开标签页（绝不把无 /u/N 的页面瞎标成 u/0！）
  if (mergeAccountLists(collected).length === 0) {
    const fromTabs = [];
    try {
      const tabs = await chrome.tabs.query({
        url: [
          'https://payments.google.com/*',
          'https://play.google.com/*',
          'https://policies.google.com/*',
          'https://policies.google.cn/*',
          'https://myaccount.google.com/*',
          'https://one.google.com/*',
          'https://myactivity.google.com/*',
          'https://accounts.google.com/*',
        ],
      });

      for (const tab of tabs) {
        if (!tab.id) continue;
        try {
          const execResults = await chrome.scripting.executeScript({
            target: { tabId: tab.id, allFrames: false },
            func: () => {
              const emailRe = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;
              const found = [];
              const seen = new Set();
              const add = (email, name = '') => {
                if (!email) return;
                const key = email.toLowerCase();
                if (seen.has(key)) return;
                seen.add(key);
                found.push({ email, name });
              };
              const selectors =
                'a[aria-label*="Google 账号"], a[aria-label*="Google 帳戶"], a[aria-label*="Google Account"], a[href*="SignOutOptions"], [data-email*="@"], [data-identifier*="@"], [aria-label*="@"]';
              for (const el of document.querySelectorAll(selectors)) {
                const raw = `${el.getAttribute('data-email') || ''} ${el.getAttribute('data-identifier') || ''} ${el.getAttribute('aria-label') || ''}`;
                const m = raw.match(emailRe);
                if (m) {
                  const nameM = raw.match(/(?:Google\s*(?:账号|帳戶|Account)\s*[:：]\s*)([^(\n]+)/i);
                  add(m[1], nameM ? nameM[1].trim() : '');
                }
              }
              // 仅当 URL 明确带有 /u/N/ 或 authuser=N 时才记录明确序号，否则为 null 绝不瞎标 0！
              let explicitIdx = null;
              const uMatch = location.href.match(/\/u\/(\d+)(?:\/|$|\?)/);
              if (uMatch) {
                explicitIdx = Number(uMatch[1]);
              } else {
                const p = new URL(location.href).searchParams.get('authuser');
                if (p !== null && /^\d+$/.test(p)) explicitIdx = Number(p);
              }
              return { found, explicitIdx };
            },
          });
          for (const frameRes of execResults || []) {
            const payload = frameRes?.result;
            if (payload?.found?.length) {
              payload.found.forEach((item, i) => {
                const idx = i === 0 ? payload.explicitIdx : null;
                fromTabs.push({
                  index: idx,
                  indexVerified: idx !== null,
                  name: item.name || item.email.split('@')[0],
                  email: item.email,
                  avatar: '',
                  isDefault: idx === 0,
                });
              });
            }
          }
        } catch {
          // 跳过不可注入标签页
        }
      }
    } catch {
      // ignore
    }

    if (fromTabs.length > 0) {
      collected.push(fromTabs);
      hitSources.push(`OpenTabs(${fromTabs.length})`);
    }
  }

  const discovered = mergeAccountLists(collected);

  const nextState = await updateState((s) => {
    const curTarget = s.config.targetAccount || { mode: 'default', email: '', index: null, name: '' };
    let nextTarget = curTarget;

    if (discovered.length > 0) {
      if (curTarget.email) {
        const matched = discovered.find(
          (a) => a.email.toLowerCase() === curTarget.email.toLowerCase()
        );
        if (matched) {
          nextTarget = {
            mode: 'selected',
            email: matched.email,
            index: matched.index,
            name: matched.name,
          };
        }
      } else {
        const first = discovered[0];
        nextTarget = {
          mode: 'selected',
          email: first.email,
          index: first.index,
          name: first.name,
        };
      }
    }

    return {
      ...s,
      config: { ...s.config, targetAccount: nextTarget },
      accounts: {
        list: discovered,
        scanning: false,
        scannedAt: Date.now(),
        error:
          discovered.length === 0
            ? '暂未检测到已登录的 Google 账号。请先在当前浏览器登录 Google，再点刷新，或在下方手动输入邮箱锁定。'
            : null,
      },
    };
  });

  if (discovered.length > 0) {
    await appendLog(
      'success',
      `已识别 ${discovered.length} 个 Google 账号（${hitSources.join(' + ')}）：${discovered
        .map((a) => `[${a.index !== null ? `u/${a.index}` : '邮箱绑定'}] ${a.email}`)
        .join('，')}`
    );
  } else {
    await appendLog(
      'warn',
      '多通道扫描均未发现 Google 账号：请确认当前浏览器已登录 Google 且代理可正常访问 accounts.google.com，或手动输入目标邮箱锁定。'
    );
  }

  return nextState;
}

/**
 * 多源公开 GeoIP 查询当前浏览器出口 IP 归属
 */
export async function detectExitIp() {
  const providers = [
    {
      name: 'ipwho.is',
      url: 'https://ipwho.is/',
      parse: (d) =>
        d && d.success !== false
          ? {
              ip: d.ip,
              countryCode: (d.country_code || '').toUpperCase(),
              country: d.country || d.country_code,
              region: d.region || '',
              city: d.city || '',
              isp: d.connection?.isp || d.connection?.org || '',
              provider: 'ipwho.is',
            }
          : null,
    },
    {
      name: 'ip.sb',
      url: 'https://api.ip.sb/geoip',
      parse: (d) =>
        d && d.ip
          ? {
              ip: d.ip,
              countryCode: (d.country_code || '').toUpperCase(),
              country: d.country || d.country_code,
              region: d.region || '',
              city: d.city || '',
              isp: d.organization || d.isp || '',
              provider: 'api.ip.sb',
            }
          : null,
    },
    {
      name: 'ipapi.co',
      url: 'https://ipapi.co/json/',
      parse: (d) =>
        d && d.ip && !d.error
          ? {
              ip: d.ip,
              countryCode: (d.country_code || '').toUpperCase(),
              country: d.country_name || d.country_code,
              region: d.region || '',
              city: d.city || '',
              isp: d.org || '',
              provider: 'ipapi.co',
            }
          : null,
    },
  ];

  for (const p of providers) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(p.url, { signal: controller.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json();
      const parsed = p.parse(json);
      if (parsed && parsed.ip) return parsed;
    } catch {
      // next provider
    }
  }
  return null;
}

async function ensureWorkTab(targetUrl) {
  if (workTabId !== null) {
    try {
      const existing = await chrome.tabs.get(workTabId);
      if (existing) {
        await chrome.tabs.update(workTabId, { url: targetUrl, active: true });
        return workTabId;
      }
    } catch {
      workTabId = null;
    }
  }

  const created = await chrome.tabs.create({ url: targetUrl, active: true });
  workTabId = created.id;
  return workTabId;
}

function waitForTabComplete(tabId, timeoutMs = 25000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = async () => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      clearTimeout(timer);
      try {
        const tab = await chrome.tabs.get(tabId);
        resolve(tab);
      } catch {
        resolve(null);
      }
    };

    const onUpdated = (updatedId, changeInfo) => {
      if (updatedId === tabId && changeInfo.status === 'complete') {
        setTimeout(done, 700);
      }
    };

    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);

    chrome.tabs
      .get(tabId)
      .then((tab) => {
        if (tab && tab.status === 'complete' && tab.url && !tab.url.startsWith('about:')) {
          setTimeout(done, 500);
        }
      })
      .catch(() => {});
  });
}

async function dispatchToAllFrames(tabId, message, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    if (abortRequested) return { aborted: true };

    let frames = [{ frameId: 0 }];
    try {
      const all = await chrome.webNavigation.getAllFrames({ tabId });
      if (Array.isArray(all) && all.length > 0) {
        frames = all.filter((f) => {
          if (!f.url || !/^https?:\/\//.test(f.url)) return false;
          // 排除非顶层的隐形 accounts / ogs 辅助子帧（避免 RotateCookiesPage 等后台帧干扰）
          if (f.frameId !== 0 && /accounts\.google\.com|ogs\.google\.com/i.test(f.url)) {
            return false;
          }
          return true;
        });
      }
    } catch {
      // fallback
    }

    // 并发广播到所有候选帧，彻底消除多 iframe 串行等待导致的数十秒卡顿！
    const settled = await Promise.allSettled(
      frames.map((frame) =>
        chrome.tabs
          .sendMessage(tabId, message, { frameId: frame.frameId })
          .then((resp) => (resp ? { ...resp, frameId: frame.frameId, frameUrl: frame.url } : null))
      )
    );
    const responses = settled
      .filter((r) => r.status === 'fulfilled' && r.value)
      .map((r) => r.value);

    // 仅认可顶层帧（frameId === 0）的身份验证、账号切号或硬拦截信号，彻底杜绝子 iframe 误报
    const topAuthOrAccountHit = responses.find(
      (r) =>
        r.frameId === 0 &&
        (r.authRequired || r.accountSwitched || r.accountSwitchNeeded || r.accountMismatchHardStop)
    );
    if (topAuthOrAccountHit) return topAuthOrAccountHit;

    const handled = responses.filter((r) => r.handled);
    if (handled.length > 0) {
      const best =
        handled.find((r) => r.detectedRegion && r.status === STEP_STATUS.OK) ||
        handled.find((r) => r.detectedRegion && r.status === STEP_STATUS.ERROR) ||
        handled.find((r) => r.detectedRegion) ||
        handled.find((r) => r.status === STEP_STATUS.OK) ||
        handled.find((r) => r.status === STEP_STATUS.ACTION_NEEDED) ||
        handled.find((r) => r.status === STEP_STATUS.WARN) ||
        handled[0];
      return best;
    }

    await sleep(700 * attempt);
  }

  return {
    handled: false,
    status: STEP_STATUS.WARN,
    detail: '页面脚本未检测到预期元素，可能仍在加载、需登录或页面结构有变化。',
  };
}

async function showPageHud(tabId, text, tone = 'info') {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'GRS_HUD', text, tone }, { frameId: 0 });
  } catch {
    // ignore
  }
}

async function setStepState(stepId, patch) {
  await updateState((state) => ({
    ...state,
    steps: {
      ...state.steps,
      [stepId]: {
        ...state.steps[stepId],
        ...patch,
        updatedAt: Date.now(),
      },
    },
  }));
}

async function pausePipeline(stepId, reason, tabId, url, pauseKind = 'manual') {
  stopAuthWatcher();
  await updateState((state) => ({
    ...state,
    pipeline: {
      ...state.pipeline,
      running: false,
      currentStepId: stepId,
      pauseKind,
      pausedReason: reason,
      pausedTabId: tabId,
      pausedUrl: url,
    },
  }));
  await setStepState(stepId, {
    status: STEP_STATUS.ACTION_NEEDED,
    detail: reason,
    needsManualUrl: url,
  });
  await appendLog('warn', `已暂停（${pauseKind === 'auth' ? '等待自动检测验证完成' : '待人工处理'}）：${reason}`, stepId);
  if (tabId) {
    await showPageHud(
      tabId,
      pauseKind === 'auth' ? `请完成登录/验证，完成后将自动继续：${reason}` : `暂停等待人工处理：${reason}`,
      'warn'
    );
  }
  if (pauseKind === 'auth' && tabId) {
    startAuthWatcher(tabId);
  }
}

/**
 * 在指定 URL 上执行带「多账号自动切换 + 二次强校验」的安全分发
 */
async function navigateAndRunWithAccountGuard(stepId, rawUrl, payload, targetAccount) {
  const boundUrl = buildAccountUrl(rawUrl, targetAccount);
  let tabId = await ensureWorkTab(boundUrl);
  let loadedTab = await waitForTabComplete(tabId);
  if (abortRequested) return { aborted: true };

  if (loadedTab?.url?.includes('accounts.google.com')) {
    return {
      tabId,
      loadedTab,
      result: {
        authRequired: true,
        detail: '页面跳转到 Google 登录/身份验证，请在当前页面完成后继续。',
      },
    };
  }

  const maxSwitchRounds = 2;
  for (let round = 0; round < maxSwitchRounds; round++) {
    const result = await dispatchToAllFrames(tabId, {
      type: 'GRS_RUN',
      payload: {
        ...payload,
        targetAccount,
        allowAccountSwitch: round === 0,
      },
    });

    if (result?.aborted || result?.authRequired) {
      return { tabId, loadedTab, result };
    }

    // 场景 A：Content Script 已经点击右上角头像切换到了目标账号，等待页面重新加载后再复核执行
    if (result?.accountSwitched) {
      await appendLog(
        'info',
        `检测到当前页账号为 ${result.currentEmail || '其他账号'}，已主动点击切换至 ${targetAccount.email}，等待页面重载...`,
        stepId
      );
      await showPageHud(tabId, `正在切换账号至 ${targetAccount.email}...`, 'info');
      loadedTab = await waitForTabComplete(tabId);
      await sleep(1000);
      continue;
    }

    // 场景 B：当前页缺少头像切换菜单，走 Google 官方 AccountChooser 强制切号并跳回目标页
    if (result?.accountSwitchNeeded && targetAccount?.email && round === 0) {
      const chooserUrl = buildAccountChooserUrl(targetAccount.email, boundUrl);
      await appendLog(
        'info',
        `当前页账号（${result.currentEmail || '非目标号'}）与目标 ${targetAccount.email} 不一致，正在通过 AccountChooser 强制切号...`,
        stepId
      );
      await showPageHud(tabId, `强制切换至目标账号 ${targetAccount.email}...`, 'info');
      tabId = await ensureWorkTab(chooserUrl);
      loadedTab = await waitForTabComplete(tabId);
      if (loadedTab?.url?.includes('accounts.google.com')) {
        return {
          tabId,
          loadedTab,
          result: {
            authRequired: true,
            detail: `已跳转至账号切换/验证页（目标：${targetAccount.email}），请点击目标账号或完成验证后自动继续。`,
          },
        };
      }
      await sleep(800);
      continue;
    }

    // 场景 C：尝试自动切号后依然不匹配，硬停止防止改错号！
    if (result?.accountMismatchHardStop) {
      return {
        tabId,
        loadedTab,
        result: {
          pauseForUser: true,
          status: STEP_STATUS.ACTION_NEEDED,
          detail:
            result.detail ||
            `安全保护拦截：当前页面仍停留在 ${result.currentEmail || '其他账号'}，未确认切换为 ${targetAccount.email}。请手动在页面右上角切换账号后点击「继续执行」。`,
          needsManualUrl: loadedTab?.url || boundUrl,
        },
      };
    }

    return { tabId, loadedTab, result };
  }

  return {
    tabId,
    loadedTab,
    result: {
      pauseForUser: true,
      status: STEP_STATUS.ACTION_NEEDED,
      detail: `未能自动确认切换至目标账号 ${targetAccount?.email || ''}，请手动确认右上角账号后继续。`,
      needsManualUrl: loadedTab?.url || boundUrl,
    },
  };
}

async function runIpCheckStep(config, isSwitchPipeline = false) {
  const stepId = STEP_IDS.IP_CHECK;
  await setStepState(stepId, { status: STEP_STATUS.RUNNING, detail: '正在查询出口 IP 与归属地区...' });
  await appendLog('info', '正在检测当前浏览器出口 IP 归属地...', stepId);

  const ipInfo = await detectExitIp();
  const { region: target } = resolveTargetRegion(config);

  if (!ipInfo) {
    await updateState((s) => ({ ...s, ipInfo: null }));
    await setStepState(stepId, {
      status: STEP_STATUS.WARN,
      detectedRegion: '检测失败',
      detail: '无法访问 GeoIP 查询接口，请人工确认代理节点已切至目标地区。',
    });
    await appendLog('warn', '出口 IP 自动检测失败，建议手动核实代理节点。', stepId);
    return { ok: true };
  }

  await updateState((s) => ({ ...s, ipInfo }));
  const regionText = `${ipInfo.country} (${ipInfo.countryCode})${ipInfo.city ? ` · ${ipInfo.city}` : ''}`;

  if (ipInfo.countryCode === 'CN') {
    const msg = `当前出口 IP 位于中国大陆（${ipInfo.ip}），请先切换全局 ${target.nameZh} 节点再提交，否则极易拒审。`;
    await setStepState(stepId, {
      status: STEP_STATUS.ERROR,
      detectedRegion: regionText,
      detail: msg,
    });
    await appendLog('error', msg, stepId);
    if (isSwitchPipeline) {
      await pausePipeline(stepId, `${msg} 切好节点后点「继续执行」（或点「跳过此步」强行继续）。`, workTabId, null);
      return { paused: true };
    }
    return { ok: false };
  }

  if (target.code && target.code !== 'CUSTOM' && ipInfo.countryCode === target.code) {
    const msg = `出口正常：${ipInfo.ip} · ${regionText}（与目标地区一致）`;
    await setStepState(stepId, { status: STEP_STATUS.OK, detectedRegion: regionText, detail: msg });
    await appendLog('success', msg, stepId);
    return { ok: true };
  }

  const msg = `出口非中国：${ipInfo.ip} · ${regionText}（目标为 ${target.nameZh}，建议切至同区节点以提高通过率）`;
  await setStepState(stepId, { status: STEP_STATUS.WARN, detectedRegion: regionText, detail: msg });
  await appendLog('warn', msg, stepId);
  return { ok: true };
}

async function runPageStep(stepId, mode, config) {
  const stepMeta = CHECKLIST_STEPS.find((s) => s.id === stepId);
  if (!stepMeta) return { ok: true };

  const { region: targetPreset, subRegion: subRegionObj } = resolveTargetRegion(config);
  const targetAccount = config.targetAccount || { mode: 'default', email: '', index: 0 };

  const payload = {
    stepId,
    mode,
    runMode: config.runMode,
    targetRegion: targetPreset,
    targetSubRegion: subRegionObj,
    address: config.address,
    appealReason: config.appealReason,
    personalInfoAction: config.personalInfoAction,
    targetAccount,
  };

  const acctHint = targetAccount.email ? `（账号：${targetAccount.email}）` : '';
  await setStepState(stepId, {
    status: STEP_STATUS.RUNNING,
    detail: `${mode === 'inspect' ? '正在检测' : '正在切换'} ${stepMeta.title}${acctHint}...`,
  });
  await appendLog('info', `开始${mode === 'inspect' ? '体检' : '切换'}：${stepMeta.code} ${stepMeta.title}${acctHint}`, stepId);

  const rawUrl = mode === 'inspect' ? stepMeta.inspectUrl : stepMeta.actionUrl;
  const { tabId, loadedTab, result, aborted } = await navigateAndRunWithAccountGuard(
    stepId,
    rawUrl,
    payload,
    targetAccount
  );

  if (aborted || result?.aborted) return { aborted: true };

  if (result?.authRequired) {
    await pausePipeline(
      stepId,
      result.detail || '检测到 Google 身份验证/登录，完成后将自动检测并继续。',
      tabId,
      loadedTab?.url || buildAccountUrl(rawUrl, targetAccount),
      'auth'
    );
    return { paused: true };
  }

  if (result?.pauseForUser) {
    await pausePipeline(
      stepId,
      result.detail || '需要人工确认或补充操作，完成后点击「继续执行」。',
      tabId,
      result.needsManualUrl || loadedTab?.url || buildAccountUrl(rawUrl, targetAccount)
    );
    return { paused: true };
  }

  const isPaymentsEmptyFallback =
    !result?.handled && stepId === STEP_IDS.PAYMENTS_PROFILE;

  const finalStatus = isPaymentsEmptyFallback ? STEP_STATUS.WARN : result?.status || STEP_STATUS.WARN;
  const finalDetail = isPaymentsEmptyFallback
    ? `该账号尚未添加支付方式（付款资料引导页），此项不阻塞后续更改条款关联地区；如需消费可点「打开」添加 ${targetPreset.nameZh} 支付方式。`
    : result?.detail || '步骤执行完成';
  await setStepState(stepId, {
    status: finalStatus,
    detectedRegion: isPaymentsEmptyFallback ? '需添加支付方式' : result?.detectedRegion ?? null,
    vpnKeepRegion: result?.vpnKeepRegion ?? null,
    activeEmail: result?.activeEmail || targetAccount.email || null,
    detail: finalDetail,
    needsManualUrl: isPaymentsEmptyFallback
      ? loadedTab?.url || GOOGLE_URLS.PAYMENTS_METHODS
      : result?.needsManualUrl || null,
  });

  const logLevel =
    finalStatus === STEP_STATUS.OK
      ? 'success'
      : finalStatus === STEP_STATUS.ERROR
      ? 'error'
      : finalStatus === STEP_STATUS.WARN || finalStatus === STEP_STATUS.ACTION_NEEDED
      ? 'warn'
      : 'info';
  await appendLog(logLevel, `[${stepMeta.code} ${stepMeta.title}] ${finalDetail}`, stepId);
  if (tabId) {
    await showPageHud(tabId, `${stepMeta.title}：${finalDetail}`, logLevel === 'error' ? 'warn' : logLevel);
  }
  return { ok: true, result };
}

async function runActivityClear(config, { isPrepChain = false, userConfirmedClear = false } = {}) {
  const stepId = STEP_IDS.ACTIVITY_CLEAR;
  const targetAccount = config.targetAccount || { mode: 'default', email: '', index: 0 };
  await appendLog(
    'info',
    userConfirmedClear
      ? '用户已明确同意清空活动记录，正在自动执行清理...'
      : '启动「我的活动记录」清理向导...',
    stepId
  );

  const { tabId, loadedTab, result, aborted } = await navigateAndRunWithAccountGuard(
    stepId,
    GOOGLE_URLS.MY_ACTIVITY,
    {
      stepId,
      mode: 'switch',
      runMode: config.runMode,
      userConfirmedClear,
      targetAccount,
    },
    targetAccount
  );
  if (aborted) return { aborted: true };
  if (result?.authRequired || result?.pauseForUser) {
    await pausePipeline(
      stepId,
      result.detail || '请先完成登录或手动点击最终删除确认',
      tabId,
      loadedTab?.url,
      result?.authRequired ? 'auth' : 'manual'
    );
    return { paused: true, advanceOnResume: Boolean(isPrepChain && !result?.authRequired) };
  }

  const msg = result?.detail || '已完成活动记录清理操作。';
  await appendLog(result?.status === STEP_STATUS.OK ? 'success' : 'warn', msg, stepId);
  if (tabId) await showPageHud(tabId, msg, result?.status === STEP_STATUS.OK ? 'success' : 'warn');

  // 如果清理未自动完成且处于前置链中，暂停让用户手点删除后继续
  if (isPrepChain && result?.status !== STEP_STATUS.OK) {
    await pausePipeline(
      stepId,
      '请在网页中点击高亮「删除」完成活动记录清理，完成后点「已完成，继续执行」自动留痕并提交条款申请。',
      tabId,
      loadedTab?.url || buildAccountUrl(GOOGLE_URLS.MY_ACTIVITY, targetAccount),
      'manual'
    );
    return { paused: true, advanceOnResume: true };
  }
  return { ok: true };
}

/**
 * 为目标账号在当前代理节点下生成干净的 Google 搜索留痕（带验证码与异常容错，绝不中断主流程）
 */
async function runAccountWarmup(config) {
  const targetAccount = config.targetAccount || { mode: 'default', email: '', index: 0 };
  const acctLabel = targetAccount.email ? `（${targetAccount.email}）` : '';
  let searchOk = false;

  try {
    const searchTopics = [
      'Google Developer Documentation',
      'Google Cloud documentation',
      'Google Workspace learning center',
      'Android Developers guide',
    ];
    const topic = searchTopics[Math.floor(Math.random() * searchTopics.length)];
    const searchRaw = `https://www.google.com/search?q=${encodeURIComponent(topic)}`;
    const searchUrl = buildAccountUrl(searchRaw, targetAccount);
    await appendLog('info', `正在使用目标账号${acctLabel}进行 Google 搜索留痕（「${topic}」）...`, STEP_IDS.TERMS_FORM);
    const searchTabId = await ensureWorkTab(searchUrl);
    const loaded = await waitForTabComplete(searchTabId, 16000);
    if (abortRequested) return { aborted: true };

    const finalUrl = String(loaded?.url || '');
    if (/google\.com\/sorry/i.test(finalUrl)) {
      await appendLog('warn', 'Google 搜索触发人机验证，已自动跳过留痕并继续条款申请。', STEP_IDS.TERMS_FORM);
    } else {
      searchOk = true;
      await sleep(1800);
    }
  } catch (err) {
    await appendLog(
      'warn',
      `Google 搜索留痕异常已自动跳过（不影响后续提交）：${err?.message || String(err)}`,
      STEP_IDS.TERMS_FORM
    );
  }

  await appendLog(
    searchOk ? 'success' : 'info',
    searchOk
      ? '已完成目标账号的 Google 搜索留痕，即将打开条款关联地区变更表单。'
      : '留痕步骤已安全跳过，即将打开条款关联地区变更表单。',
    STEP_IDS.TERMS_FORM
  );
  return { ok: true };
}

async function executeQueue(kind, stepQueue, skipIpPause = false, options = {}) {
  abortRequested = false;
  stopAuthWatcher();
  const state = await loadState();
  const config = state.config;

  await updateState((s) => ({
    ...s,
    pipeline: {
      running: true,
      kind,
      currentStepId: stepQueue[0] || null,
      pauseKind: null,
      pausedReason: null,
      pausedTabId: null,
      pausedUrl: null,
      queue: [...stepQueue],
      startedAt: s.pipeline.startedAt || Date.now(),
    },
  }));

  const remaining = [...stepQueue];
  while (remaining.length > 0) {
    if (abortRequested) {
      await appendLog('warn', '已按用户指令停止任务。');
      break;
    }

    const currentId = remaining[0];
    await updateState((s) => ({
      ...s,
      pipeline: { ...s.pipeline, running: true, currentStepId: currentId, queue: [...remaining] },
    }));

    let outcome;
    if (currentId === STEP_IDS.IP_CHECK) {
      outcome = await runIpCheckStep(config, kind === 'switch' && !skipIpPause);
    } else if (currentId === STEP_IDS.ACTIVITY_CLEAR) {
      outcome = await runActivityClear(config, {
        isPrepChain: remaining.length > 1,
        userConfirmedClear: Boolean(options.userConfirmedClear),
      });
    } else if (currentId === 'account_warmup') {
      outcome = await runAccountWarmup(config);
    } else if (currentId === STEP_IDS.TERMS_FORM && kind === 'switch' && !options.termsPrepConfirmed) {
      // 全流程走到最后一步「条款关联地区」时：先只读检查是否已达标；若未达标则弹出前置知情确认窗（清活动记录 + 复制AI提示词确认理由）
      const check = await runPageStep(STEP_IDS.TERMS_FORM, 'inspect', config);
      if (check?.aborted || check?.paused) {
        outcome = check;
      } else if (check?.result?.status === STEP_STATUS.OK) {
        outcome = { ok: true };
      } else {
        await pausePipeline(
          STEP_IDS.TERMS_FORM,
          '前面各项已处理完毕！提交条款变更前，请先确认是否清空活动记录，并核对/用 AI 生成「其他原因」申诉文案。',
          workTabId,
          buildAccountUrl(GOOGLE_URLS.COUNTRY_FORM, config.targetAccount),
          'terms_prep'
        );
        outcome = { paused: true };
      }
    } else {
      const mode =
        kind === 'inspect' ? 'inspect' : currentId === STEP_IDS.GOOGLE_ONE ? 'inspect' : 'switch';
      outcome = await runPageStep(currentId, mode, config);
    }

    if (outcome?.aborted) break;
    if (outcome?.paused) {
      const nextQueue = outcome.advanceOnResume ? remaining.slice(1) : [...remaining];
      await updateState((s) => ({
        ...s,
        pipeline: { ...s.pipeline, running: false, queue: nextQueue },
      }));
      return;
    }

    remaining.shift();
    await sleep(500);
  }

  await updateState((s) => ({
    ...s,
    pipeline: {
      running: false,
      kind: null,
      currentStepId: null,
      pausedReason: null,
      pausedTabId: null,
      pausedUrl: null,
      queue: [],
      startedAt: null,
    },
  }));

  if (!abortRequested) {
    const latest = await loadState();
    const { region: target } = resolveTargetRegion(latest.config);
    const termsKeep = latest.steps?.[STEP_IDS.TERMS_FORM]?.vpnKeepRegion;
    const label =
      kind === 'inspect'
        ? '全项地区体检已完成。'
        : termsKeep
        ? `条款变更申请已提交！重要提醒：审核期间使用此 Google 账号时，请最好保持先开启「${termsKeep}」节点的 VPN。`
        : kind === 'switch'
        ? `全流程地区切换已执行完毕，请留意邮箱审核结果（30分钟～2天）；审核期间使用此账号时请保持「${target.nameZh}」节点 VPN。`
        : '当前步骤执行完成。';
    await appendLog('success', label);
  }
}

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  const state = await loadState();
  const { pipeline } = state;
  if (
    !pipeline.running &&
    pipeline.pausedReason &&
    pipeline.pauseKind === 'auth' &&
    pipeline.pausedTabId === tabId &&
    tab.url &&
    !tab.url.includes('accounts.google.com') &&
    tab.url.includes('google.')
  ) {
    await triggerAutoResumeFromAuth('检测到登录/身份验证页面已跳转完成');
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case 'GRS_GET_STATE': {
        const state = await loadState();
        sendResponse({ ok: true, state });
        return;
      }

      case 'GRS_SCAN_ACCOUNTS': {
        const state = await scanGoogleAccounts();
        sendResponse({ ok: true, state });
        return;
      }

      case 'GRS_CHECK_UPDATE': {
        const state = await checkForAppUpdate({ force: Boolean(message.force) });
        sendResponse({ ok: true, state });
        return;
      }

      case 'GRS_DISMISS_UPDATE': {
        const ver = String(message.version || '').trim();
        const state = await updateState((s) => ({
          ...s,
          update: { ...s.update, dismissedVersion: ver },
        }));
        sendResponse({ ok: true, state });
        return;
      }

      case 'GRS_OPEN_EXTERNAL_URL': {
        const raw = String(message.url || '').trim();
        if (/^https?:\/\//i.test(raw)) {
          await chrome.tabs.create({ url: raw, active: true });
        }
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_UPDATE_CONFIG': {
        const next = await updateState((s) => {
          const prevAcct = s.config.targetAccount || {};
          const incomingAcct = message.config?.targetAccount;
          const mergedAcct = incomingAcct ? { ...prevAcct, ...incomingAcct } : prevAcct;

          const accountChanged =
            Boolean(incomingAcct) &&
            ((prevAcct.email || '').toLowerCase() !== (mergedAcct.email || '').toLowerCase() ||
              prevAcct.index !== mergedAcct.index ||
              prevAcct.mode !== mergedAcct.mode);

          const nextSteps = accountChanged ? resetAccountScopedSteps(s.steps) : s.steps;
          const nextLogs = accountChanged
            ? [
                {
                  id: `${Date.now()}-acct`,
                  ts: Date.now(),
                  level: 'info',
                  stepId: null,
                  message: mergedAcct.email
                    ? `已切换目标账号至 [${mergedAcct.index !== null && mergedAcct.index !== undefined ? `u/${mergedAcct.index}` : '按邮箱'}] ${mergedAcct.email}，已自动清空上一账号的体检与执行记录。`
                    : '已恢复默认会话账号，已自动清空上一账号的体检与执行记录。',
                },
              ]
            : s.logs;

          return {
            ...s,
            config: {
              ...s.config,
              ...(message.config || {}),
              customRegion: message.config?.customRegion
                ? { ...s.config.customRegion, ...message.config.customRegion }
                : s.config.customRegion,
              targetAccount: mergedAcct,
            },
            steps: nextSteps,
            logs: nextLogs,
            pipeline: accountChanged
              ? {
                  ...s.pipeline,
                  pauseKind: null,
                  pausedReason: null,
                  pausedTabId: null,
                  pausedUrl: null,
                  queue: [],
                }
              : s.pipeline,
          };
        });
        sendResponse({ ok: true, state: next });
        return;
      }

      case 'GRS_START_INSPECT_ALL': {
        const queue = CHECKLIST_STEPS.map((s) => s.id);
        await appendLog('info', '启动全项体检（出口 IP + 5 处地区）...');
        executeQueue('inspect', queue);
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_START_SWITCH_ALL': {
        const queue = CHECKLIST_STEPS.map((s) => s.id);
        await appendLog('info', '启动全自动地区切换流程...');
        executeQueue('switch', queue);
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_RUN_SINGLE_STEP': {
        const { stepId, mode = 'switch' } = message;
        if (!stepId) {
          sendResponse({ ok: false, error: 'missing stepId' });
          return;
        }
        executeQueue(mode === 'inspect' ? 'inspect' : 'single', [stepId], true);
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_RUN_ACTIVITY_CLEAR': {
        executeQueue('activity_clear', [STEP_IDS.ACTIVITY_CLEAR], true, {
          userConfirmedClear: Boolean(message.userConfirmedClear),
        });
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_RUN_WARMUP_ONLY': {
        executeQueue('single', ['account_warmup'], true);
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_START_TERMS_WITH_PREP': {
        const { clearActivity = true, warmup = true } = message;
        const queue = [];
        if (clearActivity) queue.push(STEP_IDS.ACTIVITY_CLEAR);
        if (warmup) queue.push('account_warmup');
        queue.push(STEP_IDS.TERMS_FORM);
        await appendLog(
          'info',
          `启动条款变更压轴流程（${[
            clearActivity ? '用户已同意清理活动记录' : null,
            warmup ? 'Google 搜索留痕' : null,
            '自动填表申请',
          ]
            .filter(Boolean)
            .join(' → ')}）...`,
          STEP_IDS.TERMS_FORM
        );
        executeQueue('single', queue, true, {
          userConfirmedClear: Boolean(clearActivity),
          termsPrepConfirmed: true,
        });
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_RESUME': {
        const state = await loadState();
        const queue = state.pipeline.queue || [];
        if (queue.length === 0) {
          sendResponse({ ok: false, error: 'no paused task' });
          return;
        }
        const nextQueue =
          message.skipCurrent || queue[0] === STEP_IDS.IP_CHECK ? queue.slice(1) : queue;
        if (nextQueue.length === 0) {
          await updateState((s) => ({
            ...s,
            pipeline: { ...s.pipeline, running: false, pausedReason: null, queue: [] },
          }));
          sendResponse({ ok: true });
          return;
        }
        await appendLog('info', '继续执行后续任务...');
        executeQueue(state.pipeline.kind || 'switch', nextQueue, true);
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_STOP': {
        abortRequested = true;
        stopAuthWatcher();
        await updateState((s) => ({
          ...s,
          pipeline: {
            running: false,
            kind: null,
            currentStepId: null,
            pauseKind: null,
            pausedReason: null,
            pausedTabId: null,
            pausedUrl: null,
            queue: [],
            startedAt: null,
          },
        }));
        await appendLog('warn', '已终止当前任务队列。');
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_OPEN_URL': {
        if (message.url) {
          const st = await loadState();
          const bound = buildAccountUrl(message.url, st.config.targetAccount);
          await ensureWorkTab(bound);
        }
        sendResponse({ ok: true });
        return;
      }

      case 'GRS_CLEAR_LOGS': {
        const next = await updateState((s) => ({ ...s, logs: [] }));
        sendResponse({ ok: true, state: next });
        return;
      }

      default:
        sendResponse({ ok: false, error: 'unknown message type' });
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: String(err?.message || err) });
  });
  return true;
});
