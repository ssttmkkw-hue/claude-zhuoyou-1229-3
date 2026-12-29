/* 用本机 Chrome 的调试协议做端到端检查，无第三方依赖。用法：node test/browser.mjs [截图目录]，CHROME 可指定浏览器路径 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), 'yeshi-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + dir, 'about:blank'], { stdio: 'ignore' });
let port; for (let i = 0; i < 100 && !port; i++) { await wait(100); try { port = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} }
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
let id = 0; const pend = new Map(), errors = [], external = [];
let origin = 'file:';
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.id) { pend.get(d.id)(d); pend.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description);
  if (d.method === 'Network.requestWillBeSent' && !/^(file|data|http:\/\/127)/.test(d.params.request.url)) external.push(d.params.request.url);
};
const cdp = (method, params = {}) => new Promise(r => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async x => { const r = (await cdp('Runtime.evaluate', { expression: x, returnByValue: true })).result; if (r.exceptionDetails) throw Error(r.exceptionDetails.exception.description); return r.result.value; };
const nav = async u => { await cdp('Page.navigate', { url: u }); await wait(400); };
const size = (w, h) => cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
const shot = async n => { if (shots) writeFileSync(join(shots, n + '.png'), Buffer.from((await cdp('Page.captureScreenshot')).result.data, 'base64')); };
const tapAt = async (x, y, n = 1) => { for (let k = 0; k < n; k++) for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
const tap = async (sel, n = 1) => {
  const b = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,hit:e.contains(document.elementFromPoint(x,y))}})()`);
  assert.ok(b, '找不到 ' + sel); assert.ok(b.hit, '被遮挡 ' + sel); await tapAt(b.x, b.y, n);
};
const game = () => js(`JSON.parse(localStorage.getItem('yeshi.game'))`);
const layout = async (name, fit) => {
  const r = await js(`(()=>{const W=innerWidth,bad=[];const m=document.querySelector('#modal button')?'#modal':'#app';
   document.querySelectorAll(m+' button,'+m+' input').forEach(e=>{const b=e.getBoundingClientRect();if(b.height<43.9||b.width<43.9||b.left<0||b.right>W+.1)bad.push(e.textContent+Math.round(b.width)+'x'+Math.round(b.height))});
   document.querySelectorAll('.opt,.tip,.chip,.rh,.acts button,.tb').forEach(e=>{if(e.scrollWidth>e.clientWidth+1)bad.push('溢出:'+e.textContent)});
   return{dbg:[...document.querySelectorAll('main,.top,.chips,.board,.tray,.tray>*,.row')].map(e=>e.className+e.getBoundingClientRect().height).join(),bad,sw:document.documentElement.scrollWidth-W,sh:document.documentElement.scrollHeight-innerHeight}})()`);
  assert.deepEqual(r.bad, [], name); assert.ok(r.sw <= 0, name + ' 横向溢出'); if (fit) assert.ok(r.sh <= 0, name + ' 需滚动 ' + r.sh + ' ' + r.dbg);
};
const ok = m => console.log('✔ ' + m);
const SIZES = [[390, 844], [390, 664], [320, 568], [360, 640], [375, 667], [430, 932], [1280, 800]];
let server, code = 0;
try {
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Network.enable');
  await size(390, 844);
  const url = pathToFileURL(join(root, 'index.html')).href; await nav(url);
  assert.deepEqual(await js(`['roll','pick','pass','mark','pen','lock','end'].filter(k=>Sound.play(k)!==true)`), []); assert.equal(await js(`Sound.play('none')`), false);
  for (const [w, h] of SIZES) { await size(w, h); await wait(60); await layout('首页' + w, true); if (w < 500) await shot('home-fold-' + w + 'x' + h); }
  await tap('[data-a=hist]'); assert.match(await js(`document.querySelector('.dlg').textContent`), /还没有打完/); await tap('[data-a=close]'); await wait(220);
  await tap('[data-a=setup]');
  for (const [w, h] of SIZES) { await size(w, h); await wait(60); await layout('首页设置' + w); if (w < 500) await shot('home-' + w + "x" + h); }
  await size(390, 844);
  await js(`document.querySelector('#seed').focus()`); await cdp('Input.insertText', { text: 'demo-<1>' });
  await tap('[data-k=opp][data-v="4"]'); await tap('[data-a=new]');
  for (let i = 0; i < 5; i++) {
    for (const [w, h] of SIZES) { await size(w, h); await wait(40); await layout('教程' + i + w); }
    await size(390, 844); await wait(210);
    if (i === 1 || i === 2) { assert.ok(await js(`document.querySelector('[data-a=tnext]').disabled`)); await tap('[data-a=try]'); await wait(220); }
    await shot('tut-' + i); await tap('[data-a=tnext]');
  }
  await wait(400); assert.equal((await game()).seed, 'DEMO1'); ok('首页、种子输入、首局教程（五步，两步亲手划）');

  let g, tested = {}, n = 0;
  while ((g = await game())) {
    assert.ok(n++ < 400);
    if (g.phase === 'ready') {
      if (!tested.lay && g.turn >= 4) { for (const [w, h] of SIZES) { await size(w, h); await wait(40); await layout('待掷' + w, true); await shot('ready-' + w + "x" + h); } await size(390, 844); tested.lay = 1; }
      await tap('[data-a=roll]', 3); await wait(420);
      const q = await game(); assert.equal(q.phase, 'white'); assert.equal(q.turn, g.turn); continue;
    }
    const mine = g.phase === 'color', o = await js(`[...document.querySelectorAll('.opt:not(:disabled)')].map(b=>[+b.dataset.r,+b.dataset.n])`);
    if (o.length) {
      const sel = `.opt[data-r="${o[0][0]}"][data-n="${o[0][1]}"]`;
      if (!tested[g.phase]) {
        const before = await js(`localStorage.getItem('yeshi.game')`);
        await tap(sel); assert.ok(await js(`!!document.querySelector('.cell.sel')`));
        for (const [w, h] of SIZES) { await size(w, h); await wait(40); await layout(g.phase + w, true); await shot(g.phase + '-' + w + "x" + h); }
        await size(390, 844); await tap('[data-a=undo]');
        assert.equal(await js(`!!document.querySelector('.sel')`), false); assert.equal(await js(`localStorage.getItem('yeshi.game')`), before);
        await tap(`[data-row="${o[0][0]}"]`); assert.ok(await js(`!!document.querySelector('.sel')`), '点行可选'); await tap('[data-a=undo]');
        ok((mine ? '彩骰' : '白骰') + '预览、撤回不改状态、整行点选'); tested[g.phase] = 1;
      }
      if (!tested.reload) { await tap(sel); await nav(url); await tap('[data-a=resume]'); await wait(320); assert.deepEqual(await game(), g); ok('刷新后续局，骰子与盘面不变'); tested.reload = 1; }
      if (mine && !g.marked && !tested.pen) {
        await tap('[data-a=ok]', 2); await wait(300); assert.equal((await game()).phase, 'color'); await shot('armed');
        await tap('[data-a=ok]'); await wait(450); assert.equal((await game()).players[0].pen, 1); ok('主动糊锅需二次确认，连点不误罚'); tested.pen = 1; continue;
      }
      // 只划跳格不多的，尽快但合理地推进；为触发上面的罚分测试，首个自家白骰先不划
      const skip = !tested.pen && g.active === 0 && g.phase === 'white';
      const best = await js(`(()=>{const f=b=>/跳(\\d+)/.test(b.textContent)?+RegExp.$1:0;const a=[...document.querySelectorAll('.opt:not(:disabled)')].sort((x,y)=>f(x)-f(y))[0];return[f(a),a.dataset.r,a.dataset.n]})()`);
      if (!skip && best[0] <= 3) await tap(`.opt[data-r="${best[1]}"][data-n="${best[2]}"]`);
    }
    await tap('[data-a=ok]', 3); await wait(420);
    if (await js(`document.querySelector('.tip')?.classList.contains('warn')||false`)) { await tap('[data-a=ok]'); await wait(420); }
    if (n >= 20 && !tested.sheet && await js(`!!document.querySelector('.chip')`)) { tested.sheet = 1; await tap('.chip'); await wait(50); for (const [w, h] of SIZES) { await size(w, h); await layout('计分纸' + w); } await size(390, 844); await shot('sheet'); await tap('[data-a=close]'); await wait(250); }
  }
  for (const k of ['white', 'color', 'reload', 'pen', 'lay', 'sheet']) assert.ok(tested[k], '未覆盖 ' + k);
  for (const [w, h] of SIZES) { await size(w, h); await wait(40); await layout('结算' + w); if (w < 500) await shot('over-' + w + "x" + h); }
  await size(390, 844);
  const b = JSON.parse(await js(`localStorage.getItem('yeshi.best')`)); assert.equal(b.games, 1); assert.equal(await js(`+document.querySelector('p.big').firstChild.data`), b.score);
  ok(`打完整局（5 人）并结算，得分 ${b.score}，纪录只记一次`);
  await tap('[data-a=again]', 2); await wait(400); g = await game(); assert.equal(g.seed, 'DEMO1'); assert.equal(g.turn, 0); assert.equal(g.players.length, 5); ok('同种子重试');
  await tap('[data-a=exit]'); await wait(50); await shot('exit'); await tap('[data-a=close]'); await wait(250); await tap('[data-a=exit]'); await tap('[data-a=leave]'); await wait(350);
  assert.ok(await js(`!!document.querySelector('[data-a=resume]')`));
  await tap('[data-a=new]'); await wait(50); await tap('[data-a=newok]'); await wait(400); assert.notEqual((await game()).seed, 'DEMO1');
  await tap('[data-a=exit]'); await tap('[data-a=drop]'); await wait(350); assert.equal(await game(), null); ok('退出确认：继续、保存、放弃；覆盖旧局确认；新局换种子');

  // 历史战绩：已打完 1 局，重玩用回同种子同设置；有存局时先确认，取消则不动
  await js(`(()=>{const h=JSON.parse(localStorage.getItem('yeshi.hist'));if(h.length!==1)throw Error('条数'+h.length);const o=[...Array(19)].map((_,i)=>({...h[0],seed:'OLDSEED'+i,humans:2,opp:3,names:['一二三四','五六七八'],rank:h[0].rank.map((x,j)=>({...x,name:['一二三四','五六七八','阿椒','老灶','小满'][j],rank:j<2?1:j+1}))}));localStorage.setItem('yeshi.hist',JSON.stringify(h.concat(o)))})()`);
  await nav(url); await tap('[data-a=hist]'); await wait(50);
  for (const [w, h] of SIZES) { await size(w, h); await wait(40); await layout('战绩' + w); assert.ok(await js(`document.querySelector('.dlg').getBoundingClientRect().bottom<=innerHeight&&document.querySelector('.hist').scrollWidth<=document.querySelector('.hist').clientWidth`)); await shot('hist-' + w + 'x' + h); } await size(390, 844);
  await tap('[data-a=replay]'); await wait(400); g = await game(); assert.equal(g.seed, 'DEMO1'); assert.equal(g.players.length, 5);
  await tap('[data-a=exit]'); await tap('[data-a=leave]'); await wait(350); await tap('[data-a=hist]'); await tap('[data-a=replay][data-i="3"]'); await tap('[data-a=close]'); await wait(250); assert.deepEqual(await game(), g);
  assert.equal(await js(`JSON.parse(localStorage.getItem('yeshi.cfg')).humans`), 1);
  await tap('[data-a=hist]'); await tap('[data-a=replay][data-i="3"]'); await tap('[data-a=newok]'); await wait(400); g = await game(); assert.equal(g.seed, 'OLDSEED2'); assert.deepEqual(g.players.map(p => p.name), ['一二三四', '五六七八', '阿椒', '老灶', '小满']);
  await tap('[data-a=exit]'); await tap('[data-a=drop]'); await wait(350); await tap('[data-a=setup]'); await tap('[data-k=humans][data-v="1"]'); ok('历史战绩：20 条列表、重玩、覆盖确认与取消');

  // 掌柜档，5 人局，处理器降速 4 倍时一次确认的耗时
  await tap('[data-k=opp][data-v="4"]'); await tap('[data-k=level][data-v=hard]'); assert.match(await js(`document.querySelector('.sum1').textContent`), /4 位掌柜电脑/);
  await tap('[data-a=new]'); await wait(400); await cdp('Emulation.setCPUThrottlingRate', { rate: 4 }); const took = [];
  for (let k = 0; k < 6; k++) { await tap('[data-a=roll]'); await wait(450); while (await js(`!!document.querySelector('[data-a=ok]')`)) { took.push(await js(`(()=>{const t=performance.now();document.querySelector('[data-a=ok]').click();return performance.now()-t})()`)); await wait(500); } }
  await cdp('Emulation.setCPUThrottlingRate', { rate: 1 }); assert.equal((await game()).turn, 6); took.sort((a, b) => b - a); const slow = took[1]; assert.ok(slow < 1500, '过慢 ' + took); // 去掉一次最大值，排除测试机停顿
  await tap('[data-a=exit]'); await tap('[data-a=drop]'); await wait(350); await tap('[data-k=opp][data-v="2"]'); await tap('[data-k=level][data-v=easy]'); ok(`掌柜档可用；降速 4 倍时 ${took.length} 次确认中第二慢 ${Math.round(slow)} 毫秒，最慢 ${Math.round(took[0])} 毫秒`);

  // 键盘：1–4 选行，退格撤回，回车掷骰与确认；焦点留在主按钮
  const key = async (k, code) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, windowsVirtualKeyCode: code, text: type === 'keyDown' && k.length === 1 ? k : k === 'Enter' && type === 'keyDown' ? '\r' : undefined }); };
  await tap('[data-a=new]'); await wait(400); await js('document.activeElement.blur()'); await key('Enter', 13); await wait(400);
  assert.equal((await game()).phase, 'white');
  await key('1', 49); assert.ok(await js(`!!document.querySelector('.cell.sel')`)); await key('Backspace', 8); assert.equal(await js(`!!document.querySelector('.cell.sel')`), false);
  await key('3', 51); await key('Enter', 13); await wait(450); assert.equal((await game()).players[0].rows[2].length, 1);
  assert.match(await js(`document.querySelector('[data-row="2"]').getAttribute('aria-label')`), /青蔬，绿行，已划 \d+，1 个记号，1 分/);
  await tap('[data-a=exit]'); assert.equal(await js(`document.querySelector('[data-a=sound]').textContent`), '声音：开'); await tap('[data-a=sound]');
  assert.equal(await js(`document.querySelector('[data-a=sound]').textContent`), '声音：关'); await tap('[data-a=drop]'); await wait(350); ok('键盘操作、读屏行说明、声音开关');

  // 同机多人：3 真人 + 1 电脑
  const bestBefore = await js(`localStorage.getItem('yeshi.best')`);
  await tap('[data-k=humans][data-v="3"]'); await tap('[data-k=opp][data-v="1"]');
  await js(`document.querySelector('[data-name="0"]').select()`); await cdp('Input.insertText', { text: '红豆' });
  await js(`document.querySelector('[data-name="1"]').select()`); await cdp('Input.insertText', { text: '一二三四' });
  for (const [w, h] of SIZES) { await size(w, h); await wait(40); await layout('多人首页' + w); await shot('multi-home-' + w + 'x' + h); } await size(390, 844);
  await tap('[data-a=new]'); await wait(400);
  let mt = {}, m = 0; await size(320, 568); // 全程最小屏，每一步都不得滚动
  while ((g = await game())) {
    assert.ok(m++ < 900); await layout('多人小屏第' + g.turn + '轮' + g.phase, true);
    if (g.handoff) {
      const kind = 'hand-' + g.phase;
      assert.equal(await js(`document.querySelectorAll('.opt,.cell.can').length`), 0);
      if (!mt[kind]) { mt[kind] = 1; for (const [w, h] of SIZES) { await size(w, h); await wait(40); await layout(kind + w, true); await shot(kind + '-' + w + 'x' + h); } await size(320, 568); }
      if (!mt.secret && g.picks.some(Boolean)) { mt.secret = 1; assert.equal(g.events.length, 0); assert.equal(await js(`[...document.querySelectorAll('.chip .ca')].some(e=>/[红黄绿蓝]/.test(e.textContent))`), false);
        await nav(url); await tap('[data-a=resume]'); await wait(320); assert.deepEqual(await game(), g); }
      const seat = g.seat; await tap('[data-a=take]', 3); await wait(270); g = await game(); assert.equal(g.seat, seat); assert.equal(g.handoff, false); continue;
    }
    if (g.phase === 'ready') { await tap('[data-a=roll]'); await wait(370); continue; }
    if (!mt.lay && g.turn >= 3) { mt.lay = 1; for (const [w, h] of SIZES) { await size(w, h); await wait(40); await layout('多人选择' + w, true); await shot('multi-' + w + 'x' + h); } await size(320, 568); }
    const o = await js(`(()=>{const f=b=>/跳(\\d+)/.test(b.textContent)?+RegExp.$1:0;const a=[...document.querySelectorAll('.opt:not(:disabled)')].sort((x,y)=>f(x)-f(y))[0];return a&&[f(a),a.dataset.key]})()`);
    if (o && o[0] <= 3) { await tap(`[data-key="${o[1]}"]`); await layout('多人小屏预览', true); }
    await tap('[data-a=ok]'); await wait(420);
    if (await js(`document.querySelector('.tip')?.classList.contains('warn')||false`)) { await tap('[data-a=ok]'); await wait(420); }
  }
  for (const k of ['hand-white', 'secret', 'lay']) assert.ok(mt[k], '多人未覆盖 ' + k);
  for (const [w, h] of SIZES) { await size(w, h); await wait(40); await layout('多人结算' + w); await shot('multi-over-' + w + 'x' + h); } await size(390, 844);
  assert.equal(await js(`localStorage.getItem('yeshi.best')`), bestBefore);
  await tap('[data-a=sheet]'); const t1 = await js(`document.querySelector('.dlg h2').textContent`); await tap('[data-a=next]'); assert.notEqual(await js(`document.querySelector('.dlg h2').textContent`), t1); await tap('[data-a=close]'); await wait(250);
  await tap('[data-a=again]'); await wait(400); g = await game(); assert.deepEqual(g.players.map(p => p.name), ['红豆', '一二三四', '玩家3', '阿椒']);
  await tap('[data-a=exit]'); await tap('[data-a=drop]'); await wait(350); await tap('[data-a=setup]'); await tap('[data-k=humans][data-v="1"]'); ok('同机多人（3 真人 1 电脑）打完整局：交接、保密、刷新续局、结算、重试');
  await tap('[data-a=calm]'); await tap('[data-a=new]'); await wait(400); await tap('[data-a=roll]');
  assert.equal(await js(`getComputedStyle(document.querySelector('.die')).animationName`), 'none'); ok('减少动态效果');

  const inj = (await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window,'localStorage',{get(){throw new Error('denied')}})` })).result.identifier;
  await nav(url); await tap('[data-a=new]'); await wait(100); await tap('[data-a=tskip]'); await wait(400); await tap('[data-a=roll]'); await wait(400); await tap('[data-a=exit]'); await tap('[data-a=leave]'); await wait(350);
  assert.ok(await js(`!!document.querySelector('[data-a=resume]')`)); ok('存储不可用时用内存续局；教程可跳过');
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: inj });

  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  server = createServer((q, r) => { let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html'; try { const f = readFileSync(join(root, p.replace(/^\/sub/, ''))); r.setHeader('content-type', mime[extname(p)] || 'text/plain'); r.end(f); } catch { r.statusCode = 404; r.end(); } });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const web = `http://127.0.0.1:${server.address().port}/sub/`; await nav(web); await wait(1200);
  server.closeAllConnections(); await new Promise(r => server.close(r)); server = null;
  await nav(web); assert.equal(await js(`document.querySelector('h1')?.textContent`), '夜市火候');
  await tap('[data-a=new]'); ok('网页部署（子路径）后关掉服务器，重开仍可玩');
  assert.deepEqual(errors, []); assert.deepEqual(external, []); ok('无脚本异常、无外部请求');
} catch (e) { console.error('✖', e); await shot('fail'); code = 1; }
finally { server?.close(); chrome.kill(); await wait(300); try { rmSync(dir, { recursive: true, force: true }); } catch {} process.exit(code); }
