'use strict';

const el = id => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';
const INCH_TO_CM = 2.54;
const STAGE_W = 420;
const STAGE_H = 360;
const LANG_KEY = 'pan-scale.language';
const STATE_KEY = 'pan-scale.state.v1';
const SCHEMA_VERSION = 1;

const LIMITS = {
  dimCm: { min: 2, max: 120 },
  dimIn: { min: 1, max: 48 },
  hCm: { min: 0.5, max: 30 },
  hIn: { min: 0.2, max: 12 },
  count: { min: 1, max: 6 }
};

const PRESETS = {
  '6to8': {
    orig: { shape: 'round', unit: 'in', d: 6, w: 6, l: 8, h: 3, count: 1 },
    target: { shape: 'round', unit: 'in', d: 8, w: 8, l: 10, h: 3, count: 1 }
  },
  pizza: {
    orig: { shape: 'round', unit: 'in', d: 12, w: 12, l: 12, h: 1, count: 1 },
    target: { shape: 'round', unit: 'in', d: 9, w: 9, l: 9, h: 1, count: 2 }
  },
  r2s: {
    orig: { shape: 'round', unit: 'in', d: 8, w: 8, l: 8, h: 3, count: 1 },
    target: { shape: 'square', unit: 'in', d: 8, w: 8, l: 8, h: 3, count: 1 }
  },
  loaf: {
    orig: { shape: 'round', unit: 'in', d: 6, w: 6, l: 6, h: 3, count: 1 },
    target: { shape: 'rect', unit: 'cm', d: 18, w: 18, l: 8, h: 7, count: 1 }
  }
};

function defaultIngredients() {
  return [
    { id: 1, key: 'defFlour', name: '', amount: 100 },
    { id: 2, key: 'defSugar', name: '', amount: 80 },
    { id: 3, key: 'defEggs', name: '', amount: 150 },
    { id: 4, key: 'defMilk', name: '', amount: 60 }
  ];
}

function defaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    orig: { ...PRESETS['6to8'].orig },
    target: { ...PRESETS['6to8'].target },
    useDepth: false,
    rounding: 'smart',
    ingredients: defaultIngredients(),
    nextIngId: 5
  };
}

let isDragging = false;
let dragScaleRef = null;
let loadedFromHash = false;
let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try {
  choice ||= matchLanguage(localStorage.getItem(LANG_KEY));
} catch {}

// Global safety net — show friendly banner instead of dead white screen.
function showErrorBanner() {
  const banner = el('errorBanner');
  if (banner) banner.hidden = false;
}
window.addEventListener('error', showErrorBanner);
window.addEventListener('unhandledrejection', showErrorBanner);
el('errorReload').onclick = () => {
  state = defaultState();
  saveState();
  el('errorBanner').hidden = true;
  translate();
};

function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function roundTo(val, step) {
  return Math.round(val / step) * step;
}

function trimNum(val, decimals = 1) {
  const fixed = Number(val).toFixed(decimals);
  return fixed.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
}

function toCm(val, unit) {
  return unit === 'in' ? val * INCH_TO_CM : val;
}

function fromCm(cm, unit) {
  return unit === 'in' ? cm / INCH_TO_CM : cm;
}

function sanitizePan(raw, fallback) {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const shape = ['round', 'square', 'rect'].includes(raw.shape) ? raw.shape : fallback.shape;
  const unit = ['cm', 'in'].includes(raw.unit) ? raw.unit : fallback.unit;
  const lim = unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm;
  const hLim = unit === 'in' ? LIMITS.hIn : LIMITS.hCm;
  return {
    shape,
    unit,
    d: Number(trimNum(clamp(raw.d, lim.min, lim.max, fallback.d), 1)),
    w: Number(trimNum(clamp(raw.w, lim.min, lim.max, fallback.w), 1)),
    l: Number(trimNum(clamp(raw.l, lim.min, lim.max, fallback.l), 1)),
    h: Number(trimNum(clamp(raw.h, hLim.min, hLim.max, fallback.h), 1)),
    count: Math.round(clamp(raw.count, LIMITS.count.min, LIMITS.count.max, fallback.count))
  };
}

function sanitizeIngredients(raw) {
  if (!Array.isArray(raw)) return { list: defaultIngredients(), nextId: 5 };
  if (raw.length === 0) return { list: [], nextId: 1 };
  const list = [];
  let maxId = 0;
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const id = Number.isInteger(item.id) && item.id > 0 ? item.id : maxId + 1;
    if (id > maxId) maxId = id;
    const key = ['defFlour', 'defSugar', 'defEggs', 'defMilk'].includes(item.key) ? item.key : null;
    const name = typeof item.name === 'string' ? item.name.slice(0, 60) : '';
    const amount = Number(trimNum(clamp(item.amount, 0, 99999, 0), 1));
    list.push({ id, key, name, amount });
  }
  return { list, nextId: maxId + 1 };
}

function parsePanToken(token, fallback) {
  if (!token) return null;
  const parts = token.split(',');
  if (parts.length < 4) return null;
  const shapeCode = parts[0];
  const shape = shapeCode === 'r' ? 'round' : shapeCode === 's' ? 'square' : shapeCode === 't' ? 'rect' : null;
  if (!shape) return null;
  const unit = parts[2] === 'cm' ? 'cm' : parts[2] === 'in' ? 'in' : null;
  if (!unit) return null;
  const count = Number(parts[3]);
  if (!Number.isFinite(count)) return null;
  if (shape === 'rect') {
    const w = Number(parts[1]);
    const l = Number(parts[4] ?? parts[1]);
    const h = Number(parts[5] ?? fallback.h);
    return sanitizePan({ shape, unit, d: w, w, l, h, count }, fallback);
  }
  const dim = Number(parts[1]);
  const h = Number(parts[4] ?? fallback.h);
  return sanitizePan({ shape, unit, d: dim, w: dim, l: dim, h, count }, fallback);
}

