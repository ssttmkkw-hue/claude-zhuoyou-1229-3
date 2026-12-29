'use strict';
const test = require('node:test'), A = require('node:assert/strict');
const E = require('../js/engine.js'), B = require('../js/bot.js');
const mk = (o = {}) => { const s = E.newGame({ seed: 'T', opponents: 1, ...o }); s.active = 0; return s; };
const dice = (s, d) => { s.dice = d; s.phase = 'white'; s.marked = false; s.events = []; };

test('行方向：红黄 2→12，绿蓝 12→2', () => {
  A.deepEqual([0, 1, 2, 3].map(r => [E.num(r, 0), E.num(r, 10)]), [[2, 12], [2, 12], [12, 2], [12, 2]]);
});
test('计分表 1..12 与罚分', () => {
  A.deepEqual([...Array(13).keys()].map(E.tri), [0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78]);
  const p = mk().players[0];
  p.rows = [[0, 1, 2, 3], [0, 1, 2], [0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6]]; p.pen = 2;
  A.equal(E.score(p), 10 + 6 + 36 + 28 - 10); // 规则书示例 70 分
});
test('调研示例：白 2、4 红 5，先红 6，再可选 7 或 9', () => {
  const s = mk(); dice(s, [2, 4, 5, 1, 1, 1]);
  A.ok(E.resolveWhite(s, [{ r: 0, n: 6 }, null]));
  A.deepEqual(E.colorOptions(s, 0).filter(o => o.r === 0).map(o => o.n), [7, 9]);
  A.ok(E.resolveColor(s, { r: 0, n: 9 }));
  A.equal(E.why(s, 0, 0, 7), 'passed'); // 跳过不能补
  A.equal(s.players[0].pen, 0);
});
test('降序行跳过也不能补', () => {
  const s = mk(); s.players[0].rows[2] = [E.idx(2, 8)];
  A.equal(E.why(s, 0, 2, 9), 'passed'); A.equal(E.why(s, 0, 2, 7), '');
});
test('同点白骰不产生重复选项', () => {
  const s = mk(); dice(s, [3, 3, 4, 4, 4, 4]);
  A.equal(E.whiteOptions(s, 0).length, 4);
  A.equal(E.colorOptions(s, 0).length, 4);
});
test('行动玩家两次不划记罚，非行动玩家不记罚；非法与重复提交被拒', () => {
  const s = mk(); dice(s, [2, 3, 1, 1, 1, 1]);
  A.equal(E.resolveColor(s, null), false);
  A.equal(E.resolveWhite(s, [{ r: 0, n: 9 }, null]), false);
  A.ok(E.resolveWhite(s, [null, null])); A.equal(E.resolveWhite(s, [null, null]), false);
  A.ok(E.resolveColor(s, null)); A.equal(E.resolveColor(s, null), false);
  A.deepEqual(s.players.map(p => p.pen), [1, 0]);
  A.equal(s.active, 1); A.equal(s.phase, 'ready');
});
test('白骰已划，彩骰放弃不罚', () => {
  const s = mk(); dice(s, [2, 3, 1, 1, 1, 1]);
  E.resolveWhite(s, [{ r: 1, n: 5 }, null]); E.resolveColor(s, null);
  A.equal(s.players[0].pen, 0);
});
test('最右格需先有 5 个记号；锁标计一个记号并关闭该色', () => {
  const s = mk(); dice(s, [6, 6, 1, 1, 1, 1]);
  s.players[0].rows[0] = [0, 1, 2, 3]; A.equal(E.why(s, 0, 0, 12), 'need5');
  s.players[0].rows[0].push(4); A.equal(E.why(s, 0, 0, 12), '');
  E.resolveWhite(s, [{ r: 0, n: 12 }, null]);
  A.equal(E.count(s.players[0], 0), 7); A.equal(E.rowScore(s.players[0], 0), 28);
  A.equal(s.phase, 'color');
  A.ok(!E.colorOptions(s, 0).some(o => o.r === 0)); A.equal(E.why(s, 1, 0, 9), 'locked');
});
test('多人可同时锁同一行；只有划了末格的人得锁标', () => {
  const s = mk({ opponents: 2 }); dice(s, [6, 6, 1, 1, 1, 1]);
  s.players[0].rows[0] = [0, 1, 2, 3, 4]; s.players[1].rows[0] = [1, 2, 3, 4, 5]; s.players[2].rows[0] = [1];
  E.resolveWhite(s, [{ r: 0, n: 12 }, { r: 0, n: 12 }, null]);
  A.deepEqual(s.players.map(p => E.count(p, 0)), [7, 7, 1]);
});
test('第二行锁定立即结束（行动一即终局，不再记罚），可同时锁第三行', () => {
  const s = mk({ opponents: 2 }); dice(s, [6, 6, 1, 1, 1, 1]);
  s.locked[2] = true;
  s.players[1].rows[0] = [0, 1, 2, 3, 4]; s.players[2].rows[1] = [0, 1, 2, 3, 4];
  E.resolveWhite(s, [null, { r: 0, n: 12 }, { r: 1, n: 12 }]);
  A.equal(s.phase, 'over'); A.equal(s.end, 'locks'); A.equal(s.players[0].pen, 0);
  A.deepEqual(s.locked, [true, true, true, false]);
});
test('第四次罚分立即结束', () => {
  const s = mk(); dice(s, [2, 3, 1, 1, 1, 1]); s.players[0].pen = 3;
  E.resolveWhite(s, [null, null]); E.resolveColor(s, null);
  A.equal(s.phase, 'over'); A.equal(s.end, 'penalty');
});
test('并列同名次', () => A.deepEqual(E.ranking(mk()).map(x => x.rank), [1, 1]));

