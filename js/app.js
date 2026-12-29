(function () {
  'use strict';
  var E = window.Engine, B = window.Bot, A = window.Art;
  var ROW = ['炭烤', '煎蛋', '青蔬', '冰饮'], HUE = ['红', '黄', '绿', '蓝'];
  var app = document.getElementById('app'), modalEl = document.getElementById('modal'), live = document.getElementById('live');

  /* ---------- 存储：不可用时退回内存 ---------- */
  var mem = {}, KEY = 'yeshi.';
  function load(k, d) {
    try { var v = localStorage.getItem(KEY + k); if (v !== null) return JSON.parse(v); } catch (e) { /* 退回内存 */ }
    return k in mem ? mem[k] : d;
  }
  function save(k, v) {
    mem[k] = v;
    try { if (v === null) localStorage.removeItem(KEY + k); else localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { /* 仅内存 */ }
  }

  var cfg = Object.assign({ humans: 1, opp: 2, names: [], level: 'easy', calm: false, sound: true, taught: false }, load('cfg', {}));
  var best = Object.assign({ score: null, games: 0, wins: 0 }, load('best', {}));
  var g = null, view = 'home', pick = null, armed = false, rolling = false, fresh = [], lockUntil = 0, seedText = '', sheet = null, tut = null, newBest = false, lastFocus = null, setup = false, pending = null;
  var LEVEL = { easy: '新手', normal: '老手', hard: '掌柜' }, HIST = 20;
  var hist = load('hist', []); if (!Array.isArray(hist)) hist = [];

  function saved() {
    var s = load('game', null);
    return s && s.v === 1 && s.phase !== 'over' && s.players ? E.upgrade(s) : null;
  }
  function randomSeed() {
    var c = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', s = '';
    for (var i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)];
    return s;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function btn(act, label, cls, attrs) { return '<button type="button" data-a="' + act + '" class="' + (cls || '') + '" ' + (attrs || '') + '>' + label + '</button>'; }
  function hold(ms) { lockUntil = Date.now() + ms; } // 状态刚切换时吞掉连点
  function say(t) { live.textContent = t; }
  function play(k) { if (cfg.sound) window.Sound.play(k); }
  function many() { return E.humanCount(g) > 1; }
  function nameOf(p) { return g.players[p].name; }
  function oppRange(h) { var a = []; for (var i = h === 1 ? 1 : 0; i <= 5 - h; i++) a.push(i); return a; }
  function fixOpp() { var a = oppRange(cfg.humans); cfg.opp = Math.max(a[0], Math.min(a[a.length - 1], cfg.opp)); }

  /* ---------- 流程 ---------- */
  function start(seed) {
    fixOpp(); g = E.newGame({ seed: seed, humans: cfg.humans, names: cfg.names, opponents: cfg.opp, level: cfg.level });
    pick = null; armed = false; newBest = false; view = 'game'; sheet = null;
    save('game', g); hold(350); render();
  }
  function setCfg(o) { // o：{ humans, opp, names, level }
    cfg.humans = o.humans; cfg.opp = o.opp; cfg.level = o.level;
    if (o.humans > 1) cfg.names = o.names.slice();
    save('cfg', cfg);
  }
  function setupOf() {
    var h = E.humanCount(g);
    return { humans: h, opp: g.players.length - h, level: g.level, names: g.players.slice(0, h).map(function (p) { return p.name; }) };
  }
  function begin() {
    var old = pending; pending = null;
    if (old) setCfg(old);
    var seed = old ? old.seed : seedText.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12) || randomSeed();
    if (!old) seedText = '';
    if (!cfg.taught) openTutorial(function () { start(seed); }); else start(seed);
  }
  function options() {
    if (g.handoff) return [];
    if (g.phase === 'white') return E.whiteOptions(g, g.seat);
    if (g.phase === 'color' && g.active === g.seat) return E.colorOptions(g, g.seat);
    return [];
  }
  function afterStep(seen) { // seen：本步之前已有的事件数
    pick = null; armed = false; hold(400);
    if (g.phase === 'color' && g.players[g.active].bot) E.resolveColor(g, B.color(g, g.active));
    if (g.phase === 'over') finish(); else save('game', g);
    say(g.events.map(eventText).join('；') + (g.handoff ? '。请把手机交给' + nameOf(g.seat) : ''));
    var now = g.events.slice(seen);
    play(g.phase === 'over' ? 'end' : now.some(function (e) { return e.lock; }) ? 'lock' : now.some(function (e) { return e.kind === 'pen'; }) ? 'pen' : now.length ? 'mark' : 'pass');
    fresh = now; render(); fresh = [];
  }
  function finish() {
    if (g.recorded) return;
    g.recorded = true; save('game', null); view = 'over'; newBest = false;
    hist.unshift(Object.assign(setupOf(), { seed: g.seed, at: Date.now(), turns: g.turn + 1, rank: E.ranking(g).map(function (x) { return { name: nameOf(x.p), p: x.p, rank: x.rank, score: x.score }; }) }));
    hist = hist.slice(0, HIST); save('hist', hist);
    if (many()) return; // 个人纪录只统计单人对电脑的局
    var my = E.score(g.players[0]);
    newBest = best.score === null || my > best.score;
    if (newBest) best.score = my;
    best.games++;
    if (E.ranking(g).some(function (x) { return x.p === 0 && x.rank === 1; })) best.wins++;
    save('best', best);
  }
  function willPenalize() { return g.phase === 'color' && g.active === g.seat && !g.marked; }
  function confirmPick() {
    if (!pick && willPenalize() && options().length && !armed) { armed = true; hold(250); render(); return; }
    var seen = g.events.length;
    if (g.phase === 'white') {
      if (!E.submitWhite(g, pick)) return;
      if (g.queue.length) { // 还有真人没决定：只传手机，不公开
        pick = null; hold(400); save('game', g); play('pass'); say('请把手机交给' + nameOf(g.seat)); render(); return;
      }
      E.resolveWhite(g, g.players.map(function (pl, p) { return pl.bot ? B.white(g, p) : g.picks[p]; }));
    } else E.resolveColor(g, pick);
    afterStep(seen);
  }
  function choose(r, n) {
    if (!options().some(function (o) { return o.r === r && o.n === n; })) return;
    pick = pick && pick.r === r && pick.n === n ? null : { r: r, n: n };
    armed = false; play('pick'); render();
    if (pick) say(preview().replace(/<[^>]+>/g, ''));
  }

  /* ---------- 文案 ---------- */
  function eventText(e) {
    if (e.kind === 'pen') return g.players[e.p].name + '糊锅，扣 5 分';
    return g.players[e.p].name + (e.kind === 'white' ? '白骰' : '彩骰') + '划' + HUE[e.r] + ' ' + e.n + (e.lock ? '并锁行' : '');
  }
  function skipped(r, n) {
    var out = [];
    for (var i = E.lastIdx(g.players[g.seat], r) + 1; i < E.idx(r, n); i++) out.push(E.num(r, i));
    return out;
  }
  function delta(c) {
    var n = E.count(g.players[g.seat], c.r);
    return E.tri(n + (E.idx(c.r, c.n) === E.LAST ? 2 : 1)) - E.tri(n);
  }
  function preview() {
    if (g.phase === 'ready') {
      if (!g.dice) return nameOf(g.first) + '先掷出 6，先手。' + '白骰人人可用，彩骰只归行动者。';
      return '轮到' + nameOf(g.active) + (g.active === g.seat ? '掷骰，白骰、彩骰各有一次机会。' : many() ? '掷骰，白骰人人可用。' : '掷骰，白骰你也能用。');
    }
    if (g.handoff) return '<b>请把手机交给' + nameOf(g.seat) + '</b><br>' + (g.phase === 'white' ? '先保密，都选好再公开。' : '白骰结果已公开，接着用彩骰。');
    if (pick) {
      var s = skipped(pick.r, pick.n), lock = E.idx(pick.r, pick.n) === E.LAST;
      return '<b>' + ROW[pick.r] + ' ' + pick.n + '：+' + delta(pick) + ' 分</b>，' + (lock ? '并锁行。' : '') + (s.length ? '永久放弃 ' + (s.length > 3 ? s[0] + ' 至 ' + s[s.length - 1] + '，共 ' + s.length + ' 格' : s.join('、')) : '不跳过任何格');
    }
    if (armed) return '<b>▲ 不划就要糊锅，扣 5 分。</b>再点一次确认。';
    var none = !options().length;
    if (g.phase === 'white') {
      var after = g.active === g.seat ? '，之后还有彩骰机会' : '，不划不扣分';
      return '<b>' + nameOf(g.active) + '的回合 · 白骰</b> ' + (none ? '没有可划的格' : '可选一行划 ' + (g.dice[0] + g.dice[1])) + after;
    }
    return '<b>' + nameOf(g.active) + '的回合 · 彩骰</b> ' + (none ? '没有可划的格' : '一白加一彩，划同色行') + (g.marked ? '，不划不扣分' : '；再不划扣 5 分');
  }

  /* ---------- 对局渲染 ---------- */
  function rowHtml(p, r, opts, mini) {
    var pl = g.players[p], last = E.lastIdx(pl, r), cells = '';
    function now(i) { return fresh.some(function (e) { return e.p === p && e.r === r && E.idx(r, e.n) === i; }); }
    var shut = fresh.some(function (e) { return e.lock && e.r === r; });
    var sel = !mini && pick && pick.r === r ? E.idx(r, pick.n) : -1;
    for (var i = 0; i <= E.LAST; i++) {
      var n = E.num(r, i), c = 'cell', mark = '';
      if (pl.rows[r].indexOf(i) >= 0) { c += ' on' + (now(i) ? ' new' : ''); mark = '<i>✕</i>'; }
      else if (i < last) c += ' gone';
      else if (g.locked[r]) c += ' gone';
      else if (i === sel) { c += ' sel'; mark = '<i>✕</i>'; }
      else if (i < sel) c += ' lose';
      else if (opts.some(function (o) { return o.r === r && o.n === n; })) c += ' can';
      else if (i === E.LAST && pl.rows[r].length < E.NEED) c += ' need';
      cells += '<span class="' + c + '">' + n + mark + '</span>';
    }
    var own = pl.lock[r], k = E.count(pl, r);
    cells += '<span class="cell lk ' + (own || sel === E.LAST ? 'on' : g.locked[r] ? 'gone' : '') + '">' + A.lock() + '</span>';
    var note = g.locked[r] ? (own ? '已由' + pl.name + '锁行' : '本行已锁') : k >= E.NEED ? '末格已开放' : '再划 ' + (E.NEED - k) + ' 个开放末格';
    return '<div class="row r' + r + (shut ? ' shut' : '') + '" ' + (mini ? '' : 'data-row="' + r + '"') + ' role="group" aria-label="' + rowLabel(pl, r) + '"><div class="rh" aria-hidden="true">' + A.icon(r) + '<b>' + ROW[r] + '</b><span>' + (mini ? HUE[r] : note) + '</span><em>' + k + ' 个 · ' + E.tri(k) + ' 分</em></div><div class="cells" aria-hidden="true">' + cells + '</div></div>';
  }
  function rowLabel(pl, r) { // 读屏不逐格念，一句话说清本行
    var k = E.count(pl, r), done = pl.rows[r].map(function (i) { return E.num(r, i); }), next = E.lastIdx(pl, r) + 1;
    return ROW[r] + '，' + HUE[r] + '行，' + (done.length ? '已划 ' + done.join('、') : '还没划') + '，' + k + ' 个记号，' + E.tri(k) + ' 分，' +
      (g.locked[r] ? '本行已锁' : '下一格 ' + E.num(r, next) + (pl.rows[r].length < E.NEED ? '，再划 ' + (E.NEED - pl.rows[r].length) + ' 个开放末格' : '，末格已开放'));
  }
  function penBoxes(pl) {
    var h = '';
    for (var i = 0; i < E.MAX_PEN; i++) h += '<i class="' + (i < pl.pen ? 'x' : '') + '">' + (i < pl.pen ? '✕' : '') + '</i>';
    return '<span class="pens" role="img" aria-label="糊锅 ' + pl.pen + ' 次，满 4 次终局">' + h + '</span>';
  }
  function chip(p) {
    var pl = g.players[p], ev = g.events.filter(function (e) { return e.p === p; });
    var act = ev.map(function (e) { return e.kind === 'pen' ? '糊锅' : HUE[e.r] + e.n + (e.lock ? '锁' : ''); }).join(' ') || (g.phase === 'white' ? (many() && !pl.bot ? (g.queue.indexOf(p) >= 0 ? '待决定' : E.whiteOptions(g, p).length ? '已决定' : '无格可划') : '—') : g.dice ? '没划' : '—');
    var c = '';
    for (var r = 0; r < 4; r++) c += '<i class="c' + r + '">' + E.count(pl, r) + '</i>';
    return btn('sheet', '<span class="cn"><span>' + (g.active === p ? '▶' : '') + pl.name + '</span> <b>' + E.score(pl) + '</b></span><span class="cc">' + c + '</span><span class="ca">' + act + '</span>',
      'chip' + (g.active === p ? ' act' : ''), 'data-p="' + p + '" aria-label="' + pl.name + '，' + E.score(pl) + ' 分，' + act + (g.active === p ? '，行动玩家' : '') + '。查看计分纸"');
  }
  function optionGrid(opts) {
    var h = '';
    for (var r = 0; r < 4; r++) {
      h += '<div class="col">';
      var ns = g.phase === 'white' ? [g.dice[0] + g.dice[1]] : g.dice[0] === g.dice[1] ? [g.dice[0] + g.dice[2 + r]] : [g.dice[0] + g.dice[2 + r], g.dice[1] + g.dice[2 + r]];
      ns.forEach(function (n) {
        var w = E.why(g, g.seat, r, n), s = w ? 0 : skipped(r, n).length, on = pick && pick.r === r && pick.n === n;
        var note = w === 'locked' ? '已锁' : w === 'passed' ? '已过' : w === 'need5' ? '未满5' : s ? '跳' + s + '格' : '紧邻';
        h += btn('opt', '<b>' + n + '</b><small>' + note + '</small>', 'opt o' + r + (on ? ' on' : ''), 'data-key="opt' + r + '-' + n + '" data-r="' + r + '" data-n="' + n + '" aria-pressed="' + !!on + '" aria-label="' + ROW[r] + ' ' + n + '，' + note + '"' + (w ? ' disabled' : ''));
      });
      h += '</div>';
    }
    return h;
  }
  function gameHtml() {
    var me = g.players[g.seat], opts = options(), ready = g.phase === 'ready', d = g.dice || [], h = '';
    h += '<header class="top">' + btn('exit', '‹ 退出', 'ghost') + '<div>第 ' + (g.turn + 1) + ' 轮' + (many() ? ' · ' + me.name : '') + '<small>种子 ' + esc(g.seed) + '</small></div>' + btn('help', '规则', 'ghost') + '</header>';
    h += '<div class="chips">';
    for (var p = 0; p < g.players.length; p++) if (p !== g.seat) h += chip(p);
    h += '</div><div class="board">';
    for (var r = 0; r < 4; r++) h += rowHtml(g.seat, r, opts);
    h += '<div class="sum"><span>糊锅</span>' + penBoxes(me) + '<span>每次 −5</span><em>' + (many() ? me.name + '的' : '我的') + '总分 <b>' + E.score(me) + '</b></em></div></div>';
    var col = !ready && g.active === g.seat;
    h += '<section class="tray' + (rolling ? ' rolling' : '') + '"><div class="line"><div class="whites' + (ready ? ' dim' : '') + '">' + A.die(d[0], 'dw') + A.die(d[1], 'dw') + (g.dice ? '<b>=' + (d[0] + d[1]) + '</b>' : '') + '</div><p class="tip' + (armed ? ' warn' : '') + '">' + preview() + '</p></div>';
    h += '<div class="dice' + (col ? '' : ' dim') + '">';
    for (r = 0; r < 4; r++) h += '<div>' + (g.locked[r] ? '<span class="nodie">' + A.lock() + '已移出</span>' : A.icon(r) + A.die(d[2 + r], 'd' + r)) + '</div>';
    h += '</div>';
    if (ready) {
      h += '<div class="log"><b>' + (g.dice ? '上一轮' : '准备开张') + '</b>' + (g.dice ? (g.events.map(function (e) { return '<span class="ev e' + (e.kind === 'pen' ? 'p' : e.r) + '">' + eventText(e) + '</span>'; }).join('') || '<span class="ev">大家都没有划</span>') : '<span class="ev">数字只能从左往右划，跳过就补不了</span>') + '</div>';
      h += '<div class="acts">' + btn('roll', g.players[g.active].bot ? '看' + nameOf(g.active) + '掷骰' : g.active === g.seat ? (many() ? nameOf(g.active) + '掷骰' : '掷骰') : '替' + nameOf(g.active) + '掷骰', 'main', 'data-key="main"') + '</div>';
    } else if (g.handoff) {
      var white = g.phase === 'white';
      h += '<div class="log"><b>' + (white ? '这一轮的白骰' : '白骰结果') + '</b>' + (white ? g.players.map(function (pl, p) { return pl.bot ? '' : '<span class="ev">' + pl.name + (g.queue.indexOf(p) >= 0 ? ' 待决定' : E.whiteOptions(g, p).length ? ' ✓ 已决定' : ' 无格可划') + '</span>'; }).join('')
        : g.events.map(function (e) { return '<span class="ev e' + e.r + '">' + eventText(e) + '</span>'; }).join('') || '<span class="ev">大家都没有划</span>') + '</div>';
      h += '<div class="acts">' + btn('take', '我是' + me.name + '，开始选', 'main', 'data-key="main"') + '</div>';
    } else {
      h += '<div class="opts">' + optionGrid(opts) + '</div>';
      var lab = pick ? '确认划 ' + HUE[pick.r] + ' ' + pick.n : willPenalize() ? (armed ? '确认糊锅 −5' : '不划，扣 5 分') : '不划，继续';
      h += '<div class="acts">' + btn('undo', '撤回', 'second', pick || armed ? '' : 'disabled') + btn('ok', lab, 'main' + (pick ? '' : willPenalize() ? ' bad' : ' pass'), 'data-key="main"') + '</div>';
    }
    return '<main class="game">' + h + '</section></main>';
  }

  /* ---------- 首页 / 结算 ---------- */
  function seg(name, list, cur, title) {
    return '<div class="seg" role="group" aria-label="' + title + '">' + list.map(function (o) { return btn('set', o[1], o[0] === cur ? 'on' : '', 'data-key="' + name + o[0] + '" data-k="' + name + '" data-v="' + o[0] + '" aria-pressed="' + (o[0] === cur) + '"'); }).join('') + '</div>';
  }
  function soundBtn() { return btn('sound', '声音：' + (cfg.sound ? '开' : '关'), 'second'); }
  function setupText(o) {
    return (o.humans > 1 ? o.humans + ' 位真人' : '单人') + (o.opp ? '对 ' + o.opp + ' 位' + LEVEL[o.level] + '电脑' : '');
  }
  function homeHtml() {
    var s = saved();
    return '<main class="home">' + A.hero() + '<h1>夜市火候</h1><p class="lead">掷骰、划格、锁行。跳过的格再也补不回来。</p>' +
      (s ? btn('resume', '继续上一局<small>第 ' + (s.turn + 1) + ' 轮 · ' + (E.humanCount(s) > 1 ? s.players.map(function (p) { return esc(p.name); }).join('、') : '我的 ' + E.score(s.players[0]) + ' 分') + '</small>', 'main big') : '') +
      btn('new', '开始新局', (s ? 'second' : 'main') + ' big') +
      btn('setup', '<span>' + setupText(cfg) + '</span><b>' + (setup ? '收起 ▲' : '修改 ▼') + '</b>', 'second sum1', 'aria-expanded="' + setup + '" aria-label="本局设置：' + setupText(cfg) + '，' + (setup ? '收起' : '修改') + '"') +
      (setup ? '<div class="card"><span class="lb">真人（同一台设备轮流）</span>' + seg('humans', [1, 2, 3, 4, 5].map(function (n) { return [n, n]; }), cfg.humans, '真人人数') +
      (cfg.humans > 1 ? '<div class="names">' + [0, 1, 2, 3, 4].slice(0, cfg.humans).map(function (p) { return '<input data-name="' + p + '" maxlength="4" autocomplete="off" spellcheck="false" aria-label="第 ' + (p + 1) + ' 位名字" placeholder="玩家' + (p + 1) + '" value="' + esc(cfg.names[p] || '') + '">'; }).join('') + '</div>' : '') +
      (cfg.humans < 5 ? '<span class="lb">电脑对手</span>' + seg('opp', oppRange(cfg.humans).map(function (n) { return [n, n]; }), cfg.opp, '电脑人数') : '') +
      (cfg.opp ? '<span class="lb">电脑水平</span>' + seg('level', ['easy', 'normal', 'hard'].map(function (k) { return [k, LEVEL[k]]; }), cfg.level, '电脑水平') : '') +
      '<label for="seed">种子（可留空，相同种子骰子相同）</label><input id="seed" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="随机" value="' + esc(seedText) + '"></div>' : '') +
      '<div class="two">' + btn('help', '图解教程', 'second') + btn('hist', '历史战绩', 'second') + '</div><div class="two">' + soundBtn() + btn('calm', '动态效果：' + (cfg.calm ? '减少' : '正常'), 'second') + '</div>' +
      '<p class="rec">单人最佳 <b>' + (best.score === null ? '—' : best.score) + '</b> · 已玩 ' + best.games + ' 局 · 夺冠 ' + best.wins + ' 局</p></main>';
  }
  function overHtml() {
    var rk = E.ranking(g), multi = many(), me = multi ? rk[0] : rk.filter(function (x) { return x.p === 0; })[0];
    var tie = rk.filter(function (x) { return x.rank === 1; }).length > 1;
    var h = '<main class="over"><h1>' + (me.rank === 1 ? (tie ? '并列第一' : multi ? nameOf(me.p) + '最旺' : '今晚你最旺') : '第 ' + me.rank + ' 名') + '</h1><p class="big">' + me.score + '<small> 分' + (multi ? '' : newBest ? ' · 新纪录' : ' · 最佳 ' + best.score) + '</small></p>';
    h += '<p class="lead">' + (g.end === 'locks' ? '已有两行锁定，立即收摊。' : g.players.filter(function (p) { return p.pen >= E.MAX_PEN; })[0].name + '第 4 次糊锅，立即收摊。') + '共 ' + (g.turn + 1) + ' 轮。</p><div class="card tb"><table><thead><tr><th>名次</th>';
    for (var r = 0; r < 4; r++) h += '<th class="t' + r + '">' + A.icon(r) + HUE[r] + '</th>';
    h += '<th>糊锅</th><th>总分</th></tr></thead><tbody>';
    rk.forEach(function (x) {
      var pl = g.players[x.p];
      h += '<tr class="' + ((multi ? x.rank === 1 : !x.p) ? 'me' : '') + '"><th>' + x.rank + ' ' + pl.name + '</th>';
      for (var r = 0; r < 4; r++) h += '<td>' + E.rowScore(pl, r) + '<small>' + E.count(pl, r) + ' 个</small></td>';
      h += '<td>' + (pl.pen ? '−' + 5 * pl.pen : 0) + '<small>' + pl.pen + ' 次</small></td><td><b>' + x.score + '</b></td></tr>';
    });
    h += '</tbody></table></div><p class="rec">最后一轮：' + (g.events.map(eventText).join('；') || '大家都没有划') + '</p>';
    return h + btn('again', '同种子重试<small>种子 ' + esc(g.seed) + '</small>', 'main big') + btn('fresh', '再来新局', 'second big') + '<div class="two">' + btn('sheet', '看各家计分纸', 'second', 'data-p="' + me.p + '"') + btn('home', '回首页', 'second') + '</div></main>';
  }

  /* ---------- 教程：可跳过，第 2、3 步需亲手划 ---------- */
  function openTutorial(done) { tut = { i: 0, done: done, on: [], msg: '' }; render(); }
  function closeTutorial() {
    var d = tut.done; tut = null; cfg.taught = true; save('cfg', cfg); hold(300);
    if (d) d(); else render();
  }
  function demo(can) {
    var last = tut.on.length ? Math.max.apply(null, tut.on) : 0, h = '';
    for (var n = 2; n <= 12; n++) {
      var c = tut.on.indexOf(n) >= 0 ? 'on' : n < last ? 'gone' : can.indexOf(n) >= 0 ? 'can' : '';
      h += '<span class="cell ' + c + '">' + n + (c === 'on' ? '<i>✕</i>' : '') + '</span>';
    }
    return '<div class="row r0"><div class="rh">' + A.icon(0) + '<b>炭烤</b><em>' + tut.on.length + ' 个 · ' + E.tri(tut.on.length) + ' 分</em></div><div class="cells">' + h + '<span class="cell lk">' + A.lock() + '</span></div></div>';
  }
  function tutHtml() {
    var i = tut.i, t = '', b = '', ready = true;
    function tryBtns(ns) { return '<div class="two">' + ns.map(function (n) { return btn('try', '划红 ' + n, 'opt o0', 'data-n="' + n + '"'); }).join('') + '</div>'; }
    if (i === 0) {
      tut.on = [3, 6]; t = '只能从左往右划';
      b = demo([]) + '<p>这一行已划 3 和 6，中间的 4、5 与左边的 2 都<b>永久失效</b>。</p><p>红、黄两行从 2 到 12，绿、蓝两行从 12 到 2。</p>';
    } else if (i === 1) {
      t = '白骰：人人可用';
      if (tut.on.length !== 1 || tut.on[0] !== 6) tut.on = [];
      ready = tut.on.length > 0;
      b = '<div class="dl">' + A.die(2, 'dw') + '<b>+</b>' + A.die(4, 'dw') + '<b>= 6</b></div>' + demo([6]) + '<p>每一轮，所有人都可以把两颗白骰之和划在任意一行，也可以不划。</p>' + (ready ? '<p class="ok">✓ 划好了，2 到 5 就此放弃。</p>' : tryBtns([6]));
    } else if (i === 2) {
      t = '彩骰：只归行动者';
      if (tut.on[0] !== 6) tut.on = [6];
      ready = tut.on.length > 1;
      b = '<div class="dl">' + A.die(2, 'dw') + A.die(4, 'dw') + '<b>任选一颗 +</b>' + A.die(5, 'd0') + '</div>' + demo([7, 9]) + '<p>轮到你时，还可用一颗白骰加一颗彩骰，划在<b>同色行</b>。先白骰，后彩骰。</p>' +
        (ready ? '<p class="ok">✓ ' + (tut.on[1] === 7 ? '7 紧邻 6，没有浪费。' : '划 9 也行，但 7、8 再也划不了。') + '</p>' : tryBtns([7, 9]));
    } else if (i === 3) {
      t = '锁行与糊锅';
      b = '<div class="dl lockd">' + A.lock() + '<b>先有 5 个，才能划最右格</b></div><p>划下最右格就会锁行，锁标也算一个记号。之后谁都不能再划这行，同色骰移出。</p><p>你行动时，白骰、彩骰<b>两次都没划</b>，就记一次糊锅，扣 5 分。别人行动时不划不扣。</p>';
    } else {
      t = '收摊与计分';
      b = '<table class="pts"><tr><th>个数</th>' + [1, 2, 3, 4, 5, 6].map(function (n) { return '<td>' + n + '</td>'; }).join('') + '</tr><tr><th>得分</th>' + [1, 2, 3, 4, 5, 6].map(function (n) { return '<td><b>' + E.tri(n) + '</b></td>'; }).join('') + '</tr><tr><th>个数</th>' + [7, 8, 9, 10, 11, 12].map(function (n) { return '<td>' + n + '</td>'; }).join('') + '</tr><tr><th>得分</th>' + [7, 8, 9, 10, 11, 12].map(function (n) { return '<td><b>' + E.tri(n) + '</b></td>'; }).join('') + '</tr></table><p>同一行划得越多，每个越值钱。</p><p>第二行锁定，或有人第 4 次糊锅，立即结束，总分最高者胜。</p><p class="keys">电脑键盘：1 至 4 选行，再按换格，退格撤回，回车确认。</p>';
    }
    return dialog(t, '<div class="steps" aria-label="第 ' + (i + 1) + ' 步，共 5 步">' + [0, 1, 2, 3, 4].map(function (x) { return '<i class="' + (x === i ? 'on' : '') + '"></i>'; }).join('') + '</div>' + b,
      btn('tskip', i === 4 ? '重看' : '跳过', 'second') + btn('tnext', i === 4 ? (tut.done ? '开始' : '知道了') : '下一步', 'main', ready ? '' : 'disabled'));
  }
  function dialog(title, body, acts) {
    return '<div class="mask"><div class="dlg" role="dialog" aria-modal="true" aria-label="' + title + '" tabindex="-1"><h2>' + title + '</h2>' + body + '<div class="acts">' + acts + '</div></div></div>';
  }
  function histHtml() {
    var solo = hist.filter(function (x) { return x.humans === 1; }), sum = 0;
    solo.forEach(function (x) { sum += x.rank.filter(function (y) { return y.p === 0; })[0].score; });
    var h = hist.map(function (x, i) {
      var t = new Date(x.at), me = x.humans > 1 ? x.rank[0] : x.rank.filter(function (y) { return y.p === 0; })[0];
      var win = me.rank === 1, two = function (n) { return (n < 10 ? '0' : '') + n; };
      return '<li><div><b>' + (x.humans > 1 ? '★ ' + x.rank.filter(function (y) { return y.rank === 1; }).map(function (y) { return esc(y.name); }).join('、') + '胜' : (win ? '★ ' : '') + '第 ' + me.rank + ' 名') + ' · ' + me.score + ' 分</b><small>' + setupText(x) + '</small><small>' + (t.getMonth() + 1) + '/' + t.getDate() + ' ' + two(t.getHours()) + ':' + two(t.getMinutes()) + ' · ' + x.turns + ' 轮 · 种子 ' + esc(x.seed) + '</small></div>' +
        btn('replay', '重玩', 'second', 'data-i="' + i + '" aria-label="用种子 ' + esc(x.seed) + ' 重玩"') + '</li>';
    }).join('');
    return dialog('历史战绩', hist.length ? (solo.length ? '<p class="rec">最近 ' + solo.length + ' 局单人平均 <b>' + (sum / solo.length).toFixed(1) + '</b> 分</p>' : '') + '<ul class="hist" tabindex="0">' + h + '</ul>' : '<p class="rec">还没有打完的局。打完后，这里会记下最近 ' + HIST + ' 局。</p>', btn('close', '关闭', 'main'));
  }
  function sheetHtml() {
    if (sheet === 'hist') return histHtml();
    if (sheet === 'exit') return dialog('先收一下摊？', '<p>进度已保存在本机，回首页后可以继续。放弃则删除这一局，不计入纪录。</p>', '<div class="stack">' + btn('close', '继续玩', 'main') + btn('leave', '保存并回首页', 'second') + soundBtn() + btn('drop', '放弃这一局', 'second bad') + '</div>');
    if (sheet === 'over') return dialog('开始新局？', '<p>上一局还没打完，开新局会覆盖它。</p>', btn('close', '取消', 'second') + btn('newok', '开新局', 'main'));
    var pl = g.players[sheet], h = '';
    for (var r = 0; r < 4; r++) h += rowHtml(sheet, r, [], true);
    return dialog(pl.name + '的计分纸', '<div class="mini">' + h + '<div class="sum"><span>糊锅</span>' + penBoxes(pl) + '<em>总分 <b>' + E.score(pl) + '</b></em></div></div>', (view === 'over' ? btn('next', '下一家', 'second') : '') + btn('close', '关闭', 'main'));
  }

  /* ---------- 渲染与输入 ---------- */
  function render() {
    var f = document.activeElement, key = f && f.dataset && (f.dataset.key || f.dataset.a);
    var hadModal = !!modalEl.innerHTML, sc = view === 'game' ? 0 : window.scrollY;
    document.documentElement.classList.toggle('calm', !!cfg.calm);
    app.innerHTML = view === 'home' ? homeHtml() : view === 'over' ? overHtml() : gameHtml();
    modalEl.innerHTML = tut ? tutHtml() : sheet !== null ? sheetHtml() : '';
    app.inert = !!modalEl.innerHTML;
    window.scrollTo(0, sc);
    var dlg = modalEl.querySelector('.dlg');
    if (dlg) { if (!hadModal) lastFocus = key; dlg.focus({ preventScroll: true }); }
    else {
      if (hadModal) key = lastFocus;
      var t = key && app.querySelector('[data-key="' + key + '"]:not(:disabled),[data-a="' + key + '"]:not(:disabled)');
      if (t) t.focus({ preventScroll: true });
    }
  }
  function go(v) { view = v; sheet = null; pick = null; armed = false; hold(300); window.scrollTo(0, 0); render(); }
  var acts = {
    new: function () { if (saved()) { sheet = 'over'; render(); } else begin(); },
    newok: function () { sheet = null; begin(); },
    resume: function () { var s = saved(); if (!s) return render(); g = s; go('game'); },
    set: function (b) { cfg[b.dataset.k] = b.dataset.k === 'level' ? b.dataset.v : +b.dataset.v; fixOpp(); save('cfg', cfg); render(); },
    calm: function () { cfg.calm = !cfg.calm; save('cfg', cfg); render(); },
    sound: function () { cfg.sound = !cfg.sound; save('cfg', cfg); play('mark'); render(); },
    help: function () { openTutorial(null); },
    exit: function () { sheet = 'exit'; render(); },
    leave: function () { go('home'); },
    home: function () { go('home'); },
    drop: function () { save('game', null); g = null; go('home'); },
    close: function () { sheet = null; pending = null; hold(200); render(); },
    sheet: function (b) { sheet = +b.dataset.p; render(); },
    next: function () { sheet = (sheet + 1) % g.players.length; render(); },
    take: function () { g.handoff = false; hold(250); save('game', g); render(); },
    roll: function () { if (!E.roll(g)) return; pick = null; hold(350); save('game', g); rolling = true; render(); rolling = false; play('roll'); say((g.handoff ? '请把手机交给' + nameOf(g.seat) + '。' : '') + '白骰 ' + g.dice[0] + ' 和 ' + g.dice[1] + (g.active === g.seat ? '，彩骰 ' + [0, 1, 2, 3].filter(function (r) { return !g.locked[r]; }).map(function (r) { return HUE[r] + ' ' + g.dice[2 + r]; }).join('、') : '')); },
    opt: function (b) { choose(+b.dataset.r, +b.dataset.n); },
    undo: function () { pick = null; armed = false; render(); },
    ok: confirmPick,
again: function () { setCfg(setupOf()); start(g.seed); },
    setup: function () { setup = !setup; render(); },
    hist: function () { sheet = 'hist'; render(); },
    replay: function (b) { pending = hist[+b.dataset.i]; sheet = null; acts.new(); },
    fresh: function () { start(randomSeed()); },
    tskip: function () { if (tut.i === 4) { tut.i = 0; render(); } else closeTutorial(); },
    tnext: function () { if (tut.i === 4) closeTutorial(); else { tut.i++; hold(200); render(); } },
    try: function (b) { tut.on.push(+b.dataset.n); hold(200); render(); }
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-a]');
    if (b) { if (!b.disabled && Date.now() >= lockUntil) acts[b.dataset.a](b); return; }
    var row = e.target.closest('[data-row]');
    if (!row || Date.now() < lockUntil) return;
    // 整行可点：取离落点最近的可划格，窄屏也好点中；仍需确认才生效
    var near = null, dist = Infinity, r = +row.dataset.row, cells = row.querySelectorAll('.cell');
    options().forEach(function (o) {
      if (o.r !== r) return;
      var q = cells[E.idx(r, o.n)].getBoundingClientRect(), d = Math.abs(q.left + q.width / 2 - e.clientX);
      if (d < dist) { dist = d; near = o; }
    });
    if (near) choose(near.r, near.n);
  });
  document.addEventListener('input', function (e) { 
    if (e.target.id === 'seed') seedText = e.target.value;
    if (e.target.dataset.name) { cfg.names[+e.target.dataset.name] = e.target.value; save('cfg', cfg); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !e.repeat) { if (tut) closeTutorial(); else if (sheet !== null) acts.close(); else if (view === 'game') acts.exit(); }
    if ((e.key === 'Enter' || e.key === ' ') && e.repeat) { e.preventDefault(); return; }
    if (tut || sheet !== null || view !== 'game' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    // 电脑键盘：1–4 选行（再按换同行另一格，最后取消），退格撤回，回车确认
    var r = '1234'.indexOf(e.key), el = null;
    if (e.key.length === 1 && r >= 0) {
      var os = options().filter(function (o) { return o.r === r; }), k = -1;
      os.forEach(function (o, i) { if (pick && pick.r === r && pick.n === o.n) k = i; });
      if (!os.length || Date.now() < lockUntil) return;
      if (k === os.length - 1) acts.undo(); else choose(r, os[k + 1].n);
      var m = app.querySelector('[data-key="main"]'); if (m) m.focus({ preventScroll: true });
    } else if (e.key === 'Backspace') el = app.querySelector('[data-a="undo"]');
    else if (e.key === 'Enter' && !(e.target.closest && e.target.closest('button'))) el = app.querySelector('[data-key="main"]');
    if (el) { e.preventDefault(); el.click(); }
  });
  if (/^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { /* 离线缓存不可用不影响游玩 */ });
  render();
})();
