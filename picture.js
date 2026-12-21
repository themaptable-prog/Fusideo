(() => {
  'use strict';
  const { fx, esc, icon } = F;
  const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(v, max));
  const rounded = (n) => Math.round(n * 1000) / 1000;
  const note = (text) => '<p class="px-note">' + esc(text) + '</p>';
  const row = (html) => '<div class="px-buttons">' + html + '</div>';
  const choices = (items, selected) =>
    Object.entries(items)
      .map(
        ([key, label]) =>
          '<option value="' +
          esc(key) +
          '" ' +
          (String(key) === String(selected) ? 'selected' : '') +
          '>' +
          esc(label) +
          '</option>'
      )
      .join('');
  const button = (action, title, glyph, primary = false) =>
    '<button type="button" class="' +
    (primary ? 'primary' : '') +
    '" data-action="' +
    esc(action) +
    '">' +
    (glyph ? icon(glyph, 15) : '') +
    esc(title) +
    '</button>';
  const field = (label, control) => '<label class="px-field">' + esc(label) + control + '</label>';
  const select = (id, label, items, value) =>
    field(label, '<select data-field="' + id + '">' + choices(items, value) + '</select>');
  const number = (id, label, value, min, max, step = 0.01) =>
    field(
      label,
      '<input type="number" data-field="' +
        id +
        '" value="' +
        rounded(value) +
        '" min="' +
        min +
        '" max="' +
        max +
        '" step="' +
        step +
        '">'
    );
  const check = (id, label, value) =>
    '<label class="px-check"><input type="checkbox" data-field="' +
    id +
    '" ' +
    (value ? 'checked' : '') +
    '>' +
    esc(label) +
    '</label>';
  const grid = (html) => '<div class="px-grid">' + html + '</div>';
  const canvas = (label, extra = '') =>
    '<canvas class="px-view ' + extra + '" aria-label="' + esc(label) + '" width="480" height="270"></canvas>';
  const colours = {
    Neutral: {},
    Amber: { warmth: 36, shadows: 8, vibrance: 9 },
    Glacier: { warmth: -33, tint: 5, highlights: 8 },
    Portrait: { warmth: 8, midtones: 16, shadows: 12, highlights: -12 },
    Punch: { shadows: -19, highlights: 12, vibrance: 45 },
    Dusk: { exposure: -0.48, warmth: -24, tint: 14, blue: 115 },
    Fade: { shadows: 32, midtones: -5, highlights: -28, vibrance: -26 },
    Chrome: { vibrance: -65, red: 94, shadows: -20, midtones: 9 },
  };
  function slider(id, label, value, min, max, step = 1) {
    const attrs =
      ' aria-label="' +
      esc(label) +
      '" data-slider="' +
      id +
      '" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" value="' +
      rounded(value) +
      '"';
    return (
      '<div class="px-field"><span>' +
      esc(label) +
      '</span><div class="px-slider"><input type="range"' +
      attrs +
      '><input type="number"' +
      attrs +
      '></div></div>'
    );
  }
  function parseCube(text, name) {
    let size = 0,
      values = [];
    for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const value = line.split('#')[0].trim();
      if (!value || /^TITLE\s/i.test(value)) continue;
      const parts = value.split(/\s+/);
      if (parts[0] === 'LUT_3D_SIZE') {
        size = Number(parts[1]);
        if (!Number.isInteger(size) || size < 2 || size > 33)
          throw Error('Use a 3D .cube file with 2 to 33 points per channel.');
        continue;
      }
      if (parts[0] === 'DOMAIN_MIN' || parts[0] === 'DOMAIN_MAX') {
        const limit = parts[0] === 'DOMAIN_MIN' ? 0 : 1;
        if (parts.length !== 4 || parts.slice(1).some((n) => Number(n) !== limit))
          throw Error('Only 0–1 input domains are supported.');
        continue;
      }
      if (!size || parts.length !== 3 || !parts.every((v) => Number.isFinite(+v)))
        throw Error('Invalid RGB table. Use a standard 3D .cube file.');
      for (const value of parts) values.push(Math.round(255 * clamp(+value)));
      if (values.length > 3 * size ** 3) throw Error('Unexpected data after the colour table.');
    }
    if (!size || values.length !== 3 * size ** 3) throw Error('Incomplete 3D colour table.');
    let binary = '';
    for (let i = 0; i < values.length; i += 4096) binary += String.fromCharCode(...values.slice(i, i + 4096));
    return { size, name, rgb: btoa(binary) };
  }
  function single(type, values) {
    const effect = fx.factory(type);
    effect.keys.forEach((key) => Object.assign(key.v, values));
    return effect;
  }
  function setAtPlayhead(effect, clip, values) {
    const t = fx.phase(effect, clip, F.t - clip.start);
    if (t == null) throw Error('Place the playhead inside the effect range.');
    let key = effect.keys.find((k) => Math.abs(k.at - t) < 1e-5);
    if (!key) {
      key = { at: t, v: { ...fx.interpolate(effect, t) }, ease: 'smooth' };
      effect.keys.splice(
        effect.keys.findIndex((k) => k.at > t),
        0,
        key
      );
    }
    Object.assign(key.v, values);
  }
  const names = (c) => F.asset(c.assetId)?.name || c.text || 'Graphic';
  function frameCopy(source, width = 640) {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = Math.max(1, Math.round((width * source.height) / Math.max(1, source.width)));
    out.getContext('2d').drawImage(source, 0, 0, out.width, out.height);
    return out;
  }
  function copySize(out, project, edge = 700) {
    const scale = edge / Math.max(project.width, project.height);
    out.width = Math.max(1, Math.round(project.width * scale));
    out.height = Math.max(1, Math.round(project.height * scale));
  }
  function assignTarget(view, key, c) {
    const target = view.querySelector('canvas');
    const point = (e) => {
      const rect = target.getBoundingClientRect();
      const x = clamp((e.clientX - rect.left) / rect.width) * 100,
        y = clamp((e.clientY - rect.top) / rect.height) * 100;
      for (const [name, value] of [
        ['cx', x],
        ['cy', y],
      ]) {
        view.querySelectorAll('[data-slider="' + name + '"]').forEach((input) => (input.value = rounded(value)));
      }
      key.cx = x;
      key.cy = y;
      c();
    };
    target.onpointerdown = (e) => {
      if (e.button !== 0) return;
      target.setPointerCapture(e.pointerId);
      target.onpointermove = point;
      target.onpointerup = target.onpointercancel = () => {
        target.onpointermove = null;
      };
      point(e);
    };
  }
  function paintTarget(c, source, parameters) {
    if (!source.width || !source.height) return;
    copySize(c, source);
    const ctx = c.getContext('2d');
    ctx.drawImage(source, 0, 0, c.width, c.height);
    const x = (c.width * parameters.cx) / 100,
      y = (c.height * parameters.cy) / 100;
    const w = (c.width * parameters.w) / 100,
      h = (c.height * parameters.h) / 100;
    ctx.beginPath();
    if (parameters.ellipse) ctx.ellipse(x, y, w / 2, h / 2, 0, 0, 2 * Math.PI);
    else ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.moveTo(x - 11, y);
    ctx.lineTo(x + 11, y);
    ctx.moveTo(x, y - 11);
    ctx.lineTo(x, y + 11);
    ctx.strokeStyle = '#050809';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#70ffcd';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Track the selected region in the rendered layer, ignoring unrelated clips and titles.
  async function trackPoint(clip, range, position, hz, active, update) {
    const project = F.p;
    const count = Math.max(2, Math.ceil((range.end - range.start) * hz) + 1);
    if (count > 3000) throw Error('Choose a shorter A/B range or fewer samples per second.');
    const surface = document.createElement('canvas');
    const scale = 384 / Math.max(project.width, project.height);
    const size = (n) => Math.max(120, 4 * Math.round((n * scale) / 4));
    const w = (surface.width = size(project.width)),
      h = (surface.height = size(project.height));
    const ctx = surface.getContext('2d', { willReadFrequently: true });
    const layer = {
      ...clip,
      hidden: false,
      opacity: 100,
      ranges: [],
      fx: clip.fx.filter((f) => f.type !== 'redaction'),
    };
    const reader = await fx.prepare({
      ...project,
      clips: [layer],
      tracks: [{ ...F.trackOf(clip), hidden: false }],
    });
    const path = [];
    let prev = null,
      x = position.cx / 100,
      y = position.cy / 100,
      weak = 0,
      lastPaint = -Infinity;
    try {
      for (let i = 0; i < count; i++) {
        if (!active()) return null;
        const at = i / (count - 1);
        const local = Math.min(clip.duration - 1e-5, range.start + at * (range.end - range.start));
        await reader.draw(surface, clip.start + local);
        if (!active()) return null;
        const next = fx.pyramid(ctx.getImageData(0, 0, w, h).data, w, h);
        let confidence = 1;
        if (prev) {
          const delta = fx.patchShift(prev, next, x, y);
          if (delta) {
            x = clamp(x + delta.x / w);
            y = clamp(y + delta.y / h);
            confidence = delta.confidence;
          } else confidence = 0;
          if (confidence < 0.78) weak++;
        }
        path.push({ at, cx: x * 100, cy: y * 100, confidence });
        prev = next;
        if (performance.now() - lastPaint > 75 || i === count - 1) {
          update(i + 1, count, weak, surface, { ...position, cx: x * 100, cy: y * 100 });
          lastPaint = performance.now();
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
    } finally {
      reader.close();
    }
    if (!path.slice(1).some((pt) => pt.confidence > 0.6))
      throw Error(
        'No reliable movement found. Try a textured point nearer the centre or more samples per second.'
      );
    return { path, weak };
  }
  function installPath(clip, data, range, options) {
    const { path } = data;
    const target = options.action;
    const effect = fx.factory(target === 'title' ? 'move' : target === 'centre' ? 'move' : 'redaction');
    Object.assign(effect, {
      anchor: 'clip',
      mode: 'inside',
      start: range.start,
      end: range.end,
      tracked: true,
      style: options.style,
      ellipse: options.ellipse,
    });
    let subject = clip;
    if (target === 'title') {
      const track = F.track('video', 'Tracked label');
      F.p.tracks.unshift(track);
      subject = {
        ...F.makeClip(null, track.id, clip.start + range.start),
        text: options.text.trim() || 'Label',
        fontSize: Math.round(F.p.height * 0.055),
        duration: range.end - range.start,
        shadow: true,
      };
      F.p.clips.push(subject);
      effect.start = 0;
      effect.end = subject.duration;
    }
    if (target === 'centre') {
      const zoom = single('zoom', { scale: options.zoom });
      Object.assign(zoom, { anchor: 'clip', mode: 'inside', start: range.start, end: range.end });
      clip.fx.push(zoom);
    }
    effect.keys = path.map((point) => {
      let v;
      if (target === 'title') v = { x: point.cx - 50, y: clamp(point.cy - options.h / 2 - 5, 5, 95) - 50 };
      else if (target === 'centre') {
        const excess = (options.zoom - 100) / 2;
        const shift = (value) => clamp(((50 - value) * options.zoom) / 100, -excess, excess);
        v = { x: shift(point.cx), y: shift(point.cy) };
      } else v = { cx: point.cx, cy: point.cy, w: options.w, h: options.h, radius: options.radius };
      return { at: point.at, ease: 'linear', v, confidence: rounded(point.confidence) };
    });
    subject.fx.push(effect);
    F.selected = new Set([subject.id]);
    F.t = clip.start + range.start;
    F.commit('Apply motion path');
  }
  const applicableRange = (clip, useAB) => {
    const start = useAB ? Math.max(0, F.a - clip.start) : 0;
    const end = useAB ? Math.min(clip.duration, F.b - clip.start) : clip.duration;
    if ((useAB && !(F.a != null && F.b > F.a)) || end <= start)
      throw Error('Set A and B across part of the selected clip.');
    return { start, end };
  };

  F.picture = (root, kind, detail = 'professional') => {
    const pro = detail === 'professional',
      simple = detail === 'simple';
    const main = root.ownerDocument.createElement('div');
    main.className = 'picture-tool';
    root.replaceChildren(main);
    const source = () => F.$('picture');
    if (kind === 'scopes') {
      main.classList.add('px-scope');
      const stop = fx.scopes(source(), main, detail);
      const forward = (e) => main.dispatchEvent(new Event(e.type));
      root.addEventListener('refresh', forward);
      root.addEventListener('tick', forward);
      const dispose = () => {
        stop();
        root.removeEventListener('refresh', forward);
        root.removeEventListener('tick', forward);
        root.removeEventListener('dispose', dispose);
      };
      root.addEventListener('dispose', dispose);
      return dispose;
    }
    const graphState = { clipId: '', index: 0, key: 0, property: '' };
    const scratch = {
      clipId: '',
      region: { cx: 50, cy: 50, w: 21, h: 30, radius: 36, ellipse: false },
      activeRegion: -1,
      reference: null,
      split: 50,
      compareMode: 'wipe',
    };
    let updateFrame = () => {},
      release = () => {},
      disposed = false,
      generation = 0;
    const titleFor = (clip) => esc(names(clip).slice(0, 80));
    const isPlayable = (clip) =>
      clip && F.trackOf(clip)?.type === 'video' && F.asset(clip.assetId)?.type !== 'audio';
    const chooseClip = (clip) => {
      if (root.dataset.clipId) {
        if (!clip) return note('The locked clip is unavailable. Open the component menu to follow the selection.');
        return (
          '<div class="px-clip">' +
          icon('lock') +
          '<button data-target-lock title="Select the locked clip">' +
          titleFor(clip) +
          '</button></div>'
        );
      }
      const clips = F.p.clips.filter((c) => isPlayable(c) || (kind === 'speed' && F.asset(c.assetId)));
      if (!clips.length) return note('Add a video, image or title to the timeline.');
      return (
        '<div class="px-clip">' +
        icon('film') +
        '<select aria-label="Target clip" data-target><option value="">Choose a clip</option>' +
        clips
          .map(
            (c) =>
              '<option ' +
              (clip === c ? 'selected' : '') +
              ' value="' +
              esc(c.id) +
              '">' +
              F.time(c.start) +
              ' · ' +
              titleFor(c) +
              '</option>'
          )
          .join('') +
        '</select></div>'
      );
    };
    const refresh = () => {
      if (disposed) return;
      const token = ++generation;
      const alive = () => !disposed && token === generation;
      release();
      release = () => {};
      updateFrame = () => {};
      fx.cleanMarkers(main);
      const scroll = main.scrollTop;
      const clip = root.dataset.clipId ? F.p.clips.find((c) => c.id === root.dataset.clipId) : F.clip(),
        asset = F.asset(clip?.assetId);
      const hasAB = F.a != null && F.b > F.a;
      if (clip?.id !== scratch.clipId) {
        scratch.clipId = clip?.id;
        scratch.activeRegion = -1;
        scratch.region = { cx: 50, cy: 50, w: 21, h: 30, radius: 36, ellipse: false };
        scratch.reference = null;
        scratch.referenceLabel = '';
        scratch.graphOpen = false;
      }
      main.innerHTML = '<div class="px-content">' + chooseClip(clip) + '<div class="px-body"></div></div>';
      const target = main.querySelector('[data-target-lock]');
      if (target)
        target.onclick = () => {
          F.pause();
          F.t = clip.start;
          F.select(clip.id);
        };
      if (!clip && root.dataset.clipId) return;
      const selector = main.querySelector('[data-target]');
      if (selector)
        selector.onchange = () => {
          const chosen = F.p.clips.find((c) => c.id === selector.value);
          if (chosen) {
            F.pause();
            F.t = chosen.start;
            F.select(chosen.id);
          }
        };
      const body = main.querySelector('.px-body');
      if (kind !== 'titles' && !(kind === 'speed' && asset) && !isPlayable(clip)) {
        body.innerHTML = note('Select a picture clip to use this tool.');
        return;
      }
      if (clip) clip.fx ||= [];
      const locked = F.trackOf(clip)?.locked;
      if (locked && !['titles', 'compare'].includes(kind)) {
        body.innerHTML = note('Unlock this track to make changes.');
        return;
      }
      const query = (q) => body.querySelector(q);
      const control = (id) => query('[data-field="' + id + '"]');
      const value = (id) => control(id)?.value;
      const numeric = (id, fallback = 0) => {
        const item = control(id);
        if (!item) return fallback;
        if (!item.value || !Number.isFinite(item.valueAsNumber))
          throw Error('Enter a number for ' + item.closest('label').textContent.trim() + '.');
        return clamp(item.valueAsNumber, +item.min, +item.max);
      };
      const actions = {};
      const panel = (html) => {
        body.innerHTML = html;
        main.scrollTop = scroll;
      };
      const useGraph = (holder, index) => {
        if (graphState.clipId !== clip.id || index != null)
          Object.assign(graphState, { clipId: clip.id, index: index ?? 0, key: 0, property: '' });
        fx.mount(holder, clip, F.p, graphState);
      };
      const graphMore = (index, expand = false) => {
        if (simple || index < 0) return;
        const details = main.ownerDocument.createElement('details');
        details.innerHTML = '<summary>Edit keyframes & timing</summary><div></div>';
        details.open = expand || !!scratch.graphOpen;
        details.ontoggle = () => {
          if (!alive()) return;
          scratch.graphOpen = details.open;
          if (details.open && !details.lastElementChild.childElementCount)
            useGraph(details.lastElementChild, index);
        };
        body.append(details);
        if (details.open) useGraph(details.lastElementChild, graphState.clipId === clip.id ? null : index);
      };
      const redrawOnInput = (handle) => {
        body.oninput = (evt) => {
          const field = evt.target;
          if (!field.dataset.slider || !Number.isFinite(field.valueAsNumber)) return;
          const key = field.dataset.slider;
          const num = clamp(field.valueAsNumber, +field.min, +field.max);
          body.querySelectorAll('[data-slider="' + key + '"]').forEach((input) => {
            if (input !== field) input.value = num;
          });
          handle(key, num);
        };
      };
      body.onclick = async (event) => {
        const action = event.target.closest('[data-action]')?.dataset.action;
        if (action && Object.hasOwn(actions, action))
          try {
            await actions[action]();
          } catch (err) {
            F.error(err);
          }
      };
      if (kind === 'curves') {
        if (simple) {
          panel(
            note('Choose a movement. To change individual keys, open Intermediate or Professional detail.') +
              '<div class="px-picks">' +
              ['move', 'zoom', 'rotate', 'dissolve', 'opacity', 'crop']
                .map((t) => button(t, fx.types[t][0], 'diamond'))
                .join('') +
              '</div>'
          );
          for (const t of ['move', 'zoom', 'rotate', 'dissolve', 'opacity', 'crop'])
            actions[t] = () => fx.add(clip, t);
        } else {
          panel('<div data-graph></div>');
          useGraph(query('[data-graph]'));
          if (!pro) main.classList.add('px-reduced');
          updateFrame = () => fx.tick();
        }
      }
      if (kind === 'colour' || kind === 'looks') {
        const existing = clip.fx.findLast((f) => f.type === 'balance' && !f.disabled);
        const effect = existing || fx.factory('balance');
        const at = fx.phase(effect, clip, F.t - clip.start);
        const current = { ...fx.interpolate(effect, at ?? 0) };
        const props = fx.types.balance[1];
        const listed = simple
          ? ['exposure', 'warmth', 'vibrance', 'mix']
          : Object.keys(props).filter((k) => pro || !['red', 'green', 'blue'].includes(k));
        const saved = F.get('picture.looks', []);
        const presets = [
          ...Object.entries(colours).map(([name, v]) => ({
            name,
            v: { ...fx.factory('balance').keys[0].v, ...v },
          })),
          ...saved,
        ];
        const tracks =
          effect.keys.length > 2 || JSON.stringify(effect.keys[0].v) !== JSON.stringify(effect.keys.at(-1).v);
        const pickers =
          '<div class="px-picks">' +
          presets
            .slice(0, simple ? 6 : presets.length)
            .map(
              ({ name }, i) =>
                '<button data-action="look' +
                i +
                '"><canvas data-look="' +
                i +
                '" width="200" height="112"></canvas>' +
                esc(name) +
                '</button>'
            )
            .join('') +
          '</div>';
        panel(
          (kind === 'looks' || !simple ? pickers : '') +
            (effect.cube
              ? note('Lookup table · ' + effect.cube.name + ' · ' + effect.cube.size + '³') +
                button('removeCube', 'Remove LUT', 'x')
              : '') +
            '<div class="px-body px-bands">' +
            listed
              .map((k) => slider(k, props[k].label, current[k], props[k].min, props[k].max, props[k].step))
              .join('') +
            '</div>' +
            (tracks ? note('Animated balance · adjustments add or update a key at the playhead.') : '') +
            row(
              button('reset', 'Reset balance', 'rotate-ccw') +
                (!simple
                  ? button('save', 'Save look', 'bookmark-plus') + button('key', 'Set key', 'diamond-plus')
                  : '') +
                (pro ? button('import', 'Import .cube', 'folder-open') : '')
            ) +
            (pro
              ? note('SDR · 0–1 RGB · 3D .cube up to 33³ · stored in the project at 8 bits per channel.')
              : '') +
            (saved.length && !simple
              ? '<details><summary>Manage saved looks</summary>' +
                row(saved.map((item, i) => button('remove' + i, item.name, 'trash-2')).join('')) +
                '</details>'
              : '')
        );
        const previewLooks = () => {
          if (!source()?.width) return;
          const sample = frameCopy(source(), 200);
          for (const c of body.querySelectorAll('[data-look]')) {
            const preset = presets[+c.dataset.look],
              ctx = c.getContext('2d');
            c.width = sample.width;
            c.height = sample.height;
            ctx.drawImage(sample, 0, 0);
            fx.balance(ctx, preset.v, preset.cube);
          }
        };
        previewLooks();
        const timer = setTimeout(previewLooks, 280);
        release = () => clearTimeout(timer);
        const apply = (values, commit = true, forceKey = false) => {
          F.pause();
          if (tracks || forceKey) setAtPlayhead(effect, clip, values);
          else effect.keys.forEach((key) => Object.assign(key.v, values));
          Object.assign(current, values);
          if (!clip.fx.includes(effect)) clip.fx.push(effect);
          if (commit) F.commit('Colour balance');
          else F.preview();
        };
        redrawOnInput((key, n) => {
          try {
            apply({ [key]: n }, false);
          } catch (e) {
            F.error(e);
          }
        });
        body.onchange = (e) => {
          if (e.target.dataset.slider) F.commit('Colour balance');
        };
        presets.forEach((preset, i) => {
          actions['look' + i] = () => {
            if (tracks && fx.phase(effect, clip, F.t - clip.start) == null)
              return F.toast('Position the playhead inside this colour effect.');
            effect.cube = preset.cube;
            apply(preset.v);
          };
        });
        saved.forEach(
          (item, i) =>
            (actions['remove' + i] = async () => {
              if (await F.confirm('Delete the saved look “' + item.name + '”?')) {
                F.set(
                  'picture.looks',
                  saved.filter((other, j) => j !== i)
                );
                refresh();
              }
            })
        );
        actions.reset = () => {
          if (existing) {
            clip.fx.splice(clip.fx.indexOf(existing), 1);
            F.commit('Remove colour balance');
          }
        };
        actions.key = () => apply(current, true, true);
        actions.save = async () => {
          const name = await F.ask('Name this colour look', 'My look');
          if (!name || !alive()) return;
          const next = saved.filter((v) => v.name !== name);
          if (saved.length !== next.length && !(await F.confirm('Replace “' + name + '”?'))) return;
          if (F.set('picture.looks', [...next, { name, v: current, cube: effect.cube }])) refresh();
        };
        actions.removeCube = () => {
          delete effect.cube;
          F.commit('Remove LUT');
        };
        actions.import = () => {
          const input = body.ownerDocument.createElement('input');
          input.type = 'file';
          input.accept = '.cube';
          input.onchange = async () => {
            try {
              const file = input.files[0];
              if (!file || !alive()) return;
              if (file.size > 6 * 1024 * 1024) throw Error('Choose a .cube file under 6 MB.');
              const cube = parseCube(await file.text(), file.name);
              if (!alive()) return;
              effect.cube = cube;
              if (!clip.fx.includes(effect)) clip.fx.push(effect);
              F.commit('Import colour table');
            } catch (e) {
              F.error(e);
            }
          };
          input.click();
        };
        if (existing) graphMore(clip.fx.indexOf(existing));
        if (tracks) {
          let last = F.t;
          updateFrame = () => {
            if (F.t === last) return;
            last = F.t;
            const phase = fx.phase(effect, clip, F.t - clip.start);
            if (phase === null) return;
            Object.assign(current, fx.interpolate(effect, phase));
            for (const input of body.querySelectorAll('[data-slider]')) {
              if (input !== input.ownerDocument.activeElement)
                input.value = rounded(current[input.dataset.slider]);
            }
          };
        }
      }
      if (kind === 'compare') {
        const modes = { wipe: 'Split view', toggle: 'Reference', current: 'Current' };
        if (!simple) Object.assign(modes, { side: 'Side by side', difference: 'Difference' });
        panel(
          canvas('Comparison') +
            select('mode', 'Compare', modes, scratch.compareMode) +
            slider('split', 'Divider %', scratch.split, 0, 100) +
            row(button('capture', 'Keep current frame', 'camera') + button('before', 'Before effects', 'layers')) +
            '<div class="px-note" data-reference></div>'
        );
        const target = query('canvas');
        const paint = () => {
          const live = source();
          if (!live?.width || !live.height) return;
          copySize(target, live);
          const ctx = target.getContext('2d');
          const ref = scratch.reference || live;
          const mode = value('mode'),
            w = target.width,
            h = target.height;
          const divider = (w * scratch.split) / 100;
          query('[data-slider]').closest('.px-field').hidden = mode !== 'wipe';
          if (mode === 'side') {
            target.height = Math.max(1, Math.floor(h / 2));
            ctx.drawImage(ref, 0, 0, w / 2, h / 2);
            ctx.drawImage(live, w / 2, 0, w / 2, h / 2);
          } else {
            ctx.drawImage(live, 0, 0, w, h);
            ctx.save();
            if (mode === 'difference') ctx.globalCompositeOperation = 'difference';
            if (mode === 'wipe') {
              ctx.beginPath();
              ctx.rect(0, 0, divider, h);
              ctx.clip();
            }
            if (mode !== 'current') ctx.drawImage(ref, 0, 0, w, h);
            ctx.restore();
            if (mode === 'wipe') {
              ctx.fillStyle = '#fff';
              ctx.fillRect(divider - 1, 0, 2, h);
            }
          }
          query('[data-reference]').textContent =
            (scratch.referenceLabel || 'Capturing reference…') + ' · Current ' + F.time(F.t);
        };
        updateFrame = paint;
        control('mode').onchange = () => {
          scratch.compareMode = value('mode');
          paint();
        };
        redrawOnInput((key, n) => {
          scratch.split = n;
          paint();
        });
        let pending = 0;
        actions.capture = () => {
          pending++;
          scratch.reference = frameCopy(source());
          scratch.referenceLabel = 'Reference ' + F.time(F.t);
          paint();
        };
        actions.before = async () => {
          const job = ++pending,
            t = F.t;
          const frames = await fx.prepare({
            ...F.p,
            clips: F.p.clips.map((c) =>
              c === clip ? { ...c, fx: c.fx.filter((f) => ['speed', 'freeze'].includes(f.type)) } : c
            ),
          });
          try {
            const ref = document.createElement('canvas');
            copySize(ref, F.p);
            await frames.draw(ref, t);
            if (!alive() || job !== pending) return;
            scratch.reference = ref;
            scratch.referenceLabel = 'Before effects · ' + F.time(t);
            paint();
          } finally {
            frames.close();
          }
        };
        paint();
        if (!scratch.reference)
          actions.before().catch((e) => {
            if (alive()) {
              scratch.referenceLabel = 'Reference unavailable';
              paint();
              F.error(e);
            }
          });
      }
      if (kind === 'masks' || kind === 'privacy' || kind === 'tracker') {
        const tracking = kind === 'tracker';
        const regions = clip.fx.map((f, i) => [i, f]).filter(([, f]) => f.type === 'redaction');
        const active = regions.find(([i]) => i === scratch.activeRegion)?.[1];
        const region = scratch.region;
        if (active && !tracking) {
          const t = fx.phase(active, clip, F.t - clip.start) ?? 0;
          Object.assign(region, fx.interpolate(active, t), {
            style: active.style || 'mosaic',
            ellipse: !!active.ellipse,
          });
        }
        const style = region.style || 'mosaic';
        const options = Object.fromEntries(
          regions.map(([i, f]) => [i, (f.tracked ? 'Tracked ' : '') + (f.style || 'Mosaic') + ' · ' + (i + 1)])
        );
        const ready = tracking && asset?.type === 'video' && !asset.offline;
        if (tracking && !ready) {
          panel(note('Select a linked video to track a point.'));
          return;
        }
        const motionTargets = {
          privacy: 'Follow with privacy region',
          title: 'Attach a title',
          centre: 'Centre with zoom',
        };
        const regionActions = tracking
          ? button('run', 'Track point', 'scan', true) + button('cancel', 'Stop', 'square')
          : button('apply', active ? 'Set position key' : 'Add privacy region', 'plus', true) +
            (active ? button('remove', 'Remove region', 'trash-2') : '');
        panel(
          (!tracking && regions.length
            ? select('region', 'Region', { '-1': 'New region', ...options }, active ? scratch.activeRegion : -1)
            : '') +
            canvas('Position marker', 'px-point') +
            note(
              tracking
                ? 'Select a textured point at the start of the clip or A/B range. Tracking follows only this layer.'
                : 'Tap or drag to position the region. Apply it to the selected layer.'
            ) +
            row(button('start', 'Show first frame', 'skip-back')) +
            (tracking ? select('action', 'Follow subject', motionTargets, 'privacy') : '') +
            '<div data-style>' +
            select('style', 'Cover with', { mosaic: 'Mosaic', blur: 'Soft blur', cover: 'Solid black' }, style) +
            '</div>' +
            (tracking
              ? '<div data-text hidden>' +
                field('Title', '<input data-field="text" value="Label">') +
                '</div><div data-zoom hidden>' +
                number('zoom', 'Tracking zoom %', 140, 101, 300, 1) +
                '</div>'
              : '') +
            '<div class="px-body px-bands">' +
            slider('w', 'Width %', region.w, 1, 160, 0.1) +
            slider('h', 'Height %', region.h, 1, 160, 0.1) +
            (simple ? '' : slider('radius', 'Block or blur size', region.radius, 1, 240)) +
            (!pro
              ? ''
              : slider('cx', 'Centre X %', region.cx, 0, 100, 0.1) +
                slider('cy', 'Centre Y %', region.cy, 0, 100, 0.1)) +
            '</div>' +
            check('ellipse', 'Oval region', region.ellipse) +
            (!active || tracking ? check('ab', 'Use A/B range', hasAB) : '') +
            (tracking && !simple ? number('hz', 'Samples per second', Math.min(10, F.p.fps), 1, F.p.fps, 1) : '') +
            row(regionActions) +
            (tracking
              ? '<div class="px-progress" hidden><progress max="1"></progress><span class="px-note" role="status"></span></div><div class="px-body" data-review></div>'
              : '') +
            (kind === 'masks'
              ? '<hr>' +
                note(
                  'Cut out the rest of the layer with a mask. Use the keyframe editor to invert or feather it.'
                ) +
                row(
                  button('rect', 'Rectangle', 'square') +
                    button('mask', 'Ellipse', 'circle') +
                    button('gradient', 'Gradient', 'blend') +
                    button('key', 'Green key', 'pipette') +
                    button('sampleKey', 'Key crosshair colour', 'pipette')
                )
              : '') +
            (kind === 'privacy'
              ? '<hr>' +
                row(
                  button('quiet', 'Mute A/B', 'volume-x') + button('location', 'Clear project location', 'map-pin')
                ) +
                note(
                  'Check every sensitive interval after trimming and review the exported file. Locations embedded in the originals stay on those files.'
                )
              : '')
        );
        const marker = query('canvas');
        let busy = false;
        let last = F.t;
        let previewPath;
        const repaint = () => {
          if (!busy) paintTarget(marker, source(), region);
        };
        updateFrame = () => {
          if (busy) return;
          if (F.t !== last) {
            last = F.t;
            if (active && !tracking) {
              const t = fx.phase(active, clip, F.t - clip.start);
              if (t !== null) Object.assign(region, fx.interpolate(active, t));
            }
            if (tracking && previewPath) {
              const { path, start, end } = previewPath;
              const index = Math.round(clamp((F.t - clip.start - start) / (end - start)) * (path.length - 1));
              previewPath.index = index;
              const key = path[index];
              for (const el of body.querySelectorAll('[data-slider="inspectPath"]')) el.value = index;
              region.cx = key.cx;
              region.cy = key.cy;
            }
            for (const input of body.querySelectorAll('[data-slider]')) {
              if (input !== input.ownerDocument.activeElement && Object.hasOwn(region, input.dataset.slider))
                input.value = rounded(region[input.dataset.slider]);
            }
          }
          repaint();
        };
        repaint();
        assignTarget(body, region, repaint);
        redrawOnInput((key, val) => {
          region[key] = val;
          repaint();
        });
        control('ellipse').onchange = () => {
          region.ellipse = control('ellipse').checked;
          repaint();
        };
        control('style').onchange = () => {
          region.style = value('style');
        };
        if (control('region'))
          control('region').onchange = () => {
            scratch.activeRegion = +value('region');
            refresh();
          };
        const range = () => applicableRange(clip, control('ab')?.checked);
        actions.start = () => {
          F.pause();
          F.seek(clip.start + range().start);
        };
        actions.quiet = () => {
          if (!asset?.hasAudio) return F.toast('Select a video with sound.');
          (clip.ranges ||= []).push({ ...applicableRange(clip, true), mute: true });
          F.commit('Mute private audio');
        };
        actions.location = () => {
          let count = 0;
          for (const key of Object.keys(F.p.metadata || {})) {
            if (/location|latitude|longitude|geotag|gps|©xyz/i.test(key)) {
              delete F.p.metadata[key];
              count++;
            }
          }
          if (!count) return F.toast('No project location fields found.');
          F.commit('Remove project location');
        };
        actions.remove = () => {
          clip.fx.splice(scratch.activeRegion, 1);
          scratch.activeRegion = -1;
          F.commit('Remove privacy region');
        };
        for (const type of ['mask', 'rect', 'gradient', 'key'])
          actions[type] = () => {
            const { cx, cy, w, h } = region;
            const effect = single(type, type === 'key' ? {} : type === 'gradient' ? { cx, cy } : { cx, cy, w, h });
            const { start, end } = range();
            Object.assign(effect, { start, end, mode: 'inside', anchor: 'clip' });
            clip.fx.push(effect);
            F.commit('Add ' + fx.types[type][0]);
          };
        actions.sampleKey = () => {
          const sourceFrame = source();
          const x = Math.floor(clamp((sourceFrame.width * region.cx) / 100, 0, sourceFrame.width - 1));
          const y = Math.floor(clamp((sourceFrame.height * region.cy) / 100, 0, sourceFrame.height - 1));
          const [red, green, blue] = sourceFrame.getContext('2d').getImageData(x, y, 1, 1).data;
          const effect = single('key', { red, green, blue, tolerance: 45, feather: 30 });
          Object.assign(effect, range(), { anchor: 'clip', mode: 'inside' });
          clip.fx.push(effect);
          F.commit('Key sampled colour');
        };
        actions.apply = () => {
          const { w, h, cx, cy, radius } = region;
          const values = { w, h, cx, cy, radius };
          let item = active;
          if (item) setAtPlayhead(item, clip, values);
          else {
            const { start, end } = range();
            item = single('redaction', values);
            Object.assign(item, { start, end, anchor: 'clip', mode: 'inside' });
            scratch.activeRegion = clip.fx.length;
            clip.fx.push(item);
            if (F.t < clip.start + start || F.t >= clip.start + end) F.t = clip.start + start;
          }
          Object.assign(item, { style: value('style'), ellipse: region.ellipse });
          F.commit('Apply privacy region');
        };
        if (!tracking)
          graphMore(
            active
              ? clip.fx.indexOf(active)
              : clip.fx.findLastIndex((f) => ['key', 'mask', 'rect', 'gradient'].includes(f.type))
          );
        if (tracking) {
          const cancel = query('[data-action="cancel"]');
          cancel.hidden = true;
          let cancelled = false;
          actions.cancel = () => {
            cancelled = true;
          };
          control('action').onchange = () => {
            query('[data-text]').hidden = value('action') !== 'title';
            query('[data-zoom]').hidden = value('action') !== 'centre';
            query('[data-style]').hidden = value('action') !== 'privacy';
          };
          actions.run = async () => {
            if (busy) return;
            previewPath = null;
            const bounds = range(),
              hz = numeric('hz', Math.min(8, F.p.fps));
            const opts = {
              ...region,
              action: value('action'),
              text: value('text'),
              zoom: numeric('zoom', 140),
              style: value('style'),
            };
            const report = query('[role="status"]'),
              progress = query('progress'),
              review = query('[data-review]');
            const lock = (flag) => {
              busy = flag;
              for (const item of body.querySelectorAll('input,select,button'))
                if (item !== cancel) item.disabled = flag;
              cancel.hidden = !flag;
              marker.style.pointerEvents = flag ? 'none' : '';
            };
            F.pause();
            review.textContent = '';
            cancelled = false;
            lock(true);
            progress.parentElement.hidden = false;
            progress.value = 0;
            report.textContent = 'Opening source…';
            try {
              const data = await trackPoint(
                clip,
                bounds,
                opts,
                hz,
                () => alive() && !cancelled,
                (done, total, weak, frame, point) => {
                  progress.value = done / total;
                  report.textContent = done + ' of ' + total + ' samples · ' + weak + ' uncertain';
                  paintTarget(marker, frame, point);
                }
              );
              if (!alive() || cancelled || !data) {
                report.textContent = 'Tracking stopped.';
                return;
              }
              report.textContent =
                data.path.length + ' keys · ' + data.weak + ' uncertain. Check the path before export.';
              previewPath = { ...bounds, path: data.path, index: 0 };
              const weak = data.path.filter((pt) => pt.confidence < 0.78);
              const buttons = weak.slice(0, 8).map((pt, i) => {
                const t = clip.start + bounds.start + pt.at * (bounds.end - bounds.start);
                actions['review' + i] = () => F.seek(t);
                return button('review' + i, F.time(t), 'flag');
              });
              review.innerHTML =
                row(
                  button('path', 'Apply tracked path', 'check', true) +
                    button('correct', 'Correct sample', 'locate-fixed')
                ) +
                note('Scrub to a sample and drag its crosshair. Correct sample saves that point in this path.') +
                slider('inspectPath', 'Review sample', 0, 0, data.path.length - 1, 1) +
                row(buttons.join(''));
              review.oninput = (event) => {
                event.stopPropagation();
                const field = event.target;
                const index = clamp(Math.round(field.valueAsNumber), 0, data.path.length - 1);
                if (!Number.isFinite(index)) return;
                for (const el of review.querySelectorAll('input')) el.value = index;
                const sample = data.path[index];
                last = -1;
                F.pause();
                F.seek(
                  clip.start +
                    Math.min(clip.duration - 0.00001, bounds.start + sample.at * (bounds.end - bounds.start))
                );
                report.textContent =
                  'Sample ' +
                  (index + 1) +
                  ' of ' +
                  data.path.length +
                  ' · Match ' +
                  Math.round(sample.confidence * 100) +
                  '%';
              };
              last = -1;
              F.seek(clip.start + bounds.start);
              actions.correct = () => {
                const point = data.path[previewPath.index];
                point.cx = region.cx;
                point.cy = region.cy;
                point.confidence = 1;
                report.textContent = 'Adjusted sample ' + (previewPath.index + 1) + ' of ' + data.path.length;
              };
              actions.path = () => {
                const edited = {
                  ...opts,
                  ...region,
                  action: value('action'),
                  text: value('text'),
                  style: value('style'),
                  zoom: numeric('zoom', 140),
                };
                if (alive() && !F.trackOf(clip)?.locked) installPath(clip, data, bounds, edited);
              };
            } catch (err) {
              report.textContent = err.message;
            } finally {
              lock(false);
              if (alive()) updateFrame();
            }
          };
        }
      }
      if (kind === 'speed') {
        if (!asset || asset.type === 'image') {
          panel(note('Select a video or sound clip to adjust playback speed.'));
          return;
        }
        const ramp = clip.fx.findLast((f) => f.type === 'speed');
        const speed = (rate) => {
          const old = clip.duration;
          const duration = (old * clip.speed) / rate;
          if (duration < 1 / F.p.fps) throw Error('Choose a slower speed for a clip this short.');
          const factor = duration / old;
          clip.duration = duration;
          clip.speed = rate;
          for (const region of clip.ranges || []) {
            region.start *= factor;
            region.end *= factor;
          }
          for (const effect of clip.fx) {
            if (effect.anchor === 'clip') {
              effect.start *= factor;
              effect.end *= factor;
            }
          }
          for (const keys of Object.values(clip.audio?.keys || {})) {
            if (Array.isArray(keys)) for (const key of keys) key.t *= factor;
          }
          if (F.t >= clip.start && F.t < clip.start + old) F.t = clip.start + (F.t - clip.start) * factor;
          F.commit('Change playback speed');
        };
        const rates = simple ? [0.5, 1, 2] : [0.25, 0.5, 1, 1.5, 2, 4];
        panel(
          '<strong>' +
            rounded(clip.speed) +
            '× · ' +
            F.time(clip.duration) +
            '</strong>' +
            row(rates.map((r, i) => button('rate' + i, r + '×', null, r === clip.speed)).join('')) +
            (simple
              ? ''
              : number('speed', 'Playback speed ×', clip.speed, 0.1, 8, 0.05) +
                button('apply', 'Set speed', 'gauge')) +
            row(
              button('reverse', clip.reverse ? 'Play forward' : 'Reverse', 'repeat') +
                (asset.type === 'video' ? button('freeze', 'Hold this frame', 'snowflake') : '')
            ) +
            (!simple && asset.hasAudio ? check('pitch', 'Keep audio pitch', clip.audio?.preservePitch) : '') +
            (!simple
              ? '<hr>' +
                select(
                  'ramp',
                  'Speed within selection',
                  {
                    accelerate: 'Accelerate',
                    decelerate: 'Slow down',
                    fast: 'Fast in the middle',
                    slow: 'Slow in the middle',
                  },
                  'accelerate'
                ) +
                (pro
                  ? grid(
                      number('low', 'Low weight', 0.5, 0.05, 8, 0.05) +
                        number('high', 'High weight', 2, 0.05, 8, 0.05)
                    )
                  : '') +
                check('ab', 'Use A/B range', hasAB) +
                row(
                  button('add', 'Add speed ramp', 'plus') +
                    (ramp ? button('remove', 'Remove last ramp', 'trash-2') : '')
                ) +
                note(
                  'Weights vary speed within this interval while keeping the endpoints aligned. Constant speed changes the clip length in place.'
                )
              : '') +
            (pro
              ? '<canvas class="px-view" data-plot-speed aria-label="Source seconds by timeline position"></canvas><span class="px-note" data-time></span>'
              : '')
        );
        rates.forEach((n, i) => (actions['rate' + i] = () => speed(n)));
        actions.apply = () => speed(numeric('speed'));
        actions.reverse = () => {
          clip.reverse = !clip.reverse;
          F.commit('Reverse');
        };
        actions.freeze = () => fx.add(clip, 'freeze');
        if (control('pitch'))
          control('pitch').onchange = () => {
            (clip.audio ||= {}).preservePitch = control('pitch').checked;
            F.commit('Preserve pitch');
          };
        actions.remove = () => {
          clip.fx.splice(clip.fx.indexOf(ramp), 1);
          F.commit('Remove speed ramp');
        };
        actions.add = () => {
          const low = numeric('low', 0.5),
            high = numeric('high', 2);
          const steps = {
            accelerate: [low, high],
            decelerate: [high, low],
            fast: [low, high, low],
            slow: [high, low, high],
          }[value('ramp')];
          const effect = fx.factory('speed');
          Object.assign(effect, applicableRange(clip, control('ab').checked), { anchor: 'clip' });
          effect.keys = steps.map((factor, i) => ({ at: i / (steps.length - 1), v: { factor }, ease: 'smooth' }));
          clip.fx.push(effect);
          F.commit('Add speed ramp');
        };
        if (pro) {
          const curve = query('[data-plot-speed]'),
            ctx = curve.getContext('2d');
          curve.width = 560;
          curve.height = 160;
          ctx.fillStyle = '#10161a';
          ctx.fillRect(0, 0, 560, 160);
          ctx.strokeStyle = '#2b3b46';
          ctx.lineWidth = 1;
          for (let i = 1; i < 8; i++) {
            ctx.beginPath();
            ctx.moveTo(i * 70, 0);
            ctx.lineTo(i * 70, 160);
            ctx.stroke();
          }
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#63eaca';
          ctx.beginPath();
          for (let i = 0; i <= 560; i++) {
            const t = fx.sourceTime(clip, asset, (clip.duration * i) / 560);
            ctx.lineTo(i, 150 - (140 * (t - clip.in)) / (clip.speed * clip.duration));
          }
          ctx.stroke();
          updateFrame = () => {
            const local = clamp(F.t - clip.start, 0, clip.duration);
            query('[data-time]').textContent =
              'Clip ' + F.time(local) + ' · Source ' + F.time(fx.sourceTime(clip, asset, local));
          };
          updateFrame();
          curve.onclick = (e) => {
            const r = curve.getBoundingClientRect();
            F.seek(clip.start + clip.duration * clamp((e.clientX - r.left) / r.width));
          };
        }
        if (ramp && isPlayable(clip)) graphMore(clip.fx.indexOf(ramp));
      }
      if (kind === 'transitions') {
        const types = ['dissolve', 'slide', 'wipe', 'iris'];
        const last = clip.fx.findLast((f) => types.includes(f.type));
        panel(
          '<div class="px-picks">' +
            types
              .map((t, i) => button(t, fx.types[t][0], ['blend', 'move-right', 'panel-right', 'aperture'][i]))
              .join('') +
            '</div>' +
            select('end', 'Apply at', { enter: 'Beginning', exit: 'End' }, 'enter') +
            number('span', 'Duration · seconds', Math.min(clip.duration, 0.75), 1 / F.p.fps, clip.duration, 0.01) +
            (!simple
              ? select(
                  'ease',
                  'Progression',
                  {
                    smooth: 'Smooth',
                    linear: 'Linear',
                    'ease in': 'Ease in',
                    'ease out': 'Ease out',
                    sine: 'Sine',
                  },
                  'smooth'
                )
              : '') +
            (pro
              ? select(
                  'direction',
                  'Slide direction',
                  { left: 'From left', right: 'From right', up: 'From top', down: 'From bottom' },
                  'left'
                )
              : '') +
            (last
              ? '<hr><strong>' +
                fx.types[last.type][0] +
                ' · latest transition</strong>' +
                row(button('loop', 'Loop transition', 'repeat') + button('remove', 'Remove', 'trash-2')) +
                button('overlap', 'Overlap previous clip…', 'blend') +
                note(
                  'Overlap moves this clip onto the previous one. If both have sound, you can crossfade them too.'
                )
              : '')
        );
        for (const type of types)
          actions[type] = () => {
            const span = numeric('span'),
              exit = value('end') === 'exit';
            const effect = fx.factory(type);
            effect.anchor = 'clip';
            effect.start = exit ? clip.duration - span : 0;
            effect.end = effect.start + span;
            if (type === 'slide') {
              const direction = value('direction') || 'left';
              effect.keys[0].v = {
                left: { x: -100, y: 0 },
                right: { x: 100, y: 0 },
                up: { x: 0, y: -100 },
                down: { x: 0, y: 100 },
              }[direction];
            }
            if (exit) {
              effect.variant = 'Exit';
              const [first, second] = effect.keys;
              [first.v, second.v] = [second.v, first.v];
            }
            effect.keys[0].ease = value('ease') || 'smooth';
            clip.fx.push(effect);
            F.t = clip.start + effect.start + span / 2;
            F.commit('Add transition');
          };
        if (last) {
          actions.loop = () => {
            const [a, b] = fx.bounds(last, clip);
            const start = Math.max(0, clip.start + a - 0.25),
              end = Math.min(F.duration(), clip.start + b + 0.25);
            if (end <= start) throw Error('This transition is outside the project.');
            F.pause();
            F.a = start;
            F.b = end;
            F.t = start;
            F.loop = true;
            F.repeatCount = 0;
            F.refresh();
            return F.play();
          };
          actions.remove = () => {
            clip.fx.splice(clip.fx.indexOf(last), 1);
            F.commit('Remove transition');
          };
          actions.overlap = () => fx.overlap(clip, last, F.p);
          graphMore(clip.fx.indexOf(last));
        }
      }
      if (kind === 'reframe') {
        if (!asset?.width) {
          panel(note('Choose a video or picture layer.'));
          return;
        }
        const formats = {
          landscape: [1920, 1080],
          portrait: [1080, 1920],
          square: [1080, 1080],
          social: [1080, 1350],
          cinema: [1920, 804],
        };
        const labels = {
          landscape: 'Landscape',
          portrait: 'Portrait',
          square: 'Square',
          social: '4 × 5',
          cinema: 'Cinema',
        };
        const p = F.p;
        panel(
          '<strong>Project frame · ' +
            p.width +
            ' × ' +
            p.height +
            '</strong>' +
            '<div class="px-picks">' +
            Object.keys(formats)
              .slice(0, simple ? 3 : 5)
              .map((id) => button(id, labels[id], id === 'portrait' ? 'smartphone' : 'rectangle-horizontal'))
              .join('') +
            '</div>' +
            note(
              'Changing the frame resizes the whole project. Positions and title sizes scale with the project.'
            ) +
            '<hr><strong>Selected layer</strong>' +
            row(
              button('fit', 'Fit', 'minimize') +
                button('fill', 'Fill', 'maximize') +
                button('reset', 'Centre', 'locate-fixed')
            ) +
            (!simple
              ? slider('scale', 'Size %', clip.scale ?? 100, 1, 800, 0.1) +
                slider('x', 'Position X', clip.x ?? 0, -p.width, p.width, 1) +
                slider('y', 'Position Y', clip.y ?? 0, -p.height, p.height, 1)
              : '') +
            (pro
              ? row(
                  button('pan', 'Pan to playhead', 'diamond-plus') + button('stable', 'Stabilise…', 'scan-line')
                ) +
                note(
                  'Pan to playhead keys the layer’s offset from centre. Use the tracker for subject-following zoom.'
                )
              : '')
        );
        for (const [id, [w, h]] of Object.entries(formats)) {
          actions[id] = () => {
            const sx = w / p.width,
              sy = h / p.height;
            for (const c of p.clips) {
              if (c.x) c.x *= sx;
              if (c.y) c.y *= sy;
              if (c.fontSize) c.fontSize = Math.max(1, Math.round(c.fontSize * sy));
            }
            p.width = w;
            p.height = h;
            F.commit('Reframe project');
          };
        }
        for (const [action, fit] of [
          ['fit', 'contain'],
          ['fill', 'cover'],
        ])
          actions[action] = () => {
            Object.assign(clip, { fit, scale: 100, x: 0, y: 0 });
            F.commit('Fit layer');
          };
        actions.reset = () => {
          clip.x = clip.y = 0;
          F.commit('Centre layer');
        };
        redrawOnInput((key, n) => {
          clip[key] = n;
          F.preview();
        });
        body.onchange = (e) => {
          if (e.target.dataset.slider) F.commit('Move layer');
        };
        actions.stable = () => fx.stabilise(clip);
        actions.pan = () => {
          const effect = fx.factory('move');
          const { x = 0, y = 0 } = clip;
          const t = clamp((F.t - clip.start) / clip.duration, 0.001, 1);
          effect.end = t;
          effect.keys[1].v = { x: (100 * x) / p.width, y: (100 * y) / p.height };
          clip.x = clip.y = 0;
          clip.fx.push(effect);
          F.commit('Pan to playhead');
        };
      }
      if (kind === 'titles') {
        const edit = clip && !clip.assetId && clip.text != null && !clip.strokes?.length && !locked;
        const fonts = ['Inter', 'sans-serif', 'serif', 'monospace', 'Georgia', 'Verdana', 'Impact'];
        const p = F.p;
        panel(
          field(
            'Title text',
            '<textarea data-field="text" placeholder="A title for this moment">' +
              esc(edit ? clip.text : '') +
              '</textarea>'
          ) +
            select(
              'template',
              'Style',
              {
                centre: 'Centred title',
                lower: 'Lower third',
                subtitle: 'Subtitle',
                credits: 'Rolling credits',
                label: 'Corner label',
              },
              'centre'
            ) +
            (simple
              ? ''
              : grid(
                  number('duration', 'Seconds', edit ? clip.duration : 4, 1 / p.fps, 86400, 0.01) +
                    number(
                      'size',
                      'Font size',
                      edit ? clip.fontSize || 76 : Math.round(0.072 * p.height),
                      6,
                      2048,
                      1
                    )
                ) +
                select(
                  'font',
                  'Typeface',
                  Object.fromEntries(fonts.map((font) => [font, font])),
                  edit ? clip.fontFamily : 'Inter'
                )) +
            grid(
              field(
                'Colour',
                '<input type="color" data-field="color" value="' +
                  esc(edit && /^#[0-9a-f]{6}$/i.test(clip.color) ? clip.color : '#ffffff') +
                  '">'
              ) +
                (pro
                  ? field(
                      'Background',
                      '<input type="color" data-field="bg" value="' +
                        esc(edit && /^#[0-9a-f]{6}/i.test(clip.textBg) ? clip.textBg.slice(0, 7) : '#101a22') +
                        '">'
                    )
                  : '')
            ) +
            (!simple
              ? row(
                  check('bold', 'Bold', edit ? clip.bold !== false : true) +
                    check('shadow', 'Shadow', edit ? clip.shadow : true) +
                    check('plate', 'Back plate', edit ? !!clip.textBg : false)
                )
              : '') +
            (pro
              ? select(
                  'animation',
                  'Entrance',
                  { none: 'None', fade: 'Fade in', grow: 'Zoom in', slide: 'Slide in' },
                  'none'
                )
              : '') +
            row(
              button('add', 'Add title', 'plus', !edit) +
                (edit ? button('edit', 'Update text & style', 'check', true) : '')
            ) +
            (pro && edit
              ? note(
                  'Updating preserves the existing position and motion. The template and entrance apply to new titles.'
                )
              : '')
        );
        const title = (update) => {
          const text = value('text').trim();
          if (!text) return F.toast('Enter some text first.');
          const template = value('template'),
            low = template === 'lower' || template === 'subtitle';
          const size = numeric('size', update ? clip.fontSize || 76 : Math.round(p.height * (low ? 0.05 : 0.085)));
          const style = {
            text,
            fontSize: size,
            duration: numeric('duration', update ? clip.duration : 4),
            color: value('color'),
          };
          if (!simple)
            Object.assign(style, {
              fontFamily: value('font'),
              shadow: control('shadow').checked,
              bold: control('bold').checked,
              textBg: control('plate').checked ? (value('bg') || '#101a22') + 'c0' : '',
            });
          if (update) {
            Object.assign(clip, style);
            F.commit('Update title');
            return;
          }
          let track = p.tracks.find((t) => t.type === 'video' && !t.locked && !t.hidden);
          if (
            !track ||
            p.clips.some(
              (c) => c.trackId === track.id && c.start < F.t + style.duration && c.start + c.duration > F.t
            )
          ) {
            track = F.track('video', 'Titles');
            p.tracks.unshift(track);
          }
          const item = { ...F.makeClip(null, track.id, F.t), bold: true, shadow: true, ...style };
          const corner = template === 'label';
          item.y = low ? p.height * 0.335 : corner ? -p.height * 0.38 : 0;
          item.x = corner || template === 'lower' ? -p.width * 0.24 : 0;
          if (simple && (low || corner)) item.textBg = '#101a22c0';
          if (template === 'credits') {
            const effect = fx.factory('move');
            const margin = 55 + (61 * item.fontSize * text.split('\n').length) / p.height;
            effect.keys = [
              { at: 0, ease: 'linear', v: { x: 0, y: Math.min(200, margin) } },
              { at: 1, ease: 'linear', v: { x: 0, y: -Math.min(200, margin) } },
            ];
            item.fx.push(effect);
          }
          const animation = value('animation');
          if (animation && animation !== 'none') {
            const effect = fx.factory({ fade: 'dissolve', grow: 'zoom', slide: 'slide' }[animation]);
            if (animation === 'grow') {
              effect.keys[0].v.scale = 60;
              effect.keys[1].v.scale = 100;
            }
            effect.end = Math.min(0.4, 0.7 / item.duration);
            item.fx.push(effect);
          }
          p.clips.push(item);
          F.selected = new Set([item.id]);
          F.commit('Add title');
        };
        actions.add = () => title(false);
        actions.edit = () => title(true);
      }
    };
    const tick = () => {
      if (main.isConnected && main.clientWidth) updateFrame();
    };
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      release();
      fx.cleanMarkers(main);
      root.removeEventListener('refresh', refresh);
      root.removeEventListener('tick', tick);
      root.removeEventListener('dispose', dispose);
    };
    root.addEventListener('refresh', refresh);
    root.addEventListener('tick', tick);
    root.addEventListener('dispose', dispose);
    refresh();
    return dispose;
  };
})();
