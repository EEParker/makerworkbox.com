// Run before first paint, including when a tool is opened directly.
(() => {
  const key = 'makerworkbox.theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  let preference = 'system';
  function apply(value) {
    preference = ['dark', 'light'].includes(value) ? value : 'system';
    document.documentElement.dataset.theme = preference === 'system'
      ? (system.matches ? 'dark' : 'light') : preference;
    const selector = document.querySelector('#workbox-theme');
    if (selector) selector.value = preference;
  }
  try { apply(localStorage.getItem(key)); } catch { apply('system'); }
  system.addEventListener('change', () => apply(preference));
  window.addEventListener('storage', e => {
    if (e.key === key || !e.key) apply(e.newValue);
  });
  document.addEventListener('DOMContentLoaded', () => {
    const selector = document.querySelector('#workbox-theme');
    if (!selector) return;
    selector.value = preference;
    selector.addEventListener('change', () => {
      apply(selector.value);
      try { localStorage.setItem(key, preference); } catch {}
    });
  });
})();
