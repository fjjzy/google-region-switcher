import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');

/**
 * 轻量浏览器环境沙箱，用于离线测试各 Google 站点 Content Handler 核心解析与填表逻辑
 */
function createMockBrowserContext({ href, bodyText = '', elements = [], isSubFrame = false }) {
  class FakeElement {
    constructor(spec) {
      this.tagName = (spec.tagName || 'DIV').toUpperCase();
      this.innerText = spec.text || '';
      this.textContent = spec.text || '';
      this.value = spec.value || '';
      this.checked = Boolean(spec.checked);
      this.disabled = Boolean(spec.disabled);
      this.readOnly = Boolean(spec.readOnly);
      this.options = spec.options || [];
      this.attrs = { ...(spec.attrs || {}) };
      this.style = {};
      this.parentElement = spec.parentElement || null;
      this.children = spec.children || [];
      this.events = [];
      this.clicked = false;
      this._onClick = spec.onClick || null;
    }
    getAttribute(k) {
      return this.attrs[k] ?? null;
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
    }
    getBoundingClientRect() {
      return { left: 10, top: 10, width: 120, height: 32 };
    }
    scrollIntoView() {}
    focus() {}
    closest() {
      return this.parentElement;
    }
    querySelector() {
      return null;
    }
    querySelectorAll() {
      return [];
    }
    dispatchEvent(evt) {
      this.events.push(evt.type);
    }
    click() {
      this.clicked = true;
      if (this.tagName === 'INPUT' && this.attrs.type === 'checkbox') {
        this.checked = !this.checked;
      }
      if (this.attrs.role === 'checkbox') {
        this.attrs['aria-checked'] = this.attrs['aria-checked'] === 'true' ? 'false' : 'true';
      }
      if (this._onClick) this._onClick(this);
    }
  }

  const fakeEls = elements.map((e) => new FakeElement(e));
  for (let i = 0; i < elements.length; i++) {
    if (elements[i].parentIndex !== undefined) {
      fakeEls[i].parentElement = fakeEls[elements[i].parentIndex];
    }
  }

  const matchSelector = (el, sel) => {
    const parts = sel.split(',').map((s) => s.trim());
    return parts.some((part) => {
      if (part === '*') return true;
      if (part === 'select') return el.tagName === 'SELECT';
      if (part === 'textarea') return el.tagName === 'TEXTAREA';
      if (part === 'button') return el.tagName === 'BUTTON';
      if (part === 'a') return el.tagName === 'A';
      if (part === 'div') return el.tagName === 'DIV';
      if (part === 'span') return el.tagName === 'SPAN';
      if (part === 'label') return el.tagName === 'LABEL';
      if (part === 'input[type="checkbox"]') return el.tagName === 'INPUT' && el.attrs.type === 'checkbox';
      if (part === 'input[type="submit"]') return el.tagName === 'INPUT' && el.attrs.type === 'submit';
      if (part.startsWith('#')) return el.attrs.id === part.slice(1);
      if (part === 'input[maxlength="500"]' || part === 'input[type="text"][maxlength="500"]') {
        return el.tagName === 'INPUT' && el.attrs.maxlength === '500';
      }
      if (part === '[role="checkbox"]') return el.attrs.role === 'checkbox';
      if (part === '[role="button"]') return el.attrs.role === 'button';
      if (part === '[role="combobox"]') return el.attrs.role === 'combobox';
      if (part === '[role="listbox"]') return el.attrs.role === 'listbox';
      if (part === '[aria-haspopup="listbox"]') return el.attrs['aria-haspopup'] === 'listbox';
      if (part === 'a[href*="/address/"]') return el.tagName === 'A' && String(el.attrs.href || '').includes('/address/');
      const attrSub = part.match(/^([a-z]*)?\[([^\]=*]+)\*="([^"]+)"\]$/i);
      if (attrSub) {
        const [, tag, attrName, subVal] = attrSub;
        if (tag && el.tagName !== tag.toUpperCase()) return false;
        return String(el.attrs[attrName] || '').includes(subVal);
      }
      return false;
    });
  };

  const doc = {
    body: { innerText: bodyText, click() {} },
    documentElement: { appendChild() {} },
    getElementById: (id) => fakeEls.find((el) => el.attrs.id === id) || null,
    querySelector: (sel) => fakeEls.find((el) => matchSelector(el, sel)) || null,
    querySelectorAll: (sel) => fakeEls.filter((el) => matchSelector(el, sel)),
    createElement: (tag) => new FakeElement({ tagName: tag }),
  };

  const sandbox = {
    Element: FakeElement,
    document: doc,
    location: { href },
    getComputedStyle: (el) => ({
      display: 'block',
      visibility: 'visible',
      opacity: el?.style?.opacity ?? '1',
    }),
    Event: class Event { constructor(type) { this.type = type; } },
    MouseEvent: class MouseEvent { constructor(type) { this.type = type; } },
    PointerEvent: class PointerEvent { constructor(type) { this.type = type; } },
    HTMLInputElement: { prototype: {} },
    HTMLTextAreaElement: { prototype: {} },
    setTimeout,
    clearTimeout,
    console,
  };
  sandbox.window = sandbox;
  sandbox.top = isSubFrame ? {} : sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  for (const rel of [
    'src/content/dom-utils.js',
    'src/content/handlers/terms.js',
    'src/content/handlers/google-one.js',
    'src/content/handlers/payments.js',
    'src/content/handlers/play.js',
  ]) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }

  return { ctx, fakeEls, doc };
}

