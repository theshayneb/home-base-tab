// Runs before the page is drawn, so there is no flash of the wrong colors.
(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const choice = () => localStorage.getItem('theme') ?? 'auto';
  const apply = () => {
    const pick = choice();
    document.documentElement.dataset.theme = pick === 'auto' ? (dark.matches ? 'dark' : 'light') : pick;
    for (const button of document.querySelectorAll('[data-theme-pick]')) {
      button.setAttribute('aria-pressed', String(button.dataset.themePick === pick));
    }
  };
  apply();
  dark.addEventListener('change', apply);
  addEventListener('storage', apply);
  addEventListener('DOMContentLoaded', () => {
    apply();
    for (const button of document.querySelectorAll('[data-theme-pick]')) {
      button.addEventListener('click', () => {
        localStorage.setItem('theme', button.dataset.themePick);
        apply();
      });
    }
  });
})();
