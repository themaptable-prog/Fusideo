/* Fusideo • Source, story, narration and review components. */
(() => {
  'use strict';
  const F = window.F;
  const { esc, icon, time } = F;
  const frame = () => 1 / F.p.fps;
  const round = (n) => Math.round(n * F.p.fps) / F.p.fps;
  const end = (c) => c.start + c.duration;
  const sortTime = (a, b) => a.start - b.start;
  const captionList = () => F.p.clips.filter((c) => c.caption).sort(sortTime);
  const byId = (id) => F.p.clips.find((c) => c.id === id);
  const sources = () => [...F.assets.values()].filter((a) => !a.offline && !a.temporary && a.file);
  const title = (c) => c.storyLabel || c.text || F.asset(c.assetId)?.name || 'Drawing';
  const note = (msg) => '<p class="st-note">' + esc(msg) + '</p>';
  const toolbar = (...buttons) => '<div class="st-tools">' + buttons.join('') + '</div>';
  const button = (action, label, symbol = '', id = '', primary = false) =>
    '<button type="button" class="' +
    (primary ? 'primary' : '') +
    '" data-st="' +
    action +
    '" data-id="' +
    esc(id) +
    '">' +
    (symbol ? icon(symbol) : '') +
    esc(label) +
    '</button>';
  const num = (id, label, value, min = 0, max = 864000, step = 0.001) =>
    '<label>' +
    esc(label) +
    '<input type="number" data-field="' +
    id +
    '" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" value="' +
    +value.toFixed(4) +
    '"></label>';
  const select = (id, label, options, active) =>
    '<label>' +
    esc(label) +
    '<select data-field="' +
    id +
    '">' +
    options
      .map(
        ([value, text]) =>
          '<option value="' +
          esc(value) +
          '" ' +
          (String(value) === String(active) ? 'selected' : '') +
          '>' +
          esc(text) +
          '</option>'
      )
      .join('') +
    '</select></label>';
  const entries = (list) => list.map((a) => [a.id, a.name]);
  const upload = () => button('import', 'Add files', 'plus');
  const play = () => button('play', 'Play / pause', 'play');
  const help = (text, control = upload()) => note(text) + toolbar(control);
  const stamp = (at) => '<time>' + time(at) + '</time>';
  const input = (id, name, value = '', type = 'text') =>
    '<label>' +
    esc(name) +
    '<input type="' +
    type +
    '" data-field="' +
    id +
    '" value="' +
    esc(value) +
    '"></label>';
  const localURL = (value) => (/^(blob:|data:image\/)/.test(value) ? esc(value) : '');
  function jump(clip, at = clip.start) {
    F.pause();
    F.selected = new Set([clip.id]);
    F.seek(at);
    F.refresh();
  }
  function range(a, b, loop = false) {
    F.pause();
    F.a = Math.max(0, a);
    F.b = Math.min(F.duration(), b);
    F.loop = loop;
    F.seek(a);
    F.refresh();
    if (loop) F.play();
  }
  function checkEditable(c) {
    if (!c || !F.trackOf(c)) throw Error('Choose a clip first.');
    if (F.trackOf(c).locked) throw Error('Unlock this track to edit it.');
  }
  function layer(name, type = 'video') {
    const t = F.track(type, name);
    if (type === 'video') F.p.tracks.unshift(t);
    else F.p.tracks.push(t);
    return t;
  }
  function put(clips, reason) {
    if (!clips.length) return;
    F.p.clips.push(...clips);
    F.selected = new Set(clips.map((c) => c.id));
    F.t = clips[0].start;
    F.commit(reason);
  }
  function addRange(asset, first, last, start) {
    if (!asset || asset.offline) return F.relink();
    if (!(
      last - first >= frame() - 1e-7 &&
      first >= 0 &&
      (asset.type === 'image' || last <= asset.duration + 0.0001)
    ))
      throw Error('Choose at least one frame within the source.');
    const type = asset.type === 'audio' ? 'audio' : 'video';
    const t = F.p.tracks.filter((t) => t.type === type && !t.locked).at(-1);
    if (!t) throw Error('Choose an unlocked track.');
    start ??= F.duration({ clips: F.p.clips.filter((c) => c.trackId === t.id) });
    const clip = F.makeClip(asset, t.id, start);
    clip.in = first;
    clip.duration = last - first;
    put([clip], 'Add source range');
  }
  function mark(name, at, extra = {}) {
    (F.p.markers ||= []).push({ name, time: Math.min(F.duration(), Math.max(0, round(at))), ...extra });
  }
  function csv(name, rows) {
    const quote = (value) => {
      const str = String(value ?? '');
      return '"' + (/^[=+@\-\t\r]/.test(str) ? "'" : '') + str.replaceAll('"', '""') + '"';
    };
    F.download(
      new Blob([rows.map((row) => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv' }),
      name + '.csv'
    );
  }
  function insertText(text, caption = false, duration = 3) {
    const t =
      F.p.tracks.find(
        (t) => t.type === 'video' && t.storyType === (caption ? 'captions' : 'titles') && !t.locked
      ) || layer(caption ? 'Captions' : 'Text');
    t.storyType = caption ? 'captions' : 'titles';
    const c = Object.assign(F.makeClip(null, t.id, F.t), {
      text,
      caption,
      shadow: true,
      duration,
      fontSize: F.p.height * (caption ? 0.047 : 0.085),
      y: caption ? F.p.height * 0.35 : 0,
    });
    put([c], caption ? 'Add caption' : 'Add title');
  }
  function restack(list, ordered) {
    // Adjacent gaps stay in their original slots. Other tracks keep their time.
    const gaps = list.slice(1).map((c, i) => c.start - end(list[i]));
    if (gaps.some((n) => n < -0.00001)) throw Error('Resolve overlaps in Timeline before arranging these cards.');
    let at = list[0].start;
    for (const [index, clip] of ordered.entries()) {
      clip.start = at;
      at = end(clip) + (gaps[index] || 0);
    }
  }
  function fadeCards(clips, seconds) {
    for (const clip of clips) {
      clip.fx = (clip.fx || []).filter((fx) => !fx.storyFade);
      if (!seconds) continue;
      const fraction = Math.min(0.48, seconds / clip.duration);
      const key = (at, alpha) => ({ at, v: { alpha }, ease: 'smooth' });
      clip.fx.push({
        storyFade: true,
        type: 'opacity',
        anchor: 'fit',
        start: 0,
        end: 1,
        mode: 'hold',
        rate: 1,
        keys: [key(0, 0), key(fraction, 100), key(1 - fraction, 100), key(1, 0)],
      });
    }
  }
  function draw(ctx, c, p) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of c.strokes || []) {
      if (!Array.isArray(stroke.points) || !stroke.points.length) continue;
      ctx.lineWidth = Math.max(0.5, stroke.width * p.height);
      ctx.strokeStyle = stroke.color;
      ctx.beginPath();
      stroke.points.forEach(([x, y], i) =>
        ctx[i ? 'lineTo' : 'moveTo']((x - 0.5) * p.width, (y - 0.5) * p.height)
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  // Hold temporary playback, input and analysis state per view, never in an export.
  function mount(root, kind, detail, options = {}) {
    const focusClip = () => (options.clipId ? byId(options.clipId) : F.clip());
    const simple = detail === 'simple',
      pro = detail === 'professional';
    const panel = root.ownerDocument.createElement('div');
    panel.className = 'st-desk st-' + detail;
    panel.dataset.tool = kind;
    root.replaceChildren(panel);
    const get = (key) => panel.querySelector('[data-field="' + key + '"]');
    const val = (key) => get(key)?.value;
    const number = (key, fallback = 0) => {
      const el = get(key);
      if (!el) return fallback;
      const n = el.valueAsNumber;
      if (
        !Number.isFinite(n) ||
        n < +el.min - 0.0001 ||
        n > +el.max + 0.0001 ||
        (el.step === '1' && !Number.isInteger(n))
      )
        throw Error('Check the value for ' + el.closest('label').textContent.trim() + '.');
      return n;
    };
    let disposed = false,
      project = F.p,
      clean = () => {},
      tick = () => {},
      handler = () => {},
      initialise = () => {};
    let scan,
      results = [],
      trackId = options.trackId || '',
      assetId = '',
      filter = '',
      markIn = 0,
      markOut = null;
    let sourceTime = 0,
      brush = '#ffcf40',
      size = 7,
      strokes = [],
      scriptFont = 26,
      scriptRate = 30,
      scriptOffset = 0;
    let cameraIds = [],
      offsets = [],
      master = 0,
      chosen = 0,
      cuts = [],
      cameraTime = 0;
    let sourceObject, scriptDraft, scriptSaved, captionDraft, captionTarget;
    const request = (label, value) => F.ask(label, value);
    const present = (label, value = '') =>
      '<div class="st-heading"><strong>' + esc(label) + '</strong><small>' + esc(value) + '</small></div>';
    const items = (html) => '<div class="st-list">' + html + '</div>';
    const row = (name, extra, buttons) =>
      '<div class="st-line"><div class="st-copy"><strong>' +
      esc(name) +
      '</strong><small>' +
      esc(extra) +
      '</small></div>' +
      buttons +
      '</div>';
    function disposeView() {
      scan?.abort();
      scan = null;
      clean();
      clean = () => {};
      for (const el of panel.querySelectorAll('video,audio')) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
      panel.ondragstart = panel.ondragover = panel.ondrop = panel.oninput = panel.onchange = null;
      tick = () => {};
      handler = () => {};
      initialise = () => {};
    }
    function refresh() {
      if (disposed) return;
      const changed = project !== F.p;
      if (changed) {
        project = F.p;
        results = [];
        strokes = [];
        scriptOffset = 0;
        scriptDraft = undefined;
        cameraIds = [];
        offsets = [];
        cuts = [];
        cameraTime = 0;
        chosen = master = 0;
        markIn = sourceTime = 0;
        markOut = null;
      }
      const scroll = panel.scrollTop;
      disposeView();
      panel.innerHTML = build();
      initialise();
      panel.scrollTop = changed ? 0 : scroll;
      tick();
    }
    const safely = (fn) => async (event) => {
      try {
        await fn(event);
      } catch (error) {
        F.error(error);
      }
    };
    panel.onclick = safely(async (event) => {
      const target = event.target.closest('[data-st]');
      if (!target) return;
      const { st: action, id } = target.dataset;
      switch (action) {
        case 'import':
          return F.pickFiles();
        case 'play':
          return F.play();
        case 'undo':
          return F.undo();
        case 'redo':
          return F.redo();
        case 'record':
          return F.sound.record();
        case 'open':
          return F.dock.show(id);
        case 'seek':
          return F.seek(+id);
        case 'jump':
          return jump(byId(id));
        case 'cancel':
          return scan?.abort();
        case 'save':
          return F.saveProject(true);
        case 'output':
          F.pause();
          return F.output.open();
        case 'title': {
          const project = F.p;
          const text = await request('Add text to your story', 'My story');
          if (text && project === F.p) insertText(text);
          return;
        }
        default:
          return handler(action, id, target);
      }
    });
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      disposeView();
      root.removeEventListener('refresh', refresh);
      root.removeEventListener('tick', update);
      root.removeEventListener('dispose', dispose);
      panel.remove();
    };
    const update = () => tick();
    root.addEventListener('refresh', refresh);
    root.addEventListener('tick', update);
    root.addEventListener('dispose', dispose);
    function build() {
      switch (kind) {
        case 'story':
          return board();
        case 'shots':
        case 'notes':
          return notebook();
        case 'source':
        case 'selects':
        case 'usage':
          return library();
        case 'takes':
        case 'multicam':
          return cameras();
        case 'captions':
        case 'transcript':
          return captions();
        case 'script':
          return prompter();
        case 'drawing':
          return drawing();
        case 'trim':
          return trimming();
        case 'narration':
        case 'dialogue':
        case 'description':
        case 'cues':
          return speech();
        case 'scene':
        case 'review':
        case 'beat':
        case 'silence':
          return analysis();
        case 'sequences':
          return sequences();
      }
      throw Error('Unknown story component');
    }

    function board() {
      const tracks = F.p.tracks.filter((t) => t.type === 'video');
      const picked = focusClip();
      const current =
        tracks.find((t) => t.id === trackId) ||
        tracks.find((t) => t.id === picked?.trackId && picked.assetId) ||
        tracks.at(-1);
      trackId = current?.id || '';
      const list = F.p.clips.filter((c) => c.trackId === trackId).sort(sortTime);
      const selectedId = focusClip()?.id;
      const active =
        list.find((c) => c.id === selectedId) || list.find((c) => F.t >= c.start && F.t < end(c)) || list.at(0);
      const position = list.indexOf(active);
      const reorder = (clip, to) => {
        checkEditable(clip);
        const index = list.indexOf(clip);
        if (index < 0 || to < 0 || to >= list.length || index === to) return;
        const order = list.slice();
        order.splice(index, 1);
        order.splice(to, 0, clip);
        restack(list, order);
        F.t = clip.start;
        F.selected = new Set([clip.id]);
        F.commit('Reorder cards');
      };
      const library = sources();
      const add = toolbar(
        upload(),
        button('title', 'Text', 'type'),
        button('record', 'Speak', 'mic'),
        button('open', 'Draw', 'pencil', 'drawing'),
        play(),
        button('undo', 'Undo', 'undo-2'),
        button('save', 'Save copy', 'copy'),
        button('output', 'Export', 'clapperboard')
      );
      const options = toolbar(
        select('track', 'Story track', entries(tracks), trackId),
        library.length ? select('asset', 'Choose a picture, video or sound', entries(library), assetId) : '',
        library.length ? button('append', 'Add to story', 'plus', '', true) : ''
      );
      const cards = list
        .map((c, i) => {
          const thumb = F.asset(c.assetId)?.thumb;
          return (
            '<button class="st-card" draggable="' +
            !current.locked +
            '" data-st="jump" data-id="' +
            esc(c.id) +
            '" aria-pressed="' +
            (active === c) +
            '"><span>' +
            (thumb ? '<img draggable="false" alt="" src="' + localURL(thumb) + '">' : esc(title(c))) +
            '<b>' +
            (i + 1) +
            '</b></span><strong>' +
            esc(title(c)) +
            '</strong><small>' +
            (pro ? time(c.start) + ' · ' : '') +
            +c.duration.toFixed(2) +
            's</small></button>'
          );
        })
        .join('');
      const controls =
        active && !current.locked
          ? toolbar(
              button('back', 'Earlier', 'arrow-left'),
              button('next', 'Later', 'arrow-right'),
              button('split', 'Split', 'scissors'),
              button('trimPanel', 'Trim', 'crop'),
              button('copy', 'Repeat', 'repeat'),
              button('erase', 'Remove', 'trash-2'),
              simple ? '' : button('name', 'Label', 'tag')
            ) +
            toolbar(
              select(
                'fade',
                'Fade through background',
                [
                  [0, 'No fade'],
                  [0.2, 'Quick'],
                  [0.5, 'Gentle'],
                  [1, 'Slow'],
                ],
                0.5
              ),
              button('fade', 'Apply to cards', 'blend'),
              !simple ? button('open', 'Transitions', 'sparkles', 'transitions') : ''
            )
          : '';
      initialise = () => {
        get('track').onchange = (e) => {
          trackId = e.target.value;
          refresh();
        };
        if (get('asset')) get('asset').onchange = (e) => (assetId = e.target.value);
        panel.ondragstart = (e) => {
          const item = e.target.closest('.st-card');
          if (item) e.dataTransfer.setData('application/x-story-card', item.dataset.id);
        };
        panel.ondragover = (e) => {
          if (e.dataTransfer.types.includes('application/x-story-card')) e.preventDefault();
        };
        panel.ondrop = safely((e) => {
          const target = e.target.closest('.st-card');
          const clip = byId(e.dataTransfer.getData('application/x-story-card'));
          if (!target || !clip) return;
          e.preventDefault();
          e.stopPropagation();
          reorder(clip, list.indexOf(byId(target.dataset.id)));
        });
        const track = panel.querySelector('.st-cards');
        if (track) {
          const card = track.querySelector('[aria-pressed=true]');
          if (card) track.scrollLeft = Math.max(0, card.offsetLeft - (track.clientWidth - card.clientWidth) / 2);
        }
        let live;
        tick = () => {
          const id = list.findIndex((c) => F.t >= c.start && F.t < end(c));
          if (live === id) return;
          track?.children[live]?.classList.remove('st-live');
          track?.children[id]?.classList.add('st-live');
          live = id;
        };
      };
      handler = async (action) => {
        if (action === 'append') {
          const asset = F.asset(val('asset'));
          if (asset) F.add(asset.id, asset.type === 'audio' ? undefined : trackId);
          return;
        }
        checkEditable(active);
        if (action === 'back' || action === 'next')
          return reorder(active, position + (action === 'back' ? -1 : 1));
        if (action === 'trimPanel') {
          jump(active);
          return F.dock.show('trim');
        }
        F.selected = new Set([active.id]);
        if (action === 'split') {
          if (F.t <= active.start || F.t >= end(active)) F.t = active.start + active.duration / 2;
          return F.split();
        }
        if (action === 'copy') {
          if (list.some((c, i) => i > 0 && c.start < end(list[i - 1]) - 0.0001))
            throw Error('Separate overlapping cards first.');
          list.slice(position + 1).forEach((c) => (c.start += active.duration));
          return F.duplicate();
        }
        if (action === 'erase') return F.deleteClips(true);
        if (action === 'name') {
          const text = await request('Card label', title(active));
          if (!text || byId(active.id) !== active) return;
          active.storyLabel = text;
        }
        if (action === 'fade') fadeCards(list, +val('fade'));
        F.commit('Edit cards');
      };
      return (
        add +
        options +
        (cards
          ? '<div class="st-cards">' + cards + '</div>'
          : note('Add a file or choose one from Media to begin.')) +
        (current?.locked ? note('Unlock this track to rearrange its cards.') : controls)
      );
    }

    function notebook() {
      const shots = kind === 'shots',
        key = shots ? 'shotList' : 'markers';
      const records = F.p[key] || [];
      const remove = (entry) => {
        F.p[key] = records.filter((item) => item !== entry);
      };
      handler = async (action, id) => {
        const entry = records[+id];
        if (action === 'report')
          return csv(shots ? 'Shot list' : 'Notes', [
            ['Title', 'Time', 'Duration', 'State', 'Notes', 'Source'],
            ...records.map((m) => [
              m.name,
              time(m.time),
              m.duration,
              m.done ? 'Done' : 'Open',
              m.body,
              F.asset(m.assetId)?.name,
            ]),
          ]);
        if (action === 'add') {
          const name = val('label')?.trim();
          if (!name) return get('label').focus();
          (F.p[key] ||= []).push({
            name,
            time: F.t,
            duration: number('duration', 0),
            body: val('body') || '',
            assetId: shots ? F.clip()?.assetId : null,
          });
        }
        if (action === 'done') entry.done = !entry.done;
        if (action === 'remove') remove(entry);
        if (action === 'attach') {
          if (!F.clip()?.assetId) throw Error('Select a source clip to attach.');
          entry.assetId = F.clip().assetId;
          entry.time = F.clip().start;
        }
        if (action === 'rename') {
          const name = await request('Change label', entry.name);
          if (!name || F.p[key] !== records) return;
          entry.name = name;
        }
        if (action === 'view') {
          if (entry.duration > 0 && entry.time < F.duration())
            return range(entry.time, entry.time + entry.duration);
          return F.seek(entry.time);
        }
        F.commit(shots ? 'Shot list' : 'Edit notes');
      };
      return (
        present(
          shots ? 'Shot list' : 'Timeline notes',
          records.filter((m) => m.done).length + ' / ' + records.length + ' done'
        ) +
        toolbar(
          input('label', shots ? 'Shot name' : 'New note'),
          simple ? '' : input('body', 'Details'),
          pro ? num('duration', shots ? 'Target seconds' : 'Span in seconds', 0) : '',
          button('add', shots ? 'Add shot' : 'Mark here', 'plus', '', true),
          !simple ? button('report', 'CSV', 'download') : ''
        ) +
        items(
          records
            .map((m, i) =>
              row(
                (m.done ? '✓ ' : '') + m.name,
                [time(m.time), m.duration ? m.duration + 's' : '', F.asset(m.assetId)?.name, m.body]
                  .filter(Boolean)
                  .join(' · '),
                toolbar(
                  button('view', 'Go', 'play', i),
                  button('done', m.done ? 'Reopen' : 'Done', 'check', i),
                  shots ? button('attach', 'Link selected', 'link', i) : '',
                  button('rename', 'Edit', 'pencil', i),
                  button('remove', 'Remove', 'x', i)
                )
              )
            )
            .join('')
        )
      );
    }

    function library() {
      const assets = sources();
      const selected =
        assets.find((a) => a.id === assetId) || assets.find((a) => a.id === focusClip()?.assetId) || assets[0];
      if (!selected) return help('Import a local source to begin.');
      if (sourceObject !== selected) {
        sourceObject = selected;
        sourceTime = 0;
        markIn = 0;
        markOut = selected.duration;
      }
      assetId = selected.id;
      const still = selected.type === 'image';
      const ranges = F.p.selects || [];
      if (kind === 'usage') {
        return items(
          [...F.assets.values()]
            .filter((a) => !a.temporary)
            .map((a) => {
              const uses = F.p.clips.filter((c) => c.assetId === a.id).sort(sortTime);
              const bookmarks = ranges.filter((m) => m.assetId === a.id).length;
              const chapters = (F.p.chapters || []).filter((s) => s.clips.some((c) => c.assetId === a.id)).length;
              return row(
                a.name,
                uses.length + ' in edit · ' + bookmarks + ' selects · ' + chapters + ' chapters',
                toolbar(
                  ...uses.map((c) =>
                    button('jump', (simple ? '' : F.trackOf(c).name + ' · ') + time(c.start), 'locate', c.id)
                  )
                )
              );
            })
            .join('')
        );
      }
      const tag = still ? 'img' : selected.type;
      const viewer =
        '<' +
        tag +
        ' class="st-source" playsinline controls preload="metadata" alt="" src="' +
        localURL(selected.url) +
        '">' +
        (still ? '' : '</' + tag + '>');
      let player;
      const showRange = () => {
        get('in').value = markIn.toFixed(5);
        get('out').value = markOut.toFixed(5);
      };
      initialise = () => {
        get('asset').onchange = (e) => {
          assetId = e.target.value;
          refresh();
        };
        player = panel.querySelector('.st-source');
        if (player && !still) {
          player.onloadedmetadata = () => {
            if (sourceTime > 0) player.currentTime = sourceTime;
          };
          player.ontimeupdate = () => {
            sourceTime = player.currentTime;
          };
          player.onplay = () => F.pause();
        }
      };
      handler = async (action, id) => {
        if (action === 'dropMark') {
          F.p.selects = ranges.filter((m, i) => i !== +id);
          return F.commit('Remove range');
        }
        if (action === 'use') {
          const m = ranges[+id];
          return addRange(F.asset(m.assetId), m.first, m.last);
        }
        if (action === 'range') {
          const m = ranges[+id];
          if (!F.asset(m.assetId)?.file) throw Error('Relink this source.');
          assetId = m.assetId;
          sourceObject = F.asset(assetId);
          sourceTime = markIn = m.first;
          markOut = m.last;
          refresh();
          return;
        }
        if (action === 'in') {
          markIn = player.currentTime;
          return showRange();
        }
        if (action === 'out') {
          markOut = player.currentTime;
          return showRange();
        }
        const first = number('in'),
          last = number('out');
        if (last - first < frame() - 0.0001 || (!still && last > selected.duration + 0.0001))
          throw Error('Choose an out point after the in point, within the source.');
        markIn = first;
        markOut = still ? last : Math.min(last, selected.duration);
        if (action === 'star') {
          const name = val('name')?.trim() || selected.name;
          (F.p.selects ||= []).push({ assetId, name, first: markIn, last: markOut });
          return F.commit('Save select');
        }
        return addRange(selected, markIn, markOut, action === 'place' ? F.t : undefined);
      };
      const saved = items(
        ranges
          .map((m, i) =>
            row(
              m.name,
              time(m.first) + ' – ' + time(m.last),
              toolbar(
                button('range', 'View', 'eye', i),
                button('use', 'Append', 'plus', i),
                button('dropMark', 'Remove', 'x', i)
              )
            )
          )
          .join('')
      );
      return (
        toolbar(select('asset', 'Source', entries(assets), assetId), upload()) +
        viewer +
        (pro
          ? note(
              [
                selected.path,
                selected.width ? selected.width + ' × ' + selected.height : '',
                time(selected.duration),
              ]
                .filter(Boolean)
                .join(' · ')
            )
          : '') +
        toolbar(
          still ? '' : button('in', 'Mark in'),
          still ? '' : num('in', 'In · s', markIn),
          still ? '' : button('out', 'Mark out'),
          num('out', still ? 'Length · s' : 'Out · s', markOut ?? selected.duration)
        ) +
        toolbar(
          button('append', 'Append', 'plus', '', true),
          !simple ? button('place', 'At playhead', 'locate') : '',
          !simple ? input('name', 'Range label') : '',
          button('star', 'Save range', 'star')
        ) +
        (kind === 'selects' || ranges.length ? present('Saved ranges', ranges.length) + saved : '')
      );
    }

    function cameras() {
      const assets = sources().filter((a) => a.type === 'video');
      if (assets.length < 2) return help('Add at least two videos to compare camera angles.');
      const multi = kind === 'multicam',
        count = Math.min(multi ? (simple ? 2 : 4) : 2, assets.length);
      if (cameraIds.length !== count || cameraIds.some((id) => !assets.some((a) => a.id === id))) {
        cameraIds = assets.slice(0, count).map((a) => a.id);
        chosen = master = cameraTime = 0;
        offsets = [];
        cuts = [];
      }
      const cameras = cameraIds.map((id) => F.asset(id));
      const common = Math.min(...cameras.map((a, i) => a.duration - (offsets[i] || 0)));
      cameraTime = Math.min(common, cameraTime);
      let players = [],
        clock;
      const draw = () => {
        get('position').value = cameraTime;
        panel.querySelector('output').textContent = time(cameraTime) + ' / ' + time(common);
        panel.querySelectorAll('[data-st="angle"]').forEach((btn, i) => {
          btn.setAttribute('aria-pressed', String(i === chosen));
          btn.querySelector('span').textContent = i === chosen ? 'On air' : 'Choose';
        });
        if (multi)
          panel.querySelector('.st-shotlog').textContent = cuts
            .map((c) => time(c.at) + ' · ' + (c.i + 1))
            .join('   /   ');
      };
      const seekAll = (t) => {
        cameraTime = Math.max(0, Math.min(common, t));
        players.forEach((v, i) => {
          v.currentTime = cameraTime + (offsets[i] || 0);
        });
        draw();
      };
      const pause = () => {
        clearInterval(clock);
        clock = null;
        players.forEach((v) => v.pause());
      };
      const start = async () => {
        F.pause();
        if (cameraTime >= common - 0.001) seekAll(0);
        try {
          await Promise.all(players.map((v) => v.play()));
          if (!players[0].isConnected || !players[0].closest('.st-desk')) return pause();
          clock = setInterval(() => {
            cameraTime = Math.max(0, players[master].currentTime - (offsets[master] || 0));
            if (cameraTime >= common - 0.01 || players.some((v) => v.ended)) {
              pause();
              seekAll(common);
              return;
            }
            players.forEach((v, i) => {
              const target = cameraTime + (offsets[i] || 0);
              if (!v.seeking && Math.abs(v.currentTime - target) > 0.095) v.currentTime = target;
            });
            draw();
          }, 75);
        } catch {
          pause();
          throw Error('These angles cannot play together here. Try a smaller source or another format.');
        }
      };
      initialise = () => {
        clean = pause;
        players = [...panel.querySelectorAll('video')];
        players.forEach((v, i) => {
          v.muted = i !== master;
          v.currentTime = cameraTime + (offsets[i] || 0);
        });
        get('position').oninput = (e) => seekAll(+e.target.value);
        get('master').onchange = (e) => {
          master = +e.target.value;
          players.forEach((v, i) => (v.muted = i !== master));
        };
        cameras.forEach((a, i) => {
          get('cam' + i).onchange = (e) => {
            cameraIds[i] = e.target.value;
            offsets[i] = 0;
            cuts = [];
            cameraTime = 0;
            refresh();
          };
          const el = get('offset' + i);
          if (el)
            el.onchange = safely(() => {
              offsets[i] = number('offset' + i);
              cuts = [];
              cameraTime = 0;
              refresh();
            });
        });
        draw();
      };
      handler = async (action, id) => {
        if (action === 'toggle') return clock ? pause() : start();
        if (action === 'reset') {
          cuts = [];
          return draw();
        }
        if (action === 'prevCut') {
          cuts.pop();
          chosen = cuts.at(-1)?.i || 0;
          return draw();
        }
        if (action === 'angle') {
          const at = round(clock ? Math.max(0, players[master].currentTime - (offsets[master] || 0)) : cameraTime);
          if (multi) {
            if (!cuts.length && at > 0) cuts.push({ at: 0, i: chosen });
            cuts = cuts.filter((c) => c.at < at);
            if (cuts.at(-1)?.i !== +id) cuts.push({ at, i: +id });
          }
          chosen = +id;
          return draw();
        }
        pause();
        if (!multi) return addRange(cameras[chosen], offsets[chosen] || 0, cameras[chosen].duration);
        const choices = cuts.length ? cuts : [{ at: 0, i: chosen }];
        const clips = [];
        const startAt = val('where') === 'head' ? F.t : F.duration();
        const video = F.track('video', 'Camera cuts');
        for (const [j, cut] of choices.entries()) {
          const length = Math.min(choices[j + 1]?.at ?? common, common) - cut.at;
          if (length < frame() - 1e-6) continue;
          const clip = F.makeClip(cameras[cut.i], video.id, startAt + cut.at);
          Object.assign(clip, { duration: length, in: (offsets[cut.i] || 0) + cut.at, muted: true });
          clips.push(clip);
        }
        if (!clips.length) throw Error('Choose a longer common range.');
        F.p.tracks.unshift(video);
        if (cameras[master].hasAudio) {
          const audio = F.makeClip(cameras[master], layer('Camera audio', 'audio').id, startAt);
          Object.assign(audio, { duration: common, in: offsets[master] || 0, hidden: true });
          clips.push(audio);
        }
        put(clips, 'Assemble camera cuts');
      };
      return (
        '<div class="st-grid">' +
        cameras
          .map(
            (a, i) =>
              '<div>' +
              select('cam' + i, 'Camera ' + (i + 1), entries(assets), a.id) +
              '<button data-st="angle" data-id="' +
              i +
              '" class="st-angle"><video playsinline preload="metadata" muted src="' +
              localURL(a.url) +
              '"></video><span>Choose</span></button>' +
              (!simple
                ? num('offset' + i, 'Source start · s', offsets[i] || 0, 0, Math.max(0, a.duration - frame()))
                : '') +
              '</div>'
          )
          .join('') +
        '</div>' +
        '<input type="range" data-field="position" aria-label="Camera position" min="0" max="' +
        common +
        '" step=".001"><output></output>' +
        toolbar(
          button('toggle', 'Play / pause', 'play'),
          select(
            'master',
            'Audio source',
            cameras.map((a, i) => [i, i + 1 + ' · ' + a.name + (a.hasAudio ? '' : ' (silent)')]),
            master
          )
        ) +
        (multi
          ? note('Tap a picture to cut at this point. Changing clips or offsets resets the cut list.') +
            '<div class="st-shotlog"></div>' +
            toolbar(
              button('prevCut', 'Undo cut', 'undo-2'),
              button('reset', 'Clear cuts', 'x'),
              select(
                'where',
                'Insert',
                [
                  ['end', 'After edit'],
                  ['head', 'At playhead'],
                ],
                'end'
              )
            )
          : '') +
        toolbar(button('use', multi ? 'Add camera edit' : 'Append chosen take', 'plus', '', true))
      );
    }

    function captions() {
      const lines = captionList();
      const transcript = kind === 'transcript';
      const speechTracks = F.p.tracks.filter((t) =>
        F.p.clips.some((c) => c.trackId === t.id && F.asset(c.assetId)?.hasAudio)
      );
      const commandLine = 'fusideo transcribe Fusideo-speech.wav --english';
      const speech = transcript
        ? '<details class="st-offline"><summary>Transcribe offline · Debian & Termux</summary>' +
          note(
            'Export a timeline-aligned WAV. Run one command in the same folder, then import Fusideo-speech.srt above.'
          ) +
          select('speechTrack', 'Audio to export', [['mix', 'Current mix'], ...entries(speechTracks)], 'mix') +
          toolbar(
            button('wav', 'Save speech WAV', 'download', '', true),
            '<progress max="1" hidden></progress><button data-st="cancel" hidden>Stop</button>'
          ) +
          select(
            'speechMethod',
            'Installed engine',
            [
              ['english', 'PocketSphinx · US English'],
              ['whisper', 'whisper.cpp · local model'],
            ],
            'english'
          ) +
          '<textarea rows="3" readonly data-field="command" aria-label="Local command">' +
          commandLine +
          '</textarea>' +
          toolbar(button('copyCommand', 'Copy command', 'copy')) +
          note(
            'See local/TRANSCRIBE.md in the source package for engine setup. For whisper.cpp, replace the model path with yours.'
          ) +
          '</details>'
        : '';
      const picked = focusClip()?.caption ? focusClip() : null;
      if (picked !== captionTarget) {
        captionTarget = picked;
        captionDraft = undefined;
      }
      const controls = toolbar(
        button('import', 'Import SRT / VTT', 'file-up'),
        button('new', 'New caption', 'plus', '', true),
        button('srt', 'SRT', 'download'),
        !simple ? button('vtt', 'WebVTT', 'download') : '',
        transcript ? button('txt', 'Text', 'download') : ''
      );
      const cues = lines
        .map((c) => {
          const cps = Math.ceil(c.text.length / c.duration);
          return (
            '<div class="st-line" data-caption="' +
            esc(c.id) +
            '">' +
            '<button data-st="jump" data-id="' +
            esc(c.id) +
            '" class="st-transcript">' +
            '<small>' +
            stamp(c.start) +
            (pro ? ' · ' + cps + ' characters/s' : '') +
            '</small><span>' +
            esc(c.text) +
            '</span></button>' +
            (simple ? '' : button('loop', 'Loop', 'repeat', c.id)) +
            '</div>'
          );
        })
        .join('');
      const search = () => {
        filter = val('filter') || '';
        panel
          .querySelectorAll('[data-caption]')
          .forEach((el) => (el.hidden = !el.textContent.toLowerCase().includes(filter.toLowerCase())));
      };
      initialise = () => {
        if (transcript)
          get('speechMethod').onchange = () => {
            get('command').value =
              val('speechMethod') === 'english'
                ? commandLine
                : 'fusideo transcribe Fusideo-speech.wav --model "$HOME/whisper.cpp/models/ggml-base.en.bin"';
          };
        if (!lines.length) return;
        if (get('text')) get('text').oninput = (e) => (captionDraft = e.target.value);
        get('filter').oninput = search;
        search();
        const rows = panel.querySelectorAll('[data-caption]');
        let last = -2;
        tick = () => {
          const current = lines.findIndex((c) => c.start <= F.t && F.t < end(c));
          if (current === last) return;
          rows[last]?.classList.remove('st-live');
          rows[current]?.classList.add('st-live');
          last = current;
        };
      };
      handler = async (action, id) => {
        if (action === 'copyCommand') {
          const field = get('command');
          field.focus();
          field.select();
          try {
            await navigator.clipboard.writeText(field.value);
            F.toast('Command copied');
          } catch {
            F.toast('Copy the highlighted command.');
          }
          return;
        }
        if (action === 'wav') {
          if (scan) return;
          const p = F.clone(F.p);
          const track = val('speechTrack');
          if (track !== 'mix') {
            p.tracks = p.tracks.filter((t) => t.id === track);
            if (!p.tracks.length) throw Error('Select an audio source.');
            Object.assign(p.tracks[0], { mute: false, solo: false });
          }
          const progress = panel.querySelector('progress');
          const stop = panel.querySelector('[data-st="cancel"]');
          const save = panel.querySelector('[data-st="wav"]');
          progress.hidden = stop.hidden = false;
          progress.value = 0;
          save.disabled = true;
          const run = new AbortController();
          scan = run;
          try {
            F.pause();
            const blob = await F.output.render(p, {
              format: 'wav',
              rate: 16000,
              depth: 16,
              channels: 2,
              metadata: {},
              signal: run.signal,
              onProgress: (value) => (progress.value = value),
            });
            if (!run.signal.aborted) F.download(blob, 'Fusideo-speech.wav');
          } finally {
            if (scan === run) scan = null;
            progress.hidden = stop.hidden = true;
            save.disabled = false;
          }
          return;
        }
        if (action === 'new') {
          const p = F.p;
          const text = await request('Caption at ' + time(F.t));
          if (text && p === F.p) insertText(text, true);
          return;
        }
        if (action === 'loop') return range(byId(id).start, end(byId(id)), true);
        if (action === 'srt') return F.exportCaptions();
        if (action === 'txt' || action === 'vtt') {
          if (!lines.length) throw Error('Add or import captions first.');
          const ts = (seconds) => {
            const ms = Math.round(seconds * 1000);
            return (
              [Math.floor(ms / 36e5), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
                .map((n) => String(n).padStart(2, '0'))
                .join(':') +
              '.' +
              String(ms % 1000).padStart(3, '0')
            );
          };
          const data =
            action === 'txt'
              ? lines.map((c) => c.text).join('\n')
              : 'WEBVTT\n\n' +
                lines
                  .map(
                    (c) =>
                      ts(c.start) +
                      ' --> ' +
                      ts(end(c)) +
                      '\n' +
                      c.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
                  )
                  .join('\n\n');
          return F.download(
            new Blob([data], { type: action === 'txt' ? 'text/plain' : 'text/vtt' }),
            F.p.name + '.' + action
          );
        }
        checkEditable(picked);
        if (action === 'erase') F.p.clips.splice(F.p.clips.indexOf(picked), 1);
        else {
          const start = number('first', picked.start),
            duration = number('length', picked.duration);
          if (!val('text').trim()) throw Error('Enter a caption.');
          Object.assign(picked, { start, duration, text: val('text').trim() });
          F.t = start;
        }
        captionDraft = undefined;
        F.commit('Edit caption');
      };
      return (
        controls +
        speech +
        (lines.length
          ? input('filter', 'Search caption text', filter)
          : note('Import timed SRT or VTT text, or add a caption at the playhead.')) +
        (picked
          ? '<textarea rows="3" aria-label="Caption text" data-field="text">' +
            esc(captionDraft ?? picked.text) +
            '</textarea>' +
            toolbar(
              simple ? '' : num('first', 'Start · s', picked.start),
              simple ? '' : num('length', 'Length · s', picked.duration, frame()),
              button('apply', 'Apply', 'check', '', true),
              button('erase', 'Remove', 'trash-2')
            )
          : '') +
        items(cues)
      );
    }

    function prompter() {
      let raf = 0,
        read,
        editor;
      if (scriptSaved !== F.p.script) scriptDraft = undefined;
      scriptSaved = F.p.script;
      const save = () => {
        scriptOffset = read.scrollTop;
        F.p.script = editor.value;
        F.commit('Save script');
      };
      const stop = () => {
        cancelAnimationFrame(raf);
        raf = 0;
        panel.querySelector('[data-st="roll"]').textContent = 'Scroll';
      };
      const roll = () => {
        if (raf) return stop();
        if (read.scrollTop + read.clientHeight >= read.scrollHeight - 1) read.scrollTop = 0;
        const start = performance.now(),
          from = read.scrollTop;
        panel.querySelector('[data-st="roll"]').textContent = 'Pause';
        const advance = (now) => {
          read.scrollTop = from + ((now - start) * scriptRate) / 1000;
          if (read.scrollTop + read.clientHeight >= read.scrollHeight - 1) stop();
          else raf = requestAnimationFrame(advance);
        };
        raf = requestAnimationFrame(advance);
      };
      initialise = () => {
        editor = get('copy');
        read = panel.querySelector('.st-script');
        read.scrollTop = scriptOffset;
        get('size').oninput = (e) => {
          if (+e.target.value >= 12 && +e.target.value <= 96)
            read.style.fontSize = (scriptFont = +e.target.value) + 'px';
        };
        get('rate').oninput = (e) => (scriptRate = Math.min(300, Math.max(1, +e.target.value)));
        editor.oninput = () => {
          scriptDraft = read.textContent = editor.value;
        };
        clean = () => {
          stop();
          scriptOffset = read.scrollTop;
        };
      };
      handler = (action) => {
        if (action === 'apply') save();
        if (action === 'roll') roll();
        if (action === 'reset') {
          stop();
          read.scrollTop = 0;
        }
        if (action === 'fill') {
          editor.value = captionList()
            .map((c) => c.text)
            .join('\n');
          scriptDraft = read.textContent = editor.value;
        }
      };
      return (
        '<div class="st-script" style="font-size:' +
        scriptFont +
        'px">' +
        esc(scriptDraft ?? (F.p.script || 'Type a script below to rehearse your narration.')) +
        '</div>' +
        toolbar(
          button('roll', 'Scroll', 'play'),
          button('reset', 'Top', 'arrow-up'),
          button('record', 'Record', 'mic'),
          num('size', 'Text · px', scriptFont, 12, 96, 1),
          num('rate', 'Speed · px/s', scriptRate, 1, 300, 1)
        ) +
        '<textarea rows="6" data-field="copy" aria-label="Script text" placeholder="Enter your script">' +
        esc(scriptDraft ?? F.p.script) +
        '</textarea>' +
        toolbar(
          button('apply', 'Save script', 'check', '', true),
          captionList().length ? button('fill', 'Use captions', 'captions') : ''
        )
      );
    }

    function drawing() {
      const c = focusClip();
      let pad, ctx;
      const paint = () => {
        ctx.clearRect(0, 0, pad.width, pad.height);
        ctx.save();
        ctx.translate(pad.width / 2, pad.height / 2);
        draw(ctx, { strokes }, pad);
        ctx.restore();
      };
      initialise = () => {
        const background = panel.querySelector('.st-paper canvas');
        const copyPicture = () => {
          const preview = F.$('picture');
          if (preview?.width)
            background.getContext('2d').drawImage(preview, 0, 0, background.width, background.height);
        };
        tick = copyPicture;
        pad = panel.querySelector('[data-ink]');
        ctx = pad.getContext('2d');
        const point = (e) => {
          const rect = pad.getBoundingClientRect();
          return [(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height];
        };
        pad.onpointerdown = (e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          F.pause();
          pad.setPointerCapture(e.pointerId);
          brush = val('brush');
          size = +val('size');
          const first = point(e);
          strokes.push({ width: size / 500, color: brush, points: [first, [first[0] + 0.00001, first[1]]] });
          paint();
        };
        pad.onpointermove = (e) => {
          if (!pad.hasPointerCapture(e.pointerId) || !strokes.length) return;
          const p = point(e),
            points = strokes.at(-1).points,
            previous = points.at(-1);
          if (Math.hypot(previous[0] - p[0], previous[1] - p[1]) < 0.001) return;
          points.push(p);
          paint();
        };
        paint();
      };
      handler = (action) => {
        if (action === 'clear') {
          strokes = [];
          return paint();
        }
        if (action === 'undoLine') {
          strokes.pop();
          return paint();
        }
        if (action === 'load') {
          strokes = F.clone(c.strokes);
          return paint();
        }
        if (!strokes.length) throw Error('Draw on the picture first.');
        const length = number('len', 3);
        if (action === 'replace') {
          checkEditable(c);
          c.strokes = F.clone(strokes);
          strokes = [];
          return F.commit('Replace drawing');
        }
        const item = F.makeClip(null, layer('Drawing').id, F.t);
        Object.assign(item, { text: '', storyLabel: 'Drawing', strokes: F.clone(strokes), duration: length });
        strokes = [];
        put([item], 'Add drawing');
      };
      const scale = 960 / Math.max(F.p.width, F.p.height);
      const wh = 'width="' + Math.round(F.p.width * scale) + '" height="' + Math.round(F.p.height * scale) + '"';
      return (
        '<div class="st-paper"><canvas ' +
        wh +
        '></canvas><canvas ' +
        wh +
        ' aria-label="Draw here" data-ink></canvas></div>' +
        toolbar(
          input('brush', 'Ink', brush, 'color'),
          '<label>Width<input type="range" min="1" max="42" value="' + size + '" data-field="size"></label>',
          num('len', 'Seconds', 3, frame()),
          button('undoLine', 'Undo stroke', 'undo-2'),
          button('clear', 'Clear', 'x')
        ) +
        toolbar(
          button('add', 'Add drawing', 'plus', '', true),
          c?.strokes ? button('load', 'Copy selected', 'copy') + button('replace', 'Update selected', 'check') : ''
        )
      );
    }

    function trimming() {
      const c = focusClip();
      if (!c) return help('Select a clip to trim.', button('open', 'Timeline', 'film', 'timeline'));
      const list = F.p.clips.filter((o) => o.trackId === c.trackId).sort(sortTime);
      const next = list[list.indexOf(c) + 1];
      const adjacent = next && Math.abs(next.start - end(c)) < 0.0001;
      const step = frame();
      const limits = (clip) => {
        const a = F.asset(clip.assetId);
        return !a || a.type === 'image'
          ? [Infinity, Infinity]
          : clip.reverse
            ? [(a.duration - clip.in) / clip.speed - clip.duration, clip.in / clip.speed]
            : [clip.in / clip.speed, (a.duration - clip.in) / clip.speed - clip.duration];
      };
      const trim = (clip, left, right) => {
        const [past, future] = limits(clip);
        if (
          clip.start + left < -0.00001 ||
          (left < 0 && -left > past + 0.0001) ||
          (right > 0 && right > future + 0.0001) ||
          clip.duration + right - left < step - 0.00001
        )
          throw Error('Insufficient spare frames for this trim.');
        F.trimClip(clip, left, right);
      };
      handler = (action, id) => {
        if (action === 'loop') return range(Math.max(0, end(c) - 1), Math.min(F.duration(), end(c) + 1), true);
        checkEditable(c);
        const left = F.clone(c),
          right = next && F.clone(next);
        const delta = (+id || 1) * step * number('frames', 1);
        if (action === 'in') trim(left, delta, 0);
        if (action === 'out') trim(left, 0, delta);
        if (action === 'roll') {
          trim(left, 0, delta);
          trim(right, delta, 0);
        }
        if (action === 'slip') {
          const a = F.asset(c.assetId);
          const target = c.in + delta * c.speed;
          if (!a || a.type === 'image' || target < 0 || target + c.duration * c.speed > a.duration + 0.0001)
            throw Error('Choose a clip with unused source frames.');
          left.in = target;
        }
        if (action === 'trim') trim(left, number('left') - c.start, number('right') - end(c));
        const prior = list[list.indexOf(c) - 1];
        if (
          (prior && left.start < end(prior) - 0.0001 && left.start < c.start - 0.0001) ||
          (next && end(left) > right.start + 0.0001 && end(left) > end(c) + 0.0001)
        )
          throw Error('This trim would extend into another clip.');
        Object.assign(c, left);
        if (action === 'roll') Object.assign(next, right);
        F.t = action === 'in' || action === 'trim' ? c.start : Math.max(c.start, end(c) - step);
        F.commit('Trim clip');
      };
      initialise = () => {
        let stopped = false;
        clean = () => (stopped = true);
        if (F.trackOf(c)?.type !== 'video') return;
        (async () => {
          const decoder = await F.fx.prepare(F.p);
          try {
            for (const el of panel.querySelectorAll('canvas')) {
              if (stopped) return;
              await decoder.draw(el, +el.dataset.at);
            }
          } finally {
            decoder.close();
          }
        })().catch((e) => {
          if (!stopped) F.error(e);
        });
      };
      const controls = (action, label) =>
        toolbar(button(action, label + ' −', 'minus', -1), button(action, label + ' +', 'plus', 1));
      const view =
        F.trackOf(c)?.type === 'video'
          ? '<div class="st-grid">' +
            [Math.max(c.start, end(c) - step), end(c)]
              .map(
                (at) =>
                  '<button class="st-frame" data-st="seek" data-id="' +
                  at +
                  '"><canvas width="336" height="' +
                  Math.max(1, Math.min(960, Math.round((336 * F.p.height) / F.p.width))) +
                  '" data-at="' +
                  at +
                  '"></canvas>' +
                  stamp(at) +
                  '</button>'
              )
              .join('') +
            '</div>'
          : '';
      return (
        present(title(c), time(c.duration)) +
        view +
        toolbar(button('loop', 'Loop cut', 'repeat'), play()) +
        toolbar(
          num('left', 'Start · seconds', c.start),
          num('right', 'End · seconds', end(c)),
          button('trim', 'Apply', 'check', '', true)
        ) +
        (simple ? '' : num('frames', 'Nudge · frames', 1, 1, 1000, 1)) +
        controls('in', 'Start') +
        controls('out', 'End') +
        (pro && adjacent ? controls('roll', 'Roll cut') : '') +
        (pro ? controls('slip', 'Slip source') : '')
      );
    }

    function speech() {
      const audio = F.p.clips.filter((c) => F.asset(c.assetId)?.hasAudio).sort(sortTime);
      const selected = audio.find((c) => c.id === focusClip()?.id) || audio[0];
      const voice = F.p.tracks.filter((t) => t.type === 'audio' && t.id !== selected?.trackId);
      const captionGaps = [];
      let at = 0;
      for (const c of [...captionList(), { start: F.duration(), duration: 0 }]) {
        if (c.start - at >= 1) captionGaps.push({ a: at, b: c.start });
        at = Math.max(at, end(c));
      }
      const showRecord = () =>
        toolbar(
          button('record', 'Record a take', 'mic', '', true),
          play(),
          !simple ? button('open', 'Script', 'text', 'script') : ''
        );
      const trackRows = items(
        audio
          .map((c) =>
            row(
              c.cue || title(c),
              F.trackOf(c).name + ' · ' + time(c.start) + ' – ' + time(end(c)),
              toolbar(
                button('jump', 'Go', 'locate', c.id),
                button('loop', 'Loop', 'repeat', c.id),
                kind === 'cues' ? button('cue', 'Name', 'pencil', c.id) : ''
              )
            )
          )
          .join('')
      );
      let count;
      initialise = () => {
        clean = () => clearInterval(count);
      };
      handler = async (action, id, target) => {
        const clip = byId(id);
        if (action === 'gap') {
          const { a, b } = captionGaps[+id];
          return range(a, b);
        }
        if (action === 'loop') return range(clip.start, end(clip), true);
        if (action === 'cue') {
          checkEditable(clip);
          const cue = await request('Cue name', clip.cue || title(clip));
          if (!cue || byId(id) !== clip) return;
          clip.cue = cue;
          return F.commit('Name audio cue');
        }
        if (action === 'csv')
          return csv('Cue sheet', [
            ['Cue', 'Start', 'End', 'Track', 'File', 'Length', 'Muted'],
            ...audio.map((c) => [
              c.cue || title(c),
              time(c.start),
              time(end(c)),
              F.trackOf(c).name,
              F.asset(c.assetId).name,
              c.duration,
              c.muted || F.trackOf(c).mute,
            ]),
          ]);
        if (action === 'count') {
          if (count) {
            clearInterval(count);
            count = null;
            target.textContent = 'Count in';
            return;
          }
          F.pause();
          let remaining = 3;
          target.textContent = 'Cancel · ' + remaining;
          count = setInterval(() => {
            target.textContent = 'Cancel · ' + --remaining;
            if (!remaining) {
              clearInterval(count);
              count = null;
              target.textContent = 'Count in';
              F.sound.record();
            }
          }, 1000);
          return;
        }
        const focus = byId(val('focus'));
        checkEditable(focus);
        if (action === 'duck') {
          const music = F.p.tracks.find((t) => t.id === val('music'));
          if (!music || music.locked || music.id === focus.trackId)
            throw Error('Choose another unlocked track for music.');
          const t = F.trackOf(focus);
          Object.assign((t.audio ||= {}), { keyVoice: true, autoDuck: false });
          Object.assign((music.audio ||= {}), {
            keyVoice: false,
            autoDuck: true,
            duck: number('reduction', -12),
          });
          return F.commit('Duck music under dialogue');
        }
        if (action === 'enhance') {
          const a = (focus.audio ||= {});
          Object.assign(a, {
            highPass: number('cut', 90),
            gate: number('gate', -55),
            ratio: number('ratio', 2),
            threshold: number('threshold', -16),
            normalize: true,
            normTarget: -3,
          });
          F.selected = new Set([focus.id]);
          F.commit('Improve dialogue');
        }
      };
      if (kind === 'description')
        return (
          showRecord() +
          note('Select a gap between captions, then record a description at its start.') +
          (captionList().length
            ? items(
                captionGaps
                  .map((gap, i) =>
                    row(
                      time(gap.a) + ' – ' + time(gap.b),
                      (gap.b - gap.a).toFixed(1) + ' s',
                      button('gap', 'Set A/B', 'flag', i)
                    )
                  )
                  .join('') || note('No caption gaps of a second or more.')
              )
            : help('Add timed captions to locate gaps.', button('open', 'Captions', 'captions', 'captions')))
        );
      if (kind === 'cues')
        return (
          toolbar(button('csv', 'Save cue sheet', 'download'), upload()) +
          (audio.length ? trackRows : note('Place clips with sound on the timeline to list their cues.'))
        );
      if (kind === 'narration')
        return (
          showRecord() +
          toolbar(button('count', 'Count in', 'timer'), button('open', 'Voice clarity', 'mic', 'dialogue')) +
          note('Record at ' + time(F.t) + '. Listen to each take before adding it to a new track.') +
          trackRows
        );
      if (!selected) return showRecord() + help('Choose a clip with speech on the timeline.');
      initialise = () => {
        get('focus').onchange = () => jump(byId(val('focus')));
      };
      return (
        select(
          'focus',
          'Dialogue clip',
          audio.map((c) => [c.id, title(c) + ' · ' + time(c.start)]),
          selected.id
        ) +
        (!simple
          ? toolbar(num('cut', 'High pass · Hz', 90, 0, 1000, 1), num('gate', 'Gate · dB', -55, -90, -15))
          : '') +
        (pro
          ? toolbar(num('threshold', 'Threshold · dB', -16, -60, 0), num('ratio', 'Compression ratio', 2, 1, 20))
          : '') +
        toolbar(button('enhance', 'Clearer speech', 'mic', '', true), play(), button('undo', 'Undo', 'undo-2')) +
        (voice.length
          ? toolbar(
              select('music', 'Music track', entries(voice), voice[0].id),
              !simple ? num('reduction', 'Reduction · dB', -12, -48, 0) : '',
              button('duck', 'Lower music under speech', 'volume-1')
            )
          : '')
      );
    }

    function sequences() {
      const chapters = F.p.chapters || [];
      handler = async (action, id) => {
        if (action === 'store' || action === 'all') {
          const selected = F.p.clips.filter((c) => action === 'all' || F.selected.has(c.id));
          if (!selected.length) throw Error('Choose at least one clip.');
          const p = F.p;
          const name = await request('Save independent sequence as', 'Chapter ' + (chapters.length + 1));
          if (!name || p !== F.p) return;
          const tracks = F.p.tracks.filter((t) => selected.some((c) => c.trackId === t.id));
          const start = Math.min(...selected.map((c) => c.start));
          const clips = F.clone(selected);
          for (const c of clips) {
            c.start -= start;
            for (const fx of c.fx || [])
              if (fx.anchor === 'timeline') {
                fx.start -= start;
                fx.end -= start;
              }
          }
          (F.p.chapters ||= []).push({ name, tracks: F.clone(tracks), clips });
          return F.commit('Save sequence');
        }
        const source = chapters[+id];
        if (action === 'remove') {
          chapters.splice(+id, 1);
          return F.commit('Remove sequence');
        }
        if (source.clips.some((c) => c.assetId && !F.asset(c.assetId)))
          throw Error('This sequence references a removed source.');
        const at = action === 'insert' ? F.t : F.duration();
        const map = new Map([...source.tracks, ...source.clips].map((o) => [o.id, F.id()]));
        const tracks = F.clone(source.tracks);
        for (const track of tracks) {
          track.name = source.name + ' · ' + track.name;
          track.id = map.get(track.id);
          track.locked = false;
          track.solo = false;
        }
        const clips = F.clone(source.clips);
        for (const c of clips) {
          c.start += at;
          c.id = map.get(c.id);
          c.trackId = map.get(c.trackId);
          if (c.detachedFrom) c.detachedFrom = map.get(c.detachedFrom);
          for (const fx of c.fx || [])
            if (fx.anchor === 'timeline') {
              fx.start += at;
              fx.end += at;
            }
        }
        F.p.tracks.unshift(...tracks.filter((t) => t.type === 'video'));
        F.p.tracks.push(...tracks.filter((t) => t.type === 'audio'));
        put(clips, 'Insert sequence');
      };
      return (
        toolbar(
          button('store', 'Save selection', 'bookmark', '', true),
          button('all', 'Save whole edit', 'layers')
        ) +
        note('Each use creates fresh editable clips on new tracks. Keep the original sources in Media.') +
        items(
          chapters
            .map((s, i) =>
              row(
                s.name,
                time(F.duration(s)) + ' · ' + s.clips.length + ' clips',
                toolbar(
                  button('append', 'Append', 'plus', i),
                  !simple ? button('insert', 'At playhead', 'locate', i) : '',
                  button('remove', 'Remove', 'x', i)
                )
              )
            )
            .join('')
        )
      );
    }

    // Analyse the edited picture or mix in bounded chunks, respecting A/B.
    function analysis() {
      const isAudio = ['silence', 'beat'].includes(kind);
      const beat = kind === 'beat';
      const scenes = kind === 'scene';
      const hasRange = F.a != null && F.b > F.a;
      const start = hasRange ? F.a : 0,
        finish = hasRange ? Math.min(F.duration(), F.b) : F.duration();
      if (!F.duration()) return help('Add media to the timeline before scanning.');
      const targets = kind === 'review' ? captionList().filter((c) => c.start < finish && end(c) > start) : [];
      const issues = targets.flatMap((c, i) => {
        const errors = [];
        if (c.text.length / c.duration > 20) errors.push('Fast caption');
        if (c.text.split('\n').length > 2) errors.push('Over two lines');
        if (i && end(targets[i - 1]) > c.start) errors.push('Overlapping captions');
        return errors.map((label) => ({ label, a: c.start, b: end(c) }));
      });
      const report = () => {
        const list = panel.querySelector('.st-results');
        list.innerHTML = results.length
          ? items(
              results
                .map((r, i) =>
                  row(
                    r.label,
                    time(r.a) + (r.b ? ' – ' + time(r.b) : ''),
                    toolbar(
                      button('visit', 'Go', 'locate', i),
                      button('mark', 'Mark', 'flag', i),
                      scenes ? button('splitHere', 'Split', 'scissors', i) : ''
                    )
                  )
                )
                .join('')
            )
          : note('No matches in this range.');
      };
      initialise = () => {
        if (results.length) report();
      };
      const audioScan = async (signal, progress) => {
        const target = number('threshold', beat ? -24 : -42);
        const minimum = number('length', beat ? 0.28 : 0.65);
        const quiet = [];
        let since = null,
          prior = 0,
          avg = 0,
          refractory = -Infinity;
        for (let at = start; at < finish - 0.00001; at += 8) {
          const buffer = await F.sound.render(F.p, at, Math.min(finish, at + 8), {
            channels: 2,
            rate: 44100,
            strict: true,
            signal,
          });
          if (signal.aborted) return;
          const left = buffer.getChannelData(0),
            right = buffer.getChannelData(1);
          const block = Math.ceil(buffer.sampleRate * 0.02);
          for (let i = 0; i < buffer.length; i += block) {
            const t = at + i / buffer.sampleRate;
            const stop = Math.min(buffer.length, i + block);
            let sum = 0;
            for (let j = i; j < stop; j++) sum += left[j] ** 2 + right[j] ** 2;
            const level = Math.sqrt(sum / ((stop - i) * 2));
            const loud = level > 10 ** (target / 20);
            if (beat) {
              if (loud && level > Math.max(avg * 1.32, prior * 1.15) && t >= refractory) {
                quiet.push({ label: 'Beat ' + (quiet.length + 1), a: t });
                refractory = t + minimum;
              }
              avg = 0.88 * avg + 0.12 * level;
              prior = level;
            } else if (!loud) since ??= t;
            else if (since != null) {
              if (t - since >= minimum)
                quiet.push({ label: 'Quiet · ' + (t - since).toFixed(2) + 's', a: since, b: t });
              since = null;
            }
          }
          progress(at + 8);
          await new Promise((done) => setTimeout(done, 1));
        }
        if (!beat && since != null && finish - since >= minimum)
          quiet.push({ label: 'Quiet · ' + (finish - since).toFixed(2) + 's', a: since, b: finish });
        return quiet;
      };
      const imageScan = async (signal, progress) => {
        const threshold = number('change', scenes ? 26 : 35) / 100;
        const stride = number('stride', scenes ? 4 : 1);
        const canvas = document.createElement('canvas');
        canvas.width = 72;
        canvas.height = 40;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const reader = await F.fx.prepare(F.p);
        const found = issues.slice();
        let previous,
          level,
          changes = [],
          last = -Infinity;
        try {
          for (let n = 0; start + n / F.p.fps < finish; n += stride) {
            if (signal.aborted) return;
            const t = start + n / F.p.fps;
            await reader.draw(canvas, t);
            const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            let total = 0,
              error = 0;
            for (let i = 0; i < data.length; i += 4) {
              total += data[i] * 0.21 + data[i + 1] * 0.72 + data[i + 2] * 0.07;
              if (previous)
                error +=
                  Math.abs(data[i] - previous[i]) +
                  Math.abs(data[i + 1] - previous[i + 1]) +
                  Math.abs(data[i + 2] - previous[i + 2]);
            }
            const brightness = total / (canvas.width * canvas.height * 255);
            const diff = error / (canvas.width * canvas.height * 765);
            if (scenes && diff >= threshold && t - last > 0.12) {
              found.push({ label: 'Possible cut · ' + Math.round(diff * 100) + '%', a: t });
              last = t;
            }
            if (!scenes && previous && Math.abs(level - brightness) >= threshold) {
              changes = changes.filter((at) => t - at <= 1);
              changes.push(t);
              if (changes.length >= 4 && t - last >= 1) {
                found.push({
                  label: 'Rapid brightness changes',
                  a: changes[0],
                  b: Math.min(finish, t + 0.25),
                });
                last = t;
              }
            }
            previous = data;
            level = brightness;
            if (n % (stride * 8) === 0) {
              progress(t);
              await new Promise((done) => setTimeout(done, 1));
            }
          }
          return found.sort((a, b) => a.a - b.a);
        } finally {
          reader.close();
        }
      };
      handler = async (action, id) => {
        if (action === 'scan') {
          if (scan) return;
          if (finish <= start) throw Error('Set A and B within the current project.');
          F.pause();
          const run = new AbortController();
          scan = run;
          const progress = panel.querySelector('progress');
          const toggle = (running) => {
            panel.querySelector('[data-st="cancel"]').hidden = !running;
            panel.querySelector('[data-st="scan"]').disabled = running;
            progress.hidden = !running;
          };
          toggle(true);
          try {
            const found = await (isAudio ? audioScan : imageScan)(
              run.signal,
              (at) => (progress.value = Math.min(1, (at - start) / (finish - start)))
            );
            if (run.signal.aborted) return;
            results = found;
            report();
          } finally {
            if (scan === run) {
              toggle(false);
              scan = null;
            }
          }
          return;
        }
        if (action === 'tap') {
          results.push({ label: 'Tap ' + (results.length + 1), a: F.t });
          report();
          return;
        }
        if (action === 'all') {
          if (!results.length) throw Error('Scan first to find places to mark.');
          for (const result of results) {
            if (
              !(F.p.markers || []).some(
                (m) => m.name === result.label && Math.abs(m.time - result.a) <= frame() / 2
              )
            )
              mark(result.label, result.a);
          }
          return F.commit('Mark scan results');
        }
        if (action === 'issues') {
          results = issues;
          return report();
        }
        const found = results[+id];
        if (action === 'visit') return found.b ? range(found.a, found.b) : F.seek(found.a);
        if (action === 'mark') {
          mark(found.label, found.a);
          return F.commit('Add review marker');
        }
        if (action === 'splitHere') {
          const c = focusClip();
          checkEditable(c);
          if (!(c.start < found.a && end(c) > found.a)) throw Error('Select a clip that spans this cut.');
          F.selected = new Set([c.id]);
          F.seek(found.a);
          F.split();
        }
      };
      const options = isAudio
        ? toolbar(
            num('threshold', 'Level · dB', beat ? -24 : -42, -90, 0),
            num('length', beat ? 'Min. beat spacing · s' : 'Min. quiet · s', beat ? 0.28 : 0.65, 0.05, 30)
          )
        : toolbar(
            num('change', 'Change · %', scenes ? 26 : 35, 1, 100, 1),
            pro ? num('stride', 'Sample every N frames', scenes ? 4 : 1, 1, 120, 1) : ''
          );
      return (
        present(hasRange ? 'A/B range' : 'Whole timeline', time(finish - start)) +
        (simple ? '' : options) +
        toolbar(
          button('scan', 'Scan', 'scan-line', '', true),
          button('all', 'Mark results', 'flag'),
          beat ? button('tap', 'Tap beat', 'music') + play() : '',
          kind === 'review' ? button('issues', 'Check captions', 'captions') : ''
        ) +
        '<div class="st-tools"><progress max="1" value="0" hidden></progress><button data-st="cancel" hidden>Stop</button></div>' +
        note(
          kind === 'review'
            ? 'Checks caption speed, overlaps and large bright changes. Use the flags for manual review.'
            : scenes
              ? 'Review likely cuts in the finished picture. Split applies to the selected clip.'
              : beat
                ? 'Tap along or scan the mix for strong attacks. Choose Mark results to commit the beats.'
                : 'Detect quiet passages in the current mix. Solo a track to isolate its gaps.'
        ) +
        '<div class="st-results"></div>'
      );
    }
    refresh();
    return dispose;
  }
  F.story = Object.assign(mount, { draw });
})();
