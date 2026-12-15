// Checks the Obsidian Interactive Markdown export in a real Chrome: the new kind is in the sidebar
// and turns the button into 保存到 Obsidian | 打开, and a card file the export writes runs on its own
// (it is opened straight from disk, its slider moved, its number read).
//   node scripts/mixed-check.cjs [outDir]
// The card files come from the panel's own export pass (scripts/edge-harness.cjs), so what is opened
// here is what the user gets. Exit code 1 if a check fails.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const puppeteer = require('puppeteer-core');
const root = path.join(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'tmp/mixed-check'));
const executablePath = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => p && fs.existsSync(p));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const failures = [];const check = (ok, what) => {console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);if (!ok) failures.push(what);};

// A card with the controls a real one has: a slider, a segmented choice and the number they change.
const CARD = `DIL.render(__dil.jsx(()=>{
  const [years,setYears]=DIL.useState(10,{key:"years"});
  const [rate,setRate]=DIL.useState(4,{key:"rate"});
  const monthly=Math.round(120000*(rate/100/12)/(1-Math.pow(1+rate/100/12,-years*12)));
  return __dil.jsx("box",{"gap":3},__dil.jsx("title",null,"Mortgage"),__dil.jsx("text",null,"A 120 000 loan, paid monthly"),
    __dil.jsx("segmented-control",{value:String(years),options:["5","10","20"],onChange:e=>setYears(Number(e))}),
    __dil.jsx("slider",{min:1,max:8,step:0.5,value:rate,onChange:e=>setRate(Number(e))}),
    __dil.jsx("text",null,"Interest "+rate+"% a year"),
    __dil.jsx("title",null,String(monthly)+" a month"))}))`;
const conversation = {conversation_id:'mixed-demo', title:'Mortgage card', current_node:'b', mapping:{
  a:{parent:null, children:['b'], message:{id:'a', create_time:1790000000, author:{role:'user'}, content:{parts:['Show me the mortgage card']}}},
  b:{parent:'a', children:[], message:{id:'b', create_time:1790000000, author:{role:'assistant'}, content:{content_type:'text', parts:['Here it is']}, metadata:{model_dil_v2:{code:CARD, constants:{}, requiredComponents:[], fallbackMarkdown:'the mortgage card'}}}},
}};
const chatPage = title => `<!doctype html><html class="light"><head><meta charset="utf-8"><title>${title}</title><style>
body{margin:0;font:15px/1.6 system-ui;background:#fff;color:#0d0d0d}
nav{position:fixed;left:0;top:0;bottom:0;width:260px;background:#f9f9f9;padding:12px;box-sizing:border-box}
main{margin-left:260px;padding:24px 0 160px}.col{max-width:760px;margin:0 auto;padding:0 24px}
.u{background:#f4f4f4;border-radius:18px;padding:10px 16px;margin:16px 0 16px auto;max-width:70%}
form{position:fixed;bottom:28px;left:calc(260px + (100vw - 260px - 768px) / 2);width:768px}
[data-composer-body]{border:1px solid #ccc;border-radius:28px;padding:13px 20px;background:#fff}
</style></head><body><nav><b>ChatGPT</b><p>${title}</p></nav><main><div class="col">
<div class="u" data-message-id="q">Show me the mortgage card</div><div data-message-id="a">Here it is</div></div></main>
<form data-chatgpt-composer=""><div data-composer-body=""><div contenteditable="true" role="textbox" data-composer-markdown="" aria-label="Ask ChatGPT">询问任何问题</div></div></form></body></html>`;

