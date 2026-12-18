/**
 * 同步防 FOUC 主题初始化（外链脚本，严格符合 Chrome Extension MV3 CSP）
 */
(function initThemeSync() {
  try {
    const saved = localStorage.getItem('grs_theme');
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved === 'dark' || saved === 'light' ? saved : prefersDark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    const meta = document.getElementById('themeColorMeta');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0E1116' : '#FFFFFF');
    }
  } catch {
    document.documentElement.dataset.theme = 'light';
  }
})();
