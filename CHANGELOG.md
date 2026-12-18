# Changelog

## 1.5.3 - 2026-12-18

- **修复点击「TG 交流群 @ichikitop」及外部下载/GitHub 按钮无响应的问题**：
  - 将 TG 群与 GitHub 入口改为原生 `<a target="_blank" rel="noopener noreferrer">` 锚点，并在侧边栏内直调 `chrome.tabs.create` + `window.open` 双重兜底，彻底不再依赖后台 Service Worker 消息中转，确保任何时候点击都秒开新标签页。

## 1.5.2 - 2026-12-18

- **新增 Telegram 交流群入口（`@ichikitop`）**：
  - 在侧边栏底部栏、`ⓘ` 说明浮层及更新详情弹窗内新增一键加入 Telegram 交流群（`https://t.me/ichikitop`）按钮，同时支持通过 `appUpdate.extra.tgUrl` 远程热更新群链接；
  - 底部栏同步提供「检查更新」与「GitHub」直达入口，不占用首屏有效高度。

## 1.5.1 - 2026-12-18

- **开源发布与更新线路闭环**：
  - 正式开源至 GitHub，并将 GitHub Releases 下载直链与发布页接入 npm 更新元数据；
  - 完善 `.gitignore`、`MIT LICENSE` 与双主题侧边栏预览文档，全面清理历史测试占位词。

## 1.5.0 - 2026-12-18

- **接入基于 npm registry 的扩展更新检查与多线路分发机制（`npm-app-updater`）**：
  - 优先请求 `https://registry.npmmirror.com/@fjjzy/google-region-switcher-update/latest`，失败或超时自动回退 `https://registry.npmjs.org/@fjjzy/google-region-switcher-update/latest`；
  - 支持每 6 小时静默自动检查、点击顶栏品牌/版本号或 `ⓘ` 浮层随时手动检查；
  - 发现新版本时在顶部展示语义蓝提醒条与更新详情弹窗，支持多网盘（点击自动复制提取码再打开）、直链下载（含 SHA-256 展示与一键复制）、发布页与扩展覆盖升级指引；
  - 项目新增独立元数据包目录 `update-meta/package.json`，不污染扩展打包产物。

## 1.4.5 - 2026-12-18

- **精简提交成功后的节点提醒文案**：去除「后续每次使用此 Google 账号前」的长期要求，仅保留 **审核期间**（约 30 分钟～2 天）使用该账号时保持开启目标地区节点 VPN 的精准提示。

## 1.4.4 - 2026-12-14

- **彻底移除 YouTube 留痕步骤**：删去前置流程中的 YouTube 打开与跨主域桥接逻辑，并移除 `manifest.json` 中的 `https://www.youtube.com/*` 权限；前置留痕仅保留干净稳定的 **Google 搜索留痕**（活动记录清空白名单说明中仍如实提示会清理历史 YouTube 记录）。

## 1.4.3 - 2026-12-14

- **修复付款中心 `/home/signup` 引导页暴露 `__NONE__` 并阻塞流程的 Bug**：
  - `payments.js` 精准识别 `payments.google.com/gp/w/*/home/signup` 及无付款资料引导页，清晰标示为「需添加支付方式」，彻底杜绝泄露内部占位符 `__NONE__`；
  - 在 `switch` 模式下遇到尚未添加支付方式的账号时，**不再暂停阻塞流水线**，改为标记 `warn`（提示需添加支付方式且不阻塞更改条款关联地区）并自动放行继续执行 Play、个人信息、Google One 及最终条款地区变更。

## 1.4.2 - 2026-12-14

- **彻底修复条款表单「其他原因」无法填写进去的根因（真机 DOM 实测校准）**：
  - 线上实测 `policies.google.com/country-association-form` 勾选「其他原因」（`input#reason-none-applicable`）后展开的是单行 **`<input type="text" id="user-freeform-text" jsname="YPqjbf">`**，并非 `<textarea>`；
  - `terms.js` 改为精准定位 `#user-freeform-text`（并向下兼容 `textarea`），自动把多行申诉正文压平为单行写入，同时在 `dom-utils.js` 补全 `focus` + `InputEvent('input')` + `change` + `blur` 完整 Wiz 事件流，并带 `execCommand('insertText')` 与计数器 `span[jsname="bn57Zb"]` 兜底复核；
  - 排除页脚语言下拉框，避免切换无子地区国家（如日本）时误触发页脚下拉框。
