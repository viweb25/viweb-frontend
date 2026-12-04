(() => {
  const root = document.documentElement;
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  let saved;
  try { saved = localStorage.getItem('vision-studio.theme'); } catch { /* Storage is optional. */ }

  const preference = saved === 'light' || saved === 'dark' ? saved : 'system';
  root.dataset.themePreference = preference;
  root.dataset.theme = preference === 'system' ? (dark.matches ? 'dark' : 'light') : preference;

  dark.addEventListener('change', event => {
    if (root.dataset.themePreference === 'system') root.dataset.theme = event.matches ? 'dark' : 'light';
  });
})();
