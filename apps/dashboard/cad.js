// Dashboard only. Opens models in the SCAD editor and puts its models into the print queue.
(() => {
  const address = '/cad/';
  let editor;
  // Models that the editor has not confirmed. A frame that loads again would lose them.
  const waiting = new Map();
  const send = (message) => editor?.postMessage(message, location.origin);
  function sendTheme() {
    if (!editor) return;
    const theme = document.documentElement.dataset.theme;
    // The viewport samples CSS colors before React applies the new document theme.
    editor.document.documentElement.dataset.theme = theme;
    send({ type: 'theme', theme });
  }
  new MutationObserver(sendTheme).observe(document.documentElement, { attributeFilter: ['data-theme'] });

  addEventListener('message', async ({ source, origin, data }) => {
    const isEditor = [...document.querySelectorAll('iframe')].some(
      (frame) => frame.contentWindow === source && frame.getAttribute('src').startsWith(address),
    );
    if (!isEditor || origin !== location.origin || data?.source !== 'makerworkbox-scad') return;
    if (data.type === 'ready') {
      editor = source;
      document.querySelector('#scad-templates button:nth-child(2)').disabled = false;
      sendTheme();
      send({
        type: 'actions',
        actions: [{ action: 'queue', label: 'Add to print queue', format: 'stl' }],
      });
      waiting.forEach(({ message }) => send(message));
    } else if (data.type === 'reply' && waiting.has(data.id)) {
      const pending = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.ok) window.acceptTemplate(pending);
      if (!data.ok) alert('The SCAD editor could not open the model. ' + data.error);
    } else if (data.type === 'action' && data.action === 'queue') {
      const { make3mf } = await import('/bins/three-mf.js');
      // The editor returns the main filename even if the project has been renamed.
      const isCase = /^rugged-(window-)?\d+x\d+-\d+u-\d+u-/.test(data.name);
      const credit = isCase ? (await import('/bins/cases/case-model.js')).attribution : '';
      const blob = new Blob([make3mf(new Uint8Array(data.data), credit)]);
      window.enqueuePrint({ name: data.project || data.name, blob, kind: 'bin' });
    }
  });

  // The library stays as it is. The main file has the settings and the call that makes the model, so
  // that both can be changed. `library` is the path of a file in `files`. Fonts among the files can be
  // used in the model.
  window.editModel = ({ name, files, library, settings, call, template, choices: hints }) => {
    const code =
      typeof files[library] === 'string' ? files[library] : new TextDecoder().decode(files[library]);
    const assignments = Object.entries(settings).map(([key, value]) => {
      // The choices and limits that the library gives for a setting are used here too.
      const choices = hints?.[key] ?? code.match(
        new RegExp('^\\s*' + key + '\\s*=[^;\\n]*;[ \\t]*(//[ \\t]*\\[.*\\])', 'm'),
      )?.[1];
      return key + ' = ' + JSON.stringify(value) + ';' + (choices ? ' ' + choices : '');
    });
    let main = name + '.scad';
    while (main in files) main = 'my-' + main;
    const fonts = Object.keys(files)
      .filter((path) => path.endsWith('.ttf'))
      .map((path) => 'use <' + path + '>');
    const source = [
      ...fonts,
      'include <' + library + '>',
      '',
      '/* [Settings] */',
      ...assignments,
      '',
      call.trim(),
      '',
    ].join('\n');
    const id = crypto.randomUUID();
    const message = { type: 'open', id, name, main, files: { ...files, [main]: source } };
    waiting.set(id, { message, name, template });
    window.openTool('#cad');
    send(message);
  };
})();
