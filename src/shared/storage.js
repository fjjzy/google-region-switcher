/**
 * 扩展持久化状态管理（chrome.storage.local）
 * 新增多账号列表（accounts）与目标账号锁定（config.targetAccount）及明暗主题（config.theme）
 */

import {
  CHECKLIST_STEPS,
  RUN_MODES,
  STEP_STATUS,
  STORAGE_KEY,
  TARGET_REGIONS,
} from './constants.js';
import { generateAddress } from './regions-data.js';
import { generateAppealReason } from './appeal-templates.js';

export function createInitialState() {
  const defaultRegion = 'US';
  const defaultSubRegion = TARGET_REGIONS[defaultRegion].defaultSubRegion;
  const address = generateAddress(defaultRegion, defaultSubRegion);
  const appealReason = generateAppealReason({
    scenario: 'developer',
    regionNameEn: TARGET_REGIONS[defaultRegion].nameEn,
    subRegionNameEn: 'Oregon',
    regionNameZh: TARGET_REGIONS[defaultRegion].nameZh,
    subRegionNameZh: '俄勒冈州',
  });

  const steps = {};
  for (const step of CHECKLIST_STEPS) {
    steps[step.id] = {
      id: step.id,
      status: STEP_STATUS.IDLE,
      detectedRegion: null,
      activeEmail: null,
      detail: '尚未检测',
      updatedAt: null,
      needsManualUrl: null,
    };
  }

  return {
    config: {
      theme: 'light', // 'light' | 'dark'
      targetRegion: defaultRegion,
      targetSubRegion: defaultSubRegion,
      customRegion: {
        nameZh: '',
        nameEn: '',
        subRegionZh: '',
        subRegionEn: '',
        countryCode: '',
        currencyCode: '',
      },
      runMode: RUN_MODES.AUTO,
      appealScenario: 'developer',
      appealReason,
      address,
      personalInfoAction: 'clear', // 'clear' | 'replace'
      targetAccount: {
        mode: 'default', // 'default' | 'selected' | 'manual'
        email: '',
        index: 0,
        name: '',
      },
    },
    accounts: {
      list: [],
      scanning: false,
      scannedAt: null,
      error: null,
    },
    update: {
      checking: false,
      checkedAt: 0,
      source: '',
      hasUpdate: false,
      latestVersion: '',
      versionCode: 0,
      force: false,
      publishedAt: '',
      changelog: '',
      sha256: '',
      downloads: [],
      extra: {},
      dismissedVersion: '',
      error: null,
    },
    ipInfo: null,
    steps,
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
    logs: [],
  };
}

export function resetAccountScopedSteps(existingSteps = {}) {
  const next = { ...existingSteps };
  for (const step of CHECKLIST_STEPS) {
    if (step.id === 'ip_check') continue; // 出口 IP 属于浏览器网络，不随切换账号清空
    next[step.id] = {
      id: step.id,
      status: STEP_STATUS.IDLE,
      detectedRegion: null,
      activeEmail: null,
      detail: '已切换账号，待检测',
      updatedAt: null,
      needsManualUrl: null,
    };
  }
  return next;
}

export async function loadState() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const initial = createInitialState();
  if (!stored || !stored[STORAGE_KEY]) {
    await chrome.storage.local.set({ [STORAGE_KEY]: initial });
    return initial;
  }
  const saved = stored[STORAGE_KEY];
  return {
    ...initial,
    ...saved,
    config: {
      ...initial.config,
      ...(saved.config || {}),
      customRegion: {
        ...initial.config.customRegion,
        ...(saved.config?.customRegion || {}),
      },
      targetAccount: {
        ...initial.config.targetAccount,
        ...(saved.config?.targetAccount || {}),
      },
    },
    accounts: { ...initial.accounts, ...(saved.accounts || {}) },
    update: { ...initial.update, ...(saved.update || {}) },
    steps: { ...initial.steps, ...(saved.steps || {}) },
    pipeline: { ...initial.pipeline, ...(saved.pipeline || {}) },
    logs: Array.isArray(saved.logs) ? saved.logs.slice(-120) : [],
  };
}

export async function saveState(nextState) {
  const trimmed = {
    ...nextState,
    logs: Array.isArray(nextState.logs) ? nextState.logs.slice(-120) : [],
  };
  await chrome.storage.local.set({ [STORAGE_KEY]: trimmed });
  return trimmed;
}

export async function updateState(updater) {
  const current = await loadState();
  const next = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
  return saveState(next);
}

export async function appendLog(level, message, stepId = null) {
  return updateState((state) => ({
    ...state,
    logs: [
      ...state.logs,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ts: Date.now(),
        level,
        stepId,
        message,
      },
    ],
  }));
}
