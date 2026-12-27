// Light, dark or the system's own choice. A plain script in the page's head, so
// the page never shows in the wrong colors first.
(() => {
  const root = document.documentElement;
  const saved = () => localStorage.getItem('theme') ?? 'system';
  const bars = [...document.querySelectorAll('meta[name=theme-color]')].map((meta) => [meta, meta.content]);

  function show() {
    const theme = saved();
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    // The browser's own bar: the page has one color for light and one for dark.
    const [light, dark] = bars.map(([, color]) => color);
    bars.forEach(([meta, color]) => { meta.content = { light, dark }[theme] ?? color; });
  }
  show();

  document.addEventListener('DOMContentLoaded', () => {
    for (const choice of document.querySelectorAll('input[name=theme]')) {
      choice.checked = choice.value === saved();
      choice.addEventListener('change', () => {
        localStorage.setItem('theme', choice.value);
        show();
      });
    }
  });
})();
