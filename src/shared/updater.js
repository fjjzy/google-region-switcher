/**
 * 基于 npm registry（registry.npmmirror.com 主 + registry.npmjs.org 备）的更新检查客户端
 * 遵循 npm-app-updater appUpdate v1 Schema：
 * - 优先走国内镜像秒开，失败或超时自动回退官方 npmjs 源
 * - 支持多线路混合分发：pan（网盘+提取码自动复制）、direct（直链+SHA-256）、page（发布页）及未知类型降级
 */

export const UPDATE_PACKAGE_NAME = '@fjjzy/google-region-switcher-update';
export const UPDATE_TAG = 'latest';
export const DEFAULT_TG_GROUP_URL = 'https://t.me/ichikitop';
export const UPDATE_REGISTRIES = [
  'https://registry.npmmirror.com',
  'https://registry.npmjs.org',
];
export const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 小时静默自动检查一次

/**
 * 将 SemVer 字符串转为可比较整数数组（忽略 prerelease 后缀）
 */
export function parseSemver(version) {
  const clean = String(version || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const parts = clean.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

/**
 * SemVer 比较：a > b 返回 1，a < b 返回 -1，相等返回 0
 */
export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

/**
 * 根据 SemVer 生成标准 versionCode（例如 1.5.0 -> 10500）
 */
export function versionToCode(version) {
  const [major, minor, patch] = parseSemver(version);
  return major * 10000 + minor * 100 + patch;
}

/**
 * 判断远端版本是否高于当前版本：
 * 优先按 appUpdate.versionCode > currentVersionCode 比对；若远端未设置 versionCode，则回退 SemVer 比较
 */
export function hasNewerUpdate(currentVersion, remoteVersion, remoteVersionCode = 0) {
  const curCode = versionToCode(currentVersion);
  const remCode = Number(remoteVersionCode);
  if (Number.isFinite(remCode) && remCode > 0 && curCode > 0) {
    if (remCode !== curCode) return remCode > curCode;
  }
  return compareSemver(remoteVersion, currentVersion) > 0;
}

function isSafeHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * 解析当前生效的 Telegram 交流群链接（支持通过 appUpdate.extra.tgUrl 远程覆盖，默认 https://t.me/ichikitop）
 */
export function resolveTelegramGroupUrl(updateState) {
  const remoteUrl = String(updateState?.extra?.tgUrl || '').trim();
  if (remoteUrl && isSafeHttpUrl(remoteUrl)) {
    return remoteUrl;
  }
  return DEFAULT_TG_GROUP_URL;
}

/**
 * 解析 npm registry 返回的包版本 JSON，返回标准化更新信息
 */
export function parseUpdateRegistryPayload(payload, currentVersion, source = '') {
  if (!payload || typeof payload !== 'object') {
    throw new Error('更新元数据格式无效');
  }
  const latestVersion = String(payload.version || '').trim();
  if (!latestVersion) {
    throw new Error('更新元数据缺少 version 字段');
  }

  const appUpdate = payload.appUpdate && typeof payload.appUpdate === 'object' ? payload.appUpdate : {};
  const remoteVersionCode = Number(appUpdate.versionCode || 0) || 0;
  // 屏蔽 npm / npmmirror 新包刚发布瞬间的 0.0.0-stage 临时占位符，促使其自动回退到主源
  if (/^0\.0\.0(?:-|$)/i.test(latestVersion) && remoteVersionCode <= 0) {
    throw new Error(`远端仍为临时占位版本 (${latestVersion})`);
  }
  const topSha256 = String(appUpdate.sha256 || '').trim();

  const rawDownloads = Array.isArray(appUpdate.downloads) ? appUpdate.downloads : [];
  const downloads = rawDownloads
    .filter((d) => d && typeof d === 'object' && isSafeHttpUrl(d.url))
    .map((d) => {
      const rawType = String(d.type || 'page').trim().toLowerCase();
      const type = rawType === 'pan' || rawType === 'direct' || rawType === 'page' ? rawType : 'page';
      return {
        type,
        label: String(d.label || (type === 'pan' ? '网盘下载' : type === 'direct' ? '直链下载' : '查看发布页')).trim(),
        url: String(d.url).trim(),
        code: String(d.code || '').trim(),
        note: String(d.note || '').trim(),
        sha256: String(d.sha256 || (type === 'direct' ? topSha256 : '')).trim(),
      };
    });

  return {
    ok: true,
    source,
    currentVersion: String(currentVersion || '').trim(),
    latestVersion,
    versionCode: remoteVersionCode,
    hasUpdate: hasNewerUpdate(currentVersion, latestVersion, remoteVersionCode),
    force: Boolean(appUpdate.force),
    publishedAt: String(appUpdate.publishedAt || '').trim(),
    changelog: String(appUpdate.changelog || payload.description || '').trim(),
    sha256: topSha256,
    downloads,
    extra: appUpdate.extra && typeof appUpdate.extra === 'object' ? appUpdate.extra : {},
    checkedAt: Date.now(),
    error: null,
  };
}

/**
 * 依次请求 npmmirror -> npmjs 拉取最新版本元数据
 */
export async function fetchLatestUpdate({
  currentVersion,
  pkgName = UPDATE_PACKAGE_NAME,
  tag = UPDATE_TAG,
  registries = UPDATE_REGISTRIES,
  timeoutMs = 5000,
  fetchImpl = globalThis.fetch,
} = {}) {
  const errors = [];

  for (const base of registries) {
    const cleanBase = String(base).replace(/\/+$/, '');
    const url = `${cleanBase}/${pkgName}/${encodeURIComponent(tag)}`;
    const source = cleanBase.includes('npmmirror')
      ? 'npmmirror'
      : cleanBase.includes('npmjs.org')
      ? 'npmjs'
      : cleanBase;

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        errors.push(`${source}: HTTP ${res.status}`);
        continue;
      }
      const json = await res.json();
      return parseUpdateRegistryPayload(json, currentVersion, source);
    } catch (err) {
      errors.push(`${source}: ${err?.name === 'AbortError' ? '请求超时' : err?.message || String(err)}`);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return {
    ok: false,
    source: '',
    currentVersion: String(currentVersion || '').trim(),
    latestVersion: '',
    versionCode: 0,
    hasUpdate: false,
    force: false,
    publishedAt: '',
    changelog: '',
    sha256: '',
    downloads: [],
    extra: {},
    checkedAt: Date.now(),
    error: `检查更新失败（${errors.join('；') || '网络不可用'}）`,
  };
}