function play(seed, opponents, level) {
  const s = E.newGame({ seed, opponents, level });
  while (s.phase !== 'over') {
    E.roll(s);
    A.ok(E.resolveWhite(s, s.players.map((_, p) => B.white(s, p))));
    if (s.phase === 'color') A.ok(E.resolveColor(s, B.color(s, s.active)));
    s.players.forEach(p => p.rows.forEach((a, r) => {
      a.forEach((x, i) => A.ok(!i || x > a[i - 1]));
      if (p.lock[r]) A.ok(a.length >= 6);
    }));
  }
  return s;
}
test('同种子同选择完全复现；异种子不同', () => {
  A.deepEqual(play('AB', 3), play('AB', 3));
  A.notDeepEqual(E.rollsFor('AB').slice(), E.rollsFor('AC').slice());
});
test('骰子分布均匀', () => {
  const c = Array(7).fill(0);
  for (let k = 0; k < 100; k++) E.rollsFor('d' + k).flat().forEach(x => c[x]++);
  for (let v = 1; v <= 6; v++) A.ok(Math.abs(c[v] / 30000 - 1) < 0.03, String(c));
});
test('批量整局：各人数、各难度都能终局', t => {
  for (const lv of ['easy', 'normal', 'hard']) for (let o = 1; o <= 4; o++) {
    let sum = 0, turns = 0, pen = 0; const N = lv === 'hard' ? 10 : 500;
    for (let k = 0; k < N; k++) {
      const s = play('g' + k, o, lv); turns = Math.max(turns, s.turn); pen += s.end === 'penalty';
      sum += s.players.reduce((a, p) => a + E.score(p), 0) / s.players.length;
    }
    A.ok(turns < E.MAX_TURNS);
    t.diagnostic(`${lv} ${o + 1}人 均分 ${(sum / N).toFixed(1)} 最长 ${turns} 回合 罚分终局 ${pen}/${N}`);
  }
});
test('老手强于新手', t => {
  let win = 0; const N = 1000;
  for (let k = 0; k < N; k++) {
    const s = E.newGame({ seed: 'v' + k, opponents: 1 }), lv = p => ((p + k) % 2 ? 'normal' : 'easy');
    const as = (p, f) => { s.level = lv(p); return f(s, p); };
    while (s.phase !== 'over') {
      E.roll(s); E.resolveWhite(s, [as(0, B.white), as(1, B.white)]);
      if (s.phase === 'color') E.resolveColor(s, as(s.active, B.color));
    }
    const d = E.score(s.players[0]) - E.score(s.players[1]);
    win += d === 0 ? 0.5 : (d > 0) === (lv(0) === 'normal') ? 1 : 0;
  }
  t.diagnostic(`老手胜率 ${(win / N * 100).toFixed(1)}%`); A.ok(win / N > 0.55);
});
test('掌柜强于老手；同局面同决定；不改动盘面；不读真实骰序', t => {
  for (const [n, N, least] of [[2, 200, 0.5], [4, 200, 0.25]]) {
    let win = 0;
    for (let k = 0; k < N; k++) {
      const s = E.newGame({ seed: 'boss' + k, opponents: n - 1 }), h = k % n;
      const as = (p, f) => { s.level = p === h ? 'hard' : 'normal'; return f(s, p); };
      while (s.phase !== 'over') {
        E.roll(s); E.resolveWhite(s, s.players.map((_, p) => as(p, B.white)));
        if (s.phase === 'color') E.resolveColor(s, as(s.active, B.color));
      }
      const top = E.ranking(s).filter(x => x.rank === 1);
      if (top.some(x => x.p === h)) win += 1 / top.length;
    }
    t.diagnostic(`${n} 人局掌柜胜率 ${(win / N * 100).toFixed(1)}%（均势为 ${100 / n}%）`); A.ok(win / N > least);
  }
  const s = E.newGame({ seed: 'P', opponents: 3, level: 'hard' }); A.equal(s.level, 'hard'); E.roll(s);
  const before = JSON.stringify(s), a = B.white(s, 1); A.equal(JSON.stringify(s), before); A.deepEqual(B.white(s, 1), a);
  s.seed = '别的种子'; A.deepEqual(B.white(s, 1), a);
});

