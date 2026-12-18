import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHECKLIST_STEPS,
  GOOGLE_URLS,
  TARGET_REGIONS,
  buildAccountChooserUrl,
  buildAccountUrl,
  evaluateGoogleOneReadiness,
  looksLikeChinaRegion,
  matchesTargetRegion,
  parseAccountsFromHtml,
  parseListAccountsResponse,
  parsePrimaryAccountFromSlotHtml,
  reconcileOgsPairAccounts,
  resolveTargetRegion,
} from '../src/shared/constants.js';
import { generateAddress, listAvailableSubRegions } from '../src/shared/regions-data.js';
import {
  APPEAL_SCENARIOS,
  buildAiAppealPrompt,
  generateAppealReason,
} from '../src/shared/appeal-templates.js';
import { resetAccountScopedSteps } from '../src/shared/storage.js';
import {
  DEFAULT_TG_GROUP_URL,
  UPDATE_PACKAGE_NAME,
  compareSemver,
  fetchLatestUpdate,
  hasNewerUpdate,
  parseUpdateRegistryPayload,
  resolveTelegramGroupUrl,
  versionToCode,
} from '../src/shared/updater.js';

test('目标地区预设与离线地址生成器覆盖全部 10 大内置地区及自定义地区', () => {
  const builtinEntries = Object.entries(TARGET_REGIONS).filter(([code]) => code !== 'CUSTOM');
  assert.ok(builtinEntries.length >= 10, '应至少内置 10 个目标地区（含美/日/新/港/台/英/加/澳/德/韩）');
  for (const [code, region] of builtinEntries) {
    const subs = listAvailableSubRegions(code);
    assert.ok(subs.length > 0, `${code} 应至少有一个子地区地址池`);
    for (const sr of region.subRegions) {
      const addr = generateAddress(code, sr.code, () => 0.42);
      assert.equal(addr.countryCode, code);
      assert.equal(addr.subRegionCode, sr.code);
      assert.ok(addr.fullName.length > 3);
      assert.ok(addr.street1.length > 3);
      assert.ok(addr.city.length > 1);
      assert.ok(addr.postalCode.length >= 3);
      assert.ok(addr.formatted.includes(addr.postalCode));
    }
  }

  // 验证 CUSTOM 自定义地区全链路解析与默认地址模板生成
  const resolved = resolveTargetRegion({
    targetRegion: 'CUSTOM',
    customRegion: { nameZh: '爱尔兰', nameEn: 'Ireland', subRegionZh: 'Dublin', countryCode: 'ie' },
  });
  assert.equal(resolved.region.code, 'IE');
  assert.equal(resolved.region.nameZh, '爱尔兰');
  assert.equal(resolved.region.nameEn, 'Ireland');
  assert.equal(resolved.subRegion.nameEn, 'Dublin');
  const customAddr = generateAddress('CUSTOM', 'Dublin');
  assert.ok(customAddr.fullName.length > 3 && customAddr.street1.length > 3);
});

test('申诉文案生成器满足 500 字符限制且绝不含 VPN/代理 敏感词', () => {
  const forbidden = /\bvpn\b|virtual private network|proxy|代理|梯子|翻墙|科学上网/i;
  for (const sc of APPEAL_SCENARIOS) {
    for (const region of Object.values(TARGET_REGIONS)) {
      const sub = region.subRegions[0];
      const text = generateAppealReason({
        scenario: sc.id,
        regionNameEn: region.nameEn,
        subRegionNameEn: sub.nameEn,
        regionNameZh: region.nameZh,
        subRegionNameZh: sub.nameZh,
      });
      assert.ok(text.length >= 60 && text.length <= 500, `长度异常: ${text.length}`);
      assert.equal(forbidden.test(text), false, `文案不应包含敏感词: ${text}`);
    }
  }
});