- **修复 YouTube 预热遇到未登录/异常页导致报错中断**：
  - YouTube 预热改为走官方静默登录态桥接 `/signin?action_handle_signin=true&app=desktop&next=https://www.youtube.com/&authuser=<idx>`（优先传数字序号避免 `?authuser=email` 触发报错）；
  - 新增 `inspectWarmupTabState()` 实测页面状态：若 YouTube 处于未登录、登录选择页或报错页，自动降级重试或安全跳过并继续执行 Google 搜索留痕与条款表单申请，绝不卡死主流程。
- **提交成功后强提醒保持目标地区节点 VPN**：
  - 条款变更提交成功后，在侧边栏顶部新增 Track 1 语义绿提醒条（`#postSubmitBanner`）、步骤详情、顶部 Google One 状态条及执行日志中同步提醒：**审核期间及后续每次使用此 Google 账号前，请最好保持先开启「<目标地区>」节点的 VPN**。

## 1.4.1 - 2026-12-14

- **条款变更前置确认弹窗警示加强**：将「将清空（不可撤销）：」标为高对比警示红（`--danger`），亮/暗主题均醒目清晰。
- **优化无付款方式账号的付款资料展示**：识别「尚未添加付款方式 / 添加支付方式」及无付款资料的空引导页，清晰展示「尚未添加付款方式」及引导说明，不再显示「页面脚本未检测到预期元素」。

## 1.4.0 - 2026-12-14

- **调整全流程执行顺序（条款关联地区压轴最后一步）**：新顺序为 `0. 出口 IP → 1. 付款资料 → 2. Play 商店 → 3. 个人信息地址 → 4. Google One 验收 → 5. 条款关联地区`，确保前面全部资料改干净后再提交条款变更。
- **根治条款表单「其他原因」未勾选与谎报提交成功的 Bug**：
  - 修复 Google Material 3 原生 `<input type="checkbox">` 因 `opacity: 0` 被 `isVisible()` 误过滤导致无法勾选的问题，改为穿透外层 `[data-reason="1"]` 操作并严格校验 `checked` 状态；
  - 新增 3 重硬校验门禁：未勾中「其他原因」、未成功写入 `textarea`、或点提交后页面未出现成功反馈/表单仍停留时，绝不盲目点击或谎报成功，立即如实报 `error` 并暂停。
- **升级「条款变更前置知情同意与 AI 申诉文案」一站式确认弹窗**：
  - 无论单点第 5 步或全流程跑到第 5 步（条款未达标时），自动弹出知情确认窗：明确列出会清空的数据（搜索/网页应用/YouTube/位置历史）与不会删除的数据（Gmail/Drive/照片/订阅），经用户勾选同意后再自动执行清理 + YouTube & Google 搜索留痕；
  - 弹窗内直接嵌入角色选择、**一键复制 AI 提示词**、随机生成与实时可编辑申诉正文文本框，确保提交前理由完整有效。

## 1.3.0 - 2026-12-14

- **综合判断「是否可购买 Google One」**：在顶部蓝顶线概览带内新增综合判断条（核心判据为 `1.3 条款关联地区` 非中国，联动出口 IP、付款资料与家庭组成员态实时提示），具备资格时提供一键「去购买 ↗」。
- **切换账号自动清空上一账号记录**：切换到新账号时自动重置 `1.1–1.5` 的体检状态与执行日志（保留与账号无关的 `0. 出口 IP`）并弹出轻量提示，杜绝多账号串账。
- **条款地区变更前置高通过率向导（需用户确认）**：点击 `1.3`「切换」时弹出自定义确认框，支持勾选「先清空该账号活动记录 → 自动打开该账号 YouTube 与 Google 搜索生成新留痕 → 再自动填表提交」，也可一键跳过直接填表；排障区同步提供独立「YouTube + 搜索留痕」入口。
- **内置多角色 AI 申诉文案 Prompt 提示词（开发者 / 教育工作者 / 长期协作 / 中文）**：随所选目标地区与免税州动态生成可直接粘贴到 DeepSeek / Gemini 的高通过率 Prompt（明确限制 500 字符以内且严禁提及 VPN），支持预览与一键复制。

## 1.2.0 - 2026-12-14

