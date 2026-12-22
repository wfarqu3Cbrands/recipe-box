// Runs before the page draws, so the wrong theme never flashes.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  window.recipeTheme = {
    get() { try { return localStorage.getItem('rb.theme') || 'auto'; } catch { return 'auto'; } },
    set(v) { try { localStorage.setItem('rb.theme', v); } catch { /* lasts until the app closes */ } this.apply(v); },
    apply(v = this.get()) {
      const t = v === 'auto' ? (dark.matches ? 'dark' : 'light') : v;
      document.documentElement.dataset.theme = t;
      document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#141414' : '#ffffff';
    },
  };
  window.recipeTheme.apply();
  dark.addEventListener('change', () => window.recipeTheme.apply());
})();
