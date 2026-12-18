/**
 * Side Panel 控制台逻辑（Track 1 精密工业工作台 + 多账号三层切换 + 零 CLS 浮层 + 独立预览兼容）
 */

import {
  CHECKLIST_STEPS,
  GOOGLE_URLS,
  RUN_MODES,
  STEP_STATUS,
  STORAGE_KEY,
  TARGET_REGIONS,
  evaluateGoogleOneReadiness,
  resolveTargetRegion,
} from '../shared/constants.js';
import { generateAddress } from '../shared/regions-data.js';
import {
  APPEAL_SCENARIOS,
  buildAiAppealPrompt,
  generateAppealReason,
} from '../shared/appeal-templates.js';
import { createInitialState, resetAccountScopedSteps } from '../shared/storage.js';
import { AUTO_CHECK_INTERVAL_MS, resolveTelegramGroupUrl } from '../shared/updater.js';
import { ICONS } from './icons.js';

const $ = (id) => document.getElementById(id);
const IS_EXTENSION = typeof chrome !== 'undefined' && Boolean(chrome.runtime?.sendMessage);
const CURRENT_VERSION =
  IS_EXTENSION && chrome.runtime?.getManifest ? chrome.runtime.getManifest().version : '1.5.3';
const GITHUB_REPO_URL = 'https://github.com/fjjzy/google-region-switcher';

/**
 * 可靠打开外部链接（直调 Side Panel 侧 chrome.tabs.create，失败自动降级 window.open，不依赖 Service Worker 存活）
 */
async function openExternalUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) return;
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    try {
      await chrome.tabs.create({ url, active: true });
      return;
    } catch {
      // 降级到 window.open
    }
  }
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch {
    // ignore
  }
}

const STATUS_META = {
  [STEP_STATUS.IDLE]: { label: '待检测', cls: 'badge-idle' },
  [STEP_STATUS.RUNNING]: { label: '执行中', cls: 'badge-running' },
  [STEP_STATUS.OK]: { label: '已达标', cls: 'badge-ok' },
  [STEP_STATUS.WARN]: { label: '需注意', cls: 'badge-warn' },
  [STEP_STATUS.ACTION_NEEDED]: { label: '待处理', cls: 'badge-action_needed' },
  [STEP_STATUS.ERROR]: { label: '未达标', cls: 'badge-error' },
  [STEP_STATUS.SKIPPED]: { label: '已跳过', cls: 'badge-idle' },
};

let currentState = null;
let previewState = null;
let activePopover = null; // 'account' | 'info' | null
let lastFocusedBeforeOverlay = null;
let toastTimer = null;
let toastActionHandler = null;
let termsPrepAutoOpenedForTs = null;
let dismissedPostSubmitKey = null;

function showToast(text, { actionLabel = '', onAction = null, duration = 3400 } = {}) {
  const host = $('toastHost');
  const txt = $('toastText');
  const btn = $('toastActionBtn');
  if (!host || !txt || !btn) return;

  clearTimeout(toastTimer);
  txt.textContent = text;
  toastActionHandler = onAction;

  if (actionLabel && typeof onAction === 'function') {
    btn.textContent = actionLabel;
    btn.classList.remove('hidden');
  } else {
    btn.classList.add('hidden');
  }

  host.classList.remove('hidden');
  toastTimer = setTimeout(() => {
    host.classList.add('hidden');
    toastActionHandler = null;
  }, duration);
}

function hideToast() {
  clearTimeout(toastTimer);
  $('toastHost')?.classList.add('hidden');
  toastActionHandler = null;
}

function formatAccountBadge(index) {
  return index !== null && index !== undefined && index !== '' ? `u/${index}` : '按邮箱';
}

function createStandalonePreviewState() {
  const base = createInitialState();
  base.accounts.list = [
    { index: 0, name: 'Personal Primary', email: 'primary.cn@gmail.com', isDefault: true },
    { index: 1, name: 'Antigravity US', email: 'dev.us@gmail.com', isDefault: false },
  ];
  base.config.targetAccount = {
    mode: 'selected',
    email: 'dev.us@gmail.com',
    index: 1,
    name: 'Antigravity US',
  };
  base.steps.ip_check = {
    id: 'ip_check',
    status: STEP_STATUS.OK,
    detectedRegion: 'United States (US) · Portland',
    detail: '出口正常，与目标地区一致。',
    updatedAt: Date.now(),
  };
  base.steps.payments_profile = {
    id: 'payments_profile',
    status: STEP_STATUS.ERROR,
    detectedRegion: '中国 (CN)',
    activeEmail: 'dev.us@gmail.com',
    detail: '检测到中国区付款资料，点击切换将创建俄勒冈免税州资料。',
    updatedAt: Date.now(),
  };
  base.steps.terms_form = {
    id: 'terms_form',
    status: STEP_STATUS.ERROR,
    detectedRegion: '中国',
    activeEmail: 'dev.us@gmail.com',
    detail: '条款地区不支持 Antigravity，需提交变更表单。',
    updatedAt: Date.now(),
  };
  base.logs = [
    { id: '1', ts: Date.now() - 4000, level: 'info', message: '已识别 2 个 Google 账号，当前锁定 [u/1] dev.us@gmail.com。' },
    { id: '2', ts: Date.now() - 1000, level: 'success', message: '出口 IP 体检通过：United States (US)。' },
  ];
  return base;
}

async function sendBg(message) {
  if (!IS_EXTENSION) {
    if (!previewState) previewState = createStandalonePreviewState();
    if (message.type === 'GRS_GET_STATE') return { ok: true, state: previewState };
    if (message.type === 'GRS_UPDATE_CONFIG') {
      const prevEmail = (previewState.config.targetAccount?.email || '').toLowerCase();
      const nextAcct = message.config?.targetAccount
        ? { ...previewState.config.targetAccount, ...message.config.targetAccount }
        : previewState.config.targetAccount;
      const acctChanged =
        Boolean(message.config?.targetAccount) &&
        prevEmail !== (nextAcct?.email || '').toLowerCase();
      previewState = {
        ...previewState,
        config: {
          ...previewState.config,
          ...(message.config || {}),
          customRegion: message.config?.customRegion
            ? { ...previewState.config.customRegion, ...message.config.customRegion }
            : previewState.config.customRegion,
          targetAccount: nextAcct,
        },
        steps: acctChanged ? resetAccountScopedSteps(previewState.steps) : previewState.steps,
        logs: acctChanged
          ? [{ id: String(Date.now()), ts: Date.now(), level: 'info', message: `已切换目标账号至 ${nextAcct.email || '默认会话'}，已清空上一账号记录。` }]
          : previewState.logs,
      };
      return { ok: true, state: previewState };
    }
    if (message.type === 'GRS_SCAN_ACCOUNTS') return { ok: true, state: previewState };
    if (message.type === 'GRS_CHECK_UPDATE') {
      previewState = {
        ...previewState,
        update: {
          ...previewState.update,
          checking: false,
          checkedAt: Date.now(),
          source: 'npmmirror',
          hasUpdate: false,
          latestVersion: CURRENT_VERSION,
          changelog: '当前已是最新版本（离线预览模式）。',
          downloads: [],
          error: null,
        },
      };
      return { ok: true, state: previewState };
    }
    if (message.type === 'GRS_DISMISS_UPDATE') {
      previewState = {
        ...previewState,
        update: { ...previewState.update, dismissedVersion: message.version || '' },
      };
      return { ok: true, state: previewState };
    }
    if (message.type === 'GRS_CLEAR_LOGS') {
      previewState = { ...previewState, logs: [] };
      return { ok: true, state: previewState };
    }
    return { ok: true, state: previewState };
  }
  return chrome.runtime.sendMessage(message);
}

