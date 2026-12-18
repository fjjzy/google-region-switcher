/**
 * Google 账号关联地区变更申诉文案生成器
 * 注意：严格遵守 500 字符以内，自然、真实、不提及 VPN/代理，支持多场景随机组合与中英文切换。
 */

const SCENARIO_TEMPLATES = {
  developer: {
    id: 'developer',
    label: '开发者与技术活动',
    openings: [
      'I am a software engineer actively participating in Google developer ecosystems, open-source communities, and AI coding workflows.',
      'As an independent software developer, my daily work relies heavily on Google Cloud, Firebase, and modern Google developer tools.',
      'I work on cross-platform software development and regularly attend online Google developer sessions and technical previews.',
    ],
    middles: [
      'My current account region does not match the region where I collaborate with teammates and access developer documentation, Cloud services, and AI tooling.',
      'Several developer services, billing preferences, and preview programs I need for ongoing engineering projects require my Google account region to be aligned accurately.',
      'Having my account associated with {regionDesc} ensures consistent access to developer APIs, regional terms, and workspace tools I rely on daily.',
    ],
    closings: [
      'I kindly request updating my Google account region association to {regionDesc} so that my developer profile, payment settings, and services stay consistent. Thank you for your help!',
      'Please help update my account region association to {regionDesc} to match my current development environment and Google services usage. Much appreciated!',
    ],
  },
  educator: {
    id: 'educator',
    label: '教育与科研学习',
    openings: [
      'I am an educator and technical researcher focusing on computer science, AI-assisted programming, and cloud computing curricula.',
      'I work in higher education and technical training, frequently evaluating Google AI and developer platforms for teaching and research demos.',
    ],
    middles: [
      'To keep my course materials, Google Workspace tools, and AI developer features consistent with our international research collaboration, my account region needs to reflect {regionDesc}.',
      'My current region setting causes mismatches across Google services and prevents me from accessing standard regional resources used in our academic workshops.',
    ],
    closings: [
      'Could you please update my account region association to {regionDesc}? This will greatly help my ongoing teaching and research work. Thank you very much!',
      'I would sincerely appreciate your assistance in associating my Google account with {regionDesc}. Thank you for your time and support.',
    ],
  },
  relocation: {
    id: 'relocation',
    label: '长期协作与办公迁移',
    openings: [
      'I have recently transitioned my primary work and digital services setup to align with my team and projects in {regionDesc}.',
      'Over the past several months, my primary work collaboration, subscriptions, and Google services usage have been based around {regionDesc}.',
    ],
    middles: [
      'I have already updated my Google payments profile and account preferences accordingly, and I would like my Terms of Service region association to match as well.',
      'Keeping my Terms of Service region aligned with {regionDesc} avoids unexpected regional restrictions and billing inconsistencies across Google products.',
    ],
    closings: [
      'Thank you in advance for reviewing this request and updating my account region to {regionDesc}.',
      'I appreciate your help in updating my account association to {regionDesc} so everything stays accurate and up to date.',
    ],
  },
  zh_natural: {
    id: 'zh_natural',
    label: '中文自然表达（开发者）',
    openings: [
      '您好！我是一名软件开发者，日常开发与技术学习深度依赖 Google 生态及最新 AI 开发工具。',
      '您好，我长期从事软件工程与技术研究工作，日常项目协作及开发工具均基于 Google 平台开展。',
    ],
    middles: [
      '目前我的付款资料及常用服务均已切换至{regionZhDesc}，但账号的条款关联地区尚未同步，导致部分开发者工具、云服务与订阅功能无法正常使用。',
      '为了保证我的 Google 开发者账号、云端协作工具以及地区服务条款保持一致，我需要将账号关联地区更新为{regionZhDesc}。',
    ],
    closings: [
      '恳请审核并将我的账号关联地区更改为{regionZhDesc}，非常感谢您的支持与协助！',
      '希望团队能协助将我的账号关联地区更新至{regionZhDesc}，十分感谢！',
    ],
  },
};

export const APPEAL_SCENARIOS = Object.values(SCENARIO_TEMPLATES).map(({ id, label }) => ({
  id,
  label,
}));

function pick(list, rng = Math.random) {
  return list[Math.floor(rng() * list.length)];
}