- **账号全自动无感加载（免手动刷新）**：
  - 扩展安装/更新/浏览器启动时自动后台静默预热扫描多账号列表；
  - 每次打开侧边栏先秒显缓存并立即后台无感同步最新账号列表；切回前台（>30s）或展开账号下拉（>15s）也会自动静默更新。
- **大幅扩充目标地区预设 + 支持完全自定义地区**：
  - 内置扩充至 **10 大地区**：美国（5 大免税州）、日本、新加坡、香港、台湾、英国、加拿大、澳大利亚、德国、韩国，全配离线合规地址库与 Google One 币种校验（含 `HK$`、`NT$`、`£`、`CA$`、`A$`、`€`、`₩`）；
  - 新增 **「自定义地区…」**，支持自由填写目标地区中文名、英文名、子地区与 ISO 国家码，全流程（IP 体检、付款资料、Play、条款表单、申诉文案）自动适配。

## 1.1.7 - 2026-12-14

- **彻底解决 4 账号漏掉 `u/0` 的问题（OGS 双页集合对称差引擎）**：
  - 并发拉取 `ogs.google.com/u/0/widget/account`（含 `u/1..u/N`）与 `ogs.google.com/u/1/widget/account`（含 `u/0, u/2..u/N`），通过 `reconcileOgsPairAccounts()` 数学对称差 100% 精确还原 `u/0`、`u/1`、`u/2`、`u/3`… 全部账号与官方顺序；单账号场景自动宽松提取顶部主账号。

## 1.1.6 - 2026-12-14

- **付款资料检测 10 倍提速**：`dispatchToAllFrames` 改为 `Promise.allSettled` 全帧并发广播，并将 `payments.js` 单轮等待压缩至 2.2s，彻底消除多空白子 iframe 串行干等几十秒的问题。
- **补强 Play 商店地区识别（解决「未识别」）**：自动展开折叠区块、支持向上 4 层与兄弟容器查找、识别国旗 `img[alt]`，并新增 Play 页脚地区（如「美国 (中文)」）与页面 `gl` 国家码兜底。
- **顶栏新增实时版本号显示**：从 `manifest.json` 动态渲染当前扩展版本（如 `v1.1.6`），一眼确认浏览器是否加载到最新代码。

## 1.1.5 - 2026-12-14

- **彻底根治 4 账号只显示 3 个、`u/0` 被吞且 `u/1` 错标为 `u/0` 的 Bug**：
  - 移除 `parsePrimaryAccountFromSlotHtml()` 中会误抓「其他账号切换列表」的 `lh3` 三元组正则；
  - `probeGoogleAccountSlots(u/0..u/9)` 改为直接逐槽位请求 `myaccount.google.com/u/{i}/`（备源 `one.google.com/u/{i}/`），优先读取 Google Wiz 官方全局当前用户键 `WIZ_global_data["oPEP7c"]`（唯一且只代表当前 `/u/{i}/` 槽位本人），完整准确还原全部 `u/0`～`u/N`。

## 1.1.4 - 2026-12-14

- **彻底修复多账号列表 `u/1` 错标为 `u/0` 及 `u/0` 缺失问题**：
  - 新增权威逐槽位探测 `probeGoogleAccountSlots(u/0..u/5)`（依次探测 `ogs.google.com/u/{i}/widget/account` 与 `myaccount.google.com/u/{i}/personal-info`，遇到重定向或重复邮箱即停止），1:1 还原 Google 官方真实 `u/0`, `u/1`... 顺序；
  - `parseAccountsFromHtml` 与已打开标签页扫描严格要求有显式 `/u/N` 或 `authuser=N` 才赋序号，否则置为 `null`（显示「按邮箱」），绝不再把 `u/1` 或未知序号盲目错标为 `u/0`。
- **任务运行中点击账号/地区弹出可交互 Toast 提醒**：移除无响应的死板禁用态，改为锁态提示，点击立即弹出底部零 CLS Toast「任务执行中，请先停止任务再切换账号」并附带一键「停止任务」按钮。
- **优化条款表单下拉选择稳定性**：`selectDropdownOption()` 优先按 `aria-controls` 限定对应 listbox 范围，并支持当前值已匹配时自动跳过重复开关。

## 1.1.3 - 2026-12-14