function formatTime(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function mountStaticIcons() {
  const versionEl = $('appVersionTag');
  if (versionEl) {
    versionEl.textContent = `v${CURRENT_VERSION}`;
  }
  $('infoPopoverBtn').innerHTML = ICONS.info;
  $('accountTriggerIcon').innerHTML = ICONS.users;
  $('accountChevronIcon').innerHTML = ICONS.chevronDown;
  $('scanAccountsBtn').innerHTML = ICONS.refresh;
  $('switchAllIcon').innerHTML = ICONS.play;
  $('inspectAllIcon').innerHTML = ICONS.activity;
  $('stopIcon').innerHTML = ICONS.square;
  $('updateBannerIcon').innerHTML = ICONS.arrowUpCircle;
  $('pauseWarnIcon').innerHTML = ICONS.alertTriangle;
  $('postSubmitIcon').innerHTML = ICONS.shieldCheck;
  $('clearActivityIcon').innerHTML = ICONS.trash;
  $('closeAccountPopoverBtn').innerHTML = ICONS.x;
  $('closeInfoPopoverBtn').innerHTML = ICONS.x;
  $('confirmCloseBtn').innerHTML = ICONS.x;
  $('termsPrepCloseBtn').innerHTML = ICONS.x;
  $('updateCloseBtn').innerHTML = ICONS.x;
  $('footerTgIcon').innerHTML = ICONS.send;
  syncThemeButtonIcon();
}

function syncThemeButtonIcon() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  $('themeToggleBtn').innerHTML = isDark ? ICONS.sun : ICONS.moon;
  $('themeToggleBtn').setAttribute('aria-label', isDark ? '切换为亮色主题' : '切换为暗色主题');
}

function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('grs_theme', next);
  } catch {
    // ignore
  }
  const meta = $('themeColorMeta');
  if (meta) meta.setAttribute('content', next === 'dark' ? '#0E1116' : '#FFFFFF');
  syncThemeButtonIcon();
}

function switchTab(tabKey) {
  const map = {
    checklist: { btn: $('tabChecklist'), panel: $('panelChecklist') },
    config: { btn: $('tabConfig'), panel: $('panelConfig') },
    logs: { btn: $('tabLogs'), panel: $('panelLogs') },
  };
  for (const [k, item] of Object.entries(map)) {
    const active = k === tabKey;
    item.btn.classList.toggle('active', active);
    item.btn.setAttribute('aria-selected', String(active));
    item.panel.classList.toggle('hidden', !active);
  }
}

/**
 * 零 CLS 浮层锚定（position: fixed，严格不挤压文档流）
 */
function openPopover(kind, anchorEl) {
  closeOverlays(false);
  lastFocusedBeforeOverlay = anchorEl || document.activeElement;
  activePopover = kind;

  const pop = kind === 'account' ? $('accountPopover') : $('infoPopover');
  $('popoverBackdrop').classList.remove('hidden');
  pop.classList.remove('hidden');

  if (kind === 'account') {
    $('accountTriggerBtn').setAttribute('aria-expanded', 'true');
  } else {
    $('infoPopoverBtn').setAttribute('aria-expanded', 'true');
  }

  const rect = anchorEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const popRect = pop.getBoundingClientRect();

  let top = rect.bottom + 6;
  if (top + popRect.height > vh - 12) {
    top = Math.max(12, vh - popRect.height - 12);
  }

  let left = kind === 'info' ? rect.right - popRect.width : rect.left;
  left = Math.max(12, Math.min(left, vw - popRect.width - 12));

  pop.style.top = `${Math.round(top)}px`;
  pop.style.left = `${Math.round(left)}px`;
}

function openConfirmDialog(triggerEl) {
  closeOverlays(false);
  lastFocusedBeforeOverlay = triggerEl || document.activeElement;
  document.body.style.overflow = 'hidden';
  $('confirmOverlay').classList.remove('hidden');
  $('confirmCancelBtn').focus();
}

function updatePrepStartBtnLabel() {
  const clearChecked = $('prepClearActivityChk')?.checked;
  const warmupChecked = $('prepWarmupChk')?.checked;
  const btn = $('termsPrepStartBtn');
  if (!btn) return;
  if (clearChecked) btn.textContent = '同意清理并开始申请';
  else if (warmupChecked) btn.textContent = '开始留痕并填表申请';
  else btn.textContent = '直接填表申请';
}

function syncPrepModalFields() {
  const cfg = currentState?.config || {};
  const prepSel = $('prepScenarioSelect');
  if (prepSel && prepSel.options.length === 0) {
    for (const sc of APPEAL_SCENARIOS) {
      const opt = document.createElement('option');
      opt.value = sc.id;
      opt.textContent = sc.label;
      prepSel.appendChild(opt);
    }
  }
  if (prepSel) prepSel.value = cfg.appealScenario || 'developer';

  const ta = $('prepAppealTextarea');
  if (ta && document.activeElement !== ta) {
    ta.value = cfg.appealReason || '';
  }
  const text = ta?.value || '';
  if ($('prepAppealCounter')) $('prepAppealCounter').textContent = `${text.length} / 500`;
  const hasVpn = /\bvpn\b|代理|梯子|翻墙|科学上网|虚拟专用网/i.test(text);
  $('prepVpnWarn')?.classList.toggle('hidden', !hasVpn);
  updatePrepStartBtnLabel();
}

function openTermsPrepDialog(triggerEl) {
  closeOverlays(false);
  lastFocusedBeforeOverlay = triggerEl || document.activeElement;
  syncPrepModalFields();
  document.body.style.overflow = 'hidden';
  $('termsPrepOverlay').classList.remove('hidden');
  $('termsPrepStartBtn').focus();
}

function openUpdateDialog(triggerEl, { triggerCheck = false } = {}) {
  closeOverlays(false);
  lastFocusedBeforeOverlay = triggerEl || document.activeElement;
  document.body.style.overflow = 'hidden';
  $('updateOverlay').classList.remove('hidden');
  renderUpdateUi(currentState);
  $('updateCloseFooterBtn').focus();
  if (triggerCheck) {
    triggerUpdateCheck(true);
  }
}

function closeOverlays(restoreFocus = true) {
  activePopover = null;
  $('popoverBackdrop').classList.add('hidden');
  $('accountPopover').classList.add('hidden');
  $('infoPopover').classList.add('hidden');
  $('confirmOverlay').classList.add('hidden');
  $('termsPrepOverlay').classList.add('hidden');
  $('updateOverlay').classList.add('hidden');
  $('accountTriggerBtn').setAttribute('aria-expanded', 'false');
  $('infoPopoverBtn').setAttribute('aria-expanded', 'false');
  document.body.style.overflow = '';

  if (restoreFocus && lastFocusedBeforeOverlay && typeof lastFocusedBeforeOverlay.focus === 'function') {
    lastFocusedBeforeOverlay.focus();
  }
  lastFocusedBeforeOverlay = null;
}