function encodePanToken(pan) {
  const s = pan.shape === 'round' ? 'r' : pan.shape === 'square' ? 's' : 't';
  if (pan.shape === 'rect') {
    return `${s},${trimNum(pan.w, 1)},${pan.unit},${pan.count},${trimNum(pan.l, 1)},${trimNum(pan.h, 1)}`;
  }
  const dim = pan.shape === 'round' ? pan.d : pan.w;
  return `${s},${trimNum(dim, 1)},${pan.unit},${pan.count},${trimNum(pan.h, 1)}`;
}

function loadState() {
  const base = defaultState();
  let saved = null;
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  if (saved && typeof saved === 'object') {
    base.orig = sanitizePan(saved.orig, base.orig);
    base.target = sanitizePan(saved.target, base.target);
    base.useDepth = Boolean(saved.useDepth);
    base.rounding = ['smart', '1', '0.1'].includes(saved.rounding) ? saved.rounding : 'smart';
    const ing = sanitizeIngredients(saved.ingredients);
    base.ingredients = ing.list;
    base.nextIngId = ing.nextId;
  }

  // Apply URL fragment overrides for this session without overwriting saved preferences.
  if (location.hash && location.hash.length > 1) {
    try {
      const params = new URLSearchParams(location.hash.slice(1));
      const a = parsePanToken(params.get('a'), base.orig);
      const b = parsePanToken(params.get('b'), base.target);
      if (a || b) {
        if (a) base.orig = a;
        if (b) base.target = b;
        if (params.has('d')) base.useDepth = params.get('d') === '1';
        loadedFromHash = true;
      }
    } catch {}
  }
  return base;
}

let state = loadState();

function saveState() {
  loadedFromHash = false;
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      orig: state.orig,
      target: state.target,
      useDepth: state.useDepth,
      rounding: state.rounding,
      ingredients: state.ingredients
    }));
  } catch {}
}

// Language & i18n
const language = el('language');
const dialog = document.querySelector('dialog');
el('version').textContent = RELEASE + ' · Beta';
language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) {
  language.add(new Option(text.name, code));
}

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function dict() {
  return messages[currentLang()] || messages.en;
}

function renderRichText(node, raw) {
  node.replaceChildren();
  const parts = String(raw || '').split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      node.append(strong);
    } else if (part) {
      node.append(document.createTextNode(part));
    }
  }
}

function translate() {
  const code = currentLang();
  const t = messages[code];
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = t.appName;
  const descMeta = document.querySelector('meta[name="description"]');
  if (descMeta) descMeta.setAttribute('content', t.metaDescription);
  language.options[0].textContent = t.auto;
  language.value = choice || 'auto';

  el('language').setAttribute('aria-label', t.language);
  el('help').setAttribute('aria-label', t.help);
  el('close').setAttribute('aria-label', t.close);
  el('moreApps').setAttribute('aria-label', t.moreAppsAria);
  el('swapBtn').setAttribute('aria-label', t.swap);
  el('shareBtn').setAttribute('aria-label', t.share);

  for (const node of document.querySelectorAll('[data-text]')) {
    const key = node.dataset.text;
    if (Object.hasOwn(t, key)) {
      if (['helpOverlay', 'helpMulti', 'helpShare', 'helpPrivacy'].includes(key)) {
        renderRichText(node, t[key]);
      } else {
        node.textContent = t[key];
      }
    }
  }

  // Update width/side labels based on current shapes.
  el('origWidthLabel').textContent = state.orig.shape === 'rect' ? t.width : t.side;
  el('targetWidthLabel').textContent = state.target.shape === 'rect' ? t.width : t.side;
  renderAll();
}

