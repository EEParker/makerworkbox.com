const button = document.querySelector('#offline'),
  note = document.querySelector('#offline-note');
if (!('serviceWorker' in navigator) || !('caches' in window)) button.hidden = true;
else {
  const active = (reg) => {
    button.textContent = reg?.active ? 'Check offline updates' : 'Save offline';
    note.textContent = reg?.waiting
      ? 'Close all Workbox tabs and reopen to use the update.'
      : reg?.active
        ? 'Available offline on this device. Slicer transfers still need a connection.'
        : '';
  };
  navigator.serviceWorker
    .getRegistration('/')
    .then(active)
    .catch(() => {});
  button.onclick = async () => {
    button.disabled = true;
    try {
      note.textContent = 'Preparing about 32 MB of tools and models…';
      const existing = await navigator.serviceWorker.getRegistration('/');
      const reg = existing
        ? await existing.update()
        : await navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' });
      const current = reg.installing || reg.waiting || reg.active;
      if (!current) throw Error();
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error()), 120000);
        const check = () => {
          if (current.state === 'activated' || (reg.active && current.state === 'installed')) {
            clearTimeout(timer);
            resolve();
          }
          if (current.state === 'redundant') {
            clearTimeout(timer);
            reject(Error());
          }
        };
        current.addEventListener('statechange', check);
        check();
      });
      active(reg);
    } catch {
      note.textContent = 'Could not update offline files. Check your connection and device storage.';
    } finally {
      button.disabled = false;
    }
  };
}
