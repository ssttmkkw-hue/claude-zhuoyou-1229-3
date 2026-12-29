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

  var cfg = Object.assign({ opp: 2, level: 'easy', calm: false, taught: false }, load('cfg', {}));
  var best = Object.assign({ score: null, games: 0, wins: 0 }, load('best', {}));
  var g = null, view = 'home', pick = null, armed = false, rolling = false, lockUntil = 0, seedText = '', sheet = null, tut = null, newBest = false, lastFocus = null;

  function saved() {
    var s = load('game', null);
    return s && s.v === 1 && s.phase !== 'over' && s.players ? s : null;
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

  /* ---------- 流程 ---------- */
  function start(seed) {
    g = E.newGame({ seed: seed, opponents: cfg.opp, level: cfg.level });
    pick = null; armed = false; newBest = false; view = 'game'; sheet = null;
    save('game', g); hold(350); render();
  }
  function begin() {
    var seed = seedText.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12) || randomSeed();
    seedText = '';
    if (!cfg.taught) openTutorial(function () { start(seed); }); else start(seed);
  }
  function options() {
    if (g.phase === 'white') return E.whiteOptions(g, 0);
    if (g.phase === 'color' && g.active === 0) return E.colorOptions(g, 0);
    return [];
  }
  function afterStep() {
    pick = null; armed = false; hold(400);
    if (g.phase === 'color' && g.active !== 0) E.resolveColor(g, B.color(g, g.active));
    if (g.phase === 'over') finish(); else save('game', g);
    say(g.events.map(eventText).join('；'));
    render();
  }
  function finish() {
    if (g.recorded) return;
    g.recorded = true;
    var my = E.score(g.players[0]);
    newBest = best.score === null || my > best.score;
    if (newBest) best.score = my;
    best.games++;
    if (E.ranking(g).some(function (x) { return x.p === 0 && x.rank === 1; })) best.wins++;
    save('best', best); save('game', null); view = 'over';
  }
  function willPenalize() { return g.phase === 'color' && g.active === 0 && !g.marked; }
  function confirmPick() {
    if (!pick && willPenalize() && options().length && !armed) { armed = true; hold(250); render(); return; }
    if (g.phase === 'white') {
      E.resolveWhite(g, g.players.map(function (_, p) { return p ? B.white(g, p) : pick; }));
    } else E.resolveColor(g, pick);
    afterStep();
  }
  function choose(r, n) {
    if (!options().some(function (o) { return o.r === r && o.n === n; })) return;
    pick = pick && pick.r === r && pick.n === n ? null : { r: r, n: n };
    armed = false; render();
  }

  /* ---------- 文案 ---------- */
  function eventText(e) {
    if (e.kind === 'pen') return g.players[e.p].name + '糊锅，扣 5 分';
    return g.players[e.p].name + (e.kind === 'white' ? '白骰' : '彩骰') + '划' + HUE[e.r] + ' ' + e.n + (e.lock ? '并锁行' : '');
  }
  function skipped(r, n) {
    var out = [];
    for (var i = E.lastIdx(g.players[0], r) + 1; i < E.idx(r, n); i++) out.push(E.num(r, i));
    return out;
  }
  function delta(c) {
    var n = E.count(g.players[0], c.r);
    return E.tri(n + (E.idx(c.r, c.n) === E.LAST ? 2 : 1)) - E.tri(n);
  }
  function preview() {
    if (g.phase === 'ready') {
      if (!g.dice) return (g.first ? g.players[g.first].name + '先掷出 6，先手。' : '你先掷出 6，先手。') + '白骰人人可用，彩骰只归行动者。';
      return g.active ? '轮到' + g.players[g.active].name + '掷骰，白骰你也能用。' : '轮到你掷骰，白骰、彩骰各有一次机会。';
    }
    if (pick) {
      var s = skipped(pick.r, pick.n), lock = E.idx(pick.r, pick.n) === E.LAST;
      return '<b>' + ROW[pick.r] + ' ' + pick.n + '：+' + delta(pick) + ' 分</b>，' + (lock ? '并锁行。' : '') + (s.length ? '永久放弃 ' + s.join('、') : '不跳过任何格');
    }
    if (armed) return '<b>▲ 不划就要糊锅，扣 5 分。</b>再点一次确认。';
    var none = !options().length;
    if (g.phase === 'white') {
      var after = g.active === 0 ? '，之后还有彩骰机会' : '，不划不扣分';
      return '<b>' + (g.active ? g.players[g.active].name + '的回合' : '你的回合') + ' · 白骰</b> ' + (none ? '没有可划的格' : '可选一行划 ' + (g.dice[0] + g.dice[1])) + after;
    }
    return '<b>你的回合 · 彩骰</b> ' + (none ? '没有可划的格' : '一白加一彩，划同色行') + (g.marked ? '，不划不扣分' : '；再不划扣 5 分');
  }

  /* ---------- 对局渲染 ---------- */
  function rowHtml(p, r, opts, mini) {
    var pl = g.players[p], last = E.lastIdx(pl, r), cells = '';
    var sel = !mini && pick && pick.r === r ? E.idx(r, pick.n) : -1;
    for (var i = 0; i <= E.LAST; i++) {
      var n = E.num(r, i), c = 'cell', mark = '';
      if (pl.rows[r].indexOf(i) >= 0) { c += ' on'; mark = '<i>✕</i>'; }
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
    var note = g.locked[r] ? (own ? '已由你锁行' : '本行已锁') : k >= E.NEED ? '末格已开放' : '再划 ' + (E.NEED - k) + ' 个开放末格';
    return '<div class="row r' + r + (g.locked[r] ? ' shut' : '') + '" ' + (mini ? '' : 'data-row="' + r + '"') + '><div class="rh">' + A.icon(r) + '<b>' + ROW[r] + '</b><span>' + (mini ? HUE[r] : note) + '</span><em>' + k + ' 个 · ' + E.tri(k) + ' 分</em></div><div class="cells">' + cells + '</div></div>';
  }
  function penBoxes(pl) {
    var h = '';
    for (var i = 0; i < E.MAX_PEN; i++) h += '<i class="' + (i < pl.pen ? 'x' : '') + '">' + (i < pl.pen ? '✕' : '') + '</i>';
    return '<span class="pens" aria-label="糊锅 ' + pl.pen + ' 次，满 4 次终局">' + h + '</span>';
  }
  function chip(p) {
    var pl = g.players[p], ev = g.events.filter(function (e) { return e.p === p; });
    var act = ev.map(function (e) { return e.kind === 'pen' ? '糊锅' : HUE[e.r] + e.n + (e.lock ? '锁' : ''); }).join(' ') || (g.dice && g.phase !== 'white' ? '没划' : '—');
    var c = '';
    for (var r = 0; r < 4; r++) c += '<i class="c' + r + '">' + E.count(pl, r) + '</i>';
    return btn('sheet', '<span class="cn">' + (g.active === p ? '▶' : '') + pl.name + ' <b>' + E.score(pl) + '</b></span><span class="cc">' + c + '</span><span class="ca">' + act + '</span>',
      'chip' + (g.active === p ? ' act' : ''), 'data-p="' + p + '" aria-label="查看' + pl.name + '的计分纸"');
  }
  function optionGrid(opts) {
    var h = '';
    for (var r = 0; r < 4; r++) {
      h += '<div class="col">';
      var ns = g.phase === 'white' ? [g.dice[0] + g.dice[1]] : g.dice[0] === g.dice[1] ? [g.dice[0] + g.dice[2 + r]] : [g.dice[0] + g.dice[2 + r], g.dice[1] + g.dice[2 + r]];
      ns.forEach(function (n) {
        var w = E.why(g, 0, r, n), s = w ? 0 : skipped(r, n).length, on = pick && pick.r === r && pick.n === n;
        var note = w === 'locked' ? '已锁' : w === 'passed' ? '已过' : w === 'need5' ? '未满5' : s ? '跳' + s + '格' : '紧邻';
        h += btn('opt', '<b>' + n + '</b><small>' + note + '</small>', 'opt o' + r + (on ? ' on' : ''), 'data-r="' + r + '" data-n="' + n + '" aria-pressed="' + !!on + '" aria-label="' + ROW[r] + ' ' + n + '，' + note + '"' + (w ? ' disabled' : ''));
      });
      h += '</div>';
    }
    return h;
  }
  function gameHtml() {
    var me = g.players[0], opts = options(), ready = g.phase === 'ready', d = g.dice || [], h = '';
    h += '<header class="top">' + btn('exit', '‹ 退出', 'ghost') + '<div>第 ' + (g.turn + 1) + ' 轮<small>种子 ' + esc(g.seed) + '</small></div>' + btn('help', '规则', 'ghost') + '</header>';
    h += '<div class="chips">';
    for (var p = 1; p < g.players.length; p++) h += chip(p);
    h += '</div><div class="board">';
    for (var r = 0; r < 4; r++) h += rowHtml(0, r, opts);
    h += '<div class="sum"><span>糊锅</span>' + penBoxes(me) + '<span>每次 −5</span><em>我的总分 <b>' + E.score(me) + '</b></em></div></div>';
    var col = !ready && g.active === 0;
    h += '<section class="tray' + (rolling ? ' rolling' : '') + '"><div class="line"><div class="whites' + (ready ? ' dim' : '') + '">' + A.die(d[0], 'dw') + A.die(d[1], 'dw') + (g.dice ? '<b>=' + (d[0] + d[1]) + '</b>' : '') + '</div><p class="tip' + (armed ? ' warn' : '') + '">' + preview() + '</p></div>';
    h += '<div class="dice' + (col ? '' : ' dim') + '">';
    for (r = 0; r < 4; r++) h += '<div>' + (g.locked[r] ? '<span class="nodie">' + A.lock() + '已移出</span>' : A.icon(r) + A.die(d[2 + r], 'd' + r)) + '</div>';
    h += '</div>';
    if (ready) {
      h += '<div class="log"><b>' + (g.dice ? '上一轮' : '准备开张') + '</b>' + (g.dice ? (g.events.map(function (e) { return '<span class="ev e' + (e.kind === 'pen' ? 'p' : e.r) + '">' + eventText(e) + '</span>'; }).join('') || '<span class="ev">大家都没有划</span>') : '<span class="ev">数字只能从左往右划，跳过就补不了</span>') + '</div>';
      h += '<div class="acts">' + btn('roll', g.active ? '看' + g.players[g.active].name + '掷骰' : '掷骰', 'main', 'data-key="main"') + '</div>';
    } else {
      h += '<div class="opts">' + optionGrid(opts) + '</div>';
      var lab = pick ? '确认划 ' + HUE[pick.r] + ' ' + pick.n : willPenalize() ? (armed ? '确认糊锅 −5' : '不划，扣 5 分') : '不划，继续';
      h += '<div class="acts">' + btn('undo', '撤回', 'second', pick || armed ? '' : 'disabled') + btn('ok', lab, 'main' + (pick ? '' : willPenalize() ? ' bad' : ' pass'), 'data-key="main"') + '</div>';
    }
    return '<main class="game">' + h + '</section></main>';
  }

  /* ---------- 首页 / 结算 ---------- */
  function seg(name, list, cur) {
    return '<div class="seg" role="group">' + list.map(function (o) { return btn('set', o[1], o[0] === cur ? 'on' : '', 'data-k="' + name + '" data-v="' + o[0] + '" aria-pressed="' + (o[0] === cur) + '"'); }).join('') + '</div>';
  }
  function homeHtml() {
    var s = saved();
    return '<main class="home">' + A.hero() + '<h1>夜市火候</h1><p class="lead">掷骰、划格、锁行。往右划一格容易，跳过的再也补不回来。</p>' +
      (s ? btn('resume', '继续上一局<small>第 ' + (s.turn + 1) + ' 轮 · 我的 ' + E.score(s.players[0]) + ' 分</small>', 'main big') : '') +
      btn('new', '开始新局', (s ? 'second' : 'main') + ' big') +
      '<div class="card"><label>电脑对手</label>' + seg('opp', [[1, '1 人'], [2, '2 人'], [3, '3 人'], [4, '4 人']], cfg.opp) +
      '<label>对手水平</label>' + seg('level', [['easy', '新手'], ['normal', '老手']], cfg.level) +
      '<label for="seed">种子（可留空，相同种子骰子相同）</label><input id="seed" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="随机" value="' + esc(seedText) + '"></div>' +
      '<div class="two">' + btn('help', '图解教程', 'second') + btn('calm', '动态效果：' + (cfg.calm ? '减少' : '正常'), 'second', 'aria-pressed="' + cfg.calm + '"') + '</div>' +
      '<p class="rec">最佳 <b>' + (best.score === null ? '—' : best.score) + '</b> · 已玩 ' + best.games + ' 局 · 夺冠 ' + best.wins + ' 局</p></main>';
  }
  function overHtml() {
    var rk = E.ranking(g), me = rk.filter(function (x) { return x.p === 0; })[0];
    var tie = rk.filter(function (x) { return x.rank === 1; }).length > 1;
    var h = '<main class="over"><h1>' + (me.rank === 1 ? (tie ? '并列第一' : '今晚你最旺') : '第 ' + me.rank + ' 名') + '</h1><p class="big">' + me.score + '<small> 分' + (newBest ? ' · 新纪录' : ' · 最佳 ' + best.score) + '</small></p>';
    h += '<p class="lead">' + (g.end === 'locks' ? '已有两行锁定，立即收摊。' : g.players.filter(function (p) { return p.pen >= E.MAX_PEN; })[0].name + '第 4 次糊锅，立即收摊。') + '共 ' + (g.turn + 1) + ' 轮。</p><div class="card tb"><table><thead><tr><th>名次</th>';
    for (var r = 0; r < 4; r++) h += '<th class="t' + r + '">' + A.icon(r) + HUE[r] + '</th>';
    h += '<th>糊锅</th><th>总分</th></tr></thead><tbody>';
    rk.forEach(function (x) {
      var pl = g.players[x.p];
      h += '<tr class="' + (x.p ? '' : 'me') + '"><th>' + x.rank + ' ' + pl.name + '</th>';
      for (var r = 0; r < 4; r++) h += '<td>' + E.rowScore(pl, r) + '<small>' + E.count(pl, r) + ' 个</small></td>';
      h += '<td>' + (pl.pen ? '−' + 5 * pl.pen : 0) + '<small>' + pl.pen + ' 次</small></td><td><b>' + x.score + '</b></td></tr>';
    });
    h += '</tbody></table></div><p class="rec">最后一轮：' + (g.events.map(eventText).join('；') || '大家都没有划') + '</p>';
    return h + btn('again', '同种子重试<small>种子 ' + esc(g.seed) + '</small>', 'main big') + btn('fresh', '再来新局', 'second big') + '<div class="two">' + btn('sheet', '看我的计分纸', 'second', 'data-p="0"') + btn('home', '回首页', 'second') + '</div></main>';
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
      b = '<table class="pts"><tr><th>个数</th>' + [1, 2, 3, 4, 5, 6].map(function (n) { return '<td>' + n + '</td>'; }).join('') + '</tr><tr><th>得分</th>' + [1, 2, 3, 4, 5, 6].map(function (n) { return '<td><b>' + E.tri(n) + '</b></td>'; }).join('') + '</tr><tr><th>个数</th>' + [7, 8, 9, 10, 11, 12].map(function (n) { return '<td>' + n + '</td>'; }).join('') + '</tr><tr><th>得分</th>' + [7, 8, 9, 10, 11, 12].map(function (n) { return '<td><b>' + E.tri(n) + '</b></td>'; }).join('') + '</tr></table><p>同一行划得越多，每个越值钱。</p><p>第二行锁定，或有人第 4 次糊锅，立即结束，总分最高者胜。</p>';
    }
    return dialog(t, '<div class="steps" aria-label="第 ' + (i + 1) + ' 步，共 5 步">' + [0, 1, 2, 3, 4].map(function (x) { return '<i class="' + (x === i ? 'on' : '') + '"></i>'; }).join('') + '</div>' + b,
      btn('tskip', i === 4 ? '重看' : '跳过', 'second') + btn('tnext', i === 4 ? (tut.done ? '开始' : '知道了') : '下一步', 'main', ready ? '' : 'disabled'));
  }
  function dialog(title, body, acts) {
    return '<div class="mask"><div class="dlg" role="dialog" aria-modal="true" aria-label="' + title + '" tabindex="-1"><h2>' + title + '</h2>' + body + '<div class="acts">' + acts + '</div></div></div>';
  }
  function sheetHtml() {
    if (sheet === 'exit') return dialog('先收一下摊？', '<p>进度已保存在本机，回首页后可以继续。放弃则删除这一局，不计入纪录。</p>', '<div class="stack">' + btn('close', '继续玩', 'main') + btn('leave', '保存并回首页', 'second') + btn('drop', '放弃这一局', 'second bad') + '</div>');
    if (sheet === 'over') return dialog('开始新局？', '<p>上一局还没打完，开新局会覆盖它。</p>', btn('close', '取消', 'second') + btn('newok', '开新局', 'main'));
    var pl = g.players[sheet], h = '';
    for (var r = 0; r < 4; r++) h += rowHtml(sheet, r, [], true);
    return dialog(pl.name + '的计分纸', '<div class="mini">' + h + '<div class="sum"><span>糊锅</span>' + penBoxes(pl) + '<em>总分 <b>' + E.score(pl) + '</b></em></div></div>', btn('close', '关闭', 'main'));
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
    set: function (b) { cfg[b.dataset.k] = b.dataset.k === 'opp' ? +b.dataset.v : b.dataset.v; save('cfg', cfg); render(); },
    calm: function () { cfg.calm = !cfg.calm; save('cfg', cfg); render(); },
    help: function () { openTutorial(null); },
    exit: function () { sheet = 'exit'; render(); },
    leave: function () { go('home'); },
    home: function () { go('home'); },
    drop: function () { save('game', null); g = null; go('home'); },
    close: function () { sheet = null; hold(200); render(); },
    sheet: function (b) { sheet = +b.dataset.p; render(); },
    roll: function () { if (!E.roll(g)) return; pick = null; hold(350); save('game', g); rolling = true; render(); rolling = false; say('白骰 ' + g.dice[0] + ' 和 ' + g.dice[1]); },
    opt: function (b) { choose(+b.dataset.r, +b.dataset.n); },
    undo: function () { pick = null; armed = false; render(); },
    ok: confirmPick,
    again: function () { var s = g.seed; cfg.opp = g.players.length - 1; cfg.level = g.level; save('cfg', cfg); start(s); },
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
  document.addEventListener('input', function (e) { if (e.target.id === 'seed') seedText = e.target.value; });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !e.repeat) { if (tut) closeTutorial(); else if (sheet !== null) acts.close(); else if (view === 'game') acts.exit(); }
    if (e.key === 'Enter' && e.repeat) e.preventDefault();
  });
  if (/^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { /* 离线缓存不可用不影响游玩 */ });
  render();
})();
