# AGENTS.md · Google 全区切换助手 (Chrome/Edge MV3 Extension)

## 项目定位与架构红线

- **项目类型**：零构建依赖（Vanilla ES Modules + Classic Content Scripts）Chrome / Edge Manifest V3 浏览器扩展，解压即用。
- **设计红线**：
  1. **严禁引入强制打包构建链**（保持直接「加载已解压的扩展程序」即可运行，方便非研发同事安装）。
  2. **`content_scripts` 必须保留 `"all_frames": true`**：Google Payments（`payments.google.com`）的付款资料设置页与新增地址表单常嵌套在内部 embedded `iframe` 中，后台必须通过 `chrome.webNavigation.getAllFrames` 广播并择优汇总结果。
  3. **多账号防改错号三层红线**：
     - 全站点打开链接必须经过 `buildAccountUrl(url, config.targetAccount)` 注入 `/u/{idx}` 与 `?authuser={email}`；
     - `runner.js` 在执行任意 handler 前必须先跑 `GRS_DOM.ensureTargetAccount`，核对页面右上角实际邮箱；不一致时先主动切号（头像菜单 / `AccountChooser`），二次复核仍不匹配必须硬暂停，绝不允许误改其他账号。
  4. **UI 规范红线**：
     - 保持纯白平面画布（`tokens.css`）+ 同构暗色切换（`theme-init.js` 同步防 FOUC 且无内联脚本符合 MV3 CSP）；
     - 严禁灰底卡片墙、方框按钮墙与 Emoji 图标（统一使用 `src/sidepanel/icons.js` 中的 Lucide SVG）；
     - 所有浮层必须脱离文档流 `position: fixed`（零 CLS），高危确认使用自定义 `ConfirmDialog` 禁止 `window.confirm`。
  5. **条款变更表单严禁勾选 VPN（基于线上真实 DOM 校准）**：`src/content/handlers/terms.js` 必须强制取消 `#reason-vpn` / `[data-reason="7"]` 及含 VPN 文案的复选框，勾选 `#reason-none-applicable` / `[data-reason="1"]`（「其他原因」）并向动态展开的单行 `<input type="text" id="user-freeform-text">` 填入 `<= 500` 字单行自然文案（同时排除页脚语言下拉框）。
  6. **安全与防误删边界**：绝不自动填写真实银行卡号、绝不自动删除用户已有绑卡、清空历史活动记录（`activity.js`）仅在用户于前置确认弹窗中明确勾选同意后自动完成；前置留痕仅执行稳定的 Google 搜索留痕（已移除跨主域易出错的 YouTube 步骤）。
  7. **不硬编码或存储用户任何密钥/凭据**，完全复用浏览器当前已登录的 Google 会话。

## 目录结构

- `manifest.json`：MV3 扩展清单（`sidePanel`、`scripting`、`tabs`、`storage`、`webNavigation`）。
- `src/shared/`：全局常量、目标地区预设、离线合规地址生成器、防重复申诉文案库、`chrome.storage.local` 封装。
- `src/background/service-worker.js`：后台状态机、多源 GeoIP 出口检测、全帧消息分发、任务队列与登录/2FA 暂停恢复。
- `src/content/dom-utils.js`：穿透 Shadow DOM、多语言文本匹配、Material 下拉框/复选框/输入框事件链模拟、页面 HUD。
- `src/content/handlers/*.js`：5 大站点处理器（`payments.js` / `play.js` / `terms.js` / `personal-info.js` / `google-one.js`）+ 排障处理器（`activity.js`）。
- `src/sidepanel/`：常驻侧边栏控制台 UI（`index.html` / `styles.css` / `app.js`）。
- `icons/`：SVG 与 16/32/48/128 PNG 扩展图标。

## 测试与发版 SOP

```bash
# 1. 运行全量测试（数据/地区判定、更新模块、Manifest/语法校验、Mock DOM 处理器验证）
node --test tests/*.test.mjs

# 2. 打包可分发 zip（输出至 dist/google-region-switcher-v*.zip，不含 update-meta）
bash scripts/pack.sh
```

## npm 更新元数据发版规约（`npm-app-updater`）

- **绑定元数据包名**：`@fjjzy/google-region-switcher-update`
- **元数据包目录**：`update-meta/package.json`（与扩展打包目录隔离，`scripts/pack.sh` 不会把该目录打入扩展 zip）
- **客户端查询源**：`https://registry.npmmirror.com/@fjjzy/google-region-switcher-update/latest`（主） → `https://registry.npmjs.org/@fjjzy/google-region-switcher-update/latest`（备），代码位于 `src/shared/updater.js`
- **本地发版凭据约定路径**：`~/.config/npm-updater/token`（600 权限，不含明文密钥落仓）
- **每次发布新版本后，必须同步更新并发布 npm 元数据（自动触发 npmmirror 镜像秒同步）**：

```bash
# 方式 A：直接发布 update-meta/package.json 当前配置
node ~/.agents/skills/npm-app-updater/scripts/publish_update.mjs \
  --dir ./update-meta

# 方式 B：命令行动态更新版本、日志与下载线路（支持多个 --download，type 支持 pan|direct|page）
node ~/.agents/skills/npm-app-updater/scripts/publish_update.mjs \
  --dir ./update-meta \
  --version 1.5.1 \
  --version-code 10501 \
  --changelog "1. 更新说明" \
  --sha256 "<zip_sha256>" \
  --download "pan|蓝奏云网盘|https://...|提取码|免登录高速" \
  --download "direct|官方直链|https://.../google-region-switcher-v1.5.1.zip" \
  --tag latest
```

> 安全红线：公开 npm registry 的 `update-meta/package.json` 对所有人可见，**严禁写入任何个人邮箱、Token 或敏感内网地址**。

> 若 Google 某页面（如 Payments / Play / Terms 表单）后续改版导致元素定位变更，优先修改对应 `src/content/handlers/<site>.js` 的选择器与多语言关键词，并补充对应 `tests/handlers-mock.test.mjs` 用例。