test('同机多人：名字、人数上限、先手拿手机', () => {
  const s = E.newGame({ seed: 'M', humans: 3, opponents: 4, names: ['小<b>', '小b', '一二三四五'] });
  A.deepEqual(s.players.map(p => p.name), ['小b', '玩家2', '一二三四', '阿椒', '老灶']);
  A.deepEqual(s.players.map(p => p.bot), [false, false, false, true, true]);
  A.equal(s.seat, s.first < 3 ? s.first : 0);
  A.equal(E.newGame({ seed: 'M', humans: 5, opponents: 4 }).players.length, 5);
  A.equal(E.newGame({ seed: 'M', humans: 2, opponents: 0 }).players.length, 2);
  for (const names of [['玩家2', ''], ['阿椒', '你'], ['1号', '1号']]) A.equal(new Set(E.newGame({ seed: 'M', humans: 2, opponents: 3, names }).players.map(p => p.name)).size, 5);
});
test('同机多人：拿手机者先选、行动者最后；决定前不改盘面，选完一起公开', () => {
  const s = E.newGame({ seed: 'M', humans: 3, opponents: 0 }); s.seat = 0; s.active = 1;
  E.roll(s);
  A.deepEqual(s.queue, [0, 2, 1]); A.equal(s.handoff, false);
  const n = s.dice[0] + s.dice[1], before = JSON.stringify(s.players);
  A.equal(E.submitWhite(s, { r: 0, n: n === 12 ? 2 : n + 1 }), false);
  A.ok(E.submitWhite(s, null)); A.equal(s.seat, 2); A.equal(s.handoff, true);
  A.equal(E.submitWhite(s, null), false); // 没接手机不能选
  s.handoff = false; const c = E.whiteOptions(s, 2)[0]; A.ok(E.submitWhite(s, c));
  A.equal(JSON.stringify(s.players), before); A.equal(s.events.length, 0);
  s.handoff = false; A.ok(E.submitWhite(s, null)); A.equal(s.queue.length, 0);
  A.ok(E.resolveWhite(s, s.picks)); A.equal(s.players[2].rows[c.r].length, 1);
  A.equal(s.phase, 'color'); A.equal(s.seat, 1); A.equal(s.handoff, false); // 行动者接着用彩骰
});
test('同机多人：无格可划者不接手机；行动者无白格时仍轮到彩骰', () => {
  const s = E.newGame({ seed: 'M', humans: 3, opponents: 0 }); s.seat = 0; s.active = 1;
  s.players[1].rows = [[9], [9], [9], [9]]; s.players[2].rows = [[9], [9], [9], [9]];
  E.roll(s); s.queue.forEach(p => A.ok(p === 0));
  A.ok(E.submitWhite(s, null)); E.resolveWhite(s, s.picks);
  A.equal(s.phase, 'color'); A.equal(s.seat, 1); A.equal(s.handoff, true);
});
test('旧存档补字段后可继续', () => {
  const s = mk(); E.roll(s); for (const k of ['seat', 'handoff', 'queue', 'picks']) delete s[k];
  E.upgrade(s); A.ok(E.submitWhite(s, null)); A.ok(E.resolveWhite(s, s.picks.map(x => x)));
});
test('同机多人批量整局：流程不卡死，结果与直接结算一致', () => {
  for (let h = 2; h <= 5; h++) for (let o = 0; o <= 5 - h; o++) for (let k = 0; k < 60; k++) {
    const s = E.newGame({ seed: 'h' + k, humans: h, opponents: o, level: 'normal' });
    while (s.phase !== 'over') {
      E.roll(s);
      const want = s.players.map((_, p) => B.white(s, p));
      while (s.queue.length) { s.handoff = false; A.ok(E.submitWhite(s, B.white(s, s.seat))); }
      const got = s.players.map((pl, p) => pl.bot ? B.white(s, p) : s.picks[p]);
      A.deepEqual(got, want); E.resolveWhite(s, got);
      if (s.phase === 'color') { if (!s.players[s.active].bot) A.equal(s.seat, s.active); E.resolveColor(s, B.color(s, s.active)); }
    }
    const solo = E.newGame({ seed: 'h' + k, humans: 1, opponents: h + o - 1, level: 'normal' });
    while (solo.phase !== 'over') { E.roll(solo); E.resolveWhite(solo, solo.players.map((_, p) => B.white(solo, p))); if (solo.phase === 'color') E.resolveColor(solo, B.color(solo, solo.active)); }
    A.deepEqual(s.players.map(E.score), solo.players.map(E.score));
  }
});
