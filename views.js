(() => {
  'use strict';
  const { icon, esc, $ } = F;
  const { catalog } = F.parts;
  const originals = {
    preview: $('monitor'),
    library: $('library'),
    inspector: $('inspector'),
    timeline: $('timeline'),
  };
  const templates = {};
  for (const k of ['library', 'inspector']) {
    const el = originals[k].cloneNode(true);
    for (const child of [el, ...el.querySelectorAll('[id]')]) {
      child.dataset.ref = child.id;
      child.removeAttribute('id');
    }
    templates[k] = el;
  }
  const cache = new Map();
  const used = new Map();
  const primary = new Map();
  const editorKind = { effects: 'library', effectEdit: 'inspector', visual: 'inspector', audioClip: 'inspector' };
  const events = (el, fn) => {
    el.addEventListener('refresh', fn);
    fn();
  };
  function extra(el, item, level) {
    const kind = item.kind;
    const type = editorKind[kind] || kind;
    if (templates[type]) {
      const template = templates[type].cloneNode(true);
      el.classList.add('dk-native');
      el.append(template);
      if (type === 'library') {
        const library = F.makeLibrary(template, item);
        if (kind === 'effects') template.querySelector('.rail').hidden = true;
        library.bin(kind === 'effects' ? 'effects' : 'media');
        events(el, library.refreshBin);
      } else {
        const tab = { visual: 'video', audioClip: 'audio', effectEdit: 'effects' }[kind];
        const instance = F.makeInspector(template, { ...item, tab });
        if (tab) template.querySelector('.tabbar').hidden = true;
        if (item.clipId) template.querySelector('[data-do="clipMenu"]').hidden = true;
        events(el, () => instance.inspector());
      }
      return;
    }
    if (kind === 'timeline' || kind === 'overview') {
      const timeline = F.makeTimeline();
      timeline.basic(level === 'simple' || kind === 'overview');
      el.classList.add('dk-timeline');
      events(el, () => timeline.mount(el));
      el.addEventListener('tick', () => timeline.tick());
      if (item.range?.length) timeline.setRange(...item.range);
      if (kind === 'overview') {
        const map = el.querySelector('.ft-map');
        const draw = () => {
          const [start, width] = F.timeline.range(),
            d = (F.duration() || 10) * 1.035;
          const box = map.querySelector('.ft-window');
          box.style.left = (100 * start) / d + '%';
          box.style.width = (100 * width) / d + '%';
        };
        map.addEventListener(
          'pointerdown',
          (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            const rect = map.getBoundingClientRect(),
              startX = e.clientX,
              d = (F.duration() || 10) * 1.035;
            const [start, width] = F.timeline.range(),
              edge = e.target.dataset.handle;
            const drag = (ev) => {
              const dx = ((ev.clientX - startX) * d) / rect.width;
              if (edge === 'left') F.timeline.setRange(start + dx, width - dx);
              else if (edge === 'right') F.timeline.setRange(start, width + dx);
              else F.timeline.setRange(((ev.clientX - rect.left) * d) / rect.width - width / 2, width);
              draw();
            };
            map.setPointerCapture(e.pointerId);
            map.onpointermove = drag;
            map.onlostpointercapture = () => {
              map.onpointermove = null;
            };
            if (!edge) drag(e);
          },
          true
        );
        const interval = setInterval(draw, 180);
        return () => {
          clearInterval(interval);
          timeline.destroy();
        };
      }
      return () => {
        item.range = timeline.range();
        timeline.destroy();
      };
    }
    if (kind === 'archive' || kind === 'tray') {
      el.classList.add('section');
      const archive = kind === 'archive';
      const bytes = (n) =>
        n < 1024
          ? n + ' B'
          : n < 1048576
            ? (n / 1024).toFixed(1) + ' KiB'
            : n < 1073741824
              ? (n / 1048576).toFixed(1) + ' MiB'
              : (n / 1073741824).toFixed(2) + ' GiB';
      el.innerHTML = `<div class="stack">${
        archive
          ? '<select aria-label="Media included"><option value="all">Entire media library</option><option value="used">Only sources in this project</option></select><div class="row wrap"><button data-zip class="primary">Save archive</button><button data-relink>Relink</button></div><span class="muted">Stores the edit and originals in one ZIP. For large projects use a linked project file.</span>'
          : '<div class="row wrap"><button data-files class="primary">Files</button><button data-folder>Folder</button><button data-proxy>Proxies</button></div><select aria-label="File type"><option value="all">All new files</option><option value="video">Videos</option><option value="audio">Audio</option><option value="image">Images</option></select><input type="search" placeholder="Filter by name or folder" aria-label="Filter imports">'
      }
    <strong data-summary></strong><div class="stack" data-table></div></div>`;
      const select = el.querySelector('select'),
        summary = el.querySelector('[data-summary]'),
        table = el.querySelector('[data-table]');
      function render() {
        const all = archive
          ? F.archivePlan(select.value === 'used').media
          : (F.recentImports || []).map((id) => F.asset(id)).filter(Boolean);
        const search = el.querySelector('input')?.value.toLowerCase() || '';
        const items = archive
          ? all
          : all.filter(
              (a) =>
                (select.value === 'all' || select.value === a.type) &&
                (a.path || a.name).toLowerCase().includes(search)
            );
        const size = (a) => a.file?.size || a.size || 0;
        const total = items.reduce((s, a) => s + size(a), 0);
        const offline = items.filter((a) => !F.asset(a.id)?.file).length;
        summary.textContent =
          !archive && !all.length
            ? 'Your latest import will appear here.'
            : items.length + ' files · ' + bytes(total) + (offline ? ' · ' + offline + ' missing' : '');
        if (archive) el.querySelector('[data-zip]').disabled = !!offline || total > 4200000000;
        if (archive && total > 4200000000) summary.textContent += ' · Too large for a ZIP';
        const counts = new Map();
        const key = (a) => a.name + '|' + size(a);
        for (const a of F.assets.values()) counts.set(key(a), (counts.get(key(a)) || 0) + 1);
        table.innerHTML = items
          .map(
            (a) =>
              `<div class="row" style="align-items:center"><div class="grow" style="overflow-wrap:anywhere;min-width:0">${esc(level === 'professional' ? a.path || a.name : a.name)}<br><small class="muted">${!F.asset(a.id)?.file ? 'Missing · ' : ''}${bytes(size(a))}${level !== 'simple' && counts.get(key(a)) > 1 ? ' · Possible duplicate' : ''}</small></div>${archive ? '' : '<button data-add="' + esc(a.id) + '" title="Add at playhead">' + icon('plus') + '</button>'}</div>`
          )
          .join('');
      }
      el.oninput = render;
      el.onclick = async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        try {
          if (b.hasAttribute('data-zip')) await F.saveProject(false, true, select.value === 'used');
          if (b.hasAttribute('data-relink')) F.relink();
          if (b.hasAttribute('data-files')) await F.pickFiles();
          if (b.hasAttribute('data-folder')) await F.pickFiles(true);
          if (b.hasAttribute('data-proxy')) F.proxy.open();
          if (b.dataset.add) F.add(b.dataset.add, undefined, F.t);
        } catch (err) {
          F.error(err);
        }
      };
      events(el, render);
      return;
    }
    if (kind === 'markers') {
      el.classList.add('section');
      events(el, () => {
        el.innerHTML = `<div class="stack"><button data-new>${icon('bookmark-plus')} Add marker</button>${F.p.markers.map((m, i) => `<button data-go="${i}">${F.time(m.time)} · ${esc(m.name)}</button>`).join('')}</div>`;
      });
      el.onclick = async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-new')) {
          const time = F.t,
            name = await F.ask('Marker name', 'Marker ' + (F.p.markers.length + 1));
          if (name) {
            F.p.markers.push({ id: F.id(), time, name, color: '#51ccad' });
            F.commit('Add marker');
          }
        } else F.seek(F.p.markers[+b.dataset.go].time);
      };
      return;
    }
    function bar() {
      return `<div class="dk-transport"><button data-do="jump" class="ghost dk-clock"></button>${
        kind === 'timecode'
          ? ''
          : [
              ['prev', 'step-back'],
              ['play', 'play'],
              ['next', 'step-forward'],
              ['loop', 'repeat'],
              ['ab', 'ellipsis'],
            ]
              .map(([id, g]) => `<button class="ghost icon" data-do="${id}" title="${id}">${icon(g)}</button>`)
              .join('')
      }</div>`;
    }
    const picture = kind === 'preview' || kind === 'program';
    el.classList.add('dk-viewer');
    el.innerHTML = (picture ? '<canvas></canvas>' : '') + (kind === 'program' ? '' : bar());
    const canvas = el.querySelector('canvas'),
      clock = el.querySelector('.dk-clock'),
      play = el.querySelector('[data-do="play"]');
    if (canvas) {
      canvas.ondblclick = () => {
        const doc = canvas.ownerDocument;
        if (doc.fullscreenElement) doc.exitFullscreen();
        else canvas.requestFullscreen().catch(F.error);
      };
      canvas.onclick = () => F.play();
    }
    function tick() {
      if (canvas) {
        const original = $('picture');
        if (canvas.width !== original.width || canvas.height !== original.height) {
          canvas.width = original.width;
          canvas.height = original.height;
        }
        canvas.getContext('2d').drawImage(original, 0, 0);
      }
      if (clock) clock.textContent = F.time(F.t);
      if (play && play.dataset.state !== String(F.playing)) {
        play.innerHTML = icon(F.playing ? 'pause' : 'play');
        play.dataset.state = String(F.playing);
      }
    }
    el.addEventListener('tick', tick);
    tick();
  }
  function dispose(id) {
    const entry = cache.get(id);
    if (!entry) return;
    cache.delete(id);
    if (entry.main) {
      primary.delete(entry.kind);
      entry.el.querySelector('.dk-handle')?.remove();
      $('parking').append(entry.el);
    } else {
      entry.el.dispatchEvent(new Event('dispose'));
      if (typeof entry.cleanup === 'function') entry.cleanup();
      entry.el.remove();
    }
  }
  function place(slot, item, handle) {
    const kind = item.kind,
      info = catalog[kind],
      level = item.detail || F.layout.detail;
    const signature = JSON.stringify([kind, level, item.view, item.clipId, item.trackId]);
    let entry = cache.get(item.id);
    if (entry && (entry.signature !== signature || entry.item !== item)) {
      dispose(item.id);
      entry = null;
    }
    let init = false;
    if (!entry) {
      const main = !!originals[kind] && !primary.has(kind) && !item.clipId;
      const el = main ? originals[kind] : document.createElement('div');
      if (main) primary.set(kind, item.id);
      else el.className = 'dk-content';
      entry = { item, el, signature, main, kind };
      cache.set(item.id, entry);
      init = true;
    }
    used.set(item.id, entry);
    const el = entry.el;
    slot.dataset.detail = el.dataset.detail = level;
    el.dataset.kind = kind;
    if (item.trackId) el.dataset.trackId = item.trackId;
    if (item.clipId) el.dataset.clipId = item.clipId;
    if (entry.main) {
      slot.append(el);
      const head = el.querySelector('.pane-title');
      if (head) {
        head.querySelector('.dk-handle')?.remove();
        head.prepend(handle);
        const label = head.querySelector('strong');
        if (kind !== 'library') label.textContent = item.label || info.label;
      } else {
        slot.classList.add('dk-main-time');
        slot.prepend(handle);
      }
      if (kind === 'timeline') F.timeline.basic(level === 'simple');
      if (kind === 'library' && item.view && item.view !== 'auto') F.layout.list = item.view === 'list';
      return;
    }
    const top = document.createElement('div');
    top.className = 'dk-heading';
    top.append(handle);
    const name = document.createElement('strong');
    name.textContent = item.label || F.toolFace?.(kind, item.id)?.name || info.label;
    top.append(name);
    if (item.clipId || item.trackId) top.insertAdjacentHTML('beforeend', icon('lock', 13));
    slot.append(top, el);
    if (!init) return;
    const mount = {
      picture: F.picture,
      delivery: F.delivery,
      sound: F.sound.mountDesk,
      tools: F.toolsDesk,
      story: F.story,
    }[info.engine];
    try {
      entry.cleanup = info.engine === 'core' ? extra(el, item, level) : mount(el, kind, level, item);
    } catch (e) {
      console.error(kind, e);
      el.textContent = 'Could not open ' + info.label + ' · ' + e.message;
    }
  }
  function refresh() {
    for (const entry of used.values()) {
      if (!entry.main) entry.el.dispatchEvent(new Event('refresh'));
    }
  }
  function begin(visible) {
    used.clear();
    for (const id of [...primary.values()]) if (!visible.has(id)) dispose(id);
  }
  function end(existing) {
    for (const [id, entry] of cache) {
      if (used.has(id)) continue;
      if (
        !existing.has(id) ||
        entry.main ||
        !['thumbnail', 'workflows', 'story', 'source', 'custom', 'actions'].includes(entry.kind)
      )
        dispose(id);
      else $('parking').append(entry.el);
    }
  }
  function tick() {
    for (const entry of used.values()) {
      if (!entry.main && entry.el.isConnected) entry.el.dispatchEvent(new Event('tick'));
    }
  }
  F.views = {
    begin,
    end,
    place,
    tick,
    refresh,
    clear() {
      for (const id of [...cache.keys()]) dispose(id);
    },
  };
})();
