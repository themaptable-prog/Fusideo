(function () {
  'use strict';
  const base = window.F;
  function make(root, options = {}) {
    const F = root ? Object.create(base) : base;
    const { icon, esc } = base;
    const $ = root
      ? (id) => root.querySelector('[data-ref="' + id + '"]') || root.querySelector('#' + id) || base.$(id)
      : base.$;
    if (root) {
      F.clip = () => (options.clipId ? base.p.clips.find((c) => c.id === options.clipId) : base.clip());
      Object.defineProperty(F, 'selected', {
        get: () => base.selected,
        set: (value) => {
          base.selected = value;
        },
      });
      Object.defineProperty(F, 't', {
        get: () => base.t,
        set: (value) => {
          base.t = value;
        },
      });
      F.layout = Object.create(base.layout);
      F.layout.list = options.view === 'list';
    }

    const tabs = [
      ['video', 'Video', 'video'],
      ['audio', 'Audio', 'volume-2'],
      ['effects', 'Effects', 'sparkles'],
    ];
    let tab = 'video',
      lastId,
      previous;
    const states = {};
    const effectState = { clipId: '', index: 0, key: 0, property: '' };
    F.inspector = (name) => {
      tab = name || tab;
      const clip = F.clip(),
        p = F.p,
        el = $('inspect');
      const audio = F.trackOf(clip)?.type === 'audio',
        basic = (el.closest('[data-detail]')?.dataset.detail || F.layout.detail) === 'simple';
      if (lastId !== clip?.id) {
        tab = audio ? 'audio' : 'video';
        lastId = clip?.id;
      }
      if (basic) tab = audio ? 'audio' : 'video';
      if (options.tab) tab = options.tab;
      const signature = lastId + tab;
      const y = signature === previous ? el.scrollTop : 0;
      previous = signature;
      $('tabs').innerHTML = tabs
        .map(
          ([id, title, i]) =>
            `<button data-page="${id}" class="${id === tab ? 'current' : ''}">${icon(audio && id === 'video' ? 'clock' : i, 15)}${audio && id === 'video' ? 'Timing' : title}</button>`
        )
        .join('');
      $('tabs').onclick = (e) => {
        const k = e.target.closest('[data-page]')?.dataset.page;
        if (k) F.inspector(k);
      };
      $('clipMenu').disabled = !clip;
      el.oninput = el.onchange = el.onclick = null;
      if (!clip) {
        el.innerHTML = `<div class="section stack"><p class="muted">Select a timeline clip to edit its settings.</p><button data-do="settings">Project settings</button></div>`;
        return;
      }
      if (F.trackOf(clip)?.locked) {
        el.innerHTML = `<div class="section stack"><span class="row">${icon('lock')}Track locked</span><button id="unlock">Unlock track</button></div>`;
        $('unlock').onclick = () => {
          F.trackOf(clip).locked = false;
          F.commit();
        };
        return;
      }
      if (tab === 'effects' && !audio) F.fx.mount(el, clip, p, root ? effectState : undefined);
      else if (tab === 'audio' && !basic) F.sound.mount(el, clip, p);
      else if (audio && tab === 'effects')
        el.innerHTML = `<div class="section stack"><p class="muted">This clip is on an audio track.</p><button data-do="audioTab">Edit audio</button></div>`;
      else visual(el, clip, basic, audio);
      el.scrollTop = y;
    };
    F.applyFx = (key) => {
      const c = F.clip();
      if (!c || F.trackOf(c)?.type !== 'video' || F.trackOf(c)?.locked)
        return F.toast('Select an unlocked visual clip');
      F.fx.add(c, key);
      F.inspector('effects');
      F.mobile('inspector');
    };
    const resets = {
      Transform: ['x', 'y', 'scale', 'rotation', 'fit', 'flipX', 'flipY'],
      Compositing: ['opacity', 'blend'],
      Crop: ['crop'],
    };
    function visual(el, c, basic, audio) {
      const a = F.asset(c.assetId);
      const still = !a || a.type === 'image';
      const num = (k, n = 0, s = '', min = -50000, max = 50000, step = 0.1) =>
        `<label class="numeric"><span>${s}</span><input aria-label="${k}" data-prop="${k}" type="number" value="${+(n ?? 0).toFixed(4)}" min="${min}" max="${max}" step="${step}"></label>`;
      const slider = (k, val, min, max, s = '%', step = 0.1) =>
        `<div class="row slider"><input aria-label="Adjust ${k}" data-prop="${k}" value="${val}" min="${min}" max="${max}" step="${step}" type="range" style="--v:${((val - min) / (max - min)) * 100}%">${num(k, val, s, min, max, step)}</div>`;
      const choice = (key, values, current) =>
        `<select aria-label="${key}" data-prop="${key}">${Object.entries(values)
          .map(([k, label]) => `<option value="${k}" ${k === current ? 'selected' : ''}>${label}</option>`)
          .join('')}</select>`;
      const row = (title, content, fx) =>
        `<div class="attr"><label>${title}</label>${content}${fx && !basic ? `<button class="ghost icon" data-effect="${fx}" title="Animate ${title.toLowerCase()}">${icon('diamond', 13)}</button>` : '<span></span>'}</div>`;
      const toggle = (k, label) =>
        `<label class="row"><input data-prop="${k}" type="checkbox" ${c[k] ? 'checked' : ''}>${label}</label>`;
      const section = (key, content, open = true) =>
        `<details class="vi" data-key="${key}" ${(states[key] ?? open) ? 'open' : ''}><summary>${icon('chevron-down', 15)}<span class="grow">${key}</span>${resets[key] ? `<button class="ghost icon" title="Reset ${key}" data-reset="${key}">${icon('rotate-ccw', 14)}</button>` : ''}</summary><div class="stack">${content}</div></details>`;
      const title = !a
        ? section(
            'Text',
            `<textarea data-prop="text" aria-label="Text">${esc(c.text)}</textarea>` +
              row(
                'Font',
                choice(
                  'fontFamily',
                  { Inter: 'Inter', Georgia: 'Georgia', Arial: 'Arial', 'Courier New': 'Courier New' },
                  c.fontFamily
                )
              ) +
              row('Size', num('fontSize', c.fontSize || 76, '', 1, 3000)) +
              row(
                'Colour',
                `<div class="row"><input aria-label="Colour" type="color" data-prop="color" value="${esc(c.color || '#ffffff')}">${toggle('bold', 'Bold')}</div>`
              ) +
              row('Align', choice('align', { center: 'Centre', left: 'Left', right: 'Right' }, c.align)) +
              `<div class="row wrap">${toggle('shadow', 'Shadow')}${toggle('textBg', 'Background')}${toggle('caption', 'Caption')}</div>`
          )
        : '';
      const transform = section(
        'Transform',
        row('Position', `<div class="row">${num('x', c.x, 'X')}${num('y', c.y, 'Y')}</div>`, 'move') +
          row('Scale', slider('scale', c.scale ?? 100, 1, 300), 'zoom') +
          row('Rotation', slider('rotation', c.rotation || 0, -180, 180, '°'), 'rotate') +
          row(
            'Flip',
            `<div class="row"><button class="ghost ${c.flipX ? 'chosen' : ''}" title="Flip horizontally" data-toggle="flipX">${icon('flip-horizontal-2')}</button><button class="ghost ${c.flipY ? 'chosen' : ''}" title="Flip vertically" data-toggle="flipY">${icon('flip-vertical-2')}</button><button class="ghost" data-turn title="Rotate 90°">${icon('rotate-cw')}</button></div>`
          ) +
          (a
            ? row(
                'Fit',
                choice('fit', { contain: 'Fit to frame', cover: 'Fill frame', stretch: 'Stretch' }, c.fit)
              )
            : '')
      );
      const comp = section(
        'Compositing',
        row('Opacity', slider('opacity', c.opacity ?? 100, 0, 100), 'opacity') +
          row(
            'Blend',
            choice(
              'blend',
              {
                'source-over': 'Normal',
                multiply: 'Multiply',
                screen: 'Screen',
                overlay: 'Overlay',
                darken: 'Darken',
                lighten: 'Lighten',
                'soft-light': 'Soft light',
                'hard-light': 'Hard light',
                difference: 'Difference',
                lighter: 'Add',
              },
              c.blend
            )
          )
      );
      const crop = section(
        'Crop',
        ['left', 'right', 'top', 'bottom']
          .map((k) => row(k[0].toUpperCase() + k.slice(1), slider('crop.' + k, c.crop?.[k] || 0, 0, 100), 'crop'))
          .join(''),
        false
      );
      const timing = section(
        'Timing',
        row('Start', num('start', c.start, 's', 0, 864000, 0.001)) +
          (still ? '' : row('In point', num('in', c.in, 's', 0, a.duration, 0.001))) +
          row('Length', num('duration', c.duration, 's', 1 / F.p.fps, 864000, 0.001)) +
          (still
            ? ''
            : row('Speed', slider('speed', c.speed, 0.1, 8, '×', 0.05), audio ? '' : 'speed') +
              toggle('reverse', 'Reverse playback')) +
          `<div class="row wrap"><button data-do="repeat">${icon('repeat', 14)}Repeat</button><button data-do="trimAB">Trim to A/B</button></div>`,
        basic || audio
      );
      const toggles = section(
        'Picture & sound',
        `<div class="row wrap">${audio ? '' : toggle('hidden', 'Hide picture')}${a?.hasAudio ? toggle('muted', 'Mute audio') : ''}</div>` +
          `<div class="row wrap">${audio ? '' : '<button data-do="hideRange">Hide A/B</button>'}${a?.hasAudio ? '<button data-do="muteRange">Mute A/B</button>' : ''}</div>` +
          (c.ranges || [])
            .map(
              (r, i) =>
                `<button data-delrange="${i}">${r.mute ? 'Muted' : 'Hidden'} ${r.start.toFixed(2)}–${r.end.toFixed(2)}s ${icon('x')}</button>`
            )
            .join('') +
          (!audio && a?.hasAudio ? '<button data-do="detach">Separate sound</button>' : ''),
        basic || audio
      );
      const levels =
        a?.hasAudio && basic
          ? section(
              'Audio',
              row('Gain', slider('audio.gain', c.audio?.gain ?? 0, -60, 12, 'dB')) +
                row('Pan', slider('audio.pan', c.audio?.pan ?? 0, -100, 100, ''))
            )
          : '';
      el.innerHTML =
        title +
        (basic ? timing + levels : '') +
        (audio ? '' : transform + crop + (basic ? '' : comp)) +
        (!basic ? timing : '') +
        toggles;
      el.querySelectorAll('details').forEach(
        (d) =>
          (d.ontoggle = () => {
            if (d.isConnected) states[d.dataset.key] = d.open;
          })
      );
      el.onclick = (e) => {
        const button = e.target.closest('button');
        if (!button) return;
        const d = button.dataset;
        if (d.reset) {
          e.preventDefault();
          resets[d.reset].forEach((k) => delete c[k]);
          F.commit();
        }
        if (d.effect) F.applyFx(d.effect);
        if (d.toggle) {
          c[d.toggle] = !c[d.toggle];
          F.commit();
        }
        if (d.turn != null) {
          c.rotation = (((c.rotation || 0) + 630) % 360) - 180;
          F.commit();
        }
        if (d.delrange != null) {
          c.ranges.splice(+d.delrange, 1);
          F.commit();
        }
      };
      const oldSpeed = c.speed,
        oldLength = c.duration;
      el.oninput = (e) => {
        const input = e.target,
          k = input.dataset.prop;
        if (!k) return;
        let v = input.value;
        if (input.type === 'number' || input.type === 'range') {
          if (!Number.isFinite(input.valueAsNumber)) return;
          v = Math.min(+input.max, Math.max(+input.min, Number(v)));
          if (k === 'speed') c.duration = (oldLength * oldSpeed) / v;
          if (!still && k === 'duration') v = Math.min(v, (a.duration - c.in) / c.speed);
          if (k === 'in') {
            v = Math.min(v, Math.max(0, a.duration - c.speed / F.p.fps));
            c.duration = Math.min(oldLength, (a.duration - v) / c.speed);
          }
          el.querySelectorAll(`[data-prop="${k}"]`).forEach((o) => {
            if (o !== input) o.value = v;
            if (o.type === 'range') o.style.setProperty('--v', ((v - o.min) / (o.max - o.min)) * 100 + '%');
          });
        }
        if (input.type === 'checkbox') v = k === 'textBg' ? (input.checked ? '#000000a0' : '') : input.checked;
        if (k.includes('.')) {
          const [obj, prop] = k.split('.');
          c[obj] ??= {};
          c[obj][prop] = v;
        } else c[k] = v;
        F.preview();
      };
      el.onchange = (e) => {
        if (e.target.dataset.prop) F.commit();
      };
    }
    function ab(c) {
      if (F.a == null || F.b == null || F.b <= F.a) {
        F.rangeDialog();
        return;
      }
      const start = Math.max(0, F.a - c.start),
        end = Math.min(c.duration, F.b - c.start);
      if (end <= start) return F.toast('The A/B range misses this clip');
      return { start, end };
    }
    F.applyRange = (mode) => {
      const c = F.editable()[0];
      if (!c) return F.toast('Select an unlocked clip');
      const r = ab(c);
      if (!r) return;
      if (mode === 'trim') F.trimClip(c, r.start, r.end - c.duration);
      else c.ranges.push({ ...r, [mode]: true });
      F.commit();
    };
    F.detach = () => {
      const c = F.editable()[0];
      if (!c || F.trackOf(c).type === 'audio' || !F.asset(c.assetId)?.hasAudio)
        return F.toast('Select a video with an audio stream');
      const track = F.track('audio', 'Detached audio');
      const audio = {
        ...F.clone(c),
        id: F.id(),
        trackId: track.id,
        muted: false,
        hidden: true,
        detachedFrom: c.id,
      };
      F.p.tracks.push(track);
      F.p.clips.push(audio);
      c.muted = true;
      F.selected = new Set([audio.id]);
      F.commit('Detach audio');
    };
    F.relinkAudio = () => {
      const c = F.editable()[0],
        base = F.p.clips.find((other) => other.id === c?.detachedFrom);
      if (!base || F.trackOf(base).locked) return F.toast('Select detached audio with an unlocked source clip');
      base.muted = false;
      base.audio = c.audio;
      base.audioStream = c.audioStream;
      F.p.clips.splice(F.p.clips.indexOf(c), 1);
      F.selected = new Set([base.id]);
      F.commit();
    };
    return F;
  }
  make();
  base.makeInspector = make;
})();
