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

    let mode = 'media',
      query = '',
      folder = '';
    const bins = [
      ['media', 'Media', 'folder-closed'],
      ['audio', 'Audio', 'audio-lines'],
      ['titles', 'Text', 'type'],
      ['effects', 'Effects', 'sparkles'],
      ['fades', 'Fades', 'blend'],
      ['captions', 'Captions', 'captions'],
      ['tools', 'Tools', 'wrench'],
    ];
    const fxIcons = {
      balance: 'sliders-horizontal',
      redaction: 'square-dashed',
      lut: 'palette',
      zoom: 'zoom-in',
      rotate: 'rotate-cw',
      move: 'move',
      crop: 'crop',
      mask: 'circle-dashed',
      gradient: 'blend',
      rect: 'square-dashed',
      opacity: 'droplet',
      speed: 'gauge',
      freeze: 'snowflake',
      grade: 'sliders-horizontal',
      blur: 'droplets',
      mono: 'contrast',
      sepia: 'sunset',
      key: 'pipette',
      dissolve: 'blend',
      wipe: 'panel-right',
      slide: 'move-right',
      iris: 'aperture',
    };
    const duration = (s) =>
      `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const symbol = (a) => (a.type === 'video' ? 'film' : a.type === 'audio' ? 'audio-lines' : 'image');
    const card = (
      a
    ) => `<div class="asset ${F.clip()?.assetId === a.id ? 'selected' : ''}" draggable="true" data-asset="${esc(a.id)}" title="${esc(a.path || a.name)}">
    <div class="asset-image" role="button" tabindex="0" aria-label="Preview ${esc(a.name)}">${a.offline ? 'Relink' : a.type === 'audio' ? '<canvas width="338" height="188"></canvas>' : a.thumb ? `<img draggable="false" src="${esc(a.thumb)}" alt="">` : icon(symbol(a), 24)}
    ${a.type !== 'image' && !a.offline ? `<span>${duration(a.duration)}</span>` : ''}</div>
    <div class="asset-name">${icon(symbol(a), 13)}<span>${esc(a.name)}</span></div>
    <button class="icon asset-add" title="Add to timeline">${icon('plus', 15)}</button></div>`;
    function waveform(canvas, a, index) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = index % 2 ? '#392932' : '#123637';
      ctx.fillRect(0, 0, 338, 188);
      ctx.fillStyle = index % 2 ? '#fba6aa' : '#65dec3';
      for (let i = 0; i < 160; i++) {
        const value = a.peaks?.[Math.floor((i * a.peaks.length) / 160)] || 0.01;
        const h = 3 + value * 120;
        ctx.fillRect(i * 2 + 9, 94 - h / 2, 1.5, h);
      }
    }
    const button = (key, name, id) => `<button data-do="${key}">${icon(id)}${esc(name)}</button>`;
    const titleBtn = (name, variant) => `<button data-title="${variant}">${icon('type')}${name}</button>`;
    function render() {
      const list = $('binList'),
        scroll = list.scrollTop;
      let html = '';
      const dirNames = new Set();
      for (const a of F.assets.values()) {
        if (a.temporary) continue;
        const parts = (a.path || '').split('/').slice(0, -1);
        for (let n = 1; n <= parts.length; n++) dirNames.add(parts.slice(0, n).join('/') + '/');
      }
      if (folder && !dirNames.has(folder)) folder = '';
      if (['audio', 'media'].includes(mode) && dirNames.size)
        html +=
          '<select id="chooseSource" aria-label="Source folder" style="width:100%;margin-bottom:12px"><option value="">All folders</option>' +
          [...dirNames]
            .sort()
            .map((p) => `<option ${folder === p ? 'selected' : ''} value="${esc(p)}">${esc(p)}</option>`)
            .join('') +
          '</select>';
      const files = [...F.assets.values()].filter(
        (a) =>
          !a.temporary &&
          (mode !== 'audio' || a.hasAudio || a.type === 'audio') &&
          (!folder || a.path?.startsWith(folder)) &&
          (!query || `${a.path || ''} ${a.name}`.toLowerCase().includes(query.toLowerCase()))
      );
      if (mode === 'media' || mode === 'audio') {
        if (mode === 'audio')
          html += `<div class="stack" style="margin-bottom:12px">${button('record', 'Record voiceover', 'mic')}${button('mixer', 'Open mixer', 'sliders-vertical')}</div>`;
        html += files.length
          ? `<div class="assets${F.layout.list ? ' list' : ''}">${files.map(card).join('')}</div>`
          : `<div class="stack">${query ? 'No matching media' : `<p class="muted">Drop local files here or import a folder.</p>${button('folder', 'Add folder', 'folder-plus')}`}</div>`;
      } else if (mode === 'titles') {
        html =
          titleBtn('Title', 'title') +
          titleBtn('Subtitle', 'subtitle') +
          titleBtn('Lower third', 'lower') +
          titleBtn('End credits', 'credits');
      } else if (mode === 'captions') {
        html =
          titleBtn('New caption', 'caption') +
          button('import', 'Import SRT or VTT', 'file-up') +
          button('captions', 'Export captions', 'download') +
          F.p.clips
            .filter((c) => c.caption)
            .map((c) => `<button data-nav="${esc(c.id)}">${duration(c.start)} · ${esc(c.text)}</button>`)
            .join('');
      } else if (mode === 'effects' || mode === 'fades') {
        const fades = ['dissolve', 'wipe', 'slide', 'iris'];
        html = Object.entries(F.fx.types)
          .filter(([k]) => fades.includes(k) === (mode === 'fades'))
          .map(([k, [label]]) => `<button data-fx="${k}">${icon(fxIcons[k] || 'sparkles')}${label}</button>`)
          .join('');
      } else
        html =
          button('poster', 'Thumbnail studio', 'image') +
          button('flows', 'Workflows', 'workflow') +
          button('fromClip', 'Workflow from clip', 'copy-plus') +
          button('meta', 'Metadata', 'tags') +
          button('sync', 'Sync by waveform', 'audio-lines') +
          button('scopes', 'Video scopes', 'chart-no-axes-combined') +
          button('proxy', 'Preview proxies', 'layers') +
          button('layout', 'Workspace', 'panels-top-left') +
          button('about', 'Help & shortcuts', 'circle-help');
      list.innerHTML = mode === 'media' || mode === 'audio' ? html : `<div class="stack">${html}</div>`;
      if ($('binList').querySelector('#chooseSource'))
        $('chooseSource').onchange = (e) => {
          folder = e.target.value;
          render();
        };
      list.querySelectorAll('[data-asset]').forEach((card) => {
        const a = F.asset(card.dataset.asset);
        card.ondragstart = (e) => {
          e.dataTransfer.setData('text/plain', a.id);
          e.dataTransfer.setData('application/x-fusideo', a.id);
        };
        card.onclick = (e) => {
          if (a.offline) return F.relink();
          if (e.target.closest('.asset-add')) F.add(a.id);
          else previewAsset(a);
        };
        card.onkeydown = (e) => {
          if (e.key === 'Enter' && e.target.matches('.asset-image')) card.click();
        };
        card.oncontextmenu = (e) => {
          e.preventDefault();
          F.menu(card, [
            ['play', 'Preview source', () => previewAsset(a)],
            ['plus', 'Add at playhead', () => F.add(a.id, undefined, F.t)],
            [
              'trash-2',
              'Remove from library',
              () => {
                if (F.p.clips.some((c) => c.assetId === a.id))
                  return F.toast('Remove the timeline clips that use this file first');
                if (a.url) URL.revokeObjectURL(a.url);
                if (a.proxyUrl) URL.revokeObjectURL(a.proxyUrl);
                F.assets.delete(a.id);
                F.resetHistory();
                F.autosave();
                F.refresh();
              },
            ],
          ]);
        };
      });
      list
        .querySelectorAll('canvas')
        .forEach((canvas, i) => waveform(canvas, F.asset(canvas.closest('.asset').dataset.asset), i));
      list.scrollTop = scroll;
    }
    function previewAsset(a) {
      if (a.offline) return F.relink();
      F.pause();
      const element = a.type === 'image' ? 'img' : a.type;
      const body = F.dialog(
        a.name,
        `<div class="stack"><${element} class="assetPreview" controls playsinline src="${esc(a.url)}"></${element}>
      <div class="muted">${a.width ? `${a.width} × ${a.height} · ` : ''}${a.type === 'image' ? 'Still image' : F.time(a.duration)} · ${(a.file.size / 1048576).toFixed(2)} MB</div>
      <div class="row wrap">${a.type !== 'image' ? '<button data-in>Mark in</button><button data-out>Mark out</button>' : ''}<span class="grow" id="sourceTime"></span></div>
      <div class="row end"><button data-at>At playhead</button><button data-add class="primary">Add to timeline</button></div></div>`
      );
      const media = body.querySelector('.assetPreview');
      let start = 0,
        end = a.duration;
      const update = () => ($('sourceTime').textContent = F.time(start) + ' – ' + F.time(end));
      if (a.type !== 'image') {
        body.querySelector('[data-in]').onclick = () => {
          start = media.currentTime;
          update();
        };
        body.querySelector('[data-out]').onclick = () => {
          end = media.currentTime;
          update();
        };
        body.addEventListener('dispose', () => media.pause());
        update();
      }
      function put(at) {
        if (end <= start) return F.toast('Mark out must follow mark in');
        const c = F.add(a.id, undefined, at);
        if (!c) return;
        if (start || end !== a.duration) {
          c.in = start;
          c.duration = end - start;
          F.commit();
        }
        body.close();
      }
      body.querySelector('[data-add]').onclick = () => put();
      body.querySelector('[data-at]').onclick = () => put(F.t);
    }
    const addText = async (kind) => {
      const caption = kind === 'caption',
        lower = kind === 'lower' || caption;
      const text = await F.ask(
        caption ? 'Caption' : 'Text',
        { caption: 'Caption', title: 'Title', subtitle: 'Subtitle', lower: 'Name', credits: 'Credits' }[kind]
      );
      if (!text) return;
      const track = F.p.tracks.find((t) => t.type === 'video' && !t.locked) || F.addTrack('video');
      const c = {
        ...F.makeClip(null, track.id, F.t),
        text,
        caption,
        bold: kind !== 'subtitle',
        shadow: true,
        textBg: lower ? '#000000aa' : '',
        fontSize: Math.round(F.p.height * (kind === 'title' ? 0.095 : 0.052)),
        y: lower ? F.p.height * 0.33 : 0,
        x: kind === 'lower' ? -F.p.width * 0.28 : 0,
      };
      if (kind === 'credits') {
        const roll = F.fx.create('move', c);
        roll.keys = [
          { at: 0, v: { x: 0, y: 60 }, ease: 'linear' },
          { at: 1, v: { x: 0, y: -60 }, ease: 'linear' },
        ];
        c.fx.push(roll);
      }
      F.p.clips.push(c);
      F.selected = new Set([c.id]);
      F.commit();
      F.inspector('video');
      F.mobile('inspector');
    };
    F.bin = (next) => {
      if (next !== mode) {
        query = '';
        folder = '';
      }
      mode = next || mode;
      const selected = bins.find(([k]) => k === mode);
      $('binName').textContent = mode === 'fades' ? 'Transitions' : selected[1];
      $('rail').innerHTML = bins
        .map(
          ([k, label, i]) =>
            `<button class="ghost ${mode === k ? 'current' : ''}" data-bin="${k}" title="${label}">${icon(i, 19)}${label}</button>`
        )
        .join('');
      $('rail').onclick = (e) => {
        const k = e.target.closest('[data-bin]')?.dataset.bin;
        if (k) F.bin(k);
      };
      const media = ['media', 'audio'].includes(mode);
      $('libraryHead').querySelector('.joined').hidden = !media;
      $('binTools').innerHTML = media
        ? `<div class="row"><div class="search">${icon('search', 15)}<input type="search" value="${esc(query)}" aria-label="Search media" placeholder="Search media"></div><button id="binView" class="ghost icon" title="Switch list or grid">${icon(F.layout.list ? 'layout-grid' : 'list', 18)}</button></div>`
        : '';
      if (media) {
        $('binTools').querySelector('input').oninput = (e) => {
          query = e.target.value;
          render();
        };
        $('binView').onclick = () => {
          F.layout.list = !F.layout.list;
          if (!root) F.set('layout', F.layout);
          else options.view = F.layout.list ? 'list' : 'cards';
          F.bin(mode);
        };
      }
      $('binList').onclick = (e) => {
        const d = e.target.closest('button')?.dataset;
        if (d?.title) addText(d.title);
        if (d?.fx) F.applyFx(d.fx);
        if (d?.nav) {
          F.select(d.nav);
          F.seek(F.clip().start);
        }
      };
      render();
    };
    F.refreshBin = render;
    return F;
  }
  make();
  base.makeLibrary = make;
})();
