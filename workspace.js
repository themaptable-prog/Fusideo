(function () {
  'use strict';
  const { $, icon, esc } = F;
  const defaults = {
    order: ['library', 'monitor', 'inspector'],
    height: 42,
    left: 24,
    right: 22,
    accent: '#5ae5c5',
    bg: '#0d0f12',
    panel: '#191b20',
    text: '#edf0f5',
    raised: '#25282f',
    muted: '#a4abb9',
    line: '#31353d',
    radius: 6,
    spacing: 14,
    font: 13,
    gap: 5,
    tracks: 0,
    quality: 1280,
    mode: 'Studio',
    timelineTop: false,
    list: false,
    railRight: false,
    wideMonitor: false,
    toolbarBelow: false,
    horizontalTools: false,
  };
  const themes = {
    Graphite: defaults,
    Midnight: {
      bg: '#080d15',
      panel: '#111b2a',
      raised: '#1c2a41',
      line: '#293950',
      text: '#eef5ff',
      muted: '#a8b9d3',
      accent: '#83caff',
    },
    Plum: {
      bg: '#130e18',
      panel: '#211a27',
      raised: '#30273a',
      line: '#44394d',
      text: '#f4eff8',
      muted: '#bdafc7',
      accent: '#deb0fb',
    },
    Paper: {
      bg: '#d2d6dc',
      panel: '#fafbfc',
      raised: '#e8edf2',
      line: '#ccd1da',
      text: '#172331',
      muted: '#485768',
      accent: '#166c63',
    },
  };
  const panels = defaults.order;
  const root = document.documentElement;
  let mobile = 'monitor';
  const presets = () => F.get('profiles', {});
  F.layout = { ...F.clone(defaults), ...F.get('layout', {}) };
  const colors = ['bg', 'panel', 'raised', 'line', 'text', 'muted', 'accent'];
  function apply() {
    const l = F.layout;
    for (const k of colors) root.style.setProperty('--' + k, l[k]);
    const [r, g, b] = l.accent.match(/[0-9a-f]{2}/gi).map((hex) => parseInt(hex, 16));
    root.style.setProperty('--ink', 0.3 * r + 0.59 * g + 0.11 * b > 144 ? '#08201e' : '#fff');
    root.style.colorScheme = parseInt(l.panel.slice(1, 3), 16) > 160 ? 'light' : 'dark';
    for (const k of ['gap', 'radius', 'spacing']) root.style.setProperty('--' + k, l[k] + 'px');
    for (const k of ['height', 'left', 'right']) root.style.setProperty('--' + k, l[k] + '%');
    if (l.tracks) root.style.setProperty('--track-height', l.tracks + 'px');
    else root.style.removeProperty('--track-height');
    root.style.fontSize = l.font + 'px';
    $('layoutName').textContent = l.mode;
    document.body.classList.toggle('basic', l.mode === 'Basic');
    $('workspace').classList.toggle('timelineTop', l.timelineTop);
    $('rail').style.order = l.railRight ? 1 : 0;
    $('library').classList.toggle('horizontalTools', l.horizontalTools);
    $('timeline').classList.toggle('toolbarBelow', l.toolbarBelow);
    $('desk').classList.toggle('wideMonitor', l.wideMonitor);
    l.order.forEach((id, i) => {
      $(id).style.gridColumn = i * 2 + 1;
      $(id).style.gridRow = '1';
    });
    F.timeline.basic(l.mode === 'Basic');
    F.set('layout', l);
  }
  const change = (settings) => {
    Object.assign(F.layout, settings);
    apply();
    F.refresh();
  };
  F.mobile = (id) => {
    mobile = id;
    for (const key of panels) $(key).classList.toggle('mobile-active', key === mobile);
    $('mobileTabs')
      .querySelectorAll('button')
      .forEach((b) => b.classList.toggle('current', b.dataset.panel === id));
    if (id === 'monitor') F.preview();
  };
  F.showLayout = (anchor) => {
    const basic = F.layout.mode === 'Basic';
    F.menu(anchor, [
      ['panels-top-left', 'Studio view', () => change({ mode: 'Studio' }), !basic ? '✓' : ''],
      [
        'panel-top',
        'Basic view',
        () => {
          change({ mode: 'Basic' });
          F.bin('media');
          F.inspector('video');
        },
        basic ? '✓' : '',
      ],
      null,
      ['palette', 'Customise workspace', customise],
      [
        'monitor',
        F.layout.wideMonitor ? 'Show side panels' : 'Focus on preview',
        () => change({ wideMonitor: !F.layout.wideMonitor }),
      ],
      ['save', 'Save profile', saveProfile],
      ...Object.keys(presets()).map((name) => ['user', name, () => restoreProfile(name)]),
      null,
      ['rotate-ccw', 'Reset layout & theme', () => change(F.clone(defaults))],
    ]);
  };
  function restoreProfile(name) {
    const s = presets()[name];
    if (!s) return;
    change(F.clone(s.layout));
    F.pause();
    F.rate = s.rate;
    F.volume = s.volume;
    F.repeatCount = s.repeatCount || 0;
    F.loop = s.loop;
    F.monitorSurround = s.monitorSurround;
    $('zoom').value = s.zoom || '1';
    $('zoom').dispatchEvent(new Event('change'));
    if (F.layout.mode === 'Basic') {
      F.bin('media');
      F.inspector('video');
    }
    F.refresh();
    F.toast(`${name} applied`);
  }
  async function saveProfile() {
    const name = await F.ask('Save layout and playback settings as', 'My studio');
    if (!name) return;
    const all = presets();
    if (Object.hasOwn(all, name) && !(await F.confirm(`Replace profile “${name}”?`))) return;
    if (
      !F.set('profiles', {
        ...all,
        [name]: {
          layout: F.layout,
          rate: F.rate,
          volume: F.volume,
          loop: F.loop,
          repeatCount: F.repeatCount || 0,
          monitorSurround: F.monitorSurround,
          zoom: $('zoom').value,
        },
      })
    )
      return;
    F.toast('Profile saved');
  }
  function customise() {
    const initial = F.clone(F.layout);
    const l = F.layout;
    const body = F.dialog('Customise workspace', '', { wide: true });
    function draw() {
      const range = (k, label, min, max, step = 1) =>
        `<label class="field">${label}<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${l[k]}"></label>`;
      const check = (k, label) =>
        `<label class="row"><input type="checkbox" data-k="${k}" ${l[k] ? 'checked' : ''}>${label}</label>`;
      body.innerHTML = `<div class="stack"><div class="row layout-swatches wrap">${Object.entries(themes)
        .map(([key, t]) => `<button data-theme="${key}"><i style="background:${t.accent}"></i>${key}</button>`)
        .join('')}</div>
      <div class="row wrap">${colors.map((k, i) => `<label class="row grow"><input type="color" data-k="${k}" value="${l[k]}">${['Canvas', 'Panel', 'Controls', 'Borders', 'Text', 'Labels', 'Accent'][i]}</label>`).join('')}</div>
      <hr><div class="form-grid"><div class="stack"><strong>Panel order</strong>${l.order.map((p, i) => `<div class="row"><span class="grow">${{ library: 'Media library', monitor: 'Preview', inspector: 'Inspector' }[p]}</span><button class="icon" data-move="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>${icon('chevron-up')}</button><button class="icon" data-down="${i}" aria-label="Move down" ${i === 2 ? 'disabled' : ''}>${icon('chevron-down')}</button></div>`).join('')}
      ${check('timelineTop', 'Timeline above panels')}${check('railRight', 'Tools after library')}${check('horizontalTools', 'Horizontal library tools')}${check('toolbarBelow', 'Editing controls below timeline')}${check('wideMonitor', 'Focus on preview and timeline')}${check('list', 'List media vertically')}
      <label class="field">Preview long edge<select data-k="quality">${[480, 720, 960, 1280, 1920, 3840].map((q) => `<option ${q === l.quality ? 'selected' : ''}>${q}</option>`).join('')}</select></label></div>
      <div class="stack">${range('height', 'Timeline height', 25, 68)}${range('left', 'Left panel width', 17, 34)}${range('right', 'Right panel width', 17, 34)}${range('tracks', 'Track height · left for automatic', 0, 110, 5)}${range('font', 'Type size', 12, 17)}${range('spacing', 'Control spacing', 7, 22)}${range('gap', 'Panel gap', 3, 14)}${range('radius', 'Corner radius', 0, 15)}</div></div>
      <hr><div class="row wrap">${Object.keys(presets())
        .map(
          (k) =>
            `<div class="row"><button data-load="${esc(k)}">${esc(k)}</button><button class="icon" data-remove="${esc(k)}" title="Delete saved profile">${icon('trash-2')}</button></div>`
        )
        .join(
          ''
        )}<div class="grow"></div><button data-cancel>Revert</button><button data-save>Save profile</button><button data-done class="primary">Done</button></div></div>`;
    }
    body.oninput = (e) => {
      const a = e.target;
      if (!a.dataset.k) return;
      l[a.dataset.k] = a.type === 'checkbox' ? a.checked : a.type === 'color' ? a.value : +a.value;
      if (a.dataset.k === 'tracks' && a.value > 0) l.tracks = Math.max(32, l.tracks);
      apply();
    };
    body.onchange = () => F.refresh();
    body.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.theme) {
        for (const k of colors) l[k] = themes[d.theme][k];
      }
      if (d.move != null || d.down != null) {
        const i = +(d.move ?? d.down),
          j = d.move != null ? i - 1 : i + 1;
        [l.order[i], l.order[j]] = [l.order[j], l.order[i]];
      }
      if (d.cancel != null) change(initial);
      if (d.done != null || d.cancel != null) return body.close();
      if (d.save != null) await saveProfile();
      if (d.remove != null) {
        if (!(await F.confirm('Delete this saved profile?'))) return;
        const all = presets();
        delete all[d.remove];
        F.set('profiles', all);
      }
      if (d.load != null) restoreProfile(d.load);
      apply();
      draw();
      F.refresh();
    };
    draw();
  }
  function split(id, dimension) {
    const handle = $(id);
    handle.onpointerdown = (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const rect = $('workspace').getBoundingClientRect();
      handle.onpointermove = (ev) => {
        const y = (ev.clientY - rect.y) / rect.height;
        const x = (ev.clientX - rect.x) / rect.width;
        F.layout[dimension] =
          dimension === 'height'
            ? Math.max(24, Math.min(74, (F.layout.timelineTop ? y : 1 - y) * 100))
            : Math.max(17, Math.min(35, (dimension === 'left' ? x : 1 - x) * 100));
        root.style.setProperty('--' + dimension, F.layout[dimension] + '%');
      };
      handle.onlostpointercapture = () => {
        handle.onpointermove = null;
        apply();
        F.refresh();
      };
    };
  }
  F.workspace = () => {
    split('leftSplit', 'left');
    split('rightSplit', 'right');
    split('vertSplit', 'height');
    for (const id of panels) {
      const head = document.querySelector(`[data-pane="${id}"]`);
      head.ondragstart = (e) => {
        e.dataTransfer.setData('application/x-panel', id);
      };
      const target = $(id);
      target.ondragover = (e) => {
        if (e.dataTransfer.types.includes('application/x-panel')) {
          e.preventDefault();
          target.classList.add('target');
        }
      };
      target.ondragleave = () => target.classList.remove('target');
      target.ondrop = (e) => {
        const key = e.dataTransfer.getData('application/x-panel');
        if (!panels.includes(key)) return;
        e.preventDefault();
        target.classList.remove('target');
        change({ order: F.layout.order.map((k) => (k === id ? key : k === key ? id : k)) });
      };
    }
    $('mobileTabs').innerHTML = [
      ['library', 'Media', 'files'],
      ['monitor', 'Preview', 'monitor-play'],
      ['inspector', 'Inspector', 'sliders-horizontal'],
      ['mixer', 'Mixer', 'audio-lines'],
      ['poster', 'Cover', 'image'],
      ['flows', 'Flows', 'workflow'],
    ]
      .map(
        ([k, t, i]) =>
          `<button class="ghost" ${panels.includes(k) ? 'data-panel' : 'data-do'}="${k}">${icon(i, 17)}${t}</button>`
      )
      .join('');
    $('mobileTabs').onclick = (e) => {
      const p = e.target.closest('[data-panel]')?.dataset.panel;
      if (p) F.mobile(p);
    };
    apply();
    F.mobile(mobile);
  };
})();
