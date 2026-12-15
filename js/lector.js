/* Lector bilingüe · d3magindesign
 * Autor: Mg. Mario Quiroz Martínez · 2026
 *
 * Extrae el texto de un PDF (PDF.js), lo lee en voz alta en su idioma (Web Speech API),
 * lo traduce al castellano (Google, MyMemory o un modelo de IA) y explica el uso y el
 * contexto de cada párrafo. Toma de bilingual_book_maker (github.com/Mario55666/bilingual_book_maker):
 * la limpieza de encabezados y pies repetidos, el glosario «término → traducción # nota»,
 * el contexto de sesión acotado, el control de «eco» y las salidas bilingües.
 */
(() => {
  'use strict';

  const D = window.LB_DATOS;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const LANG = Object.fromEntries(D.idiomas.map((l) => [l.code, l]));
  const langName = (c) => (LANG[c] && LANG[c].name) || c || '—';
  const ttsLang = (c) => (LANG[c] && LANG[c].tts && LANG[c].tts[0]) || c || 'en-US';
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const AUTHOR = 'Mg. Mario Quiroz Martínez';
  const NON_LATIN = new Set(['ru', 'uk', 'el', 'ar', 'he', 'hi', 'zh', 'ja', 'ko']);

  /* ───────────── Ajustes ───────────── */
  const KEY = 'd3lb:ajustes';
  const DEF = {
    theme: null, engine: 'google', view: 'original', mode: 'orig', rate: 1, size: 19,
    voiceByLang: {}, voiceEs: '', auto: true, scroll: true, dict: true, openDlg: true, kw: true, hover: 'pop', hoverOn: 'pop',
    ia: { provider: 'anthropic', base: '', model: '', remember: false }, dlgPos: null
  };
  const S = (() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || '{}');
      return { ...DEF, ...s, ia: { ...DEF.ia, ...(s.ia || {}) }, voiceByLang: { ...(s.voiceByLang || {}) } };
    } catch { return JSON.parse(JSON.stringify(DEF)); }
  })();
  const saveSettings = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* almacenamiento lleno o bloqueado */ } };
  // La antigua tarjeta es ahora el cuadro emergente, que pasa a ser la opción por omisión (antes se explicaba en el cuadro lateral).
  if (!S.popV) { for (const k of ['hover', 'hoverOn']) if (S[k] === 'card' || S[k] === 'dlg') S[k] = 'pop'; S.popV = 1; saveSettings(); }
  const iaKey = {
    get: () => sessionStorage.getItem('d3lb:clave') || localStorage.getItem('d3lb:clave') || '',
    set(v, remember) {
      sessionStorage.removeItem('d3lb:clave'); localStorage.removeItem('d3lb:clave');
      if (v) (remember ? localStorage : sessionStorage).setItem('d3lb:clave', v);
    }
  };
  const IA_PRESETS = {
    anthropic: { name: 'Claude', base: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5', models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'], key: true },
    openai: { name: 'API compatible', base: 'https://api.openai.com/v1', model: 'gpt-6-luna', models: ['gpt-6-luna', 'openrouter/auto', 'llama-3.3-70b-versatile'], key: false },
    gemini: { name: 'Gemini', base: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-flash-latest', models: ['gemini-flash-latest', 'gemini-pro-latest'], key: true },
    ollama: { name: 'Ollama', base: 'http://localhost:11434/v1', model: 'llama3.1', models: ['llama3.1', 'qwen2.5:7b', 'mistral', 'gemma2'], key: false }
  };
  const iaCfg = () => {
    const pre = IA_PRESETS[S.ia.provider] || IA_PRESETS.anthropic;
    return { provider: S.ia.provider, base: (S.ia.base || pre.base).replace(/\/+$/, ''), model: S.ia.model || pre.model, key: iaKey.get(), pre };
  };
  const iaLabel = (c = iaCfg()) => `${c.pre.name} · ${c.model}`;
  const iaReady = () => { const c = iaCfg(); return !c.pre.key || !!c.key; };

  /* ───────────── Estado ───────────── */
  const st = {
    book: null, pdf: null, idx: 0, sIdx: 0, playing: false, gen: 0, utt: null,
    tr: new Map(), pending: new Map(), errors: new Map(), summary: '', summaryAt: -1,
    glossary: [], index: null, selection: null, trall: null, previewPage: 0, tab: 'tr', ctxDirty: true, toc: [],
    kw: new Map(), wordView: 'list', lookTok: 0
  };
  window.LB = { st, S };

  /* ───────────── Utilidades ───────────── */
  function status(text, kind = '') {
    $('#status').className = 'status' + (kind ? ' is-' + kind : '');
    $('#status-text').textContent = text;
  }
  let toastT = 0;
  function toast(msg, ms = 3200) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
  }
  function hashId(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }
  const slug = (s) => String(s || 'libro').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60) || 'libro';
  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = () => res(); s.onerror = () => rej(new Error('No se pudo cargar ' + src)); document.head.appendChild(s);
    });
  }
  async function fetchT(url, opts = {}, ms = 25000) {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
    try { return await fetch(url, { ...opts, signal: ac.signal }); }
    catch (e) {
      const host = (() => { try { return new URL(url).host; } catch { return url; } })();
      throw new Error(e.name === 'AbortError' ? `${host} tardó demasiado en responder.` : `No se pudo conectar con ${host}. Revisa la conexión o si el servicio permite llamadas desde el navegador.`);
    } finally { clearTimeout(t); }
  }
  function download(name, data, mime) {
    if (window.__LB_TEST__) { window.__LB_TEST__.downloads.push({ name, mime, size: data.byteLength ?? data.length, data }); return; }
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function decodeEntities(s) { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; }
  const fmtDur = (sec) => { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60; return h ? `${h} h ${m} min` : m ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`; };
  const ZW = /[\u200b-\u200d\u2060\ufeff]/g; // espacios de ancho cero
  const words = (t) => t.match(/[\p{L}\p{M}][\p{L}\p{M}'’-]*/gu) || [];

  /* ───────────── Idioma ───────────── */
  const EXTRA_STOP = {
    pl: 'i w z na się nie do że to jest jak ale o co od po tak przez dla jego już'.split(' '),
    tr: 've bir bu da de için ile ne çok olarak gibi daha sonra kadar ama o'.split(' '),
    sv: 'och att det som en på är av för med till den har inte jag om ett var'.split(' '),
    ca: 'el la i de que els les per amb un una és al del no ho però més com també'.split(' ')
  };
  const STOPSETS = Object.fromEntries(Object.entries({ ...D.stop, ...EXTRA_STOP }).map(([k, v]) => [k, new Set(v)]));
  function detectLang(text) {
    const sample = text.slice(0, 8000);
    const letters = (sample.match(/\p{L}/gu) || []).length || 1;
    const count = (re) => (sample.match(re) || []).length;
    if (count(/[぀-ヿ]/g) / letters > 0.05) return { code: 'ja', conf: 0.9 };
    const scripts = [['ko', /[가-힯]/g], ['zh', /[一-鿿]/g], ['ru', /[Ѐ-ӿ]/g], ['el', /[Ͱ-Ͽ]/g],
      ['ar', /[؀-ۿ]/g], ['he', /[֐-׿]/g], ['hi', /[ऀ-ॿ]/g]].map(([c, re]) => [c, count(re)]).sort((a, b) => b[1] - a[1]);
    if (scripts[0][1] / letters > 0.3) {
      let code = scripts[0][0];
      if (code === 'ru' && /[іїєґ]/i.test(sample)) code = 'uk';
      return { code, conf: Math.min(0.99, scripts[0][1] / letters) };
    }
    const ws = sample.toLowerCase().match(/[\p{L}']+/gu) || [];
    if (ws.length < 4) return { code: 'en', conf: 0.2 };
    const scores = Object.entries(STOPSETS).map(([c, set]) => { let n = 0; for (const w of ws) if (set.has(w)) n++; return [c, n / ws.length]; }).sort((a, b) => b[1] - a[1]);
    return { code: scores[0][0], conf: clamp((scores[0][1] - scores[1][1]) * 4 + 0.4, 0.2, 0.99) };
  }
  const stopFor = (code) => STOPSETS[code] || STOPSETS.en;

  /* ───────────── Oraciones ───────────── */
  const ABBR = new Set(D.abreviaturas.map((a) => a.toLowerCase()));
  function splitSentences(text, lang) {
    let segs = [];
    if (window.Intl && Intl.Segmenter) {
      try {
        const seg = new Intl.Segmenter(lang && lang !== 'auto' ? lang : 'en', { granularity: 'sentence' });
        for (const s of seg.segment(text)) segs.push({ text: s.segment, start: s.index });
      } catch { segs = []; }
    }
    if (!segs.length) {
      const re = /[^.!?…。！？]+(?:[.!?…。！？]+["'”’»)\]]*\s*|$)/gu;
      for (const m of text.matchAll(re)) if (m[0]) segs.push({ text: m[0], start: m.index });
    }
    const out = [];
    for (const s of segs) {
      const prev = out[out.length - 1];
      if (prev) {
        const last = (prev.text.trim().split(/\s+/).pop() || '').toLowerCase().replace(/^[“"«(]+/, '');
        const initial = /^\p{L}\.$/u.test(last);
        if (ABBR.has(last) || initial || s.text.trim().length < 3 || !/\p{L}/u.test(s.text)) { prev.text += s.text; continue; }
      }
      out.push({ text: s.text, start: s.start });
    }
    return out.filter((s) => s.text.trim());
  }
  function splitForTTS(text, max = 200) {
    if (text.length <= max) return [text];
    const parts = []; let rest = text;
    while (rest.length > max) {
      const win = rest.slice(0, max);
      let cut = Math.max(win.lastIndexOf(', '), win.lastIndexOf('; '), win.lastIndexOf(': '), win.lastIndexOf(' — '), win.lastIndexOf(') '));
      if (cut < max * 0.4) cut = win.lastIndexOf(' ');
      if (cut <= 0) cut = max; else cut += 1;
      parts.push(rest.slice(0, cut)); rest = rest.slice(cut);
    }
    if (rest) parts.push(rest);
    return parts;
  }

  /* ───────────── PDF ───────────── */
  async function ensurePdfJs() {
    if (!window.pdfjsLib) await loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js');
    if (!window.pdfjsLib) throw new Error('No se pudo cargar PDF.js. Revisa la conexión a internet.');
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    return pdfjsLib;
  }
  // Une los fragmentos de texto de PDF.js en líneas con posición y tamaño de letra.
  function buildLines(items) {
    const lines = []; let cur = null;
    const push = () => {
      if (cur) { cur.text = cur.text.replace(ZW, '').replace(/\s+/g, ' ').trim(); if (cur.text) { cur.size = cur.wlen ? cur.wsize / cur.wlen : cur.size0; lines.push(cur); } }
      cur = null;
    };
    for (const it of items) {
      if (typeof it.str !== 'string') continue;
      if (!it.str) { if (it.hasEOL) push(); continue; }
      const t = it.transform; const x = t[4], y = t[5];
      const size = Math.hypot(t[2], t[3]) || it.height || 10;
      if (cur && Math.abs(y - cur.y) > Math.max(2, size * 0.45)) push();
      if (!cur) cur = { x, y, right: x, text: '', wsize: 0, wlen: 0, size0: size };
      else if (x - cur.right > size * 0.15 && !/\s$/.test(cur.text) && !/^\s/.test(it.str)) cur.text += ' ';
      cur.text += it.str;
      cur.right = Math.max(cur.right, x + (it.width || 0));
      const len = it.str.trim().length; cur.wsize += size * len; cur.wlen += len;
      if (it.hasEOL) push();
    }
    push();
    return lines;
  }
  const ROMAN = /^(?=[mdclxvi])m{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/i;
  function isPageNumber(t) {
    const s = t.trim().replace(/^[-–—·•\s]+|[-–—·•\s]+$/g, '');
    const m = /^(?:(?:page|página|pág\.?|p\.|seite|pagina)\s*)?([0-9]{1,4}|[ivxlcdm]{1,8})(?:\s*(?:of|de|\/|von)\s*\d{1,4})?$/i.exec(s);
    return !!m && (/^\d+$/.test(m[1]) || ROMAN.test(m[1]));
  }
  const furnKey = (t) => t.toLowerCase().replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim();
  // Encabezados y pies repetidos (idea de pdf_furniture.py de bilingual_book_maker).
  function removeFurniture(pages) {
    const N = pages.length; const counts = new Map(); let removed = 0;
    for (const pg of pages) {
      pg.cand = pg.lines.filter((l, k) => l.text.length < 90 && (l.y > pg.h * 0.9 || l.y < pg.h * 0.1 || k === 0 || k === pg.lines.length - 1));
      for (const k of new Set(pg.cand.map((l) => furnKey(l.text)))) if (k) counts.set(k, (counts.get(k) || 0) + 1);
    }
    const min = Math.max(2, Math.ceil(N * 0.3));
    for (const pg of pages) {
      const drop = new Set(pg.cand.filter((l) => isPageNumber(l.text) || (N >= 2 && (counts.get(furnKey(l.text)) || 0) >= min)));
      removed += drop.size; pg.lines = pg.lines.filter((l) => !drop.has(l)); delete pg.cand;
    }
    return removed;
  }
  const HYPH = '\u0000';
  function joinLine(a, b) {
    if (/\p{L}-$/u.test(a)) return /^\p{Ll}/u.test(b) ? a.slice(0, -1) + HYPH + b : a + b;
    if (/­$/.test(a)) return a.slice(0, -1) + b;
    if (/\S—$/.test(a)) return a + b;
    return a + ' ' + b;
  }
  // Reconstruye párrafos: títulos por tamaño, saltos por espacio vertical, sangría o línea corta.
  function buildParagraphs(pages) {
    const all = pages.flatMap((p) => p.lines);
    const sizes = all.map((l) => l.size).filter(Boolean).sort((a, b) => a - b);
    const body = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 11;
    const gaps = [];
    for (const pg of pages) for (let k = 1; k < pg.lines.length; k++) { const g = pg.lines[k - 1].y - pg.lines[k].y; if (g > 0 && g < body * 3) gaps.push(g); }
    gaps.sort((a, b) => a - b);
    const lineGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : body * 1.3;
    const pars = []; let cur = null;
    const flush = () => { if (cur && cur.text.trim()) pars.push({ page: cur.page, type: cur.type, text: cur.text }); cur = null; };
    const start = (pg, type, l) => { cur = { page: pg.n, type, text: l.text, minX: l.x, maxR: l.right }; };
    for (const pg of pages) {
      if (pg.ocr) { flush(); for (const t of pg.ocr) pars.push({ page: pg.n, type: 'p', text: t }); continue; }
      let prev = null;
      for (const l of pg.lines) {
        const caps = l.text.length < 80 && /\p{Lu}{3,}/u.test(l.text) && l.text === l.text.toUpperCase() && l.size >= body * 0.98;
        const isHead = ((l.size > body * 1.18 && l.text.length < 160) || caps) && !/[,;]$/.test(l.text);
        if (isHead) {
          if (cur && cur.type === 'h' && prev && cur.page === pg.n && prev.y - l.y < l.size * 2.4) { cur.text += ' ' + l.text; prev = l; continue; }
          flush(); start(pg, 'h', l); prev = l; continue;
        }
        if (cur && cur.type === 'h') flush();
        let brk = !cur;
        if (cur && prev) {
          const gap = prev.y - l.y;
          const ended = /[.!?:"”»)]$/.test(prev.text);
          const width = cur.maxR - cur.minX;
          if (gap > lineGap * 1.45 || (gap < -body && ended)) brk = true;
          else if (ended && l.x > prev.x + body * 0.9) brk = true;
          else if (ended && width > body * 12 && prev.right - cur.minX < width * 0.72) brk = true;
        } else if (cur && !prev) brk = /[.!?"”»]$/.test(cur.text.trim());
        if (brk) { flush(); start(pg, 'p', l); }
        else { cur.text = joinLine(cur.text, l.text); cur.minX = Math.min(cur.minX, l.x); cur.maxR = Math.max(cur.maxR, l.right); }
        prev = l;
      }
    }
    flush();
    return pars;
  }
  function parseTextFile(text, isMd) {
    const blocks = text.replace(/\r\n?/g, '\n').split(/\n\s*\n/);
    const pars = [];
    for (const b of blocks) {
      const t = b.trim(); if (!t) continue;
      if (isMd && /^#{1,6}\s+/.test(t) && !t.includes('\n')) { pars.push({ page: 0, type: 'h', text: t.replace(/^#{1,6}\s+/, '').trim() }); continue; }
      pars.push({ page: 0, type: 'p', text: t.split('\n').reduce((a, l) => (a ? joinLine(a, l.trim()) : l.trim()), '') });
    }
    return pars;
  }
  async function readOutline(pdf) {
    const ol = await pdf.getOutline(); if (!ol) return [];
    const out = [];
    const walk = async (items, lvl) => {
      for (const it of items) {
        if (out.length > 400) return;
        try {
          const dest = typeof it.dest === 'string' ? await pdf.getDestination(it.dest) : it.dest;
          if (dest && dest[0]) out.push({ title: it.title.trim(), page: (await pdf.getPageIndex(dest[0])) + 1, lvl });
        } catch { /* destino sin resolver */ }
        if (lvl < 2 && it.items && it.items.length) await walk(it.items, lvl + 1);
      }
    };
    await walk(ol, 1);
    return out;
  }
  async function openFile(file) {
    if (!file) return;
    const name = file.name || 'documento';
    try {
      if (/\.(txt|md|markdown)$/i.test(name) || /^text\//.test(file.type)) {
        const text = await file.text();
        st.pdf = null;
        setBook({ id: hashId(name + ':' + text.length + ':' + text.slice(0, 200)), title: name.replace(/\.[^.]+$/, ''), file: name, kind: 'text', pages: 0, pars: parseTextFile(text, /\.(md|markdown)$/i.test(name)), removed: 0, outline: [] });
        return;
      }
      if (!/\.pdf$/i.test(name) && file.type !== 'application/pdf') { toast('Ese archivo no es un PDF, .txt ni .md.'); return; }
      await loadPdf(await file.arrayBuffer(), name);
    } catch (e) { console.error(e); status('No se pudo abrir el archivo', 'error'); toast(e.message || String(e), 6000); }
  }
  async function loadPdf(data, fileName, opts = {}) {
    stopReading();
    const lib = await ensurePdfJs();
    status('Abriendo el PDF…', 'busy');
    const pdf = await lib.getDocument({ data, isEvalSupported: false }).promise;
    const meta = await pdf.getMetadata().catch(() => null);
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      pages.push({ n, h: vp.height, w: vp.width, lines: buildLines(tc.items) });
      page.cleanup();
      if (n % 4 === 0 || n === pdf.numPages) status(`Extrayendo texto · página ${n} de ${pdf.numPages}`, 'busy');
    }
    const textless = pages.filter((p) => p.lines.reduce((a, l) => a + l.text.length, 0) < 25).map((p) => p.n);
    const removed = removeFurniture(pages);
    const outline = await readOutline(pdf).catch(() => []);
    const metaTitle = meta && meta.info && typeof meta.info.Title === 'string' ? meta.info.Title.trim() : '';
    const old = st.pdf; st.pdf = pdf;
    if (old && old !== pdf) { if (st.pvTask) try { st.pvTask.cancel(); } catch { /* nada */ } old.destroy().catch(() => {}); }
    setBook({
      id: opts.id || hashId(fileName + ':' + pdf.numPages + ':' + ((pdf.fingerprints && pdf.fingerprints[0]) || '')),
      title: opts.title || metaTitle || fileName.replace(/\.[^.]+$/, ''), file: fileName, kind: 'pdf',
      pages: pdf.numPages, rawPages: pages, removed, outline, textless, langHint: opts.lang
    });
  }

  /* ───────────── Libro ───────────── */
  function postProcess(pars) {
    const real = new Set();
    for (const p of pars) for (const m of p.text.matchAll(/\p{L}+-\p{L}+/gu)) real.add(m[0].toLowerCase());
    const fixHyph = (t) => t.replace(/(\p{L}+)\u0000(\p{L}+)/gu, (m, a, b) => (real.has((a + '-' + b).toLowerCase()) ? a + '-' + b : a + b)).replace(/\u0000/g, '');
    const out = [];
    for (const p of pars) {
      const text = fixHyph(p.text).replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (p.type === 'p' && text.length > 1600) {
        let buf = '';
        for (const s of splitSentences(text, 'en')) {
          if (buf && buf.length + s.text.length > 900) { out.push({ ...p, text: buf.trim() }); buf = ''; }
          buf += s.text;
        }
        if (buf.trim()) out.push({ ...p, text: buf.trim() });
      } else out.push({ ...p, text });
    }
    return out;
  }
  function setBook(b, { keepIdx = false } = {}) {
    stopReading();
    const pars = postProcess(b.pars || buildParagraphs(b.rawPages));
    const det = detectLang(pars.filter((p) => p.type === 'p').slice(0, 60).map((p) => p.text).join(' '));
    const lang = b.langHint || (b.lang && b.lang !== 'auto' ? b.lang : det.code);
    pars.forEach((p, i) => { p.i = i; p.sents = splitSentences(p.text, lang); });
    // Secciones: título más reciente (esquema del PDF o párrafo de título).
    const outline = (b.outline || []).slice().sort((x, y) => x.page - y.page);
    let sec = '', secIdx = -1, oi = 0;
    for (const p of pars) {
      while (b.kind === 'pdf' && oi < outline.length && outline[oi].page <= p.page) { sec = outline[oi].title; secIdx++; oi++; }
      if (p.type === 'h') { sec = p.text; secIdx++; }
      p.section = sec; p.secIdx = Math.max(0, secIdx);
    }
    const nWords = pars.reduce((n, p) => n + words(p.text).length, 0);
    const prevId = st.book && st.book.id;
    st.book = { ...b, pars, lang, detected: det, nWords };
    if (prevId !== b.id) {
      st.tr = loadTrCache(b.id); st.pending = new Map(); st.errors = new Map(); st.summary = ''; st.summaryAt = -1;
      st.glossary = loadGlossary(b.id);
    }
    st.index = buildIndex();
    const prog = keepIdx ? st.idx : loadProgress(b.id);
    st.idx = clamp(prog || 0, 0, Math.max(0, pars.length - 1)); st.sIdx = 0;
    renderBook(); renderSide(); fillLangSelect(); fillVoiceSelects(); updatePlayer(); updateCmd(); updateTrallText(); renderGlossaryCount();
    $('#drop').hidden = true; $('#book').hidden = false;
    $('#btn-play').disabled = !pars.length;
    const msg = pars.length ? `${pars.length} párrafos · ${langName(lang)}${b.removed ? ` · ${b.removed} líneas repetidas retiradas` : ''}` : 'El PDF no tiene texto seleccionable';
    status(msg, pars.length ? 'ok' : 'error');
    if (prog && !keepIdx && pars.length) toast(`Continúas donde lo dejaste: párrafo ${st.idx + 1}.`);
    setCurrent(st.idx, { scroll: 'instant' });
    if (!pars.length && b.textless && b.textless.length) toast('Este PDF parece escaneado. Usa «Reconocer texto (OCR)» en el panel de la izquierda.', 6000);
    if (S.openDlg && pars.length && !keepIdx) openDlg();
    $('#lector').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const storeKey = (k) => `d3lb:${k}:${st.book ? st.book.id : 'x'}`;
  function loadProgress(id) { try { return +(JSON.parse(localStorage.getItem(`d3lb:prog:${id}`) || '{}').i || 0); } catch { return 0; } }
  const saveProgress = debounce(() => { if (st.book) try { localStorage.setItem(storeKey('prog'), JSON.stringify({ i: st.idx, at: Date.now() })); } catch { /* sin espacio */ } }, 800);
  function loadTrCache(id) {
    try { const o = JSON.parse(localStorage.getItem(`d3lb:tr:${id}`) || '{}'); return new Map(Object.entries(o).map(([k, v]) => [+k, v])); } catch { return new Map(); }
  }
  const saveTrCache = debounce(() => {
    if (!st.book) return;
    try { localStorage.setItem(storeKey('tr'), JSON.stringify(Object.fromEntries(st.tr))); }
    catch { toast('El almacenamiento del navegador está lleno: las traducciones nuevas no se guardarán al cerrar.'); }
  }, 1500);

  /* Índice del libro: nombres recurrentes y palabras por sección */
  function buildIndex() {
    const b = st.book; const stop = stopFor(b.lang);
    const names = new Map(); const secWords = []; const df = new Map(); const freq = new Map();
    const nameRe = /\p{Lu}[\p{Ll}\p{M}'’-]+(?:[ -]\p{Lu}[\p{Ll}\p{M}'’-]+){0,2}/gu;
    for (const p of b.pars) {
      for (const w of words(p.text.toLowerCase())) freq.set(w, (freq.get(w) || 0) + 1);
      if (p.type !== 'p') continue;
      for (const s of p.sents) {
        const lead = s.text.search(/\p{L}/u);
        for (const m of s.text.matchAll(nameRe)) {
          if (m.index <= lead) continue;
          const first = m[0].split(/[ -]/)[0].toLowerCase();
          if (stop.has(first) || m[0].length < 3) continue;
          const e = names.get(m[0]) || { name: m[0], count: 0, page: p.page, i: p.i };
          e.count++; names.set(m[0], e);
        }
      }
      const sw = secWords[p.secIdx] || (secWords[p.secIdx] = new Map());
      for (const w of words(p.text.toLowerCase())) if (w.length >= 4 && !stop.has(w)) sw.set(w, (sw.get(w) || 0) + 1);
    }
    secWords.forEach((m) => { if (m) for (const w of m.keys()) df.set(w, (df.get(w) || 0) + 1); });
    return { names: [...names.values()].filter((n) => n.count >= 2).sort((x, y) => y.count - x.count), secWords, df, nSec: secWords.filter(Boolean).length || 1, freq };
  }
  function sectionKeywords(secIdx) {
    const ix = st.index; const m = ix.secWords[secIdx]; if (!m) return [];
    return [...m.entries()].map(([w, tf]) => [w, tf * Math.log(1 + ix.nSec / (ix.df.get(w) || 1))]).sort((a, b) => b[1] - a[1]).slice(0, 7).map((x) => x[0]);
  }

  /* ───────────── Render del libro ───────────── */
  const unitEl = (i) => document.getElementById('u' + i);
  function renderBook() {
    const b = st.book; const el = $('#book');
    el.lang = b.lang; st.kw = new Map(); alignRes.clear(); alignP.clear(); hoverOff();
    const frag = document.createDocumentFragment(); let lastPage = 0;
    for (const p of b.pars) {
      if (b.kind === 'pdf' && p.page !== lastPage) {
        const pg = document.createElement('div'); pg.className = 'pg'; pg.dataset.page = p.page; pg.textContent = `p. ${p.page}`; frag.appendChild(pg); lastPage = p.page;
      }
      const u = document.createElement('div'); u.className = 'unit' + (p.type === 'h' ? ' h' : ''); u.id = 'u' + p.i; u.dataset.i = p.i;
      const par = document.createElement(p.type === 'h' ? 'h3' : 'p'); par.className = 'par';
      par.innerHTML = p.sents.map((s, k) => `<span class="s" data-s="${k}">${esc(s.text)}</span>`).join('');
      const es = document.createElement('div'); es.className = 'par-es'; es.lang = 'es'; es.innerHTML = parEsHtml(p.i);
      u.append(par, es); frag.appendChild(u);
    }
    if (!b.pars.length) {
      const d = document.createElement('div'); d.className = 'empty'; d.innerHTML = '<i class="ph ph-scan"></i>No se encontró texto. Si el PDF es escaneado, usa «Reconocer texto (OCR)».'; frag.appendChild(d);
    }
    el.replaceChildren(frag);
    applyView(); observeKw();
  }
  function parEsHtml(i) {
    const r = st.tr.get(i);
    if (r) return r.g.map((g, k) => `<span class="t" data-g="${k}">${esc(g.t)}</span>`).join(' ');
    if (st.pending.has(i)) return '<span class="pending">Traduciendo…</span>';
    if (st.errors.has(i)) return `<span class="pending">No se pudo traducir. <button type="button" class="link-btn" data-tr="${i}">Reintentar</button></span>`;
    return `<span class="pending"><button type="button" class="link-btn" data-tr="${i}">Traducir este párrafo</button></span>`;
  }
  const refreshParEs = (i) => { const u = unitEl(i); if (u) u.querySelector('.par-es').innerHTML = parEsHtml(i); };
  function applyView() {
    const el = $('#book'); el.classList.remove('v-original', 'v-inter', 'v-side'); el.classList.add('v-' + S.view);
    $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === S.view)));
    observeVisible();
  }
  // En las vistas bilingües, traduce con Google los párrafos visibles.
  let io = null; const visQ = new Set(); let visBusy = false;
  function observeVisible() {
    if (io) io.disconnect();
    visQ.clear();
    if (S.view === 'original' || !st.book) return;
    io = new IntersectionObserver((ents) => {
      for (const e of ents) { const i = +e.target.dataset.i; if (e.isIntersecting) visQ.add(i); else visQ.delete(i); }
      pumpVisible();
    }, { root: $('#reader'), rootMargin: '200px 0px' });
    $$('#book .unit').forEach((u) => io.observe(u));
  }
  async function pumpVisible() {
    if (visBusy || S.engine !== 'google' || !S.auto) return;
    visBusy = true;
    try {
      while (visQ.size) {
        const i = Math.min(...visQ); visQ.delete(i);
        if (st.tr.has(i) || st.pending.has(i) || st.errors.has(i)) continue;
        await ensureTr(i).catch(() => {}); await sleep(150);
      }
    } finally { visBusy = false; }
  }

  /* ───────────── Panel lateral ───────────── */
  function renderSide() {
    const b = st.book;
    $('#side-empty').hidden = true; $('#book-card').hidden = false;
    $('#bk-title').textContent = b.title;
    $('#bk-pages').textContent = b.kind === 'pdf' ? String(b.pages) : 'Texto';
    $('#bk-pars').textContent = `${b.pars.length} · ${b.nWords.toLocaleString('es')} palabras · audio ≈ ${fmtDur(b.nWords / 155 * 60)}`;
    $('#bk-lang').textContent = `${langName(b.lang)}${b.langHint ? '' : ` (detectado, ${Math.round(b.detected.conf * 100)} %)`}`;
    $('#bk-clean').textContent = b.kind === 'pdf' ? (b.removed ? `${b.removed} líneas de encabezado, pie o número de página` : 'Sin encabezados repetidos') : 'No aplica';
    $('#pv-wrap').hidden = b.kind !== 'pdf';
    st.previewPage = 0;
    const tl = b.textless || [];
    $('#ocr-box').hidden = !(b.kind === 'pdf' && tl.length);
    $('#btn-ocr').disabled = false;
    if (tl.length) $('#ocr-text').textContent = `${tl.length} de ${b.pages} páginas no tienen capa de texto. Elige antes el idioma del libro.`;
    renderToc();
  }
  function tocEntries() {
    const b = st.book;
    if (b.outline && b.outline.length) {
      return b.outline.map((o) => { const p = b.pars.find((x) => x.page >= o.page); return p ? { title: o.title, i: p.i, lvl: o.lvl, page: o.page } : null; }).filter(Boolean);
    }
    const heads = b.pars.filter((p) => p.type === 'h').map((p) => ({ title: p.text, i: p.i, lvl: 1, page: p.page }));
    if (heads.length) return heads.slice(0, 400);
    if (b.kind === 'pdf') { const seen = new Set(); return b.pars.filter((p) => !seen.has(p.page) && seen.add(p.page)).slice(0, 400).map((p) => ({ title: `Página ${p.page}`, i: p.i, lvl: 1, page: p.page })); }
    return [];
  }
  function renderToc() {
    const ents = tocEntries(); st.toc = ents;
    $('#toc-wrap').hidden = !ents.length;
    $('#toc').innerHTML = ents.map((e, k) => `<button type="button" class="${e.lvl > 1 ? 'lvl2' : ''}" data-toc="${k}"><span>${e.page ? 'p.' + e.page : '§'}</span>${esc(e.title.length > 80 ? e.title.slice(0, 78) + '…' : e.title)}</button>`).join('');
  }
  function markToc() {
    let cur = -1;
    st.toc.forEach((e, k) => { if (e.i <= st.idx) cur = k; });
    $$('#toc button').forEach((b) => b.setAttribute('aria-current', String(+b.dataset.toc === cur)));
  }
  const renderPreview = debounce(async () => {
    const b = st.book; if (!b || b.kind !== 'pdf' || !st.pdf) return;
    const n = (b.pars[st.idx] || {}).page || 1; if (n === st.previewPage && st.pvDoc === st.pdf) return;
    st.previewPage = n; st.pvDoc = st.pdf;
    if (st.pvTask) { try { st.pvTask.cancel(); } catch { /* ya terminó */ } }
    try {
      const pdf = st.pdf; const page = await pdf.getPage(n); const cv = $('#pv-canvas');
      const cssW = cv.parentElement.clientWidth || 230; const vp1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: (cssW / vp1.width) * (window.devicePixelRatio || 1) });
      // Se dibuja en un lienzo aparte: dos render() sobre el mismo lienzo se mezclan.
      const off = document.createElement('canvas'); off.width = Math.round(vp.width); off.height = Math.round(vp.height);
      const task = page.render({ canvasContext: off.getContext('2d'), viewport: vp }); st.pvTask = task;
      await task.promise;
      if (st.pvTask !== task || st.pdf !== pdf) return;
      st.pvTask = null;
      cv.width = off.width; cv.height = off.height; cv.getContext('2d').drawImage(off, 0, 0);
      $('#pv-cap').textContent = `Página ${n} de ${b.pages}`;
    } catch (e) { if (!e || e.name !== 'RenderingCancelledException') console.warn(e); }
  }, 180);

  /* ───────────── Párrafo actual ───────────── */
  function setCurrent(i, { scroll = 'smooth', s = 0 } = {}) {
    const b = st.book; if (!b || !b.pars.length) return;
    i = clamp(i, 0, b.pars.length - 1);
    const old = unitEl(st.idx); if (old) old.classList.remove('is-current');
    st.idx = i; st.sIdx = s;
    const u = unitEl(i); if (u) u.classList.add('is-current');
    if (scroll && S.scroll && u) scrollToUnit(u, scroll);
    updatePlayer(); markToc(); renderPreview(); saveProgress();
    st.ctxDirty = true;
    if (!$('#tdlg').hidden) renderDialog();
  }
  function scrollToUnit(u, behavior = 'smooth') {
    const r = $('#reader'); const ur = u.getBoundingClientRect(), rr = r.getBoundingClientRect();
    if (ur.top >= rr.top + rr.height * 0.12 && ur.bottom <= rr.bottom - rr.height * 0.2) return;
    r.scrollTo({ top: r.scrollTop + (ur.top - rr.top) - rr.height * 0.25, behavior: behavior === 'instant' ? 'auto' : 'smooth' });
  }
  function updatePlayer() {
    const b = st.book; const n = b ? b.pars.length : 0; const p = b && b.pars[st.idx];
    $('#trk-title').textContent = p ? (p.section || b.title) : 'Sin lectura';
    $('#trk-pos').textContent = p ? `${st.idx + 1} / ${n}${b.kind === 'pdf' ? ` · p. ${p.page}` : ''}` : '0 / 0';
    const seek = $('#seek'); seek.max = Math.max(0, n - 1); seek.value = st.idx;
    $('#ws').classList.toggle('is-playing', st.playing);
    $('#play-ico').className = st.playing ? 'ph-fill ph-pause' : 'ph-fill ph-play';
    $('#btn-play').setAttribute('aria-label', st.playing ? 'Pausar' : 'Reproducir');
  }

  /* ───────────── Traducción ───────────── */
  function ensureTr(i, { force = false } = {}) {
    if (!force && st.tr.has(i)) return Promise.resolve(st.tr.get(i));
    if (st.pending.has(i)) return st.pending.get(i);
    st.errors.delete(i);
    const pr = translatePar(i).then((r) => {
      st.tr.set(i, r); st.pending.delete(i); saveTrCache(); onTranslated(i); return r;
    }).catch((e) => {
      st.pending.delete(i); st.errors.set(i, e.message || String(e)); onTranslated(i); throw e;
    });
    st.pending.set(i, pr); refreshParEs(i);
    if (i === st.idx && !$('#tdlg').hidden) renderTrTab(i);
    return pr;
  }
  function onTranslated(i) {
    refreshParEs(i); updateTrallText();
    if (i === st.idx) { st.ctxDirty = true; if (!$('#tdlg').hidden) renderDialog(); }
  }
  function translatePar(i) {
    const p = st.book.pars[i];
    if (S.engine === 'ia') return translateIA(i);
    if (S.engine === 'mymemory') return translateMyMemory(p);
    return translateGoogle(p);
  }
  const srcCode = () => (st.book && st.book.lang ? st.book.lang : 'auto');
  async function gtx(q, sl, extra = '') {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl || 'auto')}&tl=es&hl=es&dt=t&dt=at${extra}&dj=1&source=input&q=${encodeURIComponent(q)}`;
    const r = await fetchT(url, {}, 20000);
    if (r.status === 429) throw new Error('Google limitó las consultas por un momento (429). Espera unos segundos o cambia de motor.');
    if (!r.ok) throw new Error(`Google respondió con el error ${r.status}.`);
    return r.json();
  }
  function chunksOf(p, max) {
    const out = []; let start = null, end = 0;
    for (const s of p.sents) {
      const sEnd = s.start + s.text.length;
      if (start === null) { start = s.start; end = sEnd; continue; }
      if (sEnd - start > max) { out.push({ start, text: p.text.slice(start, end) }); start = s.start; }
      end = sEnd;
    }
    if (start !== null) out.push({ start, text: p.text.slice(start, end) });
    return out.length ? out : [{ start: 0, text: p.text }];
  }
  async function translateGoogle(p) {
    const sl = srcCode(); const g = []; const alts = []; let src = sl;
    for (const ch of chunksOf(p, NON_LATIN.has(sl) ? 500 : 1500)) {
      const j = await gtx(ch.text, sl);
      src = j.src || src;
      let off = ch.start;
      for (const s of j.sentences || []) {
        if (typeof s.trans !== 'string') continue;
        const o = (s.orig || '').trim();
        let at = o ? p.text.indexOf(o, off) : -1; if (at < 0) at = off;
        g.push({ o, t: s.trans.replace(ZW, '').trim(), start: at, end: at + o.length }); off = at + o.length;
      }
      let aoff = ch.start;
      for (const a of j.alternative_translations || []) {
        const list = [...new Set((a.alternative || []).map((x) => x.word_postproc).filter(Boolean))];
        const sp = (a.src_phrase || '').trim(); const at = sp ? p.text.indexOf(sp, aoff) : -1; if (at >= 0) aoff = at + sp.length;
        if (list.length > 1) alts.push({ src: sp, start: at, list: list.slice(0, 4) });
      }
    }
    if (!g.length) throw new Error('Google no devolvió traducción.');
    return { engine: 'google', label: 'Google', src, g, alts, at: Date.now() };
  }
  function splitBytes(text, max) {
    const enc = new TextEncoder(); if (enc.encode(text).length <= max) return [text];
    const out = []; let cur = '';
    for (const w of text.split(/(\s+)/)) {
      if (enc.encode(cur + w).length > max && cur) { out.push(cur.trim()); cur = ''; }
      cur += w;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  async function mm(q, sl) {
    const pair = `${sl && sl !== 'auto' ? sl : 'en'}|es`;
    const r = await fetchT(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${encodeURIComponent(pair)}`, {}, 20000);
    const j = await r.json().catch(() => ({}));
    const t = (j.responseData && j.responseData.translatedText) || '';
    if (j.quotaFinished || /MYMEMORY WARNING|QUOTA/i.test(t)) throw new Error('MyMemory: se agotó la cuota diaria gratuita. Cambia a Google o a IA en Ajustes.');
    if (j.responseStatus && +j.responseStatus !== 200) throw new Error('MyMemory: ' + (j.responseDetails || j.responseStatus));
    return { t: decodeEntities(t).replace(ZW, ''), matches: j.matches || [] };
  }
  async function translateMyMemory(p) {
    const sl = srcCode(); const g = [];
    for (const s of p.sents) {
      const ts = [];
      for (const part of splitBytes(s.text.trim(), 480)) { ts.push((await mm(part, sl)).t); await sleep(120); }
      g.push({ o: s.text.trim(), t: ts.join(' '), start: s.start, end: s.start + s.text.length });
    }
    return { engine: 'mymemory', label: 'MyMemory', src: sl, g, alts: [], at: Date.now() };
  }

  /* IA: traducción con contexto de sesión y glosario (como --use_context session) */
  const IA_SYS = 'Eres un traductor literario profesional y docente de lenguas. Traduces al castellano (español neutro) párrafos de un libro con fidelidad y fluidez, y explicas a un estudiante cómo se usa el texto en su contexto. Respondes solo con JSON válido, sin texto adicional ni bloques de código.';
  async function translateIA(i) {
    const b = st.book, p = b.pars[i];
    if (!iaReady()) throw new Error('Falta la clave de API del modelo de IA. Escríbela en Ajustes.');
    const prev = b.pars[i - 1];
    const hits = glossaryHits(p.text);
    const n = p.sents.length;
    const user = [
      `Libro: «${b.title}» · Idioma original: ${langName(b.lang)} (${b.lang})`,
      `Ubicación: ${b.kind === 'pdf' ? `página ${p.page} de ${b.pages} · ` : ''}sección «${p.section || 'sin título'}» · párrafo ${i + 1} de ${b.pars.length}`,
      `Resumen de lo leído${st.summaryAt >= 0 ? ` hasta el párrafo ${st.summaryAt + 1}` : ''} (contexto de sesión):\n${st.summary || '(inicio de la lectura)'}`,
      `Glosario fijado (respétalo):\n${hits.length ? hits.map((e) => `${e.term} → ${e.translation}${e.note ? ` (${e.note})` : ''}`).join('\n') : '(sin términos en este párrafo)'}`,
      `${prev && prev.type === 'h' ? 'Título anterior' : 'Párrafo anterior'} (solo contexto, no lo traduzcas):\n${prev ? prev.text : '(ninguno: es el comienzo del libro)'}`,
      `${p.type === 'h' ? 'Título' : 'Párrafo'} a traducir, en ${n} ${n === 1 ? 'oración numerada' : 'oraciones numeradas'}:\n${p.sents.map((s, k) => `${k + 1}. ${s.text.trim()}`).join('\n')}`,
      'Devuelve exactamente este JSON:\n{"frases":["…"],"funcion":"…","registro":"…","contexto":"…","terminos":[{"original":"…","traduccion":"…","nota":"…"}],"notas":["…"],"resumen":"…"}',
      `Reglas: "frases" tiene exactamente ${n} elementos, uno por oración y en el mismo orden. "funcion": qué hace el párrafo en el texto (narrar, describir, dialogar, argumentar, definir…) y por qué, en 1 o 2 frases. "registro": tono y registro, con un rasgo concreto del texto que lo muestre. "contexto": cómo se relaciona con lo anterior y con la sección, en 2 o 3 frases. "terminos": de 2 a 6 expresiones del original (verbos frasales, modismos, falsos amigos, palabras ambiguas, referencias culturales) con su traducción y el sentido que tienen aquí. "notas": hasta 3 decisiones de traducción. "resumen": resumen actualizado de todo lo leído hasta aquí, de 120 palabras como máximo.`
    ].join('\n\n');
    const j = parseJSON(await llm(IA_SYS, user, { maxTokens: 2600 }));
    const fr = Array.isArray(j.frases) ? j.frases.map((x) => String(x).replace(ZW, '').trim()) : [];
    const g = fr.length === n
      ? p.sents.map((s, k) => ({ o: s.text.trim(), t: fr[k], start: s.start, end: s.start + s.text.length }))
      : [{ o: p.text, t: (fr.join(' ') || String(j.traduccion || '')).trim(), start: 0, end: p.text.length }];
    if (!g[0].t) throw new Error('La IA no devolvió la traducción.');
    if (j.resumen && i >= st.summaryAt) { st.summary = String(j.resumen).slice(0, 1400); st.summaryAt = i; }
    const arr = (x) => (Array.isArray(x) ? x : []);
    return {
      engine: 'ia', label: iaLabel(), src: b.lang, g, alts: [], at: Date.now(),
      ia: { funcion: String(j.funcion || ''), registro: String(j.registro || ''), contexto: String(j.contexto || ''), terminos: arr(j.terminos).slice(0, 8), notas: arr(j.notas).map(String).slice(0, 4), resumen: String(j.resumen || '') }
    };
  }
  function parseJSON(raw) {
    const s = String(raw || '').replace(/```(?:json)?/gi, '');
    const a = s.indexOf('{'), z = s.lastIndexOf('}');
    if (a < 0 || z <= a) throw new Error('La IA no devolvió JSON. Prueba con otro modelo.');
    try { return JSON.parse(s.slice(a, z + 1)); } catch { throw new Error('La IA devolvió un JSON incompleto. Vuelve a intentarlo o usa un modelo mayor.'); }
  }
  function apiErr(name, code, j) {
    const m = (j && ((j.error && (j.error.message || j.error)) || j.message)) || '';
    if (code === 401 || code === 403) return `${name}: la clave no es válida o no tiene permiso (${code}).`;
    if (code === 429) return `${name}: se alcanzó el límite de uso (429). Espera un momento.`;
    if (code === 404) return `${name}: no se encontró el modelo o la ruta (404). Revisa el modelo y la URL base.`;
    return `${name} respondió con el error ${code}${m ? ': ' + String(m).slice(0, 180) : ''}.`;
  }
  async function llm(sys, user, { maxTokens = 2000 } = {}, c = iaCfg()) {
    if (c.pre.key && !c.key) throw new Error('Falta la clave de API. Escríbela en Ajustes › Modelo de IA.');
    if (c.provider === 'anthropic') {
      const r = await fetchT(`${c.base}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': c.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: c.model, max_tokens: maxTokens, system: sys, messages: [{ role: 'user', content: user }] })
      }, 120000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(apiErr('Claude', r.status, j));
      return (j.content || []).map((x) => x.text || '').join('');
    }
    if (c.provider === 'gemini') {
      const r = await fetchT(`${c.base}/models/${encodeURIComponent(c.model)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': c.key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.3, responseMimeType: 'application/json', maxOutputTokens: Math.max(maxTokens, 4096) } })
      }, 120000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(apiErr('Gemini', r.status, j));
      return (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map((x) => x.text || '').join('');
    }
    const headers = { 'content-type': 'application/json' }; if (c.key) headers.authorization = 'Bearer ' + c.key;
    const r = await fetchT(`${c.base}/chat/completions`, {
      method: 'POST', headers, body: JSON.stringify({ model: c.model, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] })
    }, 180000);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(apiErr(c.provider === 'ollama' ? 'Ollama' : 'La API', r.status, j));
    return (((j.choices || [])[0] || {}).message || {}).content || '';
  }

  /* ───────────── Glosario (formato de bilingual_book_maker) ───────────── */
  function loadGlossary(id) { try { return JSON.parse(localStorage.getItem(`d3lb:glo:${id}`) || '[]'); } catch { return []; } }
  function saveGlossary() { try { localStorage.setItem(storeKey('glo'), JSON.stringify(st.glossary)); } catch { /* sin espacio */ } renderGlossaryCount(); updateCmd(); }
  function parseGlossary(text) {
    const out = []; const errs = [];
    text.split(/\r?\n/).forEach((raw, k) => {
      const line = raw.trim(); if (!line || line.startsWith('#')) return;
      const hashAt = line.indexOf('#'); const body = hashAt >= 0 ? line.slice(0, hashAt) : line; const note = hashAt >= 0 ? line.slice(hashAt + 1).trim() : '';
      const parts = body.split(/\s*(?:→|->)\s*/);
      if (parts.length < 2 || !parts[0].trim() || !parts.slice(1).join('→').trim()) { errs.push(k + 1); return; }
      out.push({ term: parts[0].trim(), translation: parts.slice(1).join('→').trim(), note });
    });
    const seen = new Map(); for (const e of out) seen.set(e.term.toLowerCase(), e);
    return { entries: [...seen.values()], errs };
  }
  const glossaryText = () => st.glossary.map((e) => `${e.term} → ${e.translation}${e.note ? `  # ${e.note}` : ''}`).join('\n');
  function termRe(term, flags = 'iu') {
    const L = '\\p{L}\\p{N}_';
    return new RegExp(`(?<![${L}])${reEsc(term)}(?![${L}])`, flags);
  }
  const glossaryHits = (text) => st.glossary.filter((e) => termRe(e.term).test(text));
  function addGlossary(term, translation, note = '') {
    term = term.trim(); if (!term) return;
    const k = st.glossary.findIndex((e) => e.term.toLowerCase() === term.toLowerCase());
    const e = { term, translation: (translation || term).trim(), note };
    if (k >= 0) st.glossary[k] = e; else st.glossary.push(e);
    saveGlossary(); toast(`Fijado en el glosario: ${term} → ${e.translation}`);
    if (st.tab === 'glo') renderGlossaryTab();
  }
  const renderGlossaryCount = () => { $('#glo-count').textContent = st.glossary.length; };

  /* ───────────── Voz ───────────── */
  const synth = window.speechSynthesis || null;
  let VOICES = [];
  const QUALITY = /natural|neural|online|premium|enhanced|google|siri/i;
  function voicesFor(code) {
    if (!code || code === 'auto') code = 'en';
    const pref = ((LANG[code] && LANG[code].tts.length ? LANG[code].tts : [code])).map((x) => x.toLowerCase());
    const base = pref[0].split('-')[0];
    return VOICES.filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === base)
      .map((v) => {
        const l = v.lang.toLowerCase().replace('_', '-'); const r = pref.indexOf(l);
        return { v, score: (r >= 0 ? 10 - r : 0) + (QUALITY.test(v.name) ? 6 : 0) + (v.localService ? 1 : 0) };
      }).sort((a, b) => b.score - a.score).map((x) => x.v);
  }
  function pickVoice(code) {
    const want = S.voiceByLang[code];
    if (want) { const v = VOICES.find((x) => x.voiceURI === want); if (v) return v; }
    return voicesFor(code)[0] || null;
  }
  const pickVoiceEs = () => { const list = voicesFor('es'); return list.find((v) => v.voiceURI === S.voiceEs) || list[0] || null; };
  function fillVoiceSelects() {
    const code = st.book ? st.book.lang : 'en';
    const sel = $('#sel-voice'); const list = voicesFor(code); const cur = pickVoice(code);
    const others = VOICES.filter((v) => !list.includes(v));
    const opt = (v) => `<option value="${esc(v.voiceURI)}">${esc(v.name)} · ${esc(v.lang)}</option>`;
    sel.innerHTML = (list.length ? `<optgroup label="Voces en ${esc(langName(code).toLowerCase())}">${list.map(opt).join('')}</optgroup>` : '<option value="">Sin voz para este idioma</option>')
      + (others.length ? `<optgroup label="Otras voces">${others.map(opt).join('')}</optgroup>` : '');
    if (cur) sel.value = cur.voiceURI;
    const es = $('#sel-voice-es'); const le = voicesFor('es'); const ce = pickVoiceEs();
    es.innerHTML = le.length ? le.map(opt).join('') : '<option value="">Voz predeterminada</option>';
    if (ce) es.value = ce.voiceURI;
  }
  function loadVoices() { VOICES = synth ? synth.getVoices() : []; fillVoiceSelects(); }
  // Avisa una vez por idioma si no hay voz nativa instalada (Windows trae pocas; Edge añade voces en línea).
  const voiceWarned = new Set();
  function checkVoice(code) {
    if (!synth || voiceWarned.has(code)) return;
    const base = ttsLang(code).split('-')[0].toLowerCase();
    const v = code === 'es' ? pickVoiceEs() : pickVoice(code);
    if (v && v.lang.toLowerCase().startsWith(base)) return;
    voiceWarned.add(code);
    toast(`Este navegador no tiene una voz en ${langName(code).toLowerCase()}: se usará la predeterminada y no sonará nativa. En Windows, añádela en Configuración › Hora e idioma › Voz, o abre el lector en Microsoft Edge, que trae voces naturales en línea.`, 10000);
  }
  // Las voces de Windows deletrean las palabras en mayúsculas (CHAPTER, CAPÍTULO): se leen en minúsculas.
  // Los números romanos se dejan igual. Misma longitud, para que el resaltado de la palabra que suena no se desfase.
  const ttsText = (t) => t.replace(/(?<![\p{L}])\p{Lu}{3,}(?![\p{L}])/gu, (m) => { if (/^[IVXLCDM]+$/.test(m) || !/[AEIOUYÁÉÍÓÚÀÈÌÒÙÂÊÎÔÛÄËÏÖÜÃÕ]/.test(m)) return m; const l = m[0] + m.slice(1).toLowerCase(); return l.length === m.length ? l : m; });
  function speak(text, { lang, voice, onWord, gen, rate }) {
    return new Promise((resolve) => {
      if (!synth) return resolve();
      const parts = splitForTTS(text); let k = 0, off = 0;
      const next = () => {
        if (gen !== st.gen || k >= parts.length) return resolve();
        const part = parts[k]; if (!part.trim()) { off += part.length; k++; return next(); }
        const u = new SpeechSynthesisUtterance(ttsText(part));
        if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = lang;
        u.rate = rate || S.rate;
        let done = false;
        const fin = () => { if (done) return; done = true; clearTimeout(wd); off += part.length; k++; next(); };
        const wd = setTimeout(fin, Math.max(6000, (part.length / (13 * S.rate)) * 1000 + 4000));
        u.onboundary = (e) => { if (e.name === 'word' && gen === st.gen && onWord) onWord(off + e.charIndex, e.charLength || 0); };
        u.onend = fin;
        u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled') console.warn('Voz:', e.error); fin(); };
        st.utt = u; // evita que Chrome libere el enunciado antes de onend
        synth.speak(u);
      };
      next();
    });
  }
  function clearSpeaking() {
    $$('.is-speaking').forEach((e) => e.classList.remove('is-speaking'));
    if (HL) hl.say.clear();
    $$('#book mark.w').forEach((m) => { const s = m.parentElement; if (s) s.textContent = s.textContent; });
  }
  function markSentence(i, s) {
    clearSpeaking();
    const u = unitEl(i); if (u) { const sp = u.querySelector(`.s[data-s="${s}"]`); if (sp) sp.classList.add('is-speaking'); }
    const d = $('#tp-tr'); if (!$('#tdlg').hidden && +d.dataset.i === i) {
      const ds = d.querySelector(`.tr-src .s[data-s="${s}"]`); if (ds) ds.classList.add('is-speaking');
      for (const k of gFor(i, s)) { const t = d.querySelector(`.tr-es .t[data-g="${k}"]`); if (t) t.classList.add('is-speaking'); }
      renderAlts(i, s);
    }
    if (u) for (const k of gFor(i, s)) { const t = u.querySelector(`.par-es .t[data-g="${k}"]`); if (t) t.classList.add('is-speaking'); }
  }
  function markWord(i, s, ci, len) {
    const u = unitEl(i); const sp = u && u.querySelector(`.s[data-s="${s}"]`); if (!sp) return;
    const t = st.book.pars[i].sents[s].text;
    if (!len) { const m = /^[\p{L}\p{N}'’-]+/u.exec(t.slice(ci)); len = m ? m[0].length : 0; }
    if (!len) return;
    if (HL) { hl.say.clear(); const r = rangeIn(sp, ci, ci + len); if (r) hl.say.add(r); return; }
    sp.innerHTML = esc(t.slice(0, ci)) + '<mark class="w">' + esc(t.slice(ci, ci + len)) + '</mark>' + esc(t.slice(ci + len));
  }
  function markEs(i, k) {
    clearSpeaking();
    const u = unitEl(i); const t = u && u.querySelector(`.par-es .t[data-g="${k}"]`); if (t) t.classList.add('is-speaking');
    const d = $('#tp-tr'); if (!$('#tdlg').hidden && +d.dataset.i === i) { const x = d.querySelector(`.tr-es .t[data-g="${k}"]`); if (x) x.classList.add('is-speaking'); }
  }
  // Índices de las oraciones traducidas que corresponden a la oración s del original.
  function gFor(i, s) {
    const r = st.tr.get(i); const p = st.book.pars[i]; if (!r || !p || !p.sents[s]) return [];
    const a = p.sents[s].start, z = a + p.sents[s].text.trimEnd().length;
    const hit = r.g.map((g, k) => [g, k]).filter(([g]) => g.start < z && g.end > a).map((x) => x[1]);
    if (hit.length) return hit;
    let best = -1; r.g.forEach((g, k) => { if (g.start <= a) best = k; });
    return best >= 0 ? [best] : [];
  }

  /* ───────────── Reproductor ───────────── */
  function stopReading() {
    st.gen++; st.playing = false;
    if (synth) synth.cancel();
    clearSpeaking(); if (st.book) updatePlayer();
  }
  async function play(from = st.idx, fromS = st.sIdx) {
    const b = st.book; if (!b || !b.pars.length) return;
    if (!synth) { toast('Este navegador no tiene síntesis de voz. Usa Edge, Chrome o Safari.'); return; }
    stopReading();
    const gen = st.gen; st.playing = true; updatePlayer();
    if (S.openDlg && $('#tdlg').hidden) openDlg();
    if (S.mode !== 'es') checkVoice(b.lang); else checkVoice('es');
    await sleep(60); // Chrome ignora a veces el primer speak() tras cancel()
    let warnedEs = false;
    for (let i = from; i < b.pars.length; i++) {
      if (gen !== st.gen) return;
      const s0 = i === from ? fromS : 0;
      setCurrent(i, { s: s0 });
      const p = b.pars[i];
      const needEs = S.mode !== 'orig';
      const trP = (S.auto || needEs) ? ensureTr(i).catch(() => null) : Promise.resolve(st.tr.get(i));
      if (S.auto && S.engine !== 'ia' && i + 1 < b.pars.length) ensureTr(i + 1).catch(() => {});
      if (S.mode !== 'es') {
        const voice = pickVoice(b.lang);
        for (let s = s0; s < p.sents.length; s++) {
          if (gen !== st.gen) return;
          st.sIdx = s; markSentence(i, s);
          await speak(p.sents[s].text, { lang: ttsLang(b.lang), voice, gen, onWord: (ci, len) => markWord(i, s, ci, len) });
        }
      }
      if (needEs) {
        const r = await trP; if (gen !== st.gen) return;
        if (r) {
          const v = pickVoiceEs();
          for (let k = 0; k < r.g.length; k++) { if (gen !== st.gen) return; markEs(i, k); await speak(r.g[k].t, { lang: 'es-ES', voice: v, gen }); }
        } else if (!warnedEs) { warnedEs = true; toast('No hay traducción para leer en castellano en este párrafo; sigo con el siguiente.'); }
      }
      if (gen !== st.gen) return;
      await sleep(p.type === 'h' ? 450 : 220);
    }
    if (gen === st.gen) { st.playing = false; st.sIdx = 0; clearSpeaking(); updatePlayer(); toast('Fin del libro.'); }
  }
  function togglePlay() { if (st.playing) stopReading(); else play(st.idx, st.sIdx); }
  function go(delta) {
    if (!st.book) return;
    const wasPlaying = st.playing; stopReading();
    setCurrent(st.idx + delta);
    if (wasPlaying) play(st.idx, 0);
  }
  async function sayOnce(kind) {
    const b = st.book; if (!b || !b.pars.length) return; const i = st.idx; const p = b.pars[i];
    stopReading(); const gen = st.gen;
    if (!synth) { toast('Este navegador no tiene síntesis de voz.'); return; }
    if (kind === 'src') {
      checkVoice(b.lang);
      const voice = pickVoice(b.lang);
      for (let s = 0; s < p.sents.length; s++) { if (gen !== st.gen) return; markSentence(i, s); await speak(p.sents[s].text, { lang: ttsLang(b.lang), voice, gen, onWord: (ci, len) => markWord(i, s, ci, len) }); }
    } else {
      const r = await ensureTr(i).catch((e) => { toast(e.message); return null; }); if (!r || gen !== st.gen) return;
      checkVoice('es'); const v = pickVoiceEs();
      for (let k = 0; k < r.g.length; k++) { if (gen !== st.gen) return; markEs(i, k); await speak(r.g[k].t, { lang: 'es-ES', voice: v, gen }); }
    }
    if (gen === st.gen) clearSpeaking();
  }

  /* ───────────── Cuadro de diálogo ───────────── */
  function openDlg() {
    const d = $('#tdlg'); d.hidden = false; $('#btn-dlg').setAttribute('aria-expanded', 'true');
    placeDlg(); renderDialog();
  }
  // Destello breve del cuadro y del encabezado de la palabra para que se note que muestra otra explicación.
  function flashDlg() {
    const d = $('#tdlg'); if (d.hidden) return;
    const body = d.querySelector('.tdlg-body'); if (body) body.scrollTop = 0;
    d.classList.remove('flash'); void d.offsetWidth; d.classList.add('flash');
  }
  function closeDlg() { $('#tdlg').hidden = true; $('#btn-dlg').setAttribute('aria-expanded', 'false'); }
  const toggleDlg = () => ($('#tdlg').hidden ? openDlg() : closeDlg());
  function placeDlg() {
    const d = $('#tdlg'); const p = S.dlgPos;
    if (p && innerWidth > 640) {
      const w = d.offsetWidth || 460;
      d.style.left = clamp(p.x, 8, innerWidth - w - 8) + 'px'; d.style.top = clamp(p.y, 8, innerHeight - 120) + 'px';
      d.style.right = 'auto'; d.style.bottom = 'auto';
    } else { d.style.left = d.style.top = d.style.right = d.style.bottom = ''; }
  }
  const TABS = ['tr', 'ctx', 'word', 'glo'];
  function showTab(t) {
    st.tab = t;
    for (const k of TABS) {
      const on = k === t; const b = $('#tab-' + k);
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; $('#tp-' + k).hidden = !on;
    }
    if (t === 'ctx' && st.ctxDirty) renderContext();
    if (t === 'glo') renderGlossaryTab();
    if (t === 'word' && st.wordView === 'list' && st.book) renderKwList(st.idx);
  }
  function renderDialog() {
    const b = st.book; const i = st.idx; const p = b && b.pars[i];
    if (!p) return;
    $('#tdlg-sub').textContent = `${b.kind === 'pdf' ? `p. ${p.page} · ` : ''}párrafo ${i + 1} de ${b.pars.length}${p.section ? ' · ' + p.section : ''}`;
    const r = st.tr.get(i);
    const eng = $('#tdlg-engine'); eng.textContent = r ? r.label : (S.engine === 'ia' ? iaLabel() : S.engine === 'mymemory' ? 'MyMemory' : 'Google');
    eng.classList.toggle('ia', (r ? r.engine : S.engine) === 'ia');
    renderTrTab(i);
    if (st.tab === 'word' && st.wordView === 'list') renderKwList(i);
    if (st.tab === 'ctx') renderContext(); else st.ctxDirty = true;
    if (!r && !st.pending.has(i) && !st.errors.has(i) && (S.auto || !st.playing)) ensureTr(i).catch(() => {});
  }
  function renderTrTab(i) {
    const panel = $('#tp-tr'); panel.dataset.i = i;
    const p = st.book.pars[i]; const r = st.tr.get(i);
    const src = `<p class="tr-src" lang="${esc(st.book.lang)}">${p.sents.map((s, k) => `<span class="s" data-s="${k}">${esc(s.text)}</span>`).join('')}</p>`;
    let body;
    if (r) {
      const hits = glossaryHits(p.text);
      body = `<p class="tr-es" lang="es">${r.g.map((g, k) => `<span class="t" data-g="${k}">${esc(g.t)}</span>`).join(' ')}</p>
        <div class="tr-meta"><span class="chip">${esc(langName(st.book.lang))} → castellano</span><span class="chip ${r.engine === 'ia' ? 'es' : ''}">${esc(r.label)}</span>${hits.length ? `<span class="chip acc">Glosario: ${hits.length} término${hits.length > 1 ? 's' : ''}</span>` : ''}${r.src && r.src !== st.book.lang && r.src !== 'auto' ? `<span class="chip warn">El motor detectó ${esc(langName(r.src))}</span>` : ''}</div>
        <div id="alts-box"></div>`;
    } else if (st.pending.has(i)) {
      body = '<div class="skel" style="width:92%"></div><div class="skel" style="width:78%"></div><div class="skel" style="width:85%"></div>';
    } else if (st.errors.has(i)) {
      body = `<p class="err">${esc(st.errors.get(i))}</p><button class="btn btn-sm" type="button" data-tr="${i}"><i class="ph ph-arrow-clockwise"></i>Reintentar</button>`;
    } else {
      body = `<button class="btn btn-sm btn-es" type="button" data-tr="${i}"><i class="ph ph-translate"></i>Traducir este párrafo</button>`;
    }
    panel.innerHTML = src + body;
    if (r) renderAlts(i, st.playing ? st.sIdx : -1);
    if (st.playing && st.idx === i) markSentence(i, st.sIdx);
  }
  function renderAlts(i, s) {
    const box = $('#alts-box'); const r = st.tr.get(i); if (!box) return;
    if (!r || !r.alts || !r.alts.length) { box.innerHTML = ''; return; }
    const p = st.book.pars[i]; let list = r.alts;
    if (s >= 0 && p.sents[s]) { const a = p.sents[s].start, z = a + p.sents[s].text.length; const f = list.filter((x) => x.start >= a - 1 && x.start < z); if (f.length) list = f; }
    box.innerHTML = `<div class="alts"><h5>Otras formas de decirlo${s >= 0 ? ' · oración en curso' : ''}</h5><ul>${list.slice(0, 3).map((x) => `<li>${x.list.slice(1).map(esc).join(' · ')}</li>`).join('')}</ul></div>`;
  }

  /* ───────────── Explicación del uso y el contexto ───────────── */
  // Palabras inglesas con varios sentidos: [raíz en castellano que delata el sentido elegido, explicación].
  const AMBIG = {
    bank: [['orilla', 'margen de un río'], ['ribera', 'margen de un río'], ['banco', 'entidad financiera o asiento']],
    well: [['pozo', 'hoyo profundo para sacar agua'], ['bien', 'adverbio: de buena manera'], ['pues', 'muletilla al empezar a hablar']],
    watch: [['reloj', 'reloj de bolsillo o de pulsera'], ['mirar', 'observar'], ['vigilar', 'custodiar']],
    light: [['luz', 'claridad'], ['ligero', 'de poco peso'], ['encend', 'prender fuego o una lámpara'], ['claro', 'color pálido']],
    fair: [['justo', 'imparcial'], ['feria', 'evento'], ['rubi', 'de cabello claro'], ['bastante', 'cantidad razonable']],
    match: [['partido', 'encuentro deportivo'], ['cerilla', 'fósforo'], ['fosforo', 'para encender fuego'], ['coincid', 'corresponderse']],
    spring: [['primavera', 'estación del año'], ['muelle', 'resorte'], ['manantial', 'fuente de agua'], ['salt', 'brincar']],
    bark: [['ladr', 'sonido del perro'], ['corteza', 'del árbol']],
    field: [['campo', 'terreno abierto'], ['prado', 'terreno con hierba'], ['ambito', 'área de conocimiento']],
    mind: [['mente', 'pensamiento'], ['cabeza', 'pensamiento'], ['import', 'molestar («do you mind»)'], ['cuidado', 'atención («mind the gap»)']],
    trouble: [['molestia', 'esfuerzo'], ['problema', 'dificultad'], ['pena', 'esfuerzo que vale la pena']],
    present: [['regalo', 'obsequio'], ['presente', 'tiempo actual o asistente'], ['present', 'mostrar']],
    kind: [['amable', 'bondadoso'], ['tipo', 'clase'], ['clase', 'tipo']],
    mean: [['signific', 'querer decir'], ['malo', 'cruel'], ['media', 'promedio']],
    still: [['todavia', 'aún'], ['aun', 'todavía'], ['quiet', 'inmóvil']],
    sentence: [['oracion', 'frase'], ['sentencia', 'condena'], ['condena', 'castigo judicial']],
    pupil: [['alumno', 'estudiante'], ['pupila', 'parte del ojo']],
    novel: [['novela', 'obra narrativa'], ['novedoso', 'nuevo']],
    miss: [['extran', 'echar de menos'], ['perd', 'no alcanzar'], ['senorita', 'tratamiento']]
  };
  const POS = { noun: 'sustantivo', verb: 'verbo', adjective: 'adjetivo', adverb: 'adverbio', preposition: 'preposición', pronoun: 'pronombre', conjunction: 'conjunción', interjection: 'interjección', abbreviation: 'abreviatura', phrase: 'locución', article: 'artículo', prefix: 'prefijo', suffix: 'sufijo', exclamation: 'exclamación' };
  const SPEECH_RE = /\b(?:said|asked|replied|thought|cried|answered|exclaimed|whispered|shouted|dit|demanda|répondit|pensa|s'écria)\b/gi;
  function analyze(i) {
    const b = st.book, p = b.pars[i], t = p.text, L = b.lang;
    const ws = words(t); const nW = ws.length; const nS = p.sents.length || 1;
    const sLens = p.sents.map((s) => words(s.text).length);
    const A = { nW, nS, avg: Math.round(nW / nS), longest: Math.max(0, ...sLens), dur: nW / 155 * 60 / S.rate };
    A.quotes = (t.match(/[“«„]/g) || []).length + Math.floor((t.match(/"/g) || []).length / 2);
    A.q = (t.match(/[?¿]/g) || []).length; A.ex = (t.match(/[!¡]/g) || []).length;
    A.paren = (t.match(/\(/g) || []).length; A.semi = (t.match(/;/g) || []).length; A.dash = (t.match(/ — | – |\S—\S/g) || []).length;
    A.digits = t.match(/\d+/g) || [];
    A.cites = /\(\p{Lu}[\p{L}-]+(?:,? (?:et al\.|&|y|and) [\p{L}-]+)?,? \d{4}[a-z]?\)|\[\d+(?:[,–-]\d+)*\]|et al\./u.test(t);
    A.speechVerbs = t.match(SPEECH_RE) || [];
    const conns = (D.conectores[L] || []).map(([w, es, fn]) => ({ w, es, fn, m: [...t.matchAll(new RegExp(`(?<![\\p{L}])${reEsc(w)}(?![\\p{L}])`, 'giu'))] })).filter((c) => c.m.length);
    // «for», «so», «when»… también tienen usos no conectivos: si se repiten mucho, no se listan.
    A.conns = conns.filter((c) => !(['for', 'so', 'when', 'while', 'that is', 'first', 'then'].includes(c.w) && c.m.length > 2));
    const first = (t.trim().match(/^[“"«(]*([\p{L}']+(?:\s+[\p{L}']+){0,3})/u) || [])[1] || '';
    A.opener = (D.conectores[L] || []).find(([w]) => fold(first).startsWith(fold(w) + ' ') || fold(first) === fold(w)) || null;
    A.phrasal = []; A.idioms = []; A.falsos = []; A.ambig = [];
    A.past = 0; A.pres = 0; A.first = 0; A.second = 0; A.contr = 0; A.passive = 0; A.modals = 0; A.imper = 0;
    if (L === 'en') {
      for (const [forms, part, es] of D.frasales) {
        const re = new RegExp(`\\b(${forms.split(' ').join('|')})\\b((?:\\s+[\\p{L}'’-]+){0,2}?)\\s+(${part})\\b`, 'giu');
        for (const m of t.matchAll(re)) A.phrasal.push({ text: m[0], verb: forms.split(' ')[0], part: part.replace(/\(\?:[^)]*\)/, '…'), es, sep: !!m[2].trim() });
      }
      A.contr = (t.match(/\b\w+(?:n't|'re|'ll|'ve|'m|'d)\b/gi) || []).length;
      A.past = (t.match(/\b(?:was|were|had|did|said|went|came|thought|saw|took|made|found|ran|got|knew|felt|seemed|began)\b|\b\w{3,}ed\b/gi) || []).length;
      A.pres = (t.match(/\b(?:is|are|am|has|have|does|do|can|will)\b/gi) || []).length;
      A.first = (t.match(/\b(?:I|me|my|we|us|our)\b/g) || []).length;
      A.second = (t.match(/\b(?:you|your)\b/gi) || []).length;
      A.passive = (t.match(/\b(?:is|are|was|were|be|been|being)\s+\w+ed\b/gi) || []).length;
      A.modals = (t.match(/\b(?:must|should|ought|might|could|would|may|shall)\b/gi) || []).length;
      A.imper = p.sents.filter((s) => /^[“"]?(?:click|open|use|take|make|note|see|add|remove|let|consider|imagine|remember|go|put|turn|select|press|write|read|look)\b/i.test(s.text.trim())).length;
    } else if (L === 'fr') {
      A.past = Math.round((t.match(/\b\w+(?:ait|aient|ut|urent|irent|èrent)\b/gi) || []).length);
      A.first = (t.match(/\b(?:je|j'|me|moi|nous|mon|ma|mes)\b/gi) || []).length; A.second = (t.match(/\b(?:vous|tu|ton|ta|tes|votre)\b/gi) || []).length;
    }
    for (const [re, es] of (D.modismos[L] || [])) for (const m of t.matchAll(new RegExp(`(?<![\\p{L}])${re}(?![\\p{L}])`, 'giu'))) A.idioms.push({ text: m[0], es });
    for (const [w, es, no] of (D.falsos[L] || [])) if (termRe(w).test(t)) A.falsos.push({ w, es, no });
    const r = st.tr.get(i); const tr = r ? r.g.map((g) => g.t).join(' ') : '';
    if (L === 'en' && tr) {
      const ftr = fold(tr);
      for (const [w, senses] of Object.entries(AMBIG)) {
        if (!new RegExp(`\\b${w}s?\\b`, 'i').test(t)) continue;
        if (w === 'well' && /\bas well\b/i.test(t) && !/\b(?:deep|the|a)\s+well\b/i.test(t)) continue;
        const hit = senses.find(([es]) => new RegExp(`(?<![a-zñ])${es}`, 'i').test(ftr));
        if (hit) A.ambig.push({ w, chosen: hit, others: senses.filter((x) => x[1] !== hit[1]) });
      }
    }
    // Función del texto
    const types = [];
    if (p.type === 'h') types.push({ k: 'Título o encabezado', why: 'Es más grande o va en mayúsculas y no forma oraciones: organiza el texto y anuncia la sección que sigue.' });
    else {
      if (A.quotes >= 1 || A.speechVerbs.length >= 2) types.push({ k: 'Diálogo o discurso directo', why: `Reproduce palabras o pensamientos de un personaje${A.quotes ? ' entre comillas' : ''}${A.speechVerbs.length ? ` (verbos de habla: ${[...new Set(A.speechVerbs.map((x) => x.toLowerCase()))].slice(0, 3).join(', ')})` : ''}.` });
      if (A.cites || A.digits.length >= 3) types.push({ k: 'Texto académico o informativo', why: A.cites ? 'Cita fuentes con autor y año o con referencias numeradas.' : `Aporta datos concretos (${A.digits.slice(0, 4).join(', ')}).` });
      if (A.imper >= 1) types.push({ k: 'Instrucción', why: 'Alguna oración empieza con un verbo en imperativo: indica al lector qué hacer.' });
      if (A.past >= 3 && A.past > A.pres) types.push({ k: 'Narración', why: `Cuenta hechos en pasado (${A.past} formas verbales de pasado) y hace avanzar la acción.` });
      if (A.modals + A.conns.filter((c) => ['consecuencia', 'concesión', 'contraste', 'causa', 'conclusión'].includes(c.fn)).length >= 3) types.push({ k: 'Argumentación', why: 'Combina conectores de causa, contraste o concesión con verbos modales: razona y valora.' });
      if (L === 'en' && A.pres >= 3 && A.pres >= A.past && !A.quotes) types.push({ k: 'Exposición', why: 'Predomina el presente: explica o define algo de forma general.' });
      if (!types.length) types.push({ k: 'Descripción o exposición', why: 'No hay marcas fuertes de diálogo, instrucción ni argumentación: presenta un estado de cosas, un lugar o una idea.' });
    }
    A.types = types;
    // Registro
    const reg = [];
    if (A.avg >= 28) reg.push(`Oraciones largas (media de ${A.avg} palabras; la mayor, ${A.longest}): estilo elaborado, propio de la prosa literaria o académica.`);
    else if (A.avg <= 12 && nS > 1) reg.push(`Oraciones breves (media de ${A.avg} palabras): ritmo ágil y directo.`);
    if (A.paren + A.semi + A.dash >= 2) reg.push(`Usa incisos y pausas (${[A.paren && `${A.paren} paréntesis`, A.semi && `${A.semi} punto y coma`, A.dash && `${A.dash} rayas`].filter(Boolean).join(', ')}): añade comentarios dentro de la oración.`);
    if (A.contr) reg.push(`Hay ${A.contr} contracción${A.contr > 1 ? 'es' : ''} (don't, I'm…): registro coloquial o de diálogo.`);
    else if (L === 'en' && nW > 25) reg.push('No hay contracciones: registro cuidado.');
    if (A.first) reg.push('Aparece la primera persona: habla un narrador o personaje que se implica.');
    if (A.second) reg.push('Se dirige a un «tú» o «usted»: apela al lector o a otro personaje.');
    if (A.passive >= 2) reg.push(`Usa la voz pasiva ${A.passive} veces: tono impersonal.`);
    if (A.q) reg.push(`Contiene ${A.q} pregunta${A.q > 1 ? 's' : ''}: plantea dudas o interpela.`);
    if (A.ex) reg.push(`Contiene ${A.ex} exclamación${A.ex > 1 ? 'es' : ''}: expresa emoción o sorpresa.`);
    A.reg = reg;
    return A;
  }
  function qualityChecks(i) {
    const r = st.tr.get(i); if (!r) return null;
    const p = st.book.pars[i]; const tr = r.g.map((g) => g.t).join(' ');
    const out = [];
    const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const letters = (p.text.match(/\p{L}/gu) || []).length;
    if (letters >= 12 && norm(tr) === norm(p.text)) out.push(['warn', 'La traducción es idéntica al original: puede ser una cita en otro idioma, un nombre propio o un fallo del motor (control de «eco» de bilingual_book_maker).']);
    const nums = [...new Set(p.text.match(/\d+/g) || [])].filter((n) => !tr.includes(n));
    if (nums.length) out.push(['warn', `Faltan cifras del original en la traducción: ${nums.slice(0, 6).join(', ')}.`]);
    const ratio = tr.length / Math.max(1, p.text.length);
    if (p.text.length > 60 && (ratio < 0.55 || ratio > 2.1)) out.push(['warn', `La traducción es ${ratio < 1 ? 'mucho más corta' : 'mucho más larga'} que el original (${Math.round(ratio * 100)} %): revisa si falta o sobra texto.`]);
    for (const e of glossaryHits(p.text)) {
      const ok = fold(tr).includes(fold(e.translation));
      out.push([ok ? 'ok' : 'warn', ok ? `Glosario respetado: «${e.term}» → «${e.translation}».` : `El glosario pide «${e.term}» → «${e.translation}», y la traducción no lo usa.${r.engine === 'ia' ? '' : ' Con IA, el glosario se envía al modelo.'}`]);
    }
    if (!out.length) out.push(['ok', `Sin alertas: conserva las cifras y su extensión es coherente (${Math.round(ratio * 100)} % del original).`]);
    return out;
  }
  function renderContext() {
    const panel = $('#tp-ctx'); const b = st.book; if (!b || !b.pars.length) { panel.innerHTML = ''; return; }
    const i = st.idx, p = b.pars[i]; const A = analyze(i); const r = st.tr.get(i);
    st.ctxDirty = false;
    const items = [];
    const item = (icon, label, html, cls = '') => items.push(`<div class="ctx-item ${cls}"><div class="ctx-label"><i class="ph ph-${icon}"></i>${label}</div>${html}</div>`);
    if (r && r.ia) {
      const ia = r.ia;
      item('sparkle', `Análisis con IA · ${esc(r.label)}`,
        `${ia.funcion ? `<p><b>Función.</b> ${esc(ia.funcion)}</p>` : ''}${ia.registro ? `<p><b>Registro.</b> ${esc(ia.registro)}</p>` : ''}${ia.contexto ? `<p><b>Contexto.</b> ${esc(ia.contexto)}</p>` : ''}
         ${ia.terminos.length ? `<table class="tbl"><tr><th>Original</th><th>Traducción</th><th>Sentido aquí</th></tr>${ia.terminos.map((x) => `<tr><td><span class="k">${esc(x.original)}</span></td><td><em class="es">${esc(x.traduccion)}</em></td><td>${esc(x.nota)}</td></tr>`).join('')}</table>` : ''}
         ${ia.notas.length ? `<ul>${ia.notas.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`, 'ia');
      if (st.summary) item('book-bookmark', 'Resumen de la sesión', `<p>${esc(st.summary)}</p><p class="source-note">Se actualiza con cada párrafo traducido por la IA y se envía como contexto al siguiente, como el modo de sesión de bilingual_book_maker.</p>`, 'ia');
    }
    const secPars = b.pars.filter((x) => x.secIdx === p.secIdx);
    const pos = secPars.indexOf(p) + 1;
    item('map-pin', 'Ubicación en el libro', `<p>${b.kind === 'pdf' ? `Página <b>${p.page}</b> de ${b.pages} · ` : ''}${p.section ? `sección <q>${esc(p.section)}</q> · ` : ''}párrafo ${pos} de ${secPars.length} de la sección · ${Math.round(((i + 1) / b.pars.length) * 100)} % del libro.</p>`);
    item('target', 'Función en el texto', A.types.map((x) => `<p><b>${esc(x.k)}.</b> ${esc(x.why)}</p>`).join('') + (A.opener ? `<p>Empieza con <span class="k">${esc(A.opener[0])}</span> (<em class="es">${esc(A.opener[1])}</em>), que marca <b>${esc(A.opener[2])}</b> respecto de lo anterior.</p>` : ''));
    item('pen-nib', 'Registro y estilo', `<div class="meter"><div><b>${A.nS}</b><span>${A.nS === 1 ? 'oración' : 'oraciones'}</span></div><div><b>${A.nW}</b><span>${A.nW === 1 ? 'palabra' : 'palabras'}</span></div><div><b>${A.avg}</b><span>por oración</span></div><div><b>${fmtDur(A.dur)}</b><span>de audio</span></div></div>${A.reg.length ? `<ul>${A.reg.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`);
    if (A.conns.length) item('link', 'Conectores', `<ul>${A.conns.slice(0, 8).map((c) => `<li><span class="k">${esc(c.m[0][0])}</span> → <em class="es">${esc(c.es)}</em> · ${esc(c.fn)}${c.m.length > 1 ? ` (${c.m.length} veces)` : ''}</li>`).join('')}</ul>`);
    if (A.ambig.length) item('signpost', 'Palabras con varios sentidos', `<ul>${A.ambig.map((a) => {
      const others = [...new Map(a.others.map((o) => [o[1], o])).values()];
      return `<li><span class="k">${esc(a.w)}</span> se tradujo con el sentido de <em class="es">${esc(a.chosen[1])}</em>${others.length ? `; también puede significar ${others.slice(0, 2).map((o) => esc(o[1])).join(' o ')}` : ''}. Comprueba cuál pide el pasaje: si el motor eligió mal, fija el sentido correcto en el glosario.</li>`;
    }).join('')}</ul>`);
    const expr = [...A.phrasal.map((x) => `<li><span class="k">${esc(x.text)}</span> → <em class="es">${esc(x.es)}</em> · verbo frasal (${esc(x.verb)} + ${esc(x.part)})${x.sep ? ', separado por su complemento' : ''}</li>`),
      ...A.idioms.map((x) => `<li><span class="k">${esc(x.text)}</span> → <em class="es">${esc(x.es)}</em> · expresión hecha</li>`)];
    if (expr.length) item('chat-circle-text', 'Expresiones', `<ul>${expr.slice(0, 10).join('')}</ul><p class="source-note">No se traducen palabra por palabra: el sentido es el de la expresión completa.</p>`);
    if (A.falsos.length) item('warning', 'Atención: falsos amigos', `<ul>${A.falsos.map((f) => `<li><span class="k">${esc(f.w)}</span> significa <em class="es">${esc(f.es)}</em>, no ${esc(f.no)}.</li>`).join('')}</ul>`);
    const names = st.index.names.filter((n) => termRe(n.name).test(p.text)).slice(0, 6);
    const hits = glossaryHits(p.text);
    if (names.length || hits.length) item('user-list', 'Nombres y términos del libro', `${names.length ? `<ul>${names.map((n) => `<li><span class="k">${esc(n.name)}</span>: ${n.count} apariciones en el libro${n.i < i ? `; la primera, ${b.kind === 'pdf' ? `en la p. ${n.page}` : `en el párrafo ${n.i + 1}`}` : n.i === i ? '; esta es la primera' : ''}.</li>`).join('')}</ul>` : ''}${hits.length ? `<p>Glosario fijado: ${hits.map((e) => `<span class="k">${esc(e.term)}</span> → <em class="es">${esc(e.translation)}</em>`).join(' · ')}</p>` : ''}`);
    const prev = b.pars[i - 1], next = b.pars[i + 1];
    const cut = (s, n = 150) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);
    const prevTr = prev && st.tr.get(prev.i);
    const kw = sectionKeywords(p.secIdx);
    item('flow-arrow', 'Hilo del contexto', `${prev ? `<p><b>Antes:</b> <q>${esc(cut(prev.text))}</q>${prevTr ? `<br><em class="es">${esc(cut(prevTr.g.map((g) => g.t).join(' ')))}</em>` : ''}</p>` : '<p><b>Antes:</b> es el comienzo del libro.</p>'}${next ? `<p><b>Después:</b> <q>${esc(cut(next.text, 110))}</q></p>` : '<p><b>Después:</b> es el final del libro.</p>'}${kw.length ? `<p><b>Palabras clave de la sección:</b> ${kw.map((w) => `<span class="chip">${esc(w)}</span>`).join(' ')}</p>` : ''}`);
    const qc = qualityChecks(i);
    if (qc) item('check-circle', 'Control de la traducción', `<ul>${qc.map(([k, m]) => `<li${k === 'warn' ? ' style="color:var(--warn)"' : ''}>${esc(m)}</li>`).join('')}</ul>`);
    else item('check-circle', 'Control de la traducción', '<p>Aparece cuando el párrafo está traducido.</p>');
    panel.innerHTML = `<div class="ctx">${items.join('')}<p class="source-note">${r && r.ia ? 'Análisis local (reglas y listas del lector) junto al análisis del modelo de IA.' : 'Explicación local: reglas y listas de palabras del lector, sin IA. Para un análisis redactado y un resumen de sesión, elige un modelo de IA en Ajustes.'}</p></div>`;
  }

  /* ───────────── Palabras clave, pronunciación y explicación al señalar ───────────── */
  // Sentidos de palabras inglesas polisémicas: [castellano, definición, pistas del pasaje, raíces que delatan el sentido en la traducción].
  // Pistas: palabra suelta (en el párrafo o en los vecinos), +x (justo después), -x (justo antes), ^ (al empezar la frase, seguida de coma).
  const SENTIDOS = {
    bank: [['orilla', 'margen de un río o un lago', 'river stream lake water grass daisies daisy sitting sat shore meadow reeds', 'orilla|ribera|margen'], ['banco', 'entidad financiera', 'money account loan cash deposit manager clerk pounds dollars', 'banco|banca']],
    well: [['pozo', 'hoyo profundo para sacar agua', 'deep water bucket fell falling dug bottom', 'pozo'], ['bien', 'adverbio: de buena manera', '-as -very -so -quite done know knew', 'bien|mejor'], ['pues', 'muletilla al empezar a hablar', '^', 'pues|bueno|vaya']],
    watch: [['reloj', 'reloj de bolsillo o de pulsera', 'pocket time waistcoat wrist hour minutes ticking chain', 'reloj'], ['mirar', 'observar con atención', 'eyes saw looked television closely window', 'mir|observ|vigil']],
    light: [['luz', 'claridad', 'lamp candle sun dark bright shone shining', 'luz|luces|clarid'], ['ligero', 'de poco peso', 'heavy weight feather carry', 'liger|leve'], ['encender', 'prender fuego o una lámpara', 'match fire candle cigarette pipe', 'encend|prend']],
    fair: [['justo', 'imparcial', 'unfair just rules play deal', 'just|equitat'], ['feria', 'evento con puestos y atracciones', 'stalls rides town market', 'feria'], ['rubio', 'de cabello o piel claros', 'hair skin complexion haired', 'rubi|clar|blanc']],
    match: [['partido', 'encuentro deportivo', 'team football game won lost player score', 'partido|encuentro'], ['cerilla', 'palito para encender fuego', 'box struck strike light fire candle', 'cerill|fosfor'], ['coincidir', 'corresponderse', 'colour color pattern perfect', 'coincid|combin']],
    spring: [['primavera', 'estación del año', 'summer winter autumn flowers season april may', 'primaver'], ['muelle', 'resorte', 'mattress coil metal bounce', 'muelle|resorte'], ['manantial', 'fuente de agua', 'water fresh hill drink', 'manantial|fuente'], ['saltar', 'brincar de golpe', '+up +to +out leapt jumped', 'salt|brinc']],
    bark: [['ladrar', 'sonido del perro', 'dog puppy growl loud', 'ladr'], ['corteza', 'capa exterior del árbol', 'tree trunk oak birch wood', 'corteza']],
    mind: [['mente', 'pensamiento', '-own -her -his -my -your thought thinking head idea', 'mente|cabeza|pensam'], ['importar', 'molestar («do you mind…?»)', "-you -not -never -don't", 'import|molest'], ['cuidado', 'prestar atención («mind the…»)', '+the +your +out step gap careful', 'cuidado|atencion']],
    trouble: [['molestia', 'esfuerzo que cuesta algo', 'worth take took taking', 'molest|esfuerz|pena|trabajo'], ['problema', 'dificultad o apuro', 'in into serious big get got', 'problem|apuro|lio']],
    present: [['regalo', 'obsequio', 'birthday christmas gift wrapped give gave', 'regalo|obsequ'], ['presente', 'tiempo actual o persona que asiste', 'past future moment were all', 'presente|actual'], ['presentar', 'mostrar o entregar', 'award introduce', 'present|entreg|mostr']],
    kind: [['amable', 'bondadoso', '-very -so -how gentle generous', 'amabl|bondad|gentil'], ['tipo', 'clase de algo', '+of', 'tipo|clase|especie']],
    mean: [['significar', 'querer decir', '-you -does -do -i what word', 'signific|quiere decir|querer decir'], ['malo', 'cruel o tacaño', 'cruel nasty spiteful', 'malo|mala|cruel|mezquin'], ['medio', 'promedio', 'average value', 'medi|promedio']],
    still: [['todavía', 'aún', '-was -is -had -were yet', 'todavia|aun|seguia'], ['quieto', 'inmóvil o en calma', 'stood sat lay -keep -perfectly -quite -stand -sit', 'quiet|inmovil|calma']],
    sentence: [['oración', 'unidad gramatical', 'word words grammar wrote write read', 'oracion|frase'], ['sentencia', 'condena de un tribunal', 'judge court prison death passed jury', 'sentencia|condena']],
    pupil: [['alumno', 'estudiante', 'teacher school class lesson', 'alumn|estudiant|discipul'], ['pupila', 'parte del ojo', 'eye eyes dilated iris', 'pupila']],
    novel: [['novela', 'obra narrativa', 'read wrote author book chapter', 'novela'], ['novedoso', 'nuevo y original', 'idea approach method', 'noved|nuevo|original']],
    miss: [['echar de menos', 'añorar a alguien', 'dearly much home', 'extran|echa de menos|echar de menos|anor'], ['perder', 'no alcanzar o no acertar', 'train bus chance shot target', 'perd|falla'], ['señorita', 'tratamiento de cortesía', '', 'senorita']],
    lie: [['mentir', 'decir algo falso', 'truth tell told liar', 'mient|mentir'], ['estar tendido', 'yacer, estar tumbado', '+down +on +in bed ground floor grass', 'tumb|tend|yac|acost']],
    lay: [['estaba tendido', 'pasado de «lie»: yacer, estar tumbado', '+down +on +in +there +still bed ground floor grass', 'tumb|tend|yac|acost'], ['poner', 'colocar algo', 'eggs table hand', 'pus|pon|coloc']],
    fall: [['caer', 'bajar por su propio peso', '+down +into +off fell falling hole tumbled', 'cae|cay|caid'], ['otoño', 'estación del año (EE. UU.)', 'summer winter spring leaves season', 'otono']],
    fine: [['bueno, bonito', 'de buena calidad o agradable', 'day weather very', 'buen|bonit|hermos|esplend'], ['multa', 'sanción económica', 'pay paid police court', 'multa'], ['fino', 'delgado o menudo', 'sand thread hair', 'fino|fina']],
    figure: [['figura', 'silueta o forma', 'dark tall shadow', 'figura|silueta'], ['cifra', 'número', 'numbers sales million', 'cifra|numero'], ['entender', 'deducir («figure out»)', '+out', 'entend|averig|deduc']]
  };
  const KW_KIND = { frasal: 'verbo frasal', modismo: 'expresión', falso: 'falso amigo', polisemia: 'varios sentidos', arcaica: 'arcaica o literaria', clave: 'palabra clave' };
  const KW_CLS = { frasal: 'acc', modismo: 'acc', falso: 'warn', polisemia: 'warn', arcaica: '', clave: 'es' };
  const KW_WHY = {
    frasal: () => 'Verbo frasal: el verbo y la partícula forman una unidad; su sentido no es la suma de las palabras.',
    modismo: () => 'Expresión hecha: se entiende completa, no palabra por palabra.',
    falso: (R) => `Falso amigo: se parece a «${R.kno}», pero no significa eso.`,
    arcaica: () => 'Palabra arcaica o literaria: hoy se usa poco fuera de los libros.'
  };
  const ORD = ['1.ª', '2.ª', '3.ª', '4.ª', '5.ª', '6.ª', '7.ª'];
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const PRON = window.LB_PRON || null;

  // CSS Custom Highlight API: subraya y resalta sin tocar el DOM (cada oración sigue siendo un solo nodo de texto).
  const HL = !!(window.CSS && CSS.highlights && typeof Highlight === 'function');
  const hl = HL ? { kw: new Highlight(), kwWarn: new Highlight(), say: new Highlight(), hover: new Highlight() } : null;
  if (HL) {
    hl.say.priority = 2; hl.hover.priority = 3;
    CSS.highlights.set('lb-kw', hl.kw); CSS.highlights.set('lb-kw-warn', hl.kwWarn);
    CSS.highlights.set('lb-say', hl.say); CSS.highlights.set('lb-hover', hl.hover);
  }
  // Rango de texto dentro de una oración, aunque tenga varios nodos (por ejemplo, con la marca de la palabra que suena).
  function rangeIn(sp, a, z) {
    const r = document.createRange(); let pos = 0, okA = false;
    const tw = document.createTreeWalker(sp, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const end = pos + n.length;
      if (!okA && a <= end) { r.setStart(n, a - pos); okA = true; }
      if (okA && z <= end) { r.setEnd(n, z - pos); return r; }
      pos = end;
    }
    return null;
  }
  function offsetIn(sp, node, off) {
    let pos = 0; const tw = document.createTreeWalker(sp, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) { if (n === node) return pos + off; pos += n.length; }
    return -1;
  }
  const trSent = (i, s) => { const r = st.tr.get(i); return r ? gFor(i, s).map((k) => r.g[k].t).join(' ') : ''; };
  const gCache = new Map();
  function gtxC(q, sl, extra = '') {
    const key = `${sl}|${extra}|${q}`;
    if (!gCache.has(key)) { const pr = gtx(q, sl, extra); gCache.set(key, pr); pr.catch(() => gCache.delete(key)); }
    return gCache.get(key);
  }
  // Transliteración que da Google para las escrituras no latinas (привет → privet, θάλασσα → thálassa).
  // Idiomas que no separan las palabras con espacios: se cortan con Intl.Segmenter.
  const NOSPACE = /^(zh|ja|th|lo|km|my)$/;
  const segs = new Map();
  const segFor = (L) => { if (!segs.has(L)) segs.set(L, window.Intl && Intl.Segmenter ? new Intl.Segmenter(L, { granularity: 'word' }) : null); return segs.get(L); };
  const translitOf = (g) => (g && g.sentences ? g.sentences.map((x) => x.src_translit || '').join('').replace(/\s*\|\s*/g, ' ').trim() : '');
  const nonLatin = (w) => /[^\p{Script=Latin}\P{L}]/u.test(w);
  // Traducción de la palabra dentro de su oración, en cualquier idioma: se marca con ⟦ ⟧ y Google
  // conserva la marca alrededor de la parte que la traduce («had ⟦peeped⟧ into» → «había ⟦espiado⟧ el»).
  const MARKS = [['⟦', '⟧'], ['<b>', '</b>']];
  const alignRes = new Map(), alignP = new Map();
  const alignKey = (i, s, ci, len) => `${st.book.lang}|${i}|${s}|${ci}|${len}`;
  function alignWord(i, s, ci, len) {
    const p = st.book && st.book.pars[i]; const sent = p && p.sents[s]; if (!sent || ci < 0 || !len) return Promise.resolve(null);
    const key = alignKey(i, s, ci, len);
    if (alignP.has(key)) return alignP.get(key);
    const t = sent.text; const sl = srcCode();
    const pr = (async () => {
      for (const [a, z] of MARKS) {
        const j = await gtxC((t.slice(0, ci) + a + t.slice(ci, ci + len) + z + t.slice(ci + len)).trim(), sl);
        const out = (j.sentences || []).map((x) => x.trans || '').join('');
        const A = out.indexOf(a), Z = A >= 0 ? out.indexOf(z, A + a.length) : -1;
        if (A < 0 || Z < 0) continue;
        let before = out.slice(0, A), mid = out.slice(A + a.length, Z); const after = out.slice(Z + z.length);
        const es = mid.replace(/^[\s"“”«»'’.,;:¿?¡!()-]+|[\s"“”«»'’.,;:¿?¡!()-]+$/g, '').trim();
        if (!es) continue;
        // A veces Google repite la palabra anterior dentro de la marca («me ⟦me encontré⟧»).
        const lw = (before.match(/(\p{L}+)\s*$/u) || [])[1]; const fw = (es.match(/^\p{L}+/u) || [])[0];
        if (lw && fw && lw.toLowerCase() === fw.toLowerCase()) before = before.replace(/\p{L}+\s*$/u, '');
        const r = { es, before, mid, after, plain: (before + mid + after).replace(/\s{2,}/g, ' ').trim() };
        alignRes.set(key, r); return r;
      }
      alignRes.set(key, null); return null;
    })();
    pr.catch(() => alignP.delete(key));
    alignP.set(key, pr);
    return pr;
  }

  // Palabras clave de un párrafo: expresiones, falsos amigos, palabras con varios sentidos, arcaísmos y palabras poco frecuentes.
  function keywordsFor(i) {
    if (st.kw.has(i)) return st.kw.get(i);
    const b = st.book, p = b.pars[i], L = b.lang, t = p.text, en = L === 'en' && !!PRON;
    const stop = stopFor(L); const found = [];
    if (NOSPACE.test(L)) { st.kw.set(i, []); return []; }
    const free = (a, z) => !found.some((f) => a < f.end && z > f.start);
    const push = (start, end, kind, score, extra = {}) => { if (free(start, end)) found.push({ start, end, text: t.slice(start, end), kind, score, ...extra }); };
    if (L === 'en') for (const [forms, part, es] of D.frasales) {
      const re = new RegExp(`\\b(${forms.split(' ').join('|')})\\b((?:\\s+[\\p{L}'’-]+){0,2}?)\\s+(${part})\\b`, 'giu');
      for (const m of t.matchAll(re)) push(m.index, m.index + m[0].length, 'frasal', 10, { es });
    }
    for (const [re, es] of (D.modismos[L] || [])) for (const m of t.matchAll(new RegExp(`(?<![\\p{L}])${re}(?![\\p{L}])`, 'giu'))) push(m.index, m.index + m[0].length, 'modismo', 9, { es });
    const falsos = new Map((D.falsos[L] || []).map(([w, es, no]) => [w.toLowerCase(), { es, no }]));
    const names = new Set(st.index.names.map((n) => n.name.toLowerCase()));
    const starts = new Set(p.sents.map((s) => s.start + Math.max(0, s.text.search(/\p{L}/u))));
    const seen = new Set();
    for (const m of t.matchAll(/\p{L}[\p{L}\p{M}'’-]*\p{L}|\p{L}/gu)) {
      const w = m[0], lw = w.toLowerCase().replace(/’/g, "'"), a = m.index, z = a + w.length;
      if (lw.length < 3 || stop.has(lw) || seen.has(lw) || !free(a, z)) continue;
      seen.add(lw);
      // Nombres propios (mayúscula en mitad de la oración): se explican en «Uso y contexto».
      if (names.has(lw) || (/^\p{Lu}/u.test(w) && !starts.has(a) && p.type !== 'h')) continue;
      const lem = en ? PRON.lemmas(lw) : [lw];
      if (lem.some((x) => stop.has(x))) continue; // formas de palabras gramaticales: having → have
      const fk = lem.find((x) => falsos.has(x));
      if (fk) { push(a, z, 'falso', 11, falsos.get(fk)); continue; }
      if (en && lem.some((x) => SENTIDOS[x] || AMBIG[x])) { push(a, z, 'polisemia', 9); continue; }
      if (en && PRON.ARCAICAS.has(lw)) { push(a, z, 'arcaica', 8, { es: PRON.ARCAICAS.get(lw) }); continue; }
      if (en && lem.some((x) => PRON.COMMON.has(x))) continue;
      if (lw.length < (en ? 5 : 6)) continue;
      const fq = st.index.freq.get(lw) || 1;
      // Sin lista de palabras frecuentes (otros idiomas), las que se repiten mucho en el libro no son clave.
      if (!en && fq >= 6) continue;
      push(a, z, 'clave', Math.min(lw.length, 12) / 2 + (fq <= 2 ? 2 : 0) + (lw.includes('-') ? 1 : 0));
    }
    const out = found.sort((x, y) => y.score - x.score).slice(0, p.type === 'h' ? 3 : 6).sort((x, y) => x.start - y.start)
      .map((k) => { const s = p.sents.findIndex((x) => k.start >= x.start && k.start < x.start + x.text.length); return { ...k, s, ci: s >= 0 ? k.start - p.sents[s].start : -1 }; })
      .filter((k) => k.s >= 0 && k.ci + k.text.length <= p.sents[k.s].text.length);
    st.kw.set(i, out);
    return out;
  }
  const kwRanges = new Map();
  function paintKw(i) {
    if (!HL || !S.kw || kwRanges.has(i) || !st.book || !st.book.pars[i]) return;
    const u = unitEl(i); if (!u) return;
    const rs = [];
    for (const k of keywordsFor(i)) {
      const sp = u.querySelector(`.par .s[data-s="${k.s}"]`); const r = sp && rangeIn(sp, k.ci, k.ci + k.text.length);
      if (!r) continue;
      (k.kind === 'polisemia' || k.kind === 'falso' ? hl.kwWarn : hl.kw).add(r); rs.push(r);
    }
    kwRanges.set(i, rs);
  }
  function unpaintKw(i) { const rs = kwRanges.get(i); if (!rs) return; rs.forEach((r) => { hl.kw.delete(r); hl.kwWarn.delete(r); }); kwRanges.delete(i); }
  let kwIO = null;
  function observeKw() {
    if (kwIO) { kwIO.disconnect(); kwIO = null; }
    kwRanges.clear(); if (HL) { hl.kw.clear(); hl.kwWarn.clear(); }
    if (!HL || !S.kw || !st.book) return;
    const reader = $('#reader');
    kwIO = new IntersectionObserver((ents) => {
      for (const e of ents) { const i = +e.target.dataset.i; if (e.isIntersecting) paintKw(i); else unpaintKw(i); }
    }, { root: getComputedStyle(reader).overflowY === 'visible' ? null : reader, rootMargin: '400px 0px' });
    $$('#book .unit').forEach((u) => kwIO.observe(u));
  }
  function toggleKw() {
    S.kw = !S.kw; saveSettings(); applySettings();
    toast(S.kw ? 'Palabras clave subrayadas (K para quitarlas).' : 'Subrayado de palabras clave desactivado.');
    if (st.tab === 'word' && st.wordView === 'list' && !$('#tdlg').hidden) renderKwList(st.idx);
  }

  /* Sentido de una palabra polisémica según las palabras que la rodean */
  function senseByCues(lw, i, s, ci) {
    if (!PRON || st.book.lang !== 'en') return null;
    const key = PRON.lemmas(lw).find((x) => SENTIDOS[x]); if (!key) return null;
    const b = st.book, p = b.pars[i], sent = p.sents[s] ? p.sents[s].text : '';
    const toks = (t) => t.toLowerCase().replace(/’/g, "'").match(/[\p{L}']+/gu) || [];
    const before = toks(sent.slice(0, ci)), after = toks(sent.slice(ci)).slice(1);
    const near = new Set(toks(p.text)); const far = new Set([b.pars[i - 1], b.pars[i + 1]].filter(Boolean).flatMap((x) => toks(x.text)));
    const isStart = /^[\s“"«(]*$/.test(sent.slice(0, ci)) && /^[\p{L}']+\s*,/u.test(sent.slice(ci));
    const scored = SENTIDOS[key].map(([es, def, cues, roots]) => {
      let sc = 0; const hits = [];
      for (const c of cues.split(' ').filter(Boolean)) {
        if (c === '^') { if (isStart) { sc += 3; hits.push('al comienzo de la frase'); } continue; }
        if (c[0] === '+') { if (after.slice(0, 2).includes(c.slice(1))) { sc += 3; hits.push(`${lw} ${c.slice(1)}`); } continue; }
        if (c[0] === '-') { if (before[before.length - 1] === c.slice(1)) { sc += 3; hits.push(`${c.slice(1)} ${lw}`); } continue; }
        if (near.has(c)) { sc += 1; hits.push(c); } else if (far.has(c)) { sc += 0.5; hits.push(c); }
      }
      return { es, def, roots, sc, hits };
    }).sort((x, y) => y.sc - x.sc);
    const top = scored[0];
    const best = top && top.sc >= 1 && !(scored[1] && scored[1].sc === top.sc) ? top : null;
    return { key, best };
  }
  // Sentido que eligió la traducción automática (por las raíces que aparecen en la oración traducida).
  function senseInTr(key, sTr) {
    if (!sTr || !SENTIDOS[key]) return null; const f = fold(sTr);
    const hit = SENTIDOS[key].find((x) => x[3].split('|').some((r) => new RegExp(`(?<![a-zñ])${reEsc(r)}`).test(f)));
    return hit ? { es: hit[0], def: hit[1] } : null;
  }
  // Acepción del diccionario de Google que aparece en la traducción de la oración.
  // Primero busca la acepción exacta; después, su raíz, para reconocer verbos conjugados (considerar → considerando).
  // Como usedTerm, pero también devuelve la forma exacta que aparece en la traducción («pensar» → «pensó»).
  function usedForm(g, sTr) {
    const ftr = fold(sTr || ''); if (!ftr || !g || !g.dict) return null;
    const same = ftr.length === sTr.length; const terms = g.dict.flatMap((d) => (d.terms || []).slice(0, 8));
    const out = (x, m) => ({ term: x, form: same ? sTr.substr(m.index, m[0].length) : x });
    for (const x of terms) { const m = new RegExp(`(?<![a-zñ])${reEsc(fold(x))}`).exec(ftr); if (m) return out(x, m); }
    for (const x of terms) { const re = flexRe(fold(x)); const m = re && re.exec(ftr); if (m) return out(x, m); }
    return null;
  }
  function usedTerm(g, sTr) {
    const ftr = fold(sTr || ''); if (!ftr || !g || !g.dict) return '';
    const terms = g.dict.flatMap((d) => (d.terms || []).slice(0, 8));
    for (const x of terms) if (new RegExp(`(?<![a-zñ])${reEsc(fold(x))}`).test(ftr)) return x;
    for (const x of terms) {
      const re = flexRe(fold(x));
      if (re && re.test(ftr)) return x;
    }
    return '';
  }
  // Acepción del diccionario que corresponde a una traducción concreta («considerando» → «considerar»).
  function dictMatch(g, es) {
    if (!g || !g.dict || !es) return ''; const f = fold(es);
    const terms = g.dict.flatMap((d) => (d.terms || []).slice(0, 10));
    for (const x of terms) if (fold(x) === f) return x;
    for (const x of terms) { const re = flexRe(fold(x)); if (re && re.test(f)) return x; }
    return '';
  }
  const sameSense = (a, b) => { const fa = fold(a), fb = fold(b); if (!fa || !fb) return false; if (fa === fb || fa.includes(fb) || fb.includes(fa)) return true; const re = flexRe(fb); return !!(re && re.test(fa)); };
  // Patrón que acepta las formas flexionadas de una acepción en castellano:
  // verbos (pensar en → pensando en, asomarse → asomado), género y número (somnoliento → somnolienta).
  function flexRe(f) {
    const ws = f.split(/\s+/).filter(Boolean); if (!ws.length) return null;
    const w0 = ws[0]; let head;
    const v = w0.match(/^(.{3,}?)(?:ar|er|ir)(?:se|me|te|lo|la|le)?$/);
    if (v && w0.length >= 5) head = `${reEsc(v[1])}[a-zñ]{0,7}`;
    else if (/^.{4,}[aeo]s?$/.test(w0)) head = `${reEsc(w0.replace(/[aeo]s?$/, ''))}[aeo]s?`;
    else if (ws.length > 1) head = reEsc(w0);
    else return null;
    const ART = { de: 'del?', a: 'al?', el: '(?:el|la|los|las)', la: '(?:el|la|los|las)', los: '(?:el|la|los|las)', las: '(?:el|la|los|las)' };
    const tail = ws.slice(1).map((w) => ART[w] || reEsc(w)).join('\\s+');
    return new RegExp(`(?<![a-zñ])${head}${tail ? `\\s+${tail}` : ''}(?![a-zñ])`);
  }
  // Lesk simplificado: la definición que comparte más palabras con el pasaje.
  function lesk(R) {
    const defs = [];
    if (R.g && R.g.definitions) for (const d of R.g.definitions) for (const e of (d.entry || [])) defs.push({ gloss: e.gloss, ex: e.example || '' });
    const d0 = R.prs && R.prs[0] && R.prs[0].d;
    if (d0) for (const m of d0.meanings || []) for (const d of m.defs) defs.push({ gloss: d.gloss, ex: d.example || '' });
    if (defs.length < 2 || !R.p) return null;
    const stop = stopFor('en'); const stem = (w) => w.toLowerCase().slice(0, 5);
    const bag = (t) => new Set(words(t).filter((w) => w.length > 2 && !stop.has(w.toLowerCase())).map(stem));
    const b = st.book; const ctx = bag([b.pars[R.p.i - 1], R.p, b.pars[R.p.i + 1]].filter(Boolean).map((x) => x.text).join(' '));
    const self = stem(R.sel); let best = null;
    for (const d of defs) { let sc = 0; for (const w of bag(d.gloss + ' ' + d.ex)) if (w !== self && ctx.has(w)) sc++; if (!best || sc > best.sc) best = { ...d, sc }; }
    return best && best.sc >= 2 ? best : null;
  }
  const mainOf = (R) => (R.ia && R.ia.traduccion ? String(R.ia.traduccion) : R.g ? (R.g.sentences || []).map((x) => x.trans || '').join('').trim() : '');
  // Significado literal y sentido en el pasaje, con la razón de cada uno.
  function meanings(R) {
    const main = mainOf(R); const multi = words(R.sel).length > 1;
    let lit = '', litWhy = '', here = '', why = '', warn = '', fallback = false;
    const d0 = R.g && R.g.dict && R.g.dict[0];
    const gMain = R.g ? (R.g.sentences || []).map((x) => x.trans || '').join('').trim() : '';
    if (multi && R.lit) { lit = R.lit; litWhy = 'Palabra por palabra: así se leería sin conocer la expresión.'; }
    else if (!multi && gMain) {
      lit = gMain; const alt = d0 && d0.terms ? d0.terms.filter((x) => fold(x) !== fold(gMain)).slice(0, 3) : [];
      litWhy = `Traducción directa de la palabra sola, sin contexto.${alt.length ? ` El diccionario también da: ${alt.join(', ')}.` : ''}`;
      const lmTr = R.gl && R.lemma ? (R.gl.sentences || []).map((x) => x.trans || '').join('').trim() : '';
      if (lmTr && fold(lmTr) !== fold(gMain)) litWhy += ` Es una forma de «${R.lemma}» (${lmTr}).`;
    } else if (!multi && d0 && d0.terms && d0.terms.length) { lit = d0.terms[0]; litWhy = `Primera acepción del diccionario (${POS[d0.pos] || d0.pos}).`; }
    else if (R.ia && R.ia.literal) { lit = String(R.ia.literal); litWhy = 'Según el modelo de IA.'; }
    if (R.ia && (R.ia.traduccion || R.ia.sentido_aqui)) { here = String(R.ia.traduccion || ''); why = String(R.ia.sentido_aqui || 'Según el modelo de IA, con la oración como contexto.'); }
    else if (R.kes && KW_WHY[R.kind]) { here = R.kes; why = KW_WHY[R.kind](R); }
    else {
      const cs = R.ctx && !multi ? senseByCues(R.sel.toLowerCase(), R.p.i, R.ctx.k, R.ctx.at - R.ctx.s.start) : null;
      const inTr = cs ? senseInTr(cs.key, R.sTr) : null;
      if (cs && cs.best) {
        here = cs.best.es; why = `${cap(cs.best.def)}: lo indican ${cs.best.hits.slice(0, 4).map((h) => `«${h}»`).join(', ')} en el pasaje.`;
        if (inTr && inTr.es !== cs.best.es) warn = `La traducción automática usó «${inTr.es}», que corresponde a otro sentido de la palabra (${inTr.def}). Si no encaja, fija «${cs.best.es}» en el glosario.`;
        else if (!inTr && R.al && !sameSense(R.al.es, cs.best.es)) warn = `La traducción automática la tradujo aquí como «${R.al.es}». Si no encaja, fija «${cs.best.es}» en el glosario.`;
      } else if (inTr) { here = inTr.es; why = `${cap(inTr.def)}: es el sentido que usa la traducción de la oración.`; }
      else if (R.al && !(st.tr.has(R.p.i) && (usedTerm(R.g, R.sTr) || usedTerm(R.gl, R.sTr)))) {
        // Sin una acepción del diccionario en la traducción visible: la traducción de la palabra dentro de su oración.
        here = R.al.es;
        const dt = dictMatch(R.g, R.al.es) || dictMatch(R.gl, R.al.es);
        why = `Así se traduce dentro de esta oración.${dt && fold(dt) !== fold(R.al.es) ? ` Corresponde a la acepción «${dt}» del diccionario.` : ''}`;
      } else {
        const t1 = usedTerm(R.g, R.sTr); const t2 = t1 ? '' : usedTerm(R.gl, R.sTr);
        if (t1 || t2) { here = t1 || t2; why = `Es la acepción del diccionario${t2 ? ` (de «${R.lemma}», su forma base)` : ''} que usa la traducción de la oración.${R.al && !sameSense(R.al.es, here) ? ` Traducida sola, la oración la vierte como «${R.al.es}».` : ''}`; }
        else if (R.lesk && R.lesk.es) { here = R.lesk.es; why = `Es la definición que mejor encaja con las palabras del pasaje: «${R.lesk.gloss}».`; }
        else { fallback = true; if (main) { here = main; why = R.done ? 'Traducción más habitual: el pasaje no da pistas para preferir otro sentido.' : ''; } }
      }
    }
    if (!R.done && !why) why = 'Buscando…';
    if (!R.done && !litWhy) litWhy = 'Buscando…';
    if (R.done && !lit && !S.dict) litWhy = 'Activa los diccionarios en línea en Ajustes para verlo.';
    return { lit, litWhy, here, why, warn, fallback };
  }

  /* Pronunciación */
  function firstIpa(d) { return d && d.ipas.length ? (d.ipas.find((x) => x.ipa.startsWith('/')) || d.ipas[0]).ipa : ''; }
  // Transcripción de la forma que aparece en el texto (si el diccionario solo tiene la forma base, deduce la terminación).
  function formIpa(w, d) {
    const ipa = firstIpa(d); if (!ipa) return null;
    const infl = d.base && d.base !== w.toLowerCase();
    let inf = infl && st.book.lang === 'en' ? PRON.inflexion(w, d.base, ipa) : null;
    // Francés: la -s o -x del plural no suena (singuliers = singulier), salvo en el enlace con la vocal siguiente.
    if (infl && !inf && st.book.lang === 'fr' && [d.base + 's', d.base + 'x'].includes(w.toLowerCase())) inf = { ipa, es: 'La -s o -x final del plural no se pronuncia (solo suena como «z» si la palabra siguiente empieza por vocal).' };
    // Apostrofada (l’attention): la transcripción es la de la palabra sin el artículo.
    if (infl && !inf && /['’]/.test(w) && w.toLowerCase().endsWith(d.base)) inf = { ipa, es: `La parte apostrofada («${w.slice(0, w.length - d.base.length)}») se une a la palabra al pronunciarla.` };
    return { ipa: inf ? inf.ipa : ipa, note: inf ? inf.es : '', exact: !infl || !!inf, base: infl ? d.base : '' };
  }
  // Resumen para la lista y la tarjeta: AFI, pronunciación figurada y, en escrituras no latinas, la transliteración.
  function pronSummary(prs, g, word) {
    const tr = word && nonLatin(word) ? translitOf(g) : '';
    const parts = PRON && prs ? prs.map(({ w, d }) => (d ? formIpa(w, d) : null)) : [];
    if (!parts.some(Boolean)) return tr ? { ipa: '', fig: null, tr } : null;
    const ipa = parts.map((x, n) => (x ? x.ipa + (x.exact ? '' : ` (${x.base})`) : prs[n].w)).join(' ');
    const fig = parts.every((x) => x && x.exact) ? PRON.figurada(parts.map((x) => PRON.clean(x.ipa)).join(' '), st.book.lang) : null;
    return { ipa, fig, tr };
  }
  const prLine = (pl) => `${pl.ipa ? `<span class="ipa">${esc(pl.ipa)}</span>` : ''}${pl.fig ? `<span class="fig-t">${pl.fig.html}</span>` : ''}${pl.tr ? `<span class="fig-t" title="Transliteración">${esc(pl.tr)}</span>` : ''}`;
  // Guía del AFI: la del inglés y, para otros idiomas, la de sus sonidos principales.
  const AFI_CORE = { v: 'iː ɪ i e æ ʌ ɑː ɒ ɔː ʊ uː ə ɜː ɝ ɚ', d: 'eɪ aɪ ɔɪ aʊ əʊ oʊ ɪə eə ʊə', c: 'p b t d k ɡ f v θ ð s z ʃ ʒ h tʃ dʒ m n ŋ l ɹ j w ɾ ʔ' };
  const AFI_GRUPOS = [['v', 'Vocales'], ['n', 'Vocales nasales'], ['d', 'Diptongos'], ['s', 'Semivocales'], ['c', 'Consonantes']];
  const afiHtml = new Map();
  function afiGuide(L) {
    if (!PRON) return '';
    if (afiHtml.has(L)) return afiHtml.get(L);
    const en = L === 'en'; const G = en ? AFI_CORE : PRON.GUIA[L];
    if (!G) { afiHtml.set(L, ''); return ''; }
    const ejOf = (x) => (typeof x.ej === 'string' ? (en ? x.ej : '') : (x.ej && x.ej[L]) || '');
    const li = (x) => { const ej = ejOf(x); return `<li><b class="ipa">${esc(x.s)}</b><span>${esc(x.es)}${ej ? ` <i>${esc(ej)}</i>` : ''}</span></li>`; };
    const grp = (k, title) => (G[k] ? `<h6>${title}</h6><ul class="afi-list">${G[k].split(' ').map((s) => PRON.sonido(s, L)).filter(Boolean).map(li).join('')}</ul>` : '');
    const html = `${AFI_GRUPOS.map(([k, t]) => grp(k, t)).join('')}<h6>Signos</h6><ul class="afi-list">${PRON.SIGNOS.map(li).join('')}</ul>
      <p class="source-note">${en ? 'EE. UU. y el Reino Unido difieren sobre todo en la r final (car: /kɑɹ/ frente a /kɑː/) y en la o de «hot» (/hɑt/ frente a /hɒt/).' : esc(G.nota || '')}</p>`;
    afiHtml.set(L, html); return html;
  }
  const wbox = (icon, label, html, cls = '') => `<div class="ctx-item ${cls}" style="margin-top:10px"><div class="ctx-label"><i class="ph ph-${icon}"></i>${label}</div>${html}</div>`;
  function pronBox(R) {
    if (!PRON) return '';
    const L = st.book.lang; const lname = langName(L).toLowerCase();
    if (!S.dict) return wbox('speaker-high', 'Pronunciación', '<p>Escucha la voz sintética con «Original» y «Lento». Para ver la transcripción fonética, activa los diccionarios en línea en Ajustes.</p>', 'pron');
    const tr = nonLatin(R.sel) ? translitOf(R.g) : '';
    const trHtml = tr ? `<div class="fig">Transliteración: <span class="fig-t">${esc(tr)}</span><small>Cómo se escribe con letras latinas; orienta, pero no siempre refleja la pronunciación exacta.</small></div>` : '';
    if (!R.prs) return wbox('speaker-high', 'Pronunciación', `${trHtml}<div class="skel" style="width:55%"></div>`, 'pron');
    const rows = R.prs.map(({ w, d, err }) => {
      if (err) return `<div class="pr-row"><span class="pr-w" lang="${esc(L)}">${esc(w)}</span><small class="muted">No se pudo consultar el diccionario (${esc(err)}).</small></div>`;
      if (!d) return `<div class="pr-row"><span class="pr-w" lang="${esc(L)}">${esc(w)}</span><small class="muted">Sin transcripción en el diccionario: escucha la voz sintética con «Original» y «Lento».</small></div>`;
      const fi = formIpa(w, d);
      const ipas = d.ipas.slice(0, 3).map((x) => `<span class="ipa">${esc(x.ipa)}</span>${x.reg ? `<small class="pr-reg">${esc(x.reg)}</small>` : ''}`).join(' ');
      const audOf = fi && fi.base && !d.formAudio ? fi.base : w;
      const auds = d.audios.slice(0, 2).map((a) => `<button class="btn btn-sm btn-quiet" type="button" data-audio="${esc(a.url)}" title="Audio grabado de «${esc(audOf)}»"><i class="ph ph-play"></i>${esc(a.reg || 'Audio')}</button>`).join('');
      const f = fi && fi.exact ? PRON.figurada(fi.ipa, L) : null;
      const fuerza = f && f.n > 1 && f.stress >= 0 ? ` · fuerza en la ${f.fijo === 'last' ? `última (en ${lname} siempre va al final)` : ORD[f.stress] || (f.stress + 1) + '.ª'}` : '';
      return `<div class="pr-row"><span class="pr-w" lang="${esc(L)}">${esc(w)}</span>${fi && fi.base ? `<small class="muted">forma de <b>${esc(fi.base)}</b>:</small>` : ''}${ipas || (d.audios.length ? '<small class="muted">Sin transcripción fonética; escucha el audio grabado.</small>' : '')}${fi && fi.base && fi.exact ? `<span class="muted">→</span><span class="ipa">${esc(fi.ipa)}</span>` : ''}${auds}</div>
        ${f ? `<div class="fig">Pronunciación figurada: <span class="fig-t">${f.html}</span><small>${f.n} sílaba${f.n > 1 ? 's' : ''}${fuerza}</small></div>` : ''}
        ${fi && fi.note ? `<p class="source-note">${esc(fi.note)}</p>` : ''}${fi && fi.base && !fi.exact ? `<p class="source-note">El diccionario solo da la transcripción de «${esc(fi.base)}»; la terminación de «${esc(w)}» puede sonar distinta.</p>` : ''}`;
    }).join('');
    const snd = [];
    for (const { w, d } of R.prs) { const fi = d && formIpa(w, d); if (fi) for (const x of PRON.sonidos(fi.ipa, L)) if (!snd.includes(x)) snd.push(x); }
    const ejOf = (x) => (typeof x.ej === 'string' ? (L === 'en' ? x.ej : '') : (x.ej && x.ej[L]) || '');
    const sndHtml = snd.length ? `<h6 class="pr-h">Sonidos, uno por uno</h6><ul class="snd">${snd.map((x) => {
      const ejT = ejOf(x); const ej = ejT ? ejT.split(' ')[0].replace(/,$/, '') : '';
      return `<li><b class="ipa">${esc(x.s)}</b><span><b>${esc(x.c)}</b> · ${esc(x.es)}${ejT && L !== 'en' ? ` <i class="muted">Ej.: ${esc(ejT)}</i>` : ''}</span>${ej ? `<button type="button" class="btn btn-quiet btn-icon btn-sm" data-say-word="${esc(ej)}" data-say-ipa="${esc((ejT.match(/\/[^/]+\//) || [''])[0])}" aria-label="Escuchar el ejemplo «${esc(ej)}»" title="Ejemplo: ${esc(ejT)}"><i class="ph ph-speaker-simple-low"></i></button>` : ''}</li>`;
    }).join('')}</ul>` : '';
    const src = [...new Set(R.prs.map((x) => x.d && x.d.src).filter(Boolean))];
    const guide = afiGuide(L);
    const het = R.ctx && L === 'en' && words(R.sel).length === 1 ? PRON.pronContexto(R.sel, R.ctx.s.text, R.ctx.at - R.ctx.s.start, R.p.text) : null;
    const hetHtml = het && het.ipa ? `<div class="fig">En este pasaje (${esc(het.fn)}, «${esc(het.es)}»): <span class="ipa">${esc(het.ipa)}</span>${het.fig ? ` <span class="fig-t">${het.fig.html}</span>` : ''}<small>${esc(cap(het.why))}.${het.alt ? ` Como ${esc(het.alt.fn)} («${esc(het.alt.es)}») se diría ${esc(het.alt.ipa)}${het.figAlt ? ` (${esc(het.figAlt.text)})` : ''}.` : ''}</small></div>` : het && het.note ? `<p class="source-note">${esc(het.note)}</p>` : '';
    return wbox('speaker-high', 'Pronunciación', `${trHtml}${hetHtml}${rows}${sndHtml}${guide ? `<details class="afi"><summary>Guía del alfabeto fonético (AFI) del ${esc(lname)} para hispanohablantes</summary>${guide}</details>` : ''}
      <p class="source-note">${src.length ? `Transcripción y audio: ${src.join(' y ')} (datos de Wiktionary, CC BY-SA). ` : ''}La pronunciación figurada es una aproximación con letras del castellano; la sílaba en mayúsculas lleva la fuerza. Escucha el audio para el sonido real.</p>`, 'pron');
  }

  /* Datos rápidos de una palabra (para la lista de claves y la tarjeta al señalar) */
  const info = new Map();
  const infoKey = (text) => `${st.book.lang}|${text.toLowerCase()}`;
  function fetchInfo(text) {
    const key = infoKey(text); let e = info.get(key);
    if (e && e.done) return Promise.resolve(e);
    if (e && e.busy) return e.busy;
    e = {}; info.set(key, e);
    const L = st.book.lang, sl = srcCode(); const ws = words(text); const multi = ws.length > 1;
    e.busy = (async () => {
      const jobs = [];
      if (S.dict) {
        jobs.push((multi ? gtxC(ws.join(' | '), sl, '&dt=rm') : gtxC(text, sl, '&dt=bd&dt=rm')).then((j) => { e.g = j; }).catch(() => {}));
        if (PRON && ws.length <= 4) jobs.push(Promise.all(ws.map((x) => PRON.pron(x, L).then((d) => ({ w: x, d }), (er) => ({ w: x, err: er.message })))).then((r) => { e.prs = r; }));
        if (PRON && !multi && L === 'en') jobs.push(PRON.lemma(text).then((lm) => (lm ? gtxC(lm, sl, '&dt=bd').then((j) => { e.gl = j; }) : null)).catch(() => {}));
      }
      await Promise.all(jobs);
      e.done = true; e.busy = null; return e;
    })();
    return e.busy;
  }
  // Literal y sentido en el pasaje para la lista y la tarjeta. wait: aún falta algún dato.
  function quickSense(k, i, e) {
    const multi = words(k.text).length > 1; let lit = '', here = '', warn = '', why = '', weak = false;
    const ak = k.s != null && k.ci != null ? alignKey(i, k.s, k.ci, k.text.length) : '';
    const al = ak ? alignRes.get(ak) : null; const alWait = S.dict && !!ak && !(k.es && KW_WHY[k.kind]) && !alignRes.has(ak);
    if (e && e.g) {
      const tr = (e.g.sentences || []).map((x) => x.trans || '').join('').trim();
      lit = multi ? tr.split(/\s*\|\s*/).filter(Boolean).join(' ') : (tr || (e.g.dict && e.g.dict[0] && (e.g.dict[0].terms || [])[0]) || '');
    }
    if (k.es && KW_WHY[k.kind]) { here = k.es; why = KW_WHY[k.kind]({ kno: k.no }); }
    else {
      const sTr = trSent(i, k.s) || (al ? al.plain : '');
      const cs = multi ? null : senseByCues(k.text.toLowerCase(), i, k.s, k.ci); const inTr = cs ? senseInTr(cs.key, sTr) : null;
      if (cs && cs.best) {
        here = cs.best.es; why = `${cap(cs.best.def)}: lo indican ${cs.best.hits.slice(0, 3).map((h) => `«${h}»`).join(', ')} en el pasaje.`;
        if (inTr && inTr.es !== cs.best.es) warn = `La traducción automática usó «${inTr.es}», que es otro sentido.`;
        else if (!inTr && al && !sameSense(al.es, cs.best.es)) warn = `La traducción automática la tradujo como «${al.es}».`;
      } else if (inTr) { here = inTr.es; why = `${cap(inTr.def)}: es el sentido que usa la traducción de la oración.`; }
      else {
        // Primero la acepción que usa la traducción visible del párrafo; si no aparece, la traducción alineada.
        const vis = e && !multi && trSent(i, k.s) ? usedForm(e.g, sTr) || usedForm(e.gl, sTr) : null;
        if (vis) { here = vis.form; why = fold(vis.form) !== fold(vis.term) ? `Así aparece en la traducción del párrafo; es la acepción «${vis.term}» del diccionario.` : 'Es la acepción del diccionario que usa la traducción del párrafo.'; }
        else if (al) { here = al.es; why = 'Así se traduce la palabra dentro de esta oración.'; }
        else if (e && !multi && !alWait) { here = usedTerm(e.g, sTr) || usedTerm(e.gl, sTr); if (here) why = 'Es la acepción del diccionario que usa la traducción de la oración.'; }
      }
      // Sin pistas en el pasaje: el sentido más habitual, como en la explicación completa.
      if (!here && e && e.done && !alWait && lit) { here = lit; weak = true; why = 'Es la traducción más habitual: el pasaje no da pistas para preferir otro sentido.'; }
    }
    return { lit, here, warn, why, weak, wait: alWait || (S.dict && (!e || !e.done)) };
  }

  /* Pestaña «Palabras»: lista de palabras clave del párrafo */
  const renderKwListSoon = debounce((i) => { if (st.wordView === 'list' && st.tab === 'word' && st.kwPar === i && !$('#tdlg').hidden) renderKwList(i); }, 120);
  function renderKwList(i) {
    const panel = $('#tp-word'); const b = st.book; if (!b || !b.pars[i]) return;
    st.wordView = 'list'; st.kwPar = i; panel._R = null; st.lookTok++;
    const kws = keywordsFor(i);
    const hint = 'Señala cualquier palabra con el ratón, selecciónala o haz doble clic sobre ella para explicarla.';
    if (!kws.length) { panel.innerHTML = `<div class="empty"><i class="ph ph-cursor-text"></i>${NOSPACE.test(b.lang) ? 'En este idioma no se subrayan palabras clave.' : 'Este párrafo no tiene palabras clave marcadas.'} ${hint}</div>`; return; }
    const rows = kws.map((k, n) => {
      const e = info.get(infoKey(k.text)); const q = quickSense(k, i, e); const pl = e ? pronSummary(e.prs, e.g, k.text) : null;
      const wait = S.dict && (!e || !e.done);
      return `<li class="kw-row">
        <div class="kw-top"><button type="button" class="kw-w" data-kw="${n}" lang="${esc(b.lang)}" title="Ver la explicación completa">${esc(k.text)}</button><span class="chip ${KW_CLS[k.kind]}">${esc(KW_KIND[k.kind])}</span>
          <span class="kw-pr">${pl ? prLine(pl) : wait ? '<span class="skel skel-in"></span>' : ''}</span></div>
        <div class="kw-m"><span><small>Literal</small><em>${esc(q.lit || (wait ? '…' : '—'))}</em></span><span><small>En este pasaje</small><em class="es">${esc(q.here || (q.wait ? '…' : '—'))}</em></span></div>
        ${q.warn ? `<small class="warn">${esc(q.warn)}</small>` : ''}</li>`;
    }).join('');
    panel.innerHTML = `<div class="kw-head"><h5>Palabras clave · párrafo ${i + 1}</h5><button type="button" class="link-btn" data-kw-toggle>${S.kw ? 'Quitar el subrayado' : 'Subrayarlas en el libro'}</button></div>
      <ul class="kw-list">${rows}</ul>
      <p class="source-note">Subrayado punteado: palabra clave o expresión. Ondulado: falso amigo o palabra con varios sentidos. ${hint}</p>`;
    if (!S.dict) return;
    // Datos de cada palabra y su traducción dentro de la oración, uno tras otro para no saturar el servicio.
    const miss = kws.filter((k) => { const e = info.get(infoKey(k.text)); return !e || (!e.done && !e.busy); });
    const missA = kws.filter((k) => !(k.es && KW_WHY[k.kind]) && !alignP.has(alignKey(i, k.s, k.ci, k.text.length)));
    if (miss.length || missA.length) (async () => {
      for (const k of kws) {
        if (miss.includes(k)) await fetchInfo(k.text);
        if (missA.includes(k)) await alignWord(i, k.s, k.ci, k.text.length).catch(() => null);
        renderKwListSoon(i);
      }
    })();
  }

  /* Palabra señalada con el ratón */
  function caretAt(x, y) {
    if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(x, y); return c ? { node: c.offsetNode, off: c.offset } : null; }
    if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); return r ? { node: r.startContainer, off: r.startOffset } : null; }
    return null;
  }
  const WCH = /[\p{L}\p{M}'’-]/u;
  function wordAt(x, y) {
    const c = caretAt(x, y); if (!c || !c.node || c.node.nodeType !== 3 || !c.node.parentElement) return null;
    const sp = c.node.parentElement.closest('.s'); if (!sp || !sp.closest('#book .par')) return null;
    const u = sp.closest('.unit'); const i = +u.dataset.i, s = +sp.dataset.s;
    const p = st.book.pars[i]; const t = p && p.sents[s] && p.sents[s].text; if (!t) return null;
    const off = offsetIn(sp, c.node, c.off); if (off < 0) return null;
    let a = off, z = off;
    const sg = NOSPACE.test(st.book.lang) ? segFor(st.book.lang) : null;
    if (sg) { for (const x of sg.segment(t)) if (x.isWordLike && off >= x.index && off < x.index + x.segment.length) { a = x.index; z = a + x.segment.length; break; } }
    else {
      while (a > 0 && WCH.test(t[a - 1])) a--;
      while (z < t.length && WCH.test(t[z])) z++;
    }
    while (a < z && /['’-]/.test(t[a])) a++;
    while (z > a && /['’-]/.test(t[z - 1])) z--;
    if (z <= a || !/\p{L}/u.test(t.slice(a, z))) return null;
    // Si la palabra forma parte de una expresión clave (verbo frasal, modismo), se toma la expresión entera.
    const k = keywordsFor(i).find((x) => x.s === s && a >= x.ci && z <= x.ci + x.text.length) || null;
    if (k) { a = k.ci; z = k.ci + k.text.length; }
    const r = rangeIn(sp, a, z); if (!r) return null;
    if (![...r.getClientRects()].some((q) => x >= q.left - 2 && x <= q.right + 2 && y >= q.top - 2 && y <= q.bottom + 2)) return null;
    return { i, s, ci: a, text: t.slice(a, z), k, range: r, key: `${i}:${s}:${a}:${z}` };
  }
  /* Cuadro emergente junto a la palabra: sentido en el pasaje, literal y pronunciación según el contexto */
  let hov = null, hovT = 0, hovRaf = 0, hovPt = null;
  let pop = null, popHideT = 0, popIn = false;
  function hoverOff() {
    clearTimeout(hovT); hov = null;
    if (HL) { hl.hover.clear(); if (pop && pop.w.range) hl.hover.add(pop.w.range); }
    if (pop && !pop.pin) schedulePopHide();
  }
  function onHover(e) {
    if (S.hover === 'off' || !st.book || e.pointerType !== 'mouse' || e.buttons) { if (hov) hoverOff(); return; }
    hovPt = [e.clientX, e.clientY];
    if (hovRaf) return;
    hovRaf = requestAnimationFrame(() => {
      hovRaf = 0; const w = wordAt(hovPt[0], hovPt[1]);
      if (!w) { if (hov) hoverOff(); return; }
      if (hov && hov.key === w.key) return;
      clearTimeout(hovT); hov = w; clearTimeout(popHideT);
      if (HL) { hl.hover.clear(); hl.hover.add(w.range); }
      if (pop && pop.w.key === w.key) return;
      hovT = setTimeout(() => { if (hov === w) explainHover(w); }, 380);
    });
  }
  function explainHover(w) {
    const sel = getSelection(); if (sel && !sel.isCollapsed && sel.toString().trim()) return;
    const d = $('#tdlg'); const ae = document.activeElement;
    const typing = ae && d.contains(ae) && /^(input|textarea|select)$/i.test(ae.tagName);
    if (S.hover === 'dlg' && !st.playing && !typing && !d.classList.contains('is-min')) lookup(w.text, w.i, { via: 'hover', s: w.s, ci: w.ci, k: w.k });
    else showPop(w);
  }
  // Voz nativa del idioma del libro, si el sistema la tiene (en Windows a menudo solo hay voces en castellano).
  const nativeVoice = (L) => { const v = pickVoice(L); return v && v.lang.toLowerCase().replace('_', '-').startsWith(ttsLang(L).split('-')[0].toLowerCase()) ? v : null; };
  const warnedFig = new Set();
  // Pronuncia una palabra sin deletrearla: audio grabado del diccionario, voz nativa o, si no hay ninguna,
  // la pronunciación figurada leída por la voz en castellano.
  function sayWord(text, { slow = false, audios = [], fig = null } = {}) {
    stopReading(); const L = st.book.lang; const v = nativeVoice(L); const rec = audios && audios[0] && audios[0].url;
    if (rec) { playAudio(rec, slow ? 0.7 : 1); return; }
    if (v) { speak(text, { lang: ttsLang(L), voice: v, gen: st.gen, rate: slow ? Math.min(0.6, S.rate) : 0 }); return; }
    if (fig && fig.voz) {
      speak(fig.voz, { lang: 'es-ES', voice: pickVoiceEs(), gen: st.gen, rate: slow ? 0.6 : 0.85 });
      if (!warnedFig.has(L)) { warnedFig.add(L); toast(`Este navegador no tiene voz en ${langName(L).toLowerCase()}: oyes la pronunciación figurada («${fig.voz}») con la voz en castellano. Es una aproximación; el audio grabado, cuando lo hay, es la referencia.`, 9000); }
      return;
    }
    toast(`Este navegador no tiene voz en ${langName(L).toLowerCase()} y el diccionario no trae audio de esta palabra.`);
  }
  // Datos de pronunciación de una palabra en su oración: AFI, figurada, audio y la lectura que pide el contexto.
  function pronData(text, e, i, s, ci) {
    const L = st.book.lang; const single = words(text).length === 1;
    const p = st.book.pars[i]; const sent = p && p.sents[s] ? p.sents[s].text : '';
    const het = PRON && L === 'en' && single && sent ? PRON.pronContexto(text, sent, ci, p.text) : null;
    const pl = e ? pronSummary(e.prs, e.g, text) : null;
    const d = single && e && e.prs && e.prs[0] ? e.prs[0].d : null; const fi = d ? formIpa(text, d) : null;
    let ipa = pl ? pl.ipa : '', fig = pl ? pl.fig : null;
    if (het && het.ipa) { ipa = het.ipa; fig = het.fig; }
    // Si la palabra cambia de pronunciación según el sentido, el audio grabado podría ser la otra lectura.
    const audios = het && het.alt ? [] : d ? d.audios : [];
    return { het, ipa, fig, tr: pl ? pl.tr : '', audios, base: fi && fi.base && !fi.exact ? fi.base : '', note: fi && fi.note };
  }
  const EASY = { en: new Set('b d ɡ g m n l f s w j'.split(' ')), x: new Set('p b t d k ɡ g f m n l s i u a e o j w ɲ tʃ x r ɾ'.split(' ')) };
  function hardSounds(ipa, L, max = 3) {
    if (!PRON || !ipa) return [];
    const easy = L === 'en' ? EASY.en : EASY.x;
    return PRON.sonidos(ipa, L).filter((x) => x && x.t && !PRON.SIGNOS.includes(x) && !easy.has(x.s)).slice(0, max);
  }
  // Fragmento de la oración alrededor de la palabra, con la palabra marcada.
  function snippet(t, a, len, max = 120) {
    let s0 = 0, s1 = t.length;
    if (t.length > max) {
      s0 = Math.max(0, a - Math.floor((max - len) / 2)); s1 = Math.min(t.length, s0 + max); s0 = Math.max(0, s1 - max);
      // Cortes en un espacio, no a mitad de palabra.
      if (s0 > 0) { const sp = t.indexOf(' ', s0); if (sp >= 0 && sp < a) s0 = sp + 1; }
      if (s1 < t.length) { const sp = t.lastIndexOf(' ', s1); if (sp > a + len) s1 = sp; }
    }
    const pre = (s0 > 0 ? '…' : '') + t.slice(s0, a), post = t.slice(a + len, s1) + (s1 < t.length ? '…' : '');
    return `${esc(pre)}<mark>${esc(t.slice(a, a + len))}</mark>${esc(post)}`;
  }
  function popHtml(w) {
    const b = st.book, L = b.lang; const e = info.get(infoKey(w.text));
    const k = w.k || { text: w.text, kind: '', s: w.s, ci: w.ci };
    const q = quickSense(k, w.i, e); const wait = S.dict && (!e || !e.done);
    const sent = b.pars[w.i].sents[w.s].text;
    const al = alignRes.get(alignKey(w.i, w.s, w.ci, w.text.length));
    // La oración traducida con la palabra marcada: la traducción visible del párrafo si la contiene;
    // si no, la traducción de la oración con la palabra alineada; si no, el tramo que le corresponde.
    let esLine = '';
    const tv = trSent(w.i, w.s); const fv = fold(tv);
    const at = tv && q.here && fv.length === tv.length ? fv.indexOf(fold(q.here)) : -1;
    if (at >= 0) esLine = snippet(tv, at, q.here.length);
    else if (al) { const t = al.before + al.mid + al.after; const a = al.before.length; esLine = snippet(t, a + (al.mid.length - al.mid.trimStart().length), al.mid.trim().length); }
    else if (tv) {
      const c0 = Math.round((w.ci / Math.max(1, sent.length)) * tv.length); let s0 = Math.max(0, c0 - 60), s1 = Math.min(tv.length, s0 + 120);
      if (s0 > 0) { const k2 = tv.indexOf(' ', s0); if (k2 >= 0) s0 = k2 + 1; }
      if (s1 < tv.length) { const k2 = tv.lastIndexOf(' ', s1); if (k2 > s0) s1 = k2; }
      esLine = esc((s0 ? '…' : '') + tv.slice(s0, s1) + (s1 < tv.length ? '…' : ''));
    }
    const pd = pronData(w.text, e, w.i, w.s, w.ci);
    if (pd.het && pd.het.es && pd.het.alt && (q.weak || !q.here) && !q.wait) { q.here = pd.het.es.split(/[;,]\s*/)[0]; q.why = `Por su función en la oración (${pd.het.fn}): ${pd.het.why}.`; }
    const fig = pd.fig; const lname = langName(L).toLowerCase();
    const fuerza = fig && fig.n > 1 && fig.stress >= 0 ? `${fig.n} sílabas · fuerza en la ${fig.fijo === 'last' ? `última (en ${lname} va al final)` : ORD[fig.stress] || fig.stress + 1 + '.ª'}` : fig ? '1 sílaba' : '';
    const snd = hardSounds(pd.ipa, L);
    const v = nativeVoice(L);
    const src = pd.audios.length ? 'audio grabado del diccionario' : v ? `voz del sistema en ${lname}` : fig ? `voz en castellano leyendo «${fig.voz}» (no hay voz en ${lname})` : `no hay voz en ${lname}`;
    const het = pd.het;
    const hetHtml = het ? `<p class="wp-het"><i class="ph ph-arrows-left-right"></i><span>${het.alt
      ? `Aquí es <b>${esc(het.fn)}</b> («${esc(het.es)}»): ${esc(het.why)}. Como ${esc(het.alt.fn)} («${esc(het.alt.es)}») se diría <span class="ipa">${esc(het.alt.ipa)}</span>${het.figAlt ? ` <span class="fig-t">${het.figAlt.html}</span>` : ''}.${het.figAlt && fig && het.figAlt.text === fig.text ? ' La diferencia está en la última consonante: /z/ suena con zumbido; /s/, sin él.' : ''}`
      : het.note ? esc(het.note) : `${esc(cap(het.why))}.`}</span></p>` : '';
    const prMain = pd.ipa || pd.tr || fig
      ? `<div class="wp-pr-main">${pd.ipa ? `<span class="ipa">${esc(pd.ipa)}</span>` : ''}${fig ? `<span class="fig-t" title="Pronunciación figurada: la sílaba en mayúsculas lleva la fuerza">${fig.html}</span>` : ''}${pd.tr ? `<span class="fig-t" title="Transliteración">${esc(pd.tr)}</span>` : ''}</div>`
      : wait ? '<div class="skel" style="width:60%"></div>' : `<p class="wp-muted">Sin transcripción en el diccionario${S.dict ? '' : ' (activa los diccionarios en línea en Ajustes)'}.</p>`;
    return `<div class="wp-head">
        <div class="wp-title"><b lang="${esc(L)}">${esc(w.text)}</b><span class="wp-lang">${esc(langName(L))}</span>${k.kind ? `<span class="chip ${KW_CLS[k.kind]}">${esc(KW_KIND[k.kind])}</span>` : ''}</div>
        <button type="button" class="btn btn-quiet btn-icon btn-sm" data-pop-close aria-label="Cerrar"><i class="ph ph-x"></i></button>
      </div>
      <div class="wp-here"><small>En este pasaje significa</small>
        <p class="es">${esc(q.here || (q.wait ? '…' : '—'))}</p>
        ${q.why ? `<p class="wp-why">${esc(q.why)}</p>` : ''}
        ${q.warn ? `<p class="warn">${esc(q.warn)}</p>` : ''}</div>
      <div class="wp-ctx"><p lang="${esc(L)}">${snippet(sent, w.ci, w.text.length)}</p>${esLine ? `<p class="es">${esLine}</p>` : wait ? '<div class="skel" style="width:80%"></div>' : ''}</div>
      <div class="wp-lit"><small>Literal</small><span>${esc(q.lit || (wait ? '…' : '—'))}</span>${q.lit && q.here && fold(q.lit) !== fold(q.here) ? '<em>fuera de contexto</em>' : ''}</div>
      <div class="wp-pr"><div class="wp-pr-top"><small>Pronunciación${het && het.alt ? ' en este pasaje' : ''}</small>
          <span class="wp-play"><button type="button" class="btn btn-sm" data-pop-say="1" title="Escuchar"><i class="ph ph-play"></i>Escuchar</button><button type="button" class="btn btn-sm btn-quiet" data-pop-say="slow" title="Escuchar despacio"><i class="ph ph-gauge"></i>Lento</button></span></div>
        ${prMain}
        ${fuerza ? `<p class="wp-stress">${esc(fuerza)}${pd.base ? ` · forma de «${esc(pd.base)}»` : ''}</p>` : pd.base ? `<p class="wp-stress">Transcripción de «${esc(pd.base)}», su forma base</p>` : ''}
        ${hetHtml}
        ${snd.length ? `<ul class="wp-snd">${snd.map((x) => `<li><b class="ipa" title="${esc(x.c)}">${esc(x.s)}</b><span>${esc(cap(x.es))}</span></li>`).join('')}</ul>` : ''}
        <p class="wp-src"><i class="ph ph-speaker-simple-high"></i>Se oye: ${esc(src)}</p></div>
      <div class="wp-foot"><button type="button" class="link-btn" data-pop-full><i class="ph ph-book-open-text"></i>Explicación completa</button><span>${pop && pop.pin ? 'Esc para cerrar' : 'Doble clic: fijar el cuadro'}</span></div>`;
  }
  // Debajo de la palabra; si no cabe, encima; si tampoco, a un lado; y si no, donde haya más sitio, con altura limitada.
  function placePop() {
    if (!pop) return; const c = $('#hovercard'); const r = pop.w.range.getBoundingClientRect();
    if (!r.width && !r.height) return;
    c.style.maxHeight = ''; c.classList.remove('is-above');
    if (innerWidth < 560) { c.style.left = '8px'; c.style.top = ''; c.style.bottom = '8px'; return; }
    c.style.bottom = '';
    const cw = c.offsetWidth, ch = c.offsetHeight, M = 8, G = 10;
    const below = innerHeight - r.bottom - G - M, above = r.top - G - M;
    const cx = clamp(r.left + r.width / 2 - cw / 2, M, innerWidth - cw - M);
    if (ch <= below) { c.style.left = cx + 'px'; c.style.top = r.bottom + G + 'px'; return; }
    if (ch <= above) { c.style.left = cx + 'px'; c.style.top = r.top - G - ch + 'px'; c.classList.add('is-above'); return; }
    const right = innerWidth - r.right - G - M, left = r.left - G - M;
    if (cw <= right || cw <= left) {
      c.style.left = (cw <= right ? r.right + G : r.left - G - cw) + 'px';
      c.style.top = clamp(r.top + r.height / 2 - ch / 2, M, innerHeight - ch - M) + 'px'; return;
    }
    const up = above > below; const room = Math.max(180, up ? above : below);
    c.style.maxHeight = room + 'px'; c.style.left = cx + 'px';
    c.style.top = (up ? Math.max(M, r.top - G - Math.min(ch, room)) : r.bottom + G) + 'px'; c.classList.toggle('is-above', up);
  }
  const drawPop = () => { if (!pop) return; const c = $('#hovercard'); const sc = c.scrollTop; c.innerHTML = popHtml(pop.w); c.scrollTop = sc; placePop(); };
  function showPop(w, { pin = false } = {}) {
    const c = $('#hovercard'); clearTimeout(popHideT);
    const same = pop && pop.w.key === w.key;
    pop = { w, pin: pin || (same && pop.pin) };
    c.hidden = false; c.classList.toggle('is-pinned', pop.pin);
    if (!same) { c.classList.remove('is-new'); void c.offsetWidth; c.classList.add('is-new'); c.scrollTop = 0; }
    drawPop();
    if (HL) { hl.hover.clear(); hl.hover.add(w.range); }
    if (!S.dict) return;
    const e = info.get(infoKey(w.text)); const redraw = () => { if (pop && pop.w === w) drawPop(); };
    if (!e || !e.done) fetchInfo(w.text).then(redraw);
    if (!(w.k && w.k.es && KW_WHY[w.k.kind]) && !alignRes.has(alignKey(w.i, w.s, w.ci, w.text.length))) alignWord(w.i, w.s, w.ci, w.text.length).then(redraw, () => {});
  }
  function hidePop() { clearTimeout(popHideT); pop = null; popIn = false; const c = $('#hovercard'); if (c) c.hidden = true; if (HL && !hov) hl.hover.clear(); }
  function schedulePopHide() { clearTimeout(popHideT); popHideT = setTimeout(() => { if (pop && !pop.pin && !popIn && !hov) hidePop(); }, 280); }
  function popSay(slow) {
    if (!pop) return; const w = pop.w; const e = info.get(infoKey(w.text));
    const pd = pronData(w.text, e, w.i, w.s, w.ci);
    sayWord(w.text, { slow, audios: pd.audios, fig: pd.fig });
  }
  const hideCard = () => { if (pop && !pop.pin) hidePop(); };

  // Tipo de palabra o expresión según las listas del lector (si no viene de la lista de claves).
  function detectKind(sel, p, ctx) {
    const L = st.book.lang; const low = sel.toLowerCase().replace(/’/g, "'");
    if (p && ctx) { const k = keywordsFor(p.i).find((x) => p.sents[x.s].start + x.ci === ctx.at && x.text.length === sel.length); if (k) return k; }
    const lem = PRON && L === 'en' ? PRON.lemmas(low) : [low];
    const f = (D.falsos[L] || []).find(([w]) => lem.includes(w.toLowerCase())); if (f) return { kind: 'falso', es: f[1], no: f[2] };
    const m = (D.modismos[L] || []).find(([re]) => new RegExp(`^(?:${re})$`, 'iu').test(low)); if (m) return { kind: 'modismo', es: m[1] };
    if (L === 'en') for (const [forms, part, es] of D.frasales) if (new RegExp(`^(?:${forms.split(' ').join('|')})(?:\\s+[\\p{L}'’-]+){0,2}?\\s+(?:${part})$`, 'iu').test(low)) return { kind: 'frasal', es };
    if (L === 'en' && PRON && PRON.ARCAICAS.has(low)) return { kind: 'arcaica', es: PRON.ARCAICAS.get(low) };
    if (L === 'en' && lem.some((x) => SENTIDOS[x] || AMBIG[x])) return { kind: 'polisemia' };
    return null;
  }

  /* ───────────── Palabra o frase seleccionada ───────────── */
  function sentenceContaining(p, sel) {
    const at = p.text.toLowerCase().indexOf(sel.toLowerCase());
    if (at < 0) return null;
    const k = p.sents.findIndex((s) => at >= s.start && at < s.start + s.text.length);
    return k >= 0 ? { k, s: p.sents[k], at } : null;
  }
  async function lookup(sel, i, opt = {}) {
    sel = sel.replace(/\s+/g, ' ').trim().replace(/^[“"«(]+|[”"»).,;:!?]+$/g, '');
    if (!sel || !st.book) return;
    const hover = opt.via === 'hover';
    if ($('#tdlg').hidden) openDlg();
    if (!hover) $('#tdlg').classList.remove('is-min');
    st.wordView = 'detail'; showTab('word');
    const b = st.book; const L = b.lang; const p = b.pars[i] || b.pars[st.idx];
    let ctx = null;
    if (p && opt.s != null && p.sents[opt.s]) ctx = { k: opt.s, s: p.sents[opt.s], at: p.sents[opt.s].start + opt.ci };
    else if (p) ctx = sentenceContaining(p, sel);
    const ws = words(sel); const single = ws.length === 1;
    const kd = opt.k || detectKind(sel, p, ctx);
    const R = { sel, p, ctx, via: opt.via || 'click', g: null, mm: null, ia: null, sTr: null, al: null, errs: [], prs: null, lit: '', lesk: null, kind: kd ? kd.kind : '', kes: kd && kd.es ? kd.es : '', kno: kd && kd.no ? kd.no : '' };
    const all = b.pars.map((x) => x.text).join('\n');
    R.local = { occ: [...all.matchAll(termRe(sel, 'giu'))].length, first: b.pars.find((x) => termRe(sel).test(x.text)) };
    const tok = ++st.lookTok;
    const draw = () => { if (tok === st.lookTok) renderWord(R); };
    draw(); flashDlg();
    const jobs = [];
    const trOfPar = p && st.tr.get(p.i);
    if (ctx && trOfPar) R.sTr = trSent(p.i, ctx.k);
    const sl = srcCode();
    if (S.dict) {
      jobs.push(gtxC(sel, sl, single ? '&dt=bd&dt=md&dt=ex&dt=rm' : '&dt=rm').then((j) => { R.g = j; draw(); }).catch((e) => { R.errs.push('Google: ' + e.message); draw(); }));
      if (!single && ws.length <= 6) jobs.push(gtxC(ws.join(' | '), sl).then((j) => { R.lit = (j.sentences || []).map((x) => x.trans || '').join('').split(/\s*\|\s*/).filter(Boolean).join(' '); draw(); }).catch(() => {}));
      if (!hover && sel.length <= 450) jobs.push(mm(sel, sl).then((x) => { R.mm = x; draw(); }).catch((e) => { R.errs.push(e.message); draw(); }));
      const sentTr = () => gtxC(ctx.s.text.trim(), sl).then((j) => { R.sTr = (j.sentences || []).map((x) => x.trans || '').join(''); draw(); }).catch(() => {});
      // La palabra traducida dentro de su oración: da el sentido en el contexto en cualquier idioma.
      const ci0 = ctx ? ctx.at - ctx.s.start : -1;
      if (ctx && ctx.s.text.substr(ci0, sel.length).toLowerCase() === sel.toLowerCase()) {
        jobs.push(alignWord(p.i, ctx.k, ci0, sel.length).then((a) => { R.al = a; if (!trOfPar && a) R.sTr = a.plain; draw(); return !trOfPar && !a ? sentTr() : null; }).catch(() => (!trOfPar ? sentTr() : null)));
      } else if (ctx && !trOfPar) jobs.push(sentTr());
      if (PRON && ws.length <= 4) jobs.push(Promise.all(ws.map((w) => PRON.pron(w, L).then((d) => ({ w, d }), (e) => ({ w, err: e.message })))).then((r) => {
        R.prs = r; draw();
        // En otros idiomas, la forma base que da Wiktionary (mourut → mourir) y su traducción.
        const d = single && L !== 'en' && r[0] && r[0].d; const lm = d && d.base && d.base !== sel.toLowerCase() ? d.base : '';
        if (lm) return gtxC(lm, sl, '&dt=bd').then((j) => { R.gl = j; R.lemma = lm; draw(); }).catch(() => {});
      }));
      // Diccionario de la forma base (considering → consider), para reconocer la acepción en la traducción.
      if (PRON && single && L === 'en') jobs.push(PRON.lemma(sel).then((lm) => (lm ? gtxC(lm, sl, '&dt=bd').then((j) => { R.gl = j; R.lemma = lm; draw(); }) : null)).catch(() => {}));
    }
    if (!hover && S.engine === 'ia' && iaReady()) {
      const user = `Idioma original: ${langName(L)}. Libro: «${b.title}».\nOración donde aparece: «${ctx ? ctx.s.text.trim() : p.text}»\nExpresión seleccionada: «${sel}»\nDevuelve este JSON: {"traduccion":"traducción de la expresión en este contexto","literal":"traducción literal, palabra por palabra","categoria":"categoría gramatical o tipo de expresión","sentido_aqui":"qué significa aquí y por qué, en 1 o 2 frases, según el contexto literario","otros_sentidos":["…"],"ejemplo":{"original":"otra oración breve con la expresión","traduccion":"su traducción"},"nota":"matiz, registro o falso amigo, si lo hay"}`;
      jobs.push(llm(IA_SYS, user, { maxTokens: 700 }).then((raw) => { R.ia = parseJSON(raw); draw(); }).catch((e) => { R.errs.push(e.message); draw(); }));
    }
    await Promise.allSettled(jobs);
    if (tok !== st.lookTok) return;
    // Si nada más indica el sentido, se busca la definición que mejor encaja con el pasaje y se traduce.
    if (single && L === 'en' && S.dict && meanings(R).fallback) {
      const lk = lesk(R);
      if (lk) { R.lesk = { gloss: lk.gloss, es: '' }; try { const j = await gtxC(lk.gloss, 'en'); R.lesk.es = (j.sentences || []).map((x) => x.trans || '').join('').trim(); } catch { /* sin traducción de la definición */ } }
      if (tok !== st.lookTok) return;
    }
    R.done = true; draw();
  }
  function renderWord(R) {
    const panel = $('#tp-word'); const L = st.book.lang;
    st.wordView = 'detail';
    const main = mainOf(R);
    const M = meanings(R);
    const loading = !R.done ? '<div class="skel" style="width:60%"></div>' : '';
    const local = [];
    const lowSel = R.sel.toLowerCase();
    if (L === 'en') for (const [forms, part, es] of D.frasales) { if (forms.split(' ').some((v) => lowSel.startsWith(v + ' ')) && new RegExp(`\\b(?:${part})\\b`, 'i').test(lowSel)) local.push(`Verbo frasal: <em class="es">${esc(es)}</em>.`); }
    for (const [re, es] of (D.modismos[L] || [])) if (new RegExp(`^(?:${re})$`, 'iu').test(lowSel)) local.push(`Expresión hecha: <em class="es">${esc(es)}</em>.`);
    for (const [w, es, no] of (D.falsos[L] || [])) if (lowSel === w.toLowerCase()) local.push(`Falso amigo: significa <em class="es">${esc(es)}</em>, no ${esc(no)}.`);
    if (R.kind === 'arcaica' && R.kes) local.push(`Palabra arcaica o literaria: <em class="es">${esc(R.kes)}</em>.`);
    let senses = '';
    if (R.g && R.g.dict) {
      const ftr = fold(R.sTr || '');
      senses = R.g.dict.slice(0, 4).map((d) => {
        const terms = (d.terms || []).slice(0, 7);
        const here = terms.find((x) => ftr && new RegExp(`(?<![a-zñ])${reEsc(fold(x))}`).test(ftr));
        return `<div class="pos"><h6>${esc(POS[d.pos] || d.pos)}</h6><p>${terms.map((x) => (x === here ? `<b style="color:var(--es)">${esc(x)} ✓</b>` : esc(x))).join(', ')}</p>${here ? `<p class="source-note">La traducción de la oración usa «${esc(here)}».</p>` : ''}</div>`;
      }).join('');
    }
    const defs = R.g && R.g.definitions ? R.g.definitions.slice(0, 3).map((d) => `<div class="pos"><h6>${esc(POS[d.pos] || d.pos)} · definición</h6>${(d.entry || []).slice(0, 2).map((e) => `<p>${esc(e.gloss)}${e.example ? `<br><i>«${esc(e.example)}»</i>` : ''}</p>`).join('')}</div>`).join('') : '';
    const exs = R.g && R.g.examples && R.g.examples.example ? R.g.examples.example.slice(0, 3).map((e) => `<li>${esc(e.text).replace(/&lt;(\/?)b&gt;/g, '<$1b>')}</li>`).join('') : '';
    const kw = R.ctx ? (() => { const s = R.ctx.s.text; const a = R.ctx.at - R.ctx.s.start; return `${esc(s.slice(0, a))}<mark>${esc(s.slice(a, a + R.sel.length))}</mark>${esc(s.slice(a + R.sel.length))}`; })() : '';
    let kwEs = R.sTr ? esc(R.sTr) : '';
    const markEs = M.here || main;
    if (R.al) kwEs = `${esc(R.al.before)}<mark>${esc(R.al.mid.trim())}</mark>${esc(R.al.after)}`;
    else if (R.sTr && markEs) { const m = new RegExp(reEsc(esc(markEs.replace(/[.!?]$/, ''))), 'i'); kwEs = kwEs.replace(m, (x) => `<mark>${x}</mark>`); }
    const mems = R.mm && R.mm.matches ? R.mm.matches.filter((m) => m.translation && m.segment && fold(m.segment) !== fold(m.translation)).slice(0, 3) : [];
    const ia = R.ia;
    const canMore = R.via === 'hover' && (S.dict || (S.engine === 'ia' && iaReady()));
    panel.innerHTML = `
      <button class="link-btn kw-back" type="button" data-kw-back="${R.p ? R.p.i : st.idx}"><i class="ph ph-arrow-left"></i>Palabras clave del párrafo ${(R.p ? R.p.i : st.idx) + 1}</button>
      <div class="word-head"><b lang="${esc(L)}">${esc(R.sel)}</b>${R.kind ? `<span class="chip ${KW_CLS[R.kind] || ''}">${esc(KW_KIND[R.kind] || '')}</span>` : ''}${M.here || main ? `<span class="es" title="Sentido en este pasaje">${esc(M.here || main)}</span>` : ''}</div>
      <div class="w-btns">
        <button class="btn btn-sm" type="button" data-say-sel="src"><i class="ph ph-speaker-simple-high"></i>Original</button>
        <button class="btn btn-sm" type="button" data-say-sel="slow" title="Lectura lenta, para oír cada sonido"><i class="ph ph-gauge"></i>Lento</button>
        ${main ? `<button class="btn btn-sm btn-es" type="button" data-say-sel="es"><i class="ph ph-speaker-high"></i>Castellano</button><button class="btn btn-sm" type="button" data-pin-sel><i class="ph ph-push-pin"></i>Fijar en el glosario</button>` : ''}
        ${canMore ? `<button class="btn btn-sm" type="button" data-word-full title="Consulta también MyMemory${S.engine === 'ia' && iaReady() ? ' y el modelo de IA' : ''}"><i class="ph ph-plus-circle"></i>${S.engine === 'ia' && iaReady() ? 'Explicar con IA' : 'Más ejemplos'}</button>` : ''}
      </div>
      ${loading}
      <div class="sense2">
        <div class="sense"><h6><i class="ph ph-text-aa"></i>Significado literal</h6><p><em>${esc(M.lit || '…')}</em></p><small>${esc(M.litWhy)}</small></div>
        <div class="sense here"><h6><i class="ph ph-book-open-text"></i>En este pasaje</h6><p><em class="es">${esc(M.here || '…')}</em></p><small>${esc(M.why)}</small>${M.warn ? `<small class="warn"><i class="ph ph-warning"></i> ${esc(M.warn)}</small>` : ''}</div>
      </div>
      ${pronBox(R)}
      ${kw ? wbox('quotes', 'La oración', `<div class="kwic">${kw}</div>${kwEs ? `<div class="kwic es">${kwEs}</div>` : ''}`) : ''}
      ${ia ? wbox('sparkle', 'Explicación con IA', `${ia.categoria ? `<p><b>${esc(ia.categoria)}.</b> ${esc(ia.sentido_aqui || '')}</p>` : `<p>${esc(ia.sentido_aqui || '')}</p>`}${Array.isArray(ia.otros_sentidos) && ia.otros_sentidos.length ? `<p>Otros sentidos: ${ia.otros_sentidos.map(esc).join(' · ')}</p>` : ''}${ia.ejemplo && ia.ejemplo.original ? `<p><i>«${esc(ia.ejemplo.original)}»</i> → <em class="es">${esc(ia.ejemplo.traduccion || '')}</em></p>` : ''}${ia.nota ? `<p>${esc(ia.nota)}</p>` : ''}`, 'ia') : ''}
      ${local.length ? wbox('lightbulb', 'Uso', local.map((x) => `<p>${x}</p>`).join('')) : ''}
      ${senses ? wbox('books', 'Todas las acepciones (diccionario de Google)', senses) : ''}
      ${defs || exs ? wbox('text-align-left', `Definiciones y ejemplos en ${esc(langName(L).toLowerCase())}`, `${defs}${exs ? `<ul>${exs}</ul>` : ''}`) : ''}
      ${mems.length ? wbox('database', 'Así lo tradujeron otras personas (MyMemory)', mems.map((m) => `<div class="mem">${esc(m.segment)} → <em class="es">${esc(decodeEntities(m.translation))}</em><small>${esc(m['created-by'] || '')} · calidad ${esc(m.quality || '—')} · coincidencia ${Math.round((+m.match || 0) * 100)} %</small></div>`).join('')) : ''}
      ${wbox('hash', 'En el libro', `<p>${R.local.occ ? `Aparece ${R.local.occ} ${R.local.occ === 1 ? 'vez' : 'veces'}${R.local.first ? `; la primera, ${st.book.kind === 'pdf' ? `en la p. ${R.local.first.page}` : `en el párrafo ${R.local.first.i + 1}`}` : ''}.` : 'No aparece como palabra suelta en el texto extraído.'}</p>`)}
      ${R.errs.length && R.done ? `<p class="source-note">${R.errs.map(esc).join(' · ')}</p>` : ''}`;
    panel._R = R; panel._main = M.here || main;
  }

  let audioEl = null;
  function playAudio(url, rate = 1) {
    stopReading(); if (audioEl) audioEl.pause();
    audioEl = new Audio(url); audioEl.playbackRate = rate; audioEl.preservesPitch = true;
    audioEl.play().catch(() => toast('No se pudo reproducir el audio del diccionario.'));
  }

  /* ───────────── Pestaña de glosario ───────────── */
  function renderGlossaryTab() {
    const panel = $('#tp-glo'); const names = st.index ? st.index.names.slice(0, 18) : [];
    const pinned = new Set(st.glossary.map((e) => e.term.toLowerCase()));
    panel.innerHTML = `
      <div class="ctx">
        <div class="ctx-item"><div class="ctx-label"><i class="ph ph-push-pin"></i>Términos fijados</div>
          ${st.glossary.length ? `<div class="glo-list">${st.glossary.map((e, k) => `<div class="glo-row"><span class="k">${esc(e.term)}</span><span class="a">→</span><em class="es">${esc(e.translation)}</em><button class="btn btn-quiet btn-icon btn-sm" type="button" data-glo-del="${k}" aria-label="Quitar ${esc(e.term)}"><i class="ph ph-x"></i></button>${e.note ? `<small>${esc(e.note)}</small>` : ''}</div>`).join('')}</div>` : '<p>Aún no hay términos. Selecciona una palabra y pulsa «Al glosario», o fija un nombre de la lista de abajo.</p>'}
          <label for="glo-text" class="hint" style="display:block;margin:8px 0 4px">Editar como texto (formato de bilingual_book_maker: <code class="inl">término → traducción # nota</code>)</label>
          <textarea id="glo-text" rows="5" spellcheck="false">${esc(glossaryText())}</textarea>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
            <button class="btn btn-sm btn-primary" type="button" id="glo-save"><i class="ph ph-floppy-disk"></i>Guardar</button>
            <button class="btn btn-sm" type="button" id="glo-import"><i class="ph ph-upload-simple"></i>Importar .txt</button>
            <button class="btn btn-sm" type="button" id="glo-export"><i class="ph ph-download-simple"></i>Exportar .txt</button>
          </div>
          <p class="source-note">Con IA, el lector envía al modelo solo los términos que aparecen en el párrafo, como hace bilingual_book_maker. Con Google y MyMemory, el control de la traducción avisa si no se respetan.</p>
        </div>
        <div class="ctx-item"><div class="ctx-label"><i class="ph ph-user-list"></i>Nombres recurrentes del libro</div>
          ${names.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px">${names.map((n) => `<span class="chip ${pinned.has(n.name.toLowerCase()) ? 'acc' : ''}">${esc(n.name)} · ${n.count}${pinned.has(n.name.toLowerCase()) ? '' : ` <button type="button" data-pin-name="${esc(n.name)}" aria-label="Fijar ${esc(n.name)}">+</button>`}</span>`).join('')}</div><p class="source-note">Fijar un nombre evita que se traduzca de formas distintas a lo largo del libro.</p>` : '<p>No se detectaron nombres que se repitan.</p>'}
        </div>
      </div>`;
  }

  /* ───────────── Exportar ───────────── */
  const pairs = () => st.book.pars.map((p) => ({ p, t: st.tr.has(p.i) ? st.tr.get(p.i).g.map((g) => g.t).join(' ') : '' }));
  function needBook() { if (!st.book || !st.book.pars.length) { toast('Primero carga un libro.'); return false; } return true; }
  function exportHTML(layout) {
    if (!needBook()) return; const b = st.book; const ps = pairs(); const done = ps.filter((x) => x.t).length;
    if (!done) { toast('Aún no hay párrafos traducidos. Lee el libro o usa «Traducir todo el libro».'); return; }
    const engines = [...new Set([...st.tr.values()].map((r) => r.label))].join(', ');
    const css = `body{margin:0;background:#f4f1ea;color:#1f1c17;font:17px/1.6 Georgia,"Times New Roman",serif}main,header,footer{max-width:${layout === 'side' ? '1100px' : '760px'};margin:0 auto;padding:0 24px}header{padding:48px 24px 24px;border-bottom:1px solid #e2dccf;margin-bottom:28px}header .k{font:12px/1.4 ui-monospace,Consolas,monospace;color:#a3472f;text-transform:uppercase;letter-spacing:.06em}h1{font-weight:400;font-size:40px;line-height:1.05;margin:8px 0}header .m{font:14px system-ui,sans-serif;color:#7a7366}.u{margin:0 0 1.3em}.u.h{margin-top:2em}.u.h .o{font-size:1.4em;font-weight:600}.t{font-family:system-ui,"Segoe UI",sans-serif;font-size:.86em;color:#2c6a64;border-left:2px solid #2c6a64;padding-left:12px;margin:.4em 0 0}.side .u{display:grid;grid-template-columns:1fr 1fr;gap:32px}.side .t{margin:0}p{margin:0}footer{border-top:1px solid #e2dccf;margin-top:40px;padding:20px 24px 40px;font:13px system-ui,sans-serif;color:#7a7366}@media print{body{background:#fff}.u{break-inside:avoid}}`;
    const body = ps.map(({ p, t }) => `<section class="u ${p.type}"><p class="o" lang="${esc(b.lang)}">${esc(p.text)}</p>${t ? `<p class="t" lang="es">${esc(t)}</p>` : ''}</section>`).join('\n');
    const html = `<!DOCTYPE html>\n<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="author" content="${AUTHOR}"><title>${esc(b.title)} · edición bilingüe</title><style>${css}</style></head><body class="${layout}"><header><p class="k">Edición bilingüe · ${esc(langName(b.lang))} → castellano</p><h1>${esc(b.title)}</h1><p class="m">${done} de ${ps.length} párrafos traducidos · ${esc(engines)} · ${new Date().toLocaleDateString('es')}</p></header><main>${body}</main><footer>Lector bilingüe · d3magindesign · ${AUTHOR}</footer></body></html>`;
    download(`${slug(b.title)}_bilingue_${layout === 'side' ? 'lado-a-lado' : 'intercalado'}.html`, html, 'text/html;charset=utf-8');
    toast(`Exportado: ${done} de ${ps.length} párrafos traducidos.`);
  }
  function exportMD() {
    if (!needBook()) return; const b = st.book;
    const md = [`# ${b.title}`, '', `*Edición bilingüe · ${langName(b.lang)} → castellano · Lector bilingüe d3magindesign · ${AUTHOR}*`, '']
      .concat(pairs().flatMap(({ p, t }) => (p.type === 'h' ? [`## ${p.text}`, '', t ? `*${t}*` : '', ''] : [p.text, '', t ? `> ${t}` : '', '']))).join('\n').replace(/\n{3,}/g, '\n\n');
    download(`${slug(b.title)}_bilingue.md`, md, 'text/markdown;charset=utf-8');
  }
  function exportGlossary() {
    if (!st.glossary.length) { toast('El glosario está vacío.'); return; }
    download('glosario.txt', `# Glosario · ${st.book ? st.book.title : ''}\n# Formato de bilingual_book_maker (--glossary): término → traducción # nota\n${glossaryText()}\n`, 'text/plain;charset=utf-8');
  }
  async function loadJsPDF() {
    if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
    try { await loadScript('vendor/jspdf.js'); } catch { await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'); }
    if (!window.jspdf) throw new Error('No se pudo cargar jsPDF.');
    return window.jspdf.jsPDF;
  }
  const WINANSI = new Set([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ']);
  function toWinAnsi(s, bad) {
    let out = '';
    for (const ch of s.replace(ZW, '').normalize('NFC')) {
      const c = ch.codePointAt(0);
      if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255) || WINANSI.has(ch)) out += ch;
      else if (ch === ' ' || ch === ' ' || ch === '\t') out += ' ';
      else { out += '?'; bad.n++; }
    }
    return out;
  }
  async function exportPDF(layout) {
    if (!needBook()) return; const b = st.book; const ps = pairs(); const done = ps.filter((x) => x.t).length;
    if (!done) { toast('Aún no hay párrafos traducidos. Lee el libro o usa «Traducir todo el libro».'); return; }
    status('Generando el PDF bilingüe…', 'busy');
    const jsPDF = await loadJsPDF(); const doc = new jsPDF({ unit: 'mm', format: 'a4' }); const bad = { n: 0 };
    const W = 210, H = 297, M = 18, top = 24, bottom = H - 20; let y = top;
    const newPage = () => { doc.addPage(); y = top; };
    const lh = (fs) => fs * 0.42;
    doc.setFont('times', 'normal'); doc.setFontSize(9); doc.setTextColor(163, 71, 47);
    doc.text(toWinAnsi(`EDICIÓN BILINGÜE · ${langName(b.lang).toUpperCase()} › CASTELLANO`, bad), M, y); y += 9;
    doc.setTextColor(31, 28, 23); doc.setFontSize(22); const tl = doc.splitTextToSize(toWinAnsi(b.title, bad), W - 2 * M); doc.text(tl, M, y); y += tl.length * 9 + 4;
    doc.setFontSize(9); doc.setTextColor(122, 115, 102); doc.text(`${done} de ${ps.length} párrafos traducidos · Lector bilingüe d3magindesign`, M, y); y += 10;
    for (const { p, t } of ps) {
      const head = p.type === 'h';
      if (layout === 'side') {
        const cw = (W - 2 * M - 8) / 2;
        doc.setFont('times', head ? 'bold' : 'normal'); doc.setFontSize(head ? 13 : 10.5); const Lc = doc.splitTextToSize(toWinAnsi(p.text, bad), cw);
        doc.setFont('helvetica', head ? 'bold' : 'normal'); doc.setFontSize(head ? 11.5 : 9.5); const Rc = t ? doc.splitTextToSize(toWinAnsi(t, bad), cw) : [];
        const h = Math.max(lh(head ? 13 : 10.5), lh(head ? 11.5 : 9.5) * 1.06);
        if (head) y += 3;
        for (let k = 0; k < Math.max(Lc.length, Rc.length); k++) {
          if (y + h > bottom) newPage();
          if (Lc[k]) { doc.setFont('times', head ? 'bold' : 'normal'); doc.setFontSize(head ? 13 : 10.5); doc.setTextColor(31, 28, 23); doc.text(Lc[k], M, y); }
          if (Rc[k]) { doc.setFont('helvetica', head ? 'bold' : 'normal'); doc.setFontSize(head ? 11.5 : 9.5); doc.setTextColor(44, 106, 100); doc.text(Rc[k], M + cw + 8, y); }
          y += h;
        }
        y += 3.5;
      } else {
        if (head) y += 4;
        doc.setFont('times', head ? 'bold' : 'normal'); doc.setFontSize(head ? 14 : 11); doc.setTextColor(31, 28, 23);
        for (const ln of doc.splitTextToSize(toWinAnsi(p.text, bad), W - 2 * M)) { if (y + lh(11) > bottom) newPage(); doc.text(ln, M, y); y += lh(head ? 14 : 11) * 1.05; }
        if (t) {
          y += 1; doc.setFont('helvetica', head ? 'bold' : 'normal'); doc.setFontSize(head ? 11.5 : 9.8); doc.setTextColor(44, 106, 100);
          for (const ln of doc.splitTextToSize(toWinAnsi(t, bad), W - 2 * M - 5)) { if (y + lh(10) > bottom) newPage(); doc.text(ln, M + 5, y); y += lh(9.8) * 1.12; }
        }
        y += 4;
      }
    }
    const n = doc.getNumberOfPages();
    for (let k = 1; k <= n; k++) {
      doc.setPage(k); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(122, 115, 102);
      doc.text(toWinAnsi(`${b.title} · d3magindesign · ${AUTHOR}`, { n: 0 }).slice(0, 110), M, H - 10); doc.text(`${k} / ${n}`, W - M, H - 10, { align: 'right' });
    }
    doc.setProperties({ title: `${b.title} · edición bilingüe`, author: AUTHOR, creator: 'Lector bilingüe · d3magindesign' });
    download(`${slug(b.title)}_bilingue_${layout === 'side' ? 'dos-columnas' : 'intercalado'}.pdf`, doc.output('arraybuffer'), 'application/pdf');
    status(`PDF bilingüe listo · ${n} páginas`, 'ok');
    if (bad.n) toast(`${bad.n} caracteres no caben en las fuentes del PDF (alfabetos no latinos). Para esos libros usa el HTML y «Imprimir en PDF».`, 7000);
  }

  /* Traducir todo el libro */
  function updateTrallText() {
    const el = $('#trall-text'); if (!st.book) { el.textContent = 'Sin libro cargado.'; return; }
    const n = st.book.pars.length, d = st.book.pars.filter((p) => st.tr.has(p.i)).length;
    el.textContent = `${d} de ${n} párrafos traducidos${st.trall ? ' · traduciendo…' : ''}.`;
    $('#trall-progress i').style.width = n ? (d / n) * 100 + '%' : '0';
  }
  async function translateAll() {
    if (!needBook() || st.trall) return;
    const todo = st.book.pars.filter((p) => !st.tr.has(p.i)).map((p) => p.i);
    if (!todo.length) { toast('Todo el libro ya está traducido.'); return; }
    const chars = todo.reduce((n, i) => n + st.book.pars[i].text.length, 0);
    if (S.engine === 'ia' && !iaReady()) { toast('Falta la clave de API del modelo de IA.'); openSettings(true); return; }
    if (S.engine === 'mymemory' && chars > 4500 && !confirm(`Faltan ${chars.toLocaleString('es')} caracteres y MyMemory permite unos 5000 al día. ¿Traducir hasta agotar la cuota?`)) return;
    if (S.engine === 'ia' && !confirm(`Se enviarán ${todo.length} párrafos al modelo ${iaLabel()} (unos ${Math.round(chars / 4 * 3 / 1000)} mil tokens entre entrada y salida). ¿Continuar?`)) return;
    st.trall = { stop: false }; $('#btn-trall-stop').hidden = false; $('#trall-progress').hidden = false; $('#btn-trall').disabled = true;
    let fails = 0;
    for (const i of todo) {
      if (st.trall.stop) break;
      try { await ensureTr(i); fails = 0; } catch (e) { fails++; if (fails >= 3) { toast('Se detuvo tras tres errores seguidos: ' + e.message, 7000); break; } }
      updateTrallText(); await sleep(S.engine === 'google' ? 200 : S.engine === 'mymemory' ? 350 : 60);
    }
    st.trall = null; $('#btn-trall-stop').hidden = true; $('#btn-trall').disabled = false; updateTrallText();
  }

  /* Comando para bilingual_book_maker */
  function updateCmd() {
    const file = st.book ? st.book.file : 'libro.pdf';
    const c = iaCfg(); const parts = ['python make_book.py', `--book_name "${file}"`, '--language es'];
    const isIA = S.engine === 'ia';
    if (isIA) {
      if (c.provider === 'anthropic') parts.push(`--model ${c.model}`, '--key $env:BBM_KEY', '--use_context session');
      else if (c.provider === 'gemini') parts.push('--api_format gemini', `--model ${c.model}`, '--key $env:BBM_KEY');
      else if (c.provider === 'ollama') parts.push(`--api_base ${c.base}`, `--model ${c.model}`, '--use_context session');
      else parts.push(`--api_base ${c.base}`, `--model ${c.model}`, '--key $env:BBM_KEY', '--use_context session');
    } else parts.push('--api_format google');
    const gauto = $('#cmd-gauto'); gauto.disabled = !isIA || c.provider === 'gemini'; if (gauto.disabled) gauto.checked = false;
    if ($('#cmd-glo').checked) parts.push('--glossary glosario.txt');
    if (gauto.checked) parts.push('--glossary-auto on');
    if ($('#cmd-test').checked) parts.push('--test');
    $('#cmd-text').textContent = parts.join(' ');
  }

  /* OCR de páginas escaneadas */
  async function runOCR() {
    const b = st.book; if (!b || !st.pdf || !b.textless || !b.textless.length) return;
    const btn = $('#btn-ocr'); btn.disabled = true; const bar = $('#ocr-progress'); bar.hidden = false;
    try {
      status('Cargando el reconocimiento de texto…', 'busy');
      if (!window.Tesseract) await loadScript(TESSERACT);
      const selLang = $('#sel-lang').value; const lc = selLang !== 'auto' ? selLang : b.lang;
      const code = (LANG[lc] && LANG[lc].ocr) || 'eng';
      let k = 0;
      const worker = await Tesseract.createWorker(code, 1, { logger: (m) => { if (m.status === 'recognizing text') bar.firstElementChild.style.width = ((k + m.progress) / b.textless.length) * 100 + '%'; } });
      for (const n of b.textless) {
        status(`OCR · página ${n} (${k + 1} de ${b.textless.length})`, 'busy');
        const page = await st.pdf.getPage(n); const vp = page.getViewport({ scale: 2 });
        const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
        await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        const { data } = await worker.recognize(cv);
        b.rawPages[n - 1].ocr = data.text.split(/\n\s*\n/).map((t) => t.replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2').replace(/\s*\n\s*/g, ' ').trim()).filter((t) => t.length > 1);
        k++;
      }
      await worker.terminate();
      st.tr = new Map(); st.errors = new Map(); // los índices de párrafo cambian
      setBook({ ...b, pars: undefined, lang: undefined, textless: [], langHint: selLang !== 'auto' ? selLang : b.langHint }, { keepIdx: true });
      saveTrCache();
      toast(`Texto reconocido en ${k} página${k > 1 ? 's' : ''}.`);
    } catch (e) { console.error(e); status('El OCR falló', 'error'); toast(e.message || String(e), 6000); btn.disabled = false; }
    finally { bar.hidden = true; }
  }

  /* Ejemplos de dominio público, generados como PDF con jsPDF (con encabezado y folio para mostrar la limpieza) */
  async function loadSample(code) {
    const m = D.muestras[code]; if (!m) return;
    try {
      status('Generando el PDF de ejemplo…', 'busy');
      // Formato de bolsillo: el ejemplo ocupa varias páginas y el encabezado corrido se repite.
      const W = 120, H = 172, L = 13, w = W - 26, T = 22, B = H - 20, lh = 5.1; let y = T + 8, page = 1;
      const jsPDF = await loadJsPDF(); const doc = new jsPDF({ unit: 'mm', format: [W, H] });
      const furniture = () => { doc.setFont('times', 'italic'); doc.setFontSize(8); doc.setTextColor(120, 120, 120); doc.text(m.header, W / 2, 13, { align: 'center' }); doc.setFont('times', 'normal'); doc.text(String(page), W / 2, H - 11, { align: 'center' }); doc.setTextColor(25, 25, 25); };
      furniture();
      doc.setFont('times', 'bold'); doc.setFontSize(15); const tl = doc.splitTextToSize(m.chapter, w); doc.text(tl, L, y); y += tl.length * 6.5 + 7;
      doc.setFont('times', 'normal'); doc.setFontSize(11);
      for (const para of m.paras) {
        for (const ln of doc.splitTextToSize(para, w)) {
          if (y > B) { doc.addPage(); page++; furniture(); doc.setFont('times', 'normal'); doc.setFontSize(11); y = T; }
          doc.text(ln, L, y); y += lh;
        }
        y += 3.4;
      }
      doc.setProperties({ title: m.title, author: m.author, subject: `Ejemplo de dominio público (${m.year}) · Lector bilingüe d3magindesign` });
      await loadPdf(doc.output('arraybuffer'), `${slug(m.title)}.pdf`, { title: `${m.title} (${m.author}, ${m.year})`, lang: m.lang, id: 'muestra-' + code });
    } catch (e) { console.error(e); status('No se pudo generar el ejemplo', 'error'); toast(e.message || String(e), 6000); }
  }

  /* ───────────── Idioma del libro ───────────── */
  function fillLangSelect() {
    const sel = $('#sel-lang'); const cur = st.book ? st.book.lang : 'auto';
    sel.innerHTML = D.idiomas.map((l) => `<option value="${l.code}">${esc(l.name)}${st.book && l.code === st.book.detected.code && !st.book.langHint ? ' · detectado' : ''}</option>`).join('');
    sel.value = cur;
  }

  /* ───────────── Ajustes (modal) ───────────── */
  function fillIaFields(provider) {
    const pre = IA_PRESETS[provider]; const same = provider === S.ia.provider;
    $('#ia-base').value = same ? S.ia.base || pre.base : pre.base; $('#ia-base').placeholder = pre.base;
    $('#ia-model').value = same ? S.ia.model || pre.model : pre.model; $('#ia-model').placeholder = pre.model;
    $('#ia-models').innerHTML = pre.models.map((m) => `<option value="${esc(m)}">`).join('');
    const showBase = provider === 'openai' || provider === 'ollama';
    const lb = document.querySelector('label[for="ia-base"]'); if (lb) lb.hidden = !showBase;
    $('#ia-base').hidden = !showBase;
    $('#ia-key').placeholder = provider === 'ollama' ? 'No hace falta para Ollama' : pre.key ? 'Obligatoria · se guarda solo en este navegador' : 'Opcional en pasarelas locales';
  }
  function openSettings(focusIA = false) {
    const f = $('#frm-settings');
    f.querySelectorAll('input[name=engine]').forEach((r) => { r.checked = r.value === (focusIA ? 'ia' : S.engine); });
    $('#ia-provider').value = S.ia.provider; fillIaFields(S.ia.provider);
    $('#ia-key').value = iaKey.get(); $('#ia-remember').checked = !!S.ia.remember; $('#ia-test-out').textContent = '';
    $('#set-size').value = S.size; $('#set-auto').checked = S.auto; $('#set-scroll').checked = S.scroll; $('#set-dict').checked = S.dict; $('#set-dlg').checked = S.openDlg;
    $('#set-kw').checked = S.kw; $('#set-hover').value = S.hover;
    fillVoiceSelects();
    $('#dlg-settings').showModal();
    if (focusIA) setTimeout(() => $('#ia-key').focus(), 50);
  }
  function formIaCfg() {
    const provider = $('#ia-provider').value; const pre = IA_PRESETS[provider];
    return { provider, base: ($('#ia-base').value.trim() || pre.base).replace(/\/+$/, ''), model: $('#ia-model').value.trim() || pre.model, key: $('#ia-key').value.trim(), pre };
  }
  function saveSettingsForm() {
    const eng = $('#frm-settings').querySelector('input[name=engine]:checked');
    const c = formIaCfg();
    const changedEngine = eng && eng.value !== S.engine;
    S.engine = eng ? eng.value : S.engine;
    S.ia = { provider: c.provider, base: c.base === c.pre.base ? '' : c.base, model: c.model === c.pre.model ? '' : c.model, remember: $('#ia-remember').checked };
    iaKey.set(c.key, S.ia.remember);
    S.voiceEs = $('#sel-voice-es').value; S.size = +$('#set-size').value;
    S.auto = $('#set-auto').checked; S.scroll = $('#set-scroll').checked; S.dict = $('#set-dict').checked; S.openDlg = $('#set-dlg').checked;
    S.kw = $('#set-kw').checked; S.hover = $('#set-hover').value; if (S.hover !== 'off') S.hoverOn = S.hover;
    saveSettings(); applySettings();
    $('#dlg-settings').close();
    if (S.engine === 'ia' && !iaReady()) toast('Elegiste IA, pero falta la clave de API.');
    else toast(changedEngine ? `Motor: ${engineName()}. «Volver a traducir» (↻) usa el motor nuevo.` : 'Ajustes guardados.');
    if (st.book && !$('#tdlg').hidden) renderDialog();
  }
  const engineName = () => (S.engine === 'ia' ? iaLabel() : S.engine === 'mymemory' ? 'MyMemory' : 'Google');
  function applySettings() {
    document.documentElement.style.setProperty('--read-size', S.size + 'px');
    $('#rate').value = S.rate; $('#rate-out').textContent = (+S.rate).toFixed(2).replace(/0$/, '') + '×';
    $('#sel-mode').value = S.mode;
    $$('[data-engine-card]').forEach((c) => c.classList.toggle('is-active', c.dataset.engineCard === S.engine));
    $('#btn-theme i').className = document.documentElement.dataset.theme === 'dark' ? 'ph ph-sun' : 'ph ph-moon';
    $('#btn-kw').setAttribute('aria-pressed', String(!!S.kw)); $('#btn-hover').setAttribute('aria-pressed', String(S.hover !== 'off'));
    if (S.hover === 'off') hoverOff();
    updateCmd(); observeKw();
  }

  /* ───────────── Selección ───────────── */
  function hideSelpop() { $('#selpop').hidden = true; }
  function checkSelection() {
    const sel = getSelection(); const txt = sel ? sel.toString().replace(/\s+/g, ' ').trim() : '';
    if (!txt || txt.length > 400 || !sel.rangeCount || !$('#book').contains(sel.anchorNode)) { hideSelpop(); return; }
    const node = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    const u = node && node.closest('.unit');
    if (!u || node.closest('.par-es')) { hideSelpop(); return; }
    st.selection = { text: txt, i: +u.dataset.i };
    const rect = sel.getRangeAt(0).getBoundingClientRect(); const pop = $('#selpop'); pop.hidden = false;
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    pop.style.left = clamp(rect.left + rect.width / 2 - pw / 2, 8, innerWidth - pw - 8) + 'px';
    pop.style.top = (rect.top - ph - 10 < 64 ? rect.bottom + 10 : rect.top - ph - 10) + 'px';
  }

  /* ───────────── Eventos ───────────── */
  function bind() {
    const fileIn = $('#file');
    ['#btn-open', '#hero-open', '#drop-open'].forEach((s) => $(s).addEventListener('click', () => fileIn.click()));
    fileIn.addEventListener('change', () => { openFile(fileIn.files[0]); fileIn.value = ''; });
    $('#hero-sample').addEventListener('click', () => loadSample('en'));
    $$('[data-sample]').forEach((b) => b.addEventListener('click', () => loadSample(b.dataset.sample)));
    const reader = $('#reader');
    reader.addEventListener('dragover', (e) => { e.preventDefault(); $('#drop').classList.add('is-over'); });
    reader.addEventListener('dragleave', () => $('#drop').classList.remove('is-over'));
    reader.addEventListener('drop', (e) => { e.preventDefault(); $('#drop').classList.remove('is-over'); const f = e.dataTransfer.files[0]; if (f) openFile(f); });

    $('#sel-lang').addEventListener('change', (e) => {
      if (!st.book) return; const v = e.target.value; const b = st.book;
      const lang = v === 'auto' ? b.detected.code : v;
      b.langHint = v === 'auto' ? undefined : v; b.lang = lang;
      b.pars.forEach((p) => { p.sents = splitSentences(p.text, lang); });
      st.index = buildIndex(); renderBook(); renderSide(); fillVoiceSelects(); setCurrent(st.idx, { scroll: false }); updateCmd();
      toast(`Idioma del libro: ${langName(lang)}.`);
    });
    $('#sel-voice').addEventListener('change', (e) => {
      if (!st.book) return; S.voiceByLang[st.book.lang] = e.target.value; saveSettings();
      const v = VOICES.find((x) => x.voiceURI === e.target.value);
      if (v && !v.lang.toLowerCase().startsWith(st.book.lang)) toast('Esa voz es de otro idioma: la pronunciación no será nativa.');
    });
    $$('[data-view]').forEach((b) => b.addEventListener('click', () => { S.view = b.dataset.view; saveSettings(); applyView(); }));

    $('#btn-play').addEventListener('click', togglePlay);
    $('#btn-stop').addEventListener('click', () => { stopReading(); st.sIdx = 0; });
    $('#btn-prev').addEventListener('click', () => go(-1));
    $('#btn-next').addEventListener('click', () => go(1));
    $('#btn-dprev').addEventListener('click', () => go(-1));
    $('#btn-dnext').addEventListener('click', () => go(1));
    $('#seek').addEventListener('input', (e) => { if (!st.book) return; const was = st.playing; stopReading(); setCurrent(+e.target.value); if (was) play(st.idx, 0); });
    $('#rate').addEventListener('input', (e) => { S.rate = +e.target.value; $('#rate-out').textContent = S.rate.toFixed(2).replace(/0$/, '') + '×'; saveSettings(); });
    $('#sel-mode').addEventListener('change', (e) => { S.mode = e.target.value; saveSettings(); });
    $('#btn-dlg').addEventListener('click', toggleDlg);

    const book = $('#book');
    book.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-tr]'); if (tb) { e.stopPropagation(); ensureTr(+tb.dataset.tr, { force: true }).catch((er) => toast(er.message)); return; }
      const sel = getSelection(); if (sel && sel.toString().trim()) return;
      const u = e.target.closest('.unit'); if (!u || e.target.closest('.par-es')) return;
      const i = +u.dataset.i; const sp = e.target.closest('.s'); const s = sp ? +sp.dataset.s : 0;
      if (st.playing) { stopReading(); setCurrent(i, { scroll: false, s }); play(i, s); }
      else { setCurrent(i, { scroll: false, s }); if ($('#tdlg').hidden) openDlg(); }
    });
    book.addEventListener('mouseup', () => setTimeout(checkSelection, 10));
    book.addEventListener('keyup', (e) => { if (e.shiftKey) checkSelection(); });
    book.addEventListener('dblclick', (e) => {
      const s = getSelection().toString().trim(); const u = e.target.closest('.unit');
      if (!s || !u || e.target.closest('.par-es')) return;
      hideSelpop();
      const w = S.hover !== 'dlg' && e.clientX ? wordAt(e.clientX, e.clientY) : null;
      if (w) { getSelection().removeAllRanges(); showPop(w, { pin: true }); } else lookup(s, +u.dataset.i);
    });
    document.addEventListener('mousedown', (e) => { if (!e.target.closest('#selpop')) hideSelpop(); });
    reader.addEventListener('scroll', hideSelpop, { passive: true });
    // Explicación de la palabra que se señala con el ratón
    book.addEventListener('pointermove', onHover, { passive: true });
    book.addEventListener('pointerleave', hoverOff);
    book.addEventListener('pointerdown', () => { hoverOff(); if (pop && !pop.pin) hidePop(); });
    reader.addEventListener('scroll', () => { hoverOff(); if (pop && pop.pin) { const r = pop.w.range.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) hidePop(); else placePop(); } else if (pop) hidePop(); }, { passive: true });
    addEventListener('resize', () => placePop());
    // El cuadro emergente sigue abierto mientras el ratón está encima, para poder escuchar o abrir la explicación.
    const hc = $('#hovercard');
    hc.addEventListener('pointerenter', () => { popIn = true; clearTimeout(popHideT); });
    hc.addEventListener('pointerleave', () => { popIn = false; schedulePopHide(); });
    hc.addEventListener('click', (e) => {
      if (e.target.closest('[data-pop-close]')) { hidePop(); return; }
      const say = e.target.closest('[data-pop-say]'); if (say) { popSay(say.dataset.popSay === 'slow'); return; }
      if (e.target.closest('[data-pop-full]') && pop) { const w = pop.w; hidePop(); if ($('#tdlg').hidden) openDlg(); lookup(w.text, w.i, { s: w.s, ci: w.ci, k: w.k }); }
    });
    document.addEventListener('pointerdown', (e) => { if (pop && pop.pin && !e.target.closest('#hovercard') && !e.target.closest('#book')) hidePop(); });
    $('#btn-kw').addEventListener('click', toggleKw);
    $('#btn-hover').addEventListener('click', () => {
      if (S.hover === 'off') S.hover = S.hoverOn || 'pop'; else { S.hoverOn = S.hover; S.hover = 'off'; }
      saveSettings(); applySettings();
      toast(S.hover === 'off' ? 'Explicación al señalar desactivada.' : S.hover === 'dlg' ? 'Al señalar una palabra, se explica en el cuadro de traducción.' : 'Al señalar una palabra, se abre un cuadro emergente junto a ella (doble clic para fijarlo).');
    });
    $('#selpop').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b || !st.selection) return;
      const { text, i } = st.selection; hideSelpop();
      if (b.dataset.act === 'explain') lookup(text, i);
      else if (b.dataset.act === 'say') { stopReading(); speak(text, { lang: ttsLang(st.book.lang), voice: pickVoice(st.book.lang), gen: st.gen }); }
      else if (b.dataset.act === 'glo') {
        if ($('#tdlg').hidden) openDlg();
        showTab('glo'); const ta = $('#glo-text'); ta.value = (ta.value ? ta.value.trimEnd() + '\n' : '') + text + ' → '; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    });
    $('#toc').addEventListener('click', (e) => { const b = e.target.closest('[data-toc]'); if (!b) return; const ent = st.toc[+b.dataset.toc]; const was = st.playing; stopReading(); setCurrent(ent.i, { scroll: 'smooth' }); if (was) play(ent.i, 0); });
    $('#btn-ocr').addEventListener('click', runOCR);

    // Cuadro de diálogo
    $('#tdlg-close').addEventListener('click', closeDlg);
    $('#tdlg-min').addEventListener('click', () => { const d = $('#tdlg'); d.classList.toggle('is-min'); $('#tdlg-min i').className = d.classList.contains('is-min') ? 'ph ph-arrows-out-simple' : 'ph ph-minus'; });
    TABS.forEach((k) => $('#tab-' + k).addEventListener('click', () => showTab(k)));
    $('#tab-tr').parentElement.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const n = TABS[(TABS.indexOf(st.tab) + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
      showTab(n); $('#tab-' + n).focus(); e.preventDefault();
    });
    $('#btn-say-es').addEventListener('click', () => sayOnce('es'));
    $('#btn-say-src').addEventListener('click', () => sayOnce('src'));
    $('#btn-copy-tr').addEventListener('click', async () => { const r = st.tr.get(st.idx); if (!r) { toast('Aún no hay traducción.'); return; } try { await navigator.clipboard.writeText(r.g.map((g) => g.t).join(' ')); toast('Traducción copiada.'); } catch { toast('No se pudo copiar.'); } });
    $('#btn-retr').addEventListener('click', () => { if (!st.book || !st.book.pars.length) return; st.tr.delete(st.idx); ensureTr(st.idx, { force: true }).catch((e) => toast(e.message)); });
    const dlg = $('#tdlg');
    dlg.addEventListener('click', (e) => {
      const tr = e.target.closest('[data-tr]'); if (tr) { ensureTr(+tr.dataset.tr, { force: true }).catch((er) => toast(er.message)); return; }
      const wp = $('#tp-word'); const R = wp._R;
      const ss = e.target.closest('[data-say-sel]');
      if (ss && R) {
        stopReading(); const k = ss.dataset.saySel;
        if (k === 'es') { speak(wp._main, { lang: 'es-ES', voice: pickVoiceEs(), gen: st.gen }); return; }
        const pd = R.ctx ? pronData(R.sel, { prs: R.prs, g: R.g }, R.p.i, R.ctx.k, R.ctx.at - R.ctx.s.start) : null;
        sayWord(R.sel, { slow: k === 'slow', audios: pd ? pd.audios : [], fig: pd ? pd.fig : null }); return;
      }
      const sw = e.target.closest('[data-say-word]'); if (sw) { sayWord(sw.dataset.sayWord, { fig: sw.dataset.sayIpa && PRON ? PRON.figurada(sw.dataset.sayIpa, st.book.lang) : null }); return; }
      const au = e.target.closest('[data-audio]'); if (au) { playAudio(au.dataset.audio); return; }
      const kb = e.target.closest('[data-kw]'); if (kb) { const kp = st.kwPar != null ? st.kwPar : st.idx; const k = keywordsFor(kp)[+kb.dataset.kw]; if (k) lookup(k.text, kp, { s: k.s, ci: k.ci, k }); return; }
      const kbk = e.target.closest('[data-kw-back]'); if (kbk) { renderKwList(kbk.dataset.kwBack !== '' && kbk.dataset.kwBack != null ? +kbk.dataset.kwBack : st.idx); return; }
      if (e.target.closest('[data-kw-toggle]')) { toggleKw(); return; }
      if (e.target.closest('[data-word-full]') && R) { lookup(R.sel, R.p ? R.p.i : st.idx, { s: R.ctx ? R.ctx.k : undefined, ci: R.ctx ? R.ctx.at - R.ctx.s.start : 0, k: R.kind ? { kind: R.kind, es: R.kes, no: R.kno } : null }); return; }
      if (e.target.closest('[data-pin-sel]') && R) { addGlossary(R.sel, wp._main, R.p && st.book.kind === 'pdf' ? `sentido de la p. ${R.p.page}` : ''); return; }
      const pin = e.target.closest('[data-pin-name]'); if (pin) { addGlossary(pin.dataset.pinName, pin.dataset.pinName, 'nombre propio: no se traduce'); renderGlossaryTab(); return; }
      const del = e.target.closest('[data-glo-del]'); if (del) { st.glossary.splice(+del.dataset.gloDel, 1); saveGlossary(); renderGlossaryTab(); return; }
      if (e.target.closest('#glo-save')) {
        const { entries, errs } = parseGlossary($('#glo-text').value);
        if (errs.length) { toast(`Revisa la línea ${errs.join(', ')}: se espera «término → traducción».`, 5000); return; }
        st.glossary = entries; saveGlossary(); renderGlossaryTab(); toast(`Glosario guardado: ${entries.length} términos.`); return;
      }
      if (e.target.closest('#glo-export')) { exportGlossary(); return; }
      if (e.target.closest('#glo-import')) {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.txt,text/plain';
        inp.onchange = async () => {
          const f = inp.files[0]; if (!f) return; const { entries, errs } = parseGlossary(await f.text());
          if (errs.length) toast(`Se omitieron las líneas ${errs.slice(0, 6).join(', ')} (sin «→»).`, 5000);
          const m = new Map(st.glossary.map((x) => [x.term.toLowerCase(), x])); entries.forEach((x) => m.set(x.term.toLowerCase(), x));
          st.glossary = [...m.values()]; saveGlossary(); renderGlossaryTab(); toast(`Importados ${entries.length} términos.`);
        };
        inp.click();
      }
    });
    dlg.addEventListener('mouseover', (e) => {
      const t = e.target.closest('.tr-es .t, .tr-src .s'); if (!t || st.playing) return;
      const i = +$('#tp-tr').dataset.i; const r = st.tr.get(i); if (!r) return; const p = st.book.pars[i];
      $$('#tp-tr .is-speaking').forEach((x) => x.classList.remove('is-speaking'));
      if (t.classList.contains('t')) {
        const g = r.g[+t.dataset.g]; t.classList.add('is-speaking');
        p.sents.forEach((s, k) => { if (s.start < g.end && s.start + s.text.length > g.start) { const x = $(`#tp-tr .tr-src .s[data-s="${k}"]`); if (x) x.classList.add('is-speaking'); } });
      } else {
        const k = +t.dataset.s; t.classList.add('is-speaking');
        gFor(i, k).forEach((g) => { const x = $(`#tp-tr .tr-es .t[data-g="${g}"]`); if (x) x.classList.add('is-speaking'); });
      }
    });
    dlg.addEventListener('mouseleave', () => { if (!st.playing) $$('#tp-tr .is-speaking').forEach((x) => x.classList.remove('is-speaking')); });
    // Arrastrar el cuadro por su cabecera; doble clic lo devuelve a su sitio.
    const head = $('#tdlg-head'); let drag = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || innerWidth <= 640) return;
      const r = dlg.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      dlg.style.left = clamp(e.clientX - drag.dx, 8, innerWidth - dlg.offsetWidth - 8) + 'px'; dlg.style.top = clamp(e.clientY - drag.dy, 8, innerHeight - 60) + 'px'; dlg.style.right = 'auto'; dlg.style.bottom = 'auto';
    });
    head.addEventListener('pointerup', () => { if (!drag) return; drag = null; const r = dlg.getBoundingClientRect(); S.dlgPos = { x: Math.round(r.left), y: Math.round(r.top) }; saveSettings(); });
    head.addEventListener('dblclick', (e) => { if (e.target.closest('button')) return; S.dlgPos = null; saveSettings(); placeDlg(); });
    addEventListener('resize', debounce(() => { if (!dlg.hidden) placeDlg(); }, 150));

    // Ajustes
    $('#btn-settings').addEventListener('click', () => openSettings());
    $('#btn-engine-cfg').addEventListener('click', () => openSettings(true));
    $$('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
    $('#ia-provider').addEventListener('change', (e) => fillIaFields(e.target.value));
    $('#btn-set-save').addEventListener('click', (e) => { e.preventDefault(); saveSettingsForm(); });
    $('#btn-ia-test').addEventListener('click', async () => {
      const out = $('#ia-test-out'); out.style.color = ''; out.textContent = 'Probando…'; const c = formIaCfg();
      try { const raw = await llm('Respondes solo con JSON válido.', 'Devuelve exactamente {"ok":true}', { maxTokens: 50 }, c); parseJSON(raw); out.textContent = `Conexión correcta con ${c.pre.name} · ${c.model}.`; out.style.color = 'var(--ok)'; }
      catch (e) { out.textContent = e.message; out.style.color = 'var(--err)'; }
    });
    $$('[data-use-engine]').forEach((b) => b.addEventListener('click', () => { S.engine = b.dataset.useEngine; saveSettings(); applySettings(); toast(`Motor: ${engineName()}.`); if (st.book && !dlg.hidden) renderDialog(); }));
    $('#btn-theme').addEventListener('click', () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; S.theme = t; saveSettings(); applySettings(); });
    $('#btn-keys').addEventListener('click', () => $('#dlg-keys').showModal());

    // Edición bilingüe
    $$('[data-export]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.export;
      if (k === 'html-inter') exportHTML('inter'); else if (k === 'html-side') exportHTML('side');
      else if (k === 'pdf-inter') exportPDF('inter').catch((e) => toast(e.message)); else if (k === 'pdf-side') exportPDF('side').catch((e) => toast(e.message));
      else if (k === 'md') exportMD(); else if (k === 'glossary') exportGlossary();
    }));
    $('#btn-trall').addEventListener('click', translateAll);
    $('#btn-trall-stop').addEventListener('click', () => { if (st.trall) st.trall.stop = true; });
    ['#cmd-test', '#cmd-glo', '#cmd-gauto'].forEach((s) => $(s).addEventListener('change', updateCmd));
    $('#btn-cmd-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#cmd-text').textContent); toast('Comando copiado.'); } catch { toast('No se pudo copiar.'); } });

    // Teclado
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { hideSelpop(); if (pop) hidePop(); }
      const tag = (e.target.tagName || '').toLowerCase();
      if (['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.ctrlKey && e.key.toLowerCase() === 'o') { e.preventDefault(); fileIn.click(); return; }
      if (e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); openSettings(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ' && tag === 'button') return;
      switch (e.key) {
        case ' ': if (st.book) { e.preventDefault(); togglePlay(); } break;
        case 'ArrowRight': if (st.book) { e.preventDefault(); go(1); } break;
        case 'ArrowLeft': if (st.book) { e.preventDefault(); go(-1); } break;
        case 't': case 'T': toggleDlg(); break;
        case 'e': case 'E': sayOnce('es'); break;
        case 'k': case 'K': toggleKw(); break;
        case 'v': case 'V': { const order = ['original', 'inter', 'side']; S.view = order[(order.indexOf(S.view) + 1) % 3]; saveSettings(); applyView(); toast('Vista: ' + { original: 'original', inter: 'intercalada', side: 'lado a lado' }[S.view]); break; }
        case '?': $('#dlg-keys').showModal(); break;
        default:
      }
    });
    addEventListener('beforeunload', () => { if (synth) synth.cancel(); });
  }

  /* ───────────── Inicio ───────────── */
  function init() {
    if (synth) { synth.cancel(); loadVoices(); if (synth.addEventListener) synth.addEventListener('voiceschanged', loadVoices); else synth.onvoiceschanged = loadVoices; }
    else status('Este navegador no tiene síntesis de voz: podrás leer y traducir, pero no escuchar.', 'error');
    if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    fillLangSelect(); applySettings(); applyView(); bind(); renderGlossaryCount(); updateTrallText();
  }
  init();
})();
