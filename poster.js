(() => {
  'use strict';
  const F = window.F;
  const templateKey = 'posterTemplates';
  const templates = () => F.get(templateKey, {});
  const defaults = {
    mode: 'time',
    value: 0,
    sourceId: '',
    assetId: '',
    logoId: '',
    title: '',
    width: 1280,
    height: 720,
    zoom: 100,
    rotation: 0,
    x: 0,
    y: 0,
    fit: 'cover',
    brightness: 100,
    contrast: 100,
    saturation: 100,
    size: 10,
    colour: '#ffffff',
    align: 'left',
    line: 85,
    shade: 36,
    logoSize: 15,
    corner: 'tr',
    border: 0,
    borderColour: '#ffffff',
    fallback: 'middle',
    skipDark: false,
  };
  const clipValue = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));
  const cleanFile = (value) => String(value || 'Cover').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  const stem = (name) =>
    String(name || '')
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .trim();
  function canvas(w, h) {
    const el = document.createElement('canvas');
    el.width = Math.round(w);
    el.height = Math.round(h);
    return el;
  }
  function encode(el, type = 'image/jpeg', quality = 0.95) {
    return new Promise((resolve, reject) =>
      el.toBlob(
        (blob) => {
          if (blob && blob.type === type) resolve(blob);
          else reject(new Error('This browser cannot encode ' + type.split('/')[1].toUpperCase()));
        },
        type,
        quality
      )
    );
  }
  async function image(url) {
    if (!/^(blob:|data:image\/)/i.test(url)) throw new Error('Reconnect the local image file.');
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error('Image unavailable. Reconnect the original file.');
    }
    return img;
  }
  function assets(type) {
    return [...F.assets.values()].filter((a) => !a.temporary && (!type || a.type === type));
  }
  function referenced(cfg, key, type) {
    const asset = F.asset(cfg[key]);
    if (asset && (!type || asset.type === type)) return asset;
    const name = cfg[key + 'Name'];
    if (name) {
      const candidates = assets(type).filter((a) => a.name === name);
      if (candidates.length === 1) return candidates[0];
    }
    return null;
  }
  function match(project, cfg = {}) {
    const first = project.clips.map((c) => F.asset(c.assetId)).find((a) => a && a.type !== 'image');
    const names = [cfg.ctx?.name, cfg.ctx?.originalName, first?.name, project.name].filter(Boolean);
    for (const name of names) {
      const choices = assets('image').filter((a) => stem(a.name) === stem(name));
      if (choices.length === 1) return choices[0];
      if (choices.length > 1) throw new Error('Multiple images match ' + name + '. Select one manually.');
    }
    throw new Error('Import an image with the same filename stem, or choose a custom image.');
  }
  function primary(project, cfg) {
    const items = project.clips.map((c) => F.asset(c.assetId)).filter(Boolean);
    if (['embedded', 'source'].includes(cfg.mode)) {
      if (!cfg.ctx && (cfg.sourceId || cfg.sourceIdName)) {
        const item = referenced(cfg, 'sourceId');
        if (!item) throw new Error('Select a connected source file.');
        return item;
      }
      return items.find((a) => a.type === 'video') || items.find((a) => a.type === 'audio');
    }
    return items.find((a) => a.type !== 'image') || items[0];
  }
  function scope(project, cfg) {
    if (cfg.mode !== 'source') return project;
    const item = primary(project, cfg);
    if (!item || item.type !== 'video') throw new Error('Select a video file.');
    return {
      ...project,
      width: item.width,
      height: item.height,
      tracks: [{ id: 'source', type: 'video' }],
      clips: [{ ...F.makeClip(item, 'source', 0), duration: item.duration }],
    };
  }
  function lastFrame(project) {
    const fps = project.fps || 30;
    return Math.max(0, (Math.ceil(F.duration(project) * fps - 1e-7) - 1) / fps);
  }
  function timeAt(project, cfg) {
    const duration = F.duration(project);
    const last = lastFrame(project);
    let t = +cfg.value || 0;
    if (cfg.mode === 'percent') t = (clipValue(t, 0, 100) / 100) * duration;
    else if (cfg.mode === 'end') t = duration - t;
    if (t > duration || t < 0) {
      if (cfg.fallback === 'error') throw new Error('Thumbnail time falls outside this file.');
      t = cfg.fallback === 'last' ? last : duration / 2;
    }
    return clipValue(t, 0, last);
  }
  function timesFor(project, count) {
    const duration = F.duration(project);
    const last = lastFrame(project);
    return Array.from({ length: count }, (_, i) => Math.min(last, ((i + 0.5) * duration) / count));
  }
  // A small luma probe weighs edge detail and exposure, with a penalty for mostly black frames.
  function score(source) {
    const probe = canvas(96, 54);
    const context = probe.getContext('2d', { willReadFrequently: true });
    context.drawImage(source, 0, 0, 96, 54);
    const data = context.getImageData(0, 0, 96, 54).data;
    const count = data.length / 4;
    const luma = new Float32Array(count);
    let light = 0,
      dark = 0,
      edges = 0;
    for (let i = 0; i < count; i++) {
      const v = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
      luma[i] = v;
      light += v;
      if (v < 15) dark++;
      if (i % 96) edges += Math.abs(v - luma[i - 1]);
      if (i >= 96) edges += Math.abs(v - luma[i - 96]);
    }
    return {
      dark: dark / count > 0.82,
      quality: edges / count - Math.abs(light / count - 130) * 0.12 - (34 * dark) / count,
    };
  }
  function surface(p, width) {
    const w = p.width || 1280,
      h = p.height || 720;
    const scale = Math.min(width / w, (width * 1.5) / h, 1);
    return canvas(Math.max(1, w * scale), Math.max(1, h * scale));
  }
  async function acquire(project, cfg, width, cancelled = () => false) {
    if (cfg.mode === 'image' || cfg.mode === 'match') {
      const item = cfg.mode === 'match' ? match(project, cfg) : referenced(cfg, 'assetId', 'image');
      if (!item?.url) throw new Error('Choose an image from your media or open a file.');
      return { source: await image(item.url), label: item.name };
    }
    if (cfg.mode === 'embedded') {
      const item = primary(project, cfg);
      if (!item?.file) throw new Error('Select a sound or video file.');
      const artwork = await F.output.art(item.file);
      if (!artwork) throw new Error('No embedded cover found in ' + item.name);
      const url = URL.createObjectURL(artwork);
      try {
        return { source: await image(url), label: item.name };
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    const p = scope(project, cfg);
    const visuals = p.clips.some((c) =>
      p.tracks.some((track) => track.id === c.trackId && track.type === 'video')
    );
    if (!F.duration(p) || !visuals) throw new Error('Add video to the timeline or choose a custom image.');
    const reader = await F.fx.prepare(p);
    const frame = surface(p, width);
    let time = timeAt(p, cfg);
    try {
      if (cfg.mode !== 'auto') {
        await reader.draw(frame, time);
        if (!cfg.skipDark || !score(frame).dark) return { source: frame, time };
      }
      const small = surface(p, 240);
      let maximum = -Infinity;
      for (const t of timesFor(p, 12)) {
        if (cancelled()) throw new Error('Cancelled');
        await reader.draw(small, t);
        const { quality } = score(small);
        if (quality > maximum) {
          maximum = quality;
          time = t;
        }
      }
      await reader.draw(frame, time);
      return { source: frame, time };
    } finally {
      reader.close();
    }
  }
  function contextFor(p, cfg) {
    const item = primary(p, cfg);
    const name = item?.name || p.name + '.mp4';
    return {
      name,
      metadata: { ...item?.metadata, ...p.metadata },
      modified: item?.file?.lastModified,
      duration: F.duration(p),
      ...cfg.ctx,
    };
  }
  async function loadLogo(cfg) {
    if (!cfg.logoId && !cfg.logoIdName) return null;
    const item = referenced(cfg, 'logoId', 'image');
    if (!item?.url) throw new Error('Reconnect the logo file or remove the logo.');
    return image(item.url);
  }
  function paint(out, source, cfg, title, logo) {
    const g = out.getContext('2d');
    const { width: w, height: h } = out;
    const margin = Math.min(w, h) * 0.07;
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.save();
    g.imageSmoothingQuality = 'high';
    const angle = (cfg.rotation * Math.PI) / 180;
    const cos = Math.abs(Math.cos(angle)),
      sin = Math.abs(Math.sin(angle));
    const scale =
      cfg.fit === 'contain'
        ? Math.min(w / (source.width * cos + source.height * sin), h / (source.height * cos + source.width * sin))
        : Math.max((w * cos + h * sin) / source.width, (h * cos + w * sin) / source.height);
    g.translate(w * (0.5 + cfg.x / 100), h * (0.5 + cfg.y / 100));
    g.rotate(angle);
    g.scale((scale * cfg.zoom) / 100, (scale * cfg.zoom) / 100);
    const filters = 'filter' in g;
    if (filters)
      g.filter =
        'brightness(' + cfg.brightness + '%) contrast(' + cfg.contrast + '%) saturate(' + cfg.saturation + '%)';
    g.drawImage(source, -source.width / 2, -source.height / 2);
    g.restore();
    if (!filters && (cfg.brightness !== 100 || cfg.contrast !== 100 || cfg.saturation !== 100)) {
      F.fx.pixels?.(g, 'grade', { ...cfg, hue: 0 });
    }
    if (title) {
      const y = (h * cfg.line) / 100;
      if (cfg.shade) {
        const gradient = g.createLinearGradient(0, y - h * 0.42, 0, y + h * 0.42);
        const alpha = clipValue(cfg.shade, 0, 100) * 0.01;
        gradient.addColorStop(0, 'transparent');
        gradient.addColorStop(0.5, 'rgba(0,0,0,' + alpha + ')');
        gradient.addColorStop(1, 'transparent');
        g.fillStyle = gradient;
        g.fillRect(0, 0, w, h);
      }
      g.save();
      g.textAlign = cfg.align;
      g.textBaseline = 'middle';
      const font = (Math.min(w, h) * cfg.size) / 100;
      g.font = '750 ' + font + 'px Inter, sans-serif';
      g.fillStyle = cfg.colour;
      g.shadowColor = 'rgba(0,0,0,.45)';
      g.shadowBlur = font * 0.12;
      const x = cfg.align === 'left' ? margin : cfg.align === 'right' ? w - margin : w / 2;
      const lines = title.split('\n').slice(0, 6);
      const centre = clipValue(y, font * lines.length * 0.54, h - font * lines.length * 0.54);
      lines.forEach((s, i) =>
        g.fillText(s, x, centre + (i - (lines.length - 1) / 2) * font * 1.08, w - 2 * margin)
      );
      g.restore();
    }
    if (logo) {
      const scaleLogo = (Math.min(w / logo.width, h / logo.height) * cfg.logoSize) / 100;
      const lw = logo.width * scaleLogo,
        lh = logo.height * scaleLogo;
      const dx = cfg.corner.endsWith('r') ? w - lw - margin : margin;
      const dy = cfg.corner.startsWith('b') ? h - lh - margin : margin;
      g.drawImage(logo, dx, dy, lw, lh);
    }
    if (cfg.border) {
      g.strokeStyle = cfg.borderColour;
      g.lineWidth = (cfg.border * Math.min(w, h)) / 50;
      g.strokeRect(0, 0, w, h);
    }
  }
  function normalize(cfg) {
    const c = { ...defaults, ...cfg };
    c.width = Math.round(clipValue(c.width || defaults.width, 32, 4096));
    c.height = Math.round(clipValue(c.height || defaults.height, 32, 4096));
    return c;
  }
  const textFor = (p, cfg) => F.rules.format(cfg.title || '', contextFor(p, cfg));
  async function render(project, config = {}) {
    const cfg = normalize(config);
    const out = canvas(cfg.width, cfg.height);
    const frame = await acquire(project, cfg, Math.max(cfg.width, cfg.height));
    paint(out, frame.source, cfg, textFor(project, cfg), await loadLogo(cfg));
    return out;
  }
  async function make(project, cfg = {}) {
    return encode(await render(project, cfg));
  }
  async function cover() {
    if (!F.p.poster) return undefined;
    return make(F.p, F.p.poster);
  }

  // Assemble a looping animated WebP directly from canvas-encoded VP8 frames.
  function uint(n, size) {
    return Uint8Array.from({ length: size }, (_, i) => (n >>> (i * 8)) & 255);
  }
  function riffChunk(type, ...parts) {
    const data = new Blob(parts);
    return new Blob([type, uint(data.size, 4), data, new Uint8Array(data.size % 2)]);
  }
  async function animate(project, cfg, at, status) {
    const p = scope(project, cfg);
    const duration = F.duration(p);
    const len = Math.min(duration, 3);
    if (!len) throw new Error('Add a video clip first.');
    const start = clipValue(at - len / 2, 0, duration - len);
    const factor = Math.min(480 / cfg.width, 480 / cfg.height, 1);
    const out = canvas(Math.max(1, cfg.width * factor), Math.max(1, cfg.height * factor));
    const w = uint(out.width - 1, 3),
      h = uint(out.height - 1, 3);
    const parts = ['WEBP', riffChunk('VP8X', uint(2, 4), w, h), riffChunk('ANIM', new Uint8Array(6))];
    const raw = surface(p, 640);
    const logo = await loadLogo(cfg);
    const title = textFor(project, cfg);
    const renderer = await F.fx.prepare(p);
    try {
      for (let i = 0; i < Math.ceil(len * 10); i++) {
        status('Encoding frame ' + (i + 1) + ' of ' + Math.ceil(len * 10));
        await renderer.draw(raw, start + i / 10);
        paint(out, raw, cfg, title, logo);
        const data = new Uint8Array(await (await encode(out, 'image/webp', 0.82)).arrayBuffer());
        const view = new DataView(data.buffer);
        let offset = 12;
        while (offset + 8 <= data.length && view.getUint32(offset, false) !== 0x56503820) {
          const size = view.getUint32(offset + 4, true);
          offset += 8 + size + (size % 2);
        }
        if (offset + 8 > data.length) throw new Error('This browser lacks a compatible WebP encoder.');
        const size = view.getUint32(offset + 4, true);
        parts.push(
          riffChunk(
            'ANMF',
            new Uint8Array(6),
            w,
            h,
            uint(100, 3),
            uint(2, 1),
            data.subarray(offset, offset + 8 + size + (size % 2))
          )
        );
      }
      return riffChunk('RIFF', ...parts).slice(0, undefined, 'image/webp');
    } finally {
      renderer.close();
    }
  }

  const modes = {
    time: 'Timeline frame',
    percent: 'Percentage',
    end: 'Time from end',
    auto: 'Best of 12 frames',
    source: 'Original video',
    image: 'Custom image',
    match: 'Match by filename',
    embedded: 'Embedded artwork',
  };
  function choices(entries, selected) {
    return entries
      .map(
        ([value, label]) =>
          '<option value="' +
          F.esc(value) +
          '"' +
          (String(value) === String(selected) ? ' selected' : '') +
          '>' +
          F.esc(label) +
          '</option>'
      )
      .join('');
  }
  function describe(config) {
    return (
      (modes[config.mode] || 'Thumbnail') +
      (['time', 'source', 'end'].includes(config.mode)
        ? ' · ' + F.time(config.value)
        : config.mode === 'percent'
          ? ' · ' + config.value + '%'
          : '')
    );
  }
  const mounted = new Set();
  const draftCache = new WeakMap();
  function open(container, detail = 'professional', frames = false) {
    if (!container) F.pause();
    const p = F.p;
    const history = p.posterHistory || [];
    const markers = p.markers || [];
    const fresh = () => ({ ...defaults, value: Math.round(F.t * 10000) / 10000 });
    const draft = container && !frames ? draftCache.get(p) : null;
    let cfg = normalize(draft && draft.saved === p.poster ? draft.config : p.poster || fresh());
    const content = `
      <div class="fp-studio">
        <div class="fp-bar">
          <label class="fp-target">Apply to<select data-target>${choices(
            [
              ['', 'Project cover'],
              ...markers.map((m, i) => [String(i), 'Chapter · ' + (m.name || F.time(m.time))]),
            ],
            ''
          )}</select></label>
          <span class="grow"></span>
          <select data-history aria-label="Restore a previous thumbnail" ${history.length ? '' : 'hidden'}>
            <option value="">History (${history.length})</option>
            ${choices(
              history.map((saved, i) => [String(i), describe(saved)]),
              ''
            )}
          </select>
          <select data-template aria-label="Load thumbnail template"></select>
          <button class="icon ghost" data-remove title="Delete selected template" aria-label="Delete template">${F.icon('trash-2')}</button>
          <button data-save>${F.icon('bookmark')} Save template</button>
        </div>
        <div class="fp-grid">
          <div class="fp-left stack">
            <div class="fp-stage"><canvas data-canvas width="1280" height="720" aria-label="Drag to position thumbnail"></canvas></div>
            <div class="fp-status"><span data-status role="status"></span><span data-size></span></div>
            <div class="fp-step row">
              <button class="icon ghost" data-prev title="Previous frame" aria-label="Previous frame">${F.icon('step-back')}</button>
              <input type="range" class="grow" data-scrub min="0" aria-label="Select frame">
              <button class="icon ghost" data-next title="Next frame" aria-label="Next frame">${F.icon('step-forward')}</button>
              <button data-playhead>${F.icon('crosshair')} At playhead</button>
            </div>
            <div data-strip class="fp-strip"></div>
            <div class="fp-bar">
              <button data-compare>${F.icon('gallery-horizontal-end')} Compare frames</button>
              <button data-sheet hidden>${F.icon('download')} Contact sheet</button>
              <button data-animated title="3 seconds centred on this frame, 10 fps">Looping WebP</button>
              <button data-chapters ${markers.length ? '' : 'hidden'}>Chapter images</button>
            </div>
          </div>
          <aside class="fp-controls">
            <div class="fp-tabs">
              <button data-tab="source">Source</button>
              <button data-tab="style">Adjust</button>
              <button data-tab="art">Artwork</button>
            </div>
            <div class="fp-fields stack"></div>
            <input data-upload type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden>
          </aside>
        </div>
        <div class="fp-bar fp-foot">
          <button class="ghost" data-clear>Clear cover</button>
          <button class="ghost" data-reset>Reset</button>
          <span class="grow"></span>
          <select data-format aria-label="Image format"><option value="jpeg">JPEG</option><option value="png">PNG</option></select>
          <button data-download>${F.icon('download')} Save image</button>
          <button data-apply class="primary">${F.icon('check')} Use thumbnail</button>
        </div>
      </div>`;
    const body = container || F.dialog('Thumbnail studio', content, { wide: true });
    if (container) {
      body.innerHTML = content;
      body.dataset.fdDetail = detail;
      body.classList.toggle('fp-frames', frames);
    }
    const $ = (selector) => body.querySelector(selector);
    const preview = $('[data-canvas]');
    const target = () => markers[$('[data-target]').value] || p;
    let tab = 'source',
      loadVersion = 0,
      timer,
      current,
      logo,
      busy = false,
      currentKey = '';
    let closed = false;
    const inTime = () => !['image', 'match', 'embedded'].includes(cfg.mode);
    const currentScope = () => {
      try {
        return scope(p, cfg);
      } catch {
        return p;
      }
    };
    function message(value, error = false) {
      $('[data-status]').textContent = value;
      $('[data-status]').classList.toggle('fp-error', error);
    }
    function enable() {
      for (const key of ['apply', 'download', 'animated']) $('[data-' + key + ']').disabled = busy || !current;
      for (const key of ['compare', 'chapters', 'sheet']) $('[data-' + key + ']').disabled = busy;
      $('.fp-controls').inert = busy;
      $('.fp-left').inert = busy;
      $('.fp-bar').inert = busy;
      $('[data-reset]').disabled = busy;
      $('[data-clear]').disabled = busy || !target().poster;
    }
    async function run(job) {
      if (busy) return;
      busy = true;
      enable();
      try {
        await job();
      } catch (err) {
        if (!closed) message(err.message, true);
      } finally {
        busy = false;
        enable();
      }
    }
    function redraw() {
      const normalized = normalize(cfg);
      const scale = Math.min(1, 1100 / normalized.width, 820 / normalized.height);
      preview.width = Math.max(1, Math.round(normalized.width * scale));
      preview.height = Math.max(1, Math.round(normalized.height * scale));
      $('[data-size]').textContent = normalized.width + ' × ' + normalized.height;
      if (!current) return;
      paint(preview, current.source, normalized, textFor(p, normalized), logo);
      if (current.time != null) {
        $('[data-scrub]').value = current.time;
        message(F.time(current.time) + ' · ' + modes[cfg.mode]);
      } else message(current.label);
    }
    function load(debounce = 0) {
      clearTimeout(timer);
      const version = ++loadVersion;
      const options = { ...cfg };
      const key = JSON.stringify([
        cfg.mode,
        cfg.value,
        cfg.assetId,
        cfg.assetIdName,
        cfg.sourceId,
        cfg.sourceIdName,
        cfg.skipDark,
        cfg.fallback,
      ]);
      const cached = key === currentKey && current;
      current = null;
      enable();
      message('Loading preview…');
      const scrub = $('[data-scrub]');
      scrub.max = lastFrame(currentScope());
      scrub.step = 1 / p.fps;
      $('[data-animated]').hidden = !inTime();
      $('.fp-step').hidden = !inTime();
      const cancelled = () => closed || version !== loadVersion;
      timer = setTimeout(async () => {
        try {
          const [frame, mark] = await Promise.all([
            cached || acquire(p, options, 1100, cancelled),
            loadLogo(options),
          ]);
          if (cancelled()) return;
          current = frame;
          currentKey = key;
          logo = mark;
          redraw();
        } catch (error) {
          if (cancelled()) return;
          preview.getContext('2d').clearRect(0, 0, preview.width, preview.height);
          message(error.message, true);
        } finally {
          if (!cancelled()) enable();
        }
      }, debounce);
    }
    body.addEventListener('dispose', () => {
      if (container && !frames && target() === p && p.poster === originalPoster && !saved) {
        draftCache.set(p, { saved: p.poster, config: serializable() });
      }
      if (container) mounted.delete(chooseFrame);
      closed = true;
      clearTimeout(timer);
    });
    function label(name, control) {
      return '<label class="field"><span>' + F.esc(name) + '</span>' + control + '</label>';
    }
    const selector = (key, name, items) =>
      label(
        name,
        '<select data-fp="' +
          key +
          '">' +
          choices(Array.isArray(items) ? items : Object.entries(items), cfg[key]) +
          '</select>'
      );
    function numeric(key, name, min, max, step = 1) {
      return label(
        name,
        '<input type="number" data-fp="' +
          key +
          '" min="' +
          min +
          '" max="' +
          max +
          '" step="' +
          step +
          '" value="' +
          F.esc(cfg[key]) +
          '">'
      );
    }
    function slider(key, name, min, max, unit = '%', step = 1) {
      return (
        '<label class="fp-slider"><span>' +
        name +
        '</span><input type="range" data-fp="' +
        key +
        '" min="' +
        min +
        '" max="' +
        max +
        '" step="' +
        step +
        '" value="' +
        F.esc(cfg[key]) +
        '">' +
        '<output data-unit="' +
        unit +
        '">' +
        F.esc(cfg[key]) +
        unit +
        '</output></label>'
      );
    }
    const colour = (key, name) =>
      label(name, '<input data-fp="' + key + '" type="color" value="' + F.esc(cfg[key]) + '">');
    function imageSelect(key, labelText, placeholder) {
      const items = assets('image');
      const field = selector(key, labelText, [['', placeholder], ...items.map((a) => [a.id, a.name])]);
      return (
        '<div class="fp-file">' +
        field +
        '<button data-add-image="' +
        key +
        '" class="icon" aria-label="Open image" title="Open image">' +
        F.icon('folder-open') +
        '</button></div>'
      );
    }
    function sourceFields() {
      const available =
        detail === 'simple'
          ? ['time', 'auto', 'image']
          : detail === 'intermediate'
            ? ['time', 'auto', 'image', 'percent', 'end', 'source']
            : Object.keys(modes);
      const list = Object.entries(modes).filter(([key]) => available.includes(key) || key === cfg.mode);
      let html = selector('mode', 'Choose frame', list);
      if (cfg.mode === 'image') html += imageSelect('assetId', 'Image', 'Select or open an image');
      if (cfg.mode === 'source' || cfg.mode === 'embedded') {
        const allow = (a) => a.type === 'video' || (a.type === 'audio' && cfg.mode === 'embedded');
        html += selector('sourceId', 'Source file', [
          ['', 'First in timeline'],
          ...assets()
            .filter(allow)
            .map((a) => [a.id, a.name]),
        ]);
      }
      if (['time', 'source', 'end'].includes(cfg.mode)) {
        const from = cfg.mode === 'end' ? 'Time from end' : 'Timecode';
        html +=
          label(from, '<input data-code value="' + F.time(cfg.value) + '" aria-label="' + from + '">') +
          '<div class="fp-pair">' +
          numeric('value', 'Seconds', 0, 864000, 0.001) +
          selector('fallback', 'If too short', { middle: 'Midpoint', last: 'Last frame', error: 'Report error' }) +
          '</div>';
      }
      if (cfg.mode === 'percent') html += slider('value', 'Position', 0, 100, '%', 0.1);
      if (inTime() && cfg.mode !== 'auto')
        html +=
          '<label class="row"><input type="checkbox" data-fp="skipDark" ' +
          (cfg.skipDark ? 'checked' : '') +
          '>Find a better frame if black</label>';
      if (cfg.mode === 'match')
        html += '<span class="muted">Matches a video or audio filename to an image in your media.</span>';
      html +=
        '<div class="fp-pair">' +
        numeric('width', 'Width · px', 32, 4096) +
        numeric('height', 'Height · px', 32, 4096) +
        '</div>' +
        '<div class="fp-bar"><button data-size-set="1280,720">16:9</button><button data-size-set="1080,1080">1:1</button>' +
        '<button data-size-set="1080,1920">9:16</button><button data-size-set="1080,1350">4:5</button></div>';
      return html;
    }
    function fields() {
      let html = '';
      if (tab === 'source') html = sourceFields();
      if (tab === 'style') {
        html =
          selector('fit', 'Framing', { cover: 'Fill & crop', contain: 'Fit entire image' }) +
          slider('zoom', 'Zoom', 10, 500) +
          slider('rotation', 'Rotation', -180, 180, '°') +
          slider('x', 'Horizontal', -100, 100) +
          slider('y', 'Vertical', -100, 100) +
          slider('brightness', 'Brightness', 0, 250) +
          slider('contrast', 'Contrast', 0, 250) +
          slider('saturation', 'Saturation', 0, 250) +
          '<button data-centre>Centre & fit</button>';
      }
      if (tab === 'art') {
        html =
          label(
            'Title',
            '<textarea data-fp="title" placeholder="Add text or use {title}" rows="2">' +
              F.esc(cfg.title) +
              '</textarea>'
          ) +
          '<div class="fp-bar">' +
          ['name', 'title', 'artist', 'sequence:02']
            .map((t) => '<button data-variable>{' + t + '}</button>')
            .join('') +
          '</div>' +
          '<div class="fp-pair">' +
          selector('align', 'Alignment', { left: 'Left', center: 'Centre', right: 'Right' }) +
          colour('colour', 'Text colour') +
          '</div>' +
          slider('size', 'Type size', 2, 30) +
          slider('line', 'Position', 0, 100) +
          slider('shade', 'Shade', 0, 100) +
          imageSelect('logoId', 'Logo or overlay', 'None') +
          (cfg.logoId
            ? selector('corner', 'Corner', {
                tl: 'Top left',
                tr: 'Top right',
                bl: 'Bottom left',
                br: 'Bottom right',
              }) + slider('logoSize', 'Logo size', 1, 100)
            : '') +
          '<div class="fp-pair">' +
          numeric('border', 'Border · %', 0, 30, 0.1) +
          colour('borderColour', 'Border colour') +
          '</div>';
      }
      if (detail === 'simple' && tab === 'style')
        html =
          selector('fit', 'Framing', { cover: 'Fill & crop', contain: 'Fit entire image' }) +
          slider('zoom', 'Zoom', 10, 500) +
          slider('brightness', 'Brightness', 0, 250) +
          '<button data-centre>Centre & fit</button>';
      if (detail === 'simple' && tab === 'art')
        html =
          label('Title', '<textarea rows="2" data-fp="title">' + F.esc(cfg.title) + '</textarea>') +
          colour('colour', 'Text colour') +
          slider('size', 'Type size', 2, 30);
      $('.fp-fields').innerHTML = html;
      body.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('fp-selected', b.dataset.tab === tab));
      $('.fp-fields').scrollTop = 0;
    }
    function chooseFrame(time, source = false, debounce = 0) {
      const mode = source ? 'source' : 'time';
      const newMode = cfg.mode !== mode;
      cfg.mode = mode;
      cfg.skipDark = false;
      cfg.value = clipValue(time, 0, lastFrame(currentScope()));
      if (newMode) fields();
      const seconds = $('[data-fp="value"]');
      if (seconds) seconds.value = +cfg.value.toFixed(5);
      if ($('[data-code]')) $('[data-code]').value = F.time(cfg.value);
      if ($('[data-fp="skipDark"]')) $('[data-fp="skipDark"]').checked = false;
      load(debounce);
    }
    $('[data-scrub]').oninput = (event) => chooseFrame(+event.target.value, cfg.mode === 'source', 65);
    for (const [btn, dir] of [
      ['prev', -1],
      ['next', 1],
    ]) {
      $('[data-' + btn + ']').onclick = () => {
        const t = current?.time ?? timeAt(currentScope(), cfg);
        chooseFrame((Math.round(t * p.fps) + dir) / p.fps, cfg.mode === 'source');
      };
    }
    $('[data-playhead]').onclick = () => chooseFrame(F.t);
    $('.fp-tabs').onclick = (event) => {
      if (!event.target.dataset.tab) return;
      tab = event.target.dataset.tab;
      fields();
    };
    function setAsset(key, id) {
      cfg[key] = id;
      cfg[key + 'Name'] = F.asset(id)?.name || '';
      fields();
      load();
    }
    $('.fp-fields').oninput = (event) => {
      const field = event.target;
      const key = field.dataset.fp;
      if (!key) return;
      if (['assetId', 'sourceId', 'logoId'].includes(key)) return setAsset(key, field.value);
      const type = field.type;
      if (['number', 'range'].includes(type)) {
        if (!field.value || !Number.isFinite(+field.value)) return;
        cfg[key] = clipValue(field.value, +field.min, +field.max);
      } else cfg[key] = type === 'checkbox' ? field.checked : field.value;
      if (type === 'range')
        field.nextElementSibling.textContent = cfg[key] + field.nextElementSibling.dataset.unit;
      if (key === 'mode') {
        cfg.value = cfg.mode === 'percent' ? 50 : cfg.mode === 'time' ? F.t : 0;
        if (cfg.mode === 'source' && F.asset(cfg.sourceId)?.type !== 'video') {
          cfg.sourceId = '';
          cfg.sourceIdName = '';
        }
        fields();
      }
      if (key === 'value' && $('[data-code]')) $('[data-code]').value = F.time(cfg.value);
      if (['mode', 'value', 'skipDark', 'fallback'].includes(key)) load(key === 'value' ? 100 : 0);
      else redraw();
    };
    $('.fp-fields').onchange = (event) => {
      const field = event.target;
      if (field.matches('[data-code]')) {
        const value = F.parseTime(field.value);
        if (Number.isFinite(value)) cfg.value = Math.max(0, value);
        fields();
        load();
      }
      if (field.type === 'number') field.value = cfg[field.dataset.fp];
    };
    let fileTarget;
    $('.fp-fields').onclick = (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.sizeSet) {
        [cfg.width, cfg.height] = button.dataset.sizeSet.split(',').map(Number);
        fields();
        redraw();
      }
      if (button.dataset.addImage) {
        fileTarget = button.dataset.addImage;
        $('[data-upload]').click();
      }
      if (button.matches('[data-variable]')) {
        const title = $('[data-fp="title"]');
        title.setRangeText(button.textContent, title.selectionStart, title.selectionEnd, 'end');
        title.focus();
        cfg.title = title.value;
        redraw();
      }
      if (button.matches('[data-centre]')) {
        Object.assign(cfg, { x: 0, y: 0, zoom: 100, rotation: 0, fit: 'contain' });
        fields();
        redraw();
      }
    };
    $('[data-upload]').onchange = async (event) => {
      const input = event.target;
      if (!input.files[0]) return;
      try {
        const [entry] = await F.importFiles([input.files[0]]);
        if (!entry || entry.type !== 'image') throw new Error('Open a supported image.');
        setAsset(fileTarget, entry.id);
      } catch (error) {
        message(error.message, true);
      } finally {
        input.value = '';
      }
    };
    let drag;
    preview.onpointerdown = (e) => {
      if (!current || e.button !== 0) return;
      const rect = preview.getBoundingClientRect();
      drag = { x: e.clientX, y: e.clientY, px: cfg.x, py: cfg.y, rect };
      preview.setPointerCapture(e.pointerId);
    };
    preview.onpointermove = (e) => {
      if (!drag) return;
      cfg.x = Math.round(clipValue(drag.px + ((e.clientX - drag.x) / drag.rect.width) * 100, -100, 100));
      cfg.y = Math.round(clipValue(drag.py + ((e.clientY - drag.y) / drag.rect.height) * 100, -100, 100));
      for (const key of ['x', 'y']) {
        const control = $('[data-fp="' + key + '"]');
        if (!control) continue;
        control.value = cfg[key];
        control.nextElementSibling.textContent = cfg[key] + '%';
      }
      redraw();
    };
    preview.onlostpointercapture = () => {
      drag = null;
    };
    let sheetItems = [];
    if (frames) {
      const toolbar = document.createElement('div');
      toolbar.className = 'fp-bar';
      toolbar.innerHTML =
        '<select aria-label="Compare range" data-scope><option value="all">Whole timeline</option><option value="ab">A/B range</option><option value="clip">Selected clip</option></select>' +
        '<select aria-label="Frame count" data-count><option>4</option><option selected>8</option><option>12</option><option>20</option></select>' +
        '<button data-best>Best frame</button><button data-go>Seek to frame</button>';
      $('.fp-left').prepend(toolbar);
      toolbar.querySelector('[data-best]').onclick = () => {
        if (!sheetItems.length) return F.toast('Compare frames first');
        const best = sheetItems.reduce((previous, next) => (next.quality > previous.quality ? next : previous));
        selectFrame(best.time, false);
      };
      toolbar.querySelector('[data-go]').onclick = () => F.seek(current?.time ?? F.t);
      toolbar.onchange = () => $('[data-compare]').click();
    }
    function selectFrame(time, sourceOnly) {
      chooseFrame(time, sourceOnly);
      if (frames) for (const choose of mounted) choose(time, false);
      for (const item of sheetItems) item.frame.parentElement?.classList.toggle('fp-picked', item.time === time);
    }
    function clearSheet() {
      sheetItems = [];
      $('[data-strip]').replaceChildren();
      $('[data-sheet]').hidden = true;
    }
    $('[data-compare]').onclick = () =>
      run(async () => {
        clearSheet();
        const sourceOnly = cfg.mode === 'source';
        const scoped = currentScope();
        if (!F.duration(scoped)) throw new Error('Add video or choose an original video first.');
        const reader = await F.fx.prepare(scoped);
        try {
          let count = +$('[data-count]')?.value || 8;
          let times = timesFor(scoped, count);
          const range = $('[data-scope]')?.value;
          if (range && range !== 'all') {
            const clip = F.clip();
            if (range === 'clip' && !clip) throw Error('Select a clip to compare its frames.');
            const [a, b] = range === 'ab' ? [F.a, F.b] : [clip.start, clip.start + clip.duration];
            const end = Math.min(F.duration(scoped), b);
            if (a == null || !(end > a)) throw Error('Set an A/B playback range first.');
            times = times.map((_, index) => Math.min(lastFrame(scoped), a + ((index + 0.5) * (end - a)) / count));
          }
          for (const time of times) {
            if (closed) return;
            message('Comparing frame ' + (sheetItems.length + 1) + ' of ' + count);
            const frame = surface(scoped, 384);
            await reader.draw(frame, time);
            const button = document.createElement('button');
            button.append(frame, F.time(time));
            button.onclick = () => selectFrame(time, sourceOnly);
            $('[data-strip]').append(button);
            sheetItems.push({ frame, time, quality: score(frame).quality });
          }
          $('[data-sheet]').hidden = false;
          message('Select a frame to preview it.');
        } finally {
          reader.close();
        }
      });
    const basename = () =>
      cleanFile(p.name + (target() === p ? '' : '-' + (target().name || F.time(target().time))));
    $('[data-sheet]').onclick = () =>
      run(async () => {
        const sheet = canvas(1600, Math.ceil(sheetItems.length / 4) * 260);
        const g = sheet.getContext('2d');
        g.fillStyle = '#121419';
        g.fillRect(0, 0, sheet.width, sheet.height);
        g.fillStyle = '#fff';
        g.font = '16px monospace';
        g.textAlign = 'center';
        sheetItems.forEach(({ frame, time }, i) => {
          const scale = Math.min(380 / frame.width, 214 / frame.height);
          const x = (i % 4) * 400 + 200,
            y = Math.floor(i / 4) * 260;
          const w = frame.width * scale,
            h = frame.height * scale;
          g.drawImage(frame, x - w / 2, y + 116 - h / 2, w, h);
          g.fillText(F.time(time), x, y + 245);
        });
        F.download(await encode(sheet), basename() + '-frames.jpg');
      });
    $('[data-animated]').onclick = () =>
      run(async () => {
        const blob = await animate(p, normalize(cfg), current.time, (progress) => {
          if (closed) throw new Error('Cancelled');
          message(progress);
        });
        if (closed) return;
        F.download(blob, basename() + '.webp');
        redraw();
      });
    $('[data-chapters]').onclick = () =>
      run(async () => {
        const images = {};
        for (const [index, marker] of markers.entries()) {
          if (closed) return;
          message('Rendering chapter ' + (index + 1) + ' of ' + markers.length);
          const config = marker.poster || { ...cfg, mode: 'time', value: marker.time };
          const blob = await make(p, config);
          const filename =
            String(index + 1).padStart(2, '0') + '-' + cleanFile(marker.name || F.time(marker.time)) + '.jpg';
          images[filename] = new Uint8Array(await blob.arrayBuffer());
        }
        if (closed) return;
        const blob = new Blob([fflate.zipSync(images, { level: 0 })], { type: 'application/zip' });
        F.download(blob, cleanFile(p.name) + '-chapters.zip');
        redraw();
      });
    function loadSelection(options) {
      cfg = normalize(options);
      for (const key of ['assetId', 'sourceId', 'logoId']) {
        const item = referenced(cfg, key, key === 'sourceId' ? null : 'image');
        if (item) cfg[key] = item.id;
      }
      clearSheet();
      fields();
      load();
    }
    function refreshTemplates(selected = '') {
      const choicesByName = Object.keys(templates()).map((k) => [k, k]);
      $('[data-template]').innerHTML = choices([['', 'Load template…'], ...choicesByName], selected);
      $('[data-remove]').disabled = !selected;
    }
    $('[data-template]').onchange = (event) => {
      const key = event.target.value;
      $('[data-remove]').disabled = !key;
      if (key) loadSelection(templates()[key]);
    };
    $('[data-remove]').onclick = async () => {
      const key = $('[data-template]').value;
      if (!key || !(await F.confirm('Delete template “' + key + '”?'))) return;
      const group = templates();
      delete group[key];
      F.set(templateKey, group);
      refreshTemplates();
    };
    function serializable() {
      const state = normalize(cfg);
      // Keep only the references that this template really uses.
      for (const key of ['assetId', 'sourceId']) {
        if (key === 'assetId' ? cfg.mode !== 'image' : !['source', 'embedded'].includes(cfg.mode)) {
          delete state[key];
          delete state[key + 'Name'];
        }
      }
      return state;
    }
    $('[data-save]').onclick = async () => {
      const name = (await F.ask('Save thumbnail template', $('[data-template]').value || 'New thumbnail'))?.trim();
      if (!name) return;
      if (Object.hasOwn(templates(), name) && !(await F.confirm('Replace template “' + name + '”?'))) return;
      if (F.set(templateKey, { ...templates(), [name]: serializable() })) {
        refreshTemplates(name);
        message('Saved template “' + name + '”');
      }
    };
    $('[data-target]').onchange = () => {
      const destination = target();
      const initial = destination === p ? fresh() : { ...cfg, mode: 'time', value: destination.time };
      loadSelection(destination.poster || initial);
    };
    $('[data-history]').onchange = (event) => {
      const entry = history[event.target.value];
      if (entry) loadSelection(entry);
    };
    $('[data-reset]').onclick = () => {
      refreshTemplates();
      $('[data-history]').value = '';
      loadSelection({ ...fresh(), value: target() === p ? F.t : target().time });
    };
    const originalPoster = p.poster;
    let saved = false;
    function persist(data) {
      if (p !== F.p || closed) return;
      saved = true;
      draftCache.delete(p);
      const destination = target();
      if (destination.poster) {
        p.posterHistory = [destination.poster, ...history].slice(0, 24);
      }
      if (data) destination.poster = data;
      else delete destination.poster;
      F.commit('Thumbnail');
      if (!container) body.close();
      F.toast(data ? 'Thumbnail saved in project' : 'Thumbnail cleared');
    }
    $('[data-clear]').onclick = () => persist(null);
    $('[data-apply]').onclick = () => persist(serializable());
    $('[data-download]').onclick = () =>
      run(async () => {
        const kind = $('[data-format]').value;
        message('Rendering image…');
        const result = await render(p, cfg);
        const blob = await encode(result, 'image/' + kind);
        if (closed) return;
        F.download(blob, basename() + (kind === 'jpeg' ? '.jpg' : '.png'));
        redraw();
      });
    refreshTemplates();
    if (container && !frames) mounted.add(chooseFrame);
    loadSelection(frames ? { ...cfg, mode: 'time', value: F.t, skipDark: false } : cfg);
    if (frames && F.duration(p)) $('[data-compare]').click();
    return () => {
      if (closed || busy) return;
      currentKey = '';
      load(120);
    };
  }
  function mount(root, kind, detail) {
    let body, project, poster, markers, assets, refreshFrame;
    const dispose = () => {
      if (body) {
        body.dispatchEvent(new Event('dispose'));
        body.remove();
        body = null;
      }
    };
    function refresh() {
      const key = JSON.stringify(F.p.markers || []);
      const sourceKey = [...F.assets.values()]
        .filter((a) => !a.temporary)
        .map((a) => a.id)
        .join(',');
      if (body && project === F.p && poster === F.p.poster && markers === key && assets === sourceKey) {
        refreshFrame();
        return;
      }
      if (body && project === F.p && poster === F.p.poster && markers === key) {
        // Keep the upload input alive until it has assigned imported artwork.
        assets = sourceKey;
        body.querySelector('.fp-selected')?.click();
        return;
      }
      dispose();
      project = F.p;
      poster = F.p.poster;
      markers = key;
      assets = sourceKey;
      body = root.ownerDocument.createElement('div');
      body.className = 'fp-host';
      root.append(body);
      refreshFrame = open(body, detail, kind === 'frames');
    }
    refresh();
    root.addEventListener('refresh', refresh);
    return () => {
      root.removeEventListener('refresh', refresh);
      dispose();
    };
  }
  F.poster = { open: () => open(), mount, make, cover, templates, match };
})();