function populateRegionSelectors(config) {
  const regionSel = $('targetRegionSelect');
  if (regionSel.options.length === 0) {
    for (const region of Object.values(TARGET_REGIONS)) {
      const opt = document.createElement('option');
      opt.value = region.code;
      opt.textContent =
        region.code === 'CUSTOM'
          ? '自定义地区…'
          : `${region.nameZh} (${region.code})${region.recommended ? ' · 推荐' : ''}`;
      regionSel.appendChild(opt);
    }
  }
  regionSel.value = config.targetRegion;

  const isCustom = config.targetRegion === 'CUSTOM';
  const preset = TARGET_REGIONS[config.targetRegion] || TARGET_REGIONS.US;
  $('subRegionLabel').textContent = preset.subRegionLabel;
  $('customRegionPanel').classList.toggle('hidden', !isCustom);

  const subSel = $('targetSubRegionSelect');
  subSel.innerHTML = '';
  for (const sr of preset.subRegions) {
    const opt = document.createElement('option');
    opt.value = sr.code;
    opt.textContent = `${sr.nameZh}${sr.taxFree ? ' · 免税' : ''}`;
    subSel.appendChild(opt);
  }
  subSel.value = preset.subRegions.some((sr) => sr.code === config.targetSubRegion)
    ? config.targetSubRegion
    : preset.defaultSubRegion;
  subSel.disabled = isCustom || Boolean(currentState?.pipeline?.running);

  // 同步自定义地区输入框
  const c = config.customRegion || {};
  if (document.activeElement !== $('customNameZh')) $('customNameZh').value = c.nameZh || '';
  if (document.activeElement !== $('customNameEn')) $('customNameEn').value = c.nameEn || '';
  if (document.activeElement !== $('customSubRegion')) $('customSubRegion').value = c.subRegionZh || c.subRegionEn || '';
  if (document.activeElement !== $('customCountryCode')) $('customCountryCode').value = c.countryCode || '';

  const scenarioSel = $('appealScenarioSelect');
  if (scenarioSel.options.length === 0) {
    for (const sc of APPEAL_SCENARIOS) {
      const opt = document.createElement('option');
      opt.value = sc.id;
      opt.textContent = sc.label;
      scenarioSel.appendChild(opt);
    }
  }
  scenarioSel.value = config.appealScenario || 'developer';
}

function renderAccountSelector(state) {
  const target = state.config.targetAccount || { mode: 'default', email: '', index: null };
  const accounts = state.accounts?.list || [];

  if (target.email) {
    $('accountDisplayValue').textContent = `${target.email} [${formatAccountBadge(target.index)}]`;
  } else if (accounts.length > 0) {
    $('accountDisplayValue').textContent = `已发现 ${accounts.length} 个账号，点击锁定目标`;
  } else {
    $('accountDisplayValue').textContent = '默认当前会话 (u/0)';
  }

  const listEl = $('accountListContainer');
  listEl.innerHTML = '';

  const isScanning = Boolean(state.accounts?.scanning);
  const isRunning = Boolean(state.pipeline?.running);
  $('scanAccountsBtn').classList.toggle('is-spinning', isScanning);
  $('scanAccountsBtn').classList.toggle('is-locked', isRunning && !isScanning);
  $('scanAccountsBtn').setAttribute('aria-disabled', String(isRunning || isScanning));

  if (accounts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.style.padding = '12px 4px';
    empty.textContent = isScanning
      ? '正在通过多通道扫描已登录的 Google 账号...'
      : state.accounts?.error || '未检测到已登录账号，可点击右上刷新按钮或在下方手动输入邮箱锁定。';
    listEl.appendChild(empty);
  } else {
    for (const acc of accounts) {
      const active =
        target.email && target.email.toLowerCase() === acc.email.toLowerCase();
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `account-option${active ? ' is-active' : ''}`;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(Boolean(active)));

      const info = document.createElement('span');
      info.className = 'account-opt-info';

      const emailEl = document.createElement('span');
      emailEl.className = 'account-opt-email';
      emailEl.textContent = acc.email;

      const subEl = document.createElement('span');
      subEl.className = 'account-opt-sub num';
      subEl.textContent = `${acc.name} · ${formatAccountBadge(acc.index)}${acc.index === 0 ? ' · 默认' : ''}`;

      info.appendChild(emailEl);
      info.appendChild(subEl);
      btn.appendChild(info);

      if (active) {
        const chk = document.createElement('span');
        chk.className = 'account-opt-check';
        chk.innerHTML = ICONS.check;
        btn.appendChild(chk);
      }

      btn.onclick = () => {
        const prevEmail = (currentState?.config?.targetAccount?.email || '').toLowerCase();
        const changed = prevEmail !== acc.email.toLowerCase();
        updateConfig({
          targetAccount: {
            mode: 'selected',
            email: acc.email,
            index: acc.index,
            name: acc.name,
          },
        });
        closeOverlays(true);
        if (changed) {
          showToast(`已切换至 ${acc.email}，并清空上一账号体检记录`);
        }
      };
      listEl.appendChild(btn);
    }
  }

  if (document.activeElement !== $('manualEmailInput')) {
    $('manualEmailInput').value = target.email || '';
  }
  if (document.activeElement !== $('manualIndexInput')) {
    $('manualIndexInput').value = target.index !== null && target.index !== undefined ? target.index : '';
  }
}

function syncAddressInputs(address) {
  if (!address) return;
  if (document.activeElement !== $('addrName')) $('addrName').value = address.fullName || '';
  if (document.activeElement !== $('addrStreet1')) $('addrStreet1').value = address.street1 || '';
  if (document.activeElement !== $('addrStreet2')) $('addrStreet2').value = address.street2 || '';
  if (document.activeElement !== $('addrCity')) $('addrCity').value = address.city || '';
  if (document.activeElement !== $('addrState')) $('addrState').value = address.state || '';
  if (document.activeElement !== $('addrPostal')) $('addrPostal').value = address.postalCode || '';
}

function getCurrentAiPrompt() {
  const cfg = currentState?.config || {};
  const { region, subRegion } = resolveTargetRegion(cfg);
  return buildAiAppealPrompt({
    scenario: cfg.appealScenario || 'developer',
    regionNameZh: region.nameZh,
    regionNameEn: region.nameEn,
    subRegionNameZh: subRegion?.nameZh || '',
    subRegionNameEn: subRegion?.nameEn || '',
  });
}

function syncAppealInputs(reason) {
  const ta = $('appealTextarea');
  if (document.activeElement !== ta) ta.value = reason || '';
  const text = ta.value || '';
  $('appealCounter').textContent = `${text.length} / 500`;
  const hasVpn = /\bvpn\b|代理|梯子|翻墙|科学上网|虚拟专用网/i.test(text);
  $('vpnWarnHint').classList.toggle('hidden', !hasVpn);
  const preview = $('aiPromptPreview');
  if (preview) preview.textContent = getCurrentAiPrompt();
}