- **修复 `country-association-form` 误抓「某个地区」的问题（基于线上真实原文校准）**：
  - 精准匹配「根据 Google 的《服务条款》，您的账号关联地区为：\n美国 - 加利福尼亚州」等实测句式，严格过滤说明段落中的「某个地区 / a region」泛指词；
  - 对齐线上实测控件选择器：`div[jsname="oYxtQd"][role="combobox"]`、`[data-reason="1"]`（其他原因）、`[data-reason="7"]`（强禁 VPN）、`button[jsname="M2UYVd"]`（提交按钮）；
  - `detectCurrentPageAccount()` 新增正文首行「您目前登录的账号为 xxx@gmail.com」提取。
- **适配 Google One 家庭组成员状态**：`one.google.com/ai` 显示「与您的方案管理员联系 / 由方案管理员管理」时识别为已达标（`Google One 家庭组成员`）。
- **实现身份验证完成后自动检测并续跑**：`service-worker.js` 新增 `pauseKind: 'auth'` 轻量轮询 + 放宽 `tabs.onUpdated` 检测，一旦离开 `accounts.google.com` 或验证弹窗消失，无需手动点击「我已完成」即可自动继续执行。

## 1.1.2 - 2026-12-14

- **彻底修复无法显示多账号列表的问题**：
  - 将 `scanGoogleAccounts()` 升级为 **4 通道级联账号发现引擎**：① `ListAccounts` GET 优先 + POST（带表单头）双试；② 新增 `https://ogs.google.com/*` 权限并直拉 One Google Bar 账号弹窗官方源 `ogs.google.com/u/0/widget/account`；③ 解析 `accounts.google.com/AccountChooser` HTML；④ 使用 `chrome.scripting.executeScript` 免刷新直读当前已打开的 Google 标签页。
  - 修复首次扫描失败后因 `scannedAt` 缓存不再自动重试的问题：现在侧边栏打开或展开账号下拉框时若列表为空均会自动触发扫描，并带刷新图标旋转反馈。

## 1.1.1 - 2026-12-14

- **修复 `payments.google.com/gp/w/home/settings` 误报验证界面与无法检出付款资料的问题**：
  - `detectAuthRequired()` 与后台全帧聚合严格限定仅顶层帧（`frameId === 0`）允许触发登录验证拦截，屏蔽 Google 后台隐形 `accounts.google.com`（如 `RotateCookiesPage`）与 `ogs.google.com` 子 iframe 误报。
  - 增强 `payments.js` 对多层嵌套 DOM 及标准 `国家名 (XX)` 格式（如 `美国 (US)`、`中国 (CN)`）的提取能力，并将付款资料异步 widget 等待超时放宽至 7.5 秒。
- **修复 1.3 条款关联地区体检入口**：
  - 将体检与切换统一改为直查 `https://policies.google.com/country-association-form`，规避 `policies.google.cn/terms` 线上易直接展示中国的问题；并在表单页原地判断当前关联地区，已达标自动跳过不重复提交。

## 1.1.0 - 2026-12-14

- **多账号三层主动切换与防改错号守卫**：
  - 自动扫描浏览器已登录 Google 账号（`ListAccounts` + 已打开标签页兜底），支持列表选择与手动输入邮箱/序号锁定。
  - 全站点 URL 级原生绑定 `/u/{index}` 与 `?authuser={email}`。
  - 页面执行前强校验右上角当前激活邮箱，不一致时自动点击头像切换或通过 `AccountChooser` 强制跳转并二次复核，未确认绝不误改其他账号。
- **全面升级至极简工业控制台 UI（亮/暗双主题 + 移动端适配）**：
  - 改为纯白平面高密度工作台（支持一键切换同构暗色主题 + 防 FOUC），彻底移除灰底卡片墙与方框按钮墙。
  - 图标 100% 切换为 Lucide (ISC) 纯矢量 SVG（零 Emoji），小图标按钮采用底板圆晕微放大。
  - 三分段下划线 Tab（切换清单 / 地址与文案 / 执行日志）分流信息，多账号选择与说明采用脱离文档流的零 CLS `position: fixed` 浮层，高危清理确认改用自定义 `ConfirmDialog`。

## 1.0.0 - 2026-12-14

- 初始发布 Chrome / Edge Manifest V3 扩展「Google 全区切换助手」，覆盖 5 处 Google 地区体检与自动切换、出口 IP 检测、离线免税州地址库与自然申诉文案库。