test('地区匹配与防中国误判逻辑准确', () => {
  assert.equal(matchesTargetRegion('美国 (US)', 'US'), true);
  assert.equal(matchesTargetRegion('United States', 'US'), true);
  assert.equal(matchesTargetRegion('日本', 'JP'), true);
  assert.equal(matchesTargetRegion('新加坡', 'SG'), true);
  assert.equal(matchesTargetRegion('中国 (CN)', 'US'), false);

  assert.equal(looksLikeChinaRegion('中国 (CN)'), true);
  assert.equal(looksLikeChinaRegion('国家/地区版本：中国'), true);
  assert.equal(looksLikeChinaRegion('北京市海淀区上地十街10号'), true);
  assert.equal(looksLikeChinaRegion('CN¥148.00'), true);

  // 确保非中国大陆地区不会被误判为中国
  assert.equal(looksLikeChinaRegion('新加坡'), false);
  assert.equal(looksLikeChinaRegion('美国 (US)'), false);
  assert.equal(looksLikeChinaRegion('香港 (HK)'), false);
  assert.equal(looksLikeChinaRegion('Hong Kong'), false);
});

test('核心检查清单按最优顺序排列：条款关联地区压轴最后一步', () => {
  const ids = CHECKLIST_STEPS.map((s) => s.id);
  assert.deepEqual(ids, [
    'ip_check',
    'payments_profile',
    'play_region',
    'personal_info',
    'google_one',
    'terms_form',
  ]);
});

test('多账号 URL 路由绑定与 ListAccounts 响应解析准确', () => {
  const target = { mode: 'selected', email: 'dev.us@gmail.com', index: 2 };

  const payUrl = buildAccountUrl(GOOGLE_URLS.PAYMENTS_SETTINGS, target);
  assert.ok(payUrl.includes('/gp/w/u/2/home/settings'));
  assert.ok(payUrl.includes('authuser=dev.us%40gmail.com'));

  const myAccUrl = buildAccountUrl(GOOGLE_URLS.PERSONAL_INFO, target);
  assert.ok(myAccUrl.includes('/u/2/personal-info'));
  assert.ok(myAccUrl.includes('authuser=dev.us%40gmail.com'));

  const oneUrl = buildAccountUrl(GOOGLE_URLS.GOOGLE_ONE_AI, target);
  assert.ok(oneUrl.includes('/u/2/ai'));

  const playUrl = buildAccountUrl(GOOGLE_URLS.PLAY_SETTINGS, target);
  assert.ok(playUrl.includes('authuser=dev.us%40gmail.com'));

  const chooser = buildAccountChooserUrl('dev.us@gmail.com', payUrl);
  assert.ok(chooser.startsWith('https://accounts.google.com/AccountChooser?'));
  assert.ok(chooser.includes('Email=dev.us%40gmail.com'));

  // 解析 Google 官方 ListAccounts 响应
  const raw = `)]}'\n["gaia.l.a.r",[["gaia.l.a",1,"Main CN","cn.user@gmail.com","https://lh3.googleusercontent.com/a",null,null,0,1],["gaia.l.a",1,"US Dev","dev.us@gmail.com","https://lh3.googleusercontent.com/b",null,null,0,0]]]`;
  const accounts = parseListAccountsResponse(raw);
  assert.equal(accounts.length, 2);
  assert.equal(accounts[0].index, 0);
  assert.equal(accounts[0].email, 'cn.user@gmail.com');
  assert.equal(accounts[1].index, 1);
  assert.equal(accounts[1].email, 'dev.us@gmail.com');
});

test('回归：OGS Widget 与 AccountChooser HTML 账号解析器覆盖多种真实结构', () => {
  // 1. OGS / AF_initDataCallback 元组结构
  const ogsHtml = `
    <script>AF_initDataCallback({data:[[["Alice Chen","alice.cn@gmail.com","https://lh3.googleusercontent.com/a/1"],["Bob Dev","bob.us@gmail.com","https://lh3.googleusercontent.com/a/2"]]]});</script>
  `;
  const ogsAccounts = parseAccountsFromHtml(ogsHtml);
  assert.equal(ogsAccounts.length, 2);
  assert.equal(ogsAccounts[0].email, 'alice.cn@gmail.com');
  assert.equal(ogsAccounts[0].name, 'Alice Chen');
  assert.equal(ogsAccounts[1].email, 'bob.us@gmail.com');
  assert.equal(ogsAccounts[1].name, 'Bob Dev');

  // 2. AccountChooser data-identifier 结构（含转义 @）
  const chooserHtml = `
    <div data-identifier="first.user\\u0040gmail.com"></div>
    <div data-email="second.user@company.io"></div>
  `;
  const chooserAccounts = parseAccountsFromHtml(chooserHtml);
  assert.equal(chooserAccounts.length, 2);
  assert.equal(chooserAccounts[0].email, 'first.user@gmail.com');
  assert.equal(chooserAccounts[1].email, 'second.user@company.io');

  // 3. Google 账号 aria-label 结构
  const ariaHtml = `<a aria-label="Google 账号：Antigravity Test (agy.test@gmail.com)"></a>`;
  const ariaAccounts = parseAccountsFromHtml(ariaHtml);
  assert.equal(ariaAccounts.length, 1);
  assert.equal(ariaAccounts[0].email, 'agy.test@gmail.com');
  assert.equal(ariaAccounts[0].name, 'Antigravity Test');
});

