(() => {
  'use strict';
  const { catalog, create, group, tab, preset, sizeFor, sizes, layouts } = F.parts;
  const { icon, esc, $, clone } = F;
  const tiers = { simple: 'Simple', intermediate: 'Intermediate', professional: 'Professional' };
  const titles = { row: 'Side by side', column: 'Vertical stack', tabs: 'Tabs' };
  let size = sizeFor(innerWidth, innerHeight),
    desks = F.get('desks2', {}),
    active,
    focus = '',
    moving = null;
  const undo = [],
    redo = [];
  const label = (n) =>
    n.label || F.toolFace?.(n.kind, n.id)?.name || catalog[n.kind]?.label || titles[n.axis] || n.name || 'Group';
  const glyph = (n) => n.icon || F.toolFace?.(n.kind, n.id)?.icon || catalog[n.kind]?.icon || 'panels-top-left';
  const page = (id) => active.pages.find((p) => p.id === id);
  const current = () => page(active.active) || active.pages[0];
  function walk(node, fn, parent = null) {
    if (!node) return;
    fn(node, parent);
    for (const part of node.parts || []) walk(part, fn, node);
  }
  function rows() {
    const all = [];
    for (const p of active.pages) walk(p.root, (n, parent) => all.push({ n, p, parent }));
    return all;
  }
  const locate = (n) => rows().find((r) => r.n === n);
  function contains(n, b) {
    return n === b || !!n?.parts?.some((x) => contains(x, b));
  }
  function isPinned(n) {
    return !!n?.pinned || !!n?.parts?.some(isPinned);
  }
  function valid(layout) {
    const ids = new Set();
    const id = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(x) && !ids.has(x) && ids.add(x);
    function check(n, d) {
      if (!n || !id(n.id) || d > 36) return false;
      if (n.kind === 'group')
        return (
          Object.hasOwn(titles, n.axis) &&
          Array.isArray(n.parts) &&
          Array.isArray(n.weights) &&
          n.parts.every((part) => check(part, d + 1))
        );
      return Object.hasOwn(catalog, n.kind) && !n.parts;
    }
    return (
      Array.isArray(layout?.pages) &&
      layout.pages.length > 0 &&
      layout.pages.every((p) => id(p.id) && typeof p.name === 'string' && (!p.root || check(p.root, 0)))
    );
  }
  function load() {
    if (!valid(desks[size]))
      desks[size] = preset(
        F.layout.detail === 'simple' ? 'Story Maker' : F.layout.detail === 'intermediate' ? 'Creator' : 'Studio',
        size
      );
    active = desks[size];
    if (!page(active.active)) active.active = active.pages[0].id;
  }
  const save = () => F.set('desks2', desks);
  function remember() {
    undo.push({ layout: clone(active), detail: F.layout.detail });
    if (undo.length > 45) undo.shift();
    redo.length = 0;
  }
  function moveHistory(from, to) {
    if (!from.length) return F.toast('No further layout changes');
    const previous = from.pop();
    to.push({ layout: clone(active), detail: F.layout.detail });
    active = desks[size] = previous.layout;
    F.layout.detail = previous.detail;
    focus = '';
    F.windows.reconcile(active.pages);
    F.theme();
    render();
  }
  function change(fn) {
    remember();
    focus = '';
    fn();
    render();
  }
  function detail(value) {
    change(() => {
      F.layout.detail = value;
      F.layout.mode = value === 'simple' ? 'Basic' : 'Studio';
      F.theme();
    });
  }
  function replace(n, next) {
    const { p, parent } = locate(n);
    if (parent) {
      const i = parent.parts.indexOf(n);
      if (next) parent.parts[i] = next;
      else {
        parent.parts.splice(i, 1);
        parent.weights.splice(i, 1);
      }
      if (parent.selected === n.id) parent.selected = (next || parent.parts[0])?.id;
    } else p.root = next;
  }
  function remove(n) {
    const { parent } = locate(n);
    replace(n, null);
    if (parent && parent.parts.length === 1) replace(parent, parent.parts[0]);
  }
  function reveal(n) {
    const { p } = locate(n);
    walk(p.root, (x) => {
      if (contains(x, n)) {
        x.hidden = false;
        x.collapsed = false;
        if (x.parts && x !== n) x.selected = x.parts.find((part) => contains(part, n))?.id;
      }
    });
    if (!F.windows.get(p.id)) active.active = p.id;
  }
  function insert(n, p, target, how) {
    n.hidden = false;
    if (!p.root) p.root = n;
    else {
      target ||= p.root;
      const axis = ['left', 'right'].includes(how) ? 'row' : ['top', 'bottom'].includes(how) ? 'column' : 'tabs';
      const before = how === 'left' || how === 'top';
      const { parent } = locate(target);
      if (target.axis === axis && !target.pinned) {
        const k = before ? 'unshift' : 'push';
        target.parts[k](n);
        target.weights[k](1);
        target.selected = n.id;
      } else if (parent?.axis === axis) {
        const idx = parent.parts.indexOf(target) + (before ? 0 : 1);
        parent.parts.splice(idx, 0, n);
        parent.weights.splice(idx, 0, parent.weights[parent.parts.indexOf(target)] || 1);
        parent.selected = n.id;
      } else {
        const combined = group(axis, before ? [n, target] : [target, n]);
        combined.selected = n.id;
        replace(target, combined);
      }
    }
    reveal(n);
  }
  function transfer(n, p, to, how) {
    if (!p || n === to || contains(n, to)) return;
    if (isPinned(n)) return F.toast('Unpin the component first');
    const from = locate(n);
    if (how === 'swap') {
      if (!from || !to || isPinned(to) || contains(to, n)) return F.toast('Choose a different unlocked component');
      change(() => {
        const dest = locate(to);
        const a = from.parent?.parts.indexOf(n),
          b = dest.parent?.parts.indexOf(to);
        if (from.parent) from.parent.parts[a] = to;
        else from.p.root = to;
        if (dest.parent) dest.parent.parts[b] = n;
        else dest.p.root = n;
        if (dest.parent?.selected === to.id) dest.parent.selected = n.id;
        if (from.parent !== dest.parent && from.parent?.selected === n.id) from.parent.selected = to.id;
        reveal(n);
      });
      return;
    }
    change(() => {
      if (from) remove(n);
      if (to && !locate(to)) to = null;
      insert(n, p, to, how);
    });
  }
  const nextId = (n) => {
    walk(n, (x) => {
      const index = x.parts?.findIndex((y) => y.id === x.selected);
      x.id = F.id();
      x.pinned = false;
      if (index >= 0) x.activeIndex = index;
    });
    walk(n, (x) => {
      if (x.activeIndex != null) {
        x.selected = x.parts[x.activeIndex]?.id;
        delete x.activeIndex;
      }
    });
    return n;
  };
  function openPage(p) {
    const w = F.windows.get(p.id);
    if (w) {
      w.win.focus();
      return;
    }
    focus = '';
    active.active = p.id;
    render();
  }
  function show(kind) {
    if (!catalog[kind]) return;
    const matches = rows().filter((r) => r.n.kind === kind);
    const found =
      matches.find((x) => x.p === current() && !x.n.hidden) || matches.find((x) => !x.n.hidden) || matches[0];
    if (found) {
      if (found.p === current() && document.querySelector('[data-node="' + found.n.id + '"]:not(.dk-collapsed)'))
        return;
      focus = '';
      reveal(found.n);
      render();
      F.windows.get(found.p.id)?.win.focus();
    } else add(kind, current());
  }
  function add(kind, p, how = 'tabs') {
    const n = create(kind);
    change(() => insert(n, p, p.root, how));
  }
  function applyLayout(name) {
    change(() => {
      F.windows.closeAll();
      active = desks[size] = preset(name, size);
      F.layout.detail = name === 'Story Maker' ? 'simple' : name === 'Creator' ? 'intermediate' : 'professional';
      F.layout.mode = F.layout.detail === 'simple' ? 'Basic' : 'Studio';
      F.theme();
    });
  }
  function shown(n) {
    return !!n && !n.hidden && (!n.parts || n.parts.some(shown));
  }
  function visibleParts(n) {
    const parts = n.parts.filter(shown);
    if (n.axis !== 'tabs') return parts;
    const chosen = parts.find((x) => x.id === n.selected) || parts[0];
    return chosen ? [chosen] : [];
  }
  function visibleIds(n, set) {
    if (!shown(n) || n.collapsed) return;
    set.add(n.id);
    if (n.parts) for (const x of visibleParts(n)) visibleIds(x, set);
  }
  function minimum(n, dim) {
    if (!shown(n)) return 0;
    if (n.collapsed) return dim === 'height' ? 40 : 76;
    if (!n.parts) return Math.max(1, Number(n[dim === 'width' ? 'minW' : 'minH']) || catalog[n.kind][dim]);
    const all = visibleParts(n).map((child) => minimum(child, dim));
    const along = n.axis === (dim === 'width' ? 'row' : 'column');
    return (
      (along ? all.reduce((a, b) => a + b, 0) + Math.max(0, all.length - 1) * F.layout.gap : Math.max(0, ...all)) +
      (n.axis === 'tabs' && dim === 'height' ? 38 : 0)
    );
  }
  function makeEl(cls, tag = 'div') {
    const el = document.createElement(tag);
    el.className = cls;
    return el;
  }
  function btn(parent, title, glyph, text, act, cls = 'ghost') {
    const b = makeEl(cls, 'button');
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = (glyph ? icon(glyph, 16) : '') + (text ? '<span>' + esc(text) + '</span>' : '');
    b.onclick = (e) => {
      e.stopPropagation();
      act(b);
    };
    parent.append(b);
    return b;
  }
  function splitHandle(prev, next, n, a, b, axis) {
    const h = makeEl('dk-divider');
    h.role = 'separator';
    h.tabIndex = 0;
    h.ariaLabel = 'Resize panels';
    h.ariaOrientation = axis === 'row' ? 'vertical' : 'horizontal';
    const field = axis === 'row' ? 'width' : 'height';
    const measure = (x) => x.getBoundingClientRect()[field];
    const indices = [n.parts.indexOf(a), n.parts.indexOf(b)];
    function start() {
      remember();
      const x = measure(prev),
        y = measure(next),
        sum = x + y;
      const nodes = [...prev.parentElement.children].filter((e) => e.dataset.node);
      const lengths = nodes.map(measure);
      const unit = lengths.reduce((a, b) => a + b, 0) / lengths.length;
      nodes.forEach((node, i) => {
        const k = n.parts.findIndex((part) => part.id === node.dataset.node);
        n.weights[k] = lengths[i] / unit;
        node.style.flexGrow = n.weights[k];
      });
      const min = (x) => minimum(x, field);
      const max = (x) => Number(x[axis === 'row' ? 'maxW' : 'maxH']) || Infinity;
      return (delta) => {
        const value = Math.min(max(a), sum - min(b), Math.max(x + delta, min(a), sum - max(b)));
        if (value <= 0 || value >= sum) return;
        prev.style.flexGrow = n.weights[indices[0]] = value / unit;
        next.style.flexGrow = n.weights[indices[1]] = (sum - value) / unit;
      };
    }
    h.onpointerdown = (e) => {
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      const set = start(),
        key = axis === 'row' ? 'clientX' : 'clientY';
      h.onpointermove = (next) => set(next[key] - e[key]);
      h.onlostpointercapture = () => {
        h.onpointermove = null;
        save();
      };
    };
    h.ondblclick = () =>
      change(() => {
        n.weights = n.parts.map(() => 1);
      });
    h.onkeydown = (e) => {
      if (!e.key.startsWith('Arrow')) return;
      e.preventDefault();
      e.stopPropagation();
      start()(['ArrowUp', 'ArrowLeft'].includes(e.key) ? -24 : 24);
      save();
    };
    return h;
  }
  function clearDrag() {
    if (!moving) return;
    moving.target?.removeAttribute('data-drop');
    moving.handle.classList.remove('dk-lift');
    moving.ghost.remove();
    moving = null;
  }
  function hook(handle, n) {
    handle.title = label(n) + ' · click for options, drag to move';
    handle.setAttribute('aria-label', label(n) + ' menu');
    handle.oncontextmenu = (e) => {
      e.preventDefault();
      openMenu(handle, n);
    };
    let ignore = false;
    handle.onclick = (e) => {
      e.stopPropagation();
      if (!ignore) openMenu(handle, n);
      ignore = false;
    };
    handle.onpointerdown = (e) => {
      ignore = false;
      if (e.button !== 0 || isPinned(n)) return;
      const doc = handle.ownerDocument;
      const touch = e.pointerType === 'touch';
      const begin = () => {
        if (moving) return;
        clearTimeout(timer);
        ignore = true;
        const ghost = makeEl('dk-ghost');
        ghost.innerHTML = icon(glyph(n)) + ' ' + esc(label(n));
        doc.body.append(ghost);
        moving = { ghost, handle };
        handle.classList.add('dk-lift');
        drag(e);
      };
      function drag(ev) {
        if (!moving) {
          if (!touch && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 6) begin();
          if (!moving) return;
        }
        const m = moving;
        Object.assign(m.ghost.style, { top: ev.clientY + 14 + 'px', left: ev.clientX + 10 + 'px' });
        const point = doc.elementFromPoint(ev.clientX, ev.clientY);
        const dest = point?.closest('[data-page-id]') || point?.closest('[data-node]');
        m.target?.removeAttribute('data-drop');
        m.target = null;
        if (!dest) return;
        const to = rows().find((r) => r.n.id === dest.dataset.node);
        const p = to?.p || page(dest.dataset.pageId);
        if (!p || contains(n, to?.n) || (!to && p.root === n)) return;
        const rect = dest.getBoundingClientRect(),
          x = (ev.clientX - rect.x) / rect.width,
          y = (ev.clientY - rect.y) / rect.height;
        const d = Math.min(x, 1 - x, y, 1 - y);
        const how = !to
          ? 'tabs'
          : ev.altKey
            ? 'swap'
            : d > 0.255
              ? 'tabs'
              : d === x
                ? 'left'
                : d === y
                  ? 'top'
                  : d === 1 - x
                    ? 'right'
                    : 'bottom';
        m.target = dest;
        m.to = to?.n;
        m.p = p;
        m.how = how;
        dest.dataset.drop = how;
        m.ghost.textContent =
          label(n) +
          ' · ' +
          { left: 'Left', right: 'Right', top: 'Above', bottom: 'Below', tabs: 'Tab', swap: 'Swap' }[how];
      }
      const timer = touch ? setTimeout(begin, 310) : null;
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = drag;
      function stop(ev) {
        clearTimeout(timer);
        handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
        const m = moving;
        clearDrag();
        if (ev.type === 'pointerup' && m?.target) transfer(n, m.p, m.to, m.how);
      }
      handle.onpointerup = handle.onpointercancel = stop;
    };
  }
  function drawNode(host, n, weight = 1) {
    const box = makeEl('dk-node');
    host.append(box);
    box.dataset.node = n.id;
    box.style.flexGrow = weight;
    if (n.accent) box.style.setProperty('--accent', n.accent);
    for (const [field, prop] of [
      ['maxW', 'maxWidth'],
      ['maxH', 'maxHeight'],
    ])
      if (n[field] && !n.collapsed) box.style[prop] = n[field] + 'px';
    box.style.minWidth = minimum(n, 'width') + 'px';
    box.style.minHeight = minimum(n, 'height') + 'px';
    if (n.collapsed) box.classList.add('dk-collapsed');
    if (!n.parts || n.collapsed) {
      const handle = makeEl('ghost icon dk-handle', 'button');
      handle.innerHTML = icon(glyph(n), 17);
      hook(handle, n);
      if (n.pinned) handle.classList.add('dk-locked');
      if (n.collapsed) {
        box.append(handle);
        btn(box, 'Expand ' + label(n), 'chevrons-up-down', label(n), () => change(() => (n.collapsed = false)));
        return box;
      }
      box.dataset.kind = n.kind;
      box.dataset.view = n.view || 'auto';
      box.classList.add('pane', 'dk-leaf');
      F.views.place(box, n, handle);
      return box;
    }
    box.classList.add('dk-' + n.axis);
    const display = visibleParts(n);
    if (n.axis === 'tabs') {
      const bar = makeEl('dk-sub');
      box.append(bar);
      const config = btn(bar, 'Tab group options', 'panels-top-left', '', null, 'ghost icon dk-handle');
      hook(config, n);
      for (const part of n.parts.filter(shown)) {
        const button = btn(bar, label(part), glyph(part), label(part), () => {
          n.selected = part.id;
          render();
        });
        if (part === display[0]) button.classList.add('dk-selected');
        button.oncontextmenu = (e) => {
          e.preventDefault();
          openMenu(button, part);
        };
      }
    }
    let prev;
    display.forEach((part, i) => {
      const child = drawNode(box, part, n.axis === 'tabs' ? 1 : n.weights[n.parts.indexOf(part)] || 1);
      if (i && n.axis !== 'tabs')
        box.insertBefore(splitHandle(prev, child, n, display[i - 1], part, n.axis), child);
      prev = child;
    });
    return box;
  }
  function drawPage(host, p) {
    const node = rows().find((r) => r.p === p && r.n.id === focus)?.n || p.root;
    if (!shown(node)) {
      const empty = makeEl('dk-empty');
      host.append(empty);
      btn(empty, 'Add component', 'plus', 'Add component', () => catalogue(p));
      if (p.root)
        btn(empty, 'Show hidden components', 'eye', 'Restore hidden', () =>
          change(() => walk(p.root, (n) => (n.hidden = false)))
        );
      return;
    }
    const plane = makeEl('dk-plane');
    plane.style.minWidth = minimum(node, 'width') + 'px';
    plane.style.minHeight = minimum(node, 'height') + 'px';
    host.append(plane);
    drawNode(plane, node);
    if (node.id === focus)
      btn(
        plane,
        'Restore layout',
        'minimize-2',
        'Restore',
        () => {
          focus = '';
          render();
        },
        'dk-restore'
      );
  }
  function nav(bar) {
    bar.replaceChildren();
    for (const p of active.pages) {
      if (p.hidden) continue;
      const b = btn(
        bar,
        p.name,
        p.icon,
        p.name,
        (anchor) => {
          if (p === current() && !F.windows.get(p.id)) pageMenu(anchor, p);
          else openPage(p);
        },
        p === current() ? 'active current' : ''
      );
      b.dataset.pageId = p.id;
      if (F.windows.get(p.id)) b.insertAdjacentHTML('beforeend', icon('external-link', 13));
      b.oncontextmenu = (e) => {
        e.preventDefault();
        pageMenu(b, p);
      };
    }
    btn(bar, 'New workspace tab', 'plus', '', () => newPage(), 'dk-new');
    bar.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  let rendering = false;
  function render() {
    if (rendering) return;
    rendering = true;
    try {
      const windows = F.windows.all();
      let main =
        active.pages.find((p) => p.id === active.active && !p.hidden && !F.windows.get(p.id)) ||
        active.pages.find((p) => !p.hidden && !F.windows.get(p.id));
      if (!main) {
        main = tab('Workspace', 'layout-grid', null);
        active.pages.push(main);
      }
      active.active = main.id;
      const targets = [{ host: $('workspace'), p: main }];
      for (const w of windows) {
        const p = page(w.id);
        if (p) {
          F.windows.title(w, p);
          targets.push({ host: w.host, p });
        }
      }
      const visible = new Set();
      for (const { p } of targets)
        visibleIds(rows().find((r) => r.p === p && r.n.id === focus)?.n || p.root, visible);
      F.views.begin(visible);
      nav($('dest'));
      nav($('mobileTabs'));
      for (const { host, p } of targets) {
        host.replaceChildren();
        drawPage(host, p);
      }
      F.views.end(new Set(rows().map((r) => r.n.id)));
      F.refresh();
      save();
    } finally {
      rendering = false;
    }
  }

  function form(title, html, submit, action = 'Apply') {
    const d = F.dialog(title, `<form class="stack">${html}<button class="primary">${esc(action)}</button></form>`);
    const f = d.querySelector('form');
    f.onsubmit = (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(f));
      try {
        if (submit(data) !== false) d.close();
      } catch (error) {
        F.error(error);
      }
    };
    return d;
  }
  const field = (name, title, control) => `<label class="field">${esc(title)}${control}</label>`;
  const select = (name, list, value) =>
    `<select name="${name}">${list.map(([k, v]) => `<option value="${esc(k)}" ${k === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  const entry = (key, title, value) =>
    field(key, title, `<input name="${key}" value="${esc(value)}" maxlength="56">`);
  function identity(n, title) {
    const icons = Array.from(
      new Set([
        glyph(n),
        'clapperboard',
        'layout-grid',
        'tv',
        'star',
        'bookmark',
        'layers',
        'heart',
        'mouse-pointer-2',
        ...Object.values(catalog).map((c) => c.icon),
      ])
    );
    return (
      entry('name', 'Name', title) +
      `<label class="field">Icon<input type="hidden" name="symbol" value="${esc(glyph(n))}"></label><div class="dk-icons">${icons.map((g, i) => `<button type="button" title="${esc(g)}" data-glyph="${esc(g)}" class="icon ${i ? 'ghost' : 'chosen'}">${icon(g)}</button>`).join('')}</div>`
    );
  }
  function pickIcon(d) {
    d.querySelectorAll('[data-glyph]').forEach(
      (b) =>
        (b.onclick = () => {
          d.querySelector('[name=symbol]').value = b.dataset.glyph;
          d.querySelectorAll('[data-glyph]').forEach(
            (other) => (other.className = other === b ? 'icon chosen' : 'icon ghost')
          );
        })
    );
    d.querySelector('[name=name]').select();
  }
  function customise(n) {
    const num = (key, title) =>
      field(
        key,
        title,
        `<input type="number" name="${key}" min="${key.endsWith('W') ? 100 : 44}" max="12000" placeholder="Auto" value="${n[key] || ''}">`
      );
    const views = [
      ['auto', 'Automatic'],
      ['compact', 'Compact'],
      ['comfortable', 'Comfortable'],
    ];
    if (n.kind === 'library') views.push(['cards', 'Cards'], ['list', 'List']);
    if (n.kind === 'preview') views.push(['clean', 'Picture only'], ['noBar', 'Hide transport']);
    if (n.kind === 'timeline') views.push(['tracks', 'Tracks only']);
    const d = form(
      'Component settings',
      identity(n, label(n)) +
        field('view', 'Presentation', select('view', views, n.view || 'auto')) +
        '<div class="form-grid">' +
        num('minW', 'Minimum width') +
        num('minH', 'Minimum height') +
        num('maxW', 'Maximum width') +
        num('maxH', 'Maximum height') +
        '</div>' +
        `<label class="row"><input name="tint" type="checkbox" ${n.accent ? 'checked' : ''}> Custom accent<input name="accent" type="color" value="${esc(n.accent || F.layout.accent)}"></label>`,
      (data) => {
        for (const key of ['W', 'H'])
          if (
            +data['max' + key] &&
            +data['max' + key] < (+data['min' + key] || catalog[n.kind]?.[key === 'W' ? 'width' : 'height'] || 0)
          )
            throw Error('Maximum must fit the minimum');
        change(() => {
          n.label = data.name.trim();
          n.icon = data.symbol;
          n.view = data.view;
          n.accent = data.tint ? data.accent : '';
          for (const key of ['minW', 'minH', 'maxW', 'maxH']) n[key] = Number(data[key]) || 0;
        });
      }
    );
    pickIcon(d);
  }
  function send(n, swap = false) {
    const targets = rows().filter(
      (entry) =>
        !contains(n, entry.n) && !contains(entry.n, n) && (!swap || (!entry.n.parts && !isPinned(entry.n)))
    );
    const options = active.pages.flatMap((p) => {
      const list = targets.filter((r) => r.p === p).map(({ n: x }) => [x.id, p.name + ' / ' + label(x)]);
      return swap ? list : [[p.id, p.name + ' · whole tab'], ...list];
    });
    if (!swap) options.unshift(['new', 'New tab']);
    if (!options.length) return F.toast('No other available component');
    form(
      (swap ? 'Swap ' : 'Send ') + label(n),
      field('to', 'Destination', select('to', options, '')) +
        (swap
          ? ''
          : field(
              'how',
              'Position',
              select(
                'how',
                [
                  ['tabs', 'Group as tabs'],
                  ['left', 'Left'],
                  ['right', 'Right'],
                  ['top', 'Above'],
                  ['bottom', 'Below'],
                ],
                'tabs'
              )
            )),
      (data) => {
        if (data.to === 'new') {
          moveToPage(n);
          return;
        }
        const dest = targets.find((r) => r.n.id === data.to);
        const p = dest?.p || page(data.to);
        if (p?.root === n) throw Error('Choose a different destination');
        transfer(n, p, dest?.n, swap ? 'swap' : data.how);
      },
      swap ? 'Swap' : 'Move'
    );
  }
  function moveToPage(n, popup = false) {
    const from = locate(n);
    if (!from) return;
    if (from.p.root === n && popup) {
      F.windows.open(from.p);
      return;
    }
    const next = tab(label(n), glyph(n), n);
    if (popup) {
      next.returnTo = from.p.id;
      const host = from.parent;
      const index = host.parts.indexOf(n);
      // Store a neighbour and the split proportions. A panel can be edited or
      // grouped in its own window without rolling back the rest of the desk.
      next.home = {
        parent: host.id,
        axis: host.axis,
        index,
        weight: host.weights[index],
        after: host.parts[index + 1]?.id,
        before: host.parts[index - 1]?.id,
        other: host.weights[1 - index],
        wasPair: host.parts.length === 2,
      };
    }
    change(() => {
      remove(n);
      active.pages.push(next);
      if (!popup) active.active = next.id;
    });
    if (popup) F.windows.open(next);
  }
  function dockBack(p) {
    if (!p) return;
    const dest = page(p.returnTo);
    F.windows.release(p.id);
    if (dest && dest !== p && p.root) {
      const n = p.root;
      active.pages = active.pages.filter((x) => x !== p);
      const home = p.home;
      const inDest = (id) => rows().find((r) => r.p === dest && r.n.id === id)?.n;
      const host = inDest(home?.parent);
      const sibling = inDest(home?.after) || inDest(home?.before);
      dest.hidden = false;
      if (host?.parts && host.axis === home.axis) {
        const near = host.parts.indexOf(sibling);
        const idx =
          near === -1 ? Math.min(home.index, host.parts.length) : near + (sibling.id === home.before ? 1 : 0);
        host.parts.splice(idx, 0, n);
        host.weights.splice(idx, 0, +home.weight || 1);
        reveal(n);
      } else if (home?.wasPair && sibling && Object.hasOwn(titles, home.axis)) {
        const order = home.index ? [sibling, n] : [n, sibling];
        const weights = order.map((x) => (x === n ? +home.weight || 1 : +home.other || 1));
        replace(sibling, group(home.axis, order, weights));
        reveal(n);
      } else insert(n, dest, dest.root, 'tabs');
    } else {
      p.hidden = false;
      active.active = p.id;
    }
    focus = '';
    render();
  }
  function openMenu(anchor, n) {
    const { parent, p } = locate(n);
    const entry = (g, name, action, hint) => [g, name, action, hint];
    const edits = [
      entry('maximize-2', focus === n.id ? 'Restore layout' : 'Maximise', () => {
        focus = focus === n.id ? '' : n.id;
        render();
      }),
      entry('panel-top-close', n.collapsed ? 'Expand' : 'Collapse', () =>
        change(() => (n.collapsed = !n.collapsed))
      ),
      entry('eye-off', 'Hide', () => change(() => (n.hidden = true))),
      entry(n.pinned ? 'pin-off' : 'pin', n.pinned ? 'Unpin position' : 'Pin position', () =>
        change(() => (n.pinned = !n.pinned))
      ),
      entry('settings-2', 'View, size & icon', () => customise(n)),
    ];
    if (!n.parts)
      edits.push(
        entry(
          'sliders-horizontal',
          'Detail level',
          () =>
            F.menu(
              anchor,
              [['inherit', 'Profile default'], ...Object.entries(tiers)].map(([k, t]) => [
                'check',
                t,
                () => change(() => (n.detail = k === 'inherit' ? '' : k)),
                (n.detail || 'inherit') === k ? '✓' : '',
              ])
            ),
          tiers[n.detail] || 'Auto'
        )
      );
    if (
      ((catalog[n.kind]?.engine === 'picture' && n.kind !== 'scopes') ||
        [
          'inspector',
          'visual',
          'audioClip',
          'effectEdit',
          'mixer',
          'meters',
          'eq',
          'routing',
          'dynamics',
          'panner',
          'loudness',
          'phase',
          'spectral',
        ].includes(n.kind)) &&
      (F.clip() || n.clipId)
    ) {
      edits.push(
        entry('lock', n.clipId ? 'Follow selection' : 'Lock to selected clip', () =>
          change(() => {
            if (n.clipId) {
              delete n.clipId;
              delete n.trackId;
            } else {
              n.clipId = F.clip().id;
              n.trackId = F.clip().trackId;
            }
          })
        )
      );
    }
    if (n.parts)
      for (const [axis, title] of Object.entries(titles))
        edits.push(entry('layout-grid', title, () => change(() => (n.axis = axis)), n.axis === axis ? '✓' : ''));
    edits.push(
      null,
      entry('plus', 'Add beside…', () => catalogue(p, n))
    );
    if (!isPinned(n)) {
      edits.push(
        entry('move', 'Move or send to…', () => send(n)),
        entry('arrow-left-right', 'Swap with…', () => send(n, true)),
        entry('external-link', 'Pop out', () => moveToPage(n, true))
      );
    }
    edits.push(
      entry('copy-plus', 'Another view', () => {
        const copy = nextId(clone(n));
        transfer(copy, p, n, 'right');
      })
    );
    if (parent) edits.push(entry('layers', 'Group options', () => openMenu(anchor, parent)));
    edits.push(entry('trash-2', 'Remove from layout', () => change(() => remove(n))));
    F.menu(anchor, edits);
  }
  function newPage(p = null) {
    const d = form(
      p ? 'Edit workspace tab' : 'New workspace tab',
      identity(p || { icon: 'layout-grid' }, p?.name || 'New tab'),
      (data) => {
        const name = data.name.trim();
        if (!name) throw Error('Enter a tab name');
        if (p)
          change(() => {
            p.name = name;
            p.icon = data.symbol;
          });
        else {
          const page = tab(name, data.symbol, null);
          change(() => {
            active.pages.push(page);
            active.active = page.id;
          });
          catalogue(page);
        }
      }
    );
    pickIcon(d);
  }
  function pageMenu(anchor, p) {
    const idx = active.pages.indexOf(p);
    const reorder = (delta) =>
      change(() => {
        active.pages.splice(idx, 1);
        active.pages.splice(idx + delta, 0, p);
      });
    const options = [
      ['plus', 'Add component', () => catalogue(p)],
      ['pencil', 'Name & icon', () => newPage(p)],
      [
        'copy',
        'Duplicate tab',
        () =>
          change(() => {
            const other = tab(p.name + ' copy', p.icon, p.root ? nextId(clone(p.root)) : null);
            active.pages.push(other);
            active.active = other.id;
          }),
      ],
      [
        'external-link',
        F.windows.get(p.id) ? 'Dock here' : 'Pop out tab',
        () => (F.windows.get(p.id) ? dockBack(p) : F.windows.open(p)),
      ],
      ['pin', p.pinned ? 'Unpin tab' : 'Pin tab', () => change(() => (p.pinned = !p.pinned))],
    ];
    if (p.root) options.push(['layers', 'Root group options', () => openMenu(anchor, p.root)]);
    if (!p.pinned) {
      if (idx) options.push(['arrow-left', 'Move left', () => reorder(-1)]);
      if (idx < active.pages.length - 1) options.push(['arrow-right', 'Move right', () => reorder(1)]);
      options.push(['eye-off', p.hidden ? 'Show tab' : 'Hide tab', () => change(() => (p.hidden = !p.hidden))]);
      if (active.pages.length > 1)
        options.push([
          'trash-2',
          'Remove tab',
          () =>
            change(() => {
              F.windows.release(p.id);
              active.pages.splice(idx, 1);
            }),
        ]);
    }
    F.menu(anchor, options);
  }
  function catalogue(p = current(), target = p.root) {
    const d = F.dialog(
      'Add component · ' + p.name,
      `<div class="dk-filters"><div class="search">${icon('search')}<input type="search" aria-label="Find component" placeholder="Find a component"></div>${select(
        'placement',
        [
          ['tabs', 'As a tab'],
          ['right', 'Right'],
          ['left', 'Left'],
          ['bottom', 'Below'],
          ['top', 'Above'],
          ['page', 'New page'],
          ['pop', 'New window'],
        ],
        size === 'Phone' ? 'tabs' : target === p.root ? 'tabs' : 'right'
      )}</div><div class="dk-catalog"></div>`,
      { wide: true }
    );
    const query = d.querySelector('input'),
      list = d.querySelector('.dk-catalog');
    function draw() {
      list.replaceChildren();
      let category = '';
      for (const c of Object.values(catalog)) {
        if (!(c.label + ' ' + c.area + ' ' + c.kind).toLowerCase().includes(query.value.trim().toLowerCase()))
          continue;
        if (c.area !== category) {
          category = c.area;
          const title = makeEl('', 'h4');
          title.textContent = category;
          list.append(title);
        }
        btn(
          list,
          c.label,
          c.icon,
          c.label,
          () => {
            const how = d.querySelector('select').value;
            d.close();
            const n = create(c.kind);
            if (how === 'page' || how === 'pop') {
              const next = tab(c.label, c.icon, n);
              change(() => {
                active.pages.push(next);
                if (how === 'page') active.active = next.id;
              });
              if (how === 'pop') F.windows.open(next);
            } else transfer(n, p, target, how);
          },
          'dk-choice'
        );
      }
      if (!list.children.length) list.textContent = 'No matching components';
    }
    query.oninput = draw;
    draw();
    query.focus();
  }
  function map() {
    const d = F.dialog(
      'Workspace map · ' + size,
      `<div class="dk-filters"><div class="search">${icon('search')}<input type="search" placeholder="Find visible or hidden components"></div><button data-new>New tab</button><button data-add class="primary">Add component</button></div><div class="dk-tree"></div>`,
      { wide: true }
    );
    const list = d.querySelector('.dk-tree'),
      input = d.querySelector('input');
    d.querySelector('[data-new]').onclick = () => {
      d.close();
      newPage();
    };
    d.querySelector('[data-add]').onclick = () => {
      d.close();
      catalogue();
    };
    function draw() {
      list.replaceChildren();
      for (const p of active.pages) {
        const all = rows().filter(
          (r) => r.p === p && label(r.n).toLowerCase().includes(input.value.trim().toLowerCase())
        );
        if (input.value && !all.length && !p.name.toLowerCase().includes(input.value.toLowerCase())) continue;
        const h = makeEl('row dk-tree-page');
        list.append(h);
        btn(
          h,
          p.name,
          p.icon,
          p.name + (p.hidden ? ' · hidden' : '') + (F.windows.get(p.id) ? ' ↗' : ''),
          () => {
            p.hidden = false;
            d.close();
            openPage(p);
          },
          'grow ghost'
        );
        btn(h, 'Add to ' + p.name, 'plus', '', () => {
          d.close();
          catalogue(p);
        });
        btn(h, 'Edit ' + p.name, 'pencil', '', () => {
          d.close();
          newPage(p);
        });
        btn(h, 'Options for ' + p.name, 'ellipsis', '', (b) => {
          d.close();
          pageMenu($('workspaceMenu'), p);
        });
        for (const { n, parent } of all) {
          const line = makeEl('row');
          list.append(line);
          if (parent) line.style.paddingLeft = '1.5rem';
          btn(
            line,
            'Show ' + label(n),
            glyph(n),
            label(n) + (n.collapsed ? ' · collapsed' : '') + (n.pinned ? ' · pinned' : ''),
            () => {
              d.close();
              p.hidden = false;
              focus = '';
              reveal(n);
              render();
              F.windows.get(p.id)?.win.focus();
            },
            'grow ghost'
          );
          btn(line, n.hidden ? 'Show' : 'Hide', n.hidden ? 'eye-off' : 'eye', '', () => {
            change(() => (n.hidden = !n.hidden));
            draw();
          });
          if (!isPinned(n))
            btn(line, 'Move ' + label(n), 'move', '', () => {
              d.close();
              send(n);
            });
          btn(line, 'Settings for ' + label(n), 'settings-2', '', () => {
            d.close();
            openMenu($('workspaceMenu'), n);
          });
        }
      }
    }
    input.oninput = draw;
    draw();
  }
  function presets() {
    const d = F.dialog(
      'Layout presets · ' + size,
      `<div class="stack"><div class="dk-presets"></div><hr><strong>Use this arrangement for another window size</strong><div class="row">${select(
        'size',
        sizes.filter((s) => s !== size).map((s) => [s, s]),
        ''
      )}<button data-copy>Copy layout</button></div></div>`
    );
    const icons = [
      'clapperboard',
      'wand-sparkles',
      'shapes',
      'rows-3',
      'columns-2',
      'audio-lines',
      'palette',
      'workflow',
    ];
    layouts.forEach((name, i) =>
      btn(
        d.querySelector('.dk-presets'),
        name,
        icons[i],
        name,
        () => {
          d.close();
          applyLayout(name);
        },
        'dk-choice'
      )
    );
    d.querySelector('[data-copy]').onclick = () => {
      const to = d.querySelector('select').value;
      desks[to] = clone(active);
      save();
      F.toast(to + ' arrangement saved');
    };
  }
  function menu(anchor) {
    F.menu(anchor, [
      ['plus', 'Add component', () => catalogue()],
      ['panels-top-left', 'Workspace map', map],
      ['square-pen', 'Current tab options', () => pageMenu(anchor, current())],
      ['layout-template', 'Layout presets', presets, size],
      ['monitor', 'Displays & windows', () => F.windows.manager()],
      [
        'panel-bottom-open',
        'Gather all windows',
        () => {
          for (const w of F.windows.all().slice().reverse()) dockBack(page(w.id));
          render();
        },
      ],
      null,
      ['sliders-horizontal', 'Custom controls', () => show('custom')],
      ['list-tree', 'Action lists', () => show('actions')],
      ['search', 'Commands', () => show('commands')],
      ['palette', 'Appearance', F.appearance],
      ['save', 'Save profile', F.saveProfile],
      ['hard-drive', 'Offline & setup', F.offline.open],
      null,
      ['undo-2', 'Undo layout change', () => moveHistory(undo, redo), 'Alt Z'],
      ['redo-2', 'Redo layout change', () => moveHistory(redo, undo)],
      ['rotate-ccw', 'Reset to Studio', () => applyLayout('Studio')],
    ]);
  }
  function init() {
    load();
    F.mobile = (id) => {
      const kind = id === 'monitor' ? 'preview' : id;
      if (size === 'Phone' || size === 'Tablet' || !rows().some((r) => r.p === current() && r.n.kind === kind))
        show(kind);
    };
    F.windows.start();
    F.sound.mixer = () => show('mixer');
    render();
    let timer;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const next = sizeFor(innerWidth, innerHeight);
        if (size === next || F.windows.all().length || document.fullscreenElement) return;
        size = next;
        focus = '';
        undo.length = redo.length = 0;
        load();
        render();
      }, 220);
    });
    document.addEventListener('keydown', (e) => {
      if (e.altKey && e.key.toLowerCase() === 'z' && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        e.shiftKey ? moveHistory(redo, undo) : moveHistory(undo, redo);
      }
    });
    document.addEventListener('toolface', (e) => {
      const el = $('workspace').querySelector('[data-node="' + CSS.escape(e.detail.id) + '"]');
      if (el?.querySelector('.dk-heading strong'))
        el.querySelector('.dk-heading strong').textContent = e.detail.name;
      if (el && e.detail.colour) el.style.setProperty('--accent', e.detail.colour);
      if (el && e.detail.icon) el.querySelector('.dk-handle').innerHTML = icon(e.detail.icon);
    });
  }
  F.dock = {
    init,
    catalog,
    show,
    menu,
    detail,
    presets,
    render,
    catalogue,
    change,
    dockBack,
    openPage,
    map,
    page,
    current,
    minimum,
    state: () => active,
    refresh: F.views.refresh,
    tick: F.views.tick,
    syncTheme: () => F.windows?.sync(),
    snapshot: () => clone(desks),
    valid,
    restore(obj) {
      F.windows.closeAll();
      desks = clone(obj || {});
      load();
      undo.length = redo.length = 0;
      focus = '';
      render();
    },
    install(layout) {
      if (!valid(layout)) throw Error('Invalid workspace');
      change(() => {
        F.windows.closeAll();
        active = desks[size] = layout;
      });
    },
    escape() {
      clearDrag();
      if (focus) {
        focus = '';
        render();
      }
    },
    findElement(id) {
      for (const w of F.windows?.all() || []) {
        const el = w.win.document.getElementById(id);
        if (el) return el;
      }
    },
  };
})();