function renderSummary(state) {
  const allSteps = CHECKLIST_STEPS.map((meta) => state.steps[meta.id] || { status: STEP_STATUS.IDLE });
  const okCount = allSteps.filter((s) => s.status === STEP_STATUS.OK).length;
  const errCount = allSteps.filter((s) => s.status === STEP_STATUS.ERROR).length;
  const warnCount = allSteps.filter(
    (s) => s.status === STEP_STATUS.WARN || s.status === STEP_STATUS.ACTION_NEEDED
  ).length;

  $('metricOk').textContent = String(okCount);
  $('metricErr').textContent = String(errCount);
  $('metricWarn').textContent = String(warnCount);

  // 渲染综合结论：是否可购买 Google One
  const readiness = evaluateGoogleOneReadiness(state);
  const badgeEl = $('readinessBadge');
  badgeEl.textContent = readiness.badge;
  badgeEl.className = `badge badge-${readiness.level}`;
  $('readinessText').textContent = readiness.message;
  const buyBtn = $('buyGoogleOneBtn');
  buyBtn.classList.toggle('hidden', !readiness.canBuyNow);
  if (readiness.canBuyNow) {
    buyBtn.innerHTML = `<span>去购买</span>${ICONS.externalLink}`;
  }

  const el = $('summaryText');
  if (state.pipeline.running) {
    const cur = CHECKLIST_STEPS.find((s) => s.id === state.pipeline.currentStepId);
    el.textContent = cur ? `正在执行 ${cur.code} ${cur.title}` : '任务执行中';
    return;
  }
  if (okCount === allSteps.length) {
    el.textContent = '全部 6 项均已达标';
    return;
  }
  if (errCount > 0) {
    el.textContent = `发现 ${errCount} 项未达标，点击左侧切换`;
    return;
  }
  el.textContent = '就绪，建议先体检再一键切换';
}

function renderSteps(state) {
  const container = $('stepsList');
  container.innerHTML = '';
  const isRunning = state.pipeline.running;

  for (const meta of CHECKLIST_STEPS) {
    const st = state.steps[meta.id] || { status: STEP_STATUS.IDLE, detail: meta.description };
    const badgeMeta = STATUS_META[st.status] || STATUS_META[STEP_STATUS.IDLE];
    const isCurrent = isRunning && state.pipeline.currentStepId === meta.id;

    const row = document.createElement('article');
    row.className = `step-row${isCurrent ? ' is-running' : ''}`;

    const head = document.createElement('div');
    head.className = 'step-row-head';

    const ident = document.createElement('div');
    ident.className = 'step-ident';

    const code = document.createElement('span');
    code.className = 'step-code num';
    code.textContent = meta.code;

    const name = document.createElement('span');
    name.className = 'step-name';
    name.textContent = meta.title;

    const badge = document.createElement('span');
    badge.className = `badge ${badgeMeta.cls}`;
    badge.textContent = badgeMeta.label;

    ident.appendChild(code);
    ident.appendChild(name);
    head.appendChild(ident);
    head.appendChild(badge);
    row.appendChild(head);

    const metaLine = document.createElement('div');
    metaLine.className = 'step-meta-line';

    const desc = document.createElement('p');
    desc.className = 'step-desc';
    if (st.detectedRegion) {
      const det = document.createElement('span');
      det.className = 'step-detected';
      det.textContent = `[${st.detectedRegion}]`;
      desc.appendChild(det);
    }
    desc.appendChild(document.createTextNode(st.detail || meta.description));
    metaLine.appendChild(desc);
    row.appendChild(metaLine);

    const opsRow = document.createElement('div');
    opsRow.className = 'step-ops';

    const links = document.createElement('div');
    links.className = 'inline-links';

    const inspectLink = document.createElement('button');
    inspectLink.type = 'button';
    inspectLink.className = 'text-link';
    inspectLink.textContent = '体检';
    inspectLink.disabled = isRunning;
    inspectLink.onclick = () => sendBg({ type: 'GRS_RUN_SINGLE_STEP', stepId: meta.id, mode: 'inspect' });
    links.appendChild(inspectLink);

    if (meta.automatedSwitch) {
      const sep1 = document.createElement('span');
      sep1.className = 'sep';
      sep1.setAttribute('aria-hidden', 'true');
      links.appendChild(sep1);

      const switchLink = document.createElement('button');
      switchLink.type = 'button';
      switchLink.className = 'text-link';
      switchLink.textContent = '切换';
      switchLink.disabled = isRunning;
      switchLink.onclick = () => {
        // 5. 条款关联地区变更：弹出前置向导确认（清空活动记录 + Google 搜索留痕），可勾选或直接跳过
        if (meta.id === 'terms_form' && st.status !== STEP_STATUS.OK) {
          openTermsPrepDialog(switchLink);
          return;
        }
        sendBg({ type: 'GRS_RUN_SINGLE_STEP', stepId: meta.id, mode: 'switch' });
      };
      links.appendChild(switchLink);
    }

    if (meta.actionUrl) {
      const sep2 = document.createElement('span');
      sep2.className = 'sep';
      sep2.setAttribute('aria-hidden', 'true');
      links.appendChild(sep2);

      const openLink = document.createElement('button');
      openLink.type = 'button';
      openLink.className = 'text-link';
      openLink.innerHTML = `<span>打开</span>${ICONS.externalLink}`;
      openLink.onclick = () => sendBg({ type: 'GRS_OPEN_URL', url: st.needsManualUrl || meta.actionUrl });
      links.appendChild(openLink);
    }

    opsRow.appendChild(links);

    if (st.activeEmail) {
      const emailTag = document.createElement('span');
      emailTag.className = 'step-account-tag';
      emailTag.textContent = st.activeEmail;
      opsRow.appendChild(emailTag);
    }

    row.appendChild(opsRow);
    container.appendChild(row);
  }
}

function renderLogs(logs) {
  const list = logs || [];
  $('logCountBadge').textContent = String(list.length);
  const container = $('logsContainer');
  if (list.length === 0) {
    container.innerHTML = '<div class="empty-state">暂无运行记录</div>';
    return;
  }
  container.innerHTML = '';
  for (const item of [...list].reverse().slice(0, 120)) {
    const row = document.createElement('div');
    row.className = `log-item log-${item.level || 'info'}`;
    const time = document.createElement('time');
    time.className = 'log-time num';
    time.textContent = formatTime(item.ts);
    const msg = document.createElement('span');
    msg.className = 'log-msg';
    msg.textContent = item.message;
    row.appendChild(time);
    row.appendChild(msg);
    container.appendChild(row);
  }
}