test('回归：逐槽位主账号解析准确还原 u/0 与 u/1，且无显式索引的 HTML 不再瞎标 u/0', () => {
  const slot0Html = `<a aria-label="Google 账号：Main CN (main.cn@gmail.com)"></a>`;
  const slot1Html = `<a aria-label="Google 账号：Ultra US (ultra.us@gmail.com), Google One 会员"></a>`;

  const acc0 = parsePrimaryAccountFromSlotHtml(slot0Html, 0);
  const acc1 = parsePrimaryAccountFromSlotHtml(slot1Html, 1);
  assert.equal(acc0.index, 0);
  assert.equal(acc0.email, 'main.cn@gmail.com');
  assert.equal(acc0.indexVerified, true);
  assert.equal(acc1.index, 1);
  assert.equal(acc1.email, 'ultra.us@gmail.com');
  assert.equal(acc1.indexVerified, true);

  // 无明确 /u/N 的 HTML 片段绝不能瞎标 index=0
  const unindexed = parseAccountsFromHtml(`<div data-identifier="unknown.slot@gmail.com"></div>`);
  assert.equal(unindexed.length, 1);
  assert.equal(unindexed[0].index, null);
  assert.equal(unindexed[0].indexVerified, false);

  // 有明确 /u/1/ 映射的 HTML 片段才赋 index=1
  const indexed = parseAccountsFromHtml(`<a href="https://myaccount.google.com/u/1/personal-info" data-email="second@gmail.com"></a>`);
  assert.equal(indexed.length, 1);
  assert.equal(indexed[0].index, 1);
});

test('回归（4 账号防吞 u/0）：WIZ_global_data["oPEP7c"] 精确锁定当前槽位，无视页面中其他账号三元组', () => {
  // 模拟 u/0 页面里同时包含 WIZ_global_data["oPEP7c"] (真正的 u/0) 以及其他 3 个账号的 lh3 头像三元组
  const mockU0Html = `
    <script>window.WIZ_global_data = {"S06Grb":"1001","oPEP7c":"real.u0@gmail.com","cfb2h":"prod"};</script>
    <script>AF_initDataCallback({data:[["User One","real.u1@gmail.com","https://lh3.googleusercontent.com/a/1"],["User Two","real.u2@gmail.com","https://lh3.googleusercontent.com/a/2"],["User Three","real.u3@gmail.com","https://lh3.googleusercontent.com/a/3"]]});</script>
  `;
  const u0 = parsePrimaryAccountFromSlotHtml(mockU0Html, 0);
  assert.equal(u0.index, 0);
  assert.equal(u0.email, 'real.u0@gmail.com');
  assert.equal(u0.indexVerified, true);
});

test('回归（OGS 双页对称差）：4 账号完美还原 u/0 及 u/1~u/3，一个不漏', () => {
  // ogs/u/0 的“其他账号列表”只包含 u/1, u/2, u/3
  const ogs0Html = `<script>AF_initDataCallback({data:[["Acc1","acc1@gmail.com","https://lh3.googleusercontent.com/1"],["Acc2","acc2@gmail.com","https://lh3.googleusercontent.com/2"],["Acc3","acc3@gmail.com","https://lh3.googleusercontent.com/3"]]});</script>`;
  // ogs/u/1 的“其他账号列表”只包含 u/0 (primary.u0), u/2, u/3
  const ogs1Html = `<script>AF_initDataCallback({data:[["Primary U0","primary.u0@gmail.com","https://lh3.googleusercontent.com/0"],["Acc2","acc2@gmail.com","https://lh3.googleusercontent.com/2"],["Acc3","acc3@gmail.com","https://lh3.googleusercontent.com/3"]]});</script>`;

  const l0 = parseAccountsFromHtml(ogs0Html);
  const l1 = parseAccountsFromHtml(ogs1Html);
  const full = reconcileOgsPairAccounts(l0, l1);

  assert.equal(full.length, 4);
  assert.deepEqual(
    full.map((a) => [a.index, a.email]),
    [
      [0, 'primary.u0@gmail.com'],
      [1, 'acc1@gmail.com'],
      [2, 'acc2@gmail.com'],
      [3, 'acc3@gmail.com'],
    ]
  );
});

