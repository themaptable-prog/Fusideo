(() => {
  'use strict';
  const F = window.F;
  const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
  const round = (n) => Math.round(n * 1e4) / 1e4;
  const clone = (value) => structuredClone(value);
  const param = (label, min, max, from, to = from, step = 0.1) => ({ label, min, max, from, to, step });
  const percent = (label, from, to = from) => param(label + ' %', 0, 100, from, to);
  const pivot = { cx: percent('Pivot X', 50), cy: percent('Pivot Y', 50) };
  const shape = {
    w: param('Width %', 0, 200, 62),
    h: param('Height %', 0, 200, 84),
    ...pivot,
    feather: param('Feather px', 0, 300, 0),
  };
  const masks = ['mask', 'rect', 'gradient'];
  const types = {
    zoom: ['Zoom', { scale: param('Size %', 1, 1000, 100, 125), ...pivot }],
    rotate: ['Rotate', { angle: param('Angle °', -3600, 3600, 0, 360), ...pivot }],
    move: ['Move', { x: param('Offset X %', -200, 200, 0, 25), y: param('Offset Y %', -200, 200, 0) }],
    crop: [
      'Crop',
      {
        left: percent('Left', 0),
        right: percent('Right', 0),
        top: percent('Top', 0, 10),
        bottom: percent('Bottom', 0, 10),
      },
    ],
    redaction: [
      'Privacy region',
      {
        ...pivot,
        w: param('Width %', 0.1, 200, 21),
        h: param('Height %', 0.1, 200, 31),
        radius: param('Block or blur px', 1, 240, 36, 36, 1),
      },
    ],
    balance: [
      'Colour balance',
      {
        exposure: param('Exposure EV', -3, 3, 0, 0, 0.01),
        warmth: param('Temperature', -100, 100, 0),
        tint: param('Tint', -100, 100, 0),
        shadows: param('Shadows', -100, 100, 0),
        midtones: param('Midtones', -100, 100, 0),
        highlights: param('Highlights', -100, 100, 0),
        vibrance: param('Vibrance', -100, 100, 0),
        red: param('Red gain %', 0, 200, 100),
        green: param('Green gain %', 0, 200, 100),
        blue: param('Blue gain %', 0, 200, 100),
        mix: percent('Strength', 100),
      },
    ],
    mask: ['Ellipse mask', shape],
    rect: ['Rectangle mask', shape],
    gradient: [
      'Gradient mask',
      { ...pivot, angle: param('Angle °', -360, 360, 0), softness: percent('Softness', 35) },
    ],
    opacity: ['Opacity', { alpha: percent('Opacity', 100, 50) }],
    speed: ['Speed ramp', { factor: param('Relative speed', 0.05, 8, 0.5, 1.5, 0.05) }],
    freeze: ['Freeze frame', { seconds: param('Source s', 0, 864000, 0, 0, 0.001) }],
    grade: [
      'Colour',
      {
        brightness: param('Brightness %', 0, 300, 100),
        contrast: param('Contrast %', 0, 300, 110),
        saturation: param('Saturation %', 0, 400, 112),
        hue: param('Hue °', -180, 180, 0),
      },
    ],
    blur: ['Gaussian blur', { radius: param('Radius px', 0, 100, 10) }],
    mono: ['Monochrome', { amount: percent('Strength', 100) }],
    sepia: ['Sepia', { amount: percent('Strength', 80) }],
    key: [
      'Chroma key',
      {
        red: param('Red', 0, 255, 0, 0, 1),
        green: param('Green', 0, 255, 220, 220, 1),
        blue: param('Blue', 0, 255, 0, 0, 1),
        tolerance: param('Range', 0, 440, 110),
        feather: param('Feather', 1, 200, 50),
      },
    ],
    dissolve: ['Dissolve', { alpha: percent('Opacity', 0, 100) }],
    wipe: ['Wipe', { width: percent('Reveal', 0, 100) }],
    slide: ['Slide', { x: param('Offset X %', -150, 150, -100, 0), y: param('Offset Y %', -150, 150, 0) }],
    iris: ['Iris', { amount: percent('Reveal', 0, 100), ...pivot }],
  };
  const transitions = ['dissolve', 'wipe', 'slide', 'iris'];
  const groups = [
    ['Motion & time', ['zoom', 'rotate', 'move', 'crop', 'opacity', 'speed', 'freeze']],
    ['Transitions', transitions],
    ['Colour & masks', ['grade', 'balance', 'blur', 'redaction', 'mono', 'sepia', ...masks, 'key']],
  ];
  const curves = {
    linear: (t) => t,
    smooth: (t) => t * t * (3 - 2 * t),
    'ease in': (t) => t * t,
    'ease out': (t) => t * (2 - t),
    hold: (t) => (t >= 1 ? 1 : 0),
    sine: (t) => (1 - Math.cos(t * Math.PI)) / 2,
    custom: (t, key) => 3 * (1 - t) * t * ((1 - t) * (key.cp1 ?? 0) + t * (key.cp2 ?? 1)) + t ** 3,
  };
  const prefKey = 'fx.variants';
  const stackKey = 'fx.stacks';
  const prefs = () => F.get(prefKey, {});
  const stacks = () => F.get(stackKey, {});
  function factory(type) {
    const values = (prop) =>
      Object.fromEntries(Object.entries(types[type][1]).map(([name, field]) => [name, field[prop]]));
    return {
      type,
      anchor: 'fit',
      start: 0,
      end: transitions.includes(type) ? 0.2 : 1,
      rate: 1,
      mode: type === 'freeze' ? 'inside' : 'hold',
      keys: [
        { at: 0, v: values('from'), ease: 'smooth' },
        { at: 1, v: values('to'), ease: 'smooth' },
      ],
    };
  }
  function variants(type) {
    const standard = factory(type);
    const reversed = clone(standard);
    const [a, b] = reversed.keys;
    [a.v, b.v] = [b.v, a.v];
    if (transitions.includes(type)) {
      reversed.start = 0.8;
      reversed.end = 1;
    }
    const items = new Map([['Standard', standard]]);
    if (JSON.stringify(a.v) !== JSON.stringify(b.v))
      items.set(transitions.includes(type) ? 'Exit' : 'Reverse', reversed);
    for (const item of prefs()[type]?.items || []) items.set(item.name, item.fx);
    return items;
  }
  function create(type) {
    const name = prefs()[type]?.preferred;
    const choices = variants(type);
    const variant = choices.has(name) ? name : 'Standard';
    return { ...clone(choices.get(variant)), variant };
  }
  function presets() {
    const all = new Map();
    for (const [type, [name]] of Object.entries(types)) {
      const choices = variants(type);
      for (const [variant, fx] of choices) all.set(name + ' · ' + variant, [clone(fx)]);
    }
    for (const [name, saved] of Object.entries(stacks())) all.set('Stack · ' + name, clone(saved));
    return Object.fromEntries(all);
  }

  // All animation is expressed on a unit interval. Trimming freezes a fitted
  // interval in clip seconds, so a cut preserves the animation on either side.
  function bounds(effect, clip) {
    const base = effect.anchor === 'timeline' ? -clip.start : 0;
    const unit = effect.anchor === 'fit' ? clip.duration : 1;
    const start = base + unit * effect.start;
    const end = Math.max(start + 0.00001, base + unit * effect.end);
    return [start, end];
  }
  function setBounds(effect, clip, start, end, anchor) {
    const base = anchor === 'timeline' ? clip.start : 0;
    const unit = anchor === 'fit' ? clip.duration : 1;
    effect.start = (start + base) / unit;
    effect.end = (end + base) / unit;
    effect.anchor = anchor;
  }
  function trim(clip, delta) {
    for (const effect of clip.fx || []) {
      if (effect.anchor === 'timeline') continue;
      const [start, end] = bounds(effect, clip);
      setBounds(effect, clip, start - delta, end - delta, 'clip');
    }
  }
  function phase(effect, clip, local) {
    const [start, end] = bounds(effect, clip);
    if (effect.mode === 'inside' && (local < start || local >= end)) return null;
    const value = clamp((local - start) / (end - start)) * effect.rate;
    if (effect.mode === 'loop') return local >= end && Number.isInteger(value) ? 1 : value % 1;
    if (effect.mode === 'alternate') return 1 - Math.abs((value % 2) - 1);
    return clamp(value);
  }
  function interpolate(effect, t) {
    const keys = effect.keys;
    if (t <= 0) return keys[0].v;
    if (t >= 1) return keys[keys.length - 1].v;
    let i = 1,
      last = keys.length - 1;
    while (i < last) {
      const mid = Math.floor((i + last) / 2);
      if (keys[mid].at < t) i = mid + 1;
      else last = mid;
    }
    const before = keys[i - 1],
      after = keys[i];
    const n = clamp((t - before.at) / (after.at - before.at));
    const curve = Object.hasOwn(curves, before.ease) ? curves[before.ease] : curves.linear;
    const amount = curve(n, before);
    const v = {};
    for (const [name, field] of Object.entries(types[effect.type][1])) {
      const own = before.easing?.[name];
      const fraction = own && Object.hasOwn(curves, own) ? curves[own](n, before) : amount;
      v[name] = clamp(before.v[name] + (after.v[name] - before.v[name]) * fraction, field.min, field.max);
    }
    return v;
  }
  function active(clip, local) {
    const result = [];
    for (const fx of clip.fx || []) {
      if (
        fx.disabled ||
        fx.type === 'speed' ||
        fx.type === 'freeze' ||
        !Object.hasOwn(types, fx.type) ||
        !fx.keys?.length
      )
        continue;
      const t = phase(fx, clip, local);
      if (t !== null) result.push({ type: fx.type, v: interpolate(fx, t), invert: fx.invert, settings: fx });
    }
    return result;
  }

  // Integrating the relative speed curve keeps both endpoints fixed. This
  // table is also sampled by the audio renderer to keep sound in sync.
  const integrals = new WeakMap();
  const steps = 2048;
  function warp(effect, t) {
    if (t <= 0 || t >= 1) return t;
    if (!integrals.has(effect)) {
      const table = new Float64Array(steps + 1);
      let prev = interpolate(effect, 0).factor;
      for (let i = 1; i <= steps; i++) {
        const next = interpolate(effect, i / steps).factor;
        table[i] = table[i - 1] + (prev + next) / 2;
        prev = next;
      }
      for (let i = 1; i <= steps; i++) table[i] /= table[steps];
      integrals.set(effect, table);
    }
    const table = integrals.get(effect),
      n = t * steps,
      i = Math.floor(n);
    return table[i] + (n - i) * (table[i + 1] - table[i]);
  }
  function sourceTime(clip, asset, local) {
    let time = local;
    for (const fx of clip.fx || []) {
      if (fx.type !== 'speed' || fx.disabled || !fx.keys?.length) continue;
      const [start, end] = bounds(fx, clip);
      if (time > start && time < end) time = start + warp(fx, (time - start) / (end - start)) * (end - start);
    }
    return (clip.in || 0) + (clip.reverse ? clip.duration - time : time) * (clip.speed || 1);
  }
  function position(clip, project, local) {
    let x = clip.x || 0,
      y = clip.y || 0;
    for (const { type, v } of active(clip, local)) {
      if (type === 'move' || type === 'slide') {
        x += (project.width * v.x) / 100;
        y += (project.height * v.y) / 100;
      }
      if (type === 'zoom' || type === 'rotate') {
        const px = (project.width * (v.cx - 50)) / 100,
          py = (project.height * (v.cy - 50)) / 100;
        const r = ((v.angle || 0) * Math.PI) / 180,
          z = (v.scale ?? 100) / 100;
        const dx = x - px,
          dy = y - py;
        x = px + z * (dx * Math.cos(r) - dy * Math.sin(r));
        y = py + z * (dx * Math.sin(r) + dy * Math.cos(r));
      }
    }
    return { x, y };
  }

  function visualTime(clip, asset, local) {
    let time = sourceTime(clip, asset, local);
    if (clip.reverse) time -= 0.00001;
    for (const fx of clip.fx || []) {
      if (fx.type !== 'freeze' || fx.disabled) continue;
      const progress = phase(fx, clip, local);
      if (progress !== null) time = interpolate(fx, progress).seconds;
    }
    return asset?.duration > 0 ? clamp(time, 0, Math.max(0, asset.duration - 0.000001)) : time;
  }
  function layers(project, time) {
    const visible = [];
    const videos = project.tracks.filter((track) => track.type === 'video');
    const solo = videos.some((track) => track.solo);
    for (const track of videos.reverse()) {
      if (track.hidden || (solo && !track.solo)) continue;
      for (const clip of project.clips) {
        if (clip.trackId !== track.id || clip.hidden) continue;
        const local = time - clip.start;
        if (local < -1e-8 || local >= clip.duration - 1e-8) continue;
        if (clip.ranges?.some((range) => range.hide && local >= range.start && local < range.end)) continue;
        const asset = F.asset(clip.assetId);
        if (asset?.type === 'audio') continue;
        const t = visualTime(clip, asset, Math.max(0, local));
        visible.push({ clip, asset, local, t });
      }
    }
    return visible;
  }

  function crop(ctx, x, y, w, h, c) {
    if (!c) return;
    const l = (c.left || 0) / 100,
      r = (c.right || 0) / 100;
    const t = (c.top || 0) / 100,
      b = (c.bottom || 0) / 100;
    ctx.beginPath();
    ctx.rect(x + w * l, y + h * t, w * Math.max(0, 1 - l - r), h * Math.max(0, 1 - t - b));
    ctx.clip();
  }

  function title(ctx, clip, project) {
    const size = clip.fontSize || 76;
    ctx.font =
      (clip.bold === false ? '400 ' : '700 ') + size + 'px ' + (clip.fontFamily || 'Inter') + ', sans-serif';
    ctx.textAlign = clip.align || 'center';
    ctx.textBaseline = 'middle';
    const lines = [];
    for (const text of String(clip.text || '').split('\n')) {
      if (!clip.caption) {
        lines.push(text);
        continue;
      }
      let line = '';
      for (const word of text.split(/\s+/)) {
        const candidate = line ? line + ' ' + word : word;
        if (line && ctx.measureText(candidate).width > project.width * 0.86) {
          lines.push(line);
          line = word;
        } else line = candidate;
      }
      lines.push(line);
    }
    const height = size * 1.22;
    const width = lines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 0);
    if (clip.caption && lines.length > 1) ctx.translate(0, (-height * (lines.length - 1)) / 2);
    const x = ctx.textAlign === 'left' ? -width / 2 : ctx.textAlign === 'right' ? width / 2 : 0;
    crop(ctx, -width / 2, (-height * lines.length) / 2, width, height * lines.length, clip.crop);
    if (clip.textBg) {
      ctx.fillStyle = clip.textBg;
      ctx.fillRect(
        -width / 2 - 0.22 * size,
        (-height * lines.length) / 2,
        width + 0.44 * size,
        height * lines.length
      );
    }
    if (clip.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,.85)';
      ctx.shadowBlur = (size * 0.08 * ctx.canvas.width) / project.width;
      ctx.shadowOffsetY = (size * 0.05 * ctx.canvas.width) / project.width;
    }
    ctx.fillStyle = clip.color || '#ffffff';
    lines.forEach((line, i) => ctx.fillText(line, x, height * (i - (lines.length - 1) / 2)));
  }
  function base(ctx, clip, project, src) {
    ctx.save();
    const w = project.width,
      h = project.height;
    ctx.scale(ctx.canvas.width / w, ctx.canvas.height / h);
    ctx.translate(w / 2 + (clip.x || 0), h / 2 + (clip.y || 0));
    ctx.rotate(((clip.rotation || 0) * Math.PI) / 180);
    const z = (clip.scale ?? 100) / 100;
    ctx.scale(clip.flipX ? -z : z, clip.flipY ? -z : z);
    if (!clip.assetId && clip.strokes?.length && F.story?.draw) {
      F.story.draw(ctx, clip, project);
    } else if (!clip.assetId && clip.text != null) {
      title(ctx, clip, project);
    } else if (src) {
      const sw = src.videoWidth || src.naturalWidth || src.displayWidth || src.width;
      const sh = src.videoHeight || src.naturalHeight || src.displayHeight || src.height;
      if (sw > 0 && sh > 0) {
        const ratio = (clip.fit === 'cover' ? Math.max : Math.min)(w / sw, h / sh);
        const width = clip.fit === 'stretch' ? w : sw * ratio;
        const height = clip.fit === 'stretch' ? h : sh * ratio;
        crop(ctx, -width / 2, -height / 2, width, height, clip.crop);
        ctx.drawImage(src, -width / 2, -height / 2, width, height);
      }
    }
    ctx.restore();
  }

  // Chroma key and a CPU fallback for browsers without Canvas filter support.
  function pixels(ctx, type, v) {
    const { width, height } = ctx.canvas;
    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    const c = Math.cos(((v.hue || 0) * Math.PI) / 180);
    const s = Math.sin(((v.hue || 0) * Math.PI) / 180);
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      if (type === 'key') {
        const distance = Math.sqrt((r - v.red) ** 2 + (g - v.green) ** 2 + (b - v.blue) ** 2);
        data[i + 3] *= clamp((distance - v.tolerance) / v.feather);
      } else if (type === 'grade') {
        const tone = (n) => (((n * v.brightness) / 100 - 127.5) * v.contrast) / 100 + 127.5;
        const R = tone(r),
          G = tone(g),
          B = tone(b);
        const y = R * 0.213 + G * 0.715 + B * 0.072;
        const k = v.saturation / 100;
        data[i] = y + k * (c * (R - y) + s * (B - y));
        data[i + 1] = y + k * (c * (G - y) + s * (R * 0.143 + G * 0.14 - B * 0.283));
        data[i + 2] = y + k * (c * (B - y) + s * (y - R));
      } else {
        const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
        const k = v.amount / 100;
        data[i] += k * ((type === 'mono' ? y : r * 0.393 + g * 0.769 + b * 0.189) - r);
        data[i + 1] += k * ((type === 'mono' ? y : r * 0.349 + g * 0.686 + b * 0.168) - g);
        data[i + 2] += k * ((type === 'mono' ? y : r * 0.272 + g * 0.534 + b * 0.131) - b);
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  // A region is rendered in project space, so masks keep the same framing on proxies and exports.
  const blocks = new WeakMap();
  function drawPrivacy(ctx, src, effect, project) {
    const { v, settings } = effect;
    const { width: w, height: h } = ctx.canvas;
    const x = (w * v.cx) / 100,
      y = (h * v.cy) / 100,
      rx = (w * v.w) / 200,
      ry = (h * v.h) / 200;
    const size = Math.max(1, (v.radius * w) / project.width);
    ctx.drawImage(src, 0, 0);
    ctx.beginPath();
    if (settings.ellipse) ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    else ctx.rect(x - rx, y - ry, rx * 2, ry * 2);
    ctx.clip();
    if (settings.style === 'cover') {
      ctx.fillStyle = '#0c0d0f';
      ctx.fillRect(0, 0, w, h);
      return;
    }
    // Remove the sharp layer first. In browsers without a blur filter the fallback is a mosaic.
    ctx.clearRect(0, 0, w, h);
    if (settings.style === 'blur' && 'filter' in ctx) {
      ctx.filter = 'blur(' + size + 'px)';
      ctx.drawImage(src, 0, 0);
      return;
    }
    if (!blocks.has(ctx.canvas)) blocks.set(ctx.canvas, document.createElement('canvas'));
    const grid = blocks.get(ctx.canvas);
    const cols = Math.max(1, Math.round(w / size)),
      rows = Math.max(1, Math.round(h / size));
    if (grid.width !== cols || grid.height !== rows) {
      grid.width = cols;
      grid.height = rows;
    }
    const coarse = grid.getContext('2d');
    coarse.clearRect(0, 0, cols, rows);
    coarse.drawImage(src, 0, 0, cols, rows);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(grid, 0, 0, w, h);
  }

  // Imported .cube tables use red-fastest ordering and are packed into project JSON.
  const decoded = new WeakMap();
  function cubeLookup(cube) {
    if (decoded.has(cube)) return decoded.get(cube);
    const dimension = cube.size;
    if (
      !Number.isInteger(dimension) ||
      dimension < 2 ||
      dimension > 33 ||
      typeof cube.rgb !== 'string' ||
      cube.rgb.length !== dimension ** 3 * 4
    )
      throw Error('Invalid colour lookup table.');
    const values = Uint8Array.from(atob(cube.rgb), (s) => s.charCodeAt(0));
    const strides = [3, 3 * dimension, 3 * dimension * dimension];
    const result = (r, g, b, output) => {
      const x = clamp(r / 255) * (dimension - 1),
        y = clamp(g / 255) * (dimension - 1),
        z = clamp(b / 255) * (dimension - 1);
      const ix = Math.min(dimension - 2, x | 0),
        iy = Math.min(dimension - 2, y | 0),
        iz = Math.min(dimension - 2, z | 0);
      const dx = x - ix,
        dy = y - iy,
        dz = z - iz;
      const start = 3 * ix + iy * strides[1] + iz * strides[2];
      for (let ch = 0; ch < 3; ch++) {
        const i = start + ch,
          j = i + strides[1],
          k = i + strides[2],
          l = k + strides[1];
        const a = values[i] + (values[i + 3] - values[i]) * dx;
        const c = values[j] + (values[j + 3] - values[j]) * dx;
        const d = values[k] + (values[k + 3] - values[k]) * dx;
        const e = values[l] + (values[l + 3] - values[l]) * dx;
        output[ch] = (a + (c - a) * dy) * (1 - dz) + (d + (e - d) * dy) * dz;
      }
    };
    decoded.set(cube, result);
    return result;
  }
  function balance(ctx, v, cube) {
    if (v.mix <= 0) return;
    const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    const d = image.data,
      strength = v.mix / 100,
      lum = 2 ** v.exposure;
    const red = (lum * v.red) / 100,
      green = (lum * v.green) / 100,
      blue = (lum * v.blue) / 100;
    const tone = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      tone[i] = (v.shadows * (1 - t) ** 2 + v.midtones * 4 * t * (1 - t) + v.highlights * t * t) * 0.75;
    }
    const lookup = cube ? cubeLookup(cube) : null;
    const pixel = new Float32Array(3);
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i],
        g = d[i + 1],
        b = d[i + 2];
      const lift = tone[(0.2126 * r + 0.7152 * g + 0.0722 * b) | 0];
      pixel[0] = r * red + v.warmth * 0.42 + v.tint * 0.15 + lift;
      pixel[1] = g * green - v.tint * 0.4 + lift;
      pixel[2] = b * blue - v.warmth * 0.42 + v.tint * 0.15 + lift;
      const gray = 0.2126 * pixel[0] + 0.7152 * pixel[1] + 0.0722 * pixel[2];
      const sat = 1 + v.vibrance * 0.012 * (1 - (Math.max(r, g, b) - Math.min(r, g, b)) / 255);
      for (let ch = 0; ch < 3; ch++) pixel[ch] = gray + (pixel[ch] - gray) * sat;
      if (lookup) lookup(pixel[0], pixel[1], pixel[2], pixel);
      for (let ch = 0; ch < 3; ch++) d[i + ch] += (pixel[ch] - d[i + ch]) * strength;
    }
    ctx.putImageData(image, 0, 0);
  }

  const filters = {
    grade: (v) =>
      'brightness(' +
      v.brightness +
      '%) contrast(' +
      v.contrast +
      '%) saturate(' +
      v.saturation +
      '%) hue-rotate(' +
      v.hue +
      'deg)',
    mono: (v) => 'grayscale(' + v.amount + '%)',
    sepia: (v) => 'sepia(' + v.amount + '%)',
    blur: (v, scale) => 'blur(' + v.radius * scale + 'px)',
  };
  function drawMask(ctx, effect, project) {
    const { type, v, invert } = effect;
    const { width: w, height: h } = ctx.canvas;
    const x = (w * v.cx) / 100,
      y = (h * v.cy) / 100;
    ctx.save();
    if (type === 'gradient') {
      const angle = (v.angle * Math.PI) / 180;
      const radius = Math.max(0.5, (Math.hypot(w, h) * v.softness) / 200);
      const dx = Math.cos(angle) * radius,
        dy = Math.sin(angle) * radius;
      const gradient = ctx.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
      gradient.addColorStop(0, '#fff');
      gradient.addColorStop(1, 'transparent');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    } else {
      const rx = (w * v.w) / 200,
        ry = (h * v.h) / 200;
      const feather = ((v.feather || 0) * w) / project.width;
      if (feather > 0 && 'filter' in ctx) ctx.filter = 'blur(' + feather + 'px)';
      // Build a feather with concentric paths where canvas filters are unavailable.
      const layers = feather && !('filter' in ctx) ? 18 : 1;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 / layers;
      for (let i = 0; i < layers; i++) {
        const d = layers === 1 ? 0 : feather * ((i / (layers - 1)) * 2 - 1);
        const a = Math.max(0, rx + d),
          b = Math.max(0, ry + d);
        ctx.beginPath();
        if (type === 'mask') ctx.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
        else ctx.rect(x - a, y - b, a * 2, b * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalCompositeOperation = invert ? 'source-out' : 'source-in';
  }
  function apply(ctx, src, effect, project) {
    const { type, v } = effect;
    const { width: w, height: h } = ctx.canvas;
    const filter = filters[type];
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (type === 'redaction') {
      drawPrivacy(ctx, src, effect, project);
      ctx.restore();
      return;
    }
    if (type === 'crop') crop(ctx, 0, 0, w, h, v);
    if (type === 'wipe') crop(ctx, 0, 0, w, h, { right: 100 - v.width });
    if (type === 'move' || type === 'slide') ctx.translate((w * v.x) / 100, (h * v.y) / 100);
    if (type === 'opacity' || type === 'dissolve') ctx.globalAlpha = v.alpha / 100;
    if (masks.includes(type)) drawMask(ctx, effect, project);
    if (type === 'iris') {
      const x = (w * v.cx) / 100,
        y = (h * v.cy) / 100;
      const radius = (Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) * (v.amount || 0)) / 100;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.clip();
    }
    if (type === 'zoom' || type === 'rotate') {
      const x = (w * v.cx) / 100,
        y = (h * v.cy) / 100;
      ctx.translate(x, y);
      if (type === 'rotate') ctx.rotate((v.angle * Math.PI) / 180);
      else ctx.scale(v.scale / 100, v.scale / 100);
      ctx.translate(-x, -y);
    }
    if (filter && 'filter' in ctx) ctx.filter = filter(v, w / project.width);
    if (type === 'blur' && !('filter' in ctx) && v.radius > 0) {
      const scale = 1 / (1 + (2 * v.radius * w) / project.width);
      const small = document.createElement('canvas');
      small.width = Math.max(1, Math.round(w * scale));
      small.height = Math.max(1, Math.round(h * scale));
      small.getContext('2d').drawImage(src, 0, 0, small.width, small.height);
      ctx.drawImage(small, 0, 0, w, h);
    } else {
      ctx.drawImage(src, 0, 0);
    }
    ctx.restore();
    if (type === 'balance') balance(ctx, v, effect.settings.cube);
    if (type === 'key' || (filter && type !== 'blur' && !('filter' in ctx))) pixels(ctx, type, v);
  }

  // Keep a two-surface pool per target, so effects can be composed in arbitrary
  // order without mutating the source or allocating per frame.
  const pools = new WeakMap();
  function surface(target, index) {
    if (!pools.has(target))
      pools.set(target, [document.createElement('canvas'), document.createElement('canvas')]);
    const canvas = pools.get(target)[index];
    if (canvas.width !== target.width || canvas.height !== target.height) {
      canvas.width = target.width;
      canvas.height = target.height;
    }
    return canvas.getContext('2d');
  }
  function composite(project, canvas, items, getSource) {
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.resetTransform();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = project.background || '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const { clip, asset, local, t } of items) {
      const src = asset ? getSource(clip, asset, t) : null;
      if (!src && clip.text == null && !clip.strokes?.length) continue;
      const effects = active(clip, local);
      ctx.save();
      ctx.globalAlpha = clamp((clip.opacity ?? 100) / 100);
      ctx.globalCompositeOperation = clip.blend || 'source-over';
      if (effects.length) {
        let next = 0;
        let source = surface(canvas, next);
        source.clearRect(0, 0, canvas.width, canvas.height);
        base(source, clip, project, src);
        for (const effect of effects) {
          next = 1 - next;
          const target = surface(canvas, next);
          apply(target, source.canvas, effect, project);
          source = target;
        }
        ctx.drawImage(source.canvas, 0, 0);
      } else {
        base(ctx, clip, project, src);
      }
      ctx.restore();
    }
    ctx.restore();
  }
  function paint(project, canvas, time, getSource) {
    composite(project, canvas, layers(project, time), getSource);
  }

  async function browserReader(asset) {
    if (asset.offline || !/^(blob:|data:)/.test(asset.url))
      throw new Error('Relink ' + asset.name + ' before export.');
    if (asset.type === 'image') {
      if (asset.img?.complete && asset.img.naturalWidth) return { read: () => asset.img, close() {} };
      const image = new Image();
      image.src = asset.url;
      await image.decode();
      return {
        read: () => image,
        close() {
          image.removeAttribute('src');
        },
      };
    }
    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = true;
    video.preload = 'auto';
    const loaded = F.once(video, 'loadeddata', 20000);
    video.src = asset.url;
    await loaded;
    return {
      async read(time) {
        if (Math.abs(video.currentTime - time) > 1e-6 || video.seeking || video.readyState < 2) {
          const sought = F.once(video, 'seeked', 20000);
          video.currentTime = time;
          await sought;
        }
        return video;
      },
      close() {
        video.removeAttribute('src');
        video.load();
      },
    };
  }

  async function reader(asset, size = {}) {
    const MB = window.MB;
    if (!MB || asset.type === 'image' || !asset.file) return browserReader(asset);
    const input = new MB.Input({
      formats: MB.ALL_FORMATS.filter((f) => f !== MB.HLS),
      source: new MB.BlobSource(asset.file),
    });
    let sink, first;
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) throw new Error('Unsupported video');
      first = Math.min(0, await input.getFirstTimestamp());
      sink = new MB.CanvasSink(track, { poolSize: 2, alpha: true, ...size });
    } catch {
      input.dispose();
      return browserReader(asset);
    }
    let iterator, frame, next;
    let fallback;
    return {
      async read(time) {
        if (fallback) return fallback.read(time);
        // Decode forward once per contiguous region. Keep a second canvas for the
        // exact timestamp of the upcoming frame, including variable-rate video.
        const t = time + first + 1e-7;
        try {
          if (!frame || t < frame.timestamp || t > frame.timestamp + 1) {
            await iterator?.return();
            iterator = sink.canvases(t);
            frame = (await iterator.next()).value;
            next = (await iterator.next()).value;
            if (!frame) throw new Error('No video frame');
          }
          while (next && next.timestamp <= t) {
            frame = next;
            next = (await iterator.next()).value;
          }
          return frame.canvas;
        } catch {
          input.dispose();
          fallback = await browserReader(asset);
          return fallback.read(time);
        }
      },
      close() {
        iterator?.return().catch(() => {});
        input.dispose();
        fallback?.close();
      },
    };
  }
  async function prepare(project) {
    const readers = new Map();
    return {
      async draw(canvas, time) {
        const items = layers(project, time);
        const needed = new Set(items.map((item) => item.clip));
        for (const [clip, current] of readers) {
          if (!needed.has(clip)) {
            current.close();
            readers.delete(clip);
          }
        }
        const frames = new Map();
        for (const { clip, asset, t } of items) {
          if (!asset) {
            if (clip.assetId) throw new Error('Relink missing media before exporting.');
            continue;
          }
          if (!readers.has(clip)) readers.set(clip, await reader(asset));
          frames.set(clip, await readers.get(clip).read(t));
        }
        composite(project, canvas, items, (clip) => frames.get(clip));
      },
      close() {
        readers.forEach((current) => current.close());
        readers.clear();
      },
    };
  }

  // Effect inspector
  const state = { clipId: '', index: 0, key: 0, property: '' };
  const markers = new Set();
  function holdHere(fx, clip) {
    const local = clamp(F.t - clip.start, 0, Math.max(0, clip.duration - 1 / F.p.fps));
    const seconds = Math.max(0, sourceTime(clip, F.asset(clip.assetId), local) - (clip.reverse ? 0.00001 : 0));
    for (const key of fx.keys) key.v.seconds = seconds;
    fx.start = local / clip.duration;
    fx.end = 1;
    fx.anchor = 'fit';
    fx.mode = 'inside';
  }
  function cleanMarkers(parent) {
    for (const marker of markers) {
      if (!marker.el.isConnected || parent?.contains(marker.el)) {
        marker.observer?.disconnect();
        markers.delete(marker);
      }
    }
  }
  function tick() {
    cleanMarkers();
    for (const marker of markers) {
      const t = phase(marker.effect, marker.clip, F.t - marker.clip.start);
      marker.el.hidden = t === null || F.t < marker.clip.start || F.t >= marker.clip.start + marker.clip.duration;
      if (t !== null) marker.el.style.setProperty('--ef-t', t);
    }
  }
  function action(id, icon, title, disabled = false, extra = '') {
    return (
      '<button type="button" class="icon ghost ' +
      extra +
      '" data-ef="' +
      id +
      '" title="' +
      F.esc(title) +
      '" aria-label="' +
      F.esc(title) +
      '"' +
      (disabled ? ' disabled' : '') +
      '>' +
      F.icon(icon, 15) +
      '</button>'
    );
  }
  function options(items, selected) {
    return items
      .map((item) => {
        const [key, name] = Array.isArray(item) ? item : [item, item];
        return (
          '<option value="' +
          F.esc(String(key)) +
          '"' +
          (key === selected ? ' selected' : '') +
          '>' +
          F.esc(String(name)) +
          '</option>'
        );
      })
      .join('');
  }
  function choose(id, title, items, selected) {
    return (
      '<select class="grow" data-ef-select="' +
      id +
      '" title="' +
      title +
      '" aria-label="' +
      title +
      '">' +
      options(items, selected) +
      '</select>'
    );
  }
  function number(id, title, val, min, max, step = 0.01, disabled = false) {
    return (
      '<label><span>' +
      title +
      '</span><input type="number" data-ef-num="' +
      id +
      '" value="' +
      round(val) +
      '" step="' +
      step +
      '" min="' +
      min +
      '" max="' +
      max +
      '"' +
      (disabled ? ' disabled' : '') +
      '></label>'
    );
  }
  function add(clip, type) {
    if (!clip || !Object.hasOwn(types, type)) return;
    if (F.p.tracks.find((t) => t.id === clip.trackId)?.locked) return F.toast('Unlock the track to add effects.');
    clip.fx ||= [];
    const added = create(type);
    if (type === 'freeze' && added.variant === 'Standard') holdHere(added, clip);
    clip.fx.push(added);
    Object.assign(state, { clipId: clip.id, index: clip.fx.length - 1, property: '', key: 0 });
    F.commit('Add ' + types[type][0]);
  }
  function keyTime(fx, clip, key) {
    const [start, end] = bounds(fx, clip);
    return clip.start + start + ((end - start) * key.at) / fx.rate;
  }
  function jump(clip, fx, key) {
    const lastFrame = Math.max(clip.start, clip.start + clip.duration - Math.min(1 / F.p.fps, clip.duration));
    F.pause();
    F.seek(clamp(keyTime(fx, clip, key), clip.start, lastFrame));
  }
  function effectEditor(fx, clip, state) {
    const fields = types[fx.type][1];
    if (!Object.hasOwn(fields, state.property)) state.property = Object.keys(fields)[0];
    state.key = clamp(state.key, 0, fx.keys.length - 1);
    const key = fx.keys[state.key];
    const first = state.key === 0,
      last = state.key === fx.keys.length - 1;
    const preferred = prefs()[fx.type]?.preferred || 'Standard';
    const choices = [...variants(fx.type).keys()];
    const variant = choices.includes(fx.variant) ? fx.variant : 'Standard';
    const custom = prefs()[fx.type]?.items?.some((item) => item.name === variant);
    const [start, end] = bounds(fx, clip);
    const anchor = fx.anchor;
    const unit = anchor === 'fit' ? '%' : 's';
    const factor = anchor === 'fit' ? 100 : 1;
    const speed = fx.type === 'speed';
    const params = Object.entries(fields)
      .map(([prop, field]) => {
        const attrs = ' min="' + field.min + '" max="' + field.max + '" step="' + field.step + '"';
        return (
          '<div class="ef-param"><button title="Graph ' +
          field.label +
          '" data-ef-prop="' +
          prop +
          '" class="ghost' +
          (state.property === prop ? ' ef-on' : '') +
          '">' +
          field.label +
          '</button>' +
          '<input type="range" aria-label="' +
          field.label +
          '" data-ef-range="' +
          prop +
          '" value="' +
          round(key.v[prop]) +
          '"' +
          attrs +
          '>' +
          '<input type="number" aria-label="' +
          field.label +
          '" data-ef-value="' +
          prop +
          '" value="' +
          round(key.v[prop]) +
          '"' +
          attrs +
          '></div>'
        );
      })
      .join('');
    const timing =
      '<div class="ef-row">' +
      choose(
        'anchor',
        'Time reference',
        [
          ['fit', 'Fit to clip'],
          ['clip', 'Clip time'],
          ['timeline', 'Project time'],
        ],
        anchor
      ) +
      action('ab', 'scan-line', 'Fit effect to A/B', !(F.b > F.a && F.a != null)) +
      action('reset-time', 'maximize-2', 'Use whole clip') +
      '</div>' +
      '<div class="ef-fields">' +
      number('start', 'Start ' + unit, fx.start * factor, -864000, 864000) +
      number('end', 'End ' + unit, fx.end * factor, -864000, 864000) +
      (speed ? '' : number('rate', 'Rate ×', fx.rate, 0.01, 100, 0.05)) +
      '</div>' +
      (speed
        ? '<small>Speed varies within this span. The clip keeps its duration and sync.</small>'
        : choose(
            'mode',
            'Behaviour outside keyframes',
            [
              ['hold', 'Hold end values'],
              ['inside', 'Only inside range'],
              ['loop', 'Loop in range'],
              ['alternate', 'Ping-pong in range'],
            ],
            fx.mode
          ));
    // Long stabilised clips can contain thousands of samples. Keep the native
    // picker small while the graph retains all keys for direct selection.
    const keys = [];
    const firstKey = Math.max(0, state.key - 60);
    const lastKey = Math.min(fx.keys.length - 1, state.key + 60);
    if (firstKey) keys.push([0, 'First key']);
    for (let i = firstKey; i <= lastKey; i++) {
      keys.push([i, 'Key ' + (i + 1) + ' · ' + round(fx.keys[i].at * 100) + '%']);
    }
    if (lastKey < fx.keys.length - 1) keys.push([fx.keys.length - 1, 'Last key']);
    const presetsRow =
      '<div class="ef-row">' +
      choose(
        'variant',
        'Apply variant',
        choices.map((name) => [name, (name === preferred ? '★ ' : '') + name]),
        variant
      ) +
      action('star', 'star', 'Make this variant the default', false, preferred === variant ? 'ef-on' : '') +
      action('save', 'bookmark-plus', 'Save current settings as a variant') +
      (custom ? action('forget', 'bookmark-minus', 'Remove saved variant') : '') +
      action('reset', 'rotate-ccw', 'Reload variant') +
      '</div>';
    const transition = transitions.includes(fx.type)
      ? '<button data-ef="overlap" title="Move this clip over the previous one on this track">' +
        F.icon('blend', 14) +
        'Overlap previous clip · ' +
        round(end - start) +
        's</button>'
      : '';
    const special = masks.includes(fx.type)
      ? '<label class="ef-row"><input style="width:auto" type="checkbox" data-invert ' +
        (fx.invert ? 'checked' : '') +
        '>Invert mask</label>'
      : fx.type === 'freeze'
        ? '<button data-ef="freeze">Hold from playhead</button>'
        : '';
    return (
      '<div class="ef-edit">' +
      presetsRow +
      timing +
      transition +
      special +
      '<div class="ef-graph-head">' +
      choose(
        'prop',
        'Keyframe value',
        Object.entries(fields).map(([id, field]) => [id, field.label]),
        state.property
      ) +
      action('insert', 'diamond-plus', 'Insert keyframe at playhead') +
      action('remove', 'diamond-minus', 'Remove selected keyframe', first || last) +
      '</div>' +
      '<div class="ef-graph"><canvas aria-label="Drag keyframes, or click the curve to seek"></canvas><i></i></div>' +
      '<div class="ef-row">' +
      action('prev', 'chevron-left', 'Previous keyframe', first) +
      choose('key', 'Select keyframe', keys, state.key) +
      action('next', 'chevron-right', 'Next keyframe', last) +
      action('locate', 'locate-fixed', 'Seek to keyframe') +
      '</div>' +
      (!last && Object.keys(fields).length > 1
        ? '<label><small>' +
          fields[state.property].label +
          ' · curve override</small>' +
          choose(
            'channelEase',
            'Ease only this parameter',
            [
              ['', 'Use key easing'],
              ...Object.keys(curves)
                .filter((v) => v !== 'custom')
                .map((v) => [v, v]),
            ],
            key.easing?.[state.property] || ''
          ) +
          '</label>'
        : '') +
      params +
      '<div class="ef-fields">' +
      number('at', 'Position %', key.at * 100, 0, 100, 0.1, first || last) +
      (!last
        ? '<label><span>Ease to next</span>' +
          choose('ease', 'Ease to next key', Object.keys(curves), key.ease) +
          '</label>'
        : '') +
      '</div>' +
      (!last && key.ease === 'custom'
        ? '<div class="ef-fields">' +
          number('cp1', 'Control 1', key.cp1 ?? 0, -3, 3) +
          number('cp2', 'Control 2', key.cp2 ?? 1, -3, 3) +
          '</div>'
        : '') +
      '</div>'
    );
  }
  function graph(root, clip, effect, update, state) {
    const canvas = root.querySelector('.ef-graph canvas');
    const property = state.property;
    const field = types[effect.type][1][property];
    let low = Infinity,
      high = -Infinity;
    for (const key of effect.keys) {
      low = Math.min(low, key.v[property]);
      high = Math.max(high, key.v[property]);
    }
    const pad = Math.max((high - low) * 0.35, (field.max - field.min) * 0.02);
    const min = Math.max(field.min, low - pad),
      max = Math.min(field.max, high + pad);
    const indicator = root.querySelector('.ef-graph i');
    const marker = { effect, clip, el: indicator };
    markers.add(marker);
    tick();
    let width, height;
    function draw() {
      width = Math.round(canvas.clientWidth) || 220;
      height = Math.round(canvas.clientHeight) || 78;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      const ctx = canvas.getContext('2d');
      const style = getComputedStyle(canvas);
      const accent = style.getPropertyValue('--accent');
      const X = (t) => 8 + t * (width - 16);
      const Y = (v) => 8 + (1 - (v - min) / (max - min)) * (height - 16);
      ctx.scale(ratio, ratio);
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        ctx.moveTo(X(i / 4), 0);
        ctx.lineTo(X(i / 4), height);
        ctx.moveTo(0, 8 + ((height - 16) * i) / 4);
        ctx.lineTo(width, 8 + ((height - 16) * i) / 4);
      }
      ctx.strokeStyle = style.getPropertyValue('--line');
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i <= width; i++) ctx.lineTo(X(i / width), Y(interpolate(effect, i / width)[property]));
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.lineTo(X(1), height);
      ctx.lineTo(X(0), height);
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.globalAlpha = 1;
      effect.keys.forEach((key, i) => {
        ctx.save();
        ctx.translate(X(key.at), Y(key.v[property]));
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = i === state.key ? accent : style.getPropertyValue('--panel');
        ctx.fillRect(-3, -3, 6, 6);
        ctx.strokeRect(-3, -3, 6, 6);
        ctx.restore();
      });
    }
    draw();
    if (marker && window.ResizeObserver) {
      marker.observer = new ResizeObserver(() => {
        if (canvas.isConnected && canvas.clientWidth !== width) draw();
      });
      marker.observer.observe(canvas);
    }
    const rect = () => canvas.getBoundingClientRect();
    const pointerX = (e) => clamp((e.clientX - rect().left - 8) / (width - 16));
    canvas.onpointerdown = (e) => {
      if (e.button !== 0) return;
      F.pause();
      const t = pointerX(e);
      let i = -1,
        nearest = 14;
      effect.keys.forEach((key, j) => {
        const distance = Math.hypot(
          (key.at - t) * (width - 16),
          e.clientY - rect().top - 8 - ((max - key.v[property]) / (max - min)) * (height - 16)
        );
        if (distance < nearest) {
          i = j;
          nearest = distance;
        }
      });
      if (i < 0) {
        jump(clip, effect, { at: t });
        return;
      }
      const key = effect.keys[i],
        original = clone(key);
      state.key = i;
      canvas.setPointerCapture(e.pointerId);
      let moved = false;
      canvas.onpointermove = (evt) => {
        if (Math.hypot(evt.clientX - e.clientX, evt.clientY - e.clientY) < 3 && !moved) return;
        moved = true;
        if (i > 0 && i < effect.keys.length - 1) {
          key.at = clamp(pointerX(evt), effect.keys[i - 1].at + 0.00001, effect.keys[i + 1].at - 0.00001);
        }
        const value = max - ((evt.clientY - rect().top - 8) / (height - 16)) * (max - min);
        key.v[property] = round(clamp(Math.round(value / field.step) * field.step, field.min, field.max));
        integrals.delete(effect);
        draw();
        jump(clip, effect, key);
        root.querySelector('[data-ef-value="' + property + '"]').value = key.v[property];
        root.querySelector('[data-ef-range="' + property + '"]').value = key.v[property];
        root.querySelector('[data-ef-num="at"]').value = round(key.at * 100);
      };
      canvas.onpointerup = canvas.onpointercancel = (event) => {
        canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
        if (event.type === 'pointercancel') {
          Object.assign(key, original);
          integrals.delete(effect);
          F.preview();
          return update();
        }
        jump(clip, effect, key);
        if (moved) F.commit('Move keyframe');
        else update();
      };
    };
    return draw;
  }

  async function saveVariant(fx, update) {
    const name = (await F.ask('Save variant', 'My ' + types[fx.type][0]))?.trim();
    if (!name) return;
    if (['Standard', 'Exit', 'Reverse'].includes(name))
      return F.toast('Choose a name other than a built-in variant.');
    const all = prefs();
    const group = (all[fx.type] ||= { items: [] });
    const items = group.items || [];
    if (items.some((v) => v.name === name) && !(await F.confirm('Replace “' + name + '”?'))) return;
    group.items = items.filter((v) => v.name !== name);
    group.items.push({ name, fx: { ...clone(fx), disabled: false, variant: name } });
    F.set(prefKey, all);
    fx.variant = name;
    F.toast('Saved ' + name);
    update();
  }
  async function manageStacks(clip, update, state) {
    const sets = stacks();
    const names = Object.keys(sets);
    const dialog = F.dialog(
      'Effect stacks',
      '<div class="stack ef-stacks"><button data-save ' +
        (clip.fx.length ? '' : 'disabled') +
        '>' +
        F.icon('bookmark-plus') +
        'Save current stack</button>' +
        names
          .map(
            (name, i) =>
              '<div class="ef-row"><span class="grow">' +
              F.esc(name) +
              '</span><button data-load="' +
              i +
              '">Append</button>' +
              '<button class="icon ghost" data-del="' +
              i +
              '" title="Remove stack">' +
              F.icon('trash-2') +
              '</button></div>'
          )
          .join('') +
        '</div>'
    );
    dialog.querySelector('[data-save]').onclick = async () => {
      const name = (await F.ask('Stack name', 'My effects'))?.trim();
      if (!name || (Object.hasOwn(sets, name) && !(await F.confirm('Replace “' + name + '”?')))) return;
      F.set(stackKey, { ...sets, [name]: clone(clip.fx) });
      F.close();
      update();
      F.toast('Saved ' + name);
    };
    dialog.querySelectorAll('[data-load]').forEach(
      (btn) =>
        (btn.onclick = () => {
          state.index = clip.fx.length;
          state.key = 0;
          clip.fx.push(...clone(sets[names[btn.dataset.load]]));
          F.close();
          F.commit('Apply effect stack');
        })
    );
    dialog.querySelectorAll('[data-del]').forEach(
      (btn) =>
        (btn.onclick = async () => {
          const name = names[btn.dataset.del];
          if (!(await F.confirm('Remove “' + name + '” from saved stacks?'))) return;
          delete sets[name];
          F.set(stackKey, sets);
          F.close();
          await manageStacks(clip, update, state);
        })
    );
  }
  function overlap(clip, effect, project) {
    const previous = project.clips
      .filter((c) => c !== clip && c.trackId === clip.trackId && c.start < clip.start)
      .sort((a, b) => b.start - a.start)[0];
    if (!previous) return F.toast('Place another clip before this one on the same track first.');
    const [start, end] = bounds(effect, clip);
    const span = Math.min(end - start, previous.duration, clip.duration);
    const target = previous.start + previous.duration - span;
    const next = project.clips.filter(
      (c) => c !== clip && c.trackId === clip.trackId && c.start >= clip.start + clip.duration - 0.00001
    );
    const linked = [clip, previous].every((c) => F.asset(c.assetId)?.hasAudio && !c.muted);
    const dialog = F.dialog(
      'Overlap clips',
      '<div class="stack"><p>Start this clip at ' +
        F.time(target) +
        ' for a ' +
        round(span) +
        's transition with the previous clip.</p>' +
        (next.length && target !== clip.start
          ? '<label class="row"><input type="checkbox" data-ripple checked>Move later clips on this track by the same amount</label>'
          : '') +
        (linked
          ? '<label class="row"><input type="checkbox" data-crossfade checked>Crossfade both clips’ audio over the transition</label>'
          : '') +
        '<div class="row end"><button data-cancel>Cancel</button><button class="primary" data-apply>Overlap</button></div></div>'
    );
    dialog.querySelector('[data-cancel]').onclick = F.close;
    dialog.querySelector('[data-apply]').onclick = () => {
      if (dialog.querySelector('[data-ripple]')?.checked) {
        for (const later of next) later.start += target - clip.start;
      }
      if (dialog.querySelector('[data-crossfade]')?.checked) {
        (previous.audio ||= {}).fadeOut = span;
        (clip.audio ||= {}).fadeIn = span;
      }
      clip.start = target;
      if (effect.variant === 'Exit') {
        effect.keys = effect.keys.reverse().map((key) => ({ ...key, at: 1 - key.at }));
        effect.variant = 'Standard';
      }
      setBounds(effect, clip, 0, span, 'clip');
      project.clips.splice(project.clips.indexOf(clip), 1);
      project.clips.push(clip);
      F.close();
      F.commit('Overlap clips');
      F.seek(target + span / 2);
    };
  }
  const sharedInspector = state;
  function mount(el, clip, project = F.p, localState = sharedInspector) {
    cleanMarkers(el);
    const state = localState;
    const track = project.tracks.find((t) => t.id === clip?.trackId);
    if (!clip || track?.type === 'audio' || F.asset(clip.assetId)?.type === 'audio') {
      el.innerHTML = '<div class="section muted">Select an image, title or video to edit its effects.</div>';
      return;
    }
    if (track?.locked) {
      el.innerHTML = '<div class="section muted">Unlock this track to edit its effects.</div>';
      return;
    }
    if (state.clipId !== clip.id) Object.assign(state, { clipId: clip.id, index: 0, key: 0, property: '' });
    const list = (clip.fx ||= []);
    if (state.index >= list.length) state.index = list.length - 1;
    const effect = list[state.index];
    const root = document.createElement('div');
    root.className = 'ef';
    const tool =
      '<select class="grow" data-ef-select="add" aria-label="Add effect or transition"><option value="">＋ Add effect</option>' +
      groups
        .map(
          ([name, ids]) =>
            '<optgroup label="' + name + '">' + options(ids.map((id) => [id, types[id][0]])) + '</optgroup>'
        )
        .join('') +
      '</select>';
    const rows = list.map((fx, i) => {
      const on = state.index === i;
      const name =
        (Object.hasOwn(types, fx.type) ? types[fx.type][0] : 'Unsupported effect') +
        (fx.stabilised ? ' · Stabilise' : '');
      return (
        '<section class="ef-item' +
        (on ? ' ef-open' : '') +
        '" data-ef-index="' +
        i +
        '">' +
        '<div class="ef-row ef-head">' +
        action('bypass', fx.disabled ? 'eye-off' : 'eye', fx.disabled ? 'Enable' : 'Bypass') +
        '<button class="ghost grow" data-ef="expand">' +
        F.icon(on ? 'chevron-down' : 'chevron-right', 14) +
        '<strong' +
        (fx.disabled ? ' class="muted"' : '') +
        '>' +
        name +
        '</strong></button>' +
        action('up', 'chevron-up', 'Apply earlier', i === 0) +
        action('down', 'chevron-down', 'Apply later', i === list.length - 1) +
        action('delete', 'trash-2', 'Delete ' + name) +
        '</div>' +
        (on && Object.hasOwn(types, fx.type) ? effectEditor(fx, clip, state) : '') +
        '</section>'
      );
    });
    root.innerHTML =
      '<div class="ef-row ef-tools">' +
      tool +
      '<button data-ef="stacks">' +
      F.icon('layers', 15) +
      'Stacks</button></div>' +
      (F.asset(clip.assetId)?.type === 'video'
        ? '<button class="ef-stabilise ghost" data-ef="stabilise">' +
          F.icon('scan-line') +
          'Stabilise clip</button>'
        : '') +
      (rows.length
        ? rows.join('')
        : '<div class="ef-empty muted">' +
          F.icon('diamond-plus', 22) +
          '<span>Add a motion effect, colour adjustment or transition to this clip.</span></div>');
    const scroll = el.scrollTop;
    el.replaceChildren(root);
    el.scrollTop = scroll;
    const update = () => mount(el, clip, project, state);
    const draw = root.querySelector('canvas') ? graph(root, clip, effect, update, state) : null;
    const selectedKey = effect?.keys?.[state.key];
    const chooseKey = (index) => {
      state.key = index;
      jump(clip, effect, effect.keys[index]);
      update();
    };
    function load(name) {
      const variant = variants(effect.type).get(name) || factory(effect.type);
      list[state.index] = { ...clone(variant), variant: name, disabled: effect.disabled };
      state.key = 0;
      F.commit('Apply effect variant');
    }
    function inputNumber(input) {
      const value = clamp(input.valueAsNumber, Number(input.min), Number(input.max));
      if (!Number.isFinite(value)) return update();
      const prop = input.dataset.efNum;
      if (prop === 'at') {
        selectedKey.at = clamp(
          value / 100,
          effect.keys[state.key - 1].at + 0.00001,
          effect.keys[state.key + 1].at - 0.00001
        );
      } else if (prop === 'start' || prop === 'end') {
        const n = effect.anchor === 'fit' ? value / 100 : value;
        if ((prop === 'start' && n >= effect.end) || (prop === 'end' && n <= effect.start)) {
          F.toast('Set the end later than the start.');
          return update();
        }
        effect[prop] = n;
      } else if (prop === 'rate') effect.rate = value;
      else selectedKey[prop] = value;
      integrals.delete(effect);
      F.commit('Change effect timing');
    }
    root.oninput = (event) => {
      const input = event.target;
      const prop = input.dataset.efRange || input.dataset.efValue;
      if (!prop || !Number.isFinite(input.valueAsNumber)) return;
      selectedKey.v[prop] = clamp(input.valueAsNumber, Number(input.min), Number(input.max));
      if (input.type === 'range') root.querySelector('[data-ef-value="' + prop + '"]').value = input.value;
      else root.querySelector('[data-ef-range="' + prop + '"]').value = input.value;
      integrals.delete(effect);
      draw();
      F.preview();
    };
    root.onchange = (event) => {
      const input = event.target,
        value = input.value;
      if (input.hasAttribute('data-invert')) {
        effect.invert = input.checked;
        return F.commit('Invert mask');
      }
      if (input.dataset.efNum) return inputNumber(input);
      if (input.dataset.efRange || input.dataset.efValue) return F.commit('Adjust effect');
      switch (input.dataset.efSelect) {
        case 'add': {
          if (!value) break;
          Object.assign(state, { clipId: clip.id, index: list.length, key: 0, property: '' });
          add(clip, value);
          el.querySelector('.ef-open')?.scrollIntoView({ block: 'nearest' });
          break;
        }
        case 'variant':
          load(value);
          break;
        case 'anchor':
          setBounds(effect, clip, ...bounds(effect, clip), value);
          F.commit('Set effect anchor');
          break;
        case 'mode':
          effect.mode = value;
          F.commit('Set effect behaviour');
          break;
        case 'key':
          chooseKey(Number(value));
          break;
        case 'prop':
          state.property = value;
          update();
          break;
        case 'channelEase':
          if (value) (selectedKey.easing ||= {})[state.property] = value;
          else if (selectedKey.easing) delete selectedKey.easing[state.property];
          integrals.delete(effect);
          F.commit('Change parameter easing');
          break;
        case 'ease':
          selectedKey.ease = value;
          integrals.delete(effect);
          F.commit('Change easing');
          break;
      }
    };
    root.onclick = async (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.efProp) {
        state.property = button.dataset.efProp;
        return update();
      }
      const command = button.dataset.ef;
      const i = Number(button.closest('[data-ef-index]')?.dataset.efIndex);
      const item = list[i];
      const all = prefs();
      switch (command) {
        case 'stacks':
          return manageStacks(clip, update, state);
        case 'stabilise':
          return stabilise(clip);
        case 'expand':
          state.index = state.index === i ? -1 : i;
          state.key = 0;
          state.property = '';
          return update();
        case 'delete':
          list.splice(i, 1);
          if (state.index >= i) state.index = Math.max(0, state.index - 1);
          state.key = 0;
          return F.commit('Delete effect');
        case 'bypass':
          item.disabled = !item.disabled;
          return F.commit('Toggle effect');
        case 'up':
        case 'down': {
          const j = i + (command === 'up' ? -1 : 1);
          [list[i], list[j]] = [list[j], list[i]];
          state.index = list.indexOf(effect);
          return F.commit('Reorder effects');
        }
        case 'prev':
          return chooseKey(state.key - 1);
        case 'next':
          return chooseKey(state.key + 1);
        case 'locate':
          return jump(clip, effect, selectedKey);
        case 'insert': {
          const t = phase(effect, clip, F.t - clip.start);
          if (t == null || effect.keys.some((key) => Math.abs(key.at - t) < 0.00002)) {
            return F.toast('Move the playhead between two keyframes.');
          }
          const index = effect.keys.findIndex((key) => key.at > t);
          effect.keys.splice(index, 0, { at: t, v: interpolate(effect, t), ease: 'smooth' });
          state.key = index;
          integrals.delete(effect);
          return F.commit('Insert keyframe');
        }
        case 'remove':
          effect.keys.splice(state.key, 1);
          state.key--;
          integrals.delete(effect);
          return F.commit('Delete keyframe');
        case 'ab':
          setBounds(effect, clip, F.a - clip.start, F.b - clip.start, 'timeline');
          return F.commit('Fit effect to A/B');
        case 'reset-time':
          setBounds(effect, clip, 0, clip.duration, 'fit');
          return F.commit('Fit to clip');
        case 'overlap':
          return overlap(clip, effect, project);
        case 'freeze':
          holdHere(effect, clip);
          return F.commit('Set freeze frame');
        case 'save':
          return saveVariant(effect, update);
        case 'star': {
          const group = (all[effect.type] ||= { items: [] });
          group.preferred = root.querySelector('[data-ef-select="variant"]').value;
          F.set(prefKey, all);
          F.toast('Default variant · ' + group.preferred);
          return update();
        }
        case 'reset':
          return load(root.querySelector('[data-ef-select="variant"]').value);
        case 'forget': {
          const group = all[effect.type];
          if (!(await F.confirm('Delete the saved variant “' + effect.variant + '”?'))) return;
          group.items = group.items.filter((val) => val.name !== effect.variant);
          if (group.preferred === effect.variant) group.preferred = 'Standard';
          F.set(prefKey, all);
          effect.variant = 'Standard';
          return update();
        }
      }
    };
  }

  // Scope readings use the SDR preview as displayed, after compositing and effects.
  function scopes(source, host, detail = 'professional') {
    if (!host) F.pause();
    const html =
      '<div class="ef-scopes">' +
      [
        ['Composite', 'frame'],
        ['RGB histogram', 'hist'],
        ['Luma waveform', 'wave'],
        ['Vectorscope', 'vector'],
        ['RGB parade', 'parade'],
      ]
        .map(
          ([title, id]) =>
            '<section><div class="ef-row"><strong class="grow">' +
            title +
            '</strong><span class="muted"></span></div>' +
            '<canvas data-plot="' +
            id +
            '" aria-label="' +
            title +
            '"></canvas></section>'
        )
        .join('') +
      '</div><div class="ef-scrub"><span class="muted">SDR preview · Rec. 709</span>' +
      '<input type="range" aria-label="Inspect frame" min="0" step="' +
      1 / F.p.fps +
      '" max="' +
      F.duration() +
      '" value="' +
      F.t +
      '">' +
      '<button data-read>Refresh</button></div><p class="ef-exposure muted"></p>';
    const dialog = host || F.dialog('Video scopes', html, { wide: true });
    if (host) host.innerHTML = html;
    if (detail !== 'professional') {
      const removed = detail === 'simple' ? ['wave', 'vector', 'parade'] : ['vector', 'parade'];
      for (const name of removed)
        dialog.querySelector('[data-plot="' + name + '"]').closest('section').hidden = true;
    }
    function parade(counts) {
      const ctx = context('parade', '0 – 100%');
      grid(ctx, true);
      const image = ctx.getImageData(0, 0, 512, 288);
      for (let i = 0; i < counts.length; i++) {
        if (!counts[i]) continue;
        const channel = Math.min(2, Math.floor(((i % 512) - 35) / 156));
        image.data[i * 4 + channel] = Math.min(255, 90 + Math.log2(counts[i]) * 26);
        image.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    }
    function context(name, title, w = 512, h = 288) {
      const canvas = dialog.querySelector('[data-plot="' + name + '"]');
      canvas.parentNode.querySelector('span').textContent = title;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: name === 'frame' });
      ctx.font = '13px sans-serif';
      ctx.fillStyle = '#bfc8ce';
      ctx.strokeStyle = '#2c333b';
      return ctx;
    }
    function grid(ctx, labels) {
      for (let i = 0; i < 5; i++) {
        const y = 12 + 64 * i;
        ctx.beginPath();
        ctx.moveTo(35, y);
        ctx.lineTo(504, y);
        ctx.stroke();
        if (labels) ctx.fillText(String(100 - i * 25), 5, y + 5);
      }
    }
    function histogram(channels) {
      const ctx = context('hist', '0 – 255');
      grid(ctx, false);
      const peak = Math.max(...channels.flatMap((a) => [...a]), 1);
      const colours = ['#ff5858', '#5aeb84', '#6891ff'];
      ctx.globalCompositeOperation = 'lighter';
      channels.forEach((bins, i) => {
        ctx.beginPath();
        ctx.moveTo(8, 269);
        bins.forEach((n, j) => ctx.lineTo(8 + (j * 496) / 255, 269 - 250 * Math.sqrt(n / peak)));
        ctx.lineTo(504, 269);
        ctx.closePath();
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = colours[i];
        ctx.fill();
        ctx.globalAlpha = 0.84;
        ctx.strokeStyle = colours[i];
        ctx.lineWidth = 1.75;
        ctx.stroke();
      });
    }
    function chromaGrid(ctx) {
      ctx.beginPath();
      ctx.moveTo(120, 144);
      ctx.lineTo(392, 144);
      ctx.moveTo(256, 8);
      ctx.lineTo(256, 280);
      ctx.stroke();
      for (const radius of [42, 84, 126]) {
        ctx.beginPath();
        ctx.arc(256, 144, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      const targets = [
        ['R', -0.115, 0.5, '#ff7777'],
        ['Y', -0.5, 0.046, '#f8e470'],
        ['G', -0.385, -0.454, '#71df89'],
        ['C', 0.115, -0.5, '#6fdded'],
        ['B', 0.5, -0.046, '#819fff'],
        ['M', 0.385, 0.454, '#ee8ee0'],
      ];
      ctx.textAlign = 'center';
      for (const [label, u, v, colour] of targets) {
        ctx.strokeStyle = ctx.fillStyle = colour;
        ctx.strokeRect(251 + u * 189, 139 - v * 189, 10, 10);
        ctx.fillText(label, 256 + u * 228, 149 - v * 228);
      }
    }
    function density(ctx, bins) {
      const image = ctx.getImageData(0, 0, 512, 288);
      for (let i = 0; i < bins.length; i++) {
        const count = bins[i];
        if (!count) continue;
        const intensity = Math.min(1, 0.25 + Math.log2(count) * 0.14);
        image.data[i * 4] = 105 * intensity;
        image.data[i * 4 + 1] = 254 * intensity;
        image.data[i * 4 + 2] = 206 * intensity;
        image.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    }
    function sample() {
      const scale = Math.min(1, 640 / source.width, 360 / source.height);
      const w = Math.max(1, Math.round(source.width * scale));
      const h = Math.max(1, Math.round(source.height * scale));
      const frame = context('frame', F.time(F.t), w, h);
      frame.drawImage(source, 0, 0, w, h);
      const data = frame.getImageData(0, 0, w, h).data;
      const channels = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
      const wave = new Uint32Array(512 * 288);
      const paradeBins = detail === 'professional' ? new Uint32Array(512 * 288) : null;
      let black = 0,
        white = 0;
      const vector = new Uint32Array(512 * 288);
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i],
          g = data[i + 1],
          b = data[i + 2];
        channels[0][r]++;
        channels[1][g]++;
        channels[2][b]++;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (luma <= 2) black++;
        if (luma >= 253) white++;
        if (paradeBins) {
          const column = 35 + Math.floor((((i / 4) % w) * 154) / w);
          for (let ch = 0; ch < 3; ch++)
            paradeBins[column + ch * 156 + 512 * Math.round(268 - (256 * data[i + ch]) / 255)]++;
        }
        const x = 35 + Math.floor((((i / 4) % w) * 470) / w);
        wave[x + 512 * Math.round(268 - (256 * luma) / 255)]++;
        const u = Math.round(256 + ((b - luma) * 252) / (1.8556 * 255));
        const v = Math.round(144 - ((r - luma) * 252) / (1.5748 * 255));
        vector[u + 512 * v]++;
      }
      histogram(channels);
      if (paradeBins) parade(paradeBins);
      const percent = (n) => ((100 * n) / (w * h)).toFixed(1) + '%';
      dialog.querySelector('.ef-exposure').textContent =
        'Near black ' + percent(black) + ' · Near white ' + percent(white);
      const scrub = dialog.querySelector('input');
      scrub.max = F.duration();
      if (scrub.ownerDocument.activeElement !== scrub) scrub.value = F.t;
      const luminance = context('wave', '0 – 100%');
      grid(luminance, true);
      density(luminance, wave);
      const chroma = context('vector', '75% targets');
      chromaGrid(chroma);
      density(chroma, vector);
    }
    let timer;
    function delayed() {
      clearTimeout(timer);
      timer = setTimeout(sample, 240);
    }
    dialog.querySelector('[data-read]').onclick = sample;
    dialog.querySelector('input').oninput = (event) => {
      F.seek(event.target.valueAsNumber);
      delayed();
    };
    let sampledAt = 0;
    function live() {
      if (!dialog.isConnected || !dialog.clientWidth) return;
      if (performance.now() - sampledAt < 135) return delayed();
      clearTimeout(timer);
      sample();
      sampledAt = performance.now();
    }
    const dispose = () => {
      clearTimeout(timer);
      dialog.removeEventListener('tick', live);
      dialog.removeEventListener('refresh', delayed);
      dialog.removeEventListener('dispose', dispose);
    };
    if (host) {
      host.addEventListener('tick', live);
      host.addEventListener('refresh', delayed);
    }
    dialog.addEventListener('dispose', dispose);
    sample();
    delayed();
    return dispose;
  }
  // Three luma scales let each patch search a broad area first and refine
  // the result locally. Correlation is normalised to tolerate exposure changes.
  function pyramid(data, width, height) {
    let gray = new Float32Array(width * height);
    for (let i = 0; i < gray.length; i++) {
      gray[i] = data[i * 4] * 0.213 + data[i * 4 + 1] * 0.715 + data[i * 4 + 2] * 0.072;
    }
    const levels = [{ gray, width, height }];
    while (levels.length < 3) {
      const half = new Float32Array((width * height) / 4);
      for (let y = 0; y < height; y += 2) {
        for (let x = 0; x < width; x += 2) {
          const k = y * width + x;
          half[(y * width) / 4 + x / 2] = (gray[k] + gray[k + 1] + gray[k + width] + gray[k + width + 1]) / 4;
        }
      }
      gray = half;
      width /= 2;
      height /= 2;
      levels.unshift({ gray, width, height });
    }
    return levels;
  }
  function patchShift(a, b, u, v) {
    let dx = 0,
      dy = 0;
    for (let level = 0; level < 3; level++) {
      const { gray, width, height } = a[level],
        next = b[level].gray;
      const x = Math.round(width * u),
        y = Math.round(height * v);
      const radius = level ? 6 : 3,
        side = 2 * radius + 1,
        n = side * side;
      if (x < radius || x + radius >= width || y < radius || y + radius >= height) return null;
      let sum = 0,
        square = 0;
      for (let j = y - radius; j <= y + radius; j++) {
        for (let i = x - radius; i <= x + radius; i++) {
          const val = gray[j * width + i];
          sum += val;
          square += val * val;
        }
      }
      const variance = square - (sum * sum) / n;
      if (variance < n * 4) return null;
      function score(sx, sy) {
        if (x + sx < radius || x + sx + radius >= width || y + sy < radius || y + sy + radius >= height) return -1;
        const offset = sy * width + sx;
        let total = 0,
          squares = 0,
          product = 0;
        for (let j = y - radius; j <= y + radius; j++) {
          const start = j * width + x - radius;
          for (let k = start; k < start + side; k++) {
            const sample = next[k + offset];
            product += sample * gray[k];
            total += sample;
            squares += sample * sample;
          }
        }
        const spread = squares - (total * total) / n;
        if (spread < n * 4) return -1;
        return (product - (sum * total) / n) / Math.sqrt(variance * spread);
      }
      const search = level ? 2 : 5,
        cx = dx * 2,
        cy = dy * 2;
      let best = -Infinity;
      for (let j = cy - search; j <= cy + search; j++) {
        for (let i = cx - search; i <= cx + search; i++) {
          const similarity = score(i, j) - 0.00015 * (i * i + j * j);
          if (similarity > best) {
            best = similarity;
            dx = i;
            dy = j;
          }
        }
      }
      if (best < (level === 2 ? 0.62 : 0.38)) return null;
      if (level === 2) {
        const centre = score(dx, dy);
        const refine = (l, r) => {
          const curvature = 2 * centre - l - r;
          return curvature > 1e-5 ? clamp((r - l) / (2 * curvature), -0.5, 0.5) : 0;
        };
        return {
          confidence: centre,
          x: dx + refine(score(dx - 1, dy), score(dx + 1, dy)),
          y: dy + refine(score(dx, dy - 1), score(dx, dy + 1)),
        };
      }
    }
  }
  function motion(previous, current) {
    const shifts = [];
    for (const x of [0.21, 0.4, 0.6, 0.79])
      for (const y of [0.24, 0.5, 0.76]) {
        const shift = patchShift(previous, current, x, y);
        if (shift) shifts.push(shift);
      }
    let consensus = [];
    for (const candidate of shifts) {
      const matches = shifts.filter((v) => Math.hypot(v.x - candidate.x, v.y - candidate.y) <= 1.45);
      if (matches.length > consensus.length) consensus = matches;
    }
    if (consensus.length < Math.max(3, shifts.length * 0.45)) return null;
    const median = (axis) => {
      const values = consensus.map((p) => p[axis]).sort((a, b) => a - b);
      return (values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2;
    };
    return { x: median('x'), y: median('y') };
  }
  // Smooth the camera path within each continuous shot. Apply only its
  // high-frequency residual, expressed in the same units as a Move effect.
  function correction(path, clip, asset, project, width, height, radius, strength, autoZoom) {
    const move = factory('move');
    move.stabilised = true;
    const scale = (clip.scale ?? 100) / 100;
    const fit = (clip.fit === 'cover' ? Math.max : Math.min)(
      project.width / asset.width,
      project.height / asset.height
    );
    const sx =
      (((clip.fit === 'stretch' ? project.width : asset.width * fit) * scale) / width) * (clip.flipX ? -1 : 1);
    const sy =
      (((clip.fit === 'stretch' ? project.height : asset.height * fit) * scale) / height) * (clip.flipY ? -1 : 1);
    const angle = ((clip.rotation || 0) * Math.PI) / 180;
    const sin = Math.sin(angle),
      cos = Math.cos(angle);
    let extent = 0;
    move.keys = path.map((point, i) => {
      let x = 0,
        y = 0,
        total = 0;
      for (let j = Math.max(0, i - radius); j <= Math.min(path.length - 1, i + radius); j++) {
        if (point.shot !== path[j].shot) continue;
        const weight = radius + 1 - Math.abs(j - i);
        x += weight * (path[j].x - point.x);
        y += weight * (path[j].y - point.y);
        total += weight;
      }
      const dx = (sx * strength * x) / total,
        dy = (sy * strength * y) / total;
      const v = {
        x: round(clamp((100 * (cos * dx - sin * dy)) / project.width, -200, 200)),
        y: round(clamp((100 * (sin * dx + cos * dy)) / project.height, -200, 200)),
      };
      extent = Math.max(extent, Math.abs(v.x), Math.abs(v.y));
      return { at: point.time / clip.duration, v, ease: path[i + 1]?.shot === point.shot ? 'linear' : 'hold' };
    });
    move.keys.push({ ...clone(move.keys.at(-1)), at: 1 });
    const result = [move];
    if (autoZoom && extent > 0.01) {
      const zoom = factory('zoom');
      zoom.stabilised = true;
      const amount = Math.min(125, Math.ceil(100 / Math.max(0.8, 1 - (2 * extent) / 100)));
      for (const key of zoom.keys) key.v.scale = amount;
      result.push(zoom);
    }
    return result;
  }
  function stabilise(clip = F.clip()) {
    const project = F.p,
      asset = F.asset(clip?.assetId);
    if (!clip || asset?.type !== 'video' || asset.offline) return F.toast('Select a linked video clip.');
    if (F.trackOf(clip)?.locked) return F.toast('Unlock the video track first.');
    F.pause();
    const existing = clip.fx?.some((f) => f.stabilised);
    const body = F.dialog(
      'Stabilise clip',
      '<div class="stack">' +
        '<p>Measure horizontal and vertical shake locally. Review the correction as editable Move keyframes.</p>' +
        '<div class="form-grid"><label class="field">Samples per second<select data-hz><option>6</option><option selected>12</option><option>24</option>' +
        '<option value="' +
        project.fps +
        '">Every frame</option></select></label>' +
        '<label class="field">Smoothing window<select data-window><option value=".25">0.25 s</option><option value=".5" selected>0.5 s</option><option value="1">1 s</option></select></label></div>' +
        '<label class="field"><span>Strength · <output>85%</output></span><input data-strength type="range" min="5" max="100" value="85"></label>' +
        '<label class="row"><input type="checkbox" checked data-zoom>Zoom up to 125% to hide exposed edges</label>' +
        (existing ? '<small>The previous stabilisation on this clip will be replaced.</small>' : '') +
        '<progress class="ef-progress" value="0" max="1" hidden></progress><span role="status" class="muted"></span>' +
        '<div class="row end"><button data-cancel>Cancel</button><button class="primary" data-go>Analyse &amp; apply</button></div></div>'
    );
    const field = (id) => body.querySelector('[data-' + id + ']');
    const progress = body.querySelector('progress'),
      status = body.querySelector('[role=status]');
    field('strength').oninput = () => (body.querySelector('output').textContent = field('strength').value + '%');
    let cancelled = false;
    body.addEventListener('dispose', () => {
      cancelled = true;
    });
    field('cancel').onclick = body.close;
    field('go').onclick = async () => {
      const rate = Math.min(project.fps, Number(field('hz').value));
      const count = Math.ceil(clip.duration * rate - 0.000001);
      if (count < 3) {
        status.textContent = 'Use a longer clip or a higher sample rate.';
        return;
      }
      const radius = Math.max(1, Math.round((Number(field('window').value) * rate) / 2));
      const strength = Number(field('strength').value) / 100;
      const size = (n) => Math.max(104, 4 * Math.round((48 * n) / Math.max(asset.width, asset.height)));
      const canvas = document.createElement('canvas');
      const width = (canvas.width = size(asset.width)),
        height = (canvas.height = size(asset.height));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const path = [];
      let previous,
        frames,
        shot = 0,
        x = 0,
        y = 0;
      const lock = (on) => body.querySelectorAll('input, select, [data-go]').forEach((el) => (el.disabled = on));
      lock(true);
      progress.hidden = false;
      status.textContent = 'Preparing local video…';
      try {
        frames = await reader(asset, { width, height, fit: 'fill' });
        let lastUpdate = -Infinity;
        for (let i = 0; i < count && !cancelled; i++) {
          const time = i / rate;
          const frame = await frames.read(visualTime(clip, asset, time));
          if (cancelled) return;
          ctx.drawImage(frame, 0, 0, width, height);
          const current = pyramid(ctx.getImageData(0, 0, width, height).data, width, height);
          if (previous) {
            const shift = motion(previous, current);
            if (shift) {
              x += shift.x;
              y += shift.y;
            } else {
              shot++;
              x = 0;
              y = 0;
            }
          }
          path.push({ time, x, y, shot });
          previous = current;
          if (performance.now() - lastUpdate > 80) {
            lastUpdate = performance.now();
            progress.value = (i + 1) / count;
            status.textContent = 'Analysing sample ' + (i + 1) + ' of ' + count;
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
        }
        if (cancelled || project !== F.p || !project.clips.includes(clip)) return;
        if (shot >= count - 2)
          throw new Error('Too few frame matches. Try a higher sample rate or a more detailed scene.');
        const effects = correction(
          path,
          clip,
          asset,
          project,
          width,
          height,
          radius,
          strength,
          field('zoom').checked
        );
        clip.fx = [...effects, ...(clip.fx || []).filter((f) => !f.stabilised)];
        Object.assign(state, { clipId: clip.id, index: 0, key: 0, property: 'x' });
        body.close();
        F.commit('Stabilise clip');
        F.inspector('effects');
        F.toast('Stabilised · ' + count + ' samples' + (shot ? ' · ' + shot + ' unmatched intervals' : ''));
      } catch (error) {
        if (!cancelled) {
          lock(false);
          progress.hidden = true;
          status.textContent = error.message;
        }
      } finally {
        frames?.close();
      }
    };
  }
  F.fx = {
    paint,
    prepare,
    sourceTime,
    position,
    mount,
    tick,
    trim,
    presets,
    create,
    add,
    types,
    pixels,
    scopes,
    stabilise,
    factory,
    phase,
    interpolate,
    bounds,
    setBounds,
    overlap,
    cleanMarkers,
    pyramid,
    patchShift,
    balance,
    visualTime,
  };
})();