test('1.3 条款页能够准确识别「中国」标红以及「美国/新加坡」达标状态', async () => {
  const cnCase = createMockBrowserContext({
    href: 'https://policies.google.cn/terms',
    bodyText: '生效日期：2026年7月30日\n国家/地区版本：中国\n归档版本',
  });
  const cnRes = await cnCase.ctx.GRS_HANDLERS.terms.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states'] },
  });
  assert.equal(cnRes.handled, true);
  assert.equal(cnRes.status, 'error');
  assert.equal(cnRes.detectedRegion, '中国');

  const usCase = createMockBrowserContext({
    href: 'https://policies.google.com/terms',
    bodyText: 'Country version: United States',
  });
  const usRes = await usCase.ctx.GRS_HANDLERS.terms.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states'] },
  });
  assert.equal(usRes.status, 'ok');
});

test('1.3 账号关联地区变更表单自动选美国+俄勒冈州、取消VPN勾选、勾其他原因并提交', async () => {
  const { ctx, fakeEls, doc } = createMockBrowserContext({
    href: 'https://policies.google.com/country-association-form',
    bodyText: '若要更改账号关联地区，请在下方选择最符合您情况的选项。',
    elements: [
      {
        tagName: 'select',
        attrs: { 'aria-label': '选择地区' },
        options: [
          { value: '', text: '选择地区' },
          { value: 'US', text: '美国' },
          { value: 'JP', text: '日本' },
        ],
      },
      {
        tagName: 'select',
        attrs: { 'aria-label': '选择子地区' },
        options: [
          { value: '', text: '选择子地区' },
          { value: 'OR', text: '俄勒冈州' },
          { value: 'CA', text: '加利福尼亚州' },
        ],
      },
      {
        tagName: 'input',
        attrs: { type: 'checkbox', 'aria-label': '我经常使用虚拟专用网 (VPN)' },
        checked: true, // 故意预勾选，验证处理器会主动取消勾选！
      },
      {
        tagName: 'input',
        attrs: { type: 'checkbox', 'aria-label': '其他原因' },
        checked: false,
      },
      {
        tagName: 'textarea',
        attrs: { placeholder: '我请你们进行这项变更是因为...' },
      },
      {
        tagName: 'button',
        text: '提交',
        onClick() {
          doc.body.innerText = '感谢您提交请求，我们会在审核后通过电子邮件通知您。';
        },
      },
    ],
  });

  const reason = 'I am a software engineer using Google developer tools and would like to update my region to Oregon, United States.';
  const res = await ctx.GRS_HANDLERS.terms.handle({
    mode: 'switch',
    runMode: 'auto',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states'] },
    targetSubRegion: { code: 'OR', nameZh: '俄勒冈州', nameEn: 'Oregon' },
    appealReason: reason,
  });

  assert.equal(fakeEls[0].value, 'US', '应选中美国');
  assert.equal(fakeEls[1].value, 'OR', '应选中免税州俄勒冈州');
  assert.equal(fakeEls[2].checked, false, '必须确保 VPN 复选框未被勾选');
  assert.equal(fakeEls[3].checked, true, '必须勾选「其他原因」');
  assert.equal(fakeEls[4].value, reason, '必须完整填入申诉理由');
  assert.equal(fakeEls[5].clicked, true, '全自动模式下应点击提交按钮');
  assert.equal(res.status, 'ok');
});

