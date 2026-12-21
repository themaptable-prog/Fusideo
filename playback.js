(function () {
  'use strict';
  const { $, icon } = F;
  const screen = $('screen'),
    canvas = $('picture');
  const videos = new Map(),
    sounds = new Set();
  let audio,
    gain,
    seq = 0,
    frame,
    cycles = 0,
    panX = 0,
    panY = 0;
  const channelCount = () =>
    F.monitorSurround && audio?.destination.maxChannelCount >= F.sound.channels(F.p) ? F.sound.channels(F.p) : 2;
  F.clearPlayback = () => {
    for (const { video } of videos.values()) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    videos.clear();
  };
  function source(clip, a, t) {
    if (a.offline) return null;
    if (a.type === 'image') return a.img;
    if (a.type !== 'video') return null;
    const url = a.proxyUrl || a.url;
    let entry = videos.get(clip.id);
    if (!entry || entry.url !== url) {
      const video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      video.preload = 'auto';
      entry = { video, url, last: 0, lastFrame: document.createElement('canvas') };
      videos.set(clip.id, entry);
      video.onloadeddata = video.onseeked = () => {
        if (video.readyState >= 2) {
          const frame = entry.lastFrame;
          frame.width = video.videoWidth;
          frame.height = video.videoHeight;
          frame.getContext('2d').drawImage(video, 0, 0);
        }
        if (!F.playing && videos.get(clip.id) === entry) requestAnimationFrame(F.preview);
      };
      video.src = url;
    }
    entry.last = performance.now();
    const video = entry.video;
    if (video.readyState < 1) return null;
    const direct =
      F.playing &&
      !clip.reverse &&
      !clip.fx?.some((f) => (f.type === 'speed' || f.type === 'freeze') && !f.disabled);
    if (!direct && !video.paused) video.pause();
    if (Math.abs(video.currentTime - t) > (direct ? 0.1 : 0.0005) && !video.seeking) video.currentTime = t;
    if (direct) {
      video.playbackRate = Math.min(16, Math.max(0.1, clip.speed * F.rate));
      if (video.paused && !video.seeking) video.play().catch(() => {});
    }
    return video.readyState >= 2 ? video : entry.lastFrame || null;
  }
  function position() {
    const z = Number($('zoom').value);
    const w = screen.clientWidth,
      h = screen.clientHeight;
    const maxW = Math.min(w, (h * F.p.width) / F.p.height) * z;
    const maxH = (maxW * F.p.height) / F.p.width;
    panX = Math.max(-Math.max(0, maxW - w) / 2, Math.min(panX, Math.max(0, maxW - w) / 2));
    panY = Math.max(-Math.max(0, maxH - h) / 2, Math.min(panY, Math.max(0, maxH - h) / 2));
    canvas.style.width = maxW + 'px';
    canvas.style.height = maxH + 'px';
    canvas.style.transform = `translate(${panX}px,${panY}px)`;
    screen.style.cursor = F.moveLayer ? 'move' : z > 1 ? 'grab' : 'default';
  }
  new ResizeObserver(position).observe(screen);
  $('zoom').onchange = () => {
    panX = panY = 0;
    position();
  };
  screen.onpointerdown = (e) => {
    if (e.target !== canvas) return;
    if (F.moveLayer) {
      const c = F.clip();
      if (!c || F.trackOf(c)?.locked) return;
      if (F.t < c.start || F.t >= c.start + c.duration)
        return F.toast('Move the playhead inside the selected layer');
      F.pause();
      const start = { x: e.clientX, y: e.clientY, left: c.x || 0, top: c.y || 0 };
      const rect = canvas.getBoundingClientRect();
      screen.setPointerCapture(e.pointerId);
      screen.onpointermove = (ev) => {
        c.x = Math.round(start.left + ((ev.clientX - start.x) * F.p.width) / rect.width);
        c.y = Math.round(start.top + ((ev.clientY - start.y) * F.p.height) / rect.height);
        F.preview();
      };
      screen.onpointerup = screen.onpointercancel = () => {
        screen.onpointermove = screen.onpointerup = screen.onpointercancel = null;
        F.commit('Move layer');
      };
      return;
    }
    const x = e.clientX - panX,
      y = e.clientY - panY;
    screen.setPointerCapture(e.pointerId);
    screen.onpointermove = (ev) => {
      panX = ev.clientX - x;
      panY = ev.clientY - y;
      position();
    };
    screen.onpointerup = screen.onpointercancel = () => {
      screen.onpointermove = screen.onpointerup = screen.onpointercancel = null;
    };
  };
  screen.ondblclick = () => F.toggleScreen();
  F.toggleScreen = async () => {
    const mon = $('monitor');
    if (mon.ownerDocument.fullscreenElement) return mon.ownerDocument.exitFullscreen();
    if (mon.classList.contains('cinema')) return mon.classList.remove('cinema');
    try {
      await mon.requestFullscreen();
    } catch {
      mon.classList.add('cinema');
    }
  };
  // A review waveform is a monitor aid and is excluded from picture exports.
  function audioMonitor(p, t) {
    if (!p.clips.length || p.clips.some((c) => F.trackOf(c)?.type === 'video')) return;
    const c =
      p.clips.find((c) => F.selected.has(c.id) && t >= c.start && t < c.start + c.duration) ||
      p.clips.find((c) => t >= c.start && t < c.start + c.duration);
    const a = F.asset(c?.assetId);
    if (!a) return;
    const w = canvas.width,
      h = canvas.height,
      ctx = canvas.getContext('2d');
    const x0 = w * 0.06,
      span = w - 2 * x0;
    ctx.fillStyle = '#101419';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.font = '500 ' + Math.round(Math.min(w, h) * 0.045) + 'px Inter';
    ctx.fillStyle = '#f2f5f6';
    ctx.fillText(a.name, w / 2, h * 0.23, span);
    ctx.fillStyle = '#688084';
    const percent = (t - c.start) / c.duration;
    const n = Math.min(520, Math.floor(span / 2));
    const values = a.peaks || [];
    for (let i = 0; i < n; i++) {
      const time = F.fx.sourceTime(c, a, (c.duration * i) / n);
      const height = Math.max(1, h * 0.39 * (values[Math.floor((time / a.duration) * values.length)] || 0));
      ctx.fillStyle = i / n < percent ? '#5ae5c5' : '#43525a';
      ctx.fillRect(x0 + (i * span) / n, h * 0.53 - height / 2, Math.max(1, span / n - 1), height);
    }
    ctx.fillStyle = '#eee';
    ctx.fillRect(x0 + span * percent, h * 0.31, 2, h * 0.44);
    ctx.fillText(F.time(t), w / 2, h * 0.87);
  }
  F.preview = () => {
    const p = F.p,
      scale = Math.min(1, (F.layout?.quality || 1280) / Math.max(p.width, p.height));
    const w = Math.round(p.width * scale),
      h = Math.round(p.height * scale);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      position();
    }
    const t = Math.min(F.t, Math.max(0, F.duration() - 1 / p.fps / 2));
    F.fx.paint(p, canvas, t, source);
    audioMonitor(p, t);
    F.dock?.tick();
    $('time').textContent = F.time(F.t);
    $('total').textContent = F.time(F.duration());
    $('emptyImport').hidden = p.clips.length > 0;
    const now = performance.now();
    for (const [id, v] of videos) {
      if (now - v.last > 100) v.video.pause();
      if (now - v.last > 10000 || !p.clips.some((c) => c.id === id)) {
        v.video.removeAttribute('src');
        v.video.load();
        videos.delete(id);
      }
    }
  };
  const update = () => {
    F.preview();
    F.timeline.tick();
    F.fx.tick?.();
  };
  F.seek = (time) => {
    const play = F.playing;
    if (play) F.pause();
    F.t = Math.max(0, Math.min(Number(time) || 0, F.duration()));
    update();
    if (play) F.play();
  };
  F.pause = () => {
    F.playing = false;
    seq++;
    cancelAnimationFrame(frame);
    $('play').innerHTML = icon('play', 19);
    for (const { video } of videos.values()) video.pause();
    for (const s of sounds) {
      try {
        s.stop();
      } catch {}
      s.disconnect();
    }
    sounds.clear();
  };
  async function context() {
    if (!audio) {
      audio = new AudioContext();
      gain = audio.createGain();
      gain.connect(audio.destination);
    }
    await audio.resume();
    const count = channelCount();
    if (audio.destination.channelCount !== count && audio.destination.maxChannelCount >= count)
      audio.destination.channelCount = count;
    gain.gain.value = F.volume;
    return count;
  }
  F.play = async (repeating = false) => {
    if (F.playing) return F.pause();
    if (!F.duration()) return F.toast('Add a clip to start playback');
    if (!repeating) cycles = 0;
    const id = ++seq;
    F.playing = true;
    $('play').innerHTML = icon('pause', 19);
    const lim = F.duration();
    const start = F.loop && F.a != null && F.a < lim ? F.a : 0;
    const end = F.loop && F.b > start ? Math.min(lim, F.b) : lim;
    if (F.t < start || F.t >= end - 0.0001) F.t = start;
    const origin = F.t;
    let at = origin,
      when,
      pending = false;
    try {
      const channels = await context();
      if (seq !== id) return;
      const schedule = async () => {
        if (pending || at >= end - 0.00001 || seq !== id) return;
        pending = true;
        const next = Math.min(at + Math.max(2, F.rate * 2), end);
        const buffer = await F.sound.render(F.p, at, next, { channels, rate: audio.sampleRate });
        if (seq !== id) return;
        F.sound.observePlayback?.(buffer, at);
        const node = audio.createBufferSource();
        node.buffer = buffer;
        node.playbackRate.value = F.rate;
        node.connect(gain);
        sounds.add(node);
        node.onended = () => sounds.delete(node);
        when ??= audio.currentTime + 0.035;
        const target = when + (at - origin) / F.rate;
        const late = Math.max(0, audio.currentTime - target);
        if (late * F.rate < buffer.duration) node.start(target + late, late * F.rate);
        at = next;
        pending = false;
      };
      await schedule();
      if (seq !== id) return;
      const animate = () => {
        if (seq !== id) return;
        F.t = Math.min(end, origin + Math.max(0, audio.currentTime - when) * F.rate);
        update();
        if (F.t >= end) {
          F.pause();
          if (F.loop && (!F.repeatCount || ++cycles < F.repeatCount)) {
            F.t = start;
            F.play(true);
          }
          return;
        }
        if ((at - F.t) / F.rate < 1 && !pending)
          schedule().catch((e) => {
            if (id === seq) {
              F.pause();
              F.error(e);
            }
          });
        frame = requestAnimationFrame(animate);
      };
      animate();
    } catch (e) {
      if (seq === id) {
        F.pause();
        F.error(e);
      }
    }
  };
  F.monitorOutput = async () => {
    await context();
    const max = audio.destination.maxChannelCount || 2;
    const body = F.dialog(
      'Monitor output',
      `<div class="stack"><label class="field">Listening volume <input aria-label="Listening volume" type="range" min="0" max="1" step=".01" value="${F.volume}"></label><label class="row"><input type="checkbox" ${F.monitorSurround ? 'checked' : ''} ${max < 6 ? 'disabled' : ''}>Use discrete surround output</label><span class="muted">This output reports ${max} channels. Fusideo uses a stereo downmix whenever the project exceeds that capacity.</span></div>`
    );
    body.querySelector('[type=range]').oninput = (e) => {
      gain.gain.value = F.volume = +e.target.value;
      $('volumeButton').innerHTML = icon(F.volume ? 'volume-2' : 'volume-x');
    };
    body.querySelector('[type=checkbox]').onchange = (e) => {
      F.pause();
      F.monitorSurround = e.target.checked;
    };
  };
  F.rangeDialog = () => {
    const body = F.dialog(
      'Playback & A/B range',
      `<div class="stack"><div class="form-grid">
    ${['A', 'B'].map((k, i) => `<label class="field">${k} · seconds<div class="row"><input style="width:100%" type="number" min="0" step=".001" value="${(F[k.toLowerCase()] ?? (i ? F.duration() : 0)).toFixed(3)}"><button data-point="${i}">Now</button></div></label>`).join('')}
    <label class="field">Play count · 0 for continuous<input type="number" step="1" min="0" value="${F.repeatCount || 0}"></label>
    <label class="field">Playback speed<select>${[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((n) => `<option value="${n}" ${n === F.rate ? 'selected' : ''}>${n}×</option>`).join('')}</select></label></div>
    <label class="row"><input type="checkbox" ${F.loop ? 'checked' : ''}>Loop between A and B</label>
    <div class="row wrap"><button id="clearLoop">Clear range</button><button id="zoomLoop">Zoom to A/B</button><button id="setLoop" class="primary">Apply</button></div></div>`
    );
    const fields = body.querySelectorAll('[type=number]');
    body
      .querySelectorAll('[data-point]')
      .forEach((b, i) => (b.onclick = () => (fields[i].value = F.t.toFixed(3))));
    $('clearLoop').onclick = () => {
      F.a = F.b = null;
      F.loop = false;
      F.repeatCount = 0;
      body.close();
      F.refresh();
    };
    const apply = (zoom) => {
      const [a, b, n] = Array.from(fields, (x) => Number(x.value));
      if (a < 0 || b <= a || b > F.duration() + 0.001) return F.toast('Choose an end after A, within the project');
      F.pause();
      F.a = a;
      F.b = Math.min(b, F.duration());
      F.rate = +body.querySelector('select').value;
      F.repeatCount = Math.max(0, Math.floor(n));
      F.loop = body.querySelector('[type=checkbox]').checked;
      body.close();
      F.refresh();
      if (zoom) F.timeline.zoomAB();
    };
    $('zoomLoop').onclick = () => apply(true);
    $('setLoop').onclick = () => apply(false);
  };
})();