function renderUpdateUi(state) {
  const upd = state?.update || {};
  const hasUpdate = Boolean(upd.hasUpdate && upd.latestVersion);
  const dismissed = Boolean(!upd.force && upd.dismissedVersion && upd.dismissedVersion === upd.latestVersion);

  // 同步全部 TG 交流群链接（支持通过 npm appUpdate.extra.tgUrl 远程覆盖）
  const tgUrl = resolveTelegramGroupUrl(upd);
  for (const id of ['footerTgBtn', 'infoTgBtn', 'updateTgBtn']) {
    const el = $(id);
    if (el && el.tagName === 'A') el.href = tgUrl;
  }

  // 1. 顶栏版本按钮状态
  const verBtn = $('appVersionTag');
  if (verBtn) {
    verBtn.textContent = hasUpdate ? `v${CURRENT_VERSION} · 有新版` : `v${CURRENT_VERSION}`;
    verBtn.classList.toggle('has-update', hasUpdate);
    verBtn.title = hasUpdate
      ? `发现新版本 v${upd.latestVersion}，点击查看更新`
      : '点击检查扩展更新（npmmirror / npmjs）';
  }

  // 2. 新版本顶部提示条
  const showBanner = hasUpdate && !dismissed;
  $('updateBanner').classList.toggle('hidden', !showBanner);
  if (showBanner) {
    $('updateBannerTitle').textContent = upd.force
      ? `发现重要版本 v${upd.latestVersion}（建议立即升级）`
      : `发现新版本 v${upd.latestVersion}`;
    const firstLine = String(upd.changelog || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    $('updateBannerDesc').textContent =
      firstLine || `当前版本 v${CURRENT_VERSION}，可点击右侧查看更新内容与下载地址。`;
    $('dismissUpdateBtn').classList.toggle('hidden', Boolean(upd.force));
    $('updateDismissSep').classList.toggle('hidden', Boolean(upd.force));
  }

  // 3. 更新详情弹窗内容
  $('updateCurrentVer').textContent = `v${CURRENT_VERSION}`;
  $('updateLatestVer').textContent = upd.checking
    ? '检查中…'
    : upd.latestVersion
    ? `v${upd.latestVersion}`
    : '未获取';

  const statusBadge = $('updateStatusBadge');
  if (upd.checking) {
    statusBadge.textContent = '检查中';
    statusBadge.className = 'badge badge-running';
  } else if (upd.error) {
    statusBadge.textContent = '检查失败';
    statusBadge.className = 'badge badge-warn';
  } else if (hasUpdate) {
    statusBadge.textContent = upd.force ? '建议升级' : '有新版本';
    statusBadge.className = 'badge badge-running';
  } else if (upd.latestVersion) {
    statusBadge.textContent = '已是最新';
    statusBadge.className = 'badge badge-ok';
  } else {
    statusBadge.textContent = '未检查';
    statusBadge.className = 'badge badge-idle';
  }

  const timeHint = upd.checkedAt ? ` · ${formatTime(upd.checkedAt)}` : '';
  const srcName = upd.source || 'npmmirror / npmjs';
  $('updateSourceText').textContent = `源：${srcName}${timeHint}`;
  $('recheckUpdateBtn').disabled = Boolean(upd.checking);

  const errEl = $('updateErrorText');
  errEl.textContent = upd.error || '';
  errEl.classList.toggle('hidden', !upd.error);

  const hasLog = Boolean(upd.changelog);
  $('updateChangelogSection').classList.toggle('hidden', !hasLog);
  if (hasLog) $('updateChangelogPre').textContent = upd.changelog;

  const dlList = $('updateDownloadsList');
  dlList.innerHTML = '';
  const downloads = Array.isArray(upd.downloads) ? upd.downloads : [];
  if (downloads.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.style.padding = '12px 4px';
    empty.textContent = upd.checking
      ? '正在从 npm 镜像拉取最新版本与下载线路…'
      : hasUpdate
      ? '该版本暂未配置下载直链或网盘，请联系分享者获取新版压缩包。'
      : '当前版本无需下载，后续发布新版本后将在此显示多线路下载入口。';
    dlList.appendChild(empty);
  } else {
    for (const item of downloads) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'update-dl-item';

      const main = document.createElement('span');
      main.className = 'update-dl-main';
      const lbl = document.createElement('span');
      lbl.className = 'update-dl-label';
      lbl.textContent = item.label;
      main.appendChild(lbl);

      const noteParts = [];
      if (item.type === 'pan' && item.code) noteParts.push(`提取码：${item.code}（点击自动复制）`);
      if (item.note) noteParts.push(item.note);
      if (noteParts.length > 0) {
        const noteEl = document.createElement('span');
        noteEl.className = 'update-dl-note';
        noteEl.textContent = noteParts.join(' · ');
        main.appendChild(noteEl);
      }

      const right = document.createElement('span');
      right.className = 'update-dl-right';
      const actText =
        item.type === 'pan' ? (item.code ? '复制码并打开' : '打开网盘') : item.type === 'direct' ? '直接下载' : '打开页面';
      right.innerHTML = `<span>${actText}</span>${item.type === 'direct' ? ICONS.download : ICONS.externalLink}`;

      btn.appendChild(main);
      btn.appendChild(right);
      btn.onclick = async () => {
        if (item.type === 'pan' && item.code) {
          try {
            await navigator.clipboard.writeText(item.code);
            showToast(`已复制提取码 ${item.code}，正在打开 ${item.label}...`);
          } catch {
            showToast(`提取码：${item.code}，正在打开 ${item.label}...`);
          }
        }
        openExternalUrl(item.url);
      };
      dlList.appendChild(btn);
    }
  }

  const sha = upd.sha256 || downloads.find((d) => d.sha256)?.sha256 || '';
  $('updateShaRow').classList.toggle('hidden', !sha);
  if (sha) $('updateShaValue').textContent = sha;
}

function render(state) {
  currentState = state;
  const { config, pipeline } = state;

  renderUpdateUi(state);

  $('modeAutoBtn').classList.toggle('active', config.runMode === RUN_MODES.AUTO);
  $('modeConfirmBtn').classList.toggle('active', config.runMode === RUN_MODES.CONFIRM);

  const isPaused = !pipeline.running && Boolean(pipeline.pausedReason);
  $('pauseBanner').classList.toggle('hidden', !isPaused);
  if (isPaused) {
    const titleEl = $('pauseBanner').querySelector('.pause-title');
    if (titleEl) {
      titleEl.textContent =
        pipeline.pauseKind === 'auth'
          ? '等待完成 Google 登录/验证（完成后将自动继续）'
          : pipeline.pauseKind === 'terms_prep'
          ? '最后一步：请确认条款变更前置准备与申诉文案'
          : '任务已暂停，需人工处理';
    }
    $('pauseReasonText').textContent = pipeline.pausedReason;
    $('openPausedTabBtn').classList.toggle('hidden', !pipeline.pausedUrl);

    // 全流程跑到最后一步「条款关联地区」触发 terms_prep 暂停时，自动拉起前置确认与 AI 提示词弹窗
    if (
      pipeline.pauseKind === 'terms_prep' &&
      $('termsPrepOverlay').classList.contains('hidden') &&
      termsPrepAutoOpenedForTs !== state.steps?.terms_form?.updatedAt
    ) {
      termsPrepAutoOpenedForTs = state.steps?.terms_form?.updatedAt || Date.now();
      openTermsPrepDialog($('resumeBtn'));
    }
  }

  // 提交成功后的目标地区节点 VPN 保持提醒条
  const termsStep = state.steps?.terms_form;
  const submittedRegion =
    termsStep?.status === STEP_STATUS.OK &&
    (termsStep.vpnKeepRegion || /^已申请\s*->/.test(String(termsStep.detectedRegion || '')))
      ? termsStep.vpnKeepRegion ||
        String(termsStep.detectedRegion || '')
          .replace(/^已申请\s*->\s*/, '')
          .trim()
      : '';
  const postKey = submittedRegion
    ? `${config.targetAccount?.email || 'default'}|${termsStep?.updatedAt || ''}|${submittedRegion}`
    : '';
  const showPostBanner = Boolean(submittedRegion) && dismissedPostSubmitKey !== postKey;
  $('postSubmitBanner').classList.toggle('hidden', !showPostBanner);
  if (showPostBanner) {
    const acctText = config.targetAccount?.email ? `（${config.targetAccount.email}）` : '';
    $('postSubmitText').textContent =
      `审核期间（约 30 分钟～2 天）使用此 Google 账号${acctText}时，请最好保持先开启「${submittedRegion}」节点的 VPN，避免因 IP 回落其他地区导致审核失败。`;
  }

  $('switchAllBtn').classList.toggle('hidden', pipeline.running);
  $('inspectAllBtn').classList.toggle('hidden', pipeline.running);
  $('stopBtn').classList.toggle('hidden', !pipeline.running);

  // 运行中不使用死板 disabled 吞掉点击，而是用锁定态 + 点击 Toast 提醒先停止任务
  $('accountTriggerBtn').classList.toggle('is-locked', pipeline.running);
  $('accountTriggerBtn').setAttribute('aria-disabled', String(pipeline.running));
  for (const field of document.querySelectorAll('.region-row .inline-field')) {
    field.classList.toggle('is-locked', pipeline.running);
  }
  $('targetRegionSelect').disabled = pipeline.running;
  $('targetSubRegionSelect').disabled = pipeline.running;

  populateRegionSelectors(config);
  renderAccountSelector(state);
  syncAddressInputs(config.address);
  syncAppealInputs(config.appealReason);

  for (const r of document.querySelectorAll('input[name="personalInfoAction"]')) {
    r.checked = r.value === (config.personalInfoAction || 'clear');
  }

  renderSummary(state);
  renderSteps(state);
  renderLogs(state.logs);
}