test('1.5 Google One AI 页面币种检测正确识别美元与人民币', async () => {
  const usdCase = createMockBrowserContext({
    href: 'https://one.google.com/ai',
    bodyText: 'Google AI Pro US$19.99 /月 订阅 Google AI Pro',
  });
  const usdRes = await usdCase.ctx.GRS_HANDLERS.googleOne.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', currencyCodes: ['USD', 'US$'] },
  });
  assert.equal(usdRes.status, 'ok');
  assert.ok(usdRes.detectedRegion.includes('US$19.99'));

  const cnyCase = createMockBrowserContext({
    href: 'https://one.google.com/ai',
    bodyText: 'Google AI Pro CN¥148.00 /月',
  });
  const cnyRes = await cnyCase.ctx.GRS_HANDLERS.googleOne.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', currencyCodes: ['USD', 'US$'] },
  });
  assert.equal(cnyRes.status, 'error');
});

test('多账号页面强校验守卫：匹配放行、不一致触发切号、复核仍不一致硬拦截', async () => {
  const { ctx } = createMockBrowserContext({
    href: 'https://payments.google.com/gp/w/u/0/home/settings',
    bodyText: '支付资料',
    elements: [
      {
        tagName: 'a',
        attrs: {
          'aria-label': 'Google 账号：Main CN (cn.user@gmail.com)',
          href: 'https://accounts.google.com/SignOutOptions',
        },
      },
    ],
  });

  const detected = ctx.GRS_DOM.detectCurrentPageAccount();
  assert.equal(detected.email, 'cn.user@gmail.com');
  assert.equal(detected.authIndex, 0);

  // 1. 目标账号一致 -> 直接放行
  const pass = await ctx.GRS_DOM.ensureTargetAccount({ email: 'cn.user@gmail.com', index: 0 }, true);
  assert.equal(pass.ok, true);

  // 2. 目标账号不一致且允许切号 -> 返回 accountSwitchNeeded 走 AccountChooser
  const needSwitch = await ctx.GRS_DOM.ensureTargetAccount({ email: 'dev.us@gmail.com', index: 1 }, true);
  assert.equal(needSwitch.ok, false);
  assert.equal(needSwitch.accountSwitchNeeded, true);

  // 3. 切号复核后仍不一致 -> 强制硬拦截防改错号
  const hardStop = await ctx.GRS_DOM.ensureTargetAccount({ email: 'dev.us@gmail.com', index: 1 }, false);
  assert.equal(hardStop.ok, false);
  assert.equal(hardStop.accountMismatchHardStop, true);
});

test('回归：隐形 accounts.google.com 子 iframe 绝不误报为身份验证界面', () => {
  const { ctx } = createMockBrowserContext({
    href: 'https://accounts.google.com/RotateCookiesPage?origin=https://payments.google.com',
    bodyText: '',
    isSubFrame: true,
  });
  assert.equal(ctx.GRS_DOM.detectAuthRequired(), null);
});

