(function () {
  'use strict';
  const { $, icon, esc } = F;
  function settings() {
    const p = F.p;
    const body = F.dialog(
      'Project settings',
      `<form class="stack"><label class="field">Project name<input name="name" required value="${esc(p.name)}"></label>
    <div class="row wrap">${[
      [1920, 1080],
      [1080, 1920],
      [1080, 1080],
      [3840, 2160],
      [1280, 720],
    ]
      .map(([w, h]) => `<button type="button" data-w="${w}" data-h="${h}">${w} × ${h}</button>`)
      .join('')}</div>
    <div class="form-grid">
    <label class="field">Width<input type="number" step="2" min="16" max="16384" name="width" value="${p.width}" required></label>
    <label class="field">Height<input type="number" step="2" min="16" max="16384" name="height" value="${p.height}" required></label>
    <label class="field">Background colour<input type="color" name="background" value="${esc(p.background || '#000000')}"></label>
    <label class="field">Frame rate<input name="fps" type="number" step="1" min="1" max="120" value="${p.fps}" required></label>
    <label class="field">Audio layout<select name="channels">${[2, 6, 8].map((n, i) => `<option value="${n}" ${F.sound.channels(p) === n ? 'selected' : ''}>${['Stereo', '5.1 surround', '7.1 surround'][i]}</option>`).join('')}</select></label></div>
    <div class="row end"><button type="button" data-do="meta">Metadata</button><button type="submit" class="primary">Apply</button></div></form>`
    );
    const form = body.firstElementChild;
    body.querySelectorAll('[data-w]').forEach(
      (b) =>
        (b.onclick = () => {
          form.elements.width.value = b.dataset.w;
          form.elements.height.value = b.dataset.h;
        })
    );
    form.onsubmit = (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      const x = data.width / p.width,
        y = data.height / p.height;
      for (const c of p.clips) {
        if (c.x) c.x *= x;
        if (c.y) c.y *= y;
        if (c.fontSize) c.fontSize = Math.round(c.fontSize * y);
      }
      p.background = data.background;
      p.name = data.name.trim() || 'Untitled';
      p.width = +data.width;
      p.height = +data.height;
      p.fps = +data.fps;
      p.master.channels = +data.channels;
      body.close();
      F.commit();
    };
  }
  function about() {
    const body = F.dialog(
      'Fusideo · v0.02',
      `<div class="stack">
      <img style="width:100%;border-radius:var(--radius)" src="Fusideo-Cover.png" alt="Fusideo">
      <p>Open the project menu beside the logo to start a blank edit. Import files or folders, drag clips to tracks, then trim their edges. Tap a component icon for its menu or drag the icon onto an edge or centre. Workspace provides the component catalogue, hidden panels and display layouts. Choose a detail level or save a profile beside Export.</p>
      <p>All processing runs here. For an entirely local workflow, keep files in device folders outside automatic cloud sync. Use a project archive to carry the media with your edit. Browser recovery may ask you to relink originals.</p>
      <div class="form-grid">${[
        ['Space', 'Play or pause'],
        ['← / →', 'Step a frame'],
        ['S', 'Split at playhead'],
        ['I / O', 'Set A / B'],
        ['L', 'Loop'],
        ['Delete', 'Remove clips'],
        ['Ctrl / ⌘ + D', 'Duplicate'],
        ['Ctrl / ⌘ + S', 'Save'],
        ['Ctrl / ⌘ + Z', 'Undo'],
        ['Shift + drag ruler', 'Set playback range'],
      ]
        .map(([a, b]) => `<b>${a}</b><span>${b}</span>`)
        .join('')}</div>
      <details><summary>Surround &amp; automation</summary><p>In Mixer select 5.1 or 7.1, choose a clip with audio, then open Automation. Generate a path from picture position or audio levels and edit its individual points. Monitor with a compatible multichannel output or check the stereo fold-down. Export surround WAV to keep discrete channels.</p></details>
      <details><summary>Workflows, tags &amp; moves</summary><p>Use the clip menu to create a workflow from an edit. Set an output and a destination for each stage. Use File &amp; metadata rules to build an ordered set of conditions. Review audio pairs before starting. Test one file in a ZIP first. To move originals, import the source with Add folder and grant write access to both locations. Keep the editor foregrounded while rendering.</p></details>
      <details><summary>On-device storage</summary><p>Project files store references and edits. Archive with media includes the full bin, including unused items. Local autosave stores one latest edit per browser. A saved profile keeps workspace and monitoring settings. Physical files, tags and multichannel output depend on device support.</p></details>
      <button class="primary" data-done>Continue editing</button></div>`
    );
    body.querySelector('[data-done]').onclick = body.close;
  }
  const items = {
    workspace: (a) => F.dock.menu(a),
    offline: () => F.offline.open(),
    saveAs: () => F.saveProject(true),
    split: F.split,
    duplicate: () => F.duplicate(),
    undo: F.undo,
    redo: F.redo,
    delete: () => F.deleteClips(),
    save: () => F.saveProject(),
    open: F.openProject,
    copy: () => F.saveProject(true),
    archive: () => F.saveProject(false, true),
    settings,
    meta: () => F.output.metadata(),
    about,
    new: () => F.startProject(),
    sample: () => F.startProject(true),
    relink: F.relink,
    project: (a) =>
      F.menu(a, [
        ['file-plus', 'New project', items.new],
        ['folder-open', 'Open project or archive', items.open, 'Ctrl O'],
        ['settings-2', 'Project settings', settings],
        ['tags', 'Metadata', items.meta],
        null,
        ['save', 'Save project', items.save, 'Ctrl S'],
        ['copy', 'Save a copy', items.copy],
        ['archive', 'Archive with media', items.archive],
        null,
        ['folder-sync', 'Relink media', F.relink],
        ['layers', 'Preview proxies', items.proxy],
        ['workflow', 'Workflows', items.flows],
        ['image', 'Thumbnail', items.poster],
        null,
        ['film', 'Open sample project', items.sample],
        ['circle-help', 'Help & shortcuts', about],
      ]),
    import: () => F.pickFiles(),
    folder: () => F.pickFiles(true),
    imports: (a) =>
      F.menu(a, [
        ['file-plus', 'Add files', items.import],
        ['folder-plus', 'Add folder', items.folder],
        ['mic', 'Record voiceover', items.record],
        ['link', 'Relink media', F.relink],
      ]),
    edit: () => F.mobile('monitor'),
    moveLayer: () => {
      F.moveLayer = !F.moveLayer;
      $('moveLayer').classList.toggle('chosen', F.moveLayer);
      $('screen').style.cursor = F.moveLayer ? 'move' : Number($('zoom').value) > 1 ? 'grab' : 'default';
      if (F.moveLayer) F.toast('Drag the selected layer in the preview');
    },
    export: () => {
      F.pause();
      F.output.open();
    },
    poster: () => {
      F.pause();
      F.dock.show('thumbnail');
    },
    flows: () => {
      F.pause();
      F.dock.show('workflows');
    },
    fromClip: () => {
      F.pause();
      F.flows.fromClip(F.clip());
    },
    mixer: () => F.dock.show('mixer'),
    scopes: () => F.fx.scopes($('picture')),
    proxy: () => F.proxy.open(),
    sync: () => F.sound.sync(),
    record: () => F.sound.record(),
    captions: F.exportCaptions,
    layout: F.showLayout,
    clipMenu: (a) => {
      const c = F.clip();
      if (!c) return;
      const actions = [
        ['scissors', 'Split', F.split, 'S'],
        ['copy-plus', 'Duplicate', F.duplicate, 'Ctrl D'],
        ['repeat', 'Repeat…', items.repeat],
        [
          'clock',
          'Edit timing',
          () => {
            F.inspector('video');
            F.mobile('inspector');
            const d = document.querySelector('[data-key=Timing]');
            if (d) {
              d.open = true;
              d.scrollIntoView({ block: 'nearest' });
            }
          },
        ],
        ['crop', 'Trim to A/B', items.trimAB],
        [
          'repeat-2',
          'Set A/B to clip',
          () => {
            F.a = c.start;
            F.b = c.start + c.duration;
            F.refresh();
          },
        ],
      ];
      if (F.trackOf(c)?.type === 'video')
        actions.push(
          [
            'eye-off',
            c.hidden ? 'Show picture' : 'Hide picture',
            () => {
              c.hidden = !c.hidden;
              F.commit();
            },
          ],
          ['square-dashed', 'Hide picture in A/B', items.hideRange]
        );
      if (F.asset(c.assetId)?.hasAudio) {
        actions.push(
          [
            'volume-x',
            c.muted ? 'Unmute clip' : 'Mute clip',
            () => {
              c.muted = !c.muted;
              F.commit();
            },
          ],
          ['volume-1', 'Mute in A/B', items.muteRange]
        );
        if (F.trackOf(c).type === 'video') actions.push(['unlink', 'Separate sound', F.detach]);
        if (c.detachedFrom) actions.push(['link', 'Reattach to original video', F.relinkAudio]);
      }
      if (F.trackOf(c)?.locked) return F.toast('Unlock this track first');
      if (F.selected.size > 1) actions.push(['audio-lines', 'Sync by waveform', items.sync]);
      if (F.asset(c.assetId)?.type === 'video' && F.trackOf(c).type === 'video')
        actions.push(['scan', 'Stabilise picture', () => F.fx.stabilise(c)]);
      F.menu(a, [
        ...actions,
        null,
        ['workflow', 'Save as workflow', items.fromClip],
        ['trash-2', 'Delete', () => F.deleteClips()],
      ]);
    },
    audioTab: () => F.inspector('audio'),
    detach: F.detach,
    trimAB: () => F.applyRange('trim'),
    hideRange: () => F.applyRange('hide'),
    muteRange: () => F.applyRange('mute'),
    repeat: async () => {
      const n = Number(await F.ask('Additional copies · 1 to 500', '2'));
      if (n > 0 && n <= 500 && Number.isInteger(n)) F.duplicate(n);
    },
    start: () => {
      F.pause();
      F.seek(0);
    },
    end: () => {
      F.pause();
      F.seek(F.duration());
    },
    play: () => F.play(),
    prev: () => {
      F.pause();
      F.seek(F.t - 1 / F.p.fps);
    },
    next: () => {
      F.pause();
      F.seek(F.t + 1 / F.p.fps);
    },
    jump: async () => {
      F.pause();
      const value = await F.ask('Go to time · HH:MM:SS:FF or seconds', F.time(F.t));
      if (value) F.seek(F.parseTime(value));
    },
    loop: () => {
      F.pause();
      F.loop = !F.loop;
      F.refresh();
    },
    ab: F.rangeDialog,
    full: F.toggleScreen,
    volume: F.monitorOutput,
  };
  F.command = (action, anchor = $('workspaceMenu')) => {
    if (typeof items[action] === 'function') return items[action](anchor);
    if (F.dock.catalog[action]) return F.dock.show(action);
  };
  F.bindCommands = (doc) => {
    doc.addEventListener('click', async (e) => {
      const button = e.target.closest('[data-do]');
      if (!button) return;
      const fn = items[button.dataset.do];
      if (fn)
        try {
          await fn(button);
        } catch (err) {
          F.error(err);
        }
    });
    document.querySelectorAll('#dest button').forEach((b) => {
      b.title = b.textContent.trim();
    });
    doc.addEventListener('keydown', (e) => {
      if (
        e.defaultPrevented ||
        doc.querySelector('dialog[open]') ||
        e.target.matches('input,textarea,select,[contenteditable=true]')
      )
        return;
      const key = e.key.toLowerCase(),
        ctrl = e.ctrlKey || e.metaKey;
      if (!ctrl && key === 'escape') {
        doc.querySelector('.dropdown')?.remove();
        F.dock.escape();
        $('monitor').classList.remove('cinema');
        return;
      }
      const fn = ctrl
        ? { s: items.save, o: items.open, z: e.shiftKey ? F.redo : F.undo, y: F.redo, d: F.duplicate }[key]
        : {
            ' ': items.play,
            arrowleft: items.prev,
            arrowright: items.next,
            s: F.split,
            l: items.loop,
            delete: () => F.deleteClips(e.shiftKey),
            backspace: () => F.deleteClips(e.shiftKey),
            i: () => {
              F.a = F.t;
              if (F.b <= F.a) F.b = null;
              F.refresh();
            },
            o: () => {
              F.b = F.t;
              if (F.a >= F.b) F.a = 0;
              F.refresh();
            },
            home: items.start,
            end: items.end,
          }[key];
      if (fn) {
        e.preventDefault();
        Promise.resolve(fn()).catch(F.error);
      }
    });
    doc.addEventListener('dragover', (e) => {
      if (e.dataTransfer.types.includes('Files')) e.preventDefault();
    });
    doc.addEventListener('drop', (e) => {
      if (!e.dataTransfer.files.length || e.defaultPrevented) return;
      e.preventDefault();
      if (!doc.querySelector('dialog[open]')) F.ingest([...e.dataTransfer.files]).catch(F.error);
    });
  };
  F.bindCommands(document);
  F.refresh = () => {
    $('projectName').textContent = F.p.name;
    document.title = F.p.name + ' · Fusideo';
    $('res').textContent = `${F.p.width} × ${F.p.height} · ${F.p.fps} fps`;
    $('loopButton').classList.toggle('chosen', F.loop);
    const c = F.clip();
    if (!c || F.trackOf(c)?.type !== 'video' || F.trackOf(c).locked) {
      F.moveLayer = false;
      $('moveLayer').classList.remove('chosen');
      $('moveLayer').disabled = true;
    } else $('moveLayer').disabled = false;
    F.refreshBin();
    F.inspector();
    F.timeline.mount($('timeline'));
    F.preview();
    F.dock.refresh();
  };
  F.resetHistory();
  F.workspace();
  F.bin('media');
  F.refresh();
  F.boot()
    .catch(F.error)
    .finally(() => {
      $('startup').remove();
      document.querySelector('main').removeAttribute('inert');
    });
  F.offline.register();
})();
