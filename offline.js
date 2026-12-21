(() => {
  'use strict';
  const { esc, icon } = F;
  let prompt, registration;
  const standalone = !document.querySelector('script[src]');
  const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    F.$('offlineBtn').title = 'Install Fusideo';
  });
  addEventListener('appinstalled', () => {
    prompt = null;
    F.toast('Fusideo installed');
  });
  function check(worker, action = 'verify') {
    if (!worker) return Promise.resolve({ ready: standalone });
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      const guard = setTimeout(() => resolve({ ready: false }), 8000);
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(guard);
        resolve(data);
        channel.port1.close();
      };
      worker.postMessage({ action }, [channel.port2]);
    });
  }
  async function status() {
    const r = await check(registration?.active);
    F.$('offlineBtn').dataset.ready = r.ready ? 'yes' : 'no';
    return r;
  }
  async function register() {
    if (!standalone && location.protocol !== 'file:' && navigator.serviceWorker) {
      try {
        registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
        navigator.serviceWorker.addEventListener('controllerchange', status);
        await navigator.serviceWorker.ready;
      } catch {
        F.toast('Offline installation needs a secure local address or HTTPS');
      }
    }
    await status();
  }
  function exportPreferences() {
    const values = {};
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('fusideo.') || /autosave|recovery|checkpoint|backup/i.test(key)) continue;
      values[key.slice(8)] = F.get(key.slice(8), null);
    }
    F.download(
      new Blob([JSON.stringify({ app: 'Fusideo', version: 2, values }, null, 2)], { type: 'application/json' }),
      'Fusideo-settings.json'
    );
  }
  async function importPreferences(file) {
    const data = JSON.parse(await file.text());
    if (
      data.app !== 'Fusideo' ||
      data.version !== 2 ||
      !data.values ||
      !Object.values(data.values.desks2 || {}).every(F.dock.valid)
    )
      throw Error('Choose a Fusideo settings export');
    const values = data.values;
    if (!(await F.confirm('Replace matching layout, preset and workflow settings with this file?'))) return;
    const old = {};
    try {
      for (const [key, value] of Object.entries(values)) {
        if (
          !/^[a-z0-9_.-]+$/i.test(key) ||
          /autosave|recovery|checkpoint|backup|prototype|constructor|__proto__/i.test(key)
        )
          continue;
        old[key] = localStorage.getItem('fusideo.' + key);
        if (!F.set(key, value)) throw Error('Settings exceed available space');
      }
      if (values.layout) Object.assign(F.layout, values.layout);
      F.theme();
      if (values.desks2) F.dock.restore(values.desks2);
      F.toast('Settings imported');
    } catch (e) {
      for (const [key, v] of Object.entries(old)) {
        if (v === null) localStorage.removeItem('fusideo.' + key);
        else localStorage.setItem('fusideo.' + key, v);
      }
      throw e;
    }
  }
  function open() {
    const d = F.dialog(
      'Installation & offline use',
      `<div class="stack">
      <div class="row"><img src="${esc(document.querySelector('.brand img').src)}" width="32" alt=""><strong class="grow">Fusideo v0.02</strong><span>${standalone ? 'Standalone file' : isInstalled() ? 'Installed window' : 'Browser window'}</span></div>
      <div data-status role="status">Checking local files…</div>
      <div class="row wrap"><button data-install class="primary">${icon('download')}Install in Chrome</button><button data-verify>Check again</button><button data-repair>Repair cache</button></div>
      <p class="muted" data-guide></p>
      <strong>Project media</strong><span>${[...F.assets.values()].filter((a) => a.file).length} linked · ${[...F.assets.values()].filter((a) => a.offline).length} missing</span>
      <div class="row wrap"><button data-do="relink">Relink</button><button data-do="archive">Archive with media</button></div>
      <strong>Portable settings</strong><p class="muted">Transfer workspace profiles, screen arrangements, shortcuts, presets and workflows between local installations.</p>
      <div class="row wrap"><button data-export>Export settings</button><button data-import>Import settings</button><input type="file" hidden accept=".json"><button data-update>Check for update</button></div>
      <p class="muted">Cache checks cover the editor and its bundled tools. Save the project and keep its originals on this device. Local command-line tools use the installation in Debian or Termux.</p></div>`
    );
    const q = (k) => d.querySelector('[data-' + k + ']');
    const guide = (msg) => (q('guide').textContent = msg);
    async function verify() {
      const info = await status();
      q('status').textContent = info.ready
        ? standalone
          ? 'Self-contained app · ready offline'
          : 'Ready offline · ' + info.count + ' application files verified'
        : registration
          ? 'Offline files incomplete or still installing. Check again in a moment.'
          : 'Offline cache unavailable on this address.';
      q('repair').hidden = !registration || info.ready;
      q('update').hidden = !registration;
      q('install').hidden = standalone || isInstalled();
      if (!prompt)
        guide(
          standalone
            ? 'Use the GitHub Pages or loopback edition to install in Chrome.'
            : 'In Chrome, open the browser menu and choose Install Fusideo or Install page as app. Use a loopback address or HTTPS.'
        );
    }
    q('install').onclick = async () => {
      if (prompt) {
        const e = prompt;
        prompt = null;
        await e.prompt();
      } else
        guide(
          'Open the Chrome menu → Cast, save and share → Install page as app. On Android, use Add to Home screen → Install.'
        );
    };
    q('verify').onclick = verify;
    q('repair').onclick = async () => {
      const r = await check(registration?.active, 'repair');
      if (!r.ready) guide('Reconnect to the original host and retry.');
      await verify();
    };
    q('export').onclick = () => {
      try {
        exportPreferences();
      } catch (e) {
        F.error(e);
      }
    };
    q('import').onclick = () => d.querySelector('input').click();
    d.querySelector('input').onchange = (e) => {
      const f = e.target.files[0];
      if (f) importPreferences(f).catch(F.error);
    };
    q('update').onclick = async () => {
      try {
        await registration.update();
        guide(
          registration.installing || registration.waiting
            ? 'Update found. Finish your work, save the project and close all Fusideo windows. Reopen to use the new version.'
            : 'The installed version is current.'
        );
      } catch {
        guide('Could not check for an update. Reconnect to the app host.');
      }
    };
    verify();
  }
  F.offline = { open, register };
})();
