// Runs before the page draws, so the wrong theme never flashes.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)'), phone = matchMedia('(max-width: 640px)');
  const start = () => (phone.matches ? 'dark' : 'auto'); // phones start dark until you pick a theme
  window.recipeTheme = {
    get() { try { return localStorage.getItem('rb.theme') || start(); } catch { return start(); } },
    set(v) { try { localStorage.setItem('rb.theme', v); } catch { /* lasts until the app closes */ } this.apply(v); },
    apply(v = this.get()) {
      const t = v === 'auto' ? (dark.matches ? 'dark' : 'light') : v;
      document.documentElement.dataset.theme = t;
      document.querySelector('meta[name=theme-color]').content = t === 'dark' ? (phone.matches ? '#171615' : '#141414') : phone.matches ? '#f3f1ee' : '#ffffff';
    },
  };
  window.recipeTheme.apply();
  for (const q of [dark, phone]) q.addEventListener('change', () => window.recipeTheme.apply());
})();
