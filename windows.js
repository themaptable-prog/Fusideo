(() => {
  'use strict';
  const { tab, create, group } = F.parts;
  const { esc, icon } = F;
  const children = new Map();
  let detail = null,
    overlay,
    opening = false,
    lastDoc = document;
  const all = () => [...children.values()].filter((w) => !w.win.closed);
  const get = (id) => children.get(id);
  const current = () => F.dock.state();
  const saved = () => F.get('monitorSets', []);
  const visible = () => (detail ? Array.from(detail.screens) : [screen]);
  const geometry = (s) => ({
    left: s.availLeft || 0,
    top: s.availTop || 0,
    width: s.availWidth,
    height: s.availHeight,
  });
  const ratio = (s) => s.availWidth / s.availHeight;
  const label = (s, i) =>
    [
      s.label || 'Display ' + (i + 1),
      s.availWidth + ' × ' + s.availHeight,
      s.isPrimary ? 'Primary' : '',
      ratio(s) > 2.5 ? 'Ultrawide' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  const sorted = () => visible().sort((a, b) => a.availLeft - b.availLeft || a.availTop - b.availTop);
  const signature = () =>
    sorted()
      .map((s) => Object.values(geometry(s)).join('x'))
      .join('|');
  F.activeDocument = () => (lastDoc.defaultView && !lastDoc.defaultView.closed ? lastDoc : document);
  function bind(doc) {
    doc.addEventListener(
      'pointerdown',
      (e) => {
        lastDoc = doc;
        if (!e.target.closest('.dropdown')) doc.querySelector('.dropdown')?.remove();
      },
      true
    );
    doc.defaultView.addEventListener('focus', () => (lastDoc = doc));
    if (doc !== document) {
      F.bindCommands(doc);
      F.bindToolKeys?.(doc);
    }
  }
  function sync() {
    for (const w of all()) {
      const doc = w.win.document;
      doc.documentElement.style.cssText = document.documentElement.style.cssText;
      doc.body.dataset.detail = F.layout.detail;
    }
  }
  function title(w, p) {
    const doc = w.win.document;
    doc.title = p.name + ' · ' + F.p.name + ' · Fusideo';
    doc.querySelector('.dk-sat strong').textContent = p.name;
  }
  function release(id) {
    const w = get(id);
    if (!w) return;
    children.delete(id);
    lastDoc = document;
    for (const node of [...w.host.children]) F.$('parking').append(node);
    if (!w.win.closed) w.win.close();
  }
  function closeAll() {
    for (const id of [...children.keys()]) release(id);
  }
  function reconcile(pages) {
    for (const w of all()) if (!pages.some((p) => p.id === w.id)) release(w.id);
  }
  function open(p, bounds) {
    if (get(p.id)) {
      get(p.id).win.focus();
      return;
    }
    if (document.querySelector('dialog[open]') && overlay) {
      overlay.close();
      overlay = null;
    }
    const fit = geometry(screen);
    const width = Math.round(bounds?.width || Math.min(880, fit.width * 0.8));
    const height = Math.round(bounds?.height || Math.min(690, fit.height * 0.8));
    let opts = 'popup=yes,resizable=yes,width=' + width + ',height=' + height;
    if (bounds) opts += ',left=' + Math.round(bounds.left) + ',top=' + Math.round(bounds.top);
    const win = window.open('', '_blank', opts);
    if (!win || win.closed) {
      F.toast('Window blocked. The tab is available here. Allow pop-ups to detach it.', 6000);
      F.dock.openPage(p);
      return;
    }
    const doc = win.document;
    doc.documentElement.lang = 'en';
    for (const style of document.querySelectorAll('style,link[rel=stylesheet],link[rel=icon]')) {
      const copy = style.cloneNode(true);
      if (style.href) copy.href = style.href;
      doc.head.append(copy);
    }
    doc.body.className = 'dk-secondary';
    doc.body.innerHTML = `<header class="dk-sat row">${icon('panels-top-left')}<strong class="grow"></strong><button data-add>${icon('plus')} Add</button><button data-home>${icon('panel-left-close')} Dock back</button></header><main class="dk-sat-host"></main>`;
    const host = doc.querySelector('main');
    const w = { win, host, id: p.id };
    children.set(w.id, w);
    sync();
    bind(doc);
    doc.querySelector('[data-add]').onclick = () => F.dock.catalogue(F.dock.page(p.id));
    doc.querySelector('[data-home]').onclick = () => F.dock.dockBack(F.dock.page(p.id));
    win.addEventListener(
      'pagehide',
      () => {
        if (!children.has(p.id)) return;
        children.delete(p.id);
        lastDoc = document;
        const page = F.dock.page(p.id);
        if (page) F.dock.dockBack(page);
      },
      { once: true }
    );
    if (bounds)
      try {
        win.moveTo(bounds.left, bounds.top);
        win.resizeTo(width, height);
      } catch {}
    F.dock.render();
  }
  function mapBoxes(screens) {
    const rects = screens.map(geometry);
    const minX = Math.min(...rects.map((r) => r.left)),
      minY = Math.min(...rects.map((r) => r.top));
    const w = Math.max(...rects.map((r) => r.left + r.width)) - minX,
      h = Math.max(...rects.map((r) => r.top + r.height)) - minY;
    const k = Math.min(100 / w, 65 / h);
    return `<div class="dk-map" style="aspect-ratio:100/${Math.max(15, h * k)}">${rects.map((r, i) => `<div class="dk-display" title="${esc(label(screens[i], i))}" style="left:${(r.left - minX) * k + (100 - w * k) / 2}%;top:${(r.top - minY) * k}%;width:${r.width * k}%;height:${r.height * k}%">${i + 1}${ratio(screens[i]) > 2.5 ? ' · 2 zones' : ''}</div>`).join('')}</div>`;
  }
  function zone(screen, i) {
    const b = geometry(screen);
    if (['left', 'right'].includes(i)) {
      b.width = Math.floor(b.width / 2);
      if (i === 'right') b.left += b.width;
    }
    return b;
  }
  function manager() {
    overlay?.close();
    const d = (overlay = F.dialog('Displays & windows', '', { wide: true }));
    d.addEventListener('dispose', () => {
      if (overlay === d) overlay = null;
    });
    function draw() {
      if (!d.isConnected) return;
      const screens = sorted(),
        pages = current().pages,
        wide = [...screens].sort((a, b) => b.availWidth - a.availWidth)[0];
      const hasWide = ratio(wide) > 2.5;
      const monitorSelect = (selected) =>
        screens
          .map(
            (s, i) =>
              `<option value="${i}" ${selected === s ? 'selected' : ''}>${i + 1} · ${esc(label(s, i))}</option>`
          )
          .join('');
      const recommended = hasWide
        ? 'One continuous timeline below two resizable work areas. Use the side display for clean video and the upper one for meters and status.'
        : screens.length > 1
          ? 'Keep the selected workspace in front. Place a clean output or mixer on a second display.'
          : 'Keep tools in tabs or open a separate window and position it manually.';
      d.innerHTML = `<div class="stack dk-window-options">
    <div class="row wrap"><strong class="grow">${detail ? screens.length + ' extended display' + (screens.length === 1 ? '' : 's') : 'Current window'}</strong>
    <button data-scan>${icon('monitor')} ${detail ? 'Refresh screens' : 'Detect displays'}</button><button data-gather>Gather windows</button></div>
    ${mapBoxes(screens)}<span class="muted">${recommended}</span>
    <div class="row wrap"><select aria-label="Monitor preset" data-layout><option value="Edit">Editing desk</option><option value="Mix">Surround mixing</option><option value="Colour">Colour grading</option><option value="Batch">Batch processing</option></select><button data-apply>Prepare display tabs</button></div>
    <div class="stack">${pages
      .map((p, i) => {
        const open = get(p.id);
        const rect = p.display;
        const main = detail?.currentScreen || screens[0];
        const other = screens.filter((s) => s !== main);
        const def = rect
          ? screens[rect.screen]
          : other.length
            ? other[(i - 1 + other.length) % other.length]
            : main;
        return `<div class="dk-screen-row" data-i="${i}"><strong>${esc(p.name)}</strong>
        <select aria-label="Display for ${esc(p.name)}">${monitorSelect(def)}</select>
        <select aria-label="Zone for ${esc(p.name)}"><option value="whole">Whole</option><option value="left">Left half</option><option value="right">Right half</option></select>
        <button data-open>${open ? 'Position' : 'Open'}</button>${open ? '<button data-dock>Dock</button>' : ''}</div>`;
      })
      .join('')}</div>
    <span class="muted">Open each window from its own button. Use Dock to return it. Window sizing follows browser and system limits.</span>
    <div class="row wrap"><button data-save>Save desk</button>${saved()
      .map(
        (s, i) =>
          `<button data-recall="${i}">${esc(s.name)} ${signature() === s.signature ? '· matches' : ''}</button>`
      )
      .join('')}</div></div>`;
      d.querySelector('[data-scan]').onclick = async () => {
        if (!window.getScreenDetails) return F.toast('Use Open and position windows manually in this browser.');
        try {
          detail = await window.getScreenDetails();
          detail.onscreenschange = changed;
          draw();
        } catch {
          F.toast('Display access unavailable. Open windows individually and drag them into place.');
        }
      };
      d.querySelector('[data-gather]').onclick = () => {
        for (const w of all().reverse()) F.dock.dockBack(F.dock.page(w.id));
        draw();
      };
      d.querySelector('[data-apply]').onclick = () => {
        const selected = d.querySelector('[data-layout]').value;
        const c = create,
          wideView = hasWide || innerWidth >= 1360;
        const split = (...items) => group(wideView ? 'row' : 'tabs', items);
        const top = (...items) => group('column', items, [55, 45]);
        const templates = {
          Edit: [
            top(split(c('library'), c('preview'), c('inspector')), c('timeline')),
            c('program'),
            top(c('meters'), c('queue')),
          ],
          Mix: [
            top(split(c('mixer'), c('routing')), c('timeline')),
            split(c('panner'), c('eq')),
            top(c('program'), c('timecode')),
          ],
          Colour: [top(split(c('colour'), c('scopes'), c('looks')), c('timeline')), c('program'), c('compare')],
          Batch: [split(c('workflows'), c('rehearsal')), c('pairing'), top(c('queue'), c('conflicts'))],
        };
        const names = {
          Edit: ['Edit', 'Clean output', 'Monitor'],
          Mix: ['Console', 'Room & EQ', 'Picture'],
          Colour: ['Grade', 'Clean output', 'Reference'],
          Batch: ['Batch', 'Pairs', 'Progress'],
        };
        const targets = [wide, ...screens.filter((s) => s !== wide).sort((a, b) => b.availHeight - a.availHeight)];
        const tabs = templates[selected].map((root, i) => ({
          ...tab(names[selected][i], ['clapperboard', 'monitor', 'chart-line'][i], root),
          display: { screen: Math.max(0, screens.indexOf(targets[i])), zone: 'whole' },
        }));
        F.dock.install({ pages: tabs, active: tabs[0].id, preset: selected });
        draw();
        F.toast('Desk prepared. Keep the first tab here. Open the other two where you want them.');
      };
      const readData = (r, p) =>
        (p.display = { screen: +r.querySelector('select').value, zone: r.querySelectorAll('select')[1].value });
      d.querySelectorAll('[data-i]').forEach((row) => {
        const p = pages[+row.dataset.i];
        row.querySelectorAll('select')[1].value = p.display?.zone || 'whole';
        row.onchange = () => readData(row, p);
        row.querySelector('[data-open]').onclick = () => {
          const x = readData(row, p);
          const spec = zone(screens[x.screen] || screens[0], x.zone);
          if (get(p.id)) {
            const w = get(p.id).win;
            try {
              w.moveTo(spec.left, spec.top);
              w.resizeTo(spec.width, spec.height);
              w.focus();
            } catch {
              F.toast('Drag the window into place');
            }
          } else {
            overlay = null;
            open(p, detail ? spec : undefined);
            if (d.isConnected) overlay = d;
            draw();
          }
        };
        if (get(p.id))
          row.querySelector('[data-dock]').onclick = () => {
            F.dock.dockBack(p);
            draw();
          };
      });
      d.querySelector('[data-save]').onclick = async () => {
        const name = await F.ask('Desk name', 'My desk');
        if (!name) return;
        d.querySelectorAll('[data-i]').forEach((row) => readData(row, pages[+row.dataset.i]));
        const set = { name, signature: signature(), layout: current() };
        if (F.set('monitorSets', [set, ...saved().filter((s) => s.name !== name)])) draw();
      };
      d.querySelectorAll('[data-recall]').forEach(
        (b) =>
          (b.onclick = () => {
            F.dock.install(saved()[+b.dataset.recall].layout);
            draw();
          })
      );
    }
    draw();
  }
  function changed() {
    const monitors = visible();
    for (const w of all()) {
      const x = w.win.screenX + w.win.outerWidth / 2,
        y = w.win.screenY + w.win.outerHeight / 2;
      if (
        !monitors.some(
          (s) =>
            x >= s.availLeft && x < s.availLeft + s.availWidth && y >= s.availTop && y < s.availTop + s.availHeight
        )
      )
        release(w.id);
    }
    F.dock.render();
    if (overlay) manager();
    else F.toast('Displays changed · Workspace → Displays & windows');
  }
  function start() {
    bind(document);
    addEventListener('pagehide', closeAll);
  }
  F.windows = { open, start, all, get, manager, release, reconcile, title, sync, closeAll };
})();