test('回归：payments.google.com 设置页多层 DOM 精准提取「美国 (US)」与「中国 (CN)」', async () => {
  const usPay = createMockBrowserContext({
    href: 'https://payments.google.com/payments/u/0/embedded/settings',
    bodyText: '设置\n支付资料\n支付资料 ID\n1234-5678-9012\n国家/地区\n美国 (US)\n编辑\n账号类型\n个人',
  });
  const usRes = await usPay.ctx.GRS_HANDLERS.payments.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states', 'us'] },
  });
  assert.equal(usRes.handled, true);
  assert.equal(usRes.status, 'ok');
  assert.equal(usRes.detectedRegion, '美国 (US)');

  const cnPay = createMockBrowserContext({
    href: 'https://payments.google.com/gp/w/home/settings',
    bodyText: '设置\n支付资料\n国家/地区\n中国 (CN)\n账号类型\n个人',
  });
  const cnRes = await cnPay.ctx.GRS_HANDLERS.payments.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states', 'us'] },
  });
  assert.equal(cnRes.handled, true);
  assert.equal(cnRes.status, 'error');
  assert.equal(cnRes.detectedRegion, '中国 (CN)');
});

test('回归：1.3 条款体检直查 country-association-form 准确识别中国/美国并避免重复提交', async () => {
  const cnForm = createMockBrowserContext({
    href: 'https://policies.google.com/country-association-form',
    bodyText: '您的 Google 账号目前与以下国家/地区相关联：中国。\n若要更改账号关联地区，请在下方选择最符合您情况的选项。',
  });
  const cnRes = await cnForm.ctx.GRS_HANDLERS.terms.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states'] },
  });
  assert.equal(cnRes.status, 'error');
  assert.equal(cnRes.detectedRegion, '中国');

  const usForm = createMockBrowserContext({
    href: 'https://policies.google.com/country-association-form',
    bodyText: 'Your Google Account is currently associated with: United States.\nIf you want to change your country association...',
  });
  const usRes = await usForm.ctx.GRS_HANDLERS.terms.handle({
    mode: 'switch',
    runMode: 'auto',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states'] },
  });
  assert.equal(usRes.status, 'ok');
  assert.equal(usRes.detectedRegion, 'United States');
});

test('回归（线上真实原文）：country-association-form 精准提取「美国 - 加利福尼亚州」，绝不误抓「某个地区」', async () => {
  const realOnlineText = [
    '隐私权和条款',
    '账号关联地区更改请求',
    '您目前登录的账号为 demo.us@gmail.com。如果您想更改其他账号关联的地区，请切换账号。',
    '根据 Google 的《服务条款》，您的账号关联地区为：',
    '美国 - 加利福尼亚州',
    '我们会将您的 Google 账号与某个地区关联，以便更好地为您提供服务。',
    '若要更改账号关联地区，请在下方选择最符合您情况的选项。',
  ].join('\n');

  const { ctx } = createMockBrowserContext({
    href: 'https://policies.google.com/country-association-form?client_theme=dark',
    bodyText: realOnlineText,
  });

  // 同时验证正文登录邮箱提取
  const acct = ctx.GRS_DOM.detectCurrentPageAccount();
  assert.equal(acct.email, 'demo.us@gmail.com');

  const res = await ctx.GRS_HANDLERS.terms.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states'] },
  });
  assert.equal(res.status, 'ok');
  assert.equal(res.detectedRegion, '美国 - 加利福尼亚州');
});

test('回归（线上真实原文）：one.google.com/ai 家庭组成员识别为已达标', async () => {
  const { ctx } = createMockBrowserContext({
    href: 'https://one.google.com/ai?g1_landing_page=75&otzr=1',
    bodyText: 'One\n与您的方案管理员联系\n您的 Google One 会员由方案管理员 *** 管理。\n请联系方案管理员来更新方案。',
  });
  const res = await ctx.GRS_HANDLERS.googleOne.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', currencyCodes: ['USD', 'US$'] },
  });
  assert.equal(res.status, 'ok');
  assert.equal(res.detectedRegion, 'Google One 家庭组成员');
});

test('回归：Play 商店地区支持「国家/地区和个人资料」区块及页脚地区兜底识别', async () => {
  const footerCase = createMockBrowserContext({
    href: 'https://play.google.com/settings',
    bodyText: '设置\n电子邮件接收设置\n验证偏好设置\n服务条款 隐私权 美国 (中文)',
  });
  const res = await footerCase.ctx.GRS_HANDLERS.play.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states'] },
  });
  assert.equal(res.status, 'ok');
  assert.equal(res.detectedRegion, '美国');
});