(async () => {
  if (!executablePath) throw Error('Chrome not found; set CHROME_PATH');
  require('./out-dir.cjs')(out, {fallback:!process.argv[2]});fs.mkdirSync(path.join(out, 'card'), {recursive:true});
  // 1. The card files, written by the export pass itself (jsdom), then opened in Chrome.
  const {runExport} = require('./edge-harness.cjs');
  const exported = await runExport(conversation, {mode:'mixed'});
  const notes = exported.md, cardName = [...exported.files.keys()].find(n => /^assets\/card-b-1\.html$/.test(n));
  check(!!cardName, 'the export writes assets/card-b-1.html');
  check(new RegExp(`!\\[\\[${cardName}\\]\\]`).test(notes), `the note embeds it: ${JSON.stringify(notes.split('\n').find(l => l.startsWith('![[')))}`);
  const cardPath = path.join(out, 'card', 'card-b-1.html');
  fs.writeFileSync(cardPath, exported.files.get(cardName));
  fs.writeFileSync(path.join(out, 'card', 'conversation.md'), notes);

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mixed-check-'));
  const browser = await puppeteer.launch({executablePath, headless:true, pipe:true, userDataDir:profile, enableExtensions:[path.join(root, 'extension')], args:['--allow-file-access-from-files', '--window-size=1200,900'], defaultViewport:{width:1200, height:900}});
  try {
    // 2. The card file alone, straight from disk.
    const page = await browser.newPage();
    const errors = [];page.on('pageerror', e => errors.push(e.message));
    await page.goto('file://' + cardPath.replace(/\\/g, '/'));
    await sleep(600);
    const state = await page.evaluate(() => ({ready:document.body.classList.contains('cx-ready'), text:document.getElementById('root').textContent, inputs:document.querySelectorAll('#root input').length, first:document.querySelector('#root')?.firstElementChild?.className || ''}));
    check(state.ready, 'the card runs in the file on its own (no extension around it)');
    check(state.inputs > 0, `its controls are real controls (${state.inputs} inputs)`);
    check(/a month/.test(state.text), 'it shows the number it computes');
    const before = state.text.match(/(\d[\d ]*) a month/)?.[1];
    await page.evaluate(() => {const s = document.querySelector('#root input[type="range"]');s.value = '8';s.dispatchEvent(new Event('input', {bubbles:true}));});
    await sleep(300);
    const after = await page.evaluate(() => document.getElementById('root').textContent.match(/(\d[\d ]*) a month/)?.[1]);
    check(before && after && before !== after, `moving the slider changes the number (${before} → ${after})`);
    await page.screenshot({path:path.join(out, 'card-file.png'), fullPage:true});
    check(errors.length === 0, `no script error in the card file${errors.length ? ': ' + errors.join('; ') : ''}`);
    await page.close();

    // 3. The sidebar of the real extension: the kind is offered and the button becomes the pill.
    const worker = await browser.waitForTarget(t => t.type() === 'service_worker' && t.url().endsWith('/background.js'), {timeout:15000});
    const sw = await worker.worker();
    await sw.evaluate(() => chrome.storage.local.set({exportKind:'mixed', htmlManifest:true, uiFolder:true}));
    const chat = await browser.newPage();
    await chat.setRequestInterception(true);
    chat.on('request', r => {
      const u = new URL(r.url());
      if (u.host !== 'chatgpt.com') return r.continue();
      if (u.pathname === '/api/auth/session') return r.respond({status:200, contentType:'application/json', body:'{"accessToken":"t"}'});
      if (u.pathname.startsWith('/backend-api/conversation/')) return r.respond({status:200, contentType:'application/json', body:JSON.stringify(conversation)});
      if (u.pathname.startsWith('/backend-api/')) return r.respond({status:200, contentType:'image/png', body:PNG});
      return r.respond({status:200, contentType:'text/html; charset=utf-8', body:chatPage('Mortgage card')});
    });
    await chat.goto('https://chatgpt.com/c/mixed-demo');
    await chat.waitForSelector('[data-archive-owned="fast-text-dock"]', {timeout:10000});
    await sleep(1200);
    // The reader's own way in: 选择消息 on the buttons beside the input box.
    await chat.evaluate(() => document.querySelector('[data-archive-owned="fast-text-dock"]').shadowRoot.getElementById('dSelect').click());
    const sidebar = () => chat.evaluate(() => {const h = document.querySelector('[data-archive-owned="fast-text"]'), r = h?.shadowRoot;if (!r) return null;
      return {open:!h.hidden, kinds:[...r.querySelectorAll('select#kind option')].map(o => o.value), value:r.getElementById('kind')?.value, pill:r.getElementById('exportPill')?.textContent, file:r.getElementById('fname')?.textContent, status:r.getElementById('status')?.textContent};});
    let side = await sidebar();
    for (let i = 0; i < 60 && !(side?.file && side.open); i++) {await sleep(250);side = await sidebar();}
    check(!!side && side.kinds.includes('mixed'), `the sidebar offers the mixed kind (${side ? side.kinds.join(', ') : 'no sidebar'})`);
    check(!!side && side.value === 'mixed', 'the sidebar starts on the kind the settings hold');
    check(!!side && /保存|Save/.test(side.pill || ''), `the button is the Obsidian pill (${side?.pill?.trim()})`);
    check(!!side && /\.md/.test(side.file || ''), `the file line says .md (${side?.file?.trim()})`);
    await chat.screenshot({path:path.join(out, 'sidebar-kinds.png')});
    await chat.close();
  } finally {await browser.close();}
  console.log(failures.length ? `\n${failures.length} check(s) failed` : `\nall checks passed · ${out}`);
  process.exit(failures.length ? 1 : 0);
})().catch(e => {console.error('MIXED CHECK CRASH', e);process.exit(1);});