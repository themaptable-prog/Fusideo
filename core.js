(function () {
  'use strict';
  const fixed = new Map([...document.querySelectorAll('#parking [id],#toast')].map((el) => [el.id, el]));
  const $ = (id) => fixed.get(id) || document.getElementById(id) || window.F?.dock?.findElement?.(id);
  const F = (window.F = {
    assets: new Map(),
    t: 0,
    selected: new Set(),
    playing: false,
    a: null,
    b: null,
    rate: 1,
    loop: false,
    volume: 0.85,
    $,
  });
  const clone = (F.clone = (obj) => JSON.parse(JSON.stringify(obj)));
  F.id = () => crypto.getRandomValues(new Uint32Array(3)).join('-');
  F.esc = (value) =>
    String(value ?? '').replace(
      /[&<>'"]/g,
      (s) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[s]
    );
  const aliases = {
    splitSquareHorizontal: 'squareSplitHorizontal',
    moreHorizontal: 'ellipsis',
    settings2: 'settings2',
    flipHorizontal2: 'flipHorizontal',
    arrowUpFromLine: 'upload',
    scissorsLineDashed: 'scissors',
    scissorsSquareDashed: 'squareDashed',
  };
  F.icon = (name, size = 16) => {
    const key = name.replace(/-([a-z])/g, (_, c) => c.toUpperCase()).replaceAll('-', '');
    const data =
      FusideoIcons[key.toLowerCase()] || FusideoIcons[aliases[key]?.toLowerCase()] || FusideoIcons.circle;
    return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${data}</svg>`;
  };
  document.querySelectorAll('i[data-i]').forEach((i) => (i.outerHTML = F.icon(i.dataset.i)));
  F.get = (key, fallback) => {
    try {
      return JSON.parse(localStorage.getItem(`fusideo.${key}`)) ?? fallback;
    } catch {
      return fallback;
    }
  };
  F.set = (key, obj) => {
    try {
      localStorage.setItem(`fusideo.${key}`, JSON.stringify(obj));
      return true;
    } catch {
      F.toast('Local storage is full or unavailable. Save a project copy.');
      return false;
    }
  };
  let timeout;
  F.toast = (message, ms = 3200) => {
    clearTimeout(timeout);
    (dialogs.at(-1)?.parentElement || document.body).append($('toast'));
    $('toast').hidden = false;
    $('toast').textContent = message;
    timeout = setTimeout(() => ($('toast').hidden = true), ms);
  };
  F.error = (e) => {
    if (e?.name !== 'AbortError') F.toast(e?.message || String(e), 5500);
  };
  F.download = (blob, name) => {
    const url = URL.createObjectURL(blob),
      link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const dialogs = [];
  F.dialog = (title, html, opts = {}) => {
    const doc = F.activeDocument?.() || document;
    const modal = doc.createElement('dialog');
    modal.className = 'modal' + (opts.wide ? ' wide' : '');
    modal.innerHTML = `<div class="pane-title"><strong class="grow">${F.esc(title)}</strong><button class="icon ghost" title="Close">${F.icon('x', 19)}</button></div><div class="modal-content">${html}</div>`;
    doc.body.append(modal);
    const body = modal.lastElementChild;
    body.close = () => {
      if (!modal.isConnected) return;
      body.dispatchEvent(new Event('dispose'));
      dialogs.splice(dialogs.indexOf(body), 1);
      if (modal.contains($('toast'))) (dialogs.at(-1)?.parentElement || document.body).append($('toast'));
      modal.close();
      modal.remove();
    };
    modal.firstElementChild.querySelector('button').onclick = body.close;
    modal.oncancel = (e) => {
      e.preventDefault();
      body.close();
    };
    dialogs.push(body);
    modal.showModal();
    modal.append($('toast'));
    return body;
  };
  F.close = () => dialogs.at(-1)?.close();
  function promptDialog(msg, value) {
    return new Promise((resolve) => {
      const confirm = value === undefined;
      const body = F.dialog(
        confirm ? 'Confirm' : msg,
        `<form class="stack">${confirm ? `<p>${F.esc(msg)}</p>` : `<input required value="${F.esc(value)}" aria-label="${F.esc(msg)}">`}<div class="row end"><button type="button">Cancel</button><button class="primary">OK</button></div></form>`
      );
      body.querySelector('button').onclick = body.close;
      body.querySelector('form').onsubmit = (e) => {
        e.preventDefault();
        resolve(confirm ? true : body.querySelector('input').value.trim());
        body.close();
      };
      body.addEventListener('dispose', () => resolve(confirm ? false : null));
      const input = body.querySelector('input');
      if (input) {
        input.focus();
        input.select();
      }
    });
  }
  F.ask = (msg, value = '') => promptDialog(msg, value);
  F.confirm = (msg) => promptDialog(msg);
  F.menu = (anchor, items) => {
    const doc = anchor.ownerDocument || document;
    const { innerHeight, innerWidth } = doc.defaultView;
    doc.querySelector('.dropdown')?.remove();
    const rect = anchor.getBoundingClientRect(),
      menu = document.createElement('div');
    menu.className = 'dropdown';
    items.forEach((item) => {
      if (!item) {
        menu.append(document.createElement('hr'));
        return;
      }
      const [icon, name, fn, key] = item,
        b = document.createElement('button');
      b.innerHTML = `${F.icon(icon)}<span class="grow">${F.esc(name)}</span><small>${F.esc(key)}</small>`;
      b.onclick = async (e) => {
        e.stopPropagation();
        menu.remove();
        try {
          await fn();
        } catch (err) {
          F.error(err);
        }
      };
      menu.append(b);
    });
    doc.body.append(menu);
    const top =
      rect.bottom + 5 + menu.offsetHeight > innerHeight
        ? Math.max(6, rect.top - menu.offsetHeight - 5)
        : rect.bottom + 5;
    Object.assign(menu.style, {
      top: `${top}px`,
      left: `${Math.max(6, Math.min(innerWidth - menu.offsetWidth - 6, rect.left))}px`,
    });
  };
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.dropdown')) document.querySelector('.dropdown')?.remove();
  });
  F.track = (type, name) => ({ id: F.id(), type, name, locked: false, hidden: false, mute: false, solo: false });
  F.blank = (name = 'Untitled') => ({
    name,
    width: 1920,
    height: 1080,
    fps: 30,
    tracks: [
      F.track('video', 'Titles'),
      F.track('video', 'Video 1'),
      F.track('audio', 'Audio 1'),
      F.track('audio', 'Audio 2'),
    ],
    clips: [],
    markers: [],
    master: {},
    metadata: {},
  });
  F.p = F.blank();
  F.asset = (id) => F.assets.get(id);
  F.clip = () => F.p.clips.find((c) => c.id === F.selected.values().next().value);
  F.duration = (p = F.p) => p.clips.reduce((t, c) => Math.max(t, c.start + c.duration), 0);
  F.time = (seconds, fps = F.p.fps) => {
    let frames = Math.max(0, Math.round((seconds || 0) * fps));
    fps = Math.round(fps);
    return [
      Math.floor(frames / fps / 3600),
      Math.floor(frames / fps / 60) % 60,
      Math.floor(frames / fps) % 60,
      frames % fps,
    ]
      .map((n) => String(n).padStart(2, '0'))
      .join(':');
  };
  F.parseTime = (value) => {
    const parts = String(value).trim().split(':').map(Number);
    const frames = parts.length === 4 ? parts.pop() / F.p.fps : 0;
    return parts.reduce((n, p) => n * 60 + p, 0) + frames;
  };
  F.makeClip = (asset, trackId, start) => ({
    id: F.id(),
    assetId: asset?.id ?? null,
    trackId,
    start,
    duration: asset?.duration || 5,
    in: 0,
    speed: 1,
    reverse: false,
    muted: false,
    hidden: false,
    fx: [],
    ranges: [],
  });
  F.select = (clipId, additive = false) => {
    if (!additive) F.selected.clear();
    if (clipId) {
      if (additive && F.selected.has(clipId)) F.selected.delete(clipId);
      else F.selected.add(clipId);
    }
    F.refresh();
  };
  F.trackOf = (c) => F.p.tracks.find((t) => t.id === c?.trackId);
  F.editable = () => F.p.clips.filter((c) => F.selected.has(c.id) && !F.trackOf(c)?.locked);
  F.addTrack = (type) => {
    const track = F.track(
      type,
      (type === 'audio' ? 'Audio ' : 'Video ') + (1 + F.p.tracks.filter((t) => t.type === type).length)
    );
    if (type === 'video') F.p.tracks.unshift(track);
    else F.p.tracks.push(track);
    F.commit('New track');
    return track;
  };
  F.add = (id, trackId, start) => {
    const a = F.asset(id);
    if (!a) return;
    const type = a.type === 'audio' ? 'audio' : 'video';
    const options = F.p.tracks.filter((t) => t.type === type && !t.locked);
    let track = F.p.tracks.find((t) => t.id === trackId);
    if (!track)
      track =
        type === 'video'
          ? options.at(-1)
          : options.find((t) => !F.p.clips.some((c) => c.trackId === t.id)) || options[0];
    if (!track || track.locked || type !== track.type) return F.toast(`Choose an unlocked ${type} track`);
    start ??= F.p.clips
      .filter((c) => c.trackId === track.id)
      .reduce((n, c) => Math.max(n, c.start + c.duration), 0);
    const clip = F.makeClip(a, track.id, Math.max(0, start));
    F.p.clips.push(clip);
    F.selected = new Set([clip.id]);
    F.t = clip.start;
    F.commit('Add clip');
    F.inspector(type);
    return clip;
  };
  F.trimClip = (c, left, right) => {
    const duration = c.duration + right - left;
    if (duration < 1 / F.p.fps - 1e-6) return;
    F.fx.trim?.(c, left);
    F.sound.trim?.(c, left);
    if (F.asset(c.assetId)?.type !== 'image' && c.assetId)
      c.in = Math.max(0, c.in + (c.reverse ? -right : left) * c.speed);
    c.ranges = (c.ranges || [])
      .map((r) => ({ ...r, start: Math.max(0, r.start - left), end: Math.min(duration, r.end - left) }))
      .filter((r) => r.end > r.start);
    c.start = Math.max(0, c.start + left);
    c.duration = duration;
  };
  F.split = () => {
    const items = F.selected.size ? F.editable() : F.p.clips.filter((c) => !F.trackOf(c).locked);
    const selected = [];
    for (const c of items) {
      const left = F.t - c.start,
        right = c.duration - left;
      if (Math.min(left, right) < 1 / F.p.fps - 1e-6) continue;
      const second = { ...clone(c), id: F.id() };
      F.trimClip(c, 0, -right);
      F.trimClip(second, left, 0);
      F.p.clips.splice(F.p.clips.indexOf(c) + 1, 0, second);
      selected.push(second.id);
    }
    if (!selected.length) return F.toast('Place the playhead inside a selected clip to split it');
    F.selected = new Set(selected);
    F.commit('Split');
  };
  F.deleteClips = (ripple = false) => {
    const remove = F.editable();
    if (!remove.length) return F.toast('Select an unlocked clip');
    F.p.clips = F.p.clips.filter((c) => !remove.includes(c));
    if (ripple)
      for (const cut of remove.sort((a, b) => b.start - a.start)) {
        F.p.clips
          .filter((c) => c.trackId === cut.trackId && c.start >= cut.start + cut.duration - 1e-6)
          .forEach((c) => (c.start -= cut.duration));
      }
    F.selected.clear();
    F.commit('Delete');
  };
  F.duplicate = (count = 1) => {
    const clips = F.editable();
    if (!clips.length) return F.toast('Select an unlocked clip');
    const span = F.duration({ clips }) - Math.min(...clips.map((c) => c.start));
    const copies = [];
    for (let i = 1; i <= count; i++)
      for (const c of clips) copies.push({ ...clone(c), id: F.id(), start: c.start + i * span });
    F.p.clips.push(...copies);
    F.selected = new Set(copies.map((c) => c.id));
    F.commit('Repeat');
  };
  let history = [],
    index = -1;
  const snapshot = () => ({ project: clone(F.p), selected: [...F.selected], t: F.t });
  F.resetHistory = () => {
    history = [snapshot()];
    index = 0;
  };
  F.commit = (label = 'Edit') => {
    F.pause();
    F.t = Math.min(F.t, F.duration());
    history.splice(index + 1);
    history.push({ ...snapshot(), label: typeof label === 'string' ? label : 'Edit' });
    if (history.length > 90) history.shift();
    index = history.length - 1;
    F.autosave();
    F.refresh();
  };
  const restore = (i) => {
    if (!history[i]) return;
    F.pause();
    const state = history[(index = i)];
    F.p = clone(state.project);
    F.t = state.t;
    F.selected = new Set(state.selected);
    F.autosave();
    F.refresh();
  };
  F.historyInfo = () => ({ index, entries: history.map((s) => ({ label: s.label || 'Start', t: s.t })) });
  F.jumpHistory = restore;
  F.undo = () => restore(index - 1);
  F.redo = () => restore(index + 1);
})();