test('综合判断 Google One 购买资格：条款非中国即具备资格，精准区分家庭组/中国/中国IP', () => {
  // 1. 尚未体检
  const idleRes = evaluateGoogleOneReadiness({ steps: { terms_form: { status: 'idle', detectedRegion: null } } });
  assert.equal(idleRes.level, 'idle');
  assert.equal(idleRes.canBuyNow, false);

  // 2. 条款仍是中国 -> 不可购买
  const cnRes = evaluateGoogleOneReadiness({ steps: { terms_form: { status: 'error', detectedRegion: '中国' } } });
  assert.equal(cnRes.level, 'error');
  assert.equal(cnRes.canBuyNow, false);

  // 3. 条款是新加坡（非中国）+ 非中国 IP -> 可购买
  const sgRes = evaluateGoogleOneReadiness({
    steps: {
      ip_check: { status: 'ok' },
      payments_profile: { status: 'ok', detectedRegion: '美国 (US)' },
      terms_form: { status: 'warn', detectedRegion: '新加坡' },
    },
  });
  assert.equal(sgRes.level, 'ok');
  assert.equal(sgRes.canBuyNow, true);

  // 4. 条款非中国但已在家庭组 -> 无需重复购买
  const famRes = evaluateGoogleOneReadiness({
    steps: {
      terms_form: { status: 'ok', detectedRegion: '美国 - 加利福尼亚州' },
      google_one: { status: 'ok', detectedRegion: 'Google One 家庭组成员' },
    },
  });
  assert.equal(famRes.level, 'ok');
  assert.equal(famRes.canBuyNow, false);
  assert.ok(famRes.badge.includes('家庭组'));

  // 5. 条款非中国但当前出口是中国 IP -> 提醒切节点
  const cnIpRes = evaluateGoogleOneReadiness({
    ipInfo: { countryCode: 'CN' },
    steps: {
      ip_check: { status: 'error' },
      terms_form: { status: 'ok', detectedRegion: '美国' },
    },
  });
  assert.equal(cnIpRes.level, 'warn');
});

test('切换账号重置 1.1~1.5 历史记录但保留 0. 出口 IP 检测结果', () => {
  const prev = {
    ip_check: { id: 'ip_check', status: 'ok', detectedRegion: 'United States (US)' },
    payments_profile: { id: 'payments_profile', status: 'ok', detectedRegion: '美国 (US)' },
    terms_form: { id: 'terms_form', status: 'error', detectedRegion: '中国' },
  };
  const next = resetAccountScopedSteps(prev);
  assert.equal(next.ip_check.status, 'ok');
  assert.equal(next.payments_profile.status, 'idle');
  assert.equal(next.payments_profile.detectedRegion, null);
  assert.equal(next.terms_form.status, 'idle');
});

test('多角色 AI 申诉 Prompt 提示词包含目标地区、角色身份与禁止提及 VPN 约束', () => {
  const devPrompt = buildAiAppealPrompt({
    scenario: 'developer',
    regionNameZh: '美国',
    regionNameEn: 'United States',
    subRegionNameZh: '俄勒冈州',
    subRegionNameEn: 'Oregon',
  });
  assert.ok(devPrompt.includes('软件开发者'));
  assert.ok(devPrompt.includes('俄勒冈州'));
  assert.ok(devPrompt.includes('500'));
  assert.ok(devPrompt.includes('绝对禁止出现 VPN'));

  const eduPrompt = buildAiAppealPrompt({
    scenario: 'educator',
    regionNameZh: '香港',
    regionNameEn: 'Hong Kong',
    subRegionNameZh: '香港岛',
    subRegionNameEn: 'Hong Kong Island',
  });
  assert.ok(eduPrompt.includes('教育工作者'));
  assert.ok(eduPrompt.includes('香港'));
});