/**
 * 生成一段 <= 500 字符的自然申诉文案（绝不出现 VPN / proxy 等敏感词）
 */
export function generateAppealReason({
  scenario = 'developer',
  regionNameEn = 'United States',
  subRegionNameEn = 'Oregon',
  regionNameZh = '美国',
  subRegionNameZh = '俄勒冈州',
  rng = Math.random,
} = {}) {
  const tpl = SCENARIO_TEMPLATES[scenario] || SCENARIO_TEMPLATES.developer;
  const regionDesc =
    subRegionNameEn && subRegionNameEn !== regionNameEn
      ? `${subRegionNameEn}, ${regionNameEn}`
      : regionNameEn;
  const regionZhDesc =
    subRegionNameZh && subRegionNameZh !== regionNameZh
      ? `${regionNameZh}（${subRegionNameZh}）`
      : regionNameZh;

  const raw = [pick(tpl.openings, rng), pick(tpl.middles, rng), pick(tpl.closings, rng)]
    .join(' ')
    .replaceAll('{regionDesc}', regionDesc)
    .replaceAll('{regionZhDesc}', regionZhDesc)
    .replace(/\s+/g, ' ')
    .trim();

  // 严格保证在 500 字符上限内
  return raw.length > 495 ? `${raw.slice(0, 492)}...` : raw;
}

const PROMPT_ROLE_HINTS = {
  developer: {
    roleName: '软件开发者 / 工程师',
    roleDesc: '日常使用 Google Cloud、Antigravity / AI 编程工具、Firebase 及参与 Google 开发者社区与技术预览活动',
  },
  educator: {
    roleName: '教育工作者 / 高校教师',
    roleDesc: '从事计算机与 AI 教学科研，需要使用 Google AI 工具、Google Workspace 及开发者生态开展课程演示与学术协作',
  },
  relocation: {
    roleName: '长期跨区协作 / 办公迁移',
    roleDesc: '近期工作与项目协作重心位于目标地区，付款资料与常用 Google 服务已调整一致，希望同步条款关联地区',
  },
  zh_natural: {
    roleName: '软件开发者（中文自然表达）',
    roleDesc: '深度使用 Google 生态、AI 开发工具与云服务进行日常研发与学习，希望账号条款地区与常用服务保持一致',
  },
};

/**
 * 为用户生成可直接发给 DeepSeek / Gemini / ChatGPT 的高质量申诉文案生成 Prompt
 */
export function buildAiAppealPrompt({
  scenario = 'developer',
  regionNameZh = '美国',
  regionNameEn = 'United States',
  subRegionNameZh = '俄勒冈州',
  subRegionNameEn = 'Oregon',
} = {}) {
  const role = PROMPT_ROLE_HINTS[scenario] || PROMPT_ROLE_HINTS.developer;
  const isZhOutput = scenario === 'zh_natural';
  const targetZh =
    subRegionNameZh && subRegionNameZh !== regionNameZh
      ? `${regionNameZh}（${subRegionNameZh}）`
      : regionNameZh;
  const targetEn =
    subRegionNameEn && subRegionNameEn !== regionNameEn
      ? `${subRegionNameEn}, ${regionNameEn}`
      : regionNameEn;

  return [
    `请帮我写一段提交给 Google「账号关联地区更改请求（Country Association Form）」的「其他原因」说明文案。`,
    ``,
    `【基本信息】`,
    `- 目标地区：${targetZh} / ${targetEn}`,
    `- 身份设定：${role.roleName}（${role.roleDesc}）`,
    `- 输出语言：${isZhOutput ? '自然诚恳的简体中文' : '自然地道的美式英文（通过率通常更高）'}`,
    ``,
    `【硬性要求】`,
    `1. 字数严格控制在 ${isZhOutput ? '120～260 个汉字' : '280～450 个英文字符'}之间（Google 表单上限 500 字符）。`,
    `2. 语气真诚、礼貌、偏日常真实表达，适当表达对 Google 开发者/AI 产品的喜爱，避免机械模板腔。`,
    `3. 绝对禁止出现 VPN、代理、翻墙、节点、Proxy、IP 等任何网络工具相关词汇！`,
    `4. 只输出可直接复制粘贴进表单的正文，不要附带标题、引号或额外解释。`,
  ].join('\n');
}