test('回归：Material opacity:0 复选框可穿透勾选「其他原因」，且未填理由/未见成功反馈绝不谎报提交成功', async () => {
  // 1. 模拟原生 <input type="checkbox"> 为 opacity:0（真实 Google Material 3 行为），外层 div[data-reason="1"] 可见
  const { ctx, fakeEls } = createMockBrowserContext({
    href: 'https://policies.google.com/country-association-form',
    bodyText: '若要更改账号关联地区，请在下方选择最符合您情况的选项。',
    elements: [
      {
        tagName: 'select',
        attrs: { 'aria-label': '选择地区' },
        options: [
          { value: '', text: '选择地区' },
          { value: 'JP', text: '日本' },
        ],
      },
      {
        tagName: 'div',
        text: '其他原因',
        attrs: { 'data-reason': '1', jsname: 'i1UFAf' },
      },
      {
        tagName: 'input',
        attrs: { type: 'checkbox', 'aria-label': '其他原因' },
        checked: false,
        parentIndex: 1,
      },
      {
        tagName: 'textarea',
        attrs: { placeholder: '我请你们进行这项变更是因为...' },
      },
      {
        tagName: 'button',
        text: '提交',
        attrs: { jsname: 'M2UYVd' },
        // 故意不改变页面文案，模拟提交失败仍停在表单页
      },
    ],
  });
  fakeEls[2].style.opacity = '0'; // 原生 Material checkbox 为透明
  fakeEls[1].querySelector = (sel) => (sel.includes('checkbox') ? fakeEls[2] : null);

  // 1a. 若理由为空 -> 必须拦截绝不点击提交！
  const emptyReasonRes = await ctx.GRS_HANDLERS.terms.handle({
    mode: 'switch',
    runMode: 'auto',
    targetRegion: { code: 'JP', nameZh: '日本', nameEn: 'Japan', aliases: ['日本', 'japan'] },
    appealReason: '',
  });
  assert.equal(fakeEls[2].checked, true, '即使 input opacity:0 也必须成功勾选「其他原因」');
  assert.equal(fakeEls[4].clicked, false, '理由为空时绝不可点击提交');
  assert.equal(emptyReasonRes.status, 'error');
  assert.equal(emptyReasonRes.pauseForUser, true);

  // 1b. 有理由但点提交后页面未出现成功提示（表单仍在）-> 绝不谎报「已点击提交」，必须诚实报 error 并暂停！
  const failSubmitRes = await ctx.GRS_HANDLERS.terms.handle({
    mode: 'switch',
    runMode: 'auto',
    targetRegion: { code: 'JP', nameZh: '日本', nameEn: 'Japan', aliases: ['日本', 'japan'] },
    appealReason: 'I am a developer working with Google Cloud and AI tools in Japan and would like to update my region.',
  });
  assert.equal(fakeEls[4].clicked, true);
  assert.equal(failSubmitRes.status, 'error');
  assert.equal(failSubmitRes.pauseForUser, true);
});

test('回归：payments.google.com 无付款方式/空白引导页识别为「尚未添加付款方式」而非脚本错误', async () => {
  const noMethodCase = createMockBrowserContext({
    href: 'https://payments.google.com/gp/w/home/settings',
    bodyText: 'Google 钱包中的支付方式\n尚未添加付款方式？\n提供付款方式，即可享受 Google 产品和服务。\n添加支付方式',
  });
  const res = await noMethodCase.ctx.GRS_HANDLERS.payments.handle({
    mode: 'inspect',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states'] },
  });
  assert.equal(res.handled, true);
  assert.equal(res.status, 'warn');
  assert.equal(res.detectedRegion, '需添加支付方式');
});