language.onchange = () => {
  choice = matchLanguage(language.value);
  try {
    if (choice) localStorage.setItem(LANG_KEY, choice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};

window.addEventListener('languagechange', () => {
  if (!choice) translate();
});

// Geometry calculations
function panDimsCm(pan) {
  if (pan.shape === 'round') {
    const d = toCm(pan.d, pan.unit);
    return { pw: d, ph: d, h: toCm(pan.h, pan.unit) };
  }
  if (pan.shape === 'square') {
    const w = toCm(pan.w, pan.unit);
    return { pw: w, ph: w, h: toCm(pan.h, pan.unit) };
  }
  return {
    pw: toCm(pan.w, pan.unit),
    ph: toCm(pan.l, pan.unit),
    h: toCm(pan.h, pan.unit)
  };
}

function singleAreaCm2(pan) {
  const { pw, ph } = panDimsCm(pan);
  if (pan.shape === 'round') return Math.PI * (pw / 2) * (pw / 2);
  return pw * ph;
}

function totalMetric(pan, useDepth) {
  const area = singleAreaCm2(pan) * pan.count;
  if (useDepth) return area * toCm(pan.h, pan.unit);
  return area;
}

function currentRatio() {
  const a = totalMetric(state.orig, state.useDepth);
  const b = totalMetric(state.target, state.useDepth);
  return a > 0 ? b / a : 1;
}

function formatWeight(value) {
  if (!Number.isFinite(value)) return '0';
  if (state.rounding === '1') return String(Math.round(value));
  if (state.rounding === '0.1') return trimNum(value, 1);
  // Smart precision: 0.1 g under 20, whole gram at 20+
  return value < 20 ? trimNum(value, 1) : String(Math.round(value));
}

function formatDimLabel(pan) {
  const u = pan.unit === 'in' ? '″' : ' cm';
  const prefix = pan.count > 1 ? `${pan.count}× ` : '';
  if (pan.shape === 'round') return `${prefix}⌀ ${trimNum(pan.d, 1)}${u}`;
  if (pan.shape === 'square') return `${prefix}${trimNum(pan.w, 1)}×${trimNum(pan.w, 1)}${u}`;
  return `${prefix}${trimNum(pan.w, 1)}×${trimNum(pan.l, 1)}${u}`;
}

function formatLegend(pan) {
  const area = Math.round(singleAreaCm2(pan) * pan.count);
  const dimText = formatDimLabel(pan);
  if (state.useDepth) {
    const vol = Math.round(totalMetric(pan, true));
    return `${dimText} · ${vol} mL`;
  }
  return `${dimText} · ${area} cm²`;
}

// Compute multi-pan positions centered at (0, 0) in cm coordinates.
function layoutCenters(pan) {
  const { pw, ph } = panDimsCm(pan);
  const gap = Math.max(0.55, Math.min(pw, ph) * 0.06);
  const stepX = pw + gap;
  const stepY = ph + gap;
  const n = pan.count;
  const centers = [];

  if (n === 1) {
    centers.push([0, 0]);
  } else if (n === 2) {
    if (pw > ph * 1.6) {
      centers.push([0, -stepY / 2], [0, stepY / 2]);
    } else {
      centers.push([-stepX / 2, 0], [stepX / 2, 0]);
    }
  } else if (n === 3) {
    if (pw > ph * 1.6) {
      centers.push([0, -stepY], [0, 0], [0, stepY]);
    } else {
      const yOffset = (pan.shape === 'round') ? (stepX * 0.866) / 2 : stepY / 2;
      centers.push([-stepX / 2, -yOffset], [stepX / 2, -yOffset], [0, yOffset]);
    }
  } else if (n === 4) {
    centers.push(
      [-stepX / 2, -stepY / 2], [stepX / 2, -stepY / 2],
      [-stepX / 2, stepY / 2], [stepX / 2, stepY / 2]
    );
  } else if (n === 5) {
    centers.push(
      [-stepX, -stepY / 2], [0, -stepY / 2], [stepX, -stepY / 2],
      [-stepX / 2, stepY / 2], [stepX / 2, stepY / 2]
    );
  } else {
    centers.push(
      [-stepX, -stepY / 2], [0, -stepY / 2], [stepX, -stepY / 2],
      [-stepX, stepY / 2], [0, stepY / 2], [stepX, stepY / 2]
    );
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [cx, cy] of centers) {
    minX = Math.min(minX, cx - pw / 2);
    maxX = Math.max(maxX, cx + pw / 2);
    minY = Math.min(minY, cy - ph / 2);
    maxY = Math.max(maxY, cy + ph / 2);
  }
  return { centers, pw, ph, bounds: { minX, maxX, minY, maxY } };
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

// Keep current transform metrics for pointer drag conversion.
let currentTransform = { cx: STAGE_W / 2, cy: STAGE_H / 2, pxPerCm: 10 };

function renderStage() {
  const axesG = el('stageAxes');
  const fillsG = el('stageFills');
  const strokesG = el('stageStrokes');
  const labelsG = el('stageLabels');
  const scaleG = el('stageScaleBar');
  const handlesG = el('stageHandles');

  axesG.replaceChildren();
  fillsG.replaceChildren();
  strokesG.replaceChildren();
  labelsG.replaceChildren();
  scaleG.replaceChildren();
  handlesG.replaceChildren();

  const origL = layoutCenters(state.orig);
  const targetL = layoutCenters(state.target);

  const unionW = Math.max(
    origL.bounds.maxX - origL.bounds.minX,
    targetL.bounds.maxX - targetL.bounds.minX,
    8
  );
  const unionH = Math.max(
    origL.bounds.maxY - origL.bounds.minY,
    targetL.bounds.maxY - targetL.bounds.minY,
    8
  );

  const padX = 46;
  const padTop = 36;
  const padBottom = 44;
  const availW = STAGE_W - padX * 2;
  const availH = STAGE_H - padTop - padBottom;
  const fitPxPerCm = Math.min(availW / unionW, availH / unionH);
  const pxPerCm = (isDragging && dragScaleRef) ? Math.min(dragScaleRef, fitPxPerCm) : fitPxPerCm;
  const centerX = STAGE_W / 2;
  const centerY = padTop + availH / 2;

  currentTransform = { cx: centerX, cy: centerY, pxPerCm };

  // Drafting crosshairs
  const spanX = (unionW * pxPerCm) / 2 + 18;
  const spanY = (unionH * pxPerCm) / 2 + 16;
  axesG.append(
    svgEl('line', {
      x1: (centerX - spanX).toFixed(1), y1: centerY.toFixed(1),
      x2: (centerX + spanX).toFixed(1), y2: centerY.toFixed(1),
      stroke: '#c9c1b2', 'stroke-width': 1, 'stroke-dasharray': '3 3'
    }),
    svgEl('line', {
      x1: centerX.toFixed(1), y1: (centerY - spanY).toFixed(1),
      x2: centerX.toFixed(1), y2: (centerY + spanY).toFixed(1),
      stroke: '#c9c1b2', 'stroke-width': 1, 'stroke-dasharray': '3 3'
    })
  );

  function drawPanSet(side, pan, layout) {
    const isTarget = side === 'target';
    const fill = isTarget ? 'rgba(159, 67, 43, 0.14)' : 'rgba(74, 69, 62, 0.12)';
    const stroke = isTarget ? '#9f432b' : '#4a453e';
    const strokeW = isTarget ? 2.1 : 1.7;
    const dash = isTarget ? '' : '6 4';
    const pwPx = layout.pw * pxPerCm;
    const phPx = layout.ph * pxPerCm;

    for (const [ox, oy] of layout.centers) {
      const x = centerX + ox * pxPerCm;
      const y = centerY + oy * pxPerCm;

      const fillAttrs = { fill, 'fill-opacity': 1 };
      const strokeAttrs = {
        fill: 'none', stroke, 'stroke-width': strokeW,
        'stroke-linejoin': 'round'
      };
      if (dash) strokeAttrs['stroke-dasharray'] = dash;

      if (pan.shape === 'round') {
        const r = Math.max(4, pwPx / 2);
        fillsG.append(svgEl('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: r.toFixed(1), ...fillAttrs }));
        strokesG.append(svgEl('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: r.toFixed(1), ...strokeAttrs }));
      } else {
        const rx = pan.shape === 'rect' ? 4 : 3;
        const left = x - pwPx / 2;
        const top = y - phPx / 2;
        fillsG.append(svgEl('rect', {
          x: left.toFixed(1), y: top.toFixed(1),
          width: Math.max(8, pwPx).toFixed(1), height: Math.max(8, phPx).toFixed(1),
          rx, ...fillAttrs
        }));
        strokesG.append(svgEl('rect', {
          x: left.toFixed(1), y: top.toFixed(1),
          width: Math.max(8, pwPx).toFixed(1), height: Math.max(8, phPx).toFixed(1),
          rx, ...strokeAttrs
        }));
      }

      // Tiny center registration cross
      strokesG.append(
        svgEl('line', { x1: (x - 4).toFixed(1), y1: y.toFixed(1), x2: (x + 4).toFixed(1), y2: y.toFixed(1), stroke, 'stroke-width': 1, opacity: 0.55 }),
        svgEl('line', { x1: x.toFixed(1), y1: (y - 4).toFixed(1), x2: x.toFixed(1), y2: (y + 4).toFixed(1), stroke, 'stroke-width': 1, opacity: 0.55 })
      );
    }

    // Crisp non-overlapping dimension callout tag
    const topEdge = centerY + layout.bounds.minY * pxPerCm;
    const botEdge = centerY + layout.bounds.maxY * pxPerCm;
    const labelY = isTarget ? Math.min(STAGE_H - 14, botEdge + 18) : Math.max(16, topEdge - 10);
    const label = svgEl('text', {
      x: centerX.toFixed(1),
      y: labelY.toFixed(1),
      'text-anchor': 'middle',
      fill: stroke,
      'font-size': 12.5,
      'font-weight': 650,
      'font-variant-numeric': 'tabular-nums',
      stroke: '#fcfaf5',
      'stroke-width': 4,
      'stroke-linejoin': 'round',
      'paint-order': 'stroke'
    });
    label.textContent = formatDimLabel(pan);
    labelsG.append(label);
  }

  drawPanSet('orig', state.orig, origL);
  drawPanSet('target', state.target, targetL);

  // Metric reference scale bar at bottom-left
  const candidates = [1, 2, 5, 10, 15, 20, 25, 50];
  let barCm = 10;
  for (const c of candidates) {
    const px = c * pxPerCm;
    if (px >= 42 && px <= 100) {
      barCm = c;
      break;
    }
    if (px < 42) barCm = c;
  }
  const barPx = barCm * pxPerCm;
  const bx = 16;
  const by = STAGE_H - 16;
  scaleG.append(
    svgEl('line', { x1: bx, y1: by, x2: (bx + barPx).toFixed(1), y2: by, stroke: '#5d574f', 'stroke-width': 1.4 }),
    svgEl('line', { x1: bx, y1: by - 4, x2: bx, y2: by + 2, stroke: '#5d574f', 'stroke-width': 1.4 }),
    svgEl('line', { x1: (bx + barPx).toFixed(1), y1: by - 4, x2: (bx + barPx).toFixed(1), y2: by + 2, stroke: '#5d574f', 'stroke-width': 1.4 })
  );
  const scaleTxt = svgEl('text', {
    x: bx,
    y: by - 6,
    fill: '#5d574f',
    'font-size': 10.5,
    'font-weight': 600,
    'font-variant-numeric': 'tabular-nums'
  });
  scaleTxt.textContent = `${barCm} cm`;
  scaleG.append(scaleTxt);

  // Draggable resize handles (Orig on left, Target on right -> never collide even at equal size)
  function drawHandle(side, pan, layout) {
    const isTarget = side === 'target';
    const [ox, oy] = layout.centers[isTarget ? layout.centers.length - 1 : 0];
    const cx = centerX + ox * pxPerCm;
    const cy = centerY + oy * pxPerCm;
    const hx = isTarget ? cx + (layout.pw * pxPerCm) / 2 : cx - (layout.pw * pxPerCm) / 2;
    const hy = pan.shape === 'rect' ? cy + (layout.ph * pxPerCm) / 2 : cy;
    const stroke = isTarget ? '#9f432b' : '#4a453e';
    const lim = pan.unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm;
    const curVal = pan.shape === 'round' ? pan.d : pan.w;
    const t = dict();

    const hit = svgEl('circle', {
      cx: hx.toFixed(1),
      cy: hy.toFixed(1),
      r: 26,
      fill: 'transparent',
      class: 'drag-hit' + (pan.shape === 'rect' ? ' diag' : ''),
      tabindex: 0,
      role: 'slider',
      'aria-label': (isTarget ? t.targetPan : t.originalPan) + ' ' + (pan.shape === 'round' ? t.diameter : t.width),
      'aria-valuemin': lim.min,
      'aria-valuemax': lim.max,
      'aria-valuenow': curVal
    });
    const knob = svgEl('circle', {
      cx: hx.toFixed(1),
      cy: hy.toFixed(1),
      r: 6.5,
      fill: isTarget ? '#9f432b' : '#fcfaf5',
      stroke: isTarget ? '#fcfaf5' : stroke,
      'stroke-width': isTarget ? 2 : 2,
      class: 'drag-knob',
      'pointer-events': 'none'
    });

    const handleCmX = isTarget ? (ox + layout.pw / 2) : (ox - layout.pw / 2);
    const handleCmY = pan.shape === 'rect' ? (oy + layout.ph / 2) : oy;
    hit.addEventListener('pointerdown', e => startDrag(e, side, handleCmX, handleCmY, layout.pw, layout.ph, hit));
    hit.addEventListener('keydown', e => handleSliderKey(e, side));
    handlesG.append(hit, knob);
  }

  drawHandle('orig', state.orig, origL);
  drawHandle('target', state.target, targetL);

  const t = dict();
  el('stageTitle').textContent = t.appName;
  el('stageDesc').textContent = `${t.originalShort}: ${formatLegend(state.orig)} / ${t.targetShort}: ${formatLegend(state.target)}`;
}

function dimStep(pan, field) {
  if (field === 'h') return 0.5;
  return pan.unit === 'cm' ? 1 : 0.5;
}

function handleSliderKey(e, side) {
  const pan = state[side];
  const step = dimStep(pan, 'w');
  const lim = pan.unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm;
  let field = pan.shape === 'round' ? 'd' : 'w';
  let delta = 0;
  if (e.key === 'ArrowRight') delta = step;
  else if (e.key === 'ArrowLeft') delta = -step;
  else if (e.key === 'ArrowUp') {
    if (pan.shape === 'rect') field = 'l';
    delta = step;
  } else if (e.key === 'ArrowDown') {
    if (pan.shape === 'rect') field = 'l';
    delta = -step;
  } else return;
  e.preventDefault();
  pan[field] = Number(trimNum(clamp(roundTo(pan[field] + delta, step), lim.min, lim.max, pan[field]), 1));
  saveState();
  renderAll();
}

function clientToSvg(clientX, clientY) {
  const svg = el('stage');
  const rect = svg.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / (rect.width || 1)) * STAGE_W,
    y: ((clientY - rect.top) / (rect.height || 1)) * STAGE_H
  };
}

function startDrag(e, side, handleCmX, handleCmY, startPwCm, startPhCm, hitEl) {
  if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  isDragging = true;
  dragScaleRef = currentTransform.pxPerCm;
  setActivePanTab(side);
  hitEl.classList.add('dragging');
  try { hitEl.setPointerCapture(e.pointerId); } catch {}

  const startPt = clientToSvg(e.clientX, e.clientY);
  const startPxPerCm = currentTransform.pxPerCm;
  const isTarget = side === 'target';
  const pan = state[side];
  const lim = pan.unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm;
  const step = dimStep(pan, 'w');
  // Ratio of outer handle offset from stage center to single-pan dimension (eliminates multi-pan drift)
  const factorX = Math.max(0.5, Math.abs(handleCmX) / Math.max(1, startPwCm));
  const factorY = Math.max(0.5, Math.abs(handleCmY) / Math.max(1, startPhCm));

  function onMove(ev) {
    const pt = clientToSvg(ev.clientX, ev.clientY);
    const dxPx = (isTarget ? 1 : -1) * (pt.x - startPt.x);
    const dyPx = pt.y - startPt.y;
    const newWcm = Math.max(2, startPwCm + dxPx / (startPxPerCm * factorX));
    const newHcm = Math.max(2, startPhCm + dyPx / (startPxPerCm * factorY));

    if (pan.shape === 'round') {
      pan.d = Number(trimNum(clamp(roundTo(fromCm(newWcm, pan.unit), step), lim.min, lim.max, pan.d), 1));
    } else if (pan.shape === 'square') {
      pan.w = Number(trimNum(clamp(roundTo(fromCm(newWcm, pan.unit), step), lim.min, lim.max, pan.w), 1));
    } else {
      pan.w = Number(trimNum(clamp(roundTo(fromCm(newWcm, pan.unit), step), lim.min, lim.max, pan.w), 1));
      pan.l = Number(trimNum(clamp(roundTo(fromCm(newHcm, pan.unit), step), lim.min, lim.max, pan.l), 1));
    }
    renderMetricsAndInputs();
    renderStage();
  }

  function endDrag() {
    isDragging = false;
    dragScaleRef = null;
    hitEl.classList.remove('dragging');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    saveState();
    renderAll();
  }

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
}

// Render numbers, buttons, presets, and pan inputs
function syncPresetHighlight() {
  const mapping = [
    ['preset6to8', '6to8'],
    ['presetPizza', 'pizza'],
    ['presetR2S', 'r2s'],
    ['presetLoaf', 'loaf']
  ];
  const matchesPan = (a, b) => {
    if (a.shape !== b.shape || a.unit !== b.unit || a.count !== b.count) return false;
    if (a.shape === 'round') return Math.abs(a.d - b.d) < 0.01;
    if (a.shape === 'square') return Math.abs(a.w - b.w) < 0.01;
    return Math.abs(a.w - b.w) < 0.01 && Math.abs(a.l - b.l) < 0.01;
  };
  for (const [id, key] of mapping) {
    const p = PRESETS[key];
    const active = matchesPan(state.orig, p.orig) && matchesPan(state.target, p.target);
    el(id).classList.toggle('active', active);
    el(id).setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function syncSideControls(side) {
  const pan = state[side];
  const prefix = side === 'orig' ? 'orig' : 'target';
  const lim = pan.unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm;
  const hLim = pan.unit === 'in' ? LIMITS.hIn : LIMITS.hCm;
  const stepVal = String(dimStep(pan, 'w'));

  const isIn = pan.unit === 'in';
  el(prefix + 'UnitIn').classList.toggle('active', isIn);
  el(prefix + 'UnitCm').classList.toggle('active', !isIn);
  el(prefix + 'UnitIn').setAttribute('aria-pressed', isIn ? 'true' : 'false');
  el(prefix + 'UnitCm').setAttribute('aria-pressed', !isIn ? 'true' : 'false');

  for (const [sh, suffix] of [['round', 'ShapeRound'], ['square', 'ShapeSquare'], ['rect', 'ShapeRect']]) {
    const btn = el(prefix + suffix);
    const active = pan.shape === sh;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  el(prefix + 'DiameterRow').hidden = pan.shape !== 'round';
  el(prefix + 'WidthRow').hidden = pan.shape === 'round';
  el(prefix + 'LengthRow').hidden = pan.shape !== 'rect';
  el(prefix + 'HeightRow').hidden = !state.useDepth;

  const dInput = el(prefix + 'DInput');
  const wInput = el(prefix + 'WInput');
  const lInput = el(prefix + 'LInput');
  const hInput = el(prefix + 'HInput');
  for (const inp of [dInput, wInput, lInput]) {
    inp.min = lim.min;
    inp.max = lim.max;
    inp.step = stepVal;
  }
  hInput.min = hLim.min;
  hInput.max = hLim.max;
  hInput.step = '0.5';

  if (document.activeElement !== dInput) dInput.value = trimNum(pan.d, 1);
  if (document.activeElement !== wInput) wInput.value = trimNum(pan.w, 1);
  if (document.activeElement !== lInput) lInput.value = trimNum(pan.l, 1);
  if (document.activeElement !== hInput) hInput.value = trimNum(pan.h, 1);

  el(prefix + 'COutput').textContent = `×${pan.count}`;
  el(prefix + 'CMinus').disabled = pan.count <= LIMITS.count.min;
  el(prefix + 'CPlus').disabled = pan.count >= LIMITS.count.max;
}

function renderMetricsAndInputs() {
  const t = dict();
  const aVal = totalMetric(state.orig, state.useDepth);
  const bVal = totalMetric(state.target, state.useDepth);
  const ratio = aVal > 0 ? bVal / aVal : 1;
  const pct = (ratio - 1) * 100;
  const diff = bVal - aVal;
  const unitLabel = state.useDepth ? 'mL' : 'cm²';

  el('ratioModeLabel').textContent = state.useDepth ? t.volumeRatio : t.areaRatio;
  el('multiplier').textContent = `×${ratio.toFixed(2)}`;

  const badge = el('percentDelta');
  badge.classList.remove('smaller', 'equal');
  if (Math.abs(pct) < 0.5) {
    badge.textContent = t.sameSize;
    badge.classList.add('equal');
  } else if (pct > 0) {
    badge.textContent = `+${Math.round(pct)}% ${t.larger}`;
  } else {
    badge.textContent = `${Math.round(pct)}% ${t.smaller}`;
    badge.classList.add('smaller');
  }

  const diffSign = diff >= 0 ? '+' : '';
  el('areaDeltaText').textContent = `${Math.round(aVal)} → ${Math.round(bVal)} ${unitLabel} (${diffSign}${Math.round(diff)} ${unitLabel})`;
  el('origSummary').textContent = formatLegend(state.orig);
  el('targetSummary').textContent = formatLegend(state.target);

  // Sync mobile sticky bar & pan editor tab summaries
  el('mobileMultiplier').textContent = `×${ratio.toFixed(2)}`;
  const mDelta = el('mobileDelta');
  mDelta.className = badge.className;
  mDelta.textContent = badge.textContent;
  el('mobileSummary').textContent = `${formatDimLabel(state.orig)} → ${formatDimLabel(state.target)}`;
  el('panTabOrigVal').textContent = formatDimLabel(state.orig);
  el('panTabTargetVal').textContent = formatDimLabel(state.target);

  el('depthToggle').checked = state.useDepth;
  el('roundingSelect').value = state.rounding;
  el('origWidthLabel').textContent = state.orig.shape === 'rect' ? t.width : t.side;
  el('targetWidthLabel').textContent = state.target.shape === 'rect' ? t.width : t.side;

  syncSideControls('orig');
  syncSideControls('target');
  syncPresetHighlight();
  updateScaledOutputsOnly();
}

function updateIngredientTotals() {
  const t = dict();
  const totalRow = el('ingTotalRow');
  const perPan = el('ingPerPanNote');
  if (!state.ingredients.length) {
    totalRow.hidden = true;
    perPan.hidden = true;
    return;
  }
  const ratio = currentRatio();
  let sumOrig = 0;
  let sumScaled = 0;
  for (const item of state.ingredients) {
    sumOrig += item.amount;
    sumScaled += item.amount * ratio;
  }
  totalRow.hidden = false;
  el('ingTotalOrig').textContent = `${trimNum(sumOrig, 1)} g`;
  el('ingTotalScaled').textContent = `${formatWeight(sumScaled)} g`;

  if (state.target.count > 1 && sumScaled > 0) {
    const each = formatWeight(sumScaled / state.target.count);
    perPan.textContent = (t.perPanSplit || 'Per pan (÷{n}): {w} g')
      .replace('{n}', String(state.target.count))
      .replace('{w}', each);
    perPan.hidden = false;
  } else {
    perPan.hidden = true;
  }
}

function updateScaledOutputsOnly() {
  const ratio = currentRatio();
  const rows = el('ingredientList').querySelectorAll('li[data-id]');
  for (const li of rows) {
    const id = Number(li.dataset.id);
    const item = state.ingredients.find(x => x.id === id);
    const out = li.querySelector('.ing-scaled');
    if (item && out) {
      out.textContent = formatWeight(item.amount * ratio) + ' g';
    }
  }
  updateIngredientTotals();
}

function renderIngredients() {
  const list = el('ingredientList');
  const t = dict();
  const ratio = currentRatio();
  list.replaceChildren();

  for (const item of state.ingredients) {
    const li = document.createElement('li');
    li.className = 'ing-row';
    li.dataset.id = String(item.id);

    const nameInp = document.createElement('input');
    nameInp.type = 'text';
    nameInp.className = 'ing-name-input';
    nameInp.value = item.key ? t[item.key] : item.name;
    nameInp.setAttribute('aria-label', t.colName);
    nameInp.addEventListener('input', () => {
      item.key = null;
      item.name = nameInp.value.slice(0, 60);
      saveState();
    });

    const amtInp = document.createElement('input');
    amtInp.type = 'number';
    amtInp.inputMode = 'decimal';
    amtInp.min = '0';
    amtInp.max = '99999';
    amtInp.step = 'any';
    amtInp.className = 'ing-amt-input tabular';
    amtInp.value = trimNum(item.amount, 1);
    amtInp.setAttribute('aria-label', t.colOriginal);
    amtInp.addEventListener('input', () => {
      const parsed = Number(amtInp.value);
      if (Number.isFinite(parsed) && parsed >= 0) {
        item.amount = clamp(parsed, 0, 99999, 0);
        out.textContent = formatWeight(item.amount * currentRatio()) + ' g';
        updateIngredientTotals();
        saveState();
      }
    });

    const out = document.createElement('output');
    out.className = 'ing-scaled tabular';
    out.dir = 'ltr';
    out.textContent = formatWeight(item.amount * ratio) + ' g';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ing-del-btn';
    delBtn.textContent = '×';
    delBtn.setAttribute('aria-label', t.removeIngredient);
    delBtn.onclick = () => {
      const snapshot = state.ingredients.map(x => ({ ...x }));
      const idx = state.ingredients.findIndex(x => x.id === item.id);
      if (idx === -1) return;
      state.ingredients.splice(idx, 1);
      saveState();
      renderIngredients();
      showToast(t.removeIngredient, () => {
        state.ingredients = snapshot;
        saveState();
        renderIngredients();
      }, 4500);
    };

    li.append(nameInp, amtInp, out, delBtn);
    list.append(li);
  }
  updateIngredientTotals();
}

function renderAll() {
  renderMetricsAndInputs();
  renderStage();
  renderIngredients();
}

// Toast with optional Undo (R098 Top Layer popover, safe fallback)
let toastTimer = null;
function showToast(msg, onUndo = null, duration = 1800) {
  const toast = el('toast');
  const txt = el('toastText');
  const undo = el('toastUndo');
  clearTimeout(toastTimer);
  txt.textContent = msg;
  const hideToast = () => {
    try {
      if (toast.matches?.(':popover-open')) toast.hidePopover?.();
    } catch {}
    toast.hidden = true;
  };
  if (onUndo) {
    undo.hidden = false;
    undo.onclick = () => {
      hideToast();
      clearTimeout(toastTimer);
      onUndo();
    };
  } else {
    undo.hidden = true;
    undo.onclick = null;
  }
  toast.hidden = false;
  try {
    if (typeof toast.showPopover === 'function') {
      if (toast.matches?.(':popover-open')) toast.hidePopover();
      toast.showPopover();
    }
  } catch {}
  toastTimer = setTimeout(hideToast, duration);
}

// Mobile segmented pan tabs
function setActivePanTab(side) {
  const grid = el('pansGrid');
  if (!grid) return;
  const targetSide = side === 'target' ? 'target' : 'orig';
  grid.dataset.activeTab = targetSide;
  const isOrig = targetSide === 'orig';
  el('panTabOrig').classList.toggle('active', isOrig);
  el('panTabOrig').setAttribute('aria-selected', isOrig ? 'true' : 'false');
  el('panTabTarget').classList.toggle('active', !isOrig);
  el('panTabTarget').setAttribute('aria-selected', !isOrig ? 'true' : 'false');
}

el('panTabOrig').onclick = () => setActivePanTab('orig');
el('panTabTarget').onclick = () => setActivePanTab('target');

// Explicit control bindings (every id literally referenced for static verification)
function bindPreset(id, key) {
  el(id).onclick = () => {
    const p = PRESETS[key];
    state.orig = { ...p.orig };
    state.target = { ...p.target };
    saveState();
    renderAll();
  };
}
bindPreset('preset6to8', '6to8');
bindPreset('presetPizza', 'pizza');
bindPreset('presetR2S', 'r2s');
bindPreset('presetLoaf', 'loaf');

function setUnit(side, unit) {
  const pan = state[side];
  if (pan.unit === unit) return;
  const lim = unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm;
  const hLim = unit === 'in' ? LIMITS.hIn : LIMITS.hCm;
  const conv = v => Number(trimNum(clamp(unit === 'in' ? fromCm(v, 'in') : toCm(v, 'in'), lim.min, lim.max, v), 1));
  const convH = v => Number(trimNum(clamp(unit === 'in' ? fromCm(v, 'in') : toCm(v, 'in'), hLim.min, hLim.max, v), 1));
  pan.d = conv(pan.d);
  pan.w = conv(pan.w);
  pan.l = conv(pan.l);
  pan.h = convH(pan.h);
  pan.unit = unit;
  saveState();
  renderAll();
}

el('origUnitIn').onclick = () => setUnit('orig', 'in');
el('origUnitCm').onclick = () => setUnit('orig', 'cm');
el('targetUnitIn').onclick = () => setUnit('target', 'in');
el('targetUnitCm').onclick = () => setUnit('target', 'cm');

function setShape(side, shape) {
  const pan = state[side];
  if (pan.shape === shape) return;
  if (shape === 'round') {
    pan.d = pan.w;
  } else if (shape === 'square') {
    pan.w = pan.shape === 'round' ? pan.d : pan.w;
  } else if (shape === 'rect') {
    pan.w = pan.shape === 'round' ? pan.d : pan.w;
    if (Math.abs(pan.l - pan.w) < 0.05) {
      const lim = pan.unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm;
      pan.l = clamp(roundTo(pan.w * 1.35, 0.5), lim.min, lim.max, pan.w);
    }
  }
  pan.shape = shape;
  saveState();
  renderAll();
}

el('origShapeRound').onclick = () => setShape('orig', 'round');
el('origShapeSquare').onclick = () => setShape('orig', 'square');
el('origShapeRect').onclick = () => setShape('orig', 'rect');
el('targetShapeRound').onclick = () => setShape('target', 'round');
el('targetShapeSquare').onclick = () => setShape('target', 'square');
el('targetShapeRect').onclick = () => setShape('target', 'rect');

function stepDim(side, field, dir) {
  const pan = state[side];
  const lim = field === 'h' ? (pan.unit === 'in' ? LIMITS.hIn : LIMITS.hCm) : (pan.unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm);
  const step = dimStep(pan, field);
  const cur = pan[field];
  const next = dir > 0
    ? Math.floor(cur / step + 1 + 1e-6) * step
    : Math.ceil(cur / step - 1 - 1e-6) * step;
  pan[field] = Number(trimNum(clamp(next, lim.min, lim.max, cur), 1));
  saveState();
  renderMetricsAndInputs();
  renderStage();
}

function bindDimInput(id, side, field) {
  const input = el(id);
  input.addEventListener('input', () => {
    const val = Number(input.value);
    if (!Number.isFinite(val)) return;
    const pan = state[side];
    const lim = field === 'h' ? (pan.unit === 'in' ? LIMITS.hIn : LIMITS.hCm) : (pan.unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm);
    // Avoid snapping mid-keystroke (e.g. typing "1" on the way to "18" cm)
    if (val < lim.min || val > lim.max) return;
    pan[field] = val;
    saveState();
    renderMetricsAndInputs();
    renderStage();
  });
  input.addEventListener('change', () => {
    const pan = state[side];
    const lim = field === 'h' ? (pan.unit === 'in' ? LIMITS.hIn : LIMITS.hCm) : (pan.unit === 'in' ? LIMITS.dimIn : LIMITS.dimCm);
    const val = Number(input.value);
    if (Number.isFinite(val) && val > 0) {
      pan[field] = Number(trimNum(clamp(val, lim.min, lim.max, pan[field]), 1));
      saveState();
      renderMetricsAndInputs();
      renderStage();
    }
    input.value = trimNum(pan[field], 1);
  });
}

el('origDMinus').onclick = () => stepDim('orig', 'd', -1);
el('origDPlus').onclick = () => stepDim('orig', 'd', 1);
bindDimInput('origDInput', 'orig', 'd');

el('origWMinus').onclick = () => stepDim('orig', 'w', -1);
el('origWPlus').onclick = () => stepDim('orig', 'w', 1);
bindDimInput('origWInput', 'orig', 'w');

el('origLMinus').onclick = () => stepDim('orig', 'l', -1);
el('origLPlus').onclick = () => stepDim('orig', 'l', 1);
bindDimInput('origLInput', 'orig', 'l');

el('origHMinus').onclick = () => stepDim('orig', 'h', -1);
el('origHPlus').onclick = () => stepDim('orig', 'h', 1);
bindDimInput('origHInput', 'orig', 'h');

el('targetDMinus').onclick = () => stepDim('target', 'd', -1);
el('targetDPlus').onclick = () => stepDim('target', 'd', 1);
bindDimInput('targetDInput', 'target', 'd');

el('targetWMinus').onclick = () => stepDim('target', 'w', -1);
el('targetWPlus').onclick = () => stepDim('target', 'w', 1);
bindDimInput('targetWInput', 'target', 'w');

el('targetLMinus').onclick = () => stepDim('target', 'l', -1);
el('targetLPlus').onclick = () => stepDim('target', 'l', 1);
bindDimInput('targetLInput', 'target', 'l');

el('targetHMinus').onclick = () => stepDim('target', 'h', -1);
el('targetHPlus').onclick = () => stepDim('target', 'h', 1);
bindDimInput('targetHInput', 'target', 'h');

function stepCount(side, delta) {
  const pan = state[side];
  pan.count = Math.round(clamp(pan.count + delta, LIMITS.count.min, LIMITS.count.max, pan.count));
  saveState();
  renderMetricsAndInputs();
  renderStage();
}

el('origCMinus').onclick = () => stepCount('orig', -1);
el('origCPlus').onclick = () => stepCount('orig', 1);
el('targetCMinus').onclick = () => stepCount('target', -1);
el('targetCPlus').onclick = () => stepCount('target', 1);

el('depthToggle').onchange = () => {
  state.useDepth = el('depthToggle').checked;
  saveState();
  renderAll();
};

el('roundingSelect').onchange = () => {
  const v = el('roundingSelect').value;
  state.rounding = ['smart', '1', '0.1'].includes(v) ? v : 'smart';
  saveState();
  updateScaledOutputsOnly();
};

el('swapBtn').onclick = () => {
  const tmp = state.orig;
  state.orig = state.target;
  state.target = tmp;
  saveState();
  renderAll();
};

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function buildShareUrl() {
  const base = location.protocol === 'file:'
    ? 'https://peterkuo.github.io/pan-scale/'
    : `${location.origin}${location.pathname}`;
  const langParam = choice ? `?lang=${encodeURIComponent(choice)}` : '';
  const hash = `#a=${encodePanToken(state.orig)}&b=${encodePanToken(state.target)}&d=${state.useDepth ? 1 : 0}`;
  return base + langParam + hash;
}

el('shareBtn').onclick = async () => {
  const t = dict();
  const url = buildShareUrl();
  const isTouch = matchMedia('(pointer: coarse)').matches;
  if (isTouch && navigator.share) {
    try {
      await navigator.share({ title: t.appName, text: `${formatDimLabel(state.orig)} → ${formatDimLabel(state.target)} (×${currentRatio().toFixed(2)})`, url });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  const ok = await copyText(url);
  showToast(ok ? t.toastShared : t.toastShareFallback);
};

el('copyRecipeBtn').onclick = async () => {
  const t = dict();
  const ratio = currentRatio();
  const header = `${t.appName}: ${formatDimLabel(state.orig)} → ${formatDimLabel(state.target)} (×${ratio.toFixed(2)})`;
  const lines = state.ingredients.map(item => {
    const name = item.key ? t[item.key] : (item.name || t.newIngredient);
    return `${name}: ${formatWeight(item.amount * ratio)} g`;
  });
  if (state.ingredients.length > 0) {
    const sumScaled = state.ingredients.reduce((acc, x) => acc + x.amount * ratio, 0);
    lines.push(`${t.totalWeight}: ${formatWeight(sumScaled)} g`);
    if (state.target.count > 1 && sumScaled > 0) {
      const each = formatWeight(sumScaled / state.target.count);
      lines.push((t.perPanSplit || 'Per pan (÷{n}): {w} g')
        .replace('{n}', String(state.target.count))
        .replace('{w}', each));
    }
  }
  const ok = await copyText([header, ...lines].join('\n'));
  showToast(ok ? t.toastRecipeCopied : t.toastCopyFailed);
};

el('resetRecipeBtn').onclick = () => {
  const t = dict();
  const snapshot = state.ingredients.map(x => ({ ...x }));
  const prevNext = state.nextIngId;
  state.ingredients = defaultIngredients();
  state.nextIngId = 5;
  saveState();
  renderIngredients();
  showToast(t.toastRecipeReset, () => {
    state.ingredients = snapshot;
    state.nextIngId = prevNext;
    saveState();
    renderIngredients();
  }, 4500);
};

el('addIngBtn').onclick = () => {
  const t = dict();
  state.ingredients.push({
    id: state.nextIngId++,
    key: null,
    name: t.newIngredient,
    amount: 50
  });
  saveState();
  renderIngredients();
  const lastInput = el('ingredientList').lastElementChild?.querySelector('.ing-name-input');
  lastInput?.focus();
  lastInput?.select();
};

el('help').onclick = () => dialog.showModal();
el('close').onclick = () => dialog.close();
el('toastUndo').hidden = true;

// Global keyboard shortcut: '?' opens Help when not typing in an input.
document.addEventListener('keydown', e => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === '?' && !dialog.open) {
    e.preventDefault();
    dialog.showModal();
  }
});

// Keep initial hash state cleanly displayed without clobbering user storage.
translate();
if (loadedFromHash) {
  // Already rendered from hash; leave storage intact until user edits.
}
