// Obsidian Interactive Markdown (the mixed export): the prose stays Markdown that can be edited,
// and every card whose program has controls becomes one HTML file of its own, embedded where the
// card stood. The files are written by the panel's own export pass, so this also checks that the
// ZIP-shaped assets and the note still line up.
const {test} = require('./private-fixtures.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {JSDOM, I18n} = require('../scripts/i18n-env.cjs');
const render = require('../extension/dil-render');
require('../extension/i18n.js');
const mixed = require('../extension/obsidian-mixed.js');
const {runExport} = require('../scripts/edge-harness.cjs');
globalThis.ChatExportDilRender = render;

const exec = (code, scope) => vm.runInNewContext(code, {...scope}, {timeout:2000});
// A card with a slider and the number it changes (the shape ChatGPT's compiler emits).
const SLIDER = 'DIL.render(__dil.jsx(()=>{const [n,setN]=DIL.useState(3,{key:"n"});return __dil.jsx("box",{"gap":1},__dil.jsx("text",null,"Monthly payment"),__dil.jsx("title",null,String(n*100)),__dil.jsx("slider",{min:1,max:5,step:1,value:n,onChange:setN}))}))';
// A card that only draws: no controls, so it stays a figure in the note.
const DRAWING = 'DIL.render(__dil.jsx("box",{"gap":1},__dil.jsx("text",null,"A quiet statement"),__dil.jsx("divider",null)))';
const conversation = (code) => ({
  conversation_id: 'chat', title: 'Mixed export', current_node: 'c',
  mapping: {
    a: {parent: null, children: ['b'], message: {id: 'a', author: {role: 'user'}, content: {content_type: 'text', parts: ['Show me a card']}}},
    b: {parent: 'a', children: ['c'], message: {id: 'b', author: {role: 'assistant'}, content: {content_type: 'text', parts: ['Here is a card']}, metadata: {model_dil_v2: {code, constants: {}, fallbackMarkdown: 'fallback text', requiredComponents: []}}}},
    c: {parent: 'b', children: [], message: {id: 'c', author: {role: 'assistant'}, content: {content_type: 'text', parts: ['And that is all.']}}},
  },
});

test('a card with controls is written as ![[assets/card-....html]], the prose stays Markdown', async () => {
  const out = await runExport(conversation(SLIDER), {mode: 'mixed'});
  assert.deepEqual(out.errors, []);
  assert.match(out.md, /^!\[\[assets\/card-b-1\.html\]\]$/m, out.md);
  // The words of the answers around it keep their place, and the note is still plain Markdown.
  assert.match(out.md, /!\[\[assets\/card-b-1\.html\]\][\s\S]*And that is all\./);
  assert.match(out.md, /^## /m);
  assert.ok(out.files.has('assets/card-b-1.html'));
  assert.match(out.filename, /\.zip$/, 'the ZIP is the fallback when the Obsidian module is missing');
});

test('each card file carries its program, its styles, its words and nothing from the web', async () => {
  const out = await runExport(conversation(SLIDER), {mode: 'mixed'});
  const html = out.files.get('assets/card-b-1.html');
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<style>[\s\S]*\.dil-root[\s\S]*<\/style>/);
  assert.match(html, /id="cx-card"/);
  assert.match(html, /"card":0/);
  assert.match(html, /__dil\.jsx/);
  assert.match(html, /mountLive/);
  assert.match(html, /ChatExportDilRender = api|root\.ChatExportDilRender/);
  assert.match(html, /id="cx-static"/, 'a still copy for a viewer that runs no scripts');
  assert.doesNotMatch(html, /<script[^>]+src=/, 'no script is loaded from anywhere');
  assert.doesNotMatch(html, /<(?:img|iframe)[^>]+src="https?:/);
  assert.match(html, /^<!doctype html>\n<html lang="[^"]+">/, 'one document, its own doctype');
  // The runtime writes markup in its own strings; the page must still parse it as one script.
  const parsed = new JSDOM(html, {runScripts: 'outside-only'});
  const scripts = [...parsed.window.document.querySelectorAll('script')];
  assert.equal(scripts.length, 3, 'the data, dil-render and the mount call');
  assert.match(scripts[1].textContent, /\)\(globalThis\);\s*$/, 'dil-render is written whole');
  assert.ok(scripts[1].textContent.length > 100000);
  parsed.window.close();
});

test('the card file runs on its own: the slider changes the number', async () => {
  const out = await runExport(conversation(SLIDER), {mode: 'mixed'});
  const html = out.files.get('assets/card-b-1.html');
  const dom = new JSDOM(html, {runScripts: 'dangerously', pretendToBeVisual: true});
  const w = dom.window;
  await new Promise(r => setTimeout(r, 50));
  const root = w.document.getElementById('root');
  assert.ok(w.document.body.classList.contains('cx-ready'), 'the card reported that it runs');
  assert.match(root.textContent, /300/, root.textContent);
  const slider = root.querySelector('input[type="range"]');
  assert.ok(slider, 'the slider is a real control, not a picture');
  assert.equal(slider.value, '3');
  slider.value = '5';
  slider.dispatchEvent(new w.Event('input', {bubbles: true}));
  await new Promise(r => setTimeout(r, 30));
  assert.match(w.document.getElementById('root').textContent, /500/, w.document.getElementById('root').textContent);
  dom.window.close();
});

// A card whose only controls are the kinds ChatGPT draws as buttons: a segmented control (pick one
// of a few) and a plain button that changes a state. Neither carries a data-on number in the static
// tree, so they must be recognized by their markup.
const PICK = 'DIL.render(__dil.jsx(()=>{const [v,setV]=DIL.useState("a",{key:"v"});return __dil.jsx("box",{"gap":2},__dil.jsx("text",null,"Pick a plan"),__dil.jsx("segmented-control",{value:v,options:["a","b"],onChange:setV}),__dil.jsx("text",null,"Chosen: "+v))}))';
const BUTTON = 'DIL.render(__dil.jsx(()=>{const [n,setN]=DIL.useState(0,{key:"n"});return __dil.jsx("box",{"gap":2},__dil.jsx("text",null,"Count "+n),__dil.jsx("button",{onClick:()=>setN(n+1)},"Add one"))}))';
const treeOf = code => render.evaluate({code, constants: {}}, exec);

test('buttons are controls too: a segmented control or a button makes the card interactive', async () => {
  assert.equal(mixed.isInteractive(treeOf(PICK)), true, 'segmented control');
  assert.equal(mixed.isInteractive(treeOf(BUTTON)), true, 'button');
  const out = await runExport(conversation(PICK), {mode: 'mixed'});
  assert.deepEqual(out.errors, []);
  assert.match(out.md, /^!\[\[assets\/card-b-1\.html\]\]$/m, out.md);
  assert.ok(out.files.has('assets/card-b-1.html'));
  assert.ok(![...out.files.keys()].some(name => /^assets\/card-b-1\.(png|svg)$/.test(name)), 'not a still figure');
});

test('the card file runs on its own: picking another option updates the card', async () => {
  const out = await runExport(conversation(PICK), {mode: 'mixed'});
  const dom = new JSDOM(out.files.get('assets/card-b-1.html'), {runScripts: 'dangerously', pretendToBeVisual: true});
  const w = dom.window;
  await new Promise(r => setTimeout(r, 50));
  const root = w.document.getElementById('root');
  assert.ok(w.document.body.classList.contains('cx-ready'), 'the card reported that it runs');
  const text = () => w.document.getElementById('root').textContent.replace(/\s+/g, ' ');
  assert.match(text(), /Chosen: a/, text());
  const buttons = [...root.querySelectorAll('button.seg-opt')];
  assert.equal(buttons.length, 2, 'the options are buttons');
  buttons[1].click();
  await new Promise(r => setTimeout(r, 30));
  assert.match(text(), /Chosen: b/, text());
  dom.window.close();
});

test('a card without controls is a figure in the note, and a failing one says why', async () => {
  const still = await runExport(conversation(DRAWING), {mode: 'mixed'});
  assert.doesNotMatch(still.md, /!\[\[assets\/card-/, still.md);
  assert.match(still.md, /A quiet statement/);
  assert.ok([...still.files.keys()].some(name => /^assets\/card-b-1\.(svg|png)$/.test(name)), [...still.files.keys()].join());
  // A program that throws: its text stays, with the reason and a link back to the chat.
  const broken = await runExport(conversation('DIL.render(__dil.jsx("box",null,notDefinedAnywhere))'), {mode: 'mixed'});
  assert.doesNotMatch(broken.md, /!\[\[assets\/card-/, broken.md);
  assert.match(broken.md, /^> ⚠ .*notDefinedAnywhere[\s\S]*chatgpt\.com\/c\/chat/m, broken.md);
});

test('a figure with a vector source is saved as SVG; a plain layout stays PNG', () => {
  const paths = Array.from({length: 12}, (_, i) => ({type: 'path', props: {d: `M${i} 0 L${i + 5} 10 L${i + 2} 20 Z`, fill: '#3a83f7'}, children: []}));
  const drawing = {type: 'box', props: {}, children: [{type: 'svg', props: {viewBox: '0 0 120 40', width: '100%'}, children: paths}]};
  const svg = mixed.figureOf(drawing);
  assert.equal(svg.kind, 'svg');
  assert.match(svg.text, /^<\?xml /);
  assert.match(svg.text, /<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg.text, /viewBox="0 0 120 40"/);
  const plain = mixed.figureOf({type: 'box', props: {}, children: [{type: 'text', props: {}, children: ['just words']}]});
  assert.equal(plain.kind, 'png');
});

test('controls are what makes a card interactive; links and charts are not', () => {
  const slider = {type: 'slider', props: {}, children: []};
  assert.equal(mixed.isInteractive({type: 'box', props: {}, children: [slider]}), true);
  assert.equal(mixed.isInteractive({type: 'box', props: {}, children: [{type: 'text', props: {}, children: ['words']}]}), false);
  assert.equal(mixed.isInteractive({type: 'link', props: {href: 'https://example.com'}, children: ['a page']}), false);
  assert.equal(mixed.isInteractive(null), false);
});

test('the card page keeps the words of the picked language', () => {
  const before = I18n.locale;
  try {
    I18n.setLocale('en');
    const one = {type: 'box', props: {}, children: [{type: 'text', props: {}, children: ['words']}]};
    const page = mixed.cardPage({dil: {code: DRAWING, constants: {}}, card: 0, images: {}, blocks: {}, text: render.pageText(), title: 't', source: 'https://chatgpt.com/c/chat', version: '1.5.0', static: mixed.staticCopy({tree: one}, {image: () => null})});
    assert.match(page, /Original chat/);
    assert.match(page, /chatgpt\.com\/c\/chat/);
    assert.match(page, /<div class="dil-root">/);
  } finally {I18n.setLocale(before);}
});

test('the mixed export leaves the other exports as they were', async () => {
  const zip = await runExport(conversation(SLIDER));
  assert.ok(zip.files.has('assets/card-b-1.png'), [...zip.files.keys()].join());
  assert.match(zip.md, /!\[[^\]]*\]\(assets\/card-b-1\.png\)/);
  assert.doesNotMatch(zip.md, /!\[\[/);
});