test('回归：payments.google.com /home/signup 需添加支付方式页在 switch 模式下绝不暴露 __NONE__ 且不阻塞后续条款更改', async () => {
  const signupCase = createMockBrowserContext({
    href: 'https://payments.google.com/gp/w/u/1/home/signup?sctid=8904577733848552',
    bodyText: 'Google 支付中心\n添加支付方式即可开始使用',
  });
  const res = await signupCase.ctx.GRS_HANDLERS.payments.handle({
    mode: 'switch',
    runMode: 'auto',
    targetRegion: { code: 'US', nameZh: '美国', nameEn: 'United States', aliases: ['美国', 'united states'] },
  });
  assert.equal(res.handled, true);
  assert.equal(res.status, 'warn');
  assert.equal(res.detectedRegion, '需添加支付方式');
  assert.ok(!res.pauseForUser, '未添加支付方式不应阻塞后续步骤及更改条款地区');
  assert.ok(!res.detail.includes('__NONE__'), '严禁向用户展示内部占位符 __NONE__');
  assert.ok(res.detail.includes('不阻塞'));
});

test('回归（线上真实 DOM 实测）：「其他原因」动态挂载单行 input#user-freeform-text 正确填写并附带保持 VPN 提醒', async () => {
  const { ctx, fakeEls, doc } = createMockBrowserContext({
    href: 'https://policies.google.com/country-association-form',
    bodyText: '若要更改账号关联地区，请在下方选择最符合您情况的选项。',
    elements: [
      {
        tagName: 'select',
        attrs: { 'aria-label': '选择地区' },
        options: [
          { value: '', text: '选择地区' },
          { value: 'JP', text: '日本' },
        ],
      },
      {
        tagName: 'select',
        attrs: { 'aria-label': '更改语言' }, // 模拟页脚语言下拉框，必须被排除！
        options: [
          { value: 'zh-CN', text: '中文' },
          { value: 'en', text: 'English' },
        ],
      },
      {
        tagName: 'input',
        attrs: { id: 'reason-vpn', type: 'checkbox' },
        checked: true,
      },
      {
        tagName: 'input',
        attrs: { id: 'reason-none-applicable', type: 'checkbox' },
        checked: false,
      },
      {
        tagName: 'input',
        attrs: {
          id: 'user-freeform-text',
          type: 'text',
          jsname: 'YPqjbf',
          maxlength: '500',
          placeholder: '我请你们进行这项变更是因为…',
        },
      },
      {
        tagName: 'button',
        text: '提交',
        attrs: { jsname: 'M2UYVd' },
        onClick() {
          doc.body.innerText = '感谢您提交请求，我们会在审核后通过电子邮件通知您。';
        },
      },
    ],
  });
  fakeEls[3].style.opacity = '0';

  const multilineReason = 'I am a software engineer collaborating with teams in Japan.\nPlease update my account region to Japan.';
  const res = await ctx.GRS_HANDLERS.terms.handle({
    mode: 'switch',
    runMode: 'auto',
    targetRegion: { code: 'JP', nameZh: '日本', nameEn: 'Japan', aliases: ['日本', 'japan'] },
    targetSubRegion: { code: 'TOKYO', nameZh: '东京都', nameEn: 'Tokyo' },
    appealReason: multilineReason,
  });

  assert.equal(fakeEls[0].value, 'JP', '应选中日本');
  assert.equal(fakeEls[1].value, '', '严禁误操作页脚语言下拉框');
  assert.equal(fakeEls[2].checked, false, '必须取消 #reason-vpn 勾选');
  assert.equal(fakeEls[3].checked, true, '必须勾选 #reason-none-applicable');
  assert.equal(
    fakeEls[4].value,
    'I am a software engineer collaborating with teams in Japan. Please update my account region to Japan.',
    '单行 input#user-freeform-text 应完整写入并压缩换行符'
  );
  assert.equal(fakeEls[5].clicked, true);
  assert.equal(res.status, 'ok');
  assert.equal(res.vpnKeepRegion, '日本');
  assert.ok(res.detail.includes('审核期间') && res.detail.includes('日本') && res.detail.includes('VPN'));
  assert.ok(!res.detail.includes('后续每次使用'));
});
