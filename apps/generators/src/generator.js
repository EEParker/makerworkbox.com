// Only ship trusted templates. A saved design supplies numbers and model data, never executable code.
export function controls(host, fields, values) {
  const inputs = {};
  for (const [name, [title, min, max, value]] of Object.entries(fields)) {
    const label = document.createElement('label'),
      input = document.createElement('input');
    label.textContent = title;
    label.className = 'field';
    Object.assign(input, {
      type: 'number',
      required: true,
      min,
      max,
      step: 'any',
      value: values[name] ?? value,
    });
    inputs[name] = input;
    label.append(input);
    host.append(label);
  }
  return () =>
    Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.valueAsNumber]));
}
export function mountGenerator(workerURL, host, downloadButtons, notify) {
  let display, worker, timer, result;
  function reset() {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    result = null;
    host.hidden = true;
    for (const button of downloadButtons) button.disabled = true;
  }
  function build(input, done) {
    reset();
    notify('Generating…');
    const w = (worker = new Worker(workerURL, { type: 'module' }));
    const fail = (message) => {
      if (w === worker) {
        reset();
        notify(message);
      }
    };
    timer = setTimeout(() => fail('Generation timed out. Simplify the profile.'), 60000);
    w.onerror = () => fail('Could not generate this design.');
    w.onmessage = async ({ data }) => {
      if (w !== worker) return;
      if (data.error) return fail(data.error);
      clearTimeout(timer);
      w.terminate();
      host.hidden = false;
      try {
        display ??= (await import('./viewer.js')).viewer(host);
        if (w !== worker) return;
        display.update(data.mesh);
      } catch {
        if (w !== worker) return;
        host.hidden = true;
      }
      result = data;
      done(data, !host.hidden);
      for (const button of downloadButtons) button.disabled = data.previewOnly === true;
    };
    w.postMessage(input);
  }
  for (const btn of downloadButtons)
    btn.onclick = () => {
      if (!result) return;
      const ext = btn.dataset.format,
        url = URL.createObjectURL(new Blob([ext === 'stl' ? result.mesh : result.project]));
      const a = document.createElement('a');
      a.href = url;
      a.download = result.name + '.' + ext;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    };
  return { build, reset };
}
