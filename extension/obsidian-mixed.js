// Obsidian Interactive Markdown: the prose of a chat stays Markdown, and every Intelligent UI card
// that runs becomes one HTML file beside the note, embedded where the card stood with
// ![[assets/card-....html]]. Each of those files carries what it needs to run on its own: the
// card's own program (model_dil_v2), the pictures it shows, the styles, and dil-render.js itself.
// The program is the one the HTML export runs (mountLive, the same runtime and the same markup),
// so nothing of the interaction is implemented twice; a card without controls, or one whose
// program cannot run, stays a static figure in the note and says why.
(function obsidianMixed(root) {
  'use strict';
  const I18n = root.ChatExportI18n || (typeof module !== 'undefined' ? require('./i18n.js') : null), t = I18n.t;
  const escapeHtml = text => String(text ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
  // JSON inside <script type="application/json">: nothing in it can end the element.
  const jsonScript = value => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  // Inline code that writes markup of its own (the AppBlock frames) would end the <script> that
  // holds it, so the closing tag is written broken and the parser reads on to the real one.
  const inlineScript = code => String(code).replace(/<\/script/gi, '<\\/script');
  const safeName = id => String(id).replace(/[^\w-]/g, '_');
  // A card's place in the Markdown while the export is put together: the message it belongs to
  // and the index of its segment there (the file's own name is decided later, once it is written).
  const cardToken = (id, index) => `\u0000MCARD:${id}:${index}\u0000`;
  const TOKEN_RE = /\u0000MCARD:([^\u0000:]+):(\d+)\u0000/g;
  const dataUrl = blob => new Promise((done, fail) => {const reader = new root.FileReader();reader.onload = () => done(String(reader.result));reader.onerror = () => fail(reader.error);reader.readAsDataURL(blob);});
  // A name that the export does not use yet ("card-x-1.html", "card-x-1-2.html").
  function freePath(wanted, taken) {
    const dot = wanted.lastIndexOf('.'), base = dot > 0 ? wanted.slice(0, dot) : wanted, ext = dot > 0 ? wanted.slice(dot) : '';
    let path = wanted;
    for (let n = 2; taken.has(path) && n <= 40; n++) path = `${base}-${n}${ext}`;
    taken.add(path);
    return path;
  }
  // The card's own controls decide whether it needs its program: one with none (a chart, a
  // diagram, a picture list) stays a figure in the note, and the note keeps being editable text.
  // Every control the live markup draws is listed: a static tree has no handler numbers yet
  // (data-on), so a segmented control or a button must be recognized by its <button> element.
  const LIVE_MARK = /\sdata-on=|\sdata-form=|\sdata-submit\b|<button\b|<input\b|<select\b|<textarea\b|role="(?:button|checkbox|radio|tab)"/;
  function isInteractive(tree, opts = {}) {
    const R = root.ChatExportDilRender;
    if (!tree || !R?.toHtml) return false;
    try {return LIVE_MARK.test(R.toHtml(tree, {live:true, image:opts.image}));} catch {return false;}
  }
  // A figure with a vector source (a chart, a diagram drawn as <svg>) is saved as SVG; the rest of
  // a card is a DOM layout with no vector source, which is kept as the PNG the extension draws.
  function figureOf(tree, opts = {}) {
    const R = root.ChatExportDilRender;
    if (!tree || !R?.toHtml) return {kind:'none'};
    let html;
    try {html = R.toHtml(tree, {image:opts.image});} catch {return {kind:'none'};}
    const drawings = (html.match(/<svg[\s\S]*?<\/svg>/g) || []).filter(svg => svg.length > 400 && /viewBox=|width="\d/.test(svg));
    if (!drawings.length) return {kind:'png'};
    return {kind:'svg', text:`<?xml version="1.0" encoding="UTF-8"?>\n${drawings.sort((a, b) => b.length - a.length)[0]}`};
  }
  // Runs in the file itself (not in the extension): dil-render.js is above it, so the card is
  // mounted in the page's own document, with a host that only listens (a single card has no
  // sibling to share its state with, and nothing to size).
  function mountInPage() {
    var data = JSON.parse(document.getElementById('cx-card').textContent);
    function failed(message) {var note = document.getElementById('cx-error');if (!note) return;note.hidden = false;note.textContent = message;}
    var host = {postMessage:function (message) {
      if (!message) return;
      if (message.type === 'dil:ready') document.body.classList.add('cx-ready');
      else if (message.type === 'dil:error') failed(String(message.message || ''));
    }};
    try {globalThis.ChatExportDilRender.mountLive(data, document, host);}
    catch (e) {failed(String(e && e.message || e));}
  }
  const pageCss = () => `:root{color-scheme:light}
html,body{margin:0;padding:0;background:#fff;color:#0d0d0d}
body{padding:14px 16px 10px;font:16px/1.6 -apple-system,"Segoe UI",${I18n.cjkFonts()},system-ui,sans-serif;-webkit-text-size-adjust:100%}
body:not(.cx-ready) #root{display:none}body.cx-ready #cx-static{display:none}
#root,.cx-static{max-width:720px}
.cx-static .dil-root{width:auto;padding:0;background:transparent}
#root .dil-root{width:auto;padding:0;background:transparent}
.cx-error{margin:12px 0 0;padding:8px 12px;border:1px dashed #d8b4b4;border-radius:8px;background:#fff6f6;color:#a33;font-size:13px}
.cx-foot{margin:14px 0 0;padding-top:8px;border-top:1px solid rgba(13,13,13,.08);font-size:11px;line-height:1.6;color:#8f8f8f}
.cx-foot a{color:inherit}
@media print{.cx-foot{display:none}}`;
  // One card, one file. {dil, card, images, blocks, text, title, source, version, static}
  function cardPage(init) {
    const R = root.ChatExportDilRender;
    if (!R?.mountLive || !R?.source) throw Error(t('err.renderModule'));
    const data = {frame:0, card:Number(init.card) || 0, dil:init.dil, images:init.images || {}, blocks:init.blocks || {}, text:init.text || R.pageText()};
    const source = /^https?:/i.test(init.source || '') ? init.source : '';
    const foot = `${source ? `<a href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('mixed.sourceLink'))}</a> · ` : ''}Chat &amp; Intelligent UI Exporter for ChatGPT ${escapeHtml(init.version || '')}`;
    return `<!doctype html>
<html lang="${I18n.tag}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="generator" content="Chat &amp; Intelligent UI Exporter for ChatGPT ${escapeHtml(init.version || '')}">
<title>${escapeHtml(init.title || t('md.card'))}</title>
<style>${R.CARD_CSS}
${R.LIVE_CSS}
${pageCss()}</style>
</head>
<body>
<main id="root"></main>
<div id="cx-static" class="cx-static">${init.static || ''}</div>
<p class="cx-error" id="cx-error" hidden></p>
<footer class="cx-foot">${foot}</footer>
<script type="application/json" id="cx-card">${jsonScript(data)}</script>
<script>${inlineScript(R.source())}</script>
<script>(${mountInPage})();</script>
</body>
</html>
`;
  }
  // The pictures a card shows and the AppBlocks it runs, as the HTML export gives them to its
  // card frames: small copies as data: URLs (the file must run alone), blocks by invocation id.
  async function prepare(m) {
    const R = root.ChatExportDilRender, images = new Map();
    const pairs = [
      ...(m.smallImages instanceof Map ? m.smallImages : []),
      ...(m.uiImages || []).map(i => [i.url, i.blob]),
      ...(m.cardFiles || []).map(f => [`sandbox:${f.path}`, f.blob]),
    ];
    for (const [url, blob] of pairs) {
      if (!url || !blob || images.has(url)) continue;
      try {images.set(url, await dataUrl(blob));} catch {}
    }
    const blocks = m.dil ? R.appBlocks(m.dil, m.contentReferences) : [];
    const inCard = new Set();
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(walk);
      if (node.type === '__chatgptClientDefinedWidget' && node.props?.invocationId) inCard.add(node.props.invocationId);
      walk(node.children);
    })((m.segments || []).filter(s => s.kind === 'card').map(s => s.tree));
    return {
      images, image:src => images.get(src) || null,
      blocks:Object.fromEntries(blocks.filter(b => inCard.has(b.invocationId)).map(b => [b.invocationId, {id:b.id, title:b.title, language:b.language, content:b.content}])),
      cards:(m.segments || []).filter(s => s.kind === 'card' && s.tree),
    };
  }
  // How many cards came before this segment: the card's index in its message's program, which is
  // what mountLive draws (cards[init.card]).
  const cardOrder = (segments, index) => (segments || []).slice(0, index).filter(s => s.kind === 'card').length;
  // The card as HTML, ready to be written: the same markup the HTML export keeps for printing.
  const staticCopy = (seg, prepared) => {
    const R = root.ChatExportDilRender;
    try {return `<div class="dil-root">${R.toHtml(seg.tree, {live:true, image:prepared.image})}</div>`;} catch {return '';}
  };
  // Replaces the card tokens of the export's Markdown with ![[assets/card-....html]] and returns
  // the files to write beside the note. input: {md, items, assets, title, url, version}
  async function build(input) {
    const R = root.ChatExportDilRender;
    if (!R?.mountLive || !R?.source) throw Error(t('err.renderModule'));
    const items = new Map((input.items || []).map(m => [m.id, m])), prepared = new Map();
    for (const [id, m] of items) if ((m.segments || []).some(s => s.kind === 'card' && s.tree)) prepared.set(id, await prepare(m));
    const taken = new Set((input.assets || []).map(a => a.path)), files = [], stats = {cards:0, files:0, bytes:0, missing:0};
    const md = String(input.md ?? '').replace(TOKEN_RE, (token, id, index) => {
      const m = items.get(id), p = prepared.get(id), seg = m?.segments?.[Number(index)];
      if (!m || !seg || !p) {stats.missing++;return '';}
      const card = cardOrder(m.segments, Number(index));
      const path = freePath(`assets/card-${safeName(id)}-${card + 1}.html`, taken);
      const html = cardPage({dil:m.dil, card, images:Object.fromEntries(p.images), blocks:p.blocks, text:R.pageText(),
        title:input.title, source:input.url, version:input.version, static:staticCopy(seg, p)});
      const blob = new root.Blob([html], {type:'text/html;charset=utf-8'});
      files.push({path, blob, messageId:id, kind:'card-html'});
      stats.cards++;stats.bytes += blob.size;
      return `![[${path}]]`;
    });
    stats.files = files.length;
    return {md, files, stats};
  }
  // One card alone (a button beside the message in the sidebar): {message, index, title, url, version}
  async function one(input) {
    const m = input.message, seg = (m?.segments || [])[input.index];
    if (!seg || seg.kind !== 'card') throw Error(t('mixed.noCard'));
    if (!m.dil?.code) throw Error(t('mixed.noProgram'));
    const p = await prepare(m), R = root.ChatExportDilRender, card = cardOrder(m.segments, input.index);
    return {html:cardPage({dil:m.dil, card, images:Object.fromEntries(p.images), blocks:p.blocks, text:R.pageText(),
      title:input.title, source:input.url, version:input.version, static:staticCopy(seg, p)}), card:card + 1};
  }
  const api = {build, one, cardPage, prepare, cardToken, isInteractive, figureOf, staticCopy, cardOrder, TOKEN_RE};
  root.ChatExportMixed = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);