test('Google 搜索留痕优先使用数字 authuser，提交后提醒保持节点 VPN', () => {
  const searchBound = buildAccountUrl(GOOGLE_URLS.GOOGLE_SEARCH_WARMUP, { email: 'demo@gmail.com', index: 2 });
  assert.ok(searchBound.includes('authuser=2'));

  const submittedReadiness = evaluateGoogleOneReadiness({
    steps: {
      terms_form: {
        status: 'ok',
        detectedRegion: '已申请 -> 日本',
        vpnKeepRegion: '日本',
      },
    },
  });
  assert.equal(submittedReadiness.level, 'warn');
  assert.ok(
    submittedReadiness.message.includes('审核期间') &&
      submittedReadiness.message.includes('日本') &&
      submittedReadiness.message.includes('VPN')
  );
  assert.ok(!submittedReadiness.message.includes('后续每次使用'));
});

test('npm-app-updater：版本比较、npmmirror 失败自动回退 npmjs 与多线路下载安全解析', async () => {
  assert.equal(UPDATE_PACKAGE_NAME, '@fjjzy/google-region-switcher-update');
  assert.equal(compareSemver('1.5.0', '1.4.5'), 1);
  assert.equal(compareSemver('1.5.0', '1.5.0'), 0);
  assert.equal(versionToCode('1.5.0'), 10500);
  assert.equal(hasNewerUpdate('1.5.0', '1.5.1', 10501), true);
  assert.equal(hasNewerUpdate('1.5.0', '1.5.0', 10500), false);
  assert.equal(hasNewerUpdate('1.5.0', '1.6.0', 0), true);

  const parsed = parseUpdateRegistryPayload(
    {
      version: '1.6.0',
      appUpdate: {
        schemaVersion: 1,
        versionCode: 10600,
        force: true,
        changelog: '1. 新增特性',
        sha256: 'abc123',
        downloads: [
          { type: 'pan', label: '蓝奏云', url: 'https://example.lanzou.com/abc', code: '8888', note: '免登录' },
          { type: 'direct', label: '主站直链', url: 'https://cdn.example.com/v1.6.0.zip' },
          { type: 'unknown', label: '未知类型', url: 'https://example.com/release' },
          { type: 'page', label: '恶意协议拦截', url: 'javascript:alert(1)' },
        ],
      },
    },
    '1.5.0',
    'npmmirror'
  );
  assert.equal(parsed.hasUpdate, true);
  assert.equal(parsed.force, true);
  assert.equal(parsed.downloads.length, 3, '应过滤非法 javascript: 链接并保留 3 个合法下载项');
  assert.equal(parsed.downloads[0].code, '8888');
  assert.equal(parsed.downloads[1].sha256, 'abc123', 'direct 未单独设 sha256 时应继承顶层 sha256');
  assert.equal(parsed.downloads[2].type, 'page', '未知类型应安全降级为 page');

  const calledUrls = [];
  const mockFetch = async (url) => {
    calledUrls.push(url);
    if (url.includes('npmmirror')) {
      return { ok: false, status: 502 };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          version: '1.5.1',
          appUpdate: { schemaVersion: 1, versionCode: 10501, changelog: '修复若干细节', downloads: [] },
        };
      },
    };
  };
  const fetched = await fetchLatestUpdate({ currentVersion: '1.5.0', fetchImpl: mockFetch });
  assert.equal(fetched.ok, true);
  assert.equal(fetched.source, 'npmjs');
  assert.equal(fetched.hasUpdate, true);
  assert.equal(fetched.latestVersion, '1.5.1');
  assert.equal(calledUrls.length, 2);
  assert.equal(resolveTelegramGroupUrl({}), DEFAULT_TG_GROUP_URL);
  assert.equal(resolveTelegramGroupUrl({ extra: { tgUrl: 'https://t.me/custom_group' } }), 'https://t.me/custom_group');
  assert.equal(resolveTelegramGroupUrl({ extra: { tgUrl: 'javascript:alert(1)' } }), DEFAULT_TG_GROUP_URL);
});