async function updateConfig(patch) {
  const res = await sendBg({ type: 'GRS_UPDATE_CONFIG', config: patch });
  if (res?.state) render(res.state);
}

function regenerateForRegion(regionCode, subRegionCode, scenario, customRegionOverride = null) {
  const draftConfig = {
    ...(currentState?.config || {}),
    targetRegion: regionCode,
    targetSubRegion: subRegionCode,
    customRegion: customRegionOverride || currentState?.config?.customRegion || {},
  };
  const { region, subRegion } = resolveTargetRegion(draftConfig);
  const address = generateAddress(regionCode, subRegion?.code || subRegion?.nameEn || null);
  const appealReason = generateAppealReason({
    scenario: scenario || currentState?.config?.appealScenario || 'developer',
    regionNameEn: region.nameEn,
    subRegionNameEn: subRegion?.nameEn || '',
    regionNameZh: region.nameZh,
    subRegionNameZh: subRegion?.nameZh || '',
  });
  return {
    targetRegion: regionCode,
    targetSubRegion: subRegionCode,
    ...(customRegionOverride ? { customRegion: customRegionOverride } : {}),
    address,
    appealReason,
  };
}

let silentScanInFlight = false;
async function triggerSilentAccountRefresh() {
  if (!IS_EXTENSION || silentScanInFlight) return;
  if (currentState?.pipeline?.running || currentState?.accounts?.scanning) return;
  silentScanInFlight = true;
  try {
    const scanned = await sendBg({ type: 'GRS_SCAN_ACCOUNTS' });
    if (scanned?.state) render(scanned.state);
  } finally {
    silentScanInFlight = false;
  }
}

let updateCheckTriggered = false;
async function triggerUpdateCheck(force = false) {
  if (updateCheckTriggered && !force) return;
  if (!force) updateCheckTriggered = true;
  const res = await sendBg({ type: 'GRS_CHECK_UPDATE', force });
  if (res?.state) {
    render(res.state);
    if (force) {
      const u = res.state.update || {};
      if (u.error) showToast(u.error);
      else if (u.hasUpdate) showToast(`发现新版本 v${u.latestVersion}（来源：${u.source}）`);
      else showToast(`当前 v${CURRENT_VERSION} 已是最新版本`);
    }
  }
}

