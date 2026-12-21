(() => {
  'use strict';
  const F = window.F;
  F.makeTimeline = function () {
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const frame = () => 1 / F.p.fps;
    const quantize = (t) => Math.round(t * F.p.fps) / F.p.fps;
    const duration = () => F.duration() || 10;
    const extent = () => duration() * 1.035;
    const minimum = () => Math.min(extent(), 6 * frame());
    const view = { left: 0, span: null };
    const span = () => view.span || extent();
    const videoColors = ['#75adf7', '#89a3ff', '#56b8df', '#8a90f5'];
    const audioColors = ['#52d5b3', '#ef9a86', '#e9bf61', '#d78bea'];
    let base, tracks, scale, map, tools, timer, head, windowBox, needle, guide, tag, region;
    let width = 1,
      pps = 1,
      observer,
      raFrame,
      lastDisplay;
    let basicMode = false,
      snap = true,
      blade = false;
    let styles = [],
      temporary = null;
    const byClass = (name) => base.querySelector('.ft-' + name);
    const timeX = (t) => (t - view.left) * pps;
    const timeAt = (x) => (x - scale.getBoundingClientRect().left) / pps + view.left;
    const laneAt = (y) =>
      [...tracks.children].findIndex((row) => {
        const rect = row.getBoundingClientRect();
        return rect.top <= y && rect.bottom > y;
      });
    const clipName = (c) => (c.text != null ? c.text : F.asset(c.assetId)?.name || 'Missing media');
    const activeAB = () => Number.isFinite(F.a) && Number.isFinite(F.b) && F.b > F.a;
    const locked = (c) => F.p.tracks.find((t) => t.id === c.trackId)?.locked;
    const button = (action, icon, title, cls = '', pressed = null, size = 16) =>
      `<button type="button" data-action="${action}" class="${cls}" aria-label="${F.esc(title)}" title="${F.esc(title)}"
     ${pressed == null ? '' : 'aria-pressed="' + pressed + '"'}>${F.icon(icon, size)}</button>`;

    function toolbar() {
      const divider = '<i class="ft-gap" aria-hidden="true"></i>';
      const selectedTool = (active) => (active ? 'ft-current' : '');
      const position = tools.scrollLeft;
      tools.innerHTML =
        button('undo', 'undo-2', 'Undo') +
        button('redo', 'redo-2', 'Redo') +
        divider +
        button('select', 'mouse-pointer-2', 'Select and move', selectedTool(!blade), !blade) +
        button('blade', 'scissors', 'Cut where you click', selectedTool(blade), blade) +
        button('split', 'split-square-horizontal', 'Split at playhead') +
        button('duplicate', 'copy-plus', 'Duplicate selection') +
        button('delete', 'trash-2', 'Delete selection') +
        button('ripple', 'list-minus', 'Ripple delete', 'ft-advanced ft-optional') +
        divider +
        button('snap', 'magnet', 'Snap to cuts, playhead and markers', 'ft-advanced', snap) +
        button('mark', 'bookmark-plus', 'Add marker at playhead', 'ft-advanced ft-optional') +
        '<div class="ft-zoom">' +
        button('ab', 'scan-line', 'Zoom to A/B range', 'ft-advanced ft-optional') +
        button('out', 'zoom-out', 'Zoom out') +
        '<input type="range" min="0" max="1000" aria-label="Timeline zoom" step="1">' +
        button('in', 'zoom-in', 'Zoom in') +
        button('fit', 'fullscreen', 'Fit entire project', 'ft-fit') +
        '</div>';
      tools.scrollLeft = position;
      base.classList.toggle('ft-cut', blade);
      sliderPosition();
    }

    function sliderPosition() {
      const range = tools?.querySelector('input');
      if (!range) return;
      const ratio = extent() / minimum();
      range.value = ratio > 1 ? (1000 * Math.log(extent() / span())) / Math.log(ratio) : 0;
      range.style.setProperty('--ft-amount', Number(range.value) / 10 + '%');
      range.title = (extent() / span()).toFixed(1) + '×';
    }

    function viewport(start, length) {
      if (!base) return;
      const size = clamp(length, minimum(), extent());
      view.span = size >= extent() - 1e-8 ? null : size;
      view.left = clamp(start, 0, extent() - size);
      draw();
    }

    function zoom(length, target) {
      const anchor = target ?? (F.t >= view.left && F.t <= view.left + span() ? F.t : view.left + span() / 2);
      const size = clamp(length, minimum(), extent());
      viewport(anchor - ((anchor - view.left) * size) / span(), size);
    }

    function fit() {
      view.left = 0;
      view.span = null;
      if (base) draw();
    }

    function zoomAB() {
      if (!activeAB()) return F.toast('Set both A and B playback points to zoom to the range.');
      const len = F.b - F.a;
      viewport(F.a - len * 0.05, len * 1.1);
    }

    function canvasContext(canvas) {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return null;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      const ctx = canvas.getContext('2d');
      ctx.scale(ratio, ratio);
      return { ctx, w, h };
    }

    function drawScale() {
      const surface = canvasContext(scale.querySelector('canvas'));
      if (!surface) return;
      const { ctx, w, h } = surface;
      const style = getComputedStyle(base);
      const ideal = 83 / pps;
      const frameTicks = [1, 2, 5, 10, 15, 20, 30, 60].map((n) => n * frame()).filter((t) => t < 1);
      const steps = [...frameTicks, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400];
      const step = steps.find((t) => t >= ideal) || Math.ceil(ideal / 3600) * 3600;
      const subdivisions = step < 1 ? Math.max(1, Math.min(5, Math.round(step / frame()))) : 5;
      const sub = step / subdivisions;
      ctx.font = '11px ui-monospace,Consolas,monospace';
      ctx.fillStyle = style.getPropertyValue('--muted');
      for (let i = Math.floor(view.left / sub); i * sub <= view.left + span(); i++) {
        const t = i * sub;
        const x = Math.round(timeX(t));
        const major = i % subdivisions === 0;
        ctx.globalAlpha = major ? 0.75 : 0.4;
        ctx.fillRect(x, h - (major ? 8 : 4), 1, major ? 8 : 4);
        if (major) {
          const stamp = F.time(t);
          const text = step < 1 ? stamp : stamp.slice(0, 8);
          const short = text.startsWith('00:') ? text.slice(3) : text;
          const labelWidth = ctx.measureText(short).width;
          ctx.globalAlpha = 1;
          if (x < w - labelWidth / 2) ctx.fillText(short, Math.max(4, x - labelWidth / 2), h - 14);
        }
      }
      const markers = scale.querySelector('.ft-markers');
      markers.innerHTML = (F.p.markers || [])
        .map((marker, i) => {
          if (!Number.isFinite(marker?.time)) return '';
          const x = timeX(marker.time);
          if (x < 0 || x > w) return '';
          const title = F.esc((marker.name || 'Marker') + ' • ' + F.time(marker.time) + ' • Right-click to edit');
          return `<button type="button" class="ft-marker" data-marker="${i}" style="left:${clamp(x, 5, w - 6)}px" title="${title}" aria-label="${title}"></button>`;
        })
        .join('');
    }

    function drawMap() {
      const surface = canvasContext(map.querySelector('canvas'));
      if (!surface) return;
      const { ctx, w, h } = surface;
      const ratio = w / extent();
      const row = h / Math.max(1, styles.length);
      const index = new Map(F.p.tracks.map((track, i) => [track.id, i]));
      ctx.globalAlpha = 0.45;
      F.p.clips.forEach((c) => {
        const i = index.get(c.trackId);
        if (i == null) return;
        ctx.fillStyle = styles[i].color;
        ctx.fillRect(c.start * ratio, i * row, Math.max(1, c.duration * ratio - 1), Math.max(1, row - 1));
      });
      windowBox.style.left = Math.min(w - 4, view.left * ratio) + 'px';
      windowBox.style.width = Math.max(4, span() * ratio) + 'px';
    }

    function styleRows() {
      const textTracks = new Set(F.p.clips.filter((c) => c.text != null).map((c) => c.trackId));
      F.p.tracks.filter((track) => track.name === 'Titles').forEach((track) => textTracks.add(track.id));
      F.p.clips.forEach((c) => {
        if (c.text == null) textTracks.delete(c.trackId);
      });
      let ai = 0,
        vi = 0;
      styles = F.p.tracks.map((track) => {
        const title = textTracks.has(track.id);
        const audio = track.type === 'audio';
        const defaultColor = title
          ? '#bd9bff'
          : audio
            ? audioColors[ai++ % audioColors.length]
            : videoColors[vi++ % videoColors.length];
        const color = /^#[0-9a-f]{6}$/i.test(track.color) ? track.color : defaultColor;
        return { title, audio, color, defaultColor, icon: title ? 'type' : audio ? 'audio-lines' : 'film' };
      });
      const preferred = parseFloat(getComputedStyle(base).getPropertyValue('--track-height'));
      const weights = styles.reduce((sum, s) => sum + (s.title ? 0.65 : s.audio ? 1 : 1.15), 0);
      const regular = Number.isFinite(preferred)
        ? preferred
        : clamp(tracks.clientHeight / Math.max(weights, 1), 43, 83);
      styles.forEach((s, i) => {
        const relative = s.title ? 0.65 : s.audio ? 1 : 1.15;
        const override = F.p.tracks[i].height;
        const requested = Number.isFinite(override) ? override : Math.floor(regular * relative);
        s.height = clamp(requested, s.title ? 30 : 41, 240);
      });
    }

    function trackRow(track, i) {
      const { audio, color, icon, height } = styles[i];
      const name = F.esc(track.name);
      const toggle = (action, icon, label, on) =>
        button(action, icon, label + ' • ' + track.name, 'ft-toggle-' + action + (on ? ' ft-on' : ''), !!on, 14);
      const visibility = audio
        ? ''
        : toggle('hide', track.hidden ? 'eye-off' : 'eye', track.hidden ? 'Show' : 'Hide', track.hidden);
      return `<div class="ft-track ${audio ? 'ft-audio-track' : ''} ${track.locked ? 'ft-locked' : ''}"
        data-track="${i}" style="--ft-h:${height}px;--ft-color:${color}">
      <div class="ft-head">
        <button type="button" class="ft-track-name" data-action="track" title="Track settings · ${name}">
          ${F.icon(icon, 16)}<span>${name}</span>
        </button>
        <div class="ft-controls">
          ${visibility}
          ${toggle('mute', track.mute ? 'volume-x' : 'volume-2', track.mute ? 'Unmute' : 'Mute', track.mute)}
          ${audio ? toggle('solo', 'headphones', track.solo ? 'End solo' : 'Solo', track.solo) : ''}
          ${toggle('lock', track.locked ? 'lock' : 'lock-open', track.locked ? 'Unlock' : 'Lock', track.locked)}
        </div>
      </div>
      <div class="ft-lane"></div>
    </div>`;
    }

    function picture(clip, asset, from, to, pxWidth) {
      if (!asset?.thumb) return '';
      if (!asset.strip?.length || asset.strip.length === 1) {
        return '<div class="ft-frames" data-cover></div>';
      }
      const n = Math.max(1, Math.ceil(pxWidth / 77));
      const images = [];
      for (let i = 0; i < n; i++) {
        const time = from + ((i + 0.5) * (to - from)) / n;
        const source = F.fx.sourceTime(clip, asset, time);
        const index = clamp(Math.floor((source / asset.duration) * asset.strip.length), 0, asset.strip.length - 1);
        images.push(`<img alt="" draggable="false" data-frame="${index}">`);
      }
      return '<div class="ft-frames">' + images.join('') + '</div>';
    }

    function clipMarkup(clip, index, row) {
      const start = timeX(clip.start),
        end = timeX(clip.start + clip.duration);
      if (end <= 0 || start >= width) return '';
      const x = Math.max(start, 0),
        right = Math.min(width, end);
      const w = Math.max(right - x - 2, 2);
      const from = (x - start) / pps,
        to = (right - start) / pps;
      const asset = F.asset(clip.assetId),
        text = clip.text != null;
      const style = styles[row];
      const audio = style.audio || asset?.type === 'audio';
      const selected = F.selected.has(clip.id);
      const inactive = audio ? clip.muted : clip.hidden;
      const classes = [
        'ft-piece',
        text && 'ft-text',
        selected && 'ft-selected',
        inactive && 'ft-inactive',
        start < 0 && 'ft-leftcut',
        end > width && 'ft-rightcut',
        temporary?.has(clip.id) && 'ft-grabbed',
      ]
        .filter(Boolean)
        .join(' ');
      const label = F.esc(clipName(clip));
      const info = [
        clip.speed !== 1 && clip.speed ? clip.speed + '×' : '',
        clip.reverse && 'REV',
        clip.fx?.length ? 'FX' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const badges =
        (clip.hidden && !audio ? F.icon('eye-off', 12) : '') + (clip.muted ? F.icon('volume-x', 12) : '');
      const icon = text ? 'type' : audio ? 'audio-lines' : 'film';
      const footage = text
        ? ''
        : audio
          ? '<div class="ft-audio"><canvas></canvas></div>'
          : picture(clip, asset, from, to, w);
      const ranges = (clip.ranges || [])
        .map((range) => {
          if (range.end <= from || range.start >= to || (!range.mute && !range.hide)) return '';
          const flags = [range.mute && 'Muted', range.hide && 'Hidden'].filter(Boolean).join(' · ');
          return `<span class="ft-muted-span" title="${flags}" style="left:${(range.start - from) * pps}px;width:${(range.end - range.start) * pps}px"></span>`;
        })
        .join('');
      const paint = text && !style.title && style.color === style.defaultColor ? ' --ft-color:#bd9bff' : '';
      return `<div class="${classes}" style="left:${x}px;width:${w}px;${paint}" data-index="${index}"
      role="button" tabindex="0" aria-pressed="${selected}" aria-label="${label}"
      title="${label} · ${F.time(clip.start)} – ${F.time(clip.start + clip.duration)}">
      <div class="ft-clip-label">${F.icon(icon, 13)}${badges}<span>${label}</span>
        ${info ? '<b class="ft-note">' + F.esc(info) + '</b>' : ''}</div>
      ${footage}${ranges}
      ${start >= 0 ? '<span class="ft-trim ft-trim-l" data-edge="left" title="Trim start"></span>' : ''}
      ${end <= width ? '<span class="ft-trim ft-trim-r" data-edge="right" title="Trim end"></span>' : ''}
    </div>`;
    }

    function waveform(canvas, clip, asset, row) {
      const surface = canvasContext(canvas);
      if (!surface) return;
      const { ctx, w, h } = surface;
      const peaks = asset?.peaks;
      ctx.fillStyle = styles[row].color;
      const mid = h / 2;
      ctx.globalAlpha = 0.42;
      ctx.fillRect(0, Math.floor(mid), w, 1);
      if (!peaks?.length || !asset.duration) return;
      ctx.globalAlpha = 0.96;
      const binsPerSecond = peaks.length / asset.duration;
      const first = Math.max(0, view.left - clip.start);
      const bin = (x) => F.fx.sourceTime(clip, asset, first + x / pps) * binsPerSecond;
      const stride = w > 60 ? 2 : 1;
      let previous = bin(0);
      for (let x = 0; x < w; x += stride) {
        const a = previous,
          b = bin(x + stride);
        previous = b;
        const lo = Math.max(0, Math.floor(Math.min(a, b))),
          hi = Math.min(peaks.length, Math.ceil(Math.max(a, b)));
        let peak = 0;
        for (let j = lo; j < hi; j++) peak = Math.max(peak, peaks[j]);
        const amp = Math.min(1, peak) * (mid - 1);
        ctx.fillRect(x, mid - amp, stride * 0.76, Math.max(1, 2 * amp));
      }
    }

    function drawClips() {
      const body = styles.map(() => []);
      const index = new Map(F.p.tracks.map((track, i) => [track.id, i]));
      F.p.clips.forEach((original, i) => {
        const clip = temporary?.get(original.id) || original;
        const row = index.get(clip.trackId);
        if (row != null) body[row].push(clipMarkup(clip, i, row));
      });
      Array.from(tracks.children).forEach((row, i) => {
        const lane = row.querySelector('.ft-lane');
        lane.innerHTML = body[i].join('');
        lane.querySelectorAll('.ft-piece').forEach((piece) => {
          const original = F.p.clips[Number(piece.dataset.index)];
          const c = temporary?.get(original.id) || original;
          const asset = F.asset(c.assetId);
          const audio = piece.querySelector('canvas');
          if (audio) waveform(audio, c, asset, i);
          const cover = piece.querySelector('[data-cover]');
          if (cover && asset?.thumb) cover.style.backgroundImage = 'url("' + asset.thumb + '")';
          piece.querySelectorAll('img[data-frame]').forEach((img) => {
            img.src = asset.strip[Number(img.dataset.frame)] || asset.thumb;
          });
        });
      });
    }

    function draw() {
      if (!base?.isConnected || !base.clientWidth) return;
      if (view.span) {
        view.span = clamp(view.span, minimum(), extent());
        view.left = clamp(view.left, 0, extent() - span());
      }
      styleRows();
      const scroll = tracks.scrollTop;
      tracks.innerHTML = F.p.tracks.map(trackRow).join('');
      tracks.scrollTop = scroll;
      const gutter = Math.max(0, tracks.offsetWidth - tracks.clientWidth);
      scale.style.marginRight = map.style.marginRight = gutter + 'px';
      width = Math.max(1, scale.clientWidth);
      pps = width / span();
      drawScale();
      drawClips();
      drawMap();
      sliderPosition();
      lastDisplay = null;
      tick(false);
    }

    function tick(follow = true) {
      if (!base?.isConnected) return;
      if (follow && F.playing && view.span && (F.t > view.left + span() || F.t < view.left)) {
        viewport(F.t - span() * 0.12, span());
        return;
      }
      const stamp = F.time(F.t);
      if (stamp !== lastDisplay) {
        timer.textContent = stamp;
        lastDisplay = stamp;
      }
      head.style.transform = 'translateX(' + timeX(F.t) + 'px)';
      needle.style.left = clamp((F.t / extent()) * 100, 0, 100) + '%';
      region.hidden = !activeAB();
      if (!region.hidden) {
        region.style.left = timeX(F.a) + 'px';
        region.style.width = (F.b - F.a) * pps + 'px';
      }
    }

    // Pointer gestures remain active if a timeline redraw replaces a clip's DOM.
    function gesture(start, move, finish, cancel = finish) {
      const ctl = new AbortController();
      const listen = (name, fn) =>
        base.ownerDocument.defaultView.addEventListener(name, fn, { signal: ctl.signal, capture: true });
      let moved = false,
        next,
        pending;
      function flush() {
        cancelAnimationFrame(pending);
        pending = null;
        if (next) move(next);
        next = null;
      }
      function end(e, aborted) {
        if (e.pointerId != null && e.pointerId !== start.pointerId) return;
        ctl.abort();
        flush();
        guide.hidden = tag.hidden = true;
        if (aborted) cancel?.(e, moved);
        else finish?.(e, moved);
      }
      listen('pointermove', (e) => {
        if (e.pointerId !== start.pointerId) return;
        if (!moved && Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < 3) return;
        moved = true;
        next = e;
        if (!pending) pending = requestAnimationFrame(flush);
      });
      listen('pointerup', (e) => end(e, false));
      listen('pointercancel', (e) => end(e, true));
      listen('blur', (e) => end(e, true));
      listen('keydown', (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          end(e, true);
        }
      });
    }

    function positionHint(time, text) {
      const x = clamp(timeX(time), 0, width);
      guide.hidden = false;
      guide.style.left = x + 'px';
      tag.hidden = !text;
      if (text) {
        tag.textContent = text;
        tag.style.left = clamp(x + 6, 0, Math.max(0, width - tag.offsetWidth)) + 'px';
      }
    }

    function boundaries(exclude) {
      const times = [0, F.t, ...(F.p.markers || []).map((m) => m?.time).filter(Number.isFinite)];
      if (Number.isFinite(F.a)) times.push(F.a);
      if (Number.isFinite(F.b)) times.push(F.b);
      for (const c of F.p.clips) {
        if (!exclude.has(c.id)) times.push(c.start, c.start + c.duration);
      }
      return times;
    }

    function snapDelta(delta, edges, targets, ignore) {
      let dist = Math.min(0.6, 8 / pps),
        best = quantize(delta);
      if (snap && !ignore) {
        for (const edge of edges) {
          for (const point of targets) {
            const diff = point - edge;
            if (Math.abs(delta - diff) < dist) {
              dist = Math.abs(delta - diff);
              best = diff;
            }
          }
        }
      }
      return best;
    }

    function trimDelta(clip, edge, delta) {
      const asset = F.asset(clip.assetId);
      const finite = asset && ['audio', 'video'].includes(asset.type) && Number.isFinite(asset.duration);
      const speed = clip.speed || 1;
      const sourceStart = (clip.in || 0) / speed;
      const tail = finite ? Math.max(0, asset.duration / speed - sourceStart - clip.duration) : Infinity;
      const spare = Math.max(0, clip.duration - frame());
      if (edge === 'left') {
        const limit = finite ? (clip.reverse ? tail : sourceStart) : Infinity;
        return clamp(delta, -Math.min(limit, clip.start), spare);
      }
      return clamp(delta, -spare, clip.reverse && finite ? sourceStart : tail);
    }

    function editClip(event, piece) {
      const clip = F.p.clips[Number(piece.dataset.index)];
      if (!clip) return;
      const additive = event.shiftKey || event.ctrlKey || event.metaKey;
      const edge = event.target.closest('[data-edge]')?.dataset.edge;
      if (locked(clip)) return F.select(clip.id, additive);
      if (blade) {
        F.pause();
        F.select(clip.id);
        F.seek(quantize(timeAt(event.clientX)));
        return F.split();
      }
      event.preventDefault();
      F.pause();
      const oldSelection = new Set(F.selected);
      if (!F.selected.has(clip.id)) {
        if (!additive) F.selected.clear();
        F.selected.add(clip.id);
        drawClips();
      }
      const group = edge ? [clip] : F.p.clips.filter((c) => F.selected.has(c.id) && !locked(c));
      const targets = boundaries(new Set(group.map((c) => c.id)));
      const edges = edge
        ? [edge === 'left' ? clip.start : clip.start + clip.duration]
        : group.flatMap((c) => [c.start, c.start + c.duration]);
      const minStart = Math.min(...group.map((c) => c.start));
      const row = F.p.tracks.findIndex((track) => track.id === clip.trackId);
      const sourceRows = group.map((c) => F.p.tracks.findIndex((track) => track.id === c.trackId));
      const start = timeAt(event.clientX);
      let amount = 0,
        rowOffset = 0;
      function preview(e) {
        const x = e.clientX - scale.getBoundingClientRect().left;
        if (view.span && (x < 0 || x > width)) {
          view.left = clamp(view.left + ((x < 0 ? x : x - width) / pps) * 0.35, 0, extent() - span());
          drawScale();
          drawMap();
          tick(false);
        }
        const change = snapDelta(timeAt(e.clientX) - start, edges, targets, e.altKey);
        temporary = new Map();
        if (edge) {
          amount = trimDelta(clip, edge, change);
          const clone = structuredClone(clip);
          F.trimClip(clone, edge === 'left' ? amount : 0, edge === 'right' ? amount : 0);
          temporary.set(clip.id, clone);
          positionHint(edges[0] + amount, F.time(clone.duration));
        } else {
          amount = Math.max(-minStart, change);
          const target = laneAt(e.clientY);
          const offset = target < 0 ? 0 : target - row;
          const valid = sourceRows.every((i) => {
            const dest = F.p.tracks[i + offset];
            return dest && !dest.locked && dest.type === F.p.tracks[i].type;
          });
          rowOffset = valid ? offset : 0;
          group.forEach((c, i) => {
            const destination = F.p.tracks[sourceRows[i] + rowOffset];
            temporary.set(c.id, { ...c, start: c.start + amount, trackId: destination.id });
          });
          positionHint(clip.start + amount, F.time(clip.start + amount));
        }
        drawClips();
      }
      gesture(
        event,
        preview,
        (e, moved) => {
          const changes = temporary;
          temporary = null;
          if (moved && changes && (amount || rowOffset)) {
            group.forEach((c) => Object.assign(c, changes.get(c.id)));
            F.commit(edge ? 'Trim clip' : 'Move clips');
          } else {
            F.selected.clear();
            oldSelection.forEach((id) => F.selected.add(id));
            F.select(clip.id, additive);
          }
        },
        () => {
          temporary = null;
          F.selected.clear();
          oldSelection.forEach((id) => F.selected.add(id));
          draw();
        }
      );
    }

    function panMap(event) {
      event.preventDefault();
      const bounds = map.getBoundingClientRect();
      const secondsPerPixel = extent() / bounds.width;
      const edge = event.target.closest('[data-handle]')?.dataset.handle;
      if (!event.target.closest('.ft-window')) {
        viewport((event.clientX - bounds.left) * secondsPerPixel - span() / 2, span());
      }
      const left = view.left,
        size = span(),
        right = left + size;
      gesture(event, (e) => {
        const change = (e.clientX - event.clientX) * secondsPerPixel;
        if (edge === 'left') {
          const start = clamp(left + change, 0, right - minimum());
          viewport(start, right - start);
        } else if (edge === 'right') {
          viewport(left, clamp(size + change, minimum(), extent() - left));
        } else viewport(left + change, size);
      });
    }

    function scrub(event) {
      const choose = (x) => clamp(quantize(timeAt(x)), 0, F.duration());
      const start = choose(event.clientX);
      F.pause();
      if (event.shiftKey) {
        const oldA = F.a,
          oldB = F.b;
        gesture(
          event,
          (e) => {
            const end = choose(e.clientX);
            F.a = Math.min(start, end);
            F.b = Math.max(start, end);
            tick(false);
          },
          () => F.refresh(),
          () => {
            F.a = oldA;
            F.b = oldB;
            tick(false);
          }
        );
        return;
      }
      F.seek(start);
      gesture(event, (e) => F.seek(choose(e.clientX)));
    }

    function moveMarker(event, button) {
      const marker = F.p.markers[Number(button.dataset.marker)];
      const start = marker.time;
      gesture(
        event,
        (e) => {
          marker.time = clamp(quantize(timeAt(e.clientX)), 0, F.duration());
          positionHint(marker.time, F.time(marker.time));
          drawScale();
        },
        (e, moved) => {
          if (moved) F.commit('Move marker');
          else F.seek(marker.time);
        },
        () => {
          marker.time = start;
          drawScale();
        }
      );
    }

    function pointer(event) {
      if (!event.isPrimary || event.button !== 0) return;
      const target = event.target;
      const marker = target.closest('[data-marker]');
      if (marker) return moveMarker(event, marker);
      const piece = target.closest('.ft-piece');
      if (piece) return editClip(event, piece);
      if (target.closest('.ft-map')) return panMap(event);
      if (target.closest('.ft-scale,.ft-lane')) scrub(event);
    }

    function editMarker(marker) {
      F.pause();
      F.p.markers ||= [];
      const name = marker?.name || 'Marker ' + (F.p.markers.length + 1);
      const start = F.time(marker?.time ?? F.t);
      const body = F.dialog(
        marker ? 'Edit marker' : 'Add marker',
        `<form class="ft-dialog">
        <label class="field">Name<input name="markerName" value="${F.esc(name)}" required></label>
        <label class="field">Timecode or seconds<input name="markerTime" value="${start}" required></label>
        <div class="ft-line">
          ${marker ? '<button type="button" data-remove>Remove marker</button>' : ''}
          <button class="primary">${marker ? 'Save' : 'Add marker'}</button>
        </div>
      </form>`
      );
      const form = body.querySelector('form');
      form.elements.markerName.select();
      const remove = body.querySelector('[data-remove]');
      if (remove)
        remove.onclick = () => {
          F.p.markers.splice(F.p.markers.indexOf(marker), 1);
          body.close();
          F.commit('Delete marker');
        };
      form.onsubmit = (e) => {
        e.preventDefault();
        const field = form.elements.markerTime;
        const t = F.parseTime(field.value);
        if (!Number.isFinite(t) || t < 0 || t > F.duration() + frame() / 2) {
          field.setCustomValidity('Choose a time within this project.');
          field.reportValidity();
          field.oninput = () => field.setCustomValidity('');
          return;
        }
        const item = marker || {};
        item.name = form.elements.markerName.value.trim() || name;
        item.time = Math.min(F.duration(), quantize(t));
        if (!marker) F.p.markers.push(item);
        body.close();
        F.commit('Edit marker');
      };
    }

    function addTrack() {
      const body = F.dialog(
        'Add track',
        `<div class="ft-dialog">
      <button data-add="video">${F.icon('film')}Video, image or title</button>
      <button data-add="audio">${F.icon('audio-lines')}Audio</button>
    </div>`
      );
      body.querySelectorAll('[data-add]').forEach(
        (b) =>
          (b.onclick = () => {
            F.close();
            F.addTrack(b.dataset.add);
            const i = b.dataset.add === 'audio' ? F.p.tracks.length - 1 : 0;
            tracks.children[i]?.scrollIntoView({ block: 'nearest' });
          })
      );
    }

    function trackDialog(index) {
      const collection = F.p.tracks;
      const track = collection[index];
      if (!track) return;
      const ops = [
        ['mute', track.mute ? 'Unmute' : 'Mute'],
        ['solo', track.solo ? 'End solo' : 'Solo'],
        ['locked', track.locked ? 'Unlock' : 'Lock'],
      ];
      if (track.type !== 'audio') ops.push(['hidden', track.hidden ? 'Show' : 'Hide']);
      const option = ([key, label]) => `<button data-toggle="${key}" aria-pressed="${!!track[key]}"
      class="${track[key] ? 'primary' : ''}">${label}</button>`;
      const body = F.dialog(
        'Track settings',
        `<div class="ft-dialog">
      <label class="field">Name<input name="trackName" value="${F.esc(track.name)}" maxlength="120" type="text"></label>
      <div class="ft-line">
        <label class="field">Track colour<input name="trackColor" type="color" value="${styles[index].color}"></label>
        <label class="field">Height in pixels<input name="trackHeight" type="number"
          value="${Number.isFinite(track.height) ? track.height : ''}" min="${styles[index].title ? 30 : 41}" max="240" placeholder="Auto"></label>
      </div>
      <button data-reset>Reset track style</button>
      <div class="ft-line">${ops.map(option).join('')}</div>
      <div class="ft-line">
        <button data-step="-1" ${index === 0 ? 'disabled' : ''}>${F.icon('arrow-up')} Move up</button>
        <button data-step="1" ${index === collection.length - 1 ? 'disabled' : ''}>${F.icon('arrow-down')} Move down</button>
      </div>
      <div class="ft-line"><button data-remove ${track.locked ? 'disabled' : ''}>${F.icon('trash-2')} Remove track</button>
      <button class="primary" data-apply>Done</button></div></div>`
      );
      const color = body.querySelector('[name=trackColor]');
      const height = body.querySelector('[name=trackHeight]');
      body.querySelector('[data-reset]').onclick = () => {
        color.value = styles[index].defaultColor;
        height.value = '';
      };
      const update = () => {
        track.name = body.querySelector('[name=trackName]').value.trim() || track.name;
        if (color.value === styles[index].defaultColor) delete track.color;
        else track.color = color.value;
        if (height.value) track.height = clamp(Math.round(height.valueAsNumber), Number(height.min), 240);
        else delete track.height;
      };
      body.querySelectorAll('[data-toggle]').forEach(
        (b) =>
          (b.onclick = () => {
            update();
            const key = b.dataset.toggle;
            track[key] = !track[key];
            F.close();
            F.commit('Update track');
          })
      );
      body.querySelectorAll('[data-step]').forEach(
        (b) =>
          (b.onclick = () => {
            update();
            collection.splice(index, 1);
            collection.splice(index + Number(b.dataset.step), 0, track);
            F.close();
            F.commit('Reorder tracks');
          })
      );
      body.querySelector('[data-remove]').onclick = async () => {
        const count = F.p.clips.filter((c) => c.trackId === track.id).length;
        if (count && !(await F.confirm(`Remove ${track.name} and its ${count} clip${count === 1 ? '' : 's'}?`)))
          return;
        F.p.clips = F.p.clips.filter((c) => {
          if (c.trackId !== track.id) return true;
          F.selected.delete(c.id);
          return false;
        });
        collection.splice(index, 1);
        F.close();
        F.commit('Remove track');
      };
      body.querySelector('[data-apply]').onclick = () => {
        update();
        F.close();
        F.commit('Update track');
      };
    }

    function click(event) {
      const b = event.target.closest('[data-action]');
      if (!b) return;
      const action = b.dataset.action;
      const row = b.closest('[data-track]');
      if (row) {
        const index = Number(row.dataset.track),
          track = F.p.tracks[index];
        if (action === 'track') return trackDialog(index);
        const key = { hide: 'hidden', mute: 'mute', solo: 'solo', lock: 'locked' }[action];
        if (key) {
          track[key] = !track[key];
          F.commit('Update track');
        }
        return;
      }
      switch (action) {
        case 'select':
        case 'blade':
          blade = action === 'blade';
          toolbar();
          break;
        case 'snap':
          snap = !snap;
          toolbar();
          break;
        case 'undo':
          F.undo();
          break;
        case 'redo':
          F.redo();
          break;
        case 'split':
          F.split();
          break;
        case 'duplicate':
          F.duplicate();
          break;
        case 'delete':
          F.deleteClips();
          break;
        case 'ripple':
          F.deleteClips(true);
          break;
        case 'mark':
          editMarker();
          break;
        case 'ab':
          zoomAB();
          break;
        case 'in':
          zoom(span() / 1.65);
          break;
        case 'out':
          zoom(span() * 1.65);
          break;
        case 'fit':
          fit();
          break;
        case 'add':
          addTrack();
          break;
      }
    }

    function clearDrop() {
      tracks.querySelectorAll('.ft-hovered').forEach((row) => row.classList.remove('ft-hovered'));
      guide.hidden = tag.hidden = true;
    }

    function dropPoint(event) {
      const row = event.target.closest('[data-track]');
      clearDrop();
      if (!row) return;
      const track = F.p.tracks[Number(row.dataset.track)];
      if (track.locked) return;
      const time = Math.max(0, snapDelta(timeAt(event.clientX), [0], boundaries(new Set()), event.altKey));
      return { track, time, row };
    }

    function dragOver(event) {
      if (
        !event.dataTransfer.types.some((type) => ['Files', 'text/plain', 'application/x-fusideo'].includes(type))
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      const target = dropPoint(event);
      if (!target) {
        event.dataTransfer.dropEffect = 'none';
        return;
      }
      event.dataTransfer.dropEffect = 'copy';
      target.row.classList.add('ft-hovered');
      positionHint(target.time, F.time(target.time));
    }

    async function drop(event) {
      event.preventDefault();
      event.stopPropagation();
      const target = dropPoint(event);
      if (!target) return;
      const { track } = target;
      let { time } = target;
      try {
        const dt = event.dataTransfer;
        const id = dt.getData('application/x-fusideo') || dt.getData('text/plain');
        const files = dt.files.length ? await F.importFiles([...dt.files]) : [F.asset(id)].filter(Boolean);
        for (const asset of files) {
          const type = asset.type === 'audio' ? 'audio' : 'video';
          const lane = type === track.type ? track : F.p.tracks.find((t) => t.type === type && !t.locked);
          F.add(asset.id, lane?.id, time);
          time += asset.duration || 5;
        }
      } catch (e) {
        F.toast(e.message);
      }
    }

    function bind() {
      base.addEventListener('pointerdown', pointer);
      base.addEventListener('click', click);
      base.addEventListener('contextmenu', (e) => {
        const marker = e.target.closest('[data-marker]');
        const piece = e.target.closest('.ft-piece');
        const row = e.target.closest('[data-track]');
        if (marker) {
          e.preventDefault();
          editMarker(F.p.markers[Number(marker.dataset.marker)]);
        } else if (piece) {
          e.preventDefault();
          F.select(F.p.clips[Number(piece.dataset.index)].id);
          F.command('clipMenu', piece);
        } else if (row) {
          e.preventDefault();
          trackDialog(Number(row.dataset.track));
        }
      });
      base.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        const piece = event.target.closest('.ft-piece');
        if (piece)
          F.select(F.p.clips[Number(piece.dataset.index)].id, event.shiftKey || event.ctrlKey || event.metaKey);
        const marker = event.target.closest('[data-marker]');
        if (marker) F.seek(F.p.markers[Number(marker.dataset.marker)].time);
      });
      tools.addEventListener('input', (e) => {
        const fraction = Number(e.target.value) / 1000;
        zoom(extent() * Math.pow(minimum() / extent(), fraction));
      });
      tracks.addEventListener('dragover', dragOver);
      tracks.addEventListener('dragleave', (e) => {
        if (!tracks.contains(e.relatedTarget)) clearDrop();
      });
      tracks.addEventListener('drop', drop);
      byClass('body').addEventListener(
        'wheel',
        (event) => {
          if (event.ctrlKey || event.metaKey || event.altKey) {
            event.preventDefault();
            const target = clamp(timeAt(event.clientX), view.left, view.left + span());
            zoom(span() * Math.exp(clamp(event.deltaY, -160, 160) * 0.0025), target);
          } else if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
            event.preventDefault();
            viewport(view.left + (event.deltaX || event.deltaY) / pps, span());
          }
        },
        { passive: false }
      );
      observer = new ResizeObserver(() => {
        cancelAnimationFrame(raFrame);
        raFrame = requestAnimationFrame(draw);
      });
      observer.observe(base);
    }

    function basic(on) {
      basicMode = !!on;
      base?.classList.toggle('ft-basic', basicMode);
    }

    function mount(el) {
      if (!base || base.parentElement !== el) {
        observer?.disconnect();
        el.innerHTML = `<div class="ft" aria-label="Timeline">
        <div class="ft-tools" role="toolbar" aria-label="Timeline tools"></div>
        <div class="ft-body">
          <div class="ft-ruler">
            <div class="ft-timer"></div>
            <div class="ft-scale" title="Scrub • Shift-drag to mark A/B • Ctrl-scroll to zoom">
              <canvas></canvas><div class="ft-markers"></div>
            </div>
          </div>
          <div class="ft-tracks"></div>
          <div class="ft-guides">
            <div class="ft-ab" hidden></div>
            <div class="ft-head-line"></div>
            <div class="ft-drop-line" hidden></div>
            <span class="ft-drag-tag" hidden></span>
          </div>
        </div>
        <div class="ft-nav">
          <div class="ft-add"><button type="button" data-action="add">${F.icon('plus', 15)} Add track</button></div>
          <div class="ft-map" title="Drag the window to pan or its edges to zoom">
            <canvas></canvas>
            <div class="ft-window"><div data-handle="left"></div><div data-handle="right"></div></div>
            <div class="ft-map-needle"></div>
          </div>
        </div>
      </div>`;
        base = el.firstElementChild;
        tracks = byClass('tracks');
        scale = byClass('scale');
        map = byClass('map');
        timer = byClass('timer');
        tools = byClass('tools');
        tag = byClass('drag-tag');
        guide = byClass('drop-line');
        head = byClass('head-line');
        region = byClass('ab');
        needle = byClass('map-needle');
        windowBox = byClass('window');
        basic(basicMode);
        toolbar();
        bind();
      }
      draw();
    }

    return {
      mount,
      tick,
      zoomAB,
      fit,
      basic,
      destroy() {
        observer?.disconnect();
        cancelAnimationFrame(raFrame);
      },
      range: () => [view.left, span()],
      setRange: viewport,
    };
  };
  F.timeline = F.makeTimeline();
})();
