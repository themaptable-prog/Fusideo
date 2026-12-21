(function () {
  'use strict';
  const { esc, icon } = F;
  const levels = ['simple', 'intermediate', 'professional'];
  const bounded = (n, a, b) => Math.max(a, Math.min(n, b));
  const decimal = (n) => Math.round(n * 100) / 100;
  const text = (s, max = 64) =>
    String(s ?? '')
      .trim()
      .slice(0, max);
  const sourceList = () => Array.from(F.assets.values()).filter((a) => !a.temporary);
  const button = (name, label, symbol, style = '') =>
    `<button type="button" class="${style}" data-tool="${esc(name)}">${symbol ? icon(symbol) : ''}${esc(label)}</button>`;
  const tool = (name, label, symbol) =>
    `<button type="button" class="icon ghost" data-tool="${esc(name)}" title="${esc(label)}" aria-label="${esc(label)}">${icon(symbol)}</button>`;
  const opts = (entries, value) =>
    entries
      .map(
        ([key, label]) =>
          `<option value="${esc(key)}" ${String(key) === String(value) ? 'selected' : ''}>${esc(label)}</option>`
      )
      .join('');
  const field = (label, inner) => `<label class="field"><small>${esc(label)}</small>${inner}</label>`;
  const formatSize = (n) => {
    if (!Number.isFinite(n)) return 'Unavailable';
    const index = bounded(Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)), 0, 4);
    return decimal(n / 1024 ** index) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][index];
  };
  const download = (name, obj) =>
    F.download(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }), name);
  const row = (label, value) => `<div class="td-fact"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
  const catchErrors =
    (fn) =>
    async (...args) => {
      try {
        await fn(...args);
      } catch (error) {
        F.error(error);
      }
    };
  function readJSON(file) {
    if (!file || file.size > 524288) throw Error('Choose a Fusideo settings file under 512 KiB.');
    return file.text().then(JSON.parse);
  }
  const allActions = {
    offline: ['Installation & offline readiness', 'download'],
    workspace: ['Workspace and components', 'panels-top-left'],
    play: ['Play / pause', 'play', 'Space'],
    prev: ['Previous frame', 'step-back', 'ArrowLeft'],
    next: ['Next frame', 'step-forward', 'ArrowRight'],
    start: ['Go to start', 'skip-back', 'Home'],
    end: ['Go to end', 'skip-forward', 'End'],
    jump: ['Go to time', 'clock'],
    undo: ['Undo', 'undo-2', 'Ctrl+Z', () => F.undo()],
    redo: ['Redo', 'redo-2', 'Ctrl+Y', () => F.redo()],
    split: ['Split at playhead', 'scissors', 'S', () => F.split()],
    duplicate: ['Duplicate clips', 'copy-plus', 'Ctrl+D', () => F.duplicate()],
    repeat: ['Repeat clips', 'repeat'],
    remove: ['Delete clips', 'trash-2', 'Delete', () => F.deleteClips()],
    ripple: ['Delete and close gap', 'trash-2', 'Shift+Delete', () => F.deleteClips(true)],
    ab: ['Playback range', 'timer'],
    loop: ['Loop range', 'repeat-2', 'L'],
    markA: [
      'Set A',
      'flag',
      'I',
      () => {
        F.a = F.t;
        if (F.b <= F.a) F.b = null;
        F.refresh();
      },
    ],
    markB: [
      'Set B',
      'flag',
      'O',
      () => {
        F.b = F.t;
        if (F.a >= F.b) F.a = 0;
        F.refresh();
      },
    ],
    clearAB: [
      'Clear A/B',
      'x',
      null,
      () => {
        F.a = F.b = null;
        F.refresh();
      },
    ],
    fit: ['Fit timeline', 'maximize', null, () => F.timeline.fit()],
    zoomAB: ['Zoom to A/B', 'zoom-in', null, () => F.timeline.zoomAB()],
    trimAB: ['Trim to A/B', 'crop'],
    hideRange: ['Hide picture in A/B', 'eye-off'],
    muteRange: ['Mute in A/B', 'volume-x'],
    detach: ['Separate sound', 'unlink'],
    sync: ['Sync by waveform', 'audio-lines'],
    record: ['Record voiceover', 'mic'],
    addVideo: ['Add video track', 'video', null, () => F.addTrack('video')],
    addAudio: ['Add audio track', 'music', null, () => F.addTrack('audio')],
    fromClip: ['Save clip as workflow', 'workflow'],
    import: ['Import files', 'file-plus'],
    folder: ['Add folder', 'folder-plus'],
    save: ['Save project', 'save', 'Ctrl+S'],
    copy: ['Save a copy', 'copy'],
    archive: ['Archive with media', 'archive'],
    open: ['Open project', 'folder-open', 'Ctrl+O'],
    new: ['New project', 'file-plus'],
    settings: ['Project settings', 'settings'],
    relink: ['Relink sources', 'link'],
    meta: ['Project metadata', 'tags'],
    proxy: ['Preview proxies', 'layers'],
    captions: ['Export captions', 'captions'],
    export: ['Export media', 'download'],
    about: ['Help & shortcuts', 'circle-help'],
  };
  const synonyms = {
    play: 'pause watch preview',
    split: 'cut slice scissors',
    import: 'add media video pictures footage photos music',
    fit: 'reset zoom',
    archive: 'zip backup portable',
    remove: 'erase clear',
    eq: 'equalizer equaliser bass treble',
    panner: 'audio 3d room placement spatial surround',
    privacy: 'redact blur',
    thumbnail: 'poster cover',
    actions: 'toolbar buttons',
    custom: 'builder slider macro',
    library: 'files footage media bins',
  };
  function commands() {
    const items = Object.entries(allActions).map(([id, [label, symbol, key, fn]]) => ({
      id,
      label,
      icon: symbol,
      key,
      fn: fn || (() => F.command(id)),
      aliases: synonyms[id],
    }));
    for (const [name, d] of Object.entries(F.dock.catalog)) {
      items.push({
        id: 'view:' + name,
        label: d.label,
        icon: d.icon || 'panels-top-left',
        aliases: synonyms[name],
        fn: () => F.dock.show(name),
      });
    }
    return new Map(items.map((item) => [item.id, item]));
  }
  const run = catchErrors(async (id) => {
    const command = commands().get(id);
    if (!command) throw Error('Choose another command.');
    if (id === 'fromClip' && !F.clip()) throw Error('Select a clip to create a workflow.');
    await command.fn();
  });
  function shortcut(e) {
    const key = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    if (
      e.isComposing ||
      ['Shift', 'Alt', 'Meta', 'Control', 'CapsLock', 'Dead', 'Unidentified', 'Tab', 'Escape'].includes(key)
    )
      return '';
    return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', key]
      .filter(Boolean)
      .join('+');
  }
  let recording = null;
  const bound = new WeakSet();
  F.bindToolKeys = (doc) => {
    if (bound.has(doc)) return;
    bound.add(doc);
    doc.addEventListener(
      'keydown',
      (e) => {
        if (
          e.defaultPrevented ||
          recording ||
          e.target.closest?.('input,textarea,select,[contenteditable=true],dialog,[data-capture]') ||
          document.querySelector('dialog[open]') ||
          doc.querySelector('dialog[open]')
        )
          return;
        const key = shortcut(e);
        if (!key) return;
        const bindings = F.get('bindings', {});
        if (!Object.hasOwn(bindings, key)) return;
        if (e.target.closest?.('button') && ['Space', 'Enter'].includes(key)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) run(bindings[key]);
      },
      true
    );
  };
  F.bindToolKeys(document);

  // MIDI is opt-in for the current session. Note-off, clock and transport packets
  // never act as button presses. A learning event is consumed before dispatch.
  let midi = null,
    learnNote = null;
  const midiChanges = new EventTarget();
  const midiDevices = new Set();
  function handleNote(event) {
    const [status, note, velocity] = event.data;
    if (
      (status & 240) !== 144 ||
      velocity === 0 ||
      document.hidden ||
      recording ||
      document.querySelector('dialog[open]')
    )
      return;
    const key = 'MIDI ' + ((status & 15) + 1) + ' · ' + note;
    if (learnNote) {
      const assign = learnNote;
      learnNote = null;
      assign(key);
      midiChanges.dispatchEvent(new Event('change'));
      return;
    }
    const map = F.get('bindings', {});
    if (Object.hasOwn(map, key)) run(map[key]);
  }
  function connections() {
    for (const port of midiDevices) port.removeEventListener('midimessage', handleNote);
    midiDevices.clear();
    if (midi)
      for (const port of midi.inputs.values()) {
        if (port.state === 'disconnected') continue;
        port.addEventListener('midimessage', handleNote);
        midiDevices.add(port);
      }
    midiChanges.dispatchEvent(new Event('change'));
  }
  async function toggleMidi() {
    if (midi) {
      midi.removeEventListener('statechange', connections);
      midi = null;
      learnNote = null;
    } else {
      midi = await navigator.requestMIDIAccess({ sysex: false });
      midi.addEventListener('statechange', connections);
    }
    connections();
  }
  function actionSelect(items, id) {
    const group = (select) =>
      Array.from(items.values())
        .filter((i) => i.id.startsWith('view:') === select)
        .map((i) => [i.id, i.label]);
    return `<optgroup label="Editor commands">${opts(group(false), id)}</optgroup><optgroup label="Open component">${opts(group(true), id)}</optgroup>`;
  }
  function searchTools(ctx, bindings) {
    const { panel, detail, listeners } = ctx;
    let filter = '',
      selected = 'play',
      capturing = false;
    const commandMap = commands();
    panel.innerHTML = `<div class="td-row"><input class="grow" type="search" placeholder="Find actions and components" aria-label="Search commands">${tool('clear', 'Clear search', 'x')}</div>
  <div class="td-row td-choice"><button data-type="all" class="chosen">All</button><button data-type="actions">Actions</button><button data-type="panels">Components</button>${bindings ? '<button data-type="assigned">Assigned</button>' : ''}</div>
  <div data-config></div><div class="td-results"></div>`;
    const search = panel.querySelector('input'),
      list = panel.querySelector('.td-results'),
      config = panel.querySelector('[data-config]');
    let mode = 'all';
    const assignKey = catchErrors(async (key) => {
      const action = selected;
      const assigned = F.get('bindings', {});
      const collision = assigned[key] || [...commandMap.values()].find((i) => i.key === key)?.id;
      if (
        collision &&
        collision !== action &&
        !(await F.confirm(
          'Reassign ' +
            key +
            ' from ' +
            commandMap.get(collision)?.label +
            ' to ' +
            commandMap.get(action)?.label +
            '?'
        ))
      )
        return;
      F.set('bindings', { ...F.get('bindings', {}), [key]: action });
    });
    const assignNote = (key) => assignKey(key).finally(refresh);
    const showBindings = () => {
      if (!bindings) return;
      const assigned = F.get('bindings', {});
      const item = commandMap.get(selected);
      const own = Object.entries(assigned).filter(([, id]) => id === selected);
      config.innerHTML = `<section class="td-tile"><strong>${esc(item.label)}</strong>
    <button data-capture data-tool="capture" class="${capturing ? 'chosen' : 'primary'}">${icon('keyboard')}${capturing ? 'Press shortcut · Esc cancels' : 'Record shortcut'}</button>
    ${detail === 'professional' && navigator.requestMIDIAccess ? `<div class="td-row">${button('midi', midi ? 'Disconnect MIDI' : 'Connect MIDI', 'piano')}${midiDevices.size ? button('learn', learnNote === assignNote ? 'Cancel note capture' : 'Learn note', 'music') : ''}</div>${midi ? `<small>${midiDevices.size ? esc([...midiDevices].map((port) => port.name).join(' · ')) : 'Waiting for MIDI input'}</small>` : ''}` : ''}
    ${item.key ? `<small>Built in · ${esc(item.key)}</small>` : ''}${own.map(([key]) => `<div class="td-row"><kbd class="grow">${esc(key)}</kbd>${tool('unbind:' + key, 'Remove shortcut', 'x')}</div>`).join('')}
    ${detail !== 'simple' ? `<div class="td-row">${button('export', 'Export', 'download')}${button('import', 'Import', 'upload')}<input hidden type="file" accept=".json"></div>` : ''}</section>`;
      const file = panel.querySelector('[type=file]');
      if (file)
        file.onchange = catchErrors(async () => {
          const data = await readJSON(file.files[0]);
          if (
            data.type !== 'Fusideo bindings' ||
            !Array.isArray(data.list) ||
            data.list.some(
              (x) => !Array.isArray(x) || typeof x[0] !== 'string' || x[0].length > 50 || !commandMap.has(x[1])
            )
          )
            throw Error('Choose a valid Fusideo bindings file.');
          if (await F.confirm('Replace the current custom shortcuts?')) {
            F.set('bindings', Object.fromEntries(data.list));
            refresh();
          }
        });
    };
    function drawList() {
      const assigned = F.get('bindings', {});
      const words = filter.trim().toLowerCase().split(/\s+/);
      const found = [...commandMap.values()].filter((item) => {
        const view = item.id.startsWith('view:');
        if (
          (mode === 'actions' && view) ||
          (mode === 'panels' && !view) ||
          (mode === 'assigned' && !Object.values(assigned).includes(item.id))
        )
          return false;
        const value = [item.label, item.id, item.aliases, item.key].join(' ').toLowerCase();
        return words.every((word) => value.includes(word));
      });
      list.innerHTML =
        found
          .map((item) => {
            const keys = Object.entries(assigned)
              .filter(([, id]) => id === item.id)
              .map(([key]) => key);
            if (!keys.length && item.key && !Object.hasOwn(assigned, item.key)) keys.push(item.key);
            return `<button data-action-id="${esc(item.id)}" class="${bindings && selected === item.id ? 'chosen' : 'ghost'}" title="${item.id.startsWith('view:') ? 'Show component' : 'Editor action'}">${icon(item.icon)}<span>${esc(item.label)}</span>${keys.length && detail !== 'simple' ? `<kbd>${esc(keys.join(' · '))}</kbd>` : ''}</button>`;
          })
          .join('') || '<small>No matching commands.</small>';
    }
    function refresh() {
      showBindings();
      drawList();
    }
    const stop = () => {
      if (recording === panel) recording = null;
      capturing = false;
    };
    listeners('keydown', (e) => {
      if (capturing && e.target.matches('[data-capture]')) {
        e.preventDefault();
        e.stopPropagation();
        const key = shortcut(e);

        if (['Escape', 'Tab'].includes(e.key)) {
          stop();
          return refresh();
        }
        if (!key) return;
        stop();
        assignKey(key).finally(refresh);
      } else if (e.target === search && e.key === 'Enter') {
        e.preventDefault();
        list.querySelector('button')?.click();
      }
    });
    listeners('focusout', (e) => {
      if (capturing && e.target.matches('[data-capture]')) {
        stop();
        e.target.textContent = 'Record shortcut';
      }
    });
    listeners('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.type) {
        mode = b.dataset.type;
        panel.querySelectorAll('[data-type]').forEach((el) => el.classList.toggle('chosen', el === b));
        drawList();
        return;
      }
      if (b.dataset.actionId) {
        if (bindings) {
          if (learnNote === assignNote) learnNote = null;
          selected = b.dataset.actionId;
          refresh();
        } else run(b.dataset.actionId);
        return;
      }
      const action = b.dataset.tool;
      if (action === 'clear') {
        search.value = filter = '';
        drawList();
        search.focus();
      }
      if (action === 'midi') toggleMidi().catch(F.error);
      if (action === 'learn') {
        learnNote = learnNote === assignNote ? null : assignNote;
        midiChanges.dispatchEvent(new Event('change'));
      }
      if (action === 'capture') {
        if (learnNote === assignNote) learnNote = null;
        capturing = true;
        recording = panel;
        b.textContent = 'Press shortcut · Esc cancels';
        b.focus();
      }
      if (action?.startsWith('unbind:')) {
        const map = F.get('bindings', {});
        delete map[action.slice(7)];
        F.set('bindings', map);
        refresh();
      }
      if (action === 'export')
        download('Fusideo-shortcuts.json', {
          type: 'Fusideo bindings',
          list: Object.entries(F.get('bindings', {})),
        });
      if (action === 'import') panel.querySelector('[type=file]').click();
    });
    search.oninput = () => {
      filter = search.value;
      drawList();
    };
    refresh();
    if (bindings) midiChanges.addEventListener('change', showBindings);
    return () => {
      stop();
      midiChanges.removeEventListener('change', showBindings);
      if (learnNote === assignNote) learnNote = null;
    };
  }

  // Each macro updates a list of existing project fields in a single undo step.
  const picture = {
    scale: ['Scale', 1, 300, 100, '%'],
    opacity: ['Opacity', 0, 100, 100, '%'],
    rotation: ['Rotation', -180, 180, 0, '°'],
    x: ['Horizontal offset', -4096, 4096, 0, 'px'],
    y: ['Vertical offset', -4096, 4096, 0, 'px'],
  };
  const mix = {
    gain: ['Level', -90, 24, 0, 'dB'],
    pan: ['Pan', -100, 100, 0, ''],
    width: ['Width', 0, 200, 100, '%'],
    depth: ['Depth', 0, 100, 0, '%'],
    bass: ['LFE send', 0, 100, 0, '%'],
    centre: ['Centre send', 0, 100, 0, '%'],
    room: ['Room', 0, 100, 0, '%'],
    ratio: ['Compression', 1, 20, 1, '×'],
    makeup: ['Makeup gain', -12, 18, 0, 'dB'],
    threshold: ['Threshold', -60, 0, -18, 'dB'],
    highPass: ['High pass', 0, 2500, 0, 'Hz'],
    lowPass: ['Low pass', 200, 20000, 20000, 'Hz'],
  };
  const scopes = { picture: 'Picture', clip: 'Clip audio', track: 'Track audio', master: 'Master' };
  const params = new Map();
  for (const [scope, title] of Object.entries(scopes)) {
    for (const [key, [name, min, max, initial, unit]] of Object.entries(scope === 'picture' ? picture : mix)) {
      params.set(scope + '.' + key, { scope, key, label: title + ' · ' + name, min, max, initial, unit });
    }
  }
  const curves = { linear: 'Linear', in: 'Ease in', out: 'Ease out', smooth: 'Smooth' };
  function blend(x, curve) {
    if (curve === 'in') return x * x;
    if (curve === 'out') return x * (2 - x);
    if (curve === 'smooth') return x * x * (3 - 2 * x);
    return x;
  }
  function target(id, o) {
    const { scope, key, initial } = params.get(id);
    const clip = o.clipId ? F.p.clips.find((c) => c.id === o.clipId) : F.clip();
    const track = o.trackId ? F.p.tracks.find((t) => t.id === o.trackId) : F.trackOf(clip);
    const owner = scope === 'master' ? F.p.master : scope === 'track' ? track : clip;
    if (!owner || (scope !== 'master' && (scope === 'track' ? track : F.trackOf(clip))?.locked)) return null;
    if (scope === 'picture' && F.trackOf(clip)?.type !== 'video') return null;
    if (scope === 'clip' && !F.asset(clip?.assetId)?.hasAudio) return null;
    if (['depth', 'bass', 'centre'].includes(key) && F.sound.channels(F.p) < 6) return null;
    const data = scope === 'master' || scope === 'picture' ? owner : owner.audio;
    if (data?.keys?.[key]?.length) return null;
    return {
      value: data?.[key] ?? initial,
      set(value) {
        const dst = scope === 'master' || scope === 'picture' ? owner : (owner.audio ??= {});
        dst[key] = value;
      },
    };
  }
  const mapping = (id = 'master.gain', from, to, curve = 'linear') => {
    const spec = params.get(id);
    return { id, from: from ?? spec.min, to: to ?? spec.max, curve };
  };
  const slider = (label, maps) => ({ label, maps, level: 0, group: '' });
  const makeButton = (action, group = '') => ({ action, group, level: 0, label: '' });
  function starter(kind) {
    if (kind === 'actions')
      return {
        name: 'Quick actions',
        icon: 'zap',
        colour: '',
        view: 'wrap',
        items: ['import', 'play', 'split', 'duplicate', 'undo', 'redo', 'export']
          .map((id) => makeButton(id))
          .concat(['zoomAB', 'fit', 'ab', 'loop', 'trimAB'].map((id) => makeButton(id, 'Timing'))),
      };
    return {
      name: 'My controls',
      icon: 'sliders-horizontal',
      colour: '',
      view: 'rows',
      items: [
        slider('Master volume', [mapping('master.gain', -60, 6)]),
        slider('Enlarge & turn', [
          mapping('picture.scale', 100, 150),
          mapping('picture.rotation', 0, 8, 'smooth'),
        ]),
        slider('Clip balance', [mapping('clip.pan')]),
        makeButton('play'),
        makeButton('undo'),
        makeButton('view:mixer'),
      ],
    };
  }
  function cleanPreset(draft, actions) {
    if (!draft || !Array.isArray(draft.items) || draft.items.length > 100)
      throw Error('Choose a panel with up to 100 controls.');
    const d = {
      name: text(draft.name) || 'New panel',
      icon: /^[a-z0-9-]{1,60}$/.test(draft.icon) ? draft.icon : 'zap',
      colour: /^#[a-f0-9]{6}$/i.test(draft.colour) ? draft.colour : '',
      view: ['rows', 'wrap', 'icons'].includes(draft.view) ? draft.view : 'wrap',
    };
    d.items = draft.items.map((item) => {
      const entry = {
        label: text(item.label),
        group: text(item.group, 48),
        level: [0, 1, 2].includes(item.level) ? item.level : 0,
      };
      if (item.action && actions.has(item.action)) return { ...entry, action: item.action };
      if (!Array.isArray(item.maps) || !item.maps.length || item.maps.length > 16)
        throw Error('A panel control needs a valid action or 1–16 parameters.');
      if (!entry.label) entry.label = 'Control';
      const seen = new Set();
      entry.maps = item.maps.map((m) => {
        const spec = params.get(m.id);
        if (
          !spec ||
          seen.has(m.id) ||
          ![m.from, m.to].every((n) => Number.isFinite(n) && n >= spec.min && n <= spec.max) ||
          m.from === m.to
        )
          throw Error('Give each parameter a unique, non-zero range within its bounds.');
        seen.add(m.id);
        return mapping(m.id, m.from, m.to, Object.hasOwn(curves, m.curve) ? m.curve : 'linear');
      });
      return entry;
    });
    return d;
  }
  function customTools(ctx, kind) {
    const { panel, detail, options, listeners } = ctx;
    const actions = commands();
    const viewKey = kind + '-' + String(options.id || 'default');
    const stored = F.get('toolViews', {})[viewKey];
    let data = starter(kind);
    if (stored)
      try {
        data = cleanPreset(stored, actions);
      } catch {}
    let editing = false,
      group = '',
      expanded = -1,
      backup;
    const saved = () => F.get('toolPresets', []);
    const persist = () => F.set('toolViews', { ...F.get('toolViews', {}), [viewKey]: data });
    const style = () => {
      if (data.colour) panel.style.setProperty('--td-colour', data.colour);
      else panel.style.removeProperty('--td-colour');
    };
    const itemName = (item) => item.label || actions.get(item.action)?.label || 'Control';
    const display = () => {
      style();
      const items = data.items
        .map((item, i) => ({ ...item, i }))
        .filter((item) => item.level <= levels.indexOf(detail));
      const groups = Array.from(new Set(items.map((item) => item.group).filter(Boolean)));
      if (!groups.includes(group)) group = '';
      const cards = items
        .filter((item) => !item.group || item.group === group)
        .map((item) => {
          const name = itemName(item),
            action = actions.get(item.action);
          if (action)
            return `<button type="button" data-tool="action:${item.i}" aria-label="${esc(name)}" title="${esc(name)}" class="td-command ${data.view === 'icons' ? 'icon' : ''}">${icon(action.icon, 17)}${data.view === 'icons' ? '' : esc(name)}</button>`;
          const state = item.maps.map((m) => target(m.id, options));
          const disabled = state.some((t) => !t);
          // Derive the knob position from the first mapping, including inversions.
          // Show all mapped values so independent changes remain visible.
          const first = item.maps[0],
            now = state[0]?.value ?? first.from;
          let low = 0,
            high = 1;
          for (let j = 0; j < 14; j++) {
            const mid = (low + high) / 2;
            if (blend(mid, first.curve) < (now - first.from) / (first.to - first.from)) low = mid;
            else high = mid;
          }
          const shown = disabled
            ? 'Inactive'
            : state.map((t, i) => decimal(t.value) + params.get(item.maps[i].id).unit).join(' · ');
          return `<label class="td-slider"><span class="td-row"><b class="grow">${esc(name)}</b><output>${esc(shown)}</output></span>
     <input type="range" min="0" max="1000" value="${Math.round((low + high) * 500)}" data-slider="${item.i}" aria-label="${esc(name)}" ${disabled ? 'disabled' : ''}>
     ${disabled || detail === 'professional' ? `<small>${esc(item.maps.map((m) => params.get(m.id).label).join(' + '))}${disabled ? ' · Check selection, track lock, existing automation or speaker layout.' : ''}</small>` : ''}</label>`;
        })
        .join('');
      panel.innerHTML = `<div class="td-row"><span class="td-accent">${icon(data.icon, 18)}</span><strong class="grow">${esc(data.name)}</strong>${tool('build', 'Edit controls', 'pencil')}</div>
   ${groups.length ? `<div class="td-row">${['', ...groups].map((g, i) => button('group:' + i, g || 'Main', null, g === group ? 'chosen' : '')).join('')}</div>` : ''}
   <div class="td-controls td-${data.view}">${cards || '<small>Edit controls to add items at this level.</small>'}</div>`;
      panel.querySelectorAll('[data-tool^="group:"]').forEach((b, i) => {
        b.onclick = () => {
          group = groups[i - 1] || '';
          display();
        };
      });
    };
    const drawMap = (m, j) => {
      const spec = params.get(m.id);
      const range = (k) =>
        field(
          k === 'from' ? 'From' : 'To',
          `<input type="number" step="any" required data-map-key="${k}" min="${spec.min}" max="${spec.max}" value="${m[k]}">`
        );
      return `<div class="td-tile" data-map="${j}"><div class="td-row"><select class="grow" data-map-key="id" aria-label="Parameter">${opts(
        [...params].map(([key, s]) => [key, s.label]),
        m.id
      )}</select>${tool('removeMap:' + j, 'Remove parameter', 'x')}</div>
      <div class="td-grid">${range('from')}${range('to')}</div>
      <select data-map-key="curve" aria-label="Response">${opts(Object.entries(curves), m.curve)}</select></div>`;
    };
    const itemEditor = (item, i) => {
      const move = (dir, enabled) => (enabled ? tool(dir + ':' + i, 'Move ' + dir, 'arrow-' + dir) : '');
      const controls = item.maps
        ? item.maps.map(drawMap).join('') + button('map', 'Link parameter', 'link')
        : field('Command', `<select data-item="action">${actionSelect(actions, item.action)}</select>`);
      return `<section class="td-tile">
      <div class="td-row">${button('toggle:' + i, itemName(item), i === expanded ? 'chevron-up' : 'chevron-down', 'grow ghost td-name')}${move('up', i > 0)}${move('down', i < data.items.length - 1)}${tool('remove:' + i, 'Remove control', 'x')}</div>
      ${
        expanded === i
          ? `${field('Button or slider label', `<input data-item="label" maxlength="64" value="${esc(item.label)}" placeholder="${esc(itemName(item))}">`)}
      ${field('Sublist · blank for all', `<input data-item="group" maxlength="48" value="${esc(item.group)}" placeholder="Main">`)}
      ${field(
        'Visible from',
        `<select data-item="level">${opts(
          [
            [0, 'Simple'],
            [1, 'Intermediate'],
            [2, 'Professional'],
          ],
          item.level
        )}</select>`
      )}
      ${controls}`
          : ''
      }</section>`;
    };
    const editor = () => {
      style();
      const scroll = panel.scrollTop;
      const icons = [
        'zap',
        'panels-top-left',
        'audio-lines',
        'sliders-horizontal',
        'workflow',
        'list',
        'music',
        'clapperboard',
        'film',
        'pen-tool',
        'scissors',
        'wand-sparkles',
        'star',
        'palette',
        'headphones',
        'video',
        'monitor',
      ];
      panel.innerHTML = `<div class="td-pin td-row">${button('cancel', 'Cancel', null, 'ghost')}${button('done', 'Apply', 'check', 'primary grow')}</div>
    <div class="td-row"><select data-preset class="grow" aria-label="Load preset"><option value="">Load a saved panel…</option>${opts(
      saved().map((p, i) => [i, p.name]),
      ''
    )}</select>${tool('forget', 'Delete a saved preset', 'trash-2')}</div>
    <div class="td-row"><input class="grow" data-prop="name" aria-label="Title" maxlength="64" value="${esc(data.name)}"><input type="color" aria-label="Accent" data-prop="colour" value="${data.colour || '#5ae5c5'}">${tool('theme', 'Use workspace accent', 'rotate-ccw')}</div>
    <div class="td-row">${icons.map((it) => `<button class="icon ${it === data.icon ? 'chosen' : 'ghost'}" data-tool="symbol:${it}" title="${it}">${icon(it)}</button>`).join('')}</div>
    <select data-prop="view" aria-label="Button layout">${opts(
      [
        ['rows', 'Vertical list'],
        ['wrap', 'Horizontal wrap'],
        ['icons', 'Icons only'],
      ],
      data.view
    )}</select>
    <div class="td-row">${button('save', 'Save preset', 'save')}${button('import', 'Import', 'upload')}${button('export', 'Export', 'download')}<input hidden type="file" accept=".json"></div>
    <div class="td-row">${button('add', 'Button', 'plus')}${button('slider', 'Slider', 'sliders-horizontal')}</div>
    ${data.items.map(itemEditor).join('')}`;
      panel.scrollTop = scroll;
      panel.querySelector('[type=file]').onchange = catchErrors(async (e) => {
        const file = await readJSON(e.target.files[0]);
        if (file.type !== 'Fusideo panel') throw Error('Choose a Fusideo panel file.');
        data = cleanPreset(file.panel, actions);
        expanded = -1;
        editor();
      });
    };
    listeners('input', (e) => {
      const el = e.target,
        d = el.dataset;
      if (d.slider !== undefined) {
        const item = data.items[Number(d.slider)];
        const paths = item.maps.map((m) => target(m.id, options));
        if (paths.some((p) => !p)) return display();
        F.pause();
        const labels = item.maps.map((m, i) => {
          const value = decimal(m.from + (m.to - m.from) * blend(+el.value / 1000, m.curve));
          paths[i].set(value);
          return value + params.get(m.id).unit;
        });
        el.closest('label').querySelector('output').textContent = labels.join(' · ');
        F.preview();
      }
      if (d.prop) {
        data[d.prop] = el.value;
        style();
      }
      const item = data.items[expanded];
      if (d.item) {
        item[d.item] = d.item === 'level' ? Number(el.value) : el.value;
        const header = panel.querySelector('[data-tool="toggle:' + expanded + '"]');
        if (header) header.innerHTML = icon('chevron-up') + esc(itemName(item));
      }
      if (d.mapKey) {
        const i = Number(el.closest('[data-map]').dataset.map);
        if (d.mapKey === 'id') {
          item.maps[i] = mapping(el.value);
          editor();
        } else item.maps[i][d.mapKey] = d.mapKey === 'curve' ? el.value : el.valueAsNumber;
      }
    });
    listeners('change', (e) => {
      const el = e.target;
      if (el.hasAttribute('data-slider')) F.commit(data.items[+el.dataset.slider].label);
      if (el.hasAttribute('data-preset') && el.value !== '') {
        data = cleanPreset(saved()[Number(el.value)], actions);
        expanded = -1;
        editor();
      }
    });
    listeners(
      'click',
      catchErrors(async (e) => {
        const hit = e.target.closest('[data-tool]');
        if (!hit) return;
        const [op, arg] = hit.dataset.tool.split(':'),
          i = Number(arg),
          items = data.items;
        if (op === 'action') return run(items[i].action);
        if (op === 'group') return;
        if (op === 'build') {
          backup = F.clone(data);
          editing = true;
          expanded = -1;
        }
        if (op === 'cancel' || op === 'done') {
          if (op === 'done') {
            data = cleanPreset(data, actions);
            if (!persist()) return;
            const { name, icon, colour } = data;
            document.dispatchEvent(
              new CustomEvent('toolface', { detail: { id: options.id, kind, name, icon, colour } })
            );
          } else data = backup;
          editing = false;
          display();
          return;
        }
        if (op === 'import') return panel.querySelector('[type=file]').click();
        if (op === 'export')
          return download('Fusideo-panel.json', { type: 'Fusideo panel', panel: cleanPreset(data, actions) });
        if (op === 'save') {
          const next = cleanPreset(data, actions);
          const presets = saved();
          if (
            presets.some((p) => p.name === next.name) &&
            !(await F.confirm('Replace “' + next.name + '” in the preset library?'))
          )
            return;
          if (F.set('toolPresets', [...presets.filter((p) => p.name !== next.name), next])) F.toast('Panel saved');
        }
        if (op === 'forget') {
          const presets = saved();
          if (!presets.length) return F.toast('Save a panel first.');
          const popup = F.dialog(
            'Delete saved panel',
            `<div class="stack">${presets.map((p, j) => button('forgetOne:' + j, p.name, 'trash-2')).join('')}</div>`
          );
          popup.onclick = catchErrors(async (ev) => {
            const b = ev.target.closest('button');
            if (!b) return;
            const item = presets[+b.dataset.tool.split(':')[1]];
            if (!(await F.confirm('Delete “' + item.name + '” from the preset library?'))) return;
            F.set(
              'toolPresets',
              saved().filter((p) => p.name !== item.name)
            );
            popup.close();
            editor();
          });
          return;
        }
        if (op === 'symbol') data.icon = arg;
        if (op === 'theme') data.colour = '';
        if (op === 'add' || op === 'slider') {
          if (items.length >= 100) return F.toast('This panel has 100 controls.');
          items.push(op === 'add' ? makeButton('play') : slider('New control', [mapping()]));
          expanded = items.length - 1;
        }
        if (op === 'toggle') expanded = i === expanded ? -1 : i;
        if (op === 'remove') {
          items.splice(i, 1);
          expanded = -1;
        }
        if (op === 'up' || op === 'down') {
          const dest = op === 'up' ? i - 1 : i + 1;
          [items[dest], items[i]] = [items[i], items[dest]];
          if (expanded === i) expanded = dest;
          else if (expanded === dest) expanded = i;
        }
        if (op === 'map') {
          const maps = items[expanded].maps;
          if (maps.length >= 16) return F.toast('This slider has 16 linked parameters.');
          maps.push(mapping([...params.keys()].find((k) => !maps.some((m) => m.id === k))));
        }
        if (op === 'removeMap') {
          const maps = items[expanded].maps;
          if (maps.length === 1) return F.toast('Every slider needs at least one parameter.');
          maps.splice(i, 1);
        }
        editor();
        if (['add', 'slider'].includes(op)) panel.querySelector('[data-item="label"]')?.focus();
      })
    );
    ctx.onRefresh = () => {
      if (!editing) display();
    };
    display();
  }

  // User-named snapshots survive rolling history cleanup. Store project instructions
  // and the relink manifest only. The files themselves stay in the user's folders.
  let database,
    pendingSnapshot,
    lastFlush = 0,
    flushTimer,
    lastProject,
    backupError;
  const notices = new EventTarget();
  function openStore() {
    if (!database)
      database = new Promise((resolve, reject) => {
        if (!window.indexedDB)
          return reject(Error('Browser database unavailable. Download a linked project copy instead.'));
        const request = indexedDB.open('Fusideo.restore', 1);
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore('edits', { keyPath: 'id' });
          store.createIndex('date', 'date');
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            database = null;
          };
          resolve(db);
        };
        request.onerror = () => {
          database = null;
          reject(request.error);
        };
      });
    return database;
  }
  async function transaction(mode, callback) {
    const db = await openStore();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('edits', mode);
      let value;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error || Error('Unable to access checkpoints.'));
      try {
        callback(tx.objectStore('edits'), (v) => (value = v));
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  }
  const getEdit = (id) =>
    transaction('readonly', (store, done) => {
      const req = store.get(id);
      req.onsuccess = () => done(req.result);
    });
  const editList = () =>
    transaction('readonly', (store, done) => {
      const list = [];
      const req = store.index('date').openCursor(null, 'prev');
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return done(list);
        const { id, date, title, auto, data } = cursor.value;
        list.push({
          id,
          date,
          title,
          auto,
          project: data.project.name,
          duration: F.time(F.duration(data.project), data.project.fps),
          clips: data.project.clips.length,
        });
        cursor.continue();
      };
    });
  async function storeEdit(data, title, auto = false) {
    if (!data?.project) throw Error('Save an edit before making a checkpoint.');
    const entry = { id: F.id(), date: Date.now(), title: text(title), auto, data };
    await transaction('readwrite', (store) => {
      store.put(entry);
      if (!auto) return;
      let count = 0;
      const req = store.index('date').openCursor(null, 'prev');
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (cursor.value.auto && ++count > 12) cursor.delete();
        cursor.continue();
      };
    });
    backupError = null;
    notices.dispatchEvent(new Event('change'));
  }
  function flush() {
    clearTimeout(flushTimer);
    flushTimer = 0;
    if (!pendingSnapshot) return;
    const snapshot = pendingSnapshot;
    pendingSnapshot = null;
    lastFlush = Date.now();
    storeEdit(snapshot, 'Automatic', true).catch((error) => {
      backupError = error.message;
      notices.dispatchEvent(new Event('change'));
    });
  }
  F.backupEdit = (manifest) => {
    const project = manifest.project;
    if (!project?.tracks) return;
    if (!project.clips.length && !manifest.media.length) {
      flush();
      return;
    }
    // Use the first track as a session fingerprint to flush the previous edit on switching projects.
    const signature = project.tracks[0]?.id;
    if (signature !== lastProject) {
      flush();
      lastProject = signature;
      lastFlush = 0;
    }
    pendingSnapshot = F.clone(manifest);
    const delay = Math.max(0, 60000 - (Date.now() - lastFlush));
    if (!delay) flush();
    else if (!flushTimer) flushTimer = setTimeout(flush, delay);
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
  function currentManifest() {
    const data = F.get('autosave', null);
    if (
      !data ||
      data.project.tracks[0]?.id !== F.p.tracks[0]?.id ||
      F.p.clips.some((c) => c.assetId && !data.media.some((a) => a.id === c.assetId))
    )
      throw Error('Save a linked project copy first. Browser recovery is unavailable.');
    return { ...data, project: F.clone(F.p), position: F.t, selection: [...F.selected], a: F.a, b: F.b };
  }
  function recovery(ctx) {
    const { panel, listeners, detail } = ctx;
    panel.innerHTML = `<div class="td-row">${button('checkpoint', 'New checkpoint', 'plus', 'primary')}${button('copy', 'Save a copy', 'copy')}${tool('refresh', 'Refresh', 'refresh-cw')}</div>
 <small>Stored in this browser. Keep original media for relinking.</small>
 <div data-edits class="td-column"></div>`;
    const list = panel.querySelector('[data-edits]');
    let request = 0;
    const load = async () => {
      const id = ++request;
      try {
        const items = await editList();
        if (id !== request || ctx.disposed) return;
        list.innerHTML =
          (backupError ? `<small>${esc(backupError)}</small>` : '') +
            items
              .map(
                (
                  item
                ) => `<section class="td-tile"><b>${esc(item.project)}</b><span>${esc(item.title)} · ${esc(new Date(item.date).toLocaleString())}</span>
    ${detail === 'simple' ? '' : `<small>${item.clips} clips · ${esc(item.duration)}</small>`}
    <div class="td-row">${button('restore:' + item.id, 'Restore', 'history')}${tool('download:' + item.id, 'Download project', 'download')}${tool('delete:' + item.id, 'Remove checkpoint', 'trash-2')}</div></section>`
              )
              .join('') || '<small>Create your first checkpoint to return to this edit.</small>';
      } catch (error) {
        list.textContent = error.message;
      }
    };
    listeners(
      'click',
      catchErrors(async (e) => {
        const b = e.target.closest('[data-tool]');
        if (!b) return;
        const [op, id] = b.dataset.tool.split(':');
        if (op === 'checkpoint') {
          const name = await F.ask('Checkpoint name', 'My edit');
          if (name) await storeEdit(currentManifest(), name);
          return;
        }
        if (op === 'copy') return run('copy');
        if (op === 'refresh') return load();
        const item = await getEdit(id);
        if (!item) {
          load();
          return F.toast('This checkpoint is no longer available.');
        }
        if (op === 'delete') {
          if (await F.confirm('Remove the “' + item.title + '” checkpoint of ' + item.data.project.name + '?')) {
            await transaction('readwrite', (store) => store.delete(id));
            notices.dispatchEvent(new Event('change'));
          }
        }
        if (op === 'download') download('Fusideo-' + item.date + '.fusideo', item.data);
        if (op === 'restore') {
          if (
            !(await F.confirm(
              'Save a checkpoint of the current edit and restore “' +
                item.title +
                '” from ' +
                item.data.project.name +
                '?'
            ))
          )
            return;
          if (F.p.clips.length || F.assets.size) await storeEdit(currentManifest(), 'Before restore');
          await F.restoreCheckpoint(item.data);
          F.toast('Restored ' + item.data.project.name);
        }
      })
    );
    notices.addEventListener('change', load);
    load();
    return () => notices.removeEventListener('change', load);
  }
  function historyView(ctx) {
    const { panel, listeners, detail } = ctx;
    const draw = () => {
      const { entries, index } = F.historyInfo();
      panel.innerHTML = `<div class="td-row">${button('undo', 'Undo', 'undo-2')}${button('redo', 'Redo', 'redo-2')}${tool('recovery', 'Open checkpoints', 'history')}</div><small>Choose a step to revisit it. A new edit replaces later steps.</small>
   <div class="td-results">${entries
     .map(
       (entry, i) =>
         `<button type="button" data-tool="jump:${i}" class="${i === index ? 'chosen' : 'ghost'}"><span>${i + 1} · ${esc(entry.label)}</span>${detail === 'simple' ? '' : `<small>${esc(F.time(entry.t))}</small>`}${i === index ? icon('check') : ''}</button>`
     )
     .reverse()
     .join('')}</div>`;
      panel.querySelector('[data-tool=undo]').disabled = !index;
      panel.querySelector('[data-tool=redo]').disabled = index >= entries.length - 1;
    };
    listeners('click', (e) => {
      const b = e.target.closest('[data-tool]');
      if (!b) return;
      const [op, index] = b.dataset.tool.split(':');
      if (op === 'jump') F.jumpHistory(+index);
      else if (op === 'recovery') F.dock.show('recovery');
      else run(op);
    });
    ctx.onRefresh = draw;
    draw();
  }
  const templates = {
    'Story Maker': [
      'Choose pictures or video',
      'Put your story in order',
      'Record a voiceover',
      'Choose a cover',
      'Listen and watch',
      'Save a copy',
    ],
    'Video delivery': [
      'Check every source is linked',
      'Review edits at the cut',
      'Check spelling and captions',
      'Check loudness and peaks',
      'Review metadata and artwork',
      'Export and watch the output',
    ],
    'Surround mix': [
      'Check speaker mapping',
      'Verify dialogue and effects',
      'Review spatial movement',
      'Compare stereo fold-down',
      'Check true peaks in the target player',
      'Export discrete channels',
    ],
    Batch: [
      'Check pairings',
      'Inspect filenames and destination folders',
      'Review metadata changes',
      'Test one copy',
      'Run the queue',
      'Review any skipped jobs',
    ],
  };
  function checklist(ctx) {
    const { panel, listeners, detail } = ctx;
    const tasks = () =>
      F.p.reviewTasks ||
      templates[detail === 'simple' ? 'Story Maker' : 'Video delivery'].map((label) => ({ label, done: false }));
    const draw = () => {
      const list = tasks(),
        count = list.filter((item) => item.done).length;
      panel.innerHTML = `<div class="td-row"><b class="grow">${count} / ${list.length} complete</b>${tool('reset', 'Clear checks', 'rotate-ccw')}</div>
    <progress value="${count}" max="${Math.max(1, list.length)}"></progress>
    <div class="td-row"><select data-template aria-label="Checklist type" class="grow"><option value="">Add a checklist…</option>${opts(
      Object.keys(templates).map((name) => [name, name]),
      ''
    )}</select>${tool('add', 'New task', 'plus')}</div>
    ${list.map(({ label, done }, i) => `<div class="td-row td-task"><label class="grow"><input type="checkbox" data-check="${i}" ${done ? 'checked' : ''}><span>${esc(label)}</span></label>${detail === 'simple' ? '' : tool('edit:' + i, 'Edit task', 'pencil')}${tool('delete:' + i, 'Remove task', 'x')}</div>`).join('')}`;
    };
    const change = (list) => {
      F.p.reviewTasks = list;
      F.commit('Project checklist');
    };
    listeners('change', (e) => {
      const el = e.target;
      const list = tasks();
      if (el.hasAttribute('data-check')) {
        list[+el.dataset.check].done = el.checked;
        change(list);
      } else if (el.hasAttribute('data-template') && el.value)
        change([...(F.p.reviewTasks || []), ...templates[el.value].map((label) => ({ label, done: false }))]);
    });
    listeners(
      'click',
      catchErrors(async (e) => {
        const b = e.target.closest('[data-tool]');
        if (!b) return;
        const [op, i] = b.dataset.tool.split(':'),
          list = tasks();
        if (op === 'delete') list.splice(+i, 1);
        if (op === 'reset') list.forEach((item) => (item.done = false));
        if (op === 'add' || op === 'edit') {
          const label = text(await F.ask('Task', list[i]?.label || ''), 180);
          if (!label) return;
          if (op === 'add') list.push({ label, done: false });
          else list[i].label = label;
        }
        change(list);
      })
    );
    ctx.onRefresh = draw;
    draw();
  }
  const lessons = [
    [
      'Make a short story',
      'Combine a few pictures with narration.',
      [
        [
          'Choose media',
          'Start a blank project from the project menu or practise with the built-in sample. Use Import for pictures, sound and video.',
          'import',
        ],
        [
          'Arrange the story',
          'Open the storyboard and move a shot to try a different beginning. Play the result and use Undo to compare.',
          'view:story',
        ],
        [
          'Add your voice',
          'Place the playhead where you want your voice to start. Press Record, speak one line and listen back.',
          'record',
        ],
        ['Pick a picture', 'Choose a frame to represent your story in the thumbnail editor.', 'view:thumbnail'],
        ['Make a movie', 'Choose MP4 or WebM and render a copy for playback.', 'export'],
      ],
    ],
    [
      'Shape a precise cut',
      'Practise a split and loop the result.',
      [
        [
          'Pick the cut',
          'Select a clip and place the playhead inside it. Use the arrow keys to step one frame at a time.',
          'view:timeline',
        ],
        [
          'Split',
          'Cut the selected material at the playhead. Check the new edge, then undo if the timing feels wrong.',
          'split',
        ],
        [
          'Loop the edit',
          'Position the playhead before the cut and press I. Move after the cut and press O. Turn on Loop and play.',
          'ab',
        ],
      ],
    ],
    [
      'Balance a surround mix',
      'Listen through a real or folded-down mix.',
      [
        [
          'Choose the speakers',
          'Pick 5.1 or 7.1 for the project. Confirm your channel order before adjusting the sound.',
          'settings',
        ],
        [
          'Place a sound',
          'Select a clip with sound. Use the spatial controls to position it in the room.',
          'view:panner',
        ],
        [
          'Listen in context',
          'Compare placements during playback. Watch the loudest channels and lower gain if they clip.',
          'view:meters',
        ],
        ['Export', 'Use WAV with the project’s speaker count to keep discrete channels.', 'export'],
      ],
    ],
    [
      'Make a reusable workflow',
      'Apply an edit to a group of files.',
      [
        ['Capture a clip', 'Select an edited clip and save its settings as a starting workflow.', 'fromClip'],
        [
          'Add stages',
          'Choose sources and set a stage output. Pair any extra sound, review the matches, then check the proposed paths.',
          'view:workflows',
        ],
        [
          'Review',
          'Test one copy before processing the other files. Open the queue to inspect progress and any exceptions.',
          'view:queue',
        ],
      ],
    ],
  ];
  function guide(ctx) {
    let index = 0,
      step = 0;
    const { panel, listeners } = ctx;
    const draw = () => {
      const [title, subtitle, all] = lessons[index];
      const [label, help, action] = all[step];
      panel.innerHTML = `<select aria-label="Choose guide">${opts(
        lessons.map((lesson, i) => [i, lesson[0]]),
        index
      )}</select>
    <small>${esc(subtitle)}</small><progress max="${all.length}" value="${step + 1}"></progress>
    <div class="td-tile"><small>Step ${step + 1} of ${all.length}</small><strong>${esc(label)}</strong><p>${esc(help)}</p>
    ${button('try', commands().get(action)?.label || 'Try it', 'arrow-up-right', 'primary')}</div>
    <div class="td-row">${step ? button('prev', 'Back', 'arrow-left') : ''}${button('next', step === all.length - 1 ? 'Start again' : 'Next', step === all.length - 1 ? 'rotate-ccw' : 'arrow-right', 'grow')}</div>
    <small>Practice actions apply to your active edit.</small>`;
      panel.querySelector('select').onchange = (e) => {
        index = +e.target.value;
        step = 0;
        draw();
      };
    };
    listeners('click', (e) => {
      const op = e.target.closest('[data-tool]')?.dataset.tool;
      if (!op) return;
      const all = lessons[index][2];
      if (op === 'try') return run(all[step][2]);
      step = op === 'prev' ? Math.max(0, step - 1) : (step + 1) % all.length;
      draw();
    });
    draw();
  }

  function spacePanel(ctx) {
    const { panel, listeners, detail } = ctx;
    let bitrate = 8,
      all = false,
      iteration = 0;
    const draw = () => {
      const job = ++iteration;
      const media = sourceList(),
        sources = media.reduce((n, a) => n + (a.file?.size ?? a.size ?? 0), 0),
        missing = media.filter((a) => a.offline);
      const usedIDs = new Set(F.p.clips.map((c) => c.assetId));
      const unused = media.filter((a) => !usedIDs.has(a.id));
      const files = media.filter((a) => a.proxyUrl);
      const bySize = [...media].sort((a, b) => (b.file?.size ?? b.size ?? 0) - (a.file?.size ?? a.size ?? 0));
      panel.innerHTML = `<div class="td-row"><b class="grow">Project media</b>${tool('refresh', 'Refresh storage', 'refresh-cw')}</div>
    ${row('All source files', formatSize(sources))}${row('Missing sources', missing.length)}
    ${row('Playback proxies', files.length)}
    ${row('Outside timeline', unused.length)}
    <div class="td-row">${missing.length ? button('relink', 'Relink', 'link') : ''}${button('proxy', 'Proxies', 'layers')}${button('archive', 'Archive', 'archive')}</div>
    <div data-usage class="td-column"></div>
    <div class="td-tile"><b>Estimate an export</b>
     ${field('Video bitrate in Mbit/s', `<input type="number" value="${bitrate}" min=".1" max="1000" step=".1" inputmode="decimal">`)}
     <div data-total></div><small>Full timeline at the selected bitrate plus 192 kbit/s of audio. Actual sizes vary.</small></div>
    ${
      detail !== 'simple'
        ? `<strong>Largest sources</strong>${(all ? bySize : bySize.slice(0, 5)).map((a) => row(a.name, formatSize(a.file?.size ?? a.size))).join('')}
     ${bySize.length > 5 ? button('all', all ? 'Show first five' : 'Show all') : ''}
     ${files.length ? '<b>Local proxies</b>' + files.map((a) => row(a.name, a.proxyInfo)).join('') : ''}`
        : ''
    }`;
      const input = panel.querySelector('input'),
        output = panel.querySelector('[data-total]');
      input.oninput = () => {
        const n = input.valueAsNumber;
        if (!input.checkValidity() || !Number.isFinite(n)) {
          output.textContent = 'Enter a bitrate between 0.1 and 1000.';
          return;
        }
        bitrate = n;
        const size = (F.duration() * (n * 1e6 + 192e3)) / 8;
        output.innerHTML =
          row('Output estimate', formatSize(size)) + row('Archive + output', formatSize(size + sources));
      };
      input.oninput();
      const usage = panel.querySelector('[data-usage]');
      const inspect = async () => {
        const estimate = await navigator.storage?.estimate?.();
        const retained = await navigator.storage?.persisted?.();
        if (ctx.disposed || job !== iteration || !estimate) return;
        usage.innerHTML = `<hr><strong>Browser storage for this site</strong>
     ${row('Used', formatSize(estimate.usage))}${row('Site allowance', formatSize(estimate.quota))}
     <progress max="${estimate.quota || 1}" value="${estimate.usage || 0}"></progress>
     ${
       detail === 'professional' && estimate.usageDetails
         ? Object.entries(estimate.usageDetails)
             .map(([key, n]) => row(key, formatSize(n)))
             .join('')
         : ''
     }
     ${retained === undefined ? '' : row('Persistent storage', retained ? 'Granted' : 'Best effort')}
     ${!retained && navigator.storage?.persist ? button('persist', 'Request persistence', 'hard-drive') : ''}`;
      };
      inspect().catch(() => {
        usage.textContent = 'Storage estimates unavailable in this browser.';
      });
    };
    listeners(
      'click',
      catchErrors(async (e) => {
        const b = e.target.closest('[data-tool]');
        if (!b) return;
        const op = b.dataset.tool;
        if (op === 'all') all = !all;
        else if (op === 'persist')
          F.toast(
            (await navigator.storage.persist()) ? 'Persistence granted' : 'Browser kept best-effort storage'
          );
        else if (op !== 'refresh') return run(op);
        draw();
      })
    );
    let signature;
    ctx.onRefresh = () => {
      const next = JSON.stringify([
        F.duration(),
        sourceList().map((a) => [a.id, a.proxyUrl, a.offline, a.file?.size]),
      ]);
      if (next === signature) return;
      signature = next;
      draw();
    };
    ctx.onRefresh();
  }
  function devicePanel(ctx) {
    const { panel, detail, listeners } = ctx;
    let channels = F.sound.channels(F.p),
      serial = 0,
      controller,
      signature;
    const render = () => {
      const { width, height, fps } = F.p;
      signature = [width, height, fps, F.sound.channels(F.p)].join('|');
      panel.innerHTML = `<div class="td-row"><strong class="grow">Local capabilities</strong>${tool('refresh', 'Check again', 'refresh-cw')}</div>
      ${row('Video encoder', window.VideoEncoder ? 'WebCodecs' : 'Unavailable')}
      ${row('Folder access', window.showDirectoryPicker ? 'Direct access' : 'File picker')}
      ${row('Microphone', navigator.mediaDevices?.getUserMedia ? 'Permission on use' : 'Unavailable')}
      ${detail !== 'simple' ? row('Screen placement', window.getScreenDetails ? 'Permission on use' : 'Manual') + row('Logical processors', navigator.hardwareConcurrency || 'Unavailable') + row('Device memory', navigator.deviceMemory ? navigator.deviceMemory + ' GiB estimated' : 'Unavailable') : ''}
      <section class="td-tile"><b>Format check</b><small>${width} × ${height} · ${fps} fps · 48 kHz</small>
      <select aria-label="Test audio layout">${opts(
        [
          [2, 'Stereo'],
          [6, '5.1'],
          [8, '7.1'],
        ],
        channels
      )}</select>
      <div class="td-column" data-formats></div>
      <div class="td-row">${button('check', 'Check encoders', 'circle-check')}</div></section>
      <section class="td-tile"><b>Test an export</b>
      <small>Render one second from the playhead in memory at up to 1280 pixels. The test copy is discarded.</small>
      <div class="td-row">${button('mp4', 'MP4', 'play')}${button('webm', 'WebM', 'play')}${button('stop', 'Stop', 'square')}</div>
      <div data-speed role="status"></div></section>`;
      panel.querySelector('[data-tool=stop]').hidden = true;
      panel.querySelector('select').onchange = (ev) => {
        channels = +ev.target.value;
        check();
      };
    };
    async function check() {
      const id = ++serial;
      const { width, height, fps } = F.p;
      const formatList = panel.querySelector('[data-formats]');
      formatList.innerHTML = '<small>Checking local encoders…</small>';
      let html = '';
      for (const format of ['mp4', 'webm', 'wav', 'mp3', 'm4a']) {
        if (id !== serial || ctx.disposed) return;
        try {
          await F.output.canRender(format, { width, height, fps, channels, rate: 48000 });
          html += row(format.toUpperCase(), 'Supported');
        } catch (error) {
          html += row(format.toUpperCase(), detail === 'simple' ? 'Choose another format' : error.message);
        }
      }
      if (id === serial) formatList.innerHTML = html;
    }
    listeners(
      'click',
      catchErrors(async (e) => {
        const op = e.target.closest('[data-tool]')?.dataset.tool;
        if (!op) return;
        if (op === 'stop') return controller?.abort();
        if (op === 'check' || op === 'refresh') return check();
        const p = F.clone(F.p);
        const to = Math.min(F.duration(p), F.t + 1),
          from = Math.max(0, to - 1);
        if (to <= from) throw Error('Add a clip before testing.');
        const scale = Math.min(1, 1280 / Math.max(p.width, p.height));
        const width = Math.max(2, 2 * Math.round((scale * p.width) / 2)),
          height = Math.max(2, 2 * Math.round((scale * p.height) / 2));
        const result = panel.querySelector('[data-speed]');
        const btns = panel.querySelectorAll('[data-tool=mp4],[data-tool=webm],select');
        const stop = panel.querySelector('[data-tool=stop]');
        const job = (controller = new AbortController());
        F.pause();
        result.textContent = 'Preparing test…';
        btns.forEach((b) => (b.disabled = true));
        stop.hidden = false;
        try {
          const start = performance.now();
          const blob = await F.output.render(p, {
            width,
            height,
            format: op,
            channels,
            from,
            to,
            signal: job.signal,
            onProgress: (progress) => (result.textContent = 'Rendering · ' + Math.floor(100 * progress) + '%'),
          });
          const seconds = (performance.now() - start) / 1000;
          result.innerHTML =
            row(op.toUpperCase() + ' · ' + width + ' × ' + height, formatSize(blob.size)) +
            row('Elapsed', decimal(seconds) + ' s') +
            row('Relative to playback', decimal((to - from) / seconds) + '×');
        } catch (error) {
          result.textContent = job.signal.aborted ? 'Test stopped' : error.message;
        } finally {
          btns.forEach((b) => (b.disabled = false));
          stop.hidden = true;
          if (controller === job) controller = null;
        }
      })
    );
    ctx.onRefresh = () => {
      if (signature === [F.p.width, F.p.height, F.p.fps, F.sound.channels(F.p)].join('|')) return;
      controller?.abort();
      serial++;
      channels = F.sound.channels(F.p);
      render();
    };
    render();
    return () => {
      serial++;
      controller?.abort();
    };
  }
  function performancePanel(ctx) {
    const { panel, listeners, detail } = ctx;
    panel.innerHTML = `<div class="td-row"><b class="grow">Preview updates</b>${tool('reset', 'Clear measurements', 'rotate-ccw')}</div>
 <div class="td-reading"><strong data-fps>—</strong><small>updates / second</small></div>
 <canvas width="520" height="96" aria-label="Recent preview update frequency"></canvas>
 <div data-info class="td-column"></div>
 ${field(
   'Preview long edge',
   `<select>${opts(
     [480, 720, 960, 1280, 1920, 3840].map((s) => [s, s + ' px']),
     F.layout.quality
   )}</select>`
 )}
 <div class="td-row">${button('play', 'Play / pause', 'play')}${button('proxy', 'Proxies', 'layers')}${button('device', 'Test export', 'cpu')}</div>
 <small>Measures preview refreshes during playback. Lowering preview quality keeps the project resolution intact.</small>`;
    const canvas = panel.querySelector('canvas'),
      ctx2 = canvas.getContext('2d');
    const metric = panel.querySelector('[data-fps]'),
      info = panel.querySelector('[data-info]');
    let updates = [],
      series = [],
      last = performance.now();
    function refresh() {
      const frame = F.$('picture');
      const gaps = updates.slice(1).map((time, i) => time - updates[i]);
      info.innerHTML =
        row('Project', F.p.fps + ' fps') +
        row('Preview', frame.width + ' × ' + frame.height) +
        (detail !== 'simple'
          ? row('Largest interval', gaps.length ? Math.round(Math.max(...gaps)) + ' ms' : '—') +
            row('Active clips', F.p.clips.filter((c) => c.start <= F.t && c.start + c.duration > F.t).length)
          : '') +
        (detail === 'professional'
          ? row('Playback rate', F.rate + '×') +
            row('Local proxies', sourceList().filter((a) => a.proxyUrl).length)
          : '');
      panel.querySelector('select').value = F.layout.quality;
    }
    function sample() {
      const now = performance.now();
      updates = updates.filter((t) => t > now - 1000);
      if (F.playing && updates.length) {
        metric.textContent = updates.length;
        series.push(updates.length);
        if (series.length > 64) series.shift();
        if (ctx2) {
          const max = Math.max(...series, F.p.fps, 30);
          ctx2.clearRect(0, 0, 520, 96);
          ctx2.fillStyle = getComputedStyle(panel).getPropertyValue('--accent') || '#5ae5c5';
          series.forEach((fps, i) => {
            const h = Math.round((94 * fps) / max);
            ctx2.fillRect(512 - (series.length - 1 - i) * 8, 96 - h, 6, h);
          });
        }
      } else if (!F.playing) {
        metric.textContent = '—';
        updates = [];
      }
      refresh();
    }
    ctx.onTick = () => {
      if (!F.playing) return;
      const now = performance.now();
      if (now - last >= 1) {
        updates.push(now);
        last = now;
      }
    };
    listeners('click', (e) => {
      const op = e.target.closest('[data-tool]')?.dataset.tool;
      if (op === 'reset') {
        updates = [];
        series = [];
        ctx2?.clearRect(0, 0, 520, 96);
        metric.textContent = '—';
        refresh();
      } else if (op === 'device') F.dock.show('device');
      else if (op) run(op);
    });
    panel.querySelector('select').onchange = (e) => {
      F.layout.quality = +e.target.value;
      F.set('layout', F.layout);
      F.preview();
      refresh();
    };
    refresh();
    const timer = setInterval(sample, 500);
    return () => clearInterval(timer);
  }
  F.toolFace = (kind, id) => {
    if (kind !== 'custom' && kind !== 'actions') return null;
    const value = F.get('toolViews', {})[kind + '-' + id];
    return value ? { name: value.name, icon: value.icon, colour: value.colour } : null;
  };
  F.toolsDesk = (root, kind, detail = 'professional', options = {}) => {
    const panel = root.ownerDocument.createElement('div');
    panel.className = 'td-panel td-' + kind;
    panel.dataset.detail = detail;
    root.replaceChildren(panel);
    const events = new AbortController();
    const ctx = {
      panel,
      root,
      detail,
      options,
      disposed: false,
      listeners(name, fn) {
        panel.addEventListener(name, fn, { signal: events.signal });
      },
    };
    const builders = {
      actions: () => customTools(ctx, kind),
      custom: () => customTools(ctx, kind),
      commands: () => searchTools(ctx, false),
      bindings: () => searchTools(ctx, true),
      storage: spacePanel,
      device: devicePanel,
      performance: performancePanel,
      recovery,
      checklist,
      guide,
      history: historyView,
    };
    const cleanup = builders[kind](ctx);
    function dispose() {
      if (ctx.disposed) return;
      ctx.disposed = true;
      events.abort();
      cleanup?.();
      panel.remove();
    }
    const listen = (ev, fn) => root.addEventListener(ev, fn, { signal: events.signal });
    if (ctx.onRefresh) listen('refresh', ctx.onRefresh);
    if (ctx.onTick) listen('tick', ctx.onTick);
    listen('dispose', dispose);
    return dispose;
  };
})();