function bindEvents() {
  // 顶栏工具、社区交流群与版本更新检查（原生 <a target="_blank"> + chrome.tabs.create 双保险）
  const handleExternalLinkClick = (e, urlGetter) => {
    e.preventDefault();
    openExternalUrl(typeof urlGetter === 'function' ? urlGetter() : urlGetter);
  };
  $('footerTgBtn').onclick = (e) =>
    handleExternalLinkClick(e, () => resolveTelegramGroupUrl(currentState?.update));
  $('infoTgBtn').onclick = (e) => {
    closeOverlays(false);
    handleExternalLinkClick(e, () => resolveTelegramGroupUrl(currentState?.update));
  };
  $('updateTgBtn').onclick = (e) =>
    handleExternalLinkClick(e, () => resolveTelegramGroupUrl(currentState?.update));
  $('footerCheckUpdateBtn').onclick = () => openUpdateDialog($('footerCheckUpdateBtn'), { triggerCheck: true });
  $('footerGithubBtn').onclick = (e) => handleExternalLinkClick(e, GITHUB_REPO_URL);
  $('brandUpdateBtn').onclick = () => openUpdateDialog($('brandUpdateBtn'), { triggerCheck: true });
  $('openUpdateModalBtn').onclick = () => openUpdateDialog($('openUpdateModalBtn'), { triggerCheck: false });
  $('infoCheckUpdateBtn').onclick = () => openUpdateDialog($('infoPopoverBtn'), { triggerCheck: true });
  $('recheckUpdateBtn').onclick = () => triggerUpdateCheck(true);
  $('updateCloseBtn').onclick = () => closeOverlays(true);
  $('updateCloseFooterBtn').onclick = () => closeOverlays(true);
  $('updateOverlay').onclick = (e) => {
    if (e.target === $('updateOverlay')) closeOverlays(true);
  };
  $('dismissUpdateBtn').onclick = async () => {
    const ver = currentState?.update?.latestVersion || '';
    const res = await sendBg({ type: 'GRS_DISMISS_UPDATE', version: ver });
    if (res?.state) render(res.state);
  };
  $('copyUpdateShaBtn').onclick = async () => {
    const val = $('updateShaValue').textContent.trim();
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      showToast('已复制安装包 SHA-256 校验值');
    } catch {
      // ignore
    }
  };

  $('modeAutoBtn').onclick = () => updateConfig({ runMode: RUN_MODES.AUTO });
  $('modeConfirmBtn').onclick = () => updateConfig({ runMode: RUN_MODES.CONFIRM });
  $('themeToggleBtn').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    updateConfig({ theme: next });
  };

  // Toast 快捷操作按钮
  $('toastActionBtn').onclick = () => {
    const fn = toastActionHandler;
    hideToast();
    if (typeof fn === 'function') fn();
  };

  const warnTaskRunning = (actionName) => {
    showToast(`任务执行中，请先停止任务再${actionName}`, {
      actionLabel: '停止任务',
      onAction: () => sendBg({ type: 'GRS_STOP' }),
    });
  };

  // 零 CLS 浮层开关（运行中点击明确 Toast 告知；展开时超过 15 秒或列表为空自动静默同步）
  $('accountTriggerBtn').onclick = () => {
    if (currentState?.pipeline?.running) {
      warnTaskRunning('切换账号');
      return;
    }
    if (activePopover === 'account') {
      closeOverlays(true);
      return;
    }
    openPopover('account', $('accountTriggerBtn'));
    const lastScan = currentState?.accounts?.scannedAt || 0;
    const isEmpty = !currentState?.accounts?.list || currentState.accounts.list.length === 0;
    if (isEmpty || Date.now() - lastScan > 15 * 1000) {
      triggerSilentAccountRefresh();
    }
  };
  $('infoPopoverBtn').onclick = () => {
    if (activePopover === 'info') closeOverlays(true);
    else openPopover('info', $('infoPopoverBtn'));
  };
  $('closeAccountPopoverBtn').onclick = () => closeOverlays(true);
  $('closeInfoPopoverBtn').onclick = () => closeOverlays(true);
  $('popoverBackdrop').onclick = () => closeOverlays(true);

  // 运行中点击地区选择器容器也给明确 Toast 提示
  for (const field of document.querySelectorAll('.region-row .inline-field')) {
    field.addEventListener('click', () => {
      if (currentState?.pipeline?.running) {
        warnTaskRunning('修改目标地区');
      }
    });
  }

  // 多账号扫描与手动锁定
  $('scanAccountsBtn').onclick = async () => {
    if (currentState?.pipeline?.running) {
      warnTaskRunning('刷新账号列表');
      return;
    }
    if (currentState?.accounts?.scanning) return;
    const res = await sendBg({ type: 'GRS_SCAN_ACCOUNTS' });
    if (res?.state) {
      render(res.state);
      const count = res.state.accounts?.list?.length || 0;
      showToast(count > 0 ? `已扫描到 ${count} 个 Google 账号` : '未检测到已登录账号，请检查登录状态');
    }
  };
  $('applyManualAccountBtn').onclick = () => {
    const email = $('manualEmailInput').value.trim();
    const rawIdx = $('manualIndexInput').value;
    const index = rawIdx === '' ? null : Math.max(0, Number(rawIdx) || 0);
    updateConfig({
      targetAccount: {
        mode: email ? 'manual' : 'default',
        email,
        index,
        name: email ? email.split('@')[0] : '',
      },
    });
    closeOverlays(true);
  };
  $('resetDefaultAccountBtn').onclick = () => {
    updateConfig({
      targetAccount: { mode: 'default', email: '', index: 0, name: '' },
    });
    closeOverlays(true);
  };

  // 分段 Tab
  $('tabChecklist').onclick = () => switchTab('checklist');
  $('tabConfig').onclick = () => switchTab('config');
  $('tabLogs').onclick = () => switchTab('logs');

  // 地区联动与自定义地区实时保存
  $('targetRegionSelect').onchange = (e) => {
    const regionCode = e.target.value;
    const preset = TARGET_REGIONS[regionCode] || TARGET_REGIONS.US;
    updateConfig(regenerateForRegion(regionCode, preset.defaultSubRegion));
  };
  $('targetSubRegionSelect').onchange = (e) => {
    updateConfig(regenerateForRegion(currentState.config.targetRegion, e.target.value));
  };
  const saveCustomRegion = () => {
    const nameZh = $('customNameZh').value.trim();
    const nameEn = $('customNameEn').value.trim();
    const subVal = $('customSubRegion').value.trim();
    const countryCode = $('customCountryCode').value.trim().toUpperCase();
    const customRegion = {
      nameZh,
      nameEn: nameEn || nameZh,
      subRegionZh: subVal,
      subRegionEn: subVal,
      countryCode,
      currencyCode: '',
    };
    updateConfig(
      regenerateForRegion('CUSTOM', 'CUSTOM_SUB', currentState?.config?.appealScenario, customRegion)
    );
  };
  for (const id of ['customNameZh', 'customNameEn', 'customSubRegion', 'customCountryCode']) {
    $(id).onchange = saveCustomRegion;
  }

  // 主流程与暂停控制
  $('switchAllBtn').onclick = () => sendBg({ type: 'GRS_START_SWITCH_ALL' });
  $('inspectAllBtn').onclick = () => sendBg({ type: 'GRS_START_INSPECT_ALL' });
  $('stopBtn').onclick = () => sendBg({ type: 'GRS_STOP' });
  $('stopPausedBtn').onclick = () => sendBg({ type: 'GRS_STOP' });
  $('resumeBtn').onclick = () => {
    if (currentState?.pipeline?.pauseKind === 'terms_prep') {
      openTermsPrepDialog($('resumeBtn'));
      return;
    }
    sendBg({ type: 'GRS_RESUME', skipCurrent: false });
  };
  $('skipStepBtn').onclick = () => sendBg({ type: 'GRS_RESUME', skipCurrent: true });
  $('openPausedTabBtn').onclick = () => {
    if (currentState?.pipeline?.pausedUrl) {
      sendBg({ type: 'GRS_OPEN_URL', url: currentState.pipeline.pausedUrl });
    }
  };
  $('dismissPostSubmitBtn').onclick = () => {
    const ts = currentState?.steps?.terms_form;
    const region =
      ts?.vpnKeepRegion ||
      String(ts?.detectedRegion || '')
        .replace(/^已申请\s*->\s*/, '')
        .trim();
    dismissedPostSubmitKey = `${currentState?.config?.targetAccount?.email || 'default'}|${ts?.updatedAt || ''}|${region}`;
    $('postSubmitBanner').classList.add('hidden');
  };

  // 地址与文案编辑
  $('regenAddressBtn').onclick = () => {
    const { targetRegion, targetSubRegion } = currentState.config;
    updateConfig({ address: generateAddress(targetRegion, targetSubRegion) });
  };
  $('copyAddressBtn').onclick = async () => {
    const addr = currentState?.config?.address;
    if (!addr) return;
    const text = `${addr.fullName}\n${addr.street1}${addr.street2 ? `, ${addr.street2}` : ''}\n${addr.city}, ${addr.stateCode} ${addr.postalCode}`;
    try {
      await navigator.clipboard.writeText(text);
      const btn = $('copyAddressBtn');
      btn.textContent = '已复制';
      setTimeout(() => {
        btn.textContent = '复制地址';
      }, 1400);
    } catch {
      // ignore
    }
  };

  const saveManualAddress = () => {
    const addr = { ...(currentState?.config?.address || {}) };
    addr.fullName = $('addrName').value.trim();
    addr.street1 = $('addrStreet1').value.trim();
    addr.street2 = $('addrStreet2').value.trim();
    addr.city = $('addrCity').value.trim();
    addr.state = $('addrState').value.trim();
    addr.postalCode = $('addrPostal').value.trim();
    addr.formatted = [addr.street1, addr.street2, addr.city, `${addr.state} ${addr.postalCode}`]
      .filter(Boolean)
      .join(', ');
    updateConfig({ address: addr });
  };
  for (const id of ['addrName', 'addrStreet1', 'addrStreet2', 'addrCity', 'addrState', 'addrPostal']) {
    $(id).onchange = saveManualAddress;
  }

  $('appealScenarioSelect').onchange = (e) => {
    const scenario = e.target.value;
    const { region, subRegion } = resolveTargetRegion(currentState.config);
    const appealReason = generateAppealReason({
      scenario,
      regionNameEn: region.nameEn,
      subRegionNameEn: subRegion?.nameEn || '',
      regionNameZh: region.nameZh,
      subRegionNameZh: subRegion?.nameZh || '',
    });
    updateConfig({ appealScenario: scenario, appealReason });
  };
  $('regenAppealBtn').onclick = () => {
    const { region, subRegion } = resolveTargetRegion(currentState.config);
    const appealReason = generateAppealReason({
      scenario: currentState.config.appealScenario,
      regionNameEn: region.nameEn,
      subRegionNameEn: subRegion?.nameEn || '',
      regionNameZh: region.nameZh,
      subRegionNameZh: subRegion?.nameZh || '',
    });
    updateConfig({ appealReason });
  };
  $('appealTextarea').oninput = () => syncAppealInputs($('appealTextarea').value);
  $('appealTextarea').onchange = () => {
    updateConfig({ appealReason: $('appealTextarea').value.trim().slice(0, 500) });
  };

  for (const r of document.querySelectorAll('input[name="personalInfoAction"]')) {
    r.onchange = (e) => {
      if (e.target.checked) updateConfig({ personalInfoAction: e.target.value });
    };
  }

  // 自定义 ConfirmDialog（替代原生 window.confirm）
  $('clearActivityBtn').onclick = () => openConfirmDialog($('clearActivityBtn'));
  $('confirmCancelBtn').onclick = () => closeOverlays(true);
  $('confirmCloseBtn').onclick = () => closeOverlays(true);
  $('confirmOverlay').onclick = (e) => {
    if (e.target === $('confirmOverlay')) closeOverlays(true);
  };
  $('confirmOkBtn').onclick = () => {
    closeOverlays(true);
    sendBg({ type: 'GRS_RUN_ACTIVITY_CLEAR' });
  };

  const copyAiPromptToClipboard = async () => {
    const promptText = getCurrentAiPrompt();
    try {
      await navigator.clipboard.writeText(promptText);
      showToast('已复制 AI 提示词，粘贴给 DeepSeek / Gemini 生成后填回「申诉正文」即可');
    } catch {
      showToast('剪贴板受限，可点击「查看完整 Prompt」手动复制');
    }
  };
  $('copyAiPromptBtn').onclick = copyAiPromptToClipboard;
  $('prepCopyPromptBtn').onclick = copyAiPromptToClipboard;
  $('togglePromptPreviewBtn').onclick = () => {
    const pre = $('aiPromptPreview');
    const expanded = pre.classList.toggle('hidden') === false;
    $('togglePromptPreviewBtn').setAttribute('aria-expanded', String(expanded));
    $('togglePromptPreviewBtn').textContent = expanded
      ? '收起 AI 提示词预览'
      : '查看发给 DeepSeek / Gemini 的完整 Prompt';
  };

  // 条款变更前置知情同意 + AI 文案弹窗交互（含录入表单，禁点遮罩静默丢失）
  $('prepClearActivityChk').onchange = updatePrepStartBtnLabel;
  $('prepWarmupChk').onchange = updatePrepStartBtnLabel;
  $('prepScenarioSelect').onchange = (e) => {
    const scenario = e.target.value;
    const { region, subRegion } = resolveTargetRegion(currentState.config);
    const appealReason = generateAppealReason({
      scenario,
      regionNameEn: region.nameEn,
      subRegionNameEn: subRegion?.nameEn || '',
      regionNameZh: region.nameZh,
      subRegionNameZh: subRegion?.nameZh || '',
    });
    updateConfig({ appealScenario: scenario, appealReason }).then(syncPrepModalFields);
  };
  $('prepRegenReasonBtn').onclick = () => {
    const { region, subRegion } = resolveTargetRegion(currentState.config);
    const appealReason = generateAppealReason({
      scenario: $('prepScenarioSelect').value || currentState.config.appealScenario,
      regionNameEn: region.nameEn,
      subRegionNameEn: subRegion?.nameEn || '',
      regionNameZh: region.nameZh,
      subRegionNameZh: subRegion?.nameZh || '',
    });
    updateConfig({ appealReason }).then(syncPrepModalFields);
  };
  $('prepAppealTextarea').oninput = () => {
    const val = $('prepAppealTextarea').value || '';
    $('prepAppealCounter').textContent = `${val.length} / 500`;
    const hasVpn = /\bvpn\b|代理|梯子|翻墙|科学上网|虚拟专用网/i.test(val);
    $('prepVpnWarn').classList.toggle('hidden', !hasVpn);
  };
  $('prepAppealTextarea').onchange = () => {
    updateConfig({ appealReason: $('prepAppealTextarea').value.trim().slice(0, 500) });
  };

  $('termsPrepCloseBtn').onclick = () => closeOverlays(true);
  $('termsPrepSkipBtn').onclick = () => closeOverlays(true);
  $('termsPrepStartBtn').onclick = async () => {
    const reason = $('prepAppealTextarea').value.trim().slice(0, 500);
    if (reason.length < 10) {
      showToast('请先填写或粘贴至少 10 字的「其他原因」申诉文案，再开始申请');
      $('prepAppealTextarea').focus();
      return;
    }
    if (/\bvpn\b|代理|梯子|翻墙|科学上网|虚拟专用网/i.test(reason)) {
      showToast('文案包含 VPN/代理 敏感词，请先修改或点「随机生成」后再提交');
      $('prepAppealTextarea').focus();
      return;
    }
    await updateConfig({ appealReason: reason });
    const clearActivity = $('prepClearActivityChk').checked;
    const warmup = $('prepWarmupChk').checked;
    closeOverlays(true);
    sendBg({ type: 'GRS_START_TERMS_WITH_PREP', clearActivity, warmup });
  };

  $('warmupOnlyBtn').onclick = () => {
    sendBg({ type: 'GRS_RUN_WARMUP_ONLY' });
    showToast('正在为当前账号打开 Google 搜索留痕...');
  };

  $('openPayMethodsBtn').onclick = () => sendBg({ type: 'GRS_OPEN_URL', url: GOOGLE_URLS.PAYMENTS_METHODS });
  $('openPlayMethodsBtn').onclick = () => sendBg({ type: 'GRS_OPEN_URL', url: GOOGLE_URLS.PLAY_PAYMENT_METHODS });
  $('buyGoogleOneBtn').onclick = () => sendBg({ type: 'GRS_OPEN_URL', url: GOOGLE_URLS.GOOGLE_ONE_AI });
  $('clearLogsBtn').onclick = async () => {
    const res = await sendBg({ type: 'GRS_CLEAR_LOGS' });
    if (res?.state) render(res.state);
  };

  // 全局 Esc 关闭所有浮层与弹窗，并焦点回落
  document.addEventListener('keydown', (e) => {
    if (
      e.key === 'Escape' &&
      (activePopover ||
        !$('confirmOverlay').classList.contains('hidden') ||
        !$('termsPrepOverlay').classList.contains('hidden') ||
        !$('updateOverlay').classList.contains('hidden'))
    ) {
      e.preventDefault();
      closeOverlays(true);
    }
  });
}

async function init() {
  mountStaticIcons();
  bindEvents();

  const res = await sendBg({ type: 'GRS_GET_STATE' });
  if (res?.state) {
    render(res.state);
    // 每次打开侧边栏先秒显缓存，随后后台无感自动同步最新完整账号列表（彻底无需手动点刷新）
    if (IS_EXTENSION) {
      triggerSilentAccountRefresh();
      const lastUpdCheck = res.state.update?.checkedAt || 0;
      if (!lastUpdCheck || Date.now() - lastUpdCheck >= AUTO_CHECK_INTERVAL_MS) {
        triggerUpdateCheck(false);
      }
    }
  }

  // 侧边栏切回前台且超过 30 秒未同步时，自动静默刷新账号
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const lastScan = currentState?.accounts?.scannedAt || 0;
      if (Date.now() - lastScan > 30 * 1000) {
        triggerSilentAccountRefresh();
      }
    }
  });

  if (IS_EXTENSION && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local' && changes[STORAGE_KEY]?.newValue) {
        render(changes[STORAGE_KEY].newValue);
      }
    });
  }
}

init();
