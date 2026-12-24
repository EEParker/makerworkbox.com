// Run before first paint, including when a tool is opened directly.
(() => {
  const key = 'makerworkbox.theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  let preference = 'system';
  function apply(value) {
    preference = ['dark', 'light'].includes(value) ? value : 'system';
    document.documentElement.dataset.theme = preference === 'system'
      ? (system.matches ? 'dark' : 'light') : preference;
    const selected = document.querySelector('#workbox-theme input[value="' + preference + '"]');
    if (selected) selected.checked = true;
  }
  try { apply(localStorage.getItem(key)); } catch { apply('system'); }
  system.addEventListener('change', () => apply(preference));
  window.addEventListener('storage', e => {
    if (e.key === key || !e.key) apply(e.newValue);
  });
  document.addEventListener('DOMContentLoaded', () => {
    const selector = document.querySelector('#workbox-theme');
    if (!selector) return;
    apply(preference);
    selector.addEventListener('change', event => {
      apply(event.target.value);
      try { localStorage.setItem(key, preference); } catch {}
    });
    // Native radio buttons handle taps and arrow keys. Drag across the track to slide.
    let start;
    selector.addEventListener('pointerdown', event => {
      if (event.isPrimary && event.button === 0) start = event.clientX;
    });
    selector.addEventListener('pointercancel', () => { start = undefined; });
    selector.addEventListener('pointerup', event => {
      if (!event.isPrimary || start === undefined) return;
      const distance = Math.abs(event.clientX - start);
      start = undefined;
      if (distance < 6) return;
      const choices = [...selector.querySelectorAll('input')];
      const target = choices.find(input => event.clientX <= input.getBoundingClientRect().right) ?? choices.at(-1);
      target.focus({preventScroll:true});
      target.click();
    });
  });
})();
