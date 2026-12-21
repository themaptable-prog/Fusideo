(() => {
  'use strict';
  const F = window.F;
  const esc = (value) => F.esc(String(value ?? ''));
  const clone = (value) => structuredClone(value);
  const stem = (name) => name.replace(/\.[^.]+$/, '');
  const extension = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');
  const types = {
    edit: 'Edit & convert',
    mix: 'Pair audio',
    poster: 'Thumbnail',
    organise: 'Files & tags',
    check: 'Quality check',
  };
  const outputs = {
    pass: 'Pass to next stage',
    mp4: 'MP4 video',
    webm: 'WebM video',
    wav: 'WAV audio',
    mp3: 'MP3 audio',
    m4a: 'M4A audio',
    copy: 'Copy file',
    tags: 'Rewrite embedded tags',
    move: 'Move file',
  };
  const kinds = { any: 'All files', video: 'Video', audio: 'Audio', image: 'Images' };
  const operations = { edit: 'mp4', mix: 'pass', poster: 'pass', organise: 'copy', check: 'pass' };
  const media = () => [...F.assets.values()].filter((a) => !a.temporary);
  const recipes = () => F.get('workflowLibrary', []);
  const cleanPart = (value) =>
    String(value)
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .trim()
      .replace(/[. ]+$/, '')
      .replace(/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i, '_$1$2')
      .slice(0, 210);
  const folderOf = (value) =>
    String(value || '')
      .split(/[/\\]/)
      .map(cleanPart)
      .filter(Boolean)
      .join('/');
  const pathOf = (folder, name) => (folder ? folder + '/' + name : name);
  const keyOf = (a) => a.path || a.name;
  const label = (a) => keyOf(a) + (a.duration > 0 ? ' · ' + (+a.duration).toFixed(1) + 's' : '');
  const options = (obj, value) =>
    Object.entries(obj)
      .map(
        ([id, text]) =>
          `<option value="${esc(id)}" ${String(value) === id ? 'selected' : ''}>${esc(text)}</option>`
      )
      .join('');
  const dictionary = (list) => Object.fromEntries(list.map((v) => [v, v]));
  const button = (act, text, icon = '', cls = '', attrs = '') =>
    `<button type="button" data-act="${act}" class="${cls}" ${attrs}>${icon ? F.icon(icon) : ''}${esc(text)}</button>`;
  const tool = (act, icon, title) =>
    button(act, '', icon, 'icon', `title="${esc(title)}" aria-label="${esc(title)}"`);
  const head = (title, more = '') => `<div class="fw-row"><h4 class="grow">${esc(title)}</h4>${more}</div>`;
  const grid = (html) => `<div class="fw-fields">${html}</div>`;
  const row = (html) => `<div class="fw-row">${html}</div>`;
  const note = (text) => `<p>${esc(text)}</p>`;
  const divider = '<div class="fw-divider"></div>';
  const checked = (v) => (v ? 'checked' : '');
  const str = (n, d = 2) => Number(n.toFixed(d)).toString();
  const stage = (type = 'edit') => ({
    name: types[type],
    type,
    output: operations[type],
    when: 'any',
    source: 'current',
    rules: [],
    pattern: '{name}',
    folder: '{folder}',
    sidecar: false,
    trim: 0,
    tail: 0,
    speed: 1,
    reverse: false,
    mute: false,
    normalize: false,
    preset: '',
    fit: 'contain',
    match: 'stem',
    sound: '',
    mapping: '',
    mix: 'replace',
    gain: 0,
    offset: 0,
    length: 'trim',
    thumbMode: 'percent',
    value: 50,
    template: '',
    image: '',
    title: '',
    jpeg: true,
    embed: false,
    coverVideo: false,
    min: 0,
    max: 0,
    requireAudio: false,
    limit: 0,
    resolution: 'source',
    fps: 0,
    mbps: 6,
    channels: 2,
    pause: false,
    checkPeak: false,
    checkSilent: false,
  });
  let editor, job, lastJob;
  const mounts = new Set();
  let page = 'builder';
  let setupPending = false;
  const running = () => !!(job?.running || setupPending);
  const visible = () => [...mounts].filter((host) => host.isConnected);
  const view = () => visible().find((host) => host.dataset.fdKind === 'workflows');
  const draft = () => ({
    recipe: { name: 'New workflow', id: '', stages: [stage()] },
    index: -1,
    matches: {},
    selected: new Set([...F.selected].map((id) => F.p.clips.find((c) => c.id === id)?.assetId).filter(Boolean)),
    filter: 'any',
    policy: 'continue',
    destination: null,
    collision: 'suffix',
    report: true,
    recovery: true,
  });
  const starters = {
    'quick:video': {
      name: 'Video for sharing',
      steps: [{ type: 'edit', output: 'mp4', resolution: 'hd', mbps: 3 }],
    },
    'quick:sound': { name: 'Extract MP3 audio', steps: [{ type: 'edit', output: 'mp3' }] },
    'quick:thumb': { name: 'Choose cover images', steps: [{ type: 'poster', thumbMode: 'auto', jpeg: true }] },
    'quick:copy': {
      name: 'Make numbered copies',
      steps: [{ type: 'organise', output: 'copy', pattern: '{sequence:03}_{name}', folder: 'Copies' }],
    },
    'quick:pair': {
      name: 'Pair audio and convert',
      steps: [
        { type: 'mix', match: 'stem' },
        { type: 'edit', output: 'mp4' },
      ],
    },
  };
  const starterOptions = Object.fromEntries(Object.entries(starters).map(([id, value]) => [id, value.name]));
  function treatment(clip) {
    const excluded = [
      'id',
      'assetId',
      'trackId',
      'text',
      'start',
      'in',
      'duration',
      'speed',
      'reverse',
      'muted',
      'hidden',
    ];
    const s = stage();
    s.treatment = clone(Object.fromEntries(Object.entries(clip).filter(([k]) => !excluded.includes(k))));
    s.name = 'Clip treatment';
    s.speed = clip.speed || 1;
    s.mute = !!clip.muted;
    s.reverse = !!clip.reverse;
    s.fit = clip.fit || 'contain';
    s.trim = clip.in || 0;
    const asset = F.asset(clip.assetId);
    s.tail = asset?.duration ? Math.max(0, asset.duration - s.trim - clip.duration * s.speed) : 0;
    if (asset?.type === 'audio') s.output = 'wav';
    return s;
  }
  function open(clip) {
    F.pause();
    if (clip && running()) return F.toast('Finish this run before capturing another clip.');
    if (!editor || (clip && !job?.running)) editor = draft();
    if (clip && !job?.running) {
      job = null;
      editor.recipe = { name: 'Clip treatment', id: '', stages: [treatment(clip)] };
      editor.index = 0;
      editor.selected = new Set([clip.assetId].filter(Boolean));
    }
    for (const id of editor.selected) if (!F.asset(id)) editor.selected.delete(id);
    const active = visible().find((host) => host.closest('dialog') && host.dataset.fdKind === 'workflows');
    if (clip) page = 'builder';
    if (!active && (!clip || !view()?.getClientRects().length)) {
      const modal = F.dialog('Workflows', '', { wide: true });
      const dispose = mount(modal, 'workflows', 'professional', true);
      modal.addEventListener('dispose', dispose);
    }
    renderAll(true);
  }
  const stages = () => editor.recipe.stages;
  const current = () => stages()[editor.index];
  const selected = () => [...editor.selected].map((id) => F.asset(id)).filter(Boolean);
  function build(keep = false) {
    page = 'builder';
    renderAll(keep);
  }
  function drawBuilder(el, keep) {
    const scroll = keep ? el.querySelector('.fw-body')?.scrollTop : 0;
    const navScroll = el.querySelector('.fw-nav')?.scrollTop;
    const r = editor.recipe;
    const saved = recipes();
    if (el.dataset.fdDetail === 'simple' && !el.expanded) {
      el.innerHTML =
        '<label class="field">Choose a workflow<select data-mode="load">' +
        options(
          {
            '': r.id ? 'New workflow' : r.name,
            ...starterOptions,
            ...Object.fromEntries(saved.map((w) => [w.id, w.name])),
          },
          r.id
        ) +
        '</select></label>' +
        row(
          note(
            r.name +
              ' · ' +
              stages()
                .map((s) => s.name)
                .join(' → ')
          ) + button('expandEditor', 'Edit stages', 'settings-2')
        ) +
        '<div class="fw-body fw-easy">' +
        sources() +
        '</div>' +
        '<div class="fw-foot">' +
        button('zip', 'Use ZIP', 'archive') +
        button('destination', editor.destination?.name || 'Choose folder', 'folder') +
        button('review', 'Review batch', 'list-checks', 'primary') +
        '</div>';
      if (scroll) el.querySelector('.fw-body').scrollTop = scroll;
      return;
    }
    const nav = stages()
      .map(
        (s, i) =>
          `<button data-act="select" data-index="${i}" class="${i === editor.index ? 'fw-current' : ''}"><b>${i + 1}</b><span><strong>${esc(s.name)}</strong><small>${esc(outputs[s.output])}</small></span></button>`
      )
      .join('');
    el.innerHTML = `<div class="fw-head">
      <select aria-label="Load workflow" data-mode="load">${options({ '': r.id ? 'New workflow' : r.name, ...starterOptions, ...Object.fromEntries(saved.map((w) => [w.id, w.name])) }, r.id)}</select>
      <input aria-label="Workflow name" data-mode="name" value="${esc(r.name)}" maxlength="90">
      ${button('save', 'Save', 'save') + tool('copyRecipe', 'copy-plus', 'Save a copy') + tool('new', 'file-plus', 'Start new') + tool('trash', 'trash-2', 'Delete saved workflow') + tool('import', 'folder-open', 'Import workflow JSON') + tool('export', 'download', 'Export workflow JSON')}
    </div>
    <div class="fw-grid">
      <div class="fw-nav"><button data-act="sources" class="${editor.index < 0 ? 'fw-current' : ''}">${F.icon('files')}<span><strong>Source files</strong><small>${editor.selected.size} selected</small></span></button>${nav}
        ${button('append', 'Add stage', 'plus') + button('insert', 'Insert workflow', 'workflow')}
      </div>
      <div class="fw-body">${current() ? stageEditor(current()) : sources()}</div>
    </div>
    <div class="fw-foot">
      ${button('destination', editor.destination?.name || 'Choose folder', 'folder')}
      ${editor.destination ? tool('zip', 'archive', 'Switch to ZIP') : '<span class="fw-detail">ZIP download</span>'}
      <span class="fw-spacer"></span>
      ${lastJob ? button('results', 'Last run', 'history') : F.get('workflowRecovery', null) ? button('recover', 'Recover run', 'history') : ''}
      ${button('review', 'Review batch', 'list-checks', 'primary')}
    </div>`;
    if (scroll) el.querySelector('.fw-body').scrollTop = scroll;
    if (navScroll) el.querySelector('.fw-nav').scrollTop = navScroll;
  }
  function sources() {
    const available = media().filter((a) => editor.filter === 'any' || a.type === editor.filter);
    return (
      head(
        'Media library',
        button('all', 'Select visible') + button('none', 'Clear') + button('files', 'Import', 'plus')
      ) +
      row(`<select data-mode="filter" aria-label="Filter library">${options(kinds, editor.filter)}</select>`) +
      (available.length
        ? available
            .map(
              (
                a
              ) => `<label class="fw-item"><input type="checkbox" data-source="${esc(a.id)}" ${checked(editor.selected.has(a.id))}>
        ${a.thumb ? `<img src="${esc(a.thumb)}" alt="">` : F.icon(a.type === 'audio' ? 'audio-lines' : 'film', 24)}
        <span><span class="fw-name" title="${esc(keyOf(a))}">${esc(keyOf(a))}</span><small>${esc(a.type)} · ${str(a.duration || 0)}s</small></span>
        <small>${a.file ? str(a.file.size / 1e6) + ' MB' : ''}</small></label>`
            )
            .join('')
        : note('Import local files or select a different media type.')) +
      note('Select the files to process. Soundtracks and artwork can come from any item in the library.')
    );
  }
  function stageEditor(s) {
    const select = (key, title, opts) =>
      `<label class="field">${esc(title)}<select data-key="${key}">${options(opts, s[key])}</select></label>`;
    const field = (key, title, attrs = '') =>
      `<label class="field">${esc(title)}<input data-key="${key}" value="${esc(s[key])}" ${attrs}></label>`;
    const num = (key, title, min, max, step = 1) =>
      field(key, title, `type="number" min="${min}" max="${max}" step="${step}"`);
    const check = (key, title) =>
      `<label class="fw-check"><input type="checkbox" data-key="${key}" ${checked(s[key])}>${title}</label>`;
    const assets = (filter) => ({
      '': 'Select media',
      ...Object.fromEntries(
        media()
          .filter(filter)
          .map((a) => [keyOf(a), label(a)])
      ),
    });
    let body = head(
      'Stage ' + (editor.index + 1),
      tool('up', 'chevron-up', 'Move earlier') +
        tool('down', 'chevron-down', 'Move later') +
        tool('clone', 'copy', 'Duplicate stage') +
        tool('remove', 'trash-2', 'Remove stage')
    );
    body += grid(
      field('name', 'Stage name') + select('type', 'Operation', types) + select('when', 'Apply to', kinds)
    );
    if (editor.index > 0)
      body += select('source', 'Input', {
        current: 'Previous stage result',
        original: 'Start again from original',
      });
    if (s.type === 'edit') {
      if (s.treatment)
        body += row(
          `<div class="grow fw-ok">Clip styling, effects & audio settings included</div>${button('clearTreatment', 'Remove')}`
        );
      else if (F.clip()?.assetId) body += row(button('treatment', 'Copy selected clip settings', 'copy'));
      body +=
        grid(
          num('trim', 'Trim start · s', 0, 86400, 0.01) +
            num('tail', 'Trim end · s', 0, 86400, 0.01) +
            num('speed', 'Speed ×', 0.1, 10, 0.05)
        ) +
        row(check('reverse', 'Reverse') + check('mute', 'Mute') + check('normalize', 'Normalise audio')) +
        grid(
          select('fit', 'Picture fit', { contain: 'Fit', cover: 'Fill', stretch: 'Stretch' }) +
            select('preset', 'Add effect preset', {
              '': 'None',
              ...dictionary(Object.keys(F.fx.presets())),
              ...(s.preset ? { [s.preset]: s.preset } : {}),
            })
        );
    } else if (s.type === 'mix') {
      body +=
        grid(
          select('match', 'Pair using', {
            stem: 'Matching filename',
            take: 'Shared take number',
            timestamp: 'Capture time within 5 s',
            csv: 'CSV mapping',
            shared: 'One soundtrack',
            manual: 'Select at review',
          }) +
            (s.match === 'shared'
              ? select(
                  'sound',
                  'Track',
                  assets((a) => a.type === 'audio' || a.hasAudio)
                )
              : '') +
            select('mix', 'Audio', { replace: 'Replace', add: 'Mix with original' }) +
            select('length', 'Duration', {
              trim: 'Trim or pad with silence',
              loop: 'Loop to fill',
              extend: 'Extend to audio end',
            })
        ) +
        grid(
          num('gain', 'Added audio · dB', -90, 24, 0.5) + num('offset', 'Audio offset · s', -86400, 86400, 0.001)
        ) +
        (s.match === 'csv'
          ? row(
              button('mapping', 'Load CSV', 'file-spreadsheet') +
                note('Source, soundtrack. Use exact filenames or relative paths.')
            ) +
            `<textarea data-key="mapping" aria-label="Source and soundtrack CSV" rows="3" placeholder="Clip01.mp4,Track01.wav">${esc(s.mapping || '')}</textarea>`
          : '') +
        note('Review each pair and adjust its sync before running. Add another pairing stage for more layers.');
    } else if (s.type === 'poster') {
      const templates = F.poster.templates();
      body +=
        grid(
          select('thumbMode', 'Select image', {
            time: 'Seconds from start',
            percent: 'Percentage',
            end: 'Seconds from end',
            auto: 'Automatic',
            image: 'Custom image',
            match: 'Matching filename',
            embedded: 'Embedded cover',
          }) +
            (['time', 'percent', 'end'].includes(s.thumbMode)
              ? num(
                  'value',
                  s.thumbMode === 'percent' ? 'Position · %' : 'Position · s',
                  0,
                  s.thumbMode === 'percent' ? 100 : 86400,
                  0.01
                )
              : '') +
            (s.thumbMode === 'image'
              ? select(
                  'image',
                  'Image',
                  assets((a) => a.type === 'image')
                )
              : '') +
            select('template', 'Style', {
              '': 'Original',
              ...dictionary(Object.keys(templates)),
              ...(s.template ? { [s.template]: s.template } : {}),
            })
        ) +
        field('title', 'Title overlay · optional', 'placeholder="{title}"') +
        row(
          check('jpeg', 'Save JPEG') +
            check('embed', 'Embed with media output') +
            check('coverVideo', 'Use as still video')
        );
      body += note(
        'A timestamp beyond the end uses the midpoint. To embed, choose a compatible media output or rewrite tags.'
      );
    } else if (s.type === 'check') {
      body +=
        grid(
          num('min', 'Min seconds', 0, 86400, 0.1) +
            num('max', 'Max seconds', 0, 86400, 0.1) +
            num('limit', 'Max size · MB', 0, 1e6, 0.1)
        ) +
        row(
          check('requireAudio', 'Require audio stream') +
            check('checkSilent', 'Flag silence below −60 dBFS') +
            check('checkPeak', 'Flag peaks at 0 dBFS')
        ) +
        note(
          'Zero disables numeric limits. Level checks scan the stereo mix. A failed check flags the item for review.'
        );
    }
    body +=
      divider +
      grid(
        select('output', 'Output', outputs) +
          field('pattern', 'Filename without extension') +
          field('folder', 'Relative folder', 'placeholder="02 Delivery"')
      );
    if (['mp4', 'webm'].includes(s.output)) {
      body += grid(
        select('resolution', 'Output size', {
          source: 'Match source',
          hd: '1280 × 720',
          full: '1920 × 1080',
          vertical: '1080 × 1920',
          square: '1080 × 1080',
          uhd: '3840 × 2160',
        }) +
          num('mbps', 'Bitrate · Mbps', 0.1, 200, 0.1) +
          num('fps', 'FPS · 0 uses project', 0, 120, 1)
      );
    }
    if (['mp4', 'wav', 'm4a'].includes(s.output))
      body += select('channels', 'Channels', { 2: 'Stereo', 6: '5.1', 8: '7.1' });
    body += note(
      'Use {original_name}, {name}, {sequence:03}, {stage}, {folder}, {title} or {capture_date}. Rules run next.'
    );
    body += row(
      button('rules', `File & metadata rules (${s.rules.length})`, 'blocks') +
        check('sidecar', 'Save metadata JSON') +
        check('pause', 'Pause after stage')
    );
    if (s.output === 'move')
      body += note(
        'A move removes the input after byte verification. Folder access is required for original files.'
      );
    if (s.output === 'copy')
      body += note(
        'Copy preserves original bytes. Choose Rewrite embedded tags to apply metadata to the media itself.'
      );
    return body;
  }
  function change(input, live = false) {
    const { key, mode, source, pair, offset, poster } = input.dataset;
    if (key && current()) {
      const s = current();
      if (input.type === 'number' && live && input.value === '') return;
      let v = input.type === 'checkbox' ? input.checked : input.value;
      if (input.type === 'number') {
        v = Math.min(+input.max, Math.max(+input.min, +v));
        if (!live) input.value = v;
      }
      if (key === 'type') {
        if (live) return;
        if (s.name === types[s.type]) s.name = types[v];
        s.output = operations[v];
      }
      if (key === 'preset' || key === 'template') delete s[key + 'Data'];
      if (key === 'coverVideo' && v && !['mp4', 'webm'].includes(s.output)) s.output = 'mp4';
      s[key] = v;
      if (key === 'name')
        for (const host of mounts) {
          const label = host.querySelector('.fw-current strong');
          if (label) label.textContent = s.name;
        }
      if (!live) {
        if (['match', 'mapping', 'sound', 'offset', 'type', 'image', 'thumbMode'].includes(key))
          editor.matches = {};
        if (['type', 'output', 'match', 'thumbMode', 'coverVideo'].includes(key)) build(true);
      }
      return;
    }
    if (mode === 'name') {
      editor.recipe.name = input.value;
      const selectedOption = input.closest('.fw')?.querySelector('select[data-mode=load] option:checked');
      if (selectedOption && !selectedOption.value) selectedOption.textContent = input.value || 'New workflow';
      return;
    }
    if (live) return;
    if (source) {
      input.checked ? editor.selected.add(source) : editor.selected.delete(source);
      build(true);
    }
    if (mode === 'load') {
      const r = recipes().find((r) => r.id === input.value);
      const starter = Object.hasOwn(starters, input.value) ? starters[input.value] : null;
      editor.recipe = starter
        ? { id: '', name: starter.name, stages: starter.steps.map((step) => ({ ...stage(step.type), ...step })) }
        : r || draft().recipe;
      editor.matches = {};
      editor.index = -1;
      build();
    }
    if (mode === 'filter') {
      editor.filter = input.value;
      build();
    }
    if (mode === 'policy' || mode === 'collision') editor[mode] = input.value;
    if (mode === 'report') editor.report = input.checked;
    if (mode === 'recovery') editor.recovery = input.checked;
    if (pair || offset || poster) {
      const token = pair || offset || poster;
      const m = (editor.matches[token] ||= {});
      if (pair) m.soundId = input.value;
      if (offset) m.offset = +input.value;
      if (poster) m.imageId = input.value;
      renderAll(true);
    }
  }
  function freezeRecipe(recipe) {
    const out = clone(recipe);
    for (const s of out.stages) {
      if (s.preset && !s.presetData) s.presetData = clone(F.fx.presets()[s.preset]);
      if (s.template && !s.templateData) s.templateData = clone(F.poster.templates()[s.template]);
    }
    return out;
  }
  async function save(copy = false) {
    const r = freezeRecipe(editor.recipe);
    if (copy || !r.name.trim() || r.name === 'New workflow') {
      const name = await F.ask('Name this workflow', copy ? r.name + ' copy' : r.name);
      if (!name?.trim()) return;
      r.name = name.trim();
    }
    if (!r.id || copy) r.id = F.id();
    const others = recipes().filter((x) => x.id !== r.id);
    if (!F.set('workflowLibrary', [...others, r])) return;
    editor.recipe = r;
    build(true);
    F.toast('Workflow saved');
  }
  function fileInput(accept, multiple, fn) {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    input.accept = accept;
    input.onchange = () => fn([...input.files]).catch((error) => F.toast(error.message));
    input.click();
  }
  async function act(action, btn) {
    const i = editor.index,
      s = current(),
      list = stages();
    switch (action) {
      case 'select':
        editor.index = +btn.dataset.index;
        break;
      case 'sources':
        editor.index = -1;
        break;
      case 'new':
        editor = draft();
        break;
      case 'save':
        return save();
      case 'copyRecipe':
        return save(true);
      case 'trash':
        if (!editor.recipe.id) return F.toast('Choose a saved workflow');
        if (!(await F.confirm('Delete this saved workflow?'))) return;
        F.set(
          'workflowLibrary',
          recipes().filter((r) => r.id !== editor.recipe.id)
        );
        editor = draft();
        break;
      case 'export':
        return F.download(
          new Blob([JSON.stringify(freezeRecipe(editor.recipe), null, 2)], { type: 'application/json' }),
          cleanPart(editor.recipe.name) + '.fusideo-flow.json'
        );
      case 'import':
        return fileInput('.json', false, async (files) => {
          const value = JSON.parse(await files[0].text());
          if (typeof value.name !== 'string' || !Array.isArray(value.stages) || !value.stages.length)
            throw new Error('Invalid workflow');
          value.stages = value.stages.map((s) => {
            if (!Object.hasOwn(types, s.type) || !Object.hasOwn(outputs, s.output) || !Array.isArray(s.rules))
              throw new Error('Invalid stage');
            return { ...stage(s.type), ...s };
          });
          editor.recipe = { name: value.name, id: '', stages: value.stages };
          editor.matches = {};
          editor.index = 0;
          build();
        });
      case 'all':
        for (const a of media())
          if (editor.filter === 'any' || a.type === editor.filter) editor.selected.add(a.id);
        break;
      case 'none':
        editor.selected.clear();
        break;
      case 'files':
        return fileInput('video/*,audio/*,image/*', true, async (files) => {
          for (const a of await F.importFiles(files)) editor.selected.add(a.id);
          editor.filter = 'any';
          build();
        });
      case 'mapping':
        return fileInput('.csv,text/csv', false, async (files) => {
          s.mapping = await files[0].text();
          editor.matches = {};
          build(true);
        });
      case 'append':
        list.push(stage());
        editor.index = list.length - 1;
        editor.matches = {};
        break;
      case 'insert': {
        const items = recipes();
        if (!items.length) return F.toast('Save a workflow to insert it here.');
        const dialog = F.dialog(
          'Append saved stages',
          `<div class="stack">${items.map((r, index) => `<button data-index="${index}">${esc(r.name)} · ${r.stages.length} stages</button>`).join('')}</div>`
        );
        dialog.onclick = (e) => {
          const b = e.target.closest('button[data-index]');
          if (!b) return;
          editor.index = list.length;
          list.push(...items[+b.dataset.index].stages);
          dialog.close();
          build();
        };
        return;
      }
      case 'clone':
        list.splice(i + 1, 0, clone(s));
        editor.index++;
        editor.matches = {};
        break;
      case 'remove':
        if (list.length < 2) return F.toast('A workflow needs at least one stage');
        list.splice(i, 1);
        editor.index = Math.min(i, list.length - 1);
        editor.matches = {};
        break;
      case 'up':
      case 'down': {
        const target = i + (action === 'up' ? -1 : 1);
        if (target < 0 || target >= list.length) return;
        list.splice(i, 1);
        list.splice(target, 0, s);
        editor.index = target;
        editor.matches = {};
        break;
      }
      case 'clearTreatment':
        delete s.treatment;
        break;
      case 'treatment': {
        const t = treatment(F.clip());
        for (const k of ['treatment', 'speed', 'mute', 'reverse', 'fit', 'trim', 'tail']) s[k] = t[k];
        break;
      }
      case 'rules': {
        const sample = selected()[0];
        const input =
          sample && s.source !== 'original'
            ? inspectItem(sample, 0, i - 1)
                .filter((plan) => plan.state)
                .at(-1)?.state
            : null;
        const ctx =
          input?.ctx ||
          (sample
            ? initial(sample, 1).ctx
            : {
                name: 'Sample.mp4',
                originalName: 'Sample.mp4',
                folder: '',
                metadata: {},
                vars: {},
                sequence: 1,
                modified: Date.now(),
                duration: 15,
              });
        const rules = await F.rules.edit(s.rules, namingContext(ctx, s));
        if (rules) s.rules = rules;
        build(true);
        return;
      }
      case 'zip':
        editor.destination = null;
        break;
      case 'recover':
        return recover();
      case 'destination':
        if (!window.showDirectoryPicker)
          return F.toast('This browser supports ZIP output. Folder access requires a compatible browser.');
        try {
          editor.destination = await showDirectoryPicker({ mode: 'readwrite' });
        } catch (e) {
          if (e.name !== 'AbortError') throw e;
        }
        break;
      case 'review':
        return review();
      case 'builder':
        if (job?.running) return;
        job = null;
        return build();
      case 'results':
        job = lastJob;
        return status();
      case 'align':
        return align(btn.dataset.token);
      case 'preview':
        return preview(+btn.dataset.number, +btn.dataset.step);
      case 'start':
        return start(false);
      case 'sample':
        return start(true);
      case 'pause':
        job.pause = !job.pause;
        return status();
      case 'resume':
        job.pause = false;
        return run(job);
      case 'cancel':
        job.stop = true;
        job.abort?.abort();
        return status();
      case 'download':
        return download(job);
      case 'log':
        return exportLog(job);
      case 'retry': {
        job.stop = false;
        job.pause = false;
        const failures = job.items.filter((item) => item.error);
        if (failures.length) {
          for (const item of failures) delete item.error;
          job.index = Math.min(job.index, ...failures.map((x) => x.next));
          job.cursor = 0;
        }
        return run(job);
      }
      default:
        return;
    }
    build();
    if (['append', 'clone', 'up', 'down'].includes(action))
      view()?.querySelector('.fw-current')?.scrollIntoView({ block: 'nearest' });
  }

  // Each source carries its own timeline and evolving attributes through the batch.
  function initial(a, sequence) {
    const track = { id: F.id(), name: 'Source', type: a.type === 'audio' ? 'audio' : 'video' };
    const clip = F.makeClip(a, track.id, 0);
    const p = {
      name: a.name,
      width: a.width || F.p.width,
      height: a.height || F.p.height,
      fps: F.p.fps,
      tracks: [track],
      clips: [clip],
      master: {},
      markers: [],
      metadata: { ...a.metadata },
    };
    return {
      asset: a,
      p,
      ctx: {
        name: a.name,
        originalName: a.name,
        folder: '',
        sequence,
        duration: clip.duration,
        metadata: { ...a.metadata },
        modified: a.file?.lastModified || 0,
        vars: {},
      },
      dirty: false,
      type: a.type,
      hasAudio: a.type === 'audio' || a.hasAudio,
      file: a.file,
      entry: { handle: a.handle, parent: a.parent },
      bytes: a.file?.size || 0,
    };
  }
  function paired(s, a, index, matches) {
    const token = index + '-' + a.id,
      m = matches[token] || {};
    const tracks = media().filter((b) => b.id !== a.id && (b.type === 'audio' || b.hasAudio));
    const clean = (name) =>
      stem(name)
        .toLowerCase()
        .replace(/[\s._-]+(audio|mic|video|camera|voice|mix|track|sound)$/i, '');
    const take = (name) => stem(name).match(/\d+/g)?.pop();
    const captured = (asset) => {
      const stamp = asset.metadata?.creationTime || asset.metadata?.date;
      return /\d\d:\d\d/.test(stamp) ? Date.parse(stamp) : NaN;
    };
    const csv = s.match === 'csv' ? F.rules.readTable(s.mapping || '') : null;
    const target = csv?.get(keyOf(a)) || csv?.get(a.name);
    const candidates = tracks.filter((b) => {
      if (s.match === 'stem') return clean(a.name) === clean(b.name);
      if (s.match === 'take') return take(a.name) && Number(take(a.name)) === Number(take(b.name));
      if (s.match === 'timestamp') return Math.abs(captured(a) - captured(b)) <= 5000;
      if (s.match === 'csv') return keyOf(b) === target || b.name === target;
      if (s.match === 'shared') return keyOf(b) === s.sound;
      return false;
    });
    return {
      token,
      tracks,
      ambiguous: candidates.length > 1,
      soundId: m.soundId ?? (candidates.length === 1 ? candidates[0].id : ''),
      offset: m.offset ?? s.offset,
    };
  }
  function edit(state, s) {
    if (
      !s.trim &&
      !s.tail &&
      s.speed === 1 &&
      !s.reverse &&
      !s.treatment &&
      !s.preset &&
      !s.mute &&
      !s.normalize &&
      s.fit === 'contain'
    )
      return;
    const p = state.p,
      duration = F.duration(p),
      end = duration - s.tail;
    if (end <= s.trim || s.speed <= 0) throw new Error('Trim or speed leaves no media.');
    p.clips = p.clips.filter((c) => c.start < end && c.start + c.duration > s.trim);
    for (const c of p.clips) {
      const left = Math.max(0, s.trim - c.start),
        right = Math.max(0, c.start + c.duration - end);
      if (left || right) {
        F.fx.trim(c, left);
        F.sound.trim(c, left);
        c.ranges = (c.ranges || [])
          .map((range) => ({ ...range, start: range.start - left, end: range.end - left }))
          .filter((range) => range.end > 0);
      }
      c.in += (c.reverse ? right : left) * c.speed;
      c.duration = (c.duration - left - right) / s.speed;
      c.start = (c.start + left - s.trim) / s.speed;
      if (s.reverse) {
        c.start = (end - s.trim) / s.speed - c.start - c.duration;
        c.reverse = !c.reverse;
      }
      c.speed *= s.speed;
      if (s.treatment) Object.assign(c, clone(s.treatment));
      c.fit = s.fit;
      if (s.mute) c.muted = true;
      if (s.normalize) c.audio = { ...c.audio, normalize: true };
      if (s.preset) {
        const effects = s.presetData || F.fx.presets()[s.preset];
        if (!effects) throw new Error('Select an available effect preset.');
        c.fx = [...(c.fx || []), ...clone(effects)];
      }
    }
    state.dirty = true;
  }
  function mix(state, s, pair) {
    const audio = F.asset(pair.soundId),
      p = state.p;
    if (!audio) throw new Error(pair.ambiguous ? 'Choose between matching tracks.' : 'Pair an audio file.');
    if (audio.offline || !audio.file) throw new Error('Relink ' + audio.name + ' to use this soundtrack.');
    const from = Math.max(0, -pair.offset),
      start = Math.max(0, pair.offset),
      end = state.type === 'image' ? audio.duration - from + start : F.duration(p);
    if (from >= audio.duration || start >= end) throw new Error('Adjust the audio offset to overlap the video.');
    if (s.mix === 'replace') for (const c of p.clips) c.muted = true;
    const track = { id: F.id(), type: 'audio', name: 'Soundtrack' };
    p.tracks.push(track);
    let at = start;
    do {
      const c = F.makeClip(audio, track.id, at);
      c.in = at === start ? from : 0;
      c.duration = Math.min(audio.duration - c.in, s.length === 'extend' ? Infinity : end - at);
      if (c.duration <= 0 || !Number.isFinite(c.duration)) throw new Error('Unreadable audio length');
      c.audio = { gain: s.gain };
      p.clips.push(c);
      at += c.duration;
    } while (s.length === 'loop' && at < end - 0.00001);
    if (state.type === 'image') p.clips[0].duration = at;
    state.dirty = true;
    state.hasAudio = true;
  }
  function check(state, s) {
    const d = F.duration(state.p);
    if (d < s.min || (s.max > 0 && d > s.max)) throw new Error('Duration outside the permitted range.');
    if (s.limit > 0 && state.bytes > s.limit * 1e6) throw new Error('File size exceeds the limit.');
    if (s.requireAudio && !state.hasAudio) throw new Error('Missing audio stream.');
  }
  async function checkAudio(p, s, signal, progress) {
    let peak = 0;
    const end = F.duration(p);
    for (let from = 0; from < end; from += 10) {
      const to = Math.min(end, from + 10);
      const buffer = await F.sound.render(p, from, to, { channels: 2, rate: 48000, signal, strict: true });
      peak = Math.max(peak, ...F.sound.meters(buffer));
      if (s.checkPeak && peak >= 1) throw new Error('Peak reached 0 dBFS on the stereo mix.');
      if (!s.checkPeak && peak >= 0.001) return;
      progress(to / end);
    }
    if (s.checkSilent && peak < 0.001) throw new Error('Stereo mix stayed below −60 dBFS.');
  }
  function namingContext(ctx, s) {
    const original = { ...ctx, stage: s.name };
    const nextExtension = ['mp4', 'webm', 'wav', 'mp3', 'm4a'].includes(s.output) ? s.output : extension(ctx.name);
    const stem = cleanPart(F.rules.format(s.pattern || '{name}', original)) || 'Untitled';
    const folder = folderOf(F.rules.format(s.folder, original));
    return { ...original, folder, name: stem + (nextExtension ? '.' + nextExtension : '') };
  }
  function prepare(item, s, i, settings) {
    const state =
      s.source === 'original'
        ? initial(item.original, item.state.ctx.sequence)
        : { ...item.state, p: clone(item.state.p), ctx: clone(item.state.ctx) };
    const a = item.original;
    if (s.when !== 'any' && s.when !== state.type) return null;
    const token = i + '-' + a.id;
    if (!state.file || state.asset.offline) throw new Error('Relink the source before processing.');
    if (s.type === 'edit') edit(state, s);
    if (s.type === 'mix') mix(state, s, paired(s, a, i, settings.matches));
    if (s.type === 'check') check(state, s);
    if (s.type === 'poster' && s.coverVideo && !['mp4', 'webm'].includes(s.output))
      throw new Error('Select a video output for the still image.');
    if (s.type === 'poster' && !s.coverVideo && !s.jpeg && !s.embed)
      throw new Error('Choose how to use the thumbnail.');
    const isRender = ['mp4', 'webm', 'wav', 'mp3', 'm4a'].includes(s.output);
    if (state.dirty && ['copy', 'tags', 'move'].includes(s.output))
      throw new Error('Render pending edits before a file operation.');
    if (
      s.output === 'move' &&
      !state.entry?.generated &&
      (!settings.destination || !state.entry?.parent || !state.entry?.handle)
    )
      throw new Error('An original move needs writable source and destination folders.');
    if (s.output === 'move' && s.source === 'original' && i > 0)
      throw new Error('Move from previous stage, or move the original first.');
    if (s.output === 'tags' && !F.output.extensions.includes(extension(state.ctx.name)))
      throw new Error('Tag rewrite requires a supported media file.');
    const ctx = namingContext({ ...state.ctx, duration: F.duration(state.p) }, s);
    const name = ctx.name,
      ext = extension(name);
    Object.assign(ctx, F.rules.apply(s.rules, ctx));
    ctx.folder = folderOf(ctx.folder);
    ctx.name = cleanPart(stem(ctx.name)) + (ext ? '.' + ext : '');
    state.ctx = ctx;
    state.p.metadata = ctx.metadata;
    const dimensions = {
      hd: [1280, 720],
      full: [1920, 1080],
      vertical: [1080, 1920],
      square: [1080, 1080],
      uhd: [3840, 2160],
    }[s.resolution] || [state.p.width, state.p.height];
    const [width, height] = dimensions.map((n) => Math.max(2, Math.round(n / 2) * 2));
    // Reframe to the new aspect ratio before composition, so crop and fit use the target rectangle.
    if (['mp4', 'webm'].includes(s.output) && width * state.p.height !== height * state.p.width) {
      state.p.width = width;
      state.p.height = height;
    }
    const config = {
      format: s.output,
      width,
      height,
      fps: +s.fps || state.p.fps,
      channels: ['mp4', 'm4a', 'wav'].includes(s.output) ? +s.channels : 2,
      bitrate: s.mbps * 1e6,
      rate: 48000,
      metadata: ctx.metadata,
    };
    const paths = [];
    if (s.output !== 'pass') paths.push(pathOf(ctx.folder, ctx.name));
    if (s.type === 'poster' && s.jpeg) paths.push(pathOf(ctx.folder, stem(ctx.name) + '.jpg'));
    if (s.sidecar) paths.push(pathOf(ctx.folder, stem(ctx.name) + '.json'));
    return { state, isRender, config, paths, token };
  }
  function posterOptions(plan, s, matches) {
    const { token, state } = plan;
    const override = matches[token]?.imageId;
    const image = override ? F.asset(override) : media().find((a) => a.type === 'image' && keyOf(a) === s.image);
    const mode = override ? 'image' : s.thumbMode;
    if (mode === 'image' && !image) throw new Error('Select an available image.');
    const value = mode === 'time' && s.value >= state.ctx.duration ? state.ctx.duration / 2 : s.value;
    const template = s.templateData || F.poster.templates()[s.template] || {};
    return {
      ...template,
      mode,
      value,
      sourceId: '',
      sourceIdName: '',
      assetId: image?.id,
      title: s.title || template.title || '',
      ctx: state.ctx,
    };
  }

  function itemFor(original, index) {
    return { original, state: initial(original, index + 1), next: 0, history: [] };
  }
  function inspectItem(a, index, until = stages().length - 1) {
    const item = itemFor(a, index),
      steps = [];
    for (const [i, s] of stages().entries()) {
      if (i > until) break;
      try {
        const plan = prepare(item, s, i, editor);
        if (!plan) {
          steps.push({ skip: true });
          continue;
        }
        const { state, isRender, config } = plan;
        if (s.type === 'poster') {
          const cfg = posterOptions(plan, s, editor.matches);
          if (cfg.mode === 'match') F.poster.match(plan.state.p, cfg);
        }
        // Simulate saved formats so later conditional stages can be checked without encoding.
        if (s.output !== 'pass') state.entry = { generated: true };
        if (isRender) {
          state.type = ['mp4', 'webm'].includes(s.output) ? 'video' : 'audio';
          state.dirty = false;
          state.p.width = config.width;
          state.p.height = config.height;
          state.p.fps = config.fps;
          state.bytes = 0;
        }
        item.state = state;
        steps.push(plan);
      } catch (e) {
        steps.push({ error: e.message });
        break;
      }
    }
    return steps;
  }
  function matchControls(s, i, a) {
    const token = esc(i + '-' + a.id);
    if (s.type === 'mix') {
      const pair = paired(s, a, i, editor.matches);
      const opts = {
        '': pair.ambiguous ? 'Several matches' : 'Choose audio',
        ...Object.fromEntries(pair.tracks.map((t) => [t.id, label(t)])),
      };
      return row(`<select data-pair="${token}" aria-label="Audio for ${esc(a.name)}">${options(opts, pair.soundId)}</select>
        <input data-offset="${token}" type="number" aria-label="Offset in seconds" title="Offset in seconds" step=".001" value="${esc(pair.offset)}">s
        ${pair.soundId && (a.hasAudio || a.type === 'audio') ? button('align', 'Sync', 'audio-lines', '', 'data-token="' + token + '"') : ''}`);
    }
    if (s.type === 'poster') {
      const opts = {
        '': 'Use stage thumbnail',
        ...Object.fromEntries(
          media()
            .filter((a) => a.type === 'image')
            .map((a) => [a.id, keyOf(a)])
        ),
      };
      return `<select data-poster="${token}" aria-label="Image override">${options(opts, editor.matches[token]?.imageId)}</select>`;
    }
    return '';
  }
  function review(keep = false) {
    const assets = selected();
    if (!assets.length) {
      editor.index = -1;
      build();
      F.toast('Select at least one source file');
      return;
    }
    page = 'review';
    renderAll(keep);
  }
  function drawReview(el, keep) {
    const assets = selected();
    const offset = keep ? el.querySelector('.fw-cards')?.scrollTop : 0;
    let warnings = 0;
    const cards = assets
      .map((a, index) => {
        const steps = inspectItem(a, index);
        const lines = steps
          .map((plan, i) => {
            const s = stages()[i],
              choices = plan.skip ? '' : matchControls(s, i, a);
            const fields = plan.state?.ctx.metadata || {};
            const prior =
              steps
                .slice(0, i)
                .filter((step) => step.state)
                .at(-1)?.state.ctx.metadata ||
              a.metadata ||
              {};
            const changes = [...new Set([...Object.keys(fields), ...Object.keys(prior)])].filter(
              (k) => fields[k] !== prior[k]
            );
            const meta =
              s.rules.length && changes.length && !plan.error
                ? `<details><summary>Metadata changes · ${changes.length}</summary>${changes.map((k) => `<div>${esc(k)} · ${esc(prior[k] ?? '∅')} → ${esc(fields[k] ?? '∅')}</div>`).join('')}</details>`
                : '';
            if (plan.error) warnings++;
            let result = '<span class="fw-detail">Skipped by filter</span>';
            if (plan.error) result = `<span class="fw-bad">${esc(plan.error)}</span>`;
            else if (!plan.skip)
              result = plan.paths.length
                ? plan.paths.map((p) => `<div class="fw-path">${esc(p)}</div>`).join('')
                : `<span class="fw-detail">Pass as ${esc(plan.state.ctx.name)}</span>`;
            return `<div class="fw-line"><span>${i + 1}. ${esc(s.name)}<br><span class="${s.output === 'move' ? 'fw-bad' : 'fw-detail'}">${esc(outputs[s.output])}</span></span><div>${choices}${result}${meta}</div>
          ${plan.state ? button('preview', s.type === 'poster' ? 'Image' : 'Preview', 'eye', '', `data-number="${index}" data-step="${i}"`) : ''}</div>`;
          })
          .join('');
        return `<div class="fw-card">${head(keyOf(a))}${lines}</div>`;
      })
      .join('');
    el.innerHTML =
      head(
        'Review ' + assets.length + ' file' + (assets.length === 1 ? '' : 's'),
        `<span class="fw-detail">${esc(editor.destination?.name || 'ZIP download')}</span>`
      ) +
      grid(`<label class="field">If an item fails<select data-mode="policy">${options({ continue: 'Flag it and continue', stop: 'Pause the batch' }, editor.policy)}</select></label>
        <label class="field">If a filename exists<select data-mode="collision">${options({ suffix: 'Add a number', fail: 'Flag the conflict' }, editor.collision)}</select></label>`) +
      row(`<label class="fw-check"><input type="checkbox" data-mode="report" ${checked(editor.report)}>Include run report</label>
        ${editor.destination && !stages().some((s) => s.output === 'move') ? `<label class="fw-check"><input type="checkbox" data-mode="recovery" ${checked(editor.recovery)}>Save local recovery record</label>` : ''}
        ${warnings ? `<span class="fw-bad">${warnings} item(s) need review</span>` : ''}`) +
      `<div class="fw-cards">${cards}</div>` +
      `<div class="fw-foot">${button('builder', 'Edit stages', 'settings-2')}<span class="fw-spacer"></span>${button('sample', 'Test first in ZIP', 'test-tube-diagonal')}${button('start', 'Run batch', 'play', 'primary')}</div>`;
    if (offset) el.querySelector('.fw-cards').scrollTop = offset;
  }
  // Compare 20 ms RMS windows. Positive offsets place the second recording later.
  function envelope(buffer) {
    const data = buffer.getChannelData(0),
      step = Math.round(buffer.sampleRate / 50);
    const env = new Float32Array(Math.floor(Math.min(data.length, buffer.sampleRate * 90) / step));
    for (let i = 0; i < env.length; i++) {
      let sum = 0;
      for (let j = i * step; j < (i + 1) * step; j += 4) sum += data[j] * data[j];
      env[i] = Math.sqrt(sum / step);
    }
    return env;
  }
  async function align(token) {
    const index = +token.split('-')[0],
      a = F.asset(token.slice(token.indexOf('-') + 1));
    const pair = paired(stages()[index], a, index, editor.matches);
    const buffers = await Promise.all([a, F.asset(pair.soundId)].map((asset) => F.sound.decode(asset)));
    if (buffers.some((b) => !b)) throw new Error('Both clips need readable audio.');
    const [x, y] = buffers.map(envelope);
    let score = 0,
      delta = 0;
    const minimum = Math.max(20, Math.min(x.length, y.length) * 0.4);
    for (let lag = -1500; lag <= 1500; lag++) {
      const start = Math.max(0, lag),
        end = Math.min(x.length, y.length + lag),
        n = end - start;
      if (n < minimum) continue;
      let a = 0,
        b = 0,
        aa = 0,
        bb = 0,
        ab = 0;
      for (let i = start; i < end; i++) {
        const l = x[i],
          r = y[i - lag];
        a += l;
        b += r;
        aa += l * l;
        bb += r * r;
        ab += l * r;
      }
      const corr = (n * ab - a * b) / Math.sqrt((n * aa - a * a) * (n * bb - b * b));
      if (corr > score) {
        score = corr;
        delta = lag / 50;
      }
    }
    if (score < 0.4) throw new Error('No clear match within ±30 seconds. Set the offset manually.');
    editor.matches[token] = { ...editor.matches[token], offset: delta };
    renderAll(true);
    F.toast('Suggested offset ' + delta + 's · preview to check sync');
  }
  async function preview(index, i) {
    const a = selected()[index],
      plan = inspectItem(a, index, i).at(-1),
      s = stages()[i];
    if (!plan.state) throw new Error(plan.error || 'No result for this stage.');
    const dlg = F.dialog('Preview · ' + a.name, '<div class="fw"><p>Preparing preview…</p></div>');
    const el = dlg.firstElementChild;
    let url;
    dlg.addEventListener('dispose', () => {
      if (url) URL.revokeObjectURL(url);
    });
    try {
      const { p } = plan.state;
      const from = s.type === 'mix' ? Math.max(0, paired(s, a, i, editor.matches).offset - 0.4) : 0;
      if (s.type === 'poster') {
        const img = await F.poster.make(p, posterOptions(plan, s, editor.matches));
        if (!dlg.isConnected) return;
        url = URL.createObjectURL(img);
        el.innerHTML = `<img style="max-width:100%;max-height:50vh;object-fit:contain" src="${url}" alt="Proposed thumbnail">`;
      } else {
        const to = Math.min(F.duration(p), from + 6);
        const blob = F.sound.hasAudio(p, from, to)
          ? await F.output.render(p, { format: 'wav', from, to, channels: 2, rate: 48000 })
          : silentPreview(to - from);
        if (!dlg.isConnected) return;
        url = URL.createObjectURL(blob);
        const scale = Math.min(640 / p.width, 640 / p.height);
        el.innerHTML = `<canvas width="${Math.max(1, Math.round(scale * p.width))}" height="${Math.max(1, Math.round(scale * p.height))}"></canvas>
          <audio controls src="${url}"></audio>${note('Timeline preview · ' + str(from) + 's to ' + str(to) + 's')}`;
        const audio = el.querySelector('audio'),
          canvas = el.querySelector('canvas');
        const video = await F.fx.prepare(p);
        if (!dlg.isConnected) {
          video.close();
          return;
        }
        dlg.addEventListener('dispose', () => {
          audio.pause();
          video.close();
        });
        let drawing = false;
        const draw = async () => {
          if (drawing || !dlg.isConnected) return;
          drawing = true;
          try {
            await video.draw(canvas, from + audio.currentTime);
          } catch (e) {
            if (dlg.isConnected) F.toast(e.message);
          } finally {
            drawing = false;
          }
          if (!audio.paused && dlg.isConnected) requestAnimationFrame(draw);
        };
        audio.onplay = audio.onseeked = draw;
        draw();
      }
    } catch (error) {
      if (dlg.isConnected) el.textContent = error.message;
    }
  }

  // An audio clock lets muted clips use the same seekable preview player.
  function silentPreview(seconds) {
    const count = Math.ceil(seconds * 8000);
    const bytes = new Uint8Array(44 + count);
    const header = new DataView(bytes.buffer);
    const labels = new TextEncoder();
    bytes.set(labels.encode('RIFF'), 0);
    bytes.set(labels.encode('WAVEfmt '), 8);
    bytes.set(labels.encode('data'), 36);
    for (const [key, n] of [
      [4, 36 + count],
      [16, 16],
      [24, 8000],
      [28, 8000],
      [40, count],
    ])
      header.setUint32(key, n, true);
    for (const [key, n] of [
      [20, 1],
      [22, 1],
      [32, 1],
      [34, 8],
    ])
      header.setUint16(key, n, true);
    bytes.fill(128, 44);
    return new Blob([bytes], { type: 'audio/wav' });
  }
  async function sameBytes(left, right) {
    if (left.size !== right.size) return false;
    const chunk = 1048576;
    for (let i = 0; i < left.size; i += chunk) {
      const data = await Promise.all(
        [left, right].map(async (file) => new Uint8Array(await file.slice(i, i + chunk).arrayBuffer()))
      );
      if (!data[0].every((v, i) => v === data[1][i])) return false;
    }
    return true;
  }
  async function folderHandle(base, folder) {
    let dir = base;
    for (const part of folder.split('/').filter(Boolean))
      dir = await dir.getDirectoryHandle(part, { create: true });
    return dir;
  }
  async function exists(dir, name) {
    try {
      await dir.getFileHandle(name);
      return true;
    } catch (e) {
      if (e.name === 'NotFoundError') return false;
      if (e.name === 'TypeMismatchError') return true;
      throw e;
    }
  }
  async function put(run, ctx, name, blob) {
    const parent = run.destination ? await folderHandle(run.destination, ctx.folder) : null;
    let key = pathOf(ctx.folder, name),
      candidate = name,
      index = 2;
    while (run.files.has(key.toLowerCase()) || (parent && (await exists(parent, candidate)))) {
      if (run.collision === 'fail') throw new Error('Existing path · ' + key);
      const ext = extension(name);
      candidate = stem(name) + ' (' + index + ')' + (ext ? '.' + ext : '');
      index++;
      key = pathOf(ctx.folder, candidate);
    }
    const entry = { generated: true, parent, name: candidate, key, blob };
    if (parent) {
      entry.handle = await parent.getFileHandle(candidate, { create: true });
      let writable;
      try {
        writable = await entry.handle.createWritable();
        await writable.write(blob);
        await writable.close();
        entry.blob = await entry.handle.getFile();
        if (!(await sameBytes(blob, entry.blob))) throw new Error('Output verification failed · ' + candidate);
      } catch (e) {
        await writable?.abort().catch(() => {});
        await parent.removeEntry(candidate).catch(() => {});
        throw e;
      }
    }
    run.files.set(key.toLowerCase(), entry);
    return entry;
  }
  async function discard(run, entry) {
    if (entry.parent) {
      const current = await entry.parent.getFileHandle(entry.name);
      if (!(await current.isSameEntry(entry.handle))) throw new Error('File changed before move.');
      const latest = await current.getFile();
      if (latest.size !== entry.blob.size || latest.lastModified !== entry.blob.lastModified)
        throw new Error('Source changed before move.');
      await entry.parent.removeEntry(entry.name);
    }
    run.files.delete(entry.key.toLowerCase());
  }
  async function finishMove(run, old, entry) {
    if (old.entry.generated) await discard(run, old.entry);
    else {
      if (!entry.parent) throw new Error('A move needs two writable folders.');
      const { handle, parent } = old.entry;
      const previous = { handle, parent, name: handle.name, blob: old.file, key: '' };
      await discard(run, previous);
    }
    const asset = old.asset;
    if (asset.file !== old.file || !entry.parent) return;
    Object.assign(asset, {
      file: entry.blob,
      parent: entry.parent,
      handle: entry.handle,
      name: entry.name,
      path: entry.key,
    });
    if (asset.url?.startsWith('blob:')) URL.revokeObjectURL(asset.url);
    asset.url = URL.createObjectURL(entry.blob);
    if (!asset.temporary) {
      F.autosave();
      F.refresh();
    }
  }
  function pin(run, asset) {
    asset.temporary = true;
    F.assets.set(asset.id, asset);
    run.pins.add(asset.id);
  }
  function release(run, id) {
    if (!run.pins.has(id)) return;
    const asset = F.asset(id);
    if (asset?.url?.startsWith('blob:')) URL.revokeObjectURL(asset.url);
    F.assets.delete(id);
    run.pins.delete(id);
  }
  async function process(run, item, s, i, previous) {
    const plan = prepare(item, s, i, run);
    if (!plan) return { status: 'Skipped', paths: [] };
    const { state, isRender, config } = plan,
      { ctx, p } = state;
    const pending = [];
    const signal = run.abort.signal;
    const onProgress = (value) => {
      const fraction =
        (run.index * run.items.length + run.cursor + value) / (run.items.length * run.recipe.stages.length);
      for (const host of mounts) {
        const el = host.querySelector('progress[data-run]');
        if (el) el.value = fraction;
      }
    };
    let jpeg;
    if (!previous && s.type === 'check' && (s.checkPeak || s.checkSilent))
      await checkAudio(p, s, signal, onProgress);
    if (s.type === 'poster') {
      jpeg = await F.poster.make(p, posterOptions(plan, s, run.matches));
      if (s.embed) state.cover = jpeg;
    }
    let data = state.file;
    if (!previous && isRender) {
      let image;
      try {
        if (s.type === 'poster' && s.coverVideo) {
          image = await F.baseAsset(new File([jpeg], 'Artwork.jpg', { type: 'image/jpeg' }));
          pin(run, image);
          const track = { id: F.id(), name: 'Artwork', type: 'video' };
          p.tracks.unshift(track);
          p.clips.push({ ...F.makeClip(image, track.id, 0), duration: F.duration(p), fit: 'cover' });
        }
        data = await F.output.render(p, { ...config, cover: state.cover, signal, onProgress });
      } finally {
        if (image) release(run, image.id);
      }
    }
    if (!previous && s.output === 'tags')
      data = await F.output.remux(state.file, ctx.metadata, state.cover, signal, onProgress);
    signal.throwIfAborted();
    let temp,
      main,
      moveStarted = false;
    try {
      if (s.output !== 'pass') {
        if (!data) throw new Error('The source needs to be relinked.');
        main = previous ? run.files.get(previous.paths[0].toLowerCase()) : await put(run, ctx, ctx.name, data);
        pending.push(main);
        ctx.name = main.name;
      }
      if (!previous && jpeg && s.jpeg) pending.push(await put(run, ctx, stem(ctx.name) + '.jpg', jpeg));
      if (!previous && s.sidecar)
        pending.push(
          await put(
            run,
            ctx,
            stem(ctx.name) + '.json',
            new Blob([JSON.stringify(ctx, null, 2)], { type: 'application/json' })
          )
        );
      if (main) {
        // Materialise once per stage only when following stages need the resulting file.
        const actual =
          main.blob instanceof File && main.blob.name === main.name
            ? main.blob
            : new File([main.blob], main.name, { type: main.blob.type });
        if (isRender && i < run.recipe.stages.length - 1) {
          temp = await F.baseAsset(actual);
          if (!temp) throw new Error('Could not reopen the rendered output.');
          temp.id = F.id();
          pin(run, temp);
          const next = initial(temp, ctx.sequence);
          Object.assign(state, { p: next.p, type: next.type, hasAudio: next.hasAudio, asset: temp, dirty: false });
        }
        signal.throwIfAborted();
        if (s.output === 'move') {
          moveStarted = true;
          await finishMove(run, state, main);
        }
        Object.assign(state, { entry: main, bytes: actual.size, file: actual });
      }
      if (item.state.asset.id !== state.asset.id) release(run, item.state.asset.id);
      item.state = state;
      return { status: 'Done', paths: pending.map((e) => e.key) };
    } catch (e) {
      if (temp) release(run, temp.id);
      if (!previous && !moveStarted)
        for (const entry of pending.reverse()) await discard(run, entry).catch(() => {});
      throw e;
    }
  }

  async function start(test) {
    if (running()) return;
    if (!selected().length) return F.toast('Choose source files before running.');
    setupPending = true;
    try {
      await createJob(test);
    } finally {
      setupPending = false;
    }
  }
  async function createJob(test) {
    const recipe = freezeRecipe(editor.recipe);
    const inputs = test ? selected().slice(0, 1) : selected();
    const hasMove = recipe.stages.some((s) => s.output === 'move');
    if (
      !recipe.stages.some(
        (s) => s.output !== 'pass' || s.sidecar || (s.type === 'poster' && s.jpeg) || s.type === 'check'
      )
    ) {
      F.toast('Choose a media output or save a sidecar in at least one stage.');
      return;
    }
    for (const [n, a] of inputs.entries()) {
      const projected = inspectItem(a, n);
      const final = projected.filter((p) => p.state).at(-1);
      if (final?.state.dirty && projected.every((p) => !p.error) && !projected.some((p) => p.paths?.length)) {
        F.toast('Pending edits need a media output for ' + a.name);
        return;
      }
    }
    if (hasMove && !test) {
      if (
        !(await F.confirm(
          'Move stages remove their input files after verifying the destination. Apply the listed moves to this batch?'
        ))
      )
        return;
      // Request write permission during the user gesture before any later stage runs.
      const movers = inputs.filter((asset, i) => {
        const steps = inspectItem(asset, i);
        const first = steps.findIndex((step, index) => step.state && recipe.stages[index].output !== 'pass');
        return first >= 0 && recipe.stages[first].output === 'move';
      });
      const parents = new Set(movers.map((a) => a.parent).filter(Boolean));
      for (const dir of parents) {
        if ((await dir.requestPermission({ mode: 'readwrite' })) !== 'granted')
          throw new Error('Write access declined for ' + dir.name);
      }
    }
    if (test) for (const s of recipe.stages) if (s.output === 'move') s.output = 'copy';
    if (lastJob) for (const id of lastJob.pins) release(lastJob, id);
    job = {
      name: recipe.name,
      recipe,
      test,
      matches: clone(editor.matches),
      items: inputs.map(itemFor),
      destination: test ? null : editor.destination,
      policy: editor.policy,
      collision: editor.collision,
      index: 0,
      cursor: 0,
      files: new Map(),
      pins: new Set(),
      stop: false,
      pause: false,
      report: editor.report,
      started: new Date().toISOString(),
      running: false,
      recovery: !!(!test && editor.destination && editor.recovery && !hasMove),
    };
    lastJob = job;
    setupPending = false;
    checkpoint(job);
    return run(job);
  }
  // Recovery journals store the recipe, bindings and verified paths only.
  // Reconstruct timelines from original inputs and previously rendered media.
  function fingerprint(asset) {
    return {
      id: asset.id,
      name: asset.name,
      path: keyOf(asset),
      size: asset.file?.size,
      modified: asset.file?.lastModified,
    };
  }
  function checkpoint(active) {
    if (!active.recovery) return;
    if (active.index >= active.recipe.stages.length && !active.items.some((item) => item.error)) {
      if (F.get('workflowRecovery', null)?.started === active.started) F.set('workflowRecovery', null);
      return;
    }
    const ids = new Set(active.items.map((item) => item.original.id));
    for (const [key, m] of Object.entries(active.matches)) {
      if (m.soundId) ids.add(m.soundId);
      if (m.imageId) ids.add(m.imageId);
    }
    const bindings = [...ids]
      .map((id) => F.asset(id))
      .filter(Boolean)
      .map(fingerprint);
    const payload = {
      recipe: active.recipe,
      bindings,
      started: active.started,
      report: active.report,
      destination: active.destination.name,
      policy: active.policy,
      collision: active.collision,
      index: active.index,
      cursor: active.cursor,
      matches: active.matches,
      items: active.items.map((item) => ({
        id: item.original.id,
        error: item.error,
        next: item.next,
        history: item.history,
      })),
      files: [...active.files.values()].map((file) => ({
        key: file.key,
        size: file.blob.size,
        modified: file.blob.lastModified,
      })),
    };
    if (!F.set('workflowRecovery', payload)) active.recovery = false;
  }
  function recoveredAsset(binding) {
    const choices = media().filter(
      (a) =>
        a.name === binding.name &&
        a.file?.size === binding.size &&
        (a.sample !== undefined || a.file.lastModified === binding.modified)
    );
    return (
      choices.find((a) => a.id === binding.id) ||
      choices.find((a) => keyOf(a) === binding.path) ||
      (choices.length === 1 ? choices[0] : null)
    );
  }
  function recover() {
    const record = F.get('workflowRecovery', null);
    if (!record) return;
    const targets = new Map(record.bindings.map((binding) => [binding.id, recoveredAsset(binding)]));
    const missing = record.bindings.filter((binding) => !targets.get(binding.id));
    const modal = F.dialog(
      'Restore batch progress',
      `<div class="fw">
      ${head(record.recipe.name)}
      ${note('Started ' + new Date(record.started).toLocaleString() + ' · ' + record.files.length + ' saved outputs')}
      ${note(missing.length ? 'Import or relink the missing sources first. ' + missing.map((b) => b.path).join(', ') : 'Choose the same output folder. Fusideo will verify file sizes and modification dates before continuing.')}
      <div class="fw-row">${button('forget', 'Discard record', 'trash-2')}<span class="fw-spacer"></span>${missing.length ? '' : button('restore', 'Choose ' + record.destination, 'folder', 'primary')}</div>
      <p role="status"></p></div>`
    );
    const discardButton = modal.querySelector('[data-act="forget"]');
    discardButton.onclick = async () => {
      if (!(await F.confirm('Delete the local progress record?'))) return;
      F.set('workflowRecovery', null);
      modal.close();
      build();
    };
    if (missing.length) return;
    const choose = modal.querySelector('[data-act="restore"]');
    choose.onclick = async () => {
      choose.disabled = true;
      discardButton.disabled = true;
      const message = modal.querySelector('[role=status]');
      const active = {
        name: record.recipe.name,
        recipe: record.recipe,
        test: false,
        recovery: true,
        paused: true,
        report: record.report,
        started: record.started,
        index: record.index,
        cursor: record.cursor,
        policy: record.policy,
        collision: record.collision,
        files: new Map(),
        matches: {},
        pins: new Set(),
        abort: new AbortController(),
        running: false,
        pause: true,
        stop: false,
        items: [],
      };
      try {
        if (record.recipe.stages.some((s) => s.output === 'move'))
          throw new Error('Moving a source requires a fresh review.');
        const dir = await showDirectoryPicker({ mode: 'readwrite' });
        if (dir.name !== record.destination) throw new Error('Choose the original destination folder.');
        active.destination = dir;
        message.textContent = 'Checking previous outputs…';
        for (const saved of record.files) {
          const parts = saved.key.split('/'),
            name = parts.pop();
          let parent = dir;
          for (const folder of parts) parent = await parent.getDirectoryHandle(folder);
          const handle = await parent.getFileHandle(name);
          const blob = await handle.getFile();
          if (saved.size !== blob.size || saved.modified !== blob.lastModified)
            throw new Error('Changed file · ' + saved.key);
          active.files.set(saved.key.toLowerCase(), {
            generated: true,
            parent,
            handle,
            blob,
            key: saved.key,
            name,
          });
        }
        for (const [token, m] of Object.entries(record.matches)) {
          const id = token.slice(token.indexOf('-') + 1),
            prefix = token.slice(0, token.indexOf('-') + 1);
          if (!targets.get(id)) continue;
          active.matches[prefix + targets.get(id).id] = {
            ...m,
            soundId: targets.get(m.soundId)?.id,
            imageId: targets.get(m.imageId)?.id,
          };
        }
        for (const [n, data] of record.items.entries()) {
          const item = itemFor(targets.get(data.id), n);
          message.textContent = 'Restoring ' + item.original.name;
          for (let i = 0; i < data.next; i++) {
            const previous = data.history.find((entry) => entry.stage === i + 1 && entry.status === 'Done');
            if (previous) await process(active, item, active.recipe.stages[i], i, previous);
          }
          Object.assign(item, { history: data.history, error: data.error, next: data.next });
          active.items.push(item);
        }
        if (!modal.isConnected || !visible().length || running()) throw new Error('Closed.');
        job = lastJob = active;
        Object.assign(editor, {
          recipe: clone(active.recipe),
          destination: dir,
          matches: clone(active.matches),
          index: -1,
          selected: new Set(active.items.map((item) => item.original.id)),
        });
        modal.close();
        status();
      } catch (error) {
        for (const id of active.pins) release(active, id);
        message.textContent = error.name === 'AbortError' ? '' : error.message;
        choose.disabled = false;
        discardButton.disabled = false;
      }
    };
  }
  function log(run) {
    return {
      name: run.name,
      started: run.started,
      stages: run.recipe.stages.map((s) => s.name),
      items: run.items.map((item) => ({
        original: item.state.ctx.originalName,
        history: item.history,
        error: item.error,
        metadata: item.state.ctx.metadata,
        vars: item.state.ctx.vars,
      })),
    };
  }
  function logBlob(run) {
    return new Blob([JSON.stringify(log(run), null, 2)], { type: 'application/json' });
  }
  function exportLog(run) {
    F.download(logBlob(run), cleanPart(run.name) + '-report.json');
  }
  async function run(active) {
    if (active.running) return;
    active.running = true;
    active.abort = new AbortController();
    status();
    const steps = active.recipe.stages;
    try {
      while (active.index < steps.length) {
        const s = steps[active.index];
        while (active.cursor < active.items.length) {
          if (active.stop || active.pause) return;
          const item = active.items[active.cursor];
          if (item.error || item.next > active.index) {
            active.cursor++;
            continue;
          }
          status();
          try {
            const result = await process(active, item, s, active.index);
            item.history.push({ stage: active.index + 1, ...result });
            item.next = active.index + 1;
          } catch (error) {
            if (active.abort.signal.aborted) return;
            item.error = error.message || String(error);
            item.history.push({ stage: active.index + 1, status: 'Failed', error: item.error });
            if (active.policy === 'stop') active.pause = true;
          }
          active.cursor++;
          checkpoint(active);
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        active.index++;
        active.cursor = 0;
        if (s.pause && active.index < steps.length) active.pause = true;
      }
      active.pause = false;
      for (const item of active.items) {
        if (item.next !== steps.length || item.error) continue;
        if (item.state.asset) release(active, item.state.asset.id);
        item.state = { ctx: item.state.ctx };
      }
      if (active.destination && active.report) {
        try {
          await put(active, { folder: '' }, cleanPart(active.name) + '-report.json', logBlob(active));
        } catch (error) {
          F.toast('Save the report manually. ' + error.message);
        }
      }
    } finally {
      active.running = false;
      checkpoint(active);
      status();
      if (
        !visible().some(
          (host) => ['workflows', 'queue'].includes(host.dataset.fdKind) && host.getClientRects().length
        )
      )
        F.toast(
          'Workflow ' +
            (active.pause ? 'paused' : active.stop ? 'stopped' : 'finished') +
            ' · reopen Workflows for results'
        );
    }
  }
  function status() {
    if (!job) return;
    const entered = page !== 'status';
    page = 'status';
    if (entered || !job.running) return renderAll(true);
    for (const el of visible()) {
      if (['queue', 'workflows', 'conflicts'].includes(el.dataset.fdKind)) renderDock(el);
    }
  }
  function drawStatus(el, active) {
    const steps = active.recipe.stages,
      count = active.items.length;
    const failures = active.items.filter((x) => x.error).length;
    const complete = active.index >= steps.length;
    const subtitle = complete
      ? 'Complete'
      : active.stop
        ? 'Stopped'
        : active.pause
          ? active.running
            ? 'Pausing after this item'
            : 'Paused'
          : 'Processing';
    const progress = (active.index * count + active.cursor) / (steps.length * count);
    const stageLine = complete
      ? `${count - failures} completed · ${failures} flagged`
      : `Stage ${active.index + 1} of ${steps.length} · ${steps[active.index].name} · ${Math.min(active.cursor + 1, count)}/${count}`;
    const lines = active.items
      .map((item, i) => {
        const previous = item.history.at(-1);
        const results = item.history.flatMap((event) => event.paths || []);
        const busy = active.running && active.cursor === i;
        const state = item.error
          ? 'Flagged'
          : busy
            ? 'Processing'
            : item.next === steps.length
              ? 'Complete'
              : item.next
                ? 'Stage ' + item.next + ' done'
                : 'Queued';
        const message = item.error
          ? `<span class="fw-bad">${esc(item.error)}</span>`
          : results.map((p) => `<div class="fw-path">${esc(p)}</div>`).join('');
        return `<tr><td>${esc(item.state.ctx.originalName)}</td><td class="${item.error ? 'fw-bad' : busy || item.next === steps.length ? 'fw-ok' : ''}">${state}</td><td>${message || esc(previous?.status || '')}</td></tr>`;
      })
      .join('');
    const actions = [];
    if (active.running) {
      actions.push(
        button('pause', active.pause ? 'Continue' : 'Pause after item', active.pause ? 'play' : 'pause'),
        button('cancel', 'Stop', 'square')
      );
    } else {
      actions.push(
        button(el.dataset.fdKind === 'workflows' ? 'builder' : 'openBuilder', 'Edit workflow', 'settings-2')
      );
      if (complete || active.stop || failures) actions.push(button('log', 'Report', 'file-text'));
      if (failures) actions.push(button('retry', 'Retry failed', 'refresh-cw'));
      if (!complete) actions.push(button(active.stop ? 'retry' : 'resume', 'Resume', 'play', 'primary'));
      if (!active.destination && active.files.size)
        actions.push(button('download', 'Download ZIP', 'download', 'primary'));
    }
    const offset = el.querySelector('.fw-cards')?.scrollTop;
    el.innerHTML =
      head((active.test ? 'Test · ' : '') + active.name, `<span class="fw-ok">${subtitle}</span>`) +
      `<div class="fw-summary">${esc(stageLine)}</div><progress data-run value="${progress}" max="1"></progress>
        <div class="fw-cards"><table class="fw-table"><thead><tr><th style="width:32%">Source</th><th style="width:21%">Status</th><th>Results</th></tr></thead><tbody>${lines}</tbody></table></div>` +
      note(
        active.destination
          ? `Verified outputs · ${active.destination.name}`
          : 'Outputs stay in this tab until you download them or start another run.'
      ) +
      `<div class="fw-foot">${actions.join('')}</div>`;
    if (offset) el.querySelector('.fw-cards').scrollTop = offset;
  }
  async function download(active) {
    if (active.packing) return;
    active.packing = true;
    try {
      const entries = [...active.files.values()];
      if (active.report) {
        let key = 'Fusideo-report.json';
        while (active.files.has(key.toLowerCase())) key = '_' + key;
        entries.push({ key, blob: logBlob(active) });
      }
      if (
        entries.some((e) => e.blob.size >= 4294967295) ||
        entries.reduce((n, e) => n + e.blob.size + 512, 0) > 4294967295
      )
        throw new Error('Use a destination folder for batches over 4 GB.');
      const parts = [];
      const stream = new fflate.Zip((err, data) => {
        if (err) throw err;
        parts.push(data);
      });
      for (const { key, blob } of entries) {
        const part = new fflate.ZipPassThrough(key);
        stream.add(part);
        const reader = blob.stream().getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          part.push(value, false);
        }
        part.push(new Uint8Array(), true);
      }
      stream.end();
      F.download(
        new Blob(parts, { type: 'application/zip' }),
        cleanPart(active.name) + (active.test ? '-test' : '') + '.zip'
      );
    } finally {
      active.packing = false;
    }
  }
  // All docks edit one draft. A running batch uses an immutable snapshot of that draft.
  function renderAll(keep = false, except) {
    for (const el of visible()) if (el !== except) renderDock(el, keep);
  }
  function renderDock(el, keep = true) {
    const kind = el.dataset.fdKind;
    const scroll = keep ? el.scrollTop : 0;
    const currentJob = job || lastJob;
    if (kind === 'workflows') {
      if (page === 'status' && job) drawStatus(el, job);
      else if (page === 'review' && selected().length) drawReview(el, keep);
      else drawBuilder(el, keep);
    } else if (kind === 'rehearsal') {
      el.innerHTML = rehearsal(el);
    } else if (kind === 'queue') {
      if (currentJob) drawStatus(el, currentJob);
      else
        el.innerHTML =
          head('Ready to process') +
          note(selected().length + ' selected · ' + stages().length + ' stages') +
          row(
            button('openBuilder', 'Choose workflow', 'workflow') +
              (F.get('workflowRecovery', null) ? button('recover', 'Recover run', 'history') : '') +
              (selected().length ? button('openReview', 'Review batch', 'list-checks', 'primary') : '')
          );
    } else {
      el.innerHTML = running()
        ? head('Batch in progress') +
          note('The current run uses the reviewed settings.') +
          (currentJob ? reportIssues(currentJob) : '')
        : stageReport(el);
    }
    if (scroll) el.scrollTop = scroll;
  }
  // Rehearsal uses the planner and in-memory previews only. It has no queue or write operation.
  function rehearsal(el) {
    const inputs = selected();
    const detail = el.dataset.fdDetail;
    const targets = new Map();
    const chains = inputs.map((file, n) => inspectItem(file, n));
    const operations = stages();
    let blocked = 0;
    let repeated = 0;
    for (const chain of chains) {
      if (chain.some((plan) => plan.error)) blocked++;
      for (const step of chain)
        for (const path of step.paths || []) {
          const key = path.toLowerCase();
          if (targets.has(key)) repeated++;
          targets.set(key, (targets.get(key) || 0) + 1);
        }
    }
    const summary =
      head(editor.recipe.name, '<span class="fw-ok">Preview only</span>') +
      row(
        button('timelineSelection', 'Use selected clips', 'film') +
          button('refreshPlan', 'Recalculate', 'refresh-cw')
      ) +
      note(
        'Rehearsal previews stay in memory. Existing destination files are checked only when a real batch writes its outputs.'
      );
    if (!inputs.length) return summary + note('Select clips on the timeline or choose inputs in Workflows.');
    const all = Object.fromEntries(operations.map((step, i) => [i, i + 1 + '. ' + step.name]));
    const focus = Object.hasOwn(all, el.stageFocus) ? el.stageFocus : '';
    const summaryCounts =
      inputs.length + ' sources · ' + operations.length + ' stages · ' + targets.size + ' distinct paths';
    let result =
      summary +
      '<div class="fw-summary">' +
      esc(summaryCounts) +
      '</div>' +
      row(
        '<select aria-label="Rehearse stage" data-rehearse>' +
          options({ '': 'All stages', ...all }, focus) +
          '</select>' +
          '<label class="fw-check"><input data-flagged type="checkbox" ' +
          checked(el.onlyFlags) +
          '>Issues only</label>'
      ) +
      note(
        blocked +
          ' blocked · ' +
          repeated +
          ' repeated paths · ' +
          (editor.collision === 'fail' ? 'stop on collision' : 'add a number on collision')
      );
    let shown = 0;
    operations.forEach((step, i) => {
      if (focus !== '' && +focus !== i) return;
      const rows = [];
      inputs.forEach((a, n) => {
        const chain = chains[n];
        const plan = chain[i];
        const conflicts = (plan?.paths || []).filter((path) => targets.get(path.toLowerCase()) > 1);
        if (el.onlyFlags && !plan?.error && !conflicts.length) return;
        const prior =
          step.source === 'original'
            ? null
            : chain
                .slice(0, i)
                .filter((p) => p.state)
                .at(-1)?.state.ctx;
        const source = prior ? pathOf(prior.folder, prior.name) : keyOf(a);
        let content = head(source);
        if (!plan) content += note('Blocked by an earlier stage');
        else if (plan.error) content += '<span class="fw-bad">' + esc(plan.error) + '</span>';
        else if (plan.skip) content += note('Skipped by filter');
        else {
          const ctx = plan.state.ctx;
          content += (plan.paths.length ? plan.paths : ['Pass as ' + pathOf(ctx.folder, ctx.name)])
            .map((path) => '<div class="fw-path">' + esc(path) + '</div>')
            .join('');
          if (conflicts.length)
            content += '<span class="fw-bad">Repeated target · ' + esc(conflicts.join(', ')) + '</span>';
          if (step.output === 'move') content += note('A real run removes the original input after verification.');
          if (step.type === 'mix') {
            const match = paired(step, a, i, editor.matches);
            content += note('Audio · ' + F.asset(match.soundId)?.name + ' · offset ' + match.offset + ' s');
          }
          if (detail !== 'simple') {
            let info = str(ctx.duration, 3) + ' s';
            if (plan.isRender && ['mp4', 'webm'].includes(step.output))
              info += ' · ' + plan.config.width + ' × ' + plan.config.height + ' · ' + plan.config.fps + ' fps';
            content += note(info);
            const before = prior?.metadata || a.metadata || {};
            const after = ctx.metadata || {};
            const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
              (k) => before[k] !== after[k]
            );
            if (changed.length)
              content +=
                '<details ' +
                (detail === 'professional' ? 'open' : '') +
                '><summary>' +
                changed.length +
                ' metadata changes</summary>' +
                changed
                  .map(
                    (k) =>
                      '<div class="fw-diff"><b>' +
                      esc(k) +
                      '</b><span>' +
                      esc(before[k] ?? '∅') +
                      ' → ' +
                      esc(after[k] ?? '∅') +
                      '</span></div>'
                  )
                  .join('') +
                '</details>';
          }
          if (step.output === 'pass' && i === operations.length - 1 && plan.state.dirty)
            content += note('Final edits need a media output to be saved.');
          content += row(
            button(
              'preview',
              step.type === 'poster' ? 'Preview image' : 'Preview this stage',
              'eye',
              '',
              'data-number="' + n + '" data-step="' + i + '"'
            )
          );
        }
        shown++;
        rows.push('<div class="fw-card">' + content + '</div>');
      });
      if (rows.length) result += head(i + 1 + '. ' + step.name, note(outputs[step.output])) + rows.join('');
    });
    return result + (shown ? '' : note('No issues in this selection.'));
  }
  function reportIssues(active) {
    const errors = active.items.filter((x) => x.error);
    if (!errors.length) return '';
    return (
      head('Run issues · ' + errors.length) +
      errors
        .map(
          (item) =>
            '<div class="fw-card">' +
            head(keyOf(item.original)) +
            '<span class="fw-bad">' +
            esc(item.error) +
            '</span></div>'
        )
        .join('') +
      row(
        button('log', 'Report', 'file-text') +
          (!active.running ? button('retry', 'Retry failed', 'refresh-cw') : '')
      )
    );
  }
  function stageReport(el) {
    const kind = el.dataset.fdKind;
    const detail = el.dataset.fdDetail;
    const inputs = selected();
    const selectedStage = Math.max(0, editor.index);
    const mixIndex = current()?.type === 'mix' ? selectedStage : stages().findIndex((s) => s.type === 'mix');
    const index = kind === 'pairing' ? mixIndex : selectedStage;
    const s = stages()[index];
    const label = editor.recipe.name + ' · ' + inputs.length + ' selected';
    let out =
      head(label, button('openBuilder', 'Workflow', 'workflow')) +
      row(
        button('timelineSelection', 'Use selected clips', 'film') +
          button('chooseSources', 'Choose files', 'files')
      );
    if (kind === 'conflicts' && lastJob) out += reportIssues(lastJob);
    if (kind === 'metadata')
      out += row(button('projectTags', 'Project metadata', 'tags') + button('addTags', 'Add tag stage', 'plus'));
    if (kind === 'pairing' && !s)
      return (
        out +
        note('Pair each selected source with audio from the library. Check the matches before rendering.') +
        row(button('addMix', 'Add pairing stage', 'plus', 'primary'))
      );
    if (kind !== 'conflicts') {
      const steps = Object.fromEntries(
        stages()
          .map((v, i) => [i, i + 1 + '. ' + v.name])
          .filter(([i]) => kind !== 'pairing' || stages()[i].type === 'mix')
      );
      out += '<label class="field">Stage<select data-switch>' + options(steps, index) + '</select></label>';
    }
    if (kind === 'names') {
      out += grid(
        '<label class="field">Filename without extension<input data-rename="pattern" value="' +
          esc(s.pattern) +
          '"></label><label class="field">Target folder<input data-rename="folder" value="' +
          esc(s.folder) +
          '"></label>'
      );
      if (detail !== 'simple')
        out += row(
          button('sequence', 'Number each file', 'list-ordered') + button('editBlocks', 'Rules', 'blocks')
        );
    }
    if (kind === 'metadata')
      out +=
        row(button('editBlocks', 'Edit rules', 'blocks') + button('tagJson', 'Save comparison', 'download')) +
        note(
          s.output === 'copy'
            ? 'Copy preserves file bytes. Choose a tag rewrite or enable a JSON sidecar to save changes.'
            : 'Current output · ' + outputs[s.output]
        );
    if (kind === 'pairing') {
      out += row(
        button('stageOptions', 'Pairing method', 'settings-2') +
          button('clearPairs', 'Reset matches', 'rotate-ccw')
      );
    }
    if (!inputs.length) return out + note('Select sources in the timeline or workflow.');
    const plans = inputs.map((a, n) => inspectItem(a, n));
    const collisions = new Map();
    for (const chain of plans)
      for (const plan of chain)
        for (const path of plan.paths || []) {
          const key = path.toLowerCase();
          collisions.set(key, (collisions.get(key) || 0) + 1);
        }
    const duplicate = (plan) => plan?.paths?.filter((x) => collisions.get(x.toLowerCase()) > 1) || [];
    if (kind === 'conflicts') {
      const reports = [];
      for (const [n, chain] of plans.entries()) {
        chain.forEach((plan, i) => {
          const dups = duplicate(plan);
          if (!dups.length && !plan.error) return;
          const issue = plan.error || 'Repeated target · ' + dups.join(', ');
          const fix = stages()[i].type === 'mix' ? matchControls(stages()[i], i, inputs[n]) : '';
          reports.push(
            '<div class="fw-card">' +
              head(keyOf(inputs[n])) +
              note(i + 1 + '. ' + stages()[i].name) +
              '<span class="fw-bad">' +
              esc(issue) +
              '</span>' +
              fix +
              row(
                button('stageOptions', 'Edit stage', 'settings-2', '', 'data-idx="' + i + '"') +
                  button('skipSource', 'Exclude source', 'minus', '', 'data-idx="' + n + '"')
              ) +
              '</div>'
          );
        });
      }
      out +=
        head('Planned conflicts · ' + reports.length) +
        '<label class="field">Existing filenames<select data-mode="collision">' +
        options({ suffix: 'Add a number', fail: 'Flag the conflict' }, editor.collision) +
        '</select></label>' +
        note('Planned paths are checked here. Existing files in the chosen folder are checked at write time.') +
        reports.join('');
    } else {
      out += inputs
        .map((a, n) => {
          const chain = plans[n];
          const plan = chain[index] || chain.at(-1);
          let info = '';
          if (kind === 'pairing') {
            const match = paired(s, a, index, editor.matches);
            const source = F.asset(match.soundId);
            if (source && detail !== 'simple') {
              const delta = source.duration + match.offset - a.duration;
              info += note(
                'Video or source · ' +
                  str(a.duration) +
                  ' s · paired audio ' +
                  (delta >= 0 ? '+' : '') +
                  str(delta) +
                  ' s after offset'
              );
            }
            info += matchControls(s, index, a);
          }
          if (plan?.error) info += '<span class="fw-bad">' + esc(plan.error) + '</span>';
          else if (plan?.skip) info += note('Skipped by stage filter');
          else if (plan?.state) {
            if (kind === 'names') {
              const path = pathOf(plan.state.ctx.folder, plan.state.ctx.name);
              info += '<div class="fw-path">' + esc(path) + '</div>';
              if (duplicate(plan).length) info += '<span class="fw-bad">Repeated output path</span>';
              if (detail === 'professional')
                info += chain
                  .map((step, i) =>
                    step.state
                      ? note(
                          i + 1 + '. ' + stages()[i].name + ' → ' + (step.paths.join(', ') || step.state.ctx.name)
                        )
                      : ''
                  )
                  .join('');
            } else if (kind === 'metadata') {
              const before = a.metadata || {},
                after = plan.state.ctx.metadata || {};
              const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
                (key) => detail === 'professional' || before[key] !== after[key]
              );
              info +=
                keys
                  .map(
                    (key) =>
                      '<div class="fw-diff"><b>' +
                      esc(key) +
                      '</b><span>' +
                      esc(before[key] ?? '∅') +
                      ' → ' +
                      esc(after[key] ?? '∅') +
                      '</span></div>'
                  )
                  .join('') || note('No tag changes');
            } else
              info += row(
                button('preview', 'Audition pair', 'play', '', 'data-number="' + n + '" data-step="' + index + '"')
              );
          }
          return '<div class="fw-card">' + head(keyOf(a)) + info + '</div>';
        })
        .join('');
    }
    return out + row(button('openReview', 'Review batch', 'list-checks', 'primary'));
  }
  function showEditor(reviewMode = false) {
    if (!view() || !view().getClientRects().length) open();
    if (reviewMode) return review();
    job = null;
    build();
  }
  async function dockCommand(el, btn) {
    const action = btn.dataset.act;
    const target =
      el.dataset.fdKind === 'pairing' && current()?.type !== 'mix'
        ? stages().findIndex((s) => s.type === 'mix')
        : Math.max(0, editor.index);
    if (['pause', 'resume', 'retry', 'cancel', 'download', 'log'].includes(action)) {
      if (action === 'log') return exportLog(lastJob);
      if (action === 'download') return download(lastJob);
      job = lastJob;
      if (!job) return;
    } else if (running() && action !== 'preview' && action !== 'refreshPlan')
      return F.toast('Wait for the running batch to finish.');
    switch (action) {
      case 'refreshPlan':
        return renderDock(el);
      case 'expandEditor':
        el.expanded = true;
        return renderDock(el);
      case 'openBuilder':
        return showEditor();
      case 'openReview':
        return showEditor(true);
      case 'chooseSources':
        editor.index = -1;
        return showEditor();
      case 'timelineSelection':
        editor.selected = draft().selected;
        break;
      case 'skipSource':
        editor.selected.delete(selected()[+btn.dataset.idx].id);
        break;
      case 'clearPairs':
        for (const token of Object.keys(editor.matches))
          if (token.startsWith(target + '-')) delete editor.matches[token];
        break;
      case 'addTags': {
        const value = stage('organise');
        value.name = 'Update tags';
        value.output = 'tags';
        value.sidecar = true;
        editor.index = stages().push(value) - 1;
        build();
        return act('rules', btn);
      }
      case 'addMix': {
        const value = stage('mix');
        const main = stages().findIndex((step) => ['mp4', 'webm', 'wav', 'm4a', 'mp3'].includes(step.output));
        const pos = main < 0 ? stages().length : main;
        if (main < 0) value.output = 'mp4';
        stages().splice(pos, 0, value);
        editor.index = pos;
        editor.matches = {};
        break;
      }
      case 'stageOptions':
        editor.index = +(btn.dataset.idx ?? target);
        return showEditor();
      case 'editBlocks':
        editor.index = target;
        return act('rules', btn);
      case 'sequence': {
        const chosen = stages()[target];
        if (!String(chosen.pattern).includes('{sequence'))
          chosen.pattern = (chosen.pattern || '{name}') + '_{sequence:03}';
        break;
      }
      case 'projectTags':
        return F.output.metadata();
      case 'tagJson': {
        const data = selected().map((a, i) => {
          const chain = inspectItem(a, i, target),
            step = chain.at(-1);
          return {
            source: keyOf(a),
            before: a.metadata || {},
            after: step.state?.ctx.metadata,
            error: step.error,
            skipped: step.skip,
          };
        });
        return F.download(
          new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
          'Fusideo-tags.json'
        );
      }
      default:
        return act(action, btn);
    }
    job = null;
    build(true);
  }
  function mount(root, kind, detail, modal = false) {
    editor ||= draft();
    if (!running()) {
      for (const id of editor.selected) if (!F.asset(id)) editor.selected.delete(id);
      if (page === 'review' && !editor.selected.size) page = 'builder';
    }
    const el = root.ownerDocument.createElement('div');
    el.className = modal ? 'fw' : 'fw fd-panel';
    el.dataset.fdDetail = detail;
    el.dataset.fdKind = kind;
    root.append(el);
    mounts.add(el);
    el.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-act]');
      if (button) dockCommand(el, button).catch(F.error);
    });
    el.addEventListener('input', (event) => change(event.target, true));
    el.addEventListener('change', (event) => {
      const input = event.target;
      if (input.matches('[data-rehearse],[data-flagged]')) {
        if (input.matches('[data-rehearse]')) el.stageFocus = input.value;
        else el.onlyFlags = input.checked;
        renderDock(el);
      } else if (input.matches('[data-switch]')) {
        editor.index = +input.value;
        build(true);
      } else if (input.dataset.rename) {
        stages()[Math.max(0, editor.index)][input.dataset.rename] = input.value;
        build(true);
      } else {
        change(input);
        if (input.isConnected) renderAll(true, el);
      }
    });
    const refresh = () => {
      if (!running()) {
        for (const id of editor.selected) if (!F.asset(id)) editor.selected.delete(id);
        if (!editor.selected.size && page === 'review') page = 'builder';
      }
      if (!el.contains(el.ownerDocument.activeElement)) renderDock(el);
    };
    root.addEventListener('refresh', refresh);
    renderDock(el);
    return () => {
      root.removeEventListener('refresh', refresh);
      mounts.delete(el);
      el.remove();
    };
  }
  async function inspectOutput(file, settings, signal, progress) {
    const result = { name: file.name, bytes: file.size, checks: [], warnings: [], samples: [] };
    if (/^image\//.test(file.type)) {
      const image = await createImageBitmap(file);
      try {
        result.size = image.width + ' × ' + image.height;
        result.checks.push('Image decoded · ' + result.size);
      } finally {
        image.close();
      }
      return result;
    }
    const input = new MB.Input({
      formats: MB.ALL_FORMATS.filter((f) => f !== MB.HLS),
      source: new MB.BlobSource(file),
    });
    try {
      const [video, audio, duration] = await Promise.all([
        input.getPrimaryVideoTrack(),
        input.getPrimaryAudioTrack(),
        input.computeDuration(),
      ]);
      signal.throwIfAborted();
      if (!video && !audio) throw Error('No media streams.');
      if (!Number.isFinite(duration) || duration <= 0) throw Error('Invalid duration.');
      result.duration = duration;
      result.checks.push(str(duration, 3) + ' s · ' + str(file.size / 1e6) + ' MB');
      if (settings.duration && Math.abs(duration - settings.duration) > 0.1)
        result.warnings.push('Duration differs from project by ' + str(duration - settings.duration, 3) + ' s');
      if (video) {
        result.size = (await video.getDisplayWidth()) + ' × ' + (await video.getDisplayHeight());
        result.checks.push('Picture · ' + result.size);
        const count = settings.deep ? 12 : 3;
        const sink = new MB.CanvasSink(video, { width: 96 });
        for (let i = 0; i < count; i++) {
          signal.throwIfAborted();
          const t = ((i + 0.5) * duration) / count;
          const frame = await sink.getCanvas(t);
          if (!frame) {
            result.warnings.push('No frame at ' + str(t) + ' s');
            continue;
          }
          const canvas = frame.canvas;
          const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          let dark = 0;
          for (let n = 0; n < pixels.length; n += 4)
            if (pixels[n] < 16 && pixels[n + 1] < 16 && pixels[n + 2] < 16) dark++;
          if (dark * 4 > pixels.length * 0.95) result.warnings.push('Dark frame at ' + str(t) + ' s');
          result.samples.push(str(t, 3));
          progress(((i + 1) / count) * 0.4);
        }
        result.checks.push(result.samples.length + ' frames decoded');
      }
      if (audio) {
        result.channels = await audio.getNumberOfChannels();
        result.sampleRate = await audio.getSampleRate();
        const peaks = Array(result.channels).fill(0);
        const sink = new MB.AudioBufferSink(audio);
        let count = 0;
        const span = Math.min(1.5, duration / 3);
        const ranges = settings.deep
          ? [[0, duration]]
          : [0, 0.5, 1].map((p) => [p * (duration - span), p * (duration - span) + span]);
        for (const [start, end] of ranges) {
          for await (const { buffer, timestamp } of sink.buffers(start, end)) {
            signal.throwIfAborted();
            const levels = F.sound.meters(buffer);
            for (let n = 0; n < peaks.length; n++) peaks[n] = Math.max(peaks[n], levels[n] || 0);
            count++;
            if (count % 12 === 0) progress(Math.max(0, Math.min(1, 0.4 + (timestamp / duration) * 0.6)));
          }
        }
        if (!count) result.warnings.push('No audio decoded');
        result.peakDB = peaks.map((v) => (v ? str(20 * Math.log10(v), 1) : '−∞'));
        result.checks.push(
          result.channels + ' channels · ' + result.sampleRate + ' Hz',
          (settings.deep ? 'Full audio' : 'Audio samples') + ' · ' + result.peakDB.join(' / ') + ' dBFS peak'
        );
        if (Math.max(...peaks) < 0.001) result.warnings.push('Audio below −60 dBFS in checked regions');
        if (Math.max(...peaks) >= 1) result.warnings.push('Audio reaches 0 dBFS');
      }
      if (settings.channels && settings.channels !== result.channels)
        result.warnings.push('Expected ' + settings.channels + ' audio channels');
      if (!audio) result.checks.push('No audio stream');
      if (!video) result.checks.push('Audio only');
      if (settings.detail === 'professional') {
        result.metadata = await F.output.probe(file);
        result.artwork = !!(await F.output.art(file).catch(() => null));
        result.checks.push(
          Object.keys(result.metadata).length +
            ' tags · ' +
            (result.artwork ? 'embedded artwork' : 'no readable cover')
        );
      }
      return result;
    } finally {
      input.dispose();
    }
  }
  function mountInspection(root, detail) {
    const panel = root.ownerDocument.createElement('div');
    root.append(panel);
    panel.className = 'fw fd-panel';
    panel.dataset.fdDetail = detail;
    const professional = detail === 'professional';
    panel.innerHTML =
      head('Inspect saved media') +
      note('Decode local files and check sampled frames and audio levels.') +
      '<input type="file" hidden multiple data-pick accept="video/*,audio/*,image/*,.mkv,.mov">' +
      (detail !== 'simple'
        ? grid(
            '<label class="field">Expected audio<select data-channels><option value="">Any</option><option value="1">Mono</option><option value="2">Stereo</option><option value="6">5.1</option><option value="8">7.1</option></select></label>'
          ) +
          row('<label class="fw-check"><input data-duration type="checkbox">Match project duration ±0.1 s</label>')
        : '') +
      (professional
        ? row(
            '<label class="fw-check"><input type="checkbox" data-deep>Scan full audio and sample 12 frames</label>'
          )
        : '') +
      row(
        '<button class="primary" data-files>Open local files</button><button data-clips>Selected clips</button><button data-outputs>Batch results</button>'
      ) +
      '<div class="fw-row"><button data-abort hidden>Stop</button><button data-report hidden>Save report</button><span class="fw-detail" role="status"></span></div><progress hidden max="1"></progress><div class="fw-checks"></div>';
    const get = (q) => panel.querySelector(q);
    const progress = get('progress'),
      status = get('[role=status]'),
      results = get('.fw-checks');
    let controller;
    let reports = [];
    async function scan(files) {
      if (!files.length) return F.toast('Choose linked clips or finish a batch first.');
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      reports = [];
      results.replaceChildren();
      const settings = {
        detail,
        deep: get('[data-deep]')?.checked,
        duration: get('[data-duration]')?.checked ? F.duration() : null,
        channels: Number(get('[data-channels]')?.value),
      };
      get('[data-abort]').hidden = progress.hidden = false;
      get('[data-report]').hidden = true;
      for (const [i, file] of files.entries()) {
        if (signal.aborted) return;
        status.textContent = i + 1 + ' / ' + files.length + ' · ' + file.name;
        progress.value = i / files.length;
        let report;
        try {
          report = await inspectOutput(file, settings, signal, (p) => {
            if (!signal.aborted) progress.value = (i + p) / files.length;
          });
        } catch (error) {
          report = { name: file.name, checks: [], warnings: [error.message] };
        }
        if (signal.aborted) return;
        reports.push(report);
        const card = panel.ownerDocument.createElement('div');
        card.className = 'fw-card';
        card.innerHTML =
          head(report.name) +
          report.checks.map(note).join('') +
          (report.warnings.length
            ? report.warnings.map((text) => '<span class="fw-bad">' + esc(text) + '</span>').join('')
            : '<span class="fw-ok">Checks passed</span>') +
          (report.metadata
            ? '<details><summary>Media tags</summary><pre>' +
              esc(JSON.stringify(report.metadata, null, 2)) +
              '</pre></details>'
            : '');
        results.append(card);
        get('[data-report]').hidden = false;
      }
      status.textContent =
        reports.length + ' checked · ' + reports.filter((r) => r.warnings.length).length + ' flagged';
      get('[data-abort]').hidden = progress.hidden = true;
    }
    get('[data-files]').onclick = () => get('[data-pick]').click();
    get('[data-pick]').onchange = (evt) => {
      const files = [...evt.target.files];
      evt.target.value = '';
      scan(files).catch(F.error);
    };
    get('[data-clips]').onclick = () =>
      scan([...draft().selected].map((id) => F.asset(id)?.file).filter(Boolean)).catch(F.error);
    get('[data-outputs]').onclick = () => {
      if (running()) return F.toast('Wait for the active batch to finish.');
      const files = [...(lastJob?.files.values() || [])]
        .filter((f) => !f.name.endsWith('.json'))
        .map((f) => new File([f.blob], f.name, { type: f.blob.type }));
      scan(files).catch(F.error);
    };
    get('[data-abort]').onclick = () => {
      controller?.abort();
      status.textContent = 'Stopped';
      get('[data-abort]').hidden = progress.hidden = true;
    };
    get('[data-report]').onclick = () =>
      F.download(
        new Blob([JSON.stringify(reports, null, 2)], { type: 'application/json' }),
        'Fusideo-inspection.json'
      );
    return () => {
      controller?.abort();
      panel.remove();
    };
  }

  F.flows = {
    open: () => open(),
    fromClip: (clip) => open(clip || F.clip()),
    running,
    canLeave: () => !running(),
  };
  F.delivery = (root, kind, detail = 'professional') => {
    const clean = ['thumbnail', 'frames'].includes(kind)
      ? F.poster.mount(root, kind, detail)
      : kind === 'quality'
        ? mountInspection(root, detail)
        : mount(root, kind, detail);
    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      clean();
      root.removeEventListener('dispose', dispose);
    };
    root.addEventListener('dispose', dispose);
    return dispose;
  };
})();
