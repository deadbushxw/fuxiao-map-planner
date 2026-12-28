/* 核心逻辑测试: 条件求值 / 冲突检测 / 图枚举 / 油耗弹药计算
 * 用法: node tools/test_core.js
 */
const path = require('path');
const cond = require(path.join(__dirname, '..', 'app', 'conditions.js'));
const graph = require(path.join(__dirname, '..', 'app', 'graph.js'));
const oil = require(path.join(__dirname, '..', 'app', 'oil.js'));

let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`  ok   ${label}`); }
  else { fail++; console.log(`  FAIL ${label}\n       expected ${JSON.stringify(expected)}\n       actual   ${JSON.stringify(actual)}`); }
}

// ---------- 1. 条件求值 ----------
console.log('\n[1] 条件求值（两队合并 / 旗舰计数）');
const ships = {
  s1: { id: 's1', name: 'Z2',   oil: 8,  type: '驱逐', faction: '奥鲁加', speed: 38, scout: 20 },
  s2: { id: 's2', name: 'Z3',   oil: 9,  type: '驱逐', faction: '奥鲁加', speed: 36, scout: 22 },
  s3: { id: 's3', name: '俾斯麦', oil: 20, type: '战列', faction: '奥鲁加', speed: 30, scout: 40 },
  s4: { id: 's4', name: '企业',  oil: 18, type: '航母', faction: '尤奈特', speed: 33, scout: 60 },
  s5: { id: 's5', name: '列克星敦', oil: 18, type: '航母', faction: '尤奈特', speed: 33, scout: 58 }
};
// 1队旗舰=战列(俾斯麦)，2队旗舰=航母(企业)
const formation = {
  strongTeam: 0,
  teams: [{ ships: ['s3', 's1', 's2'] }, { ships: ['s4', 's5'] }]
};
const ctx = cond.buildContext(formation, ships);
eq(ctx.shipCount, 5, '两队合计舰灵数 = 5');
eq(ctx.flagshipCount, 2, '旗舰数 = 2');
eq(ctx.typeCount['驱逐'], 2, '驱逐合计 = 2');
eq(ctx.typeCount['航母'], 2, '航母合计 = 2');
eq(ctx.factionCount['奥鲁加'], 3, '奥鲁加合计 = 3');
eq(ctx.flagshipTypeCount['战列'], 1, '旗舰中战列 = 1（只有1队旗舰是战列）');
eq(ctx.flagshipTypeCount['航母'], 1, '旗舰中航母 = 1');

const C = (scope, kind, key, op, n) => ({ scope, kind, key, op, n });
eq(cond.evaluate(C('旗舰', '舰种', '战列', '<', 2), ctx), 'pass',  'A->B 条件「旗舰为 战列<2」应满足');
eq(cond.evaluate(C('旗舰', '舰种', '战列', '=', 2), ctx), 'fail',  'A->C 条件「旗舰为 战列=2」应不满足');
eq(cond.evaluate(C('舰队', '舰种', '航母', '>=', 3), ctx), 'fail', 'D->I 条件「航母≥3」应不满足');
eq(cond.evaluate(C('舰队', '舰种', '航母', '<', 3), ctx),  'pass', 'D->F 条件「航母<3」应满足');
eq(cond.evaluate(C('舰队', '阵营', '奥鲁加', '<', 4), ctx), 'pass', 'B->E 条件「奥鲁加<4」应满足');
eq(cond.evaluate(C('舰队', '阵营', '奥鲁加', '>=', 4), ctx), 'fail', 'B->D 条件「奥鲁加≥4」应不满足');
eq(cond.evaluate(C('舰队', '舰灵数', null, '>=', 10), ctx), 'fail', 'L->P 条件「舰灵数≥10」应不满足');

// 均速 = (30+38+36+33+33)/5 = 34
eq(Math.round(ctx.avgSpeed * 100) / 100, 34, '舰队均速值 = 34');
eq(ctx.scout, 200, '舰队索敌值 = 20+22+40+60+58 = 200');
eq(cond.evaluate(C('舰队', '均速', null, '<', 34), ctx), 'fail', 'C->D 条件「均速<34」在均速=34时应不满足');
eq(cond.evaluate(C('舰队', '均速', null, '>=', 34), ctx), 'pass', 'C->G 条件「均速≥34」应满足');

// 缺 speed 时应判为 unknown 而不是 fail
const partial = cond.buildContext({ teams: [{ ships: ['s1'] }, { ships: ['s3'] }] },
                                  { s1: ships.s1, s3: { id: 's3', oil: 20, type: '战列', faction: '奥鲁加' } });
eq(partial.avgSpeed, null, '有舰灵未录航速时均速为未知');
eq(cond.evaluate(C('舰队', '均速', null, '<', 34), partial), 'unknown', '均速条件在数据缺失时应判 unknown');
// 手动覆盖优先
const overridden = cond.buildContext({ teams: [{ ships: ['s1'] }], avgSpeed: 30, scout: 900 }, ships);
eq(overridden.avgSpeed, 30, '手动指定的均速覆盖自动计算');
eq(cond.evaluate(C('舰队', '索敌', null, '>=', 800), overridden), 'pass', '手动索敌 900 满足「索敌≥800」');

// 多舰种合计（水城魅影 P）：「轻巡、雷巡」按两类之和判定，不是只认第一个舰种，也不要求每类各达标。
const bothTypes = Object.assign({}, ctx, { typeCount: { 轻巡: 1, 雷巡: 1, 驱逐: 2 } });
const bothTypesCond = C('舰队', '舰种', '轻巡、雷巡', '≥', 2);
eq(cond.typeKeys('轻巡、雷巡'), ['轻巡', '雷巡'], 'typeKeys 按顿号拆出多个舰种');
eq(cond.typeKeys('航母'), ['航母'], 'typeKeys 对单项 key 返回单项');
eq(cond.typeKeys(''), [], 'typeKeys 对空 key 返回空数组');
eq(cond.evaluate(bothTypesCond, bothTypes), 'pass', '轻巡 1 + 雷巡 1 = 2，满足「轻巡、雷巡数量≥2」');
eq(cond.evaluate(Object.assign({}, bothTypesCond, { op: '<' }), bothTypes), 'fail', '合计 2 不满足「轻巡、雷巡数量<2」');
eq(cond.evaluate(bothTypesCond, Object.assign({}, ctx, { typeCount: { 轻巡: 2 } })), 'pass', '只有轻巡 2 艘也算两类合计 ≥2');
eq(cond.evaluate(bothTypesCond, Object.assign({}, ctx, { typeCount: { 轻巡: 1, 雷巡: 0 } })), 'fail', '合计只有 1 艘时仍不达标');
eq(cond.valueOfDim('舰队|舰种|轻巡、雷巡', bothTypes), { known: true, value: 2 }, 'valueOfDim 对多舰种维度返回合计');
eq(cond.dimLabel('舰队|舰种|轻巡、雷巡'), '舰队中 轻巡、雷巡', 'dimLabel 保留多舰种列表');
eq(cond.analyze([bothTypesCond, Object.assign({}, bothTypesCond, { op: '<' })]).conflicts.length, 1,
   '多舰种合计维度也参与同维度的冲突检测');

// ---------- 2. 冲突检测 ----------
console.log('\n[2] 条件冲突检测');
const ok = cond.analyze([C('舰队', '舰种', '航母', '<', 3), C('舰队', '舰种', '重巡', '<', 3), C('舰队', '舰种', '驱逐', '>=', 4)]);
eq(ok.conflicts.length, 0, '互不相干的条件不报冲突');
const bad = cond.analyze([C('舰队', '舰种', '航母', '<', 3), C('舰队', '舰种', '航母', '>=', 3)]);
eq(bad.conflicts.length, 1, '互斥分段（航母<3 与 航母≥3）应报冲突');
const tighten = cond.analyze([C('舰队', '舰种', '航母', '<', 5), C('舰队', '舰种', '航母', '>=', 3)]);
eq(tighten.dims[0].lo, 3, '可兼容的收紧: 下界取 max = 3');
eq(tighten.dims[0].hi, 4, '可兼容的收紧: 上界取 min = 4');
eq(tighten.conflicts.length, 0, '可兼容的收紧不算冲突');

// ---------- 3. 油耗公式（对齐你给的例子）----------
console.log('\n[3] 油耗公式核对');
const tinyMap = {
  start: 'S0',
  nodes: {
    S0: { label: '起点', type: 'start', next: [{ to: 'B1', prob: '大', raw: '无条件', cond: [] }] },
    B1: { label: 'B1', type: 'battle', next: [{ to: 'R1', prob: '大', raw: '无条件', cond: [] }] },
    R1: { label: 'R1', type: 'supply', next: [] }   // 故意让它成为终点，便于隔离出"一战一油点"
  }
};
const tinyShips = { a: { id: 'a', oil: 55, type: '战列', faction: '奥鲁加' } };
const tinyForm = { strongTeam: 0, teams: [{ ships: ['a'] }, { ships: [] }] };
const tAnalysis = graph.analyzeRoute(tinyMap, ['S0', 'B1', 'R1']);
eq(tAnalysis.battles, ['B1'], '隔离场景: 1 场战斗');
eq(tAnalysis.oilPoints.length, 1, '隔离场景: 1 个油点');
eq(tAnalysis.oilPoints[0].afterBattle, 1, '油点在第 1 战之后');
eq(tAnalysis.oilPoints[0].basisNode, 'B1', '返油基数是 B1 的出战队伍');

const x1 = oil.compute(tAnalysis, tinyForm, tinyShips, [0], 'x1');
eq(x1.gross, 55, '一倍毛耗 = 55');
eq(x1.refund, 27, '一倍返油 = ⌊55/2⌋ = 27');
eq(x1.net, 28, '一倍净耗 = 28');

const x3 = oil.compute(tAnalysis, tinyForm, tinyShips, [0], 'x3');
eq(x3.gross, 165, '三倍毛耗 = 55×3 = 165');
eq(x3.refund, 82, '三倍返油 = ⌊165/2⌋ = 82（不是 27×3=81）');
eq(x3.net, 83, '三倍净耗 = 83');
eq(x3.ammo, [1, 0], '三倍模式的弹药消耗与一倍相同（1 发）');

// ---------- 4. 每队 5 战上限 + boss 强制强队 ----------
console.log('\n[4] 自动分配约束');
const longMap = { start: 'S0', nodes: { S0: { label: '起点', type: 'start', next: [] } } };
let prev = 'S0';
for (let i = 1; i <= 11; i++) {
  const id = 'B' + i;
  longMap.nodes[prev].next = [{ to: id, prob: '大', raw: '无条件', cond: [] }];
  longMap.nodes[id] = { label: id, type: i === 11 ? 'boss' : 'battle', next: [] };
  prev = id;
}
const longNodes = ['S0'].concat(Array.from({ length: 11 }, (_, i) => 'B' + (i + 1)));
const longA = graph.analyzeRoute(longMap, longNodes);
const r11 = oil.autoAssign(longA, tinyForm, tinyShips, 'x1');
eq(r11.ok, false, '11 场战斗超过两队上限（10），应判定走不通');

// 7 场，其中最后是 boss -> 强队必须打 boss，且两队各 ≤5
const midNodes = ['S0'].concat(Array.from({ length: 7 }, (_, i) => 'B' + (i + 1)));
const midMap = JSON.parse(JSON.stringify(longMap));
midMap.nodes['B7'].type = 'boss';
for (let i = 8; i <= 11; i++) delete midMap.nodes['B' + i];
midMap.nodes['B7'].next = [];
const midA = graph.analyzeRoute(midMap, midNodes);
const twoShips = { a: { id: 'a', oil: 10, type: '战列', faction: '奥鲁加' }, b: { id: 'b', oil: 6, type: '驱逐', faction: '奥鲁加' } };
const twoForm = { strongTeam: 1, teams: [{ ships: ['b'] }, { ships: ['a'] }] };  // 2队(油耗10)是强队
const r7 = oil.autoAssign(midA, twoForm, twoShips, 'x1');
eq(r7.ok, true, '7 场战斗可以分配');
eq(r7.result.assign[6], 1, 'boss 点(B7)必须由强队(索引1)出战');
eq(r7.result.ammo[0] + r7.result.ammo[1], 7, '弹药合计 = 战斗数');
eq(r7.result.ammo[0] <= 5 && r7.result.ammo[1] <= 5, true, '每队弹药不超过 5');
// 强队每战 10，弱队每战 6；7 场里 1 场必须强队，其余 6 场尽量给弱队但弱队上限 5
// => 弱队 5 场(30) + 强队 2 场(20) = 50
eq(r7.result.net, 50, '最省油分配: 弱队打 5 场、强队打 2 场 = 50');

// ---------- 4b. 弹药点（面板原文是红字「弹药-1」）----------
console.log('\n[4b] 弹药点: 经过它要扣一发（= 少一次作战次数）');
// 造一条 n 战链，可选在第 k 战之后插一个弹药点
function makeChain(n, ammoAfterBattle) {
  const m = { start: 'S0', nodes: { S0: { label: '起点', type: 'start', next: [] } } };
  const order = ['S0'];
  for (let i = 1; i <= n; i++) { m.nodes['B' + i] = { label: 'B' + i, type: 'battle', next: [] }; order.push('B' + i); }
  for (let i = 0; i < order.length - 1; i++) {
    m.nodes[order[i]].next = [{ to: order[i + 1], prob: '大', raw: '无条件', cond: [] }];
  }
  if (ammoAfterBattle >= 1 && ammoAfterBattle <= n) {
    const id = 'A' + ammoAfterBattle, after = 'B' + ammoAfterBattle;
    // effect 用旧写法 delta:-1（没写 n）—— 老地图就是这么写的，弹药-1 仍按 1 发扣
    m.nodes[id] = { label: id, type: 'supply', effect: { kind: 'ammo', delta: -1, raw: '弹药-1' },
                    next: m.nodes[after].next };
    m.nodes[after].next = [{ to: id, prob: '大', raw: '无条件', cond: [] }];
    order.splice(order.indexOf(after) + 1, 0, id);
  }
  return { map: m, nodes: order };
}
const c5 = makeChain(5, 0), c5a = makeChain(5, 1);
const a5 = graph.analyzeRoute(c5.map, c5.nodes), a5a = graph.analyzeRoute(c5a.map, c5a.nodes);
eq(a5.battles.length, 5, '对照: 5 场战斗（无弹药点）');
eq(a5a.battles.length, 5, '弹药点场景: 同样是 5 场战斗');
eq(graph.supplyKind(c5a.map.nodes['A1']), 'ammo', 'supplyKind 认出弹药点');
eq(graph.supplyKind(tinyMap.nodes['R1']), 'fuel', '不写 effect 的补给点仍按返油处理');
eq(graph.supplyKind({ type: 'supply', effect: { kind: 'heal', raw: '可回复血量' } }), 'heal', 'supplyKind 认出回血点');
eq(graph.supplyKind({ type: 'supply', effect: { kind: 'heal' } }) === 'fuel', false, '回血点不会被当成油点');
eq(a5a.ammoPoints.map(o => o.node + '@' + o.basisNode), ['A1@B1'], '弹药点基数是它前面那场战斗 B1');
eq(a5a.oilPoints.length, 0, '弹药点不算油点（不参与返油）');
eq(a5a.ammoAfter[0], 1, '第 1 场战斗后面跟了 1 个弹药点');
// 核心: 同一份分配，没弹药点时合法、有弹药点时就不合法 —— 那一队少了一次
eq(oil.ammoLedger(a5, [0, 0, 0, 0, 0]).ok, true, '没有弹药点: 1 队打满 5 战合法');
eq(oil.ammoLedger(a5a, [0, 0, 0, 0, 0]).ok, false, '有弹药点: 1 队只能打 4 战，第 5 战接不上');
eq(oil.ammoLedger(a5a, [0, 0, 0, 0, 1]).ok, true, '把第 5 战交给 2 队就合法（1 队 4 战）');
eq(oil.checkAssignment(a5a, tinyForm, [0, 0, 0, 0, 0]) !== null, true, 'checkAssignment 报出不合法');
eq(oil.checkAssignment(a5a, tinyForm, [0, 0, 0, 0, 1]), null, 'checkAssignment 认这条分配合法');
// 扣的是"上一战那一队"
const ledToll = oil.ammoLedger(a5a, [1, 0, 0, 0, 0]);
eq(ledToll.tolls.length, 1, '产生 1 条扣弹明细');
eq(ledToll.tolls[0].team, 1, '扣的是第 1 战（B1）的出战队伍 = 2 队');
eq(ledToll.tolls[0].applied, true, '这一发正常扣掉');
eq(ledToll.ammo, [4, 2], '2 队 = 1 战 + 扣 1 发 = 2；1 队 4 战');
// 末尾的弹药点不能把已经合法的路线误报成超限（判定只在"要打这一场"时做）
const tailA = (() => { const c = makeChain(5, 5); return graph.analyzeRoute(c.map, c.nodes); })();
eq(tailA.ammoPoints.length, 1, '末尾也放了一个弹药点');
eq(oil.ammoLedger(tailA, [0, 0, 0, 0, 0]).ok, true, '5 战本身都合法，末尾弹药点不再追加战斗，不算违规');
// ≤4 战 + 弹药点：上限不紧，最省油结果与没有弹药点时一致
const c4a = makeChain(4, 1), c4 = makeChain(4, 0);
const fourWith = graph.analyzeRoute(c4a.map, c4a.nodes), fourWithout = graph.analyzeRoute(c4.map, c4.nodes);
eq(fourWith.battles.length, 4, '对照: 4 战路线');
eq(oil.autoAssign(fourWith, twoForm, twoShips, 'x1').result.net,
   oil.autoAssign(fourWithout, twoForm, twoShips, 'x1').result.net,
   '≤4 战时弹药点不改变最省油结果（上限不紧）');
// 早退界: 总消耗 = 战斗数 + 弹药点数，超过 10 直接判不可行
const cBig = makeChain(10, 1);
const bigRes = oil.autoAssign(graph.analyzeRoute(cBig.map, cBig.nodes), twoForm, twoShips, 'x1');
eq(bigRes.ok, false, '10 战 + 1 个弹药点 = 11 发 > 两队合计 10 发，判不可行');
eq(/弹药点/.test(bigRes.reason), true, '理由点明是弹药点扣弹，而不是笼统的走不通');

// ---------- 4c. 「弹药-N」：一次扣几发可配置（新图面板是红字「弹药-2」）----------
console.log('\n[4c] 弹药-N: effect.n 决定扣几发（缺省 1，老数据不变）');
eq(graph.ammoCount({ type: 'supply', effect: { kind: 'ammo', n: 2 } }), 2, 'effect.n=2 → 扣 2 发');
eq(graph.ammoCount({ type: 'supply', effect: { kind: 'ammo' } }), 1, '没写 n 的弹药点按 1 发（老行为不变）');
eq(graph.ammoCount({ type: 'supply', effect: { kind: 'ammo', delta: -1, raw: '弹药-1' } }), 1, '旧写法 delta:-1 等价于 n:1');
eq(graph.ammoCount({ type: 'supply', effect: { kind: 'ammo', delta: -2 } }), 2, '旧写法 delta:-2 也按 2 发认，不会静默当成 1 发');
eq(graph.ammoCount({ type: 'supply', effect: { kind: 'ammo', n: 0 } }), 1, 'n 写坏（0）时兜底 1 发，不悄悄多扣');
eq(graph.ammoCount({ type: 'supply', effect: { kind: 'fuel', percent: 50 } }), 0, '油点不扣弹');
eq(graph.ammoCount({ type: 'supply', effect: { kind: 'heal' } }), 0, '回血点不扣弹');
eq(graph.ammoCount({ type: 'supply' }), 0, '不写 effect 的补给点按油点，不扣弹');
eq(graph.ammoCount({ type: 'battle' }), 0, '战斗点不是弹药点');

// 把 makeChain 造出来的弹药点改成「弹药-N」
function withAmmoN(chain, afterBattle, n) {
  chain.map.nodes['A' + afterBattle].effect = { kind: 'ammo', n: n, raw: '弹药-' + n };
  return chain;
}
const c2n = withAmmoN(makeChain(5, 1), 1, 2);
const a2n = graph.analyzeRoute(c2n.map, c2n.nodes);
eq(a2n.ammoAfter[0], 2, '弹药-2 记成"第 1 战之后扣 2 发"');
eq(a2n.ammoPoints.map(o => o.node + '@' + o.basisNode + '×' + o.n), ['A1@B1×2'], 'ammoPoints 带上弹量 n');
eq(oil.ammoLedger(a2n, [0, 0, 0, 0, 1]).ok, false,
   '弹药-2 时 1 队打 4 战就接不上第 5 战（同一个分配在弹药-1 下是合法的）');
eq(oil.ammoLedger(a5a, [0, 0, 0, 0, 1]).ok, true, '对照: 弹药-1 时这个分配合法');
const led2n = oil.ammoLedger(a2n, [0, 0, 0, 1, 1]);
eq(led2n.ok, true, '弹药-2 时 1 队打 3 战、2 队打 2 战就合法');
eq(led2n.ammo, [5, 2], '1 队 = 3 战 + 扣 2 发 = 5；2 队 2 战 = 2');
eq(led2n.tolls.length, 1, '一个弹药点只产生一条扣弹明细');
eq(led2n.tolls[0].amount, 2, '明细里的弹量 = 2');
eq(led2n.tolls[0].appliedAmount, 2, '两发都扣掉了');
eq(led2n.tolls[0].applied, true, '整条明细扣完 → applied');

// 扣不完的情况：一次要扣的发数超过该队剩余弹药
const c2t = withAmmoN(makeChain(5, 5), 5, 2);
const a2t = graph.analyzeRoute(c2t.map, c2t.nodes);
const led2t = oil.ammoLedger(a2t, [0, 0, 0, 0, 0]);
eq(led2t.ok, true, '末尾弹药-2 不把已经合法的 5 战路线误报成超限');
eq(led2t.tolls[0].applied, false, '1 队已用满 5 发，这 2 发无处可扣');
eq(led2t.tolls[0].appliedAmount, 0, 'appliedAmount 记实际扣掉 0 发');
eq(led2t.ammo, [5, 0], '计数封顶在 5');
const c3n = withAmmoN(makeChain(5, 4), 4, 3);
const a3n = graph.analyzeRoute(c3n.map, c3n.nodes);
const led3n = oil.ammoLedger(a3n, [0, 0, 0, 0, 1]);
eq(led3n.ok, true, '弹药-3 时第 5 战换 2 队就合法');
eq(led3n.tolls[0].amount, 3, '明细弹量 = 3');
eq(led3n.tolls[0].appliedAmount, 1, '1 队只剩 1 发余量，只扣得下 1 发');
eq(led3n.tolls[0].applied, false, '弹量没扣全 → applied=false');
eq(led3n.ammo, [5, 1], '1 队封顶 5 发，2 队 1 战');

// 自动分配: 早退界与穷举都按 N 累计
const c8n = withAmmoN(makeChain(8, 1), 1, 2);
const r8n = oil.autoAssign(graph.analyzeRoute(c8n.map, c8n.nodes), twoForm, twoShips, 'x1');
eq(r8n.ok, true, '8 战 + 弹药-2 = 10 发，正好用满两队合计上限，仍可走通');
eq(r8n.result.ammo[0] + r8n.result.ammo[1], 10, '弹药合计 = 8 战 + 2 发扣弹');
const c9n = withAmmoN(makeChain(9, 1), 1, 2);
const r9n = oil.autoAssign(graph.analyzeRoute(c9n.map, c9n.nodes), twoForm, twoShips, 'x1');
eq(r9n.ok, false, '9 战 + 弹药-2 = 11 发 > 两队合计 10 发，判不可行');
eq(/弹药点/.test(r9n.reason), true, '理由里点明是弹药点扣弹');

// 同一场战斗后跟多个弹药点: 弹量累加到同一格，明细各记各的
const multiAmmoMap = {
  start: 'S0',
  nodes: {
    S0: { label: '起点', type: 'start', next: [{ to: 'B1', prob: '大', raw: '无条件', cond: [] }] },
    B1: { label: 'B1', type: 'battle', next: [{ to: 'A1', prob: '大', raw: '无条件', cond: [] }] },
    A1: { label: 'A1', type: 'supply', effect: { kind: 'ammo', n: 2, raw: '弹药-2' },
          next: [{ to: 'A2', prob: '大', raw: '无条件', cond: [] }] },
    A2: { label: 'A2', type: 'supply', effect: { kind: 'ammo', n: 1, raw: '弹药-1' },
          next: [{ to: 'B2', prob: '大', raw: '无条件', cond: [] }] },
    B2: { label: 'B2', type: 'battle', next: [] }
  }
};
const multiA = graph.analyzeRoute(multiAmmoMap, ['S0', 'B1', 'A1', 'A2', 'B2']);
eq(multiA.ammoAfter, [3, 0], '两个弹药点（2+1）累加到同一场战斗之后（第 2 战之后为 0）');
const multiLed = oil.ammoLedger(multiA, [0, 0]);
eq(multiLed.tolls.map(t => t.node + '×' + t.amount), ['A1×2', 'A2×1'], '每个弹药点各记一条明细，弹量各自保留');
eq(multiLed.ammo, [5, 0], '1 队 = 2 战 + 扣 3 发 = 5');
eq(multiLed.ok, true, '这条 2 战路线仍然合法');

// 兜底：手搓的 analysis 只带 ammoAfter 数值、没有 ammoPoints 时，也要按数值扣
const bareA = { battles: ['B1', 'B2'], bossSet: {}, oilPoints: [], ammoAfter: [2, 0] };
const bareLed = oil.ammoLedger(bareA, [0, 0]);
eq(bareLed.ok, true, '只有 ammoAfter 的 analysis 也能记账');
eq(bareLed.ammo, [4, 0], '1 队 = 2 战 + 扣 2 发 = 4');
eq(bareLed.tolls.length, 1, '兜底也产生一条扣弹明细');
eq(bareLed.tolls[0].amount, 2, '兜底明细的弹量 = ammoAfter 的数值');
eq(bareLed.tolls[0].node, null, '兜底明细没有节点 id');
// compute 是界面取数的那一层，扣弹明细的弹量必须传出去
eq(oil.compute(a2n, tinyForm, tinyShips, [0, 0, 0, 1, 1], 'x1').tolls.map(t => t.amount), [2],
   'compute 返回的扣弹明细带弹量（界面按它显示「弹药-2」）');

// ---------- 5. 真实地图全路线 ----------
console.log('\n[5] 真实地图（博览会的奇妙相遇/地狱EX）');
global.window = {};
require(path.join(__dirname, '..', 'data', 'maps', 'index.js'));
for (const f of global.window.FX_MAP_FILES) require(path.join(__dirname, '..', 'data', 'maps', f));
const map = global.window.FX_MAPS[0];
const routes = graph.enumerateRoutes(map);
const terminals = {};
routes.forEach(r => { const t = r[r.length - 1]; terminals[t] = (terminals[t] || 0) + 1; });
eq(routes.length, 23, '共 23 条路线');
eq(Object.keys(terminals).sort(), ['O', 'Q', 'S'], '终点只有 O / Q / S');
eq(terminals, { O: 7, Q: 7, S: 9 }, '各终点路线数 O=7 Q=7 S=9');

let withOil = 0, maxBattles = 0;
routes.forEach(r => {
  const a = graph.analyzeRoute(map, r);
  if (a.oilPoints.length) withOil++;
  if (a.battles.length > maxBattles) maxBattles = a.battles.length;
});
eq(withOil, 6, '含油点的路线 6 条');
eq(maxBattles, 9, '最长路线 9 战');

// 「落霞枫影 / 地狱EX」: D 是弹药点，H/K 是油点 —— 两类补给点在同一张图里
const lxfy = global.window.FX_MAPS.find(m => m.id === 'luoxiafengying-dex');
eq(!!lxfy, true, '落霞枫影已注册');
eq(graph.enumerateRoutes(lxfy).length, 8, '落霞枫影 8 条路线');
const lxfyA = graph.analyzeRoute(lxfy, ['START', 'A', 'C', 'D', 'E', 'F', 'G', 'I', 'K', 'M']);
eq(lxfyA.battles.length, 7, '落霞枫影 A→C→D→E→F→G→I→K→M: 7 场战斗');
eq(lxfyA.ammoPoints.map(o => o.node + '@' + o.afterBattle + '<' + o.basisNode), ['D@2<C'], 'D 是弹药点，基数是 C');
eq(lxfyA.oilPoints.map(o => o.node), ['K'], '这条路只有 K 是油点，D 不算油点');
// 末战 M 是 boss，必须由强队（twoForm.strongTeam = 1）打
const lxfyAssign = [0, 1, 0, 1, 0, 1, 1];
const lxfyRes = oil.compute(lxfyA, twoForm, twoShips, lxfyAssign, 'x1');
eq(lxfyRes.refunds.length, 1, '弹药点不产生返油（只有 K 一条返油）');
eq(lxfyRes.refunds[0].node, 'K', '返油来自 K');
eq(lxfyRes.tolls.length, 1, '弹药点产生一条扣弹明细');
eq(lxfyRes.tolls[0].team, 1, 'D 扣的是它前面那场 C 的出战队伍（2队）');
eq(lxfyRes.tolls[0].applied, true, '这一发正常扣掉');
eq(lxfyRes.ammo[0] + lxfyRes.ammo[1], 8, '7 场战斗 + 1 个弹药点 = 8 发');
eq(oil.checkAssignment(lxfyA, twoForm, lxfyAssign), null, '这条分配在新口径下仍然合法');
eq(oil.checkAssignment(lxfyA, twoForm, [0, 1, 0, 1, 0, 1, 0]) !== null, true, '末战 boss 不给强队时仍报不合法');

// 用一套编队跑通全部路线，确认自动分配都成立
const realShips = ships;
const realForm = { strongTeam: 0, teams: [{ ships: ['s3', 's1', 's2'] }, { ships: ['s4', 's5'] }] };
let allOk = true, reason = '';
routes.forEach(r => {
  const a = graph.analyzeRoute(map, r);
  const res = oil.autoAssign(a, realForm, realShips, 'x1');
  if (!res.ok) { allOk = false; reason = r.join('>') + ': ' + res.reason; }
});
eq(allOk, true, '全部 23 条路线都能给出合法出战分配' + (allOk ? '' : ' (' + reason + ')'));

// 「电影大作战 / 地狱EX」: 手机横屏图（screen 2316x1080），补给点同时有油点与回血点
const dyzdz = global.window.FX_MAPS.find(m => m.id === 'dianyingdazuozhan-dex');
eq(!!dyzdz, true, '电影大作战已注册');
eq(dyzdz.screen, { w: 2316, h: 1080 }, '电影大作战按手机横屏 2316x1080 记录坐标');
const dyRoutes = graph.enumerateRoutes(dyzdz);
eq(dyRoutes.length, 14, '电影大作战 14 条路线');
const dyTerm = {};
dyRoutes.forEach(r => { const t = r[r.length - 1]; dyTerm[t] = (dyTerm[t] || 0) + 1; });
eq(Object.keys(dyTerm).sort().map(k => k + '=' + dyTerm[k]), ['I=1', 'M=3', 'P=5', 'Q=5'], '终点分布 I=1 M=3 P=5 Q=5');
eq(graph.supplyKind(dyzdz.nodes.G), 'heal', 'G 是回血点（effect.kind=heal）');
eq(graph.isFuelPoint(dyzdz.nodes.F), true, 'F 是油点');
eq(graph.isFuelPoint(dyzdz.nodes.M), true, 'M 是油点（终点版式）');
eq(graph.isFuelPoint(dyzdz.nodes.G), false, '回血点不算油点，不参与返油');
const dyF = graph.analyzeRoute(dyzdz, ['START', 'A', 'B', 'C', 'E', 'F', 'J', 'L', 'M']);
eq(dyF.battles.length, 6, '电影大作战 C→E→F→J→L→M: 6 场战斗（补给点不算战斗）');
eq(dyF.oilPoints.map(o => o.node), ['F', 'M'], '这条路 F / M 两个油点');
eq(graph.armorText(dyzdz.nodes.P), '中甲', '电影大作战 P 点装甲 = 中甲');
eq(graph.armorText(dyzdz.nodes.Q), '轻甲', '电影大作战 Q 点装甲 = 轻甲');

// 「月光下的童话 / 地狱EX」: 第一张带「弹药-2」的图（effect.n=2），首通走 START->B->D->F->G->H->I->M->R
const ygxdth = global.window.FX_MAPS.find(m => m.id === 'yueguangxiaodetonghua-dex');
eq(!!ygxdth, true, '月光下的童话已注册');
eq(Object.keys(ygxdth.nodes).length, 20, '月光下的童话 20 个节点（START + A..S）');
eq(ygxdth.screen, { w: 2316, h: 1080 }, '月光下的童话按手机横屏 2316x1080 记录坐标');
const ygRoutes = graph.enumerateRoutes(ygxdth);
eq(ygRoutes.length, 15, '月光下的童话 15 条路线');
const ygTerm = {};
ygRoutes.forEach(r => { const t = r[r.length - 1]; ygTerm[t] = (ygTerm[t] || 0) + 1; });
eq(Object.keys(ygTerm).sort().map(k => k + '=' + ygTerm[k]), ['O=3', 'P=3', 'R=6', 'S=3'], '终点分布 O=3 P=3 R=6 S=3');
let ygMaxBattles = 0;
ygRoutes.forEach(r => { const a = graph.analyzeRoute(ygxdth, r); if (a.battles.length > ygMaxBattles) ygMaxBattles = a.battles.length; });
eq(ygMaxBattles, 8, '月光下的童话最长路线 8 战');
eq(graph.ammoCount(ygxdth.nodes.F), 2, 'F 是弹药点，面板「弹药-2」→ effect.n = 2');
eq(graph.supplyKind(ygxdth.nodes.F), 'ammo', 'F 的补给效果是 ammo（不是油点）');
eq(graph.isFuelPoint(ygxdth.nodes.F), false, '弹药点不返油，不参与返油计算');
eq(graph.supplyKind(ygxdth.nodes.J), 'heal', 'J 是回血点');
eq(graph.isFuelPoint(ygxdth.nodes.O), true, 'O 是油点终点');
eq(graph.armorText(ygxdth.nodes.R), '重甲', 'R 的 BOSS 装甲 = 重甲');
eq(graph.armorText(ygxdth.nodes.S), '重甲', 'S 的 BOSS 装甲 = 重甲');
eq(ygxdth.nodes.R.goldDrops.map(d => d.name), ['敦刻尔克'], 'R 的金色掉落 = 敦刻尔克');
eq(ygxdth.nodes.S.goldDrops.map(d => d.name), ['希佩尔海军上将'], 'S 的金色掉落 = 希佩尔海军上将');
const ygA = graph.analyzeRoute(ygxdth, ['START', 'B', 'D', 'F', 'G', 'H', 'I', 'M', 'R']);
eq(ygA.battles, ['B', 'D', 'G', 'H', 'I', 'M', 'R'], '首通路线 7 场战斗（F 补给点不算战斗）');
eq(ygA.ammoAfter, [0, 2, 0, 0, 0, 0, 0], '弹药点的 2 发扣在第 2 战（D）之后');
eq(ygA.ammoPoints.map(o => o.node + '@' + o.afterBattle + '<' + o.basisNode + '×' + o.n), ['F@2<D×2'], 'F 扣 2 发，基数是 D');
eq(ygA.oilPoints.length, 0, '首通路线没有油点，不返油');
const ygStrongForm = { strongTeam: 1, teams: [{ ships: ['s1'] }, { ships: ['s2'] }] };
const ygAssign = [0, 1, 0, 0, 0, 0, 1];   // B/G/H/I/M 由 1 队打，D/R（含 boss）由 2 队打
eq(oil.checkAssignment(ygA, ygStrongForm, ygAssign), null, '首通分配（D、R 由强队）合法');
eq(oil.ammoLedger(ygA, ygAssign).ammo, [5, 4], '1 队 5 战满弹、2 队 = D+R 两战 + F 扣 2 = 4 发');

// 「花火之夜 / 地狱EX」: 纸风车图，18 节点 / 21 边 / 6 路线；L 回血、P 油点，Q 两个中甲 BOSS
const hhzy = global.window.FX_MAPS.find(m => m.id === 'huohuozhiye-dex');
eq(!!hhzy, true, '花火之夜已注册');
eq(Object.keys(hhzy.nodes).length, 18, '花火之夜 18 个节点（START + A~Q）');
eq(hhzy.screen, { w: 2316, h: 1080 }, '花火之夜按手机横屏 2316x1080 记录坐标');
eq(hhzy.levelRequirement, 35, '花火之夜等级需求 Lv.35');
const hhRoutes = graph.enumerateRoutes(hhzy);
eq(hhRoutes.length, 6, '花火之夜 6 条路线');
const hhTerm = {};
hhRoutes.forEach(r => { const t = r[r.length - 1]; hhTerm[t] = (hhTerm[t] || 0) + 1; });
eq(Object.keys(hhTerm).sort().map(k => k + '=' + hhTerm[k]), ['N=2', 'Q=4'], '终点分布 N=2 Q=4');
const hhBattleCounts = hhRoutes.map(r => graph.analyzeRoute(hhzy, r).battles.length).sort();
eq(hhBattleCounts, [7, 7, 8, 8, 9, 9], '六条路线的战斗数 7/7/8/8/9/9');
eq(graph.supplyKind(hhzy.nodes.L), 'heal', 'L 是回血点');
eq(graph.isFuelPoint(hhzy.nodes.P), true, 'P 是油点（有出边，经过后继续分流）');
eq(graph.isFuelPoint(hhzy.nodes.L), false, '回血点 L 不算油点，不参与返油');
const hhOil = graph.analyzeRoute(hhzy, ['START', 'A', 'B', 'C', 'D', 'E', 'G', 'K', 'O', 'P', 'Q']);
eq(hhOil.battles, ['A', 'B', 'C', 'D', 'E', 'G', 'K', 'O', 'Q'], '经 P 的路线 9 战（L/P 补给点不算战斗）');
eq(hhOil.oilPoints.map(o => o.node + '@' + o.afterBattle + '<' + o.basisNode), ['P@8<O'], 'P 是第 8 战后的油点，返油基准是 O');
eq(hhOil.ammoPoints.length, 0, '花火之夜没有弹药点');
eq(hhzy.nodes.Q.bosses.map(b => b.type + '×' + b.count + '(' + b.armor + ')'), ['航母×1(中甲)', '航母×1(中甲)'], 'Q 的两个带红标 BOSS 都是 航母×1、中甲');
eq(graph.armorText(hhzy.nodes.Q), '中甲', 'Q 的 BOSS 装甲 = 中甲');
eq(graph.bossTotal(hhzy.nodes.Q), 2, 'Q 共 2 个 BOSS');
eq(graph.armorText(hhzy.nodes.N), '轻甲', 'N 面板大卡片装甲 = 轻甲');
eq(hhzy.nodes.N.bosses.length, 0, 'N 的敌人列表无红标 BOSS，bosses 留空，不虚报 BOSS 数量');
eq(hhzy.nodes.N.armor + '/' + hhzy.nodes.N.bossesFromCard, '轻甲/true', 'N 的轻甲来自大卡片，bossesFromCard 标明来源');
eq(graph.bossTotal(hhzy.nodes.N), 0, 'N 按红标统计为 0 个 BOSS，但类型仍是 boss（强队约束保留）');
eq(hhzy.nodes.Q.goldDrops.map(d => d.name + '/' + d.shipClass + '/' + d.up), ['波拉/扎拉级/true'], 'Q 唯一金色掉落 = 波拉（扎拉级、掉落UP）');
eq(hhzy.nodes.N.goldDrops.map(d => d.name + '/' + d.shipClass + '/' + d.up), ['厌战/伊丽莎白女王级/true'], 'N 唯一金色掉落 = 厌战（伊丽莎白女王级、掉落UP）');
eq(hhzy.nodes.Q.goldDrops[0].faction + '/' + hhzy.nodes.Q.goldDrops[0].shipType, '列加杜/重巡', '波拉国籍舰种逐字 = 列加杜 / 重巡');
eq(hhzy.nodes.N.goldDrops[0].faction + '/' + hhzy.nodes.N.goldDrops[0].shipType, '洛蒙瑞亚/战列', '厌战国籍舰种逐字 = 洛蒙瑞亚 / 战列');


// 「水城魅影 / 地狱EX」: 20 节点 / 30 边 / 30 条简单路线；C↔D 是条件互斥的反向边，P 用多舰种合计
const shui = global.window.FX_MAPS.find(m => m.id === 'shuichengmeiying-dex');
eq(!!shui, true, '水城魅影已注册');
eq(Object.keys(shui.nodes).length, 20, '水城魅影 20 个节点（START + A~S）');
eq(shui.screen, { w: 2316, h: 1080 }, '水城魅影按手机横屏 2316x1080 记录坐标');
eq(shui.levelRequirement, 35, '水城魅影等级需求 Lv.35');
let shuiEdgeCount = 0;
Object.keys(shui.nodes).forEach(id => { shuiEdgeCount += (shui.nodes[id].next || []).length; });
eq(shuiEdgeCount, 30, '水城魅影 30 条有向边');
const shuiRoutes = graph.enumerateRoutes(shui);
eq(shuiRoutes.length, 30, '水城魅影有限枚举出 30 条简单路线');
const shuiTerm = {};
shuiRoutes.forEach(r => { const t = r[r.length - 1]; shuiTerm[t] = (shuiTerm[t] || 0) + 1; });
eq(Object.keys(shuiTerm).sort().map(k => k + '=' + shuiTerm[k]), ['R=15', 'S=15'], '水城魅影终点分布 R=15 S=15');
const shuiBattleDist = {};
shuiRoutes.forEach(r => { const n = graph.analyzeRoute(shui, r).battles.length; shuiBattleDist[n] = (shuiBattleDist[n] || 0) + 1; });
eq(shuiBattleDist, { 5: 6, 6: 21, 7: 3 }, '水城魅影简单路线的战斗数分布 5战×6 / 6战×21 / 7战×3');
eq(shuiRoutes.some(r => r.join('>') === 'START>B>D>C>G>K>O>R'), true, '经 D→C 的条件反向边可以组成简单路线 B→D→C→G');

// C↔D 是游戏真实存在的两点条件分流（同一舰队不可能同时满足，所以不会来回横跳）。
const shuiCD = graph.edgeBetween(shui, 'C', 'D'), shuiDC = graph.edgeBetween(shui, 'D', 'C');
eq(!!shuiCD && !!shuiDC, true, '水城魅影 C→D 与 D→C 两个方向的面板行都保留');
eq(shuiCD.cond[0].kind + '/' + shuiCD.cond[0].key, '阵营/列加杜', 'C→D 条件维度 = 列加杜');
eq([shuiCD.cond[0].op, shuiCD.cond[0].n, shuiDC.cond[0].op, shuiDC.cond[0].n], ['<', 1, '≥', 1], 'C→D 要求列加杜<1，D→C 要求列加杜≥1');
eq(cond.analyze(shuiCD.cond.concat(shuiDC.cond)).conflicts.length, 1, '水城魅影 C↔D 两条反向边条件合取后必冲突');
eq(graph.edgeBetween(shui, 'C', 'G').cond[0].n, 1, 'C→G 要求至少 1 个列加杜');
eq(graph.edgeBetween(shui, 'D', 'H').cond[0].op, '<', 'D→H 要求没有列加杜');

// P 的「舰队中任意包含 轻巡、雷巡数量≥2」是一句条件，按两类合计（轻巡 1 + 雷巡 1 就满足）。
const shuiPQ = graph.edgeBetween(shui, 'P', 'Q'), shuiPS = graph.edgeBetween(shui, 'P', 'S');
eq(shuiPQ.raw, '舰队中任意包含 轻巡、雷巡数量≥2', 'P→Q 面板原文含「轻巡、雷巡」');
eq(shuiPQ.cond.length, 1, 'P→Q 的合计条件是一条谓词，不是要求两类各 ≥2 的 AND');
eq([shuiPQ.cond[0].kind, shuiPQ.cond[0].key, shuiPQ.cond[0].op, shuiPQ.cond[0].n], ['舰种', '轻巡、雷巡', '≥', 2], 'P→Q 编码为 kind=舰种、key=轻巡、雷巡、op=≥、n=2');
eq([shuiPS.cond[0].key, shuiPS.cond[0].op, shuiPS.cond[0].n], ['轻巡、雷巡', '<', 2], 'P→S 是同一个多舰种维度 <2');
eq(cond.evaluate(shuiPQ.cond[0], bothTypes), 'pass', '轻巡 1 + 雷巡 1 走 P→Q');
eq(cond.evaluate(shuiPS.cond[0], bothTypes), 'fail', '轻巡 1 + 雷巡 1 不走 P→S');
eq(cond.evaluate(shuiPS.cond[0], Object.assign({}, ctx, { typeCount: { 重巡: 3 } })), 'pass', '没有轻巡/雷巡（合计 0）走 P→S');

// 均速阈值的三个岔口（B/F/J）以及补给点种类。
eq(['B>D', 'B>F', 'F>H', 'F>J', 'J>L', 'J>N'].map(k => { const a = k.split('>'); const e = graph.edgeBetween(shui, a[0], a[1]); return e.raw; }),
   ['舰队均速值<34', '舰队均速值≥34', '舰队均速值<35', '舰队均速值≥35', '舰队均速值<36', '舰队均速值≥36'], 'B/F/J 的六个均速阈值逐条对上');
eq(graph.supplyKind(shui.nodes.G) + '/' + shui.nodes.G.icon, 'heal/heart', 'G 是绿色爱心回血点');
eq(graph.supplyKind(shui.nodes.Q) + '/' + shui.nodes.Q.icon, 'fuel/can', 'Q 是绿色油罐油点');
eq(graph.isFuelPoint(shui.nodes.G), false, '回血点 G 不算油点');
eq(graph.isFuelPoint(shui.nodes.Q), true, '油点 Q 参与返油');
const shuiQRoute = graph.analyzeRoute(shui, ['START', 'A', 'E', 'G', 'K', 'O', 'Q', 'R']);
eq(shuiQRoute.battles, ['A', 'E', 'K', 'O', 'R'], '经 G、Q 的路线 5 战（两个补给点都不算战斗）');
eq(shuiQRoute.oilPoints.map(o => o.node + '@' + o.afterBattle + '<' + o.basisNode), ['Q@4<O'], 'G 不返油，Q 是第 4 战后的油点、基准 O');
eq(shuiQRoute.ammoPoints.length, 0, '水城魅影没有弹药点');
const shuiNoFuel = graph.analyzeRoute(shui, ['START', 'A', 'C', 'G', 'K', 'O', 'R']);
eq(shuiNoFuel.oilPoints.length, 0, '只经过回血点 G 不产生返油');

// 两个终点 BOSS R/S：各只有一个红标敌人，装甲重甲；两个金色掉落均已点开头像核对。
eq(shui.nodes.R.bosses.map(b => b.type + '×' + b.count + '(' + b.armor + ')'), ['航战×1(重甲)'], 'R = 航战×1、重甲');
eq(shui.nodes.S.bosses.map(b => b.type + '×' + b.count + '(' + b.armor + ')'), ['装母×1(重甲)'], 'S = 装母×1、重甲');
eq(graph.armorText(shui.nodes.R), '重甲', 'R 装甲显示 = 重甲');
eq(graph.armorText(shui.nodes.S), '重甲', 'S 装甲显示 = 重甲');
eq(graph.bossTotal(shui.nodes.R), 1, 'R 只有 1 个 BOSS');
eq(graph.bossTotal(shui.nodes.S), 1, 'S 只有 1 个 BOSS');
eq(shui.nodes.R.goldDrops.map(d => [d.name, d.faction, d.shipType, d.shipClass, d.up].join('/')), ['天鹰/列加杜/航母/天鹰级/true'], 'R 唯一金色掉落 = 天鹰（列加杜/航母/天鹰级/掉落UP）');
eq(shui.nodes.S.goldDrops.map(d => [d.name, d.faction, d.shipType, d.shipClass, d.up].join('/')), ['朱塞佩·加里波第/列加杜/轻巡/阿布鲁奇公爵级/true'], 'S 唯一金色掉落 = 朱塞佩·加里波第（列加杜/轻巡/阿布鲁奇公爵级/掉落UP）');
eq((shui.nodes.R.otherDropsGold || []).concat(shui.nodes.S.otherDropsGold || []).length, 0, 'R/S 没有额外金色非 UP 掉落');

// 所有地图的节点坐标都必须落在各自 screen 记录的画面内（换设备分辨率时最容易错的地方）
const outOfScreen = [];
global.window.FX_MAPS.forEach(m => {
  const sw = (m.screen && m.screen.w) || 1920, sh = (m.screen && m.screen.h) || 1080;
  Object.keys(m.nodes).forEach(id => {
    const n = m.nodes[id];
    if (!(n.x >= 0 && n.x <= sw && n.y >= 0 && n.y <= sh)) outOfScreen.push(m.id + '/' + id);
  });
});
eq(outOfScreen, [], '所有地图节点坐标都在各自 screen 画面内');

// ---------- 6. 阵营表 ----------
console.log('\n[6] 阵营表 / 舰种枚举');
require(path.join(__dirname, '..', 'data', 'factions.js'));
require(path.join(__dirname, '..', 'data', 'shiptypes.js'));
const F = global.window.FX_FACTIONS;
const L = global.window.FX_FACTION_LABEL;
const A = global.window.FX_ANNOTATE_FACTIONS;

eq(!!F['凤棲'], true, '阵营名是「凤棲」（木+妻），不是「凤栖」');
eq(F['凤栖'], undefined, '不存在误读成「凤栖」的键');
eq(L('奥鲁加'), '奥鲁加（德）', '显示名带国家后缀：奥鲁加（德）');
eq(L('无阵营'), '无阵营', '无阵营不加后缀');
eq(L('伽纳伊'), '伽纳伊（?）', '国家未知显示为 伽纳伊（?）');
eq(L('不存在的东西'), '不存在的东西', '未知阵营原样返回');
eq(A('舰队中<奥鲁加>数量≥4'), '舰队中<奥鲁加（德）>数量≥4', '条件原文里的阵营被标注上国家');
eq(A('旗舰为 战列<2'), '旗舰为 战列<2', '不含阵营的条件原文不被改动');

// 地图里出现的阵营必须都在阵营表里 —— 这条能直接抓住"阵营名写错/写漏"这类问题。
// 扫描的是**全部已注册地图**，不是只扫第一张，否则新图引用新阵营时会漏检。
const usedFactions = new Set();
(global.window.FX_MAPS || []).forEach(m => Object.values(m.nodes).forEach(n => (n.next || []).forEach(e => (e.cond || []).forEach(c => {
  if (c.kind === '阵营' && c.key) usedFactions.add(c.key);
}))));
const unknownFactions = Array.from(usedFactions).filter(k => !F[k]);
eq(unknownFactions, [], '所有地图条件引用的阵营都在阵营表里（实测引用: ' + Array.from(usedFactions).sort().join('/') + '）');

// ---------- 7. 覆盖规划 ----------
console.log('\n[7] 覆盖规划');
const coverage = require(path.join(__dirname, '..', 'app', 'coverage.js'));
const allBattle = Object.keys(map.nodes).filter(id => graph.isBattle(map.nodes[id]));
eq(allBattle.length, 18, '战斗节点共 18 个（15 普通 + 3 BOSS）');

const solAll = coverage.solve(map, graph, allBattle, { allowRetreat: true });
eq(solAll.ok, true, '全灰地图可解');
eq(solAll.runCount, 4, '最少 4 趟');
eq(solAll.totalBattles, 25, '允许撤退时最少 25 战');
const covered = new Set();
solAll.runs.forEach(r => r.battleSet.forEach(id => covered.add(id)));
eq(allBattle.filter(id => !covered.has(id)), [], '方案确实覆盖了全部战斗节点');

const solNoRetreat = coverage.solve(map, graph, allBattle, { allowRetreat: false });
eq(solNoRetreat.totalBattles, 28, '不允许撤退时最少 28 战');
eq(solNoRetreat.totalBattles >= solAll.totalBattles, true, '允许撤退不会算出更差的解');

const solRuns = coverage.solve(map, graph, allBattle, { allowRetreat: true, objective: 'runs' });
eq(solRuns.runCount <= solAll.runCount, true, '「最少趟数」模式的趟数不超过「最少战数」模式');

const doneSet = ['A', 'B', 'E', 'H', 'L', 'P'];
const rest = allBattle.filter(id => !doneSet.includes(id));
const solMid = coverage.solve(map, graph, rest, { allowRetreat: true });
eq(solMid.runCount, 3, 'A/B/E/H/L/P 已通过时最少 3 趟');
eq(solMid.totalBattles, 21, 'A/B/E/H/L/P 已通过时最少 21 战');

eq(coverage.solve(map, graph, [], {}).empty, true, '没有目标节点时返回空方案');

const solFiltered = coverage.solve(map, graph, allBattle, { allowRetreat: true, filter: () => false });
eq(solFiltered.ok, false, '所有路线都被过滤掉时应判无解');
eq(solFiltered.uncovered.length, 18, '无解时列出全部未覆盖节点，而不是只丢一句无解');

/* 委托解锁要求跑遍**所有节点**，非战斗节点（补给点）也算目标。
 * 覆盖判定必须看「路线经过的全部节点」，不是只看战斗点 —— 否则补给点永远算没覆盖，
 * 含它的规划会误报无解。 */
const nonBattleIds = Object.keys(map.nodes).filter(id => !graph.isBattle(map.nodes[id]) && map.nodes[id].type !== 'start');
eq(nonBattleIds, ['R'], '本图的非战斗节点只有补给点 R（起点不算覆盖目标）');
const allCoverIds = Object.keys(map.nodes).filter(id => map.nodes[id].type !== 'start');
eq(allCoverIds.length, 19, '全部覆盖目标共 19 个（18 战斗 + 1 补给）');
const solCoverAll = coverage.solve(map, graph, allCoverIds, { allowRetreat: true });
eq(solCoverAll.ok, true, '把补给点也算进目标时仍然可解');
eq(solCoverAll.totalBattles, 25, '包含 R 后本图总战数不变（最优解本来就走 P→R→S）');
const coveredAll = new Set();
solCoverAll.runs.forEach(r => r.newCovered.forEach(id => coveredAll.add(id)));
eq(allCoverIds.filter(id => !coveredAll.has(id)), [], '方案覆盖了含非战斗节点在内的全部目标');
const solOnlyR = coverage.solve(map, graph, ['R'], { allowRetreat: true });
eq(solOnlyR.ok, true, '只把补给点 R 当目标也能规划（以前只按战斗点算会误报无解）');
eq(solOnlyR.totalBattles, 6, '只要求通过补给点 R 时需要 6 战（A-B-E-H-L-P-R）');
eq(solOnlyR.runs[0].newCovered, ['R'], '新增覆盖里能标出非战斗节点 R');
eq(solOnlyR.runs[0].nodes.indexOf('R') > 0, true, '方案路线确实经过 R');

/* 目标集选择：网页端的「包括非战斗节点」开关与命令行共用 coverage.targets()。
 * 默认口径必须含非战斗节点（委托解锁要跑遍所有节点），显式 false 才退回老口径。 */
eq(coverage.nodeIds(map).length, 19, '可跟踪节点 = 除起点外全部节点（19 个）');
eq(coverage.targets(map, graph, {}, { includeBoss: true, includeNonBattle: true }), allCoverIds,
   '默认选项：目标 = 除起点外全部节点（含补给点）');
eq(coverage.targets(map, graph, {}, {}), allCoverIds, '不传选项时也默认包含非战斗节点');
eq(coverage.targets(map, graph, {}, { includeBoss: true, includeNonBattle: false }), allBattle,
   '关掉「包括非战斗节点」→ 退回只看战斗节点的老口径');
const noBossWithSupply = coverage.targets(map, graph, {}, { includeBoss: false, includeNonBattle: true });
eq(noBossWithSupply.includes('R'), true, '不含 BOSS 时补给点 R 仍是目标');
eq(noBossWithSupply.includes('O'), false, '不含 BOSS 时 BOSS 点不算目标');
eq(coverage.targets(map, graph, { R: true }, {}).includes('R'), false, '已通过的补给点不再算目标');
eq(coverage.targets(map, graph, { O: true }, {}).includes('O'), false, '已通过的 BOSS 点不再算目标');
eq(coverage.targets(map, graph, {}, { includeNonBattle: false }).includes('R'), false, '只算战斗节点时 R 不在目标里');

const px = (n, c) => Array.from({ length: n }, () => c);
eq(coverage.classifyNodePixels({ type: 'battle' }, px(10, { r: 132, g: 240, b: 252 })), 'visited', '青蓝像素 → 战斗点已通过');
eq(coverage.classifyNodePixels({ type: 'battle' }, px(10, { r: 192, g: 192, b: 192 })), 'unvisited', '灰白像素 → 未通过');
eq(coverage.classifyNodePixels({ type: 'boss' }, px(10, { r: 216, g: 48, b: 72 })), 'visited', '红色像素 → BOSS 已通过');
eq(coverage.classifyNodePixels({ type: 'supply' }, px(10, { r: 180, g: 252, b: 144 })), 'visited', '亮绿像素 → 补给点已通过');

/* samplePixels 的坐标系取地图数据的 screen，而不是写死 1920x1080：
 * 手机横屏截图（如 2316x1080）也要能对齐坐标，否则采样点会整体偏掉。 */
const pxMap = {
  screen: { w: 2316, h: 1080 },
  nodes: { X: { type: 'battle', x: 1158, y: 540 } }
};
const gotPts = [];
const rawPx = coverage.samplePixels(pxMap, graph, 2316, 1080, (x, y) => { gotPts.push([x, y]); return { r: 0, g: 0, b: 0 }; });
eq(Object.keys(rawPx).join(','), 'X', '坐标测试图里只有战斗点 X');
eq(gotPts.every(p => Math.abs(p[0] - 1158) <= 27 && Math.abs(p[1] - 540) <= 27), true,
   '2316x1080 图按 screen 原尺寸采样（不再固定除以 1920）');

/* 截图采样范围：战斗点和补给点（委托要求走遍所有节点，补给点也要能自动标记）；
 * 起点每次出击必然经过、未知类型没校准过配色 → 都不采样。 */
const scopeMap = {
  screen: { w: 2316, h: 1080 },
  nodes: {
    X: { type: 'battle', x: 1158, y: 540 },
    Y: { type: 'supply', x: 100, y: 100 },
    Z: { type: 'start', x: 500, y: 500 },
    U: { type: 'mystery', x: 700, y: 700 }
  }
};
eq(Object.keys(coverage.samplePixels(scopeMap, graph, 2316, 1080, () => ({ r: 0, g: 0, b: 0 }))).sort().join(','),
   'X,Y', 'samplePixels 采样战斗点与补给点，起点/未知类型不采样');
const gotPts2 = [];
coverage.samplePixels({ nodes: { X: { type: 'battle', x: 960, y: 540 } } }, graph, 3840, 2160,
  (x, y) => { gotPts2.push([x, y]); return { r: 0, g: 0, b: 0 }; });
eq(gotPts2.every(p => Math.abs(p[0] - 1920) <= 60 && Math.abs(p[1] - 1080) <= 60), true,
   '没有 screen 字段的老数据仍按 1920x1080 缺省坐标系缩放（2 倍图采样点落在 1920/1080 附近）');

/* 用真实游戏截图采样出来的像素回归测试分类器。
 * 夹具由 app/coverage.js 的 samplePixels 对 shots/_sample_map.png 采样生成，
 * 那张图上 A/B/E/H/L/P 是青蓝、S 是红骷髅、其余灰白。
 * 游戏改配色时这条会先炸 —— 那时需要重新校准 classifyNodePixels 的阈值。 */
const fixture = require(path.join(__dirname, 'fixtures', 'node-icon-samples.json'));
const classified = {};
Object.keys(fixture.samples).forEach(id => {
  const a = fixture.samples[id];
  const arr = [];
  for (let i = 0; i < a.length; i += 3) arr.push({ r: a[i], g: a[i + 1], b: a[i + 2] });
  classified[id] = coverage.classifyNodePixels(map.nodes[id], arr);
});
eq(Object.keys(classified).filter(id => !classified[id]), [], '真实截图里没有无法判定的节点');
eq(Object.keys(classified).filter(id => classified[id] === 'visited').sort(),
   fixture.expectedVisited.slice().sort(),
   '真实截图的已通过判定与预期一致（A B E H L P 是青蓝六边形、S 是红骷髅）');
eq(coverage.solve(map, graph, allBattle.filter(id => fixture.expectedVisited.indexOf(id) < 0), { allowRetreat: true }).totalBattles,
   20, '按截图识别出的当前进度，还需 3 趟共 20 战');

// ---------- 8. 编队占用 / 重复编入 / 维度取值 ----------
console.log('\n[8] 编队占用与重复编入');
require(path.join(__dirname, '..', 'app', 'store.js'));
const store = global.window.FX.store;
eq(store.state.coverageOpts.includeNonBattle, true, '覆盖规划默认包含非战斗节点（委托解锁要跑遍所有节点）');

const fleetA = { id: 'f1', teams: [{ ships: ['a', 'b'] }, { ships: ['c'] }] };
eq(store.usageOf(fleetA), { a: 0, b: 0, c: 1 }, 'usageOf 标出每艘船被哪个队伍占用');

const dupFleet = { id: 'f2', teams: [{ ships: ['a', 'b'] }, { ships: ['b', 'c'] }] };
eq(store.dedupeFleet(dupFleet), ['b'], 'dedupeFleet 找出跨队重复的 b 并返回');
eq(dupFleet.teams[0].ships, ['a', 'b'], '先出现的那份保留');
eq(dupFleet.teams[1].ships, ['c'], '后出现的那份被移除');

const f3 = { id: 'f3', teams: [{ ships: ['a'] }, { ships: [] }] };
eq(store.addShipToTeam(f3, 1, 'a'), false, '同一艘船不能编入第二个队伍');
eq(store.addShipToTeam(f3, 1, 'z'), true, '未被占用的船可以加入');
eq(f3.teams[1].ships, ['z'], '确实加进了目标队伍');
eq(store.addShipToTeam(f3, 1, 'z'), false, '同一队内也不能重复加入');

const f4 = { id: 'f4', teams: [{ ships: ['1', '2', '3', '4', '5', '6'] }, { ships: [] }] };
eq(store.addShipToTeam(f4, 0, 'x'), false, '队伍满 6 个后不能再加');

// 一键清空某一队：只清这一队，另一队和编队本身都不动
const fClear = { id: 'fclear', name: '编队1', strongTeam: 1, teams: [{ ships: ['a', 'b'] }, { ships: ['c'] }] };
eq(store.clearTeam(fClear, 0), 2, 'clearTeam 返回被清掉的舰灵数');
eq(fClear.teams[0].ships, [], '1 队被清空');
eq(fClear.teams[1].ships, ['c'], '2 队原样不动');
eq(fClear.name, '编队1', '编队名保留');
eq(fClear.strongTeam, 1, '「强队」设置保留');
eq(store.clearTeam(fClear, 0), 0, '清一个本来就空的队伍返回 0，不报错');
eq(store.clearTeam(fClear, 9), 0, '队伍序号越界返回 0，不报错');
eq(store.clearTeam(null, 0), 0, '编队为空返回 0，不报错');
// 清空后占用应被释放：原来的 a 现在能编进 2 队
eq(store.usageOf(fClear), { c: 1 }, '清空后该队的占用被释放');
eq(store.addShipToTeam(fClear, 1, 'a'), true, '被清出来的船可以再编进另一队');

const f5 = { id: 'f5', teams: [{ ships: ['a', 'b', 'c'] }, { ships: [] }] };
store.setFlagship(f5, 0, 'c');
eq(f5.teams[0].ships, ['c', 'a', 'b'], 'setFlagship 把目标移到队首（队首即旗舰）');

console.log('\n[9] 维度取值与差距计算（组队时实时对比条件用）');
eq(cond.valueOfDim('舰队|舰种|航母', ctx), { known: true, value: 2 }, 'valueOfDim 取到舰队航母数');
eq(cond.valueOfDim('旗舰|舰种|战列', ctx), { known: true, value: 1 }, 'valueOfDim 取到旗舰中的战列数');
eq(cond.valueOfDim('舰队|舰灵数|', ctx), { known: true, value: 5 }, 'valueOfDim 取到舰灵总数');
eq(cond.valueOfDim('舰队|均速|', ctx), { known: true, value: 34 }, 'valueOfDim 取到均速');
eq(cond.rangeVerdict(3, 12, { known: true, value: 2 }), { state: 'fail', gap: { need: 1, dir: '少' } }, 'rangeVerdict 算出还差 1 艘');
eq(cond.rangeVerdict(3, 12, { known: true, value: 3 }), { state: 'pass', gap: null }, '刚好达标判 pass');
eq(cond.rangeVerdict(0, 2, { known: true, value: 5 }), { state: 'fail', gap: { need: 3, dir: '多' } }, '超出上限算出多 3');
eq(cond.rangeVerdict(0, 2, { known: false, value: null }), { state: 'unknown', gap: null }, '数据不足判 unknown');
eq(cond.dimLabel('舰队|舰种|航母'), '舰队中 航母', 'dimLabel 描述舰种维度');
eq(cond.dimLabel('旗舰|舰种|战列'), '旗舰中 战列', 'dimLabel 描述旗舰维度');
eq(cond.dimLabel('舰队|阵营|奥鲁加', global.window.FX_FACTION_LABEL), '舰队中 <奥鲁加（德）>', 'dimLabel 给阵营补上国家');

console.log('\n[9b] 条件行的「来源 → 目标」标注（编队面板实时对比用）');
const routeEdges = [
  { from: 'START', to: 'A', edge: { cond: [C('舰队', '舰种', '战列', '>=', 1)] } },
  { from: 'D', to: 'G', edge: { cond: [C('舰队', '舰灵数', null, '<', 8)] } },
  { from: 'G', to: 'K', edge: { cond: [C('舰队', '阵营', '尤奈特', '<', 2)] } },
  { from: 'N', to: 'S', edge: { cond: [] } }                       // 无条件边：不产生标注
];
const hops = cond.dimHops(routeEdges);
eq(hops['舰队|舰种|战列'], ['START → A'], '舰队中 战列 回指到 START → A');
eq(hops['舰队|舰灵数|'], ['D → G'], '舰灵数 回指到 D → G');
eq(hops['舰队|阵营|尤奈特'], ['G → K'], '阵营维度也回指到边');
eq(hops['舰队|阵营|洛蒙瑞亚'], undefined, '路线上没有的维度不产生标注');
eq(cond.dimHops([{ from: 'A', to: 'B', edge: { cond: [] } }]), {}, '无条件边不产生节点标注');
eq(cond.dimHops(null), {}, '传 null 不崩');
// 同一维度由多条边共同约束：按出现顺序全部列出，不丢也不重复
const twoEdgeHops = cond.dimHops([
  { from: 'A', to: 'B', edge: { cond: [C('舰队', '舰种', '驱逐', '>=', 2)] } },
  { from: 'C', to: 'D', edge: { cond: [C('舰队', '舰种', '驱逐', '<', 5)] } },
  { from: 'E', to: 'F', edge: { cond: [C('舰队', '舰种', '驱逐', '>=', 2)] } }
]);
eq(twoEdgeHops['舰队|舰种|驱逐'], ['A → B', 'C → D', 'E → F'], '同维度多边按出现顺序全部列出');
eq(cond.dimHops([{ from: 'A', to: 'B', edge: { cond: [C('舰队', '舰种', '驱逐', '>=', 2), C('舰队', '舰种', '驱逐', '<', 5)] } }])['舰队|舰种|驱逐'],
   ['A → B'], '同一条边上同维度的多个谓词只标一次');

// 用真实地图把「截图那一块」的口径锁死：平安夜这条路线渲染出来就该是这四行。
const pye = global.window.FX_MAPS.filter(m => m.id === 'pinganye-dex')[0];
const pyeDims = cond.analyze(graph.routeConds(graph.analyzeRoute(pye, ['START', 'A', 'D', 'G', 'K', 'N', 'S']))).dims;
const pyeHops = cond.dimHops(graph.analyzeRoute(pye, ['START', 'A', 'D', 'G', 'K', 'N', 'S']).conditions);
eq(pyeDims.map(d => cond.dimLabel(d.dimKey) + ' 　需 ' + (d.lo === d.hi ? ('= ' + d.lo) : (d.lo + '~' + d.hi))),
   ['舰队中 战列 　需 1~12', '舰队中 舰灵数 　需 4~7', '舰队中 <尤奈特> 　需 0~1', '舰队中 <洛蒙瑞亚> 　需 = 0'],
   '平安夜 START→A→D→G→K→N→S 的四行：维度与区间');
eq(pyeDims.map(d => (pyeHops[d.dimKey] || []).join('、')),
   ['START → A', 'D → G', 'G → K', 'N → S'],
   '这四行各自标到正确的来源 → 目标');
eq(pyeDims.filter(d => !(pyeHops[d.dimKey] || []).length).length, 0,
   'dimHops 覆盖 analyze 出来的每一个维度，不会出现空标注');

console.log('\n[9c] 「手动指定」覆盖值必须被同一套判定读到（实时刷新修的就是这条链路）');
// 面板每一行 = valueOfDim(dimKey, ctx) + rangeVerdict(lo, hi, v)，ctx 由 fillStats 每次重建。
// 所以只要输入事件重跑 fillStats，行就必须跟着变 —— 这里锁住"重建 ctx 就能拿到新判定"。
const scoutRow = cond.analyze([C('舰队', '索敌', null, '<', 600)]).dims[0];
eq([scoutRow.lo, scoutRow.hi], [0, 599], '「舰队索敌值<600」的可行区间是 0~599');
const manualCtx = (v) => cond.buildContext({ teams: [{ ships: ['x'] }], scout: v },
                                          { x: { id: 'x', type: '驱逐', faction: '奥鲁加' } });
eq(cond.rangeVerdict(scoutRow.lo, scoutRow.hi, cond.valueOfDim('舰队|索敌|', manualCtx(900))),
   { state: 'fail', gap: { need: 301, dir: '多' } }, '手动填 900 → 超出 301');
eq(cond.rangeVerdict(scoutRow.lo, scoutRow.hi, cond.valueOfDim('舰队|索敌|', manualCtx(500))),
   { state: 'pass', gap: null }, '把 900 改成 500 → 同一行立刻达标');
eq(cond.valueOfDim('舰队|索敌|', manualCtx('')).known, false, '清空覆盖值 → 回到「未知」（舰灵没录索敌）');

console.log('\n[10] 文件与草稿合并（data/ships.js 可在外部批量生成）');
eq(store.mergeById([{ id: 'a', oil: 1 }, { id: 'b', oil: 2 }], [{ id: 'a', oil: 9 }], []).map(s => s.id + ':' + s.oil),
   ['a:9', 'b:2'], '草稿里的改动优先，文件里新增的补进来');
eq(store.mergeById([{ id: 'a' }], [], []).map(s => s.id), ['a'], '草稿为空时全部来自文件');
eq(store.mergeById([{ id: 'a' }, { id: 'b' }], [{ id: 'a' }], ['b']).map(s => s.id), ['a'], '墓碑挡住在文件里复活的本机删除项');
eq(store.mergeById([], [{ id: 'a' }], []).map(s => s.id), ['a'], '文件为空时保留草稿');

console.log('\n[11] 数据与求值器的契约');
// 地图数据里的运算符是全角（游戏面板原文就是 ≥），求值器原来只认半角，导致全角 ≥ 走进 default：
// 区间退化成整个定义域、求值恒 fail —— 而旧测试用的是半角，正好错开没抓到。
const KNOWN_OPS = ['<', '<=', '=', '>=', '>'];
const KNOWN_KINDS = ['舰种', '阵营', '舰灵数', '均速', '索敌'];
const badOps = [], badKinds = [], badKeys = [];
(global.window.FX_MAPS || []).forEach(m => Object.keys(m.nodes).forEach(id => {
  (m.nodes[id].next || []).forEach(e => (e.cond || []).forEach(c => {
    if (KNOWN_OPS.indexOf(cond.normOp(c.op)) < 0) badOps.push(`${m.id}/${id}->${e.to} op=${c.op}`);
    if (KNOWN_KINDS.indexOf(c.kind) < 0) badKinds.push(`${m.id}/${id}->${e.to} kind=${c.kind}`);
    if ((c.kind === '舰种' || c.kind === '阵营') && !c.key) badKeys.push(`${m.id}/${id}->${e.to} ${c.kind} 缺 key`);
  }));
}));
eq(badOps, [], '所有地图数据的运算符都能被求值器识别（含全角 ≥）');
eq(badKinds, [], '所有地图数据的 kind 都被支持');
eq(badKeys, [], '所有地图的舰种/阵营条件都带 key');

// 多舰种 key 用顿号拆开后，每一项都必须是游戏里真实存在的舰种；不能把顿号写错或混入整句原文。
const badShipKeys = [];
(global.window.FX_MAPS || []).forEach(m => Object.keys(m.nodes).forEach(id => {
  (m.nodes[id].next || []).forEach(e => (e.cond || []).forEach(c => {
    if (c.kind !== '舰种') return;
    cond.typeKeys(c.key).forEach(t => {
      if (global.window.FX_SHIP_TYPES.indexOf(t) < 0) badShipKeys.push(`${m.id}/${id}->${e.to} ${t}`);
    });
  }));
}));
eq(badShipKeys, [], '所有地图的舰种条件（含多舰种并列）拆出的每一项都在舰种表里');

// 反向边只有在两条边的条件合取必冲突时才允许（水城魅影 C↔D）；否则同一舰队可能来回横跳。
const badReverse = [];
(global.window.FX_MAPS || []).forEach(m => Object.keys(m.nodes).forEach(id => {
  (m.nodes[id].next || []).forEach(e => {
    if (id === e.to) { badReverse.push(`${m.id}/${id} 自环`); return; }
    if (id > e.to) return;
    const rev = (m.nodes[e.to].next || []).find(x => x.to === id);
    if (rev && !cond.analyze((e.cond || []).concat(rev.cond || [])).conflicts.length)
      badReverse.push(`${m.id}/${id}<->${e.to}`);
  });
}));
eq(badReverse, [], '所有地图的反向边要么不存在，要么两侧条件互斥');

// 弹药点 effect 的契约：弹量写 effect.n（≥1 的整数，缺省 1），旧写法 delta 兼容但不能再错
const badAmmo = [];
(global.window.FX_MAPS || []).forEach(m => Object.keys(m.nodes).forEach(id => {
  const n = m.nodes[id];
  if (graph.supplyKind(n) !== 'ammo') {
    if (n.effect && n.effect.n !== undefined) badAmmo.push(`${m.id}/${id} 只有弹药点能带 effect.n`);
    return;
  }
  const e = n.effect || {};
  if (e.n !== undefined && (typeof e.n !== 'number' || !Number.isInteger(e.n) || e.n < 1)) badAmmo.push(`${m.id}/${id} n=${JSON.stringify(e.n)}`);
  if (e.delta !== undefined && (typeof e.delta !== 'number' || !Number.isInteger(e.delta) || e.delta > -1)) badAmmo.push(`${m.id}/${id} delta=${JSON.stringify(e.delta)}`);
  if (graph.ammoCount(n) < 1) badAmmo.push(`${m.id}/${id} 弹量<1`);
}));
eq(badAmmo, [], '所有地图的弹药点弹量都合法（effect.n 为 ≥1 整数，旧写法 delta 等价）');

// terminal: true 是"这个普通战斗点/补给点确实是终点"的显式确认（validate_map 据此不再报警），
// 所以它只能出现在 battle/supply 且必须真的没有出边 —— 写错要当错误报出来。
const badTerminals = [];
(global.window.FX_MAPS || []).forEach(m => Object.keys(m.nodes).forEach(id => {
  const n = m.nodes[id];
  if (!n.terminal) return;
  if ((n.next || []).length) badTerminals.push(`${m.id}/${id} 标了 terminal 但还有出边`);
  if (n.type !== 'battle' && n.type !== 'supply') badTerminals.push(`${m.id}/${id} 类型 ${n.type} 不能用 terminal`);
}));
eq(badTerminals, [], 'terminal: true 只用在 battle/supply 且必须没有出边');

// 反向：非 boss 的叶节点必须显式写 terminal: true（这是"确认它是终点"的凭据），
// 这样即使有人只跑 npm test、没跑 validate_map，也抓得到漏标的终点。
const missingTerminal = [];
(global.window.FX_MAPS || []).forEach(m => Object.keys(m.nodes).forEach(id => {
  const n = m.nodes[id];
  if (!(n.next || []).length && n.type !== 'boss' && !n.terminal) missingTerminal.push(`${m.id}/${id} (${n.type})`);
}));
eq(missingTerminal, [], '非 boss 的终点节点都写了 terminal: true');

eq(cond.normOp('≥'), '>=', 'normOp 把全角 ≥ 归一化成 >=');
eq(cond.normOp('≤'), '<=', 'normOp 把全角 ≤ 归一化成 <=');
eq(cond.normOp('<='), '<=', 'normOp 不动半角运算符');
eq(cond.rangeOf({ scope: '舰队', kind: '舰种', key: '航母', op: '≥', n: 3 }), { lo: 3, hi: 12 }, '全角 ≥ 求出的区间正确');
// 均速是实数: '<' / '>' 的边界不能按 n∓1 吸附，否则「均速 35.0」会被提示成不满足 <35.5，
// 而 evaluate 判它 pass —— 提示与判定自相矛盾（就是落霞枫影 J→L 那个 35.5 阈值）
eq(cond.isRealDim({ scope: '舰队', kind: '均速', op: '<', n: 35.5 }), true, '均速被识别为实数维度');
eq(cond.isRealDim({ scope: '舰队', kind: '舰灵数', op: '<', n: 10 }), false, '舰灵数仍是整数维度');
eq(cond.rangeOf({ scope: '舰队', kind: '均速', key: null, op: '<', n: 35.5 }), { lo: 0, hi: 35.49 }, '均速 <35.5 的区间上界 = 35.49');
eq(cond.rangeOf({ scope: '舰队', kind: '均速', key: null, op: '>', n: 35.5 }), { lo: 35.51, hi: 99 }, '均速 >35.5 的区间下界 = 35.51');
eq(cond.rangeOf({ scope: '舰队', kind: '均速', key: null, op: '<', n: 34 }), { lo: 0, hi: 33.99 }, '均速 <34 的上界 = 33.99');
eq(cond.rangeVerdict(0, 35.49, { known: true, value: 35 }).state, 'pass', '均速 35.0 的提示判定 = 落在 <35.5 区间内');
eq(cond.evaluate({ scope: '舰队', kind: '均速', key: null, op: '<', n: 35.5 },
                  cond.buildContext({ avgSpeed: 35, teams: [] }, {})), 'pass', '均速 35.0 的实际求值也是 pass（两层一致）');
eq(cond.rangeOf({ scope: '舰队', kind: '舰种', key: '航母', op: '<', n: 3 }), { lo: 0, hi: 2 }, '整数维度 <3 仍然吸附成 ≤2');
eq(cond.evaluate({ scope: '舰队', kind: '舰种', key: '航母', op: '≥', n: 3 }, ctx), 'fail', '全角 ≥ 求值：航母=2 不满足 ≥3');
eq(cond.evaluate({ scope: '舰队', kind: '舰种', key: '航母', op: '≥', n: 2 }, ctx), 'pass', '全角 ≥ 求值：航母=2 满足 ≥2');
eq(cond.analyze([{ scope: '舰队', kind: '舰种', key: '航母', op: '≥', n: 3 },
                 { scope: '舰队', kind: '舰种', key: '航母', op: '<', n: 3 }]).conflicts.length, 1,
   '全角 ≥ 也参与冲突检测');

console.log('\n[12] 舰灵搜索/筛选/排序');
require(path.join(__dirname, '..', 'app', 'fleet-ui.js'));
const ui = global.window.FX.fleetUi._test;
const V = (patch) => Object.assign(ui.freshView(), patch || {});

const shipsForUI = [
  { id: 'a', name: '拉菲(DD-459)', type: '驱逐', faction: '尤奈特', oil: 32, speed: 38 },
  { id: 'b', name: '拉菲·改(DD-724)', type: '驱逐', faction: '尤奈特', oil: 31, speed: 34, fav: true },
  { id: 'c', name: '俾斯麦', type: '战列', faction: '奥鲁加', oil: 45, speed: 30 },
  { id: 'd', name: '苍龙', type: '航母', faction: '八咫', oil: 40, speed: 34 }
];
eq(ui.matchesView(shipsForUI[0], V()), true, '无筛选时全部命中');
eq(ui.matchesView(shipsForUI[0], V({ q: '拉菲' })), true, '按舰名子串命中');
eq(ui.matchesView(shipsForUI[2], V({ q: '拉菲' })), false, '子串不匹配的排除');
eq(ui.matchesView(shipsForUI[2], V({ types: { 战列: true } })), true, '按舰种筛命中');
eq(ui.matchesView(shipsForUI[0], V({ types: { 战列: true } })), false, '按舰种筛排除其他舰种');
eq(ui.matchesView(shipsForUI[2], V({ factions: { 奥鲁加: true } })), true, '按国籍筛命中');
eq(ui.matchesView(shipsForUI[0], V({ favOnly: true })), false, '只看收藏排除未收藏的');
eq(ui.matchesView(shipsForUI[1], V({ favOnly: true })), true, '只看收藏保留收藏的');

// 排序方向：用一组没有收藏的数据，避免"收藏置顶"掩盖方向问题
const noFav = shipsForUI.map(s => ({ id: s.id, name: s.name, type: s.type, faction: s.faction, oil: s.oil, speed: s.speed }));
eq(ui.sortList(noFav, V({ sort: 'oil', desc: true }), null).map(s => s.oil), [45, 40, 32, 31], '油耗 高→低：最大的在前');
eq(ui.sortList(noFav, V({ sort: 'oil', desc: false }), null).map(s => s.oil), [31, 32, 40, 45], '油耗 低→高：最小的在前');
eq(ui.sortList(noFav, V({ sort: 'speed', desc: true }), null).map(s => s.speed), [38, 34, 34, 30], '航速 高→低 正确');
eq(ui.sortList(noFav, V({ sort: 'type' }), null).map(s => s.type), ['驱逐', '驱逐', '战列', '航母'], '按舰种排序（顺序取自 shiptypes 枚举）');
eq(ui.sortList(shipsForUI, V({ sort: 'oil', desc: true }), null)[0].id, 'b', '收藏的永远置顶，不受排序方向影响');

console.log('\n[13] BOSS 点装甲（一个点可能有多个 BOSS，装甲类型可能不止一种）');
eq(graph.armorText(map.nodes.O), '重甲', 'O 点装甲 = 重甲');
eq(graph.bossTotal(map.nodes.O), 1, 'O 点有 1 个 BOSS');
eq(graph.armorText(map.nodes.Q), '中甲', 'Q 点装甲 = 中甲');
eq(graph.bossTotal(map.nodes.Q), 1, 'Q 点有 1 个 BOSS');
eq(graph.armorList(map.nodes.S), ['轻甲', '中甲'], 'S 点有两种装甲（轻甲 + 中甲）');
eq(graph.armorText(map.nodes.S), '轻甲+中甲', 'S 点装甲显示成 轻甲+中甲');
eq(graph.bossTotal(map.nodes.S), 2, 'S 点有 2 个 BOSS（轻巡 + 战巡）');
eq(graph.armorList({ armor: '中甲' }), ['中甲'], '兼容只写单个 armor 的旧数据');
eq(graph.armorList({}), [], '没有 BOSS 数据时返回空数组而不是崩掉');
// 数据完整性：所有 boss 点都必须是 bosses 数组，且每项带 type/armor。
// 唯一例外：面板没有红标 BOSS 时，显式 bossesFromCard:true + armor 可让 bosses 为空（花火之夜 N）。
const badBoss = [];
global.window.FX_MAPS.forEach(m => Object.keys(m.nodes).forEach(id => {
  const n = m.nodes[id];
  if (n.type !== 'boss') return;
  if (!Array.isArray(n.bosses)) { badBoss.push(m.id + '/' + id + ' 缺 bosses 数组'); return; }
  if (!n.bosses.length) {
    if (!(n.bossesFromCard && n.armor)) badBoss.push(m.id + '/' + id + ' bosses 为空且无 bossesFromCard+armor');
    return;
  }
  if (n.bosses.some(b => !b || !b.type || !b.armor)) badBoss.push(m.id + '/' + id + ' boss 条目缺 type/armor');
}));
eq(badBoss, [], '所有 BOSS 点的 bosses 数据都完整（type + armor；仅显式 bossesFromCard 可留空）');

console.log('\n[14] 一轮代币收益（限时活动口径: BOSS 90 / 普通战斗点 40 / 非战斗点 0）');
eq(oil.TOKEN_REWARD, { boss: 90, battle: 40 }, '代币单价集中在 TOKEN_REWARD 一处，便于修正');
const tokOf = ns => oil.tokens(graph.analyzeRoute(map, ns), map);
// START->A->B->D->I 全程都是普通战斗点
eq(tokOf(['START', 'A', 'B', 'D', 'I']).total, 160, '4 个普通战斗点 = 4×40 = 160');
eq(tokOf(['START', 'A', 'B', 'D', 'I']).bossCount, 0, '该路线没有 BOSS');
eq(tokOf(['START', 'A', 'B', 'D', 'I']).detail.length, 4, 'detail 只列真的给代币的节点');
// 同一族路线带上补给点 R，代币不应因此变化（补给点是非战斗点）
eq(tokOf(['START', 'A', 'B', 'E', 'H', 'L', 'P', 'R', 'S']).total, 330, '6 个战斗点 + 1 个 BOSS = 6×40+90 = 330，补给点 R 不给');
eq(tokOf(['START', 'A', 'B', 'E', 'H', 'L', 'P', 'R', 'S']).battleCount, 6, '普通战斗点计数不含补给点与起点');
eq(tokOf(['START', 'A', 'B', 'E', 'H', 'L', 'P', 'R', 'S']).bossCount, 1, 'BOSS 计数 = 1（R 是补给点，不算）');
eq(tokOf(['START']).total, 0, '只有起点时收益为 0');
// 健壮性：坏输入不崩
eq(oil.tokens(null, map).total, 0, 'analysis 为空时返回 0 而不是崩掉');
eq(oil.tokens({ nodes: ['不存在的节点'] }, map).total, 0, '未知节点 id 直接跳过');
eq(oil.tokens({ nodes: ['START'] }, null).total, 0, 'map 为空时返回 0 而不是崩掉');

console.log('\n[15] 路线历史（本地、按地图隔离、手动/自动各留最新一条）');
// 重置历史，避免受前面用例影响
store.state.historyByMap = {};
store.recordHistory('mA', 'manual', ['START', 'A', 'B']);
eq(store.historyOf('mA').manual.nodes, ['START', 'A', 'B'], '手动路线记下来了');
eq(store.historyOf('mA').auto, null, '刚记手动时没有自动历史');

store.recordHistory('mA', 'manual', ['START', 'A', 'B', 'D']);
eq(store.historyOf('mA').manual.nodes, ['START', 'A', 'B', 'D'], '同一种历史只保留最新的一条（旧的被顶掉）');
store.recordHistory('mA', 'auto', ['START', 'C', 'F']);
eq(store.historyOf('mA').manual.nodes, ['START', 'A', 'B', 'D'], '记自动不会动到手动那条');
eq(store.historyOf('mA').auto.nodes, ['START', 'C', 'F'], '自动路线单独存');

// 按地图隔离
store.recordHistory('mB', 'auto', ['START', 'X']);
eq(store.historyOf('mA').auto.nodes, ['START', 'C', 'F'], '另一张地图的历史不会覆盖本图的');
eq(store.historyOf('mB').manual, null, '另一张地图的手动槽是空的');
eq(Object.keys(store.state.historyByMap).sort(), ['mA', 'mB'], '历史按地图 id 分开存');

// 只起点一个节点的不算路线（清空/撤回到底时不该把之前的记录冲掉）
eq(store.recordHistory('mA', 'manual', ['START']), null, '只有起点时不记录');
eq(store.historyOf('mA').manual.nodes, ['START', 'A', 'B', 'D'], '被忽略的短路线没有冲掉已有记录');
eq(store.recordHistory('mA', 'manual', []), null, '空路线也不记录');
eq(store.recordHistory('mA', 'bogus', ['START', 'A']), null, '未知的 kind 直接忽略');

// 排序：同图取两条中较新的一条当排序依据；两条各自的时间都保留
store.state.historyByMap = {};
store.recordHistory('old', 'manual', ['START', 'A']);
store.recordHistory('new', 'manual', ['START', 'B']);
store.state.historyByMap.old.manual.at = 1000;
store.state.historyByMap.new.manual.at = 2000;
store.state.historyByMap.new.auto = { nodes: ['START', 'C'], at: 3000 };
eq(store.historyList().map(x => x.mapId), ['old', 'new'], '按时间从老到新排列');
eq(store.historyList()[1].latest, 3000, '同图取手动/自动里较新的那个当排序依据');
eq([store.historyList()[1].manual.at, store.historyList()[1].auto.at], [2000, 3000], '两条各自的记录时间都留着');

// 删除 / 清空
eq(store.deleteHistory('new', 'auto'), true, '删掉单条自动历史');
eq(store.historyOf('new').auto, null, '自动那条没了');
eq(store.historyOf('new').manual.nodes, ['START', 'B'], '手动那条还在');
eq(store.deleteHistory('new', 'manual'), true, '再删掉手动那条');
eq(store.state.historyByMap['new'], undefined, '两条都没了就整条地图记录一起清掉');
eq(store.deleteHistory('new', 'manual'), false, '重复删除返回 false 而不是报错');
eq(store.clearHistory('old'), true, '清空某张地图的全部历史');
eq(store.historyByMap === undefined && store.state.historyByMap.old, undefined, '清空后该地图不再出现在列表里');
eq(store.historyList(), [], '全清空后列表为空');

// ---------- 16. 路线历史写入浏览器缓存 + 旧 local/history.local.js 一次性迁移 ----------
console.log('\n[16] 路线历史浏览器缓存持久化与旧文件一次性迁移');
const fakeStorage = { data: null };
global.window.localStorage = {
  getItem: () => fakeStorage.data,
  setItem: (k, v) => { fakeStorage.data = v; },
  removeItem: () => { fakeStorage.data = null; }
};
global.window.FX_SHIPS = [];
global.window.FX_FLEETS = [];

// 场景 A：从旧版 local/history.local.js 切回浏览器缓存 —— 草稿里缺 historyByMap，应一次性迁入并落盘
global.window.FX_HISTORY = {
  mLegacy: { manual: { nodes: ['START', 'A', 'B'], at: 1234 }, auto: null }
};
fakeStorage.data = JSON.stringify({ ships: [], fleets: [] });
store.init();
eq(store.historyOf('mLegacy').manual.nodes, ['START', 'A', 'B'], '草稿缺 historyByMap 时从 FX_HISTORY 一次性迁入');
eq(JSON.parse(fakeStorage.data).historyByMap.mLegacy.manual.nodes, ['START', 'A', 'B'], '迁入后立刻落盘到 localStorage');

// 场景 B：改写与清空都会写进 localStorage，且不会因为旧文件还在而"复活"
store.recordHistory('mNew', 'auto', ['START', 'C', 'D']);
eq(JSON.parse(fakeStorage.data).historyByMap.mNew.auto.nodes, ['START', 'C', 'D'], '新增历史即时写入 localStorage');
eq(global.window.FX_HISTORY.mNew, undefined, '深拷贝隔离：修改 state.historyByMap 不会污染 window.FX_HISTORY');

store.clearHistory('mLegacy');
store.clearHistory('mNew');
eq(JSON.parse(fakeStorage.data).historyByMap, {}, '全部清空后 localStorage 里保留空对象 {}');
store.init();
eq(store.historyList(), [], '重新加载后以 localStorage 的 {} 为准，不会被旧 FX_HISTORY 复活');

// 场景 C：重开页面后正常从 localStorage 读回历史（不再依赖 FX_HISTORY）
global.window.FX_HISTORY = undefined;
store.recordHistory('mKeep', 'manual', ['START', 'X', 'Y']);
store.state.historyByMap = {};
store.init();
eq(store.historyOf('mKeep').manual.nodes, ['START', 'X', 'Y'], '刷新/重开页面直接从 localStorage 恢复历史');

// 场景 D：全新空浏览器且存在 FX_HISTORY 时也能正常一次性导入
fakeStorage.data = null;
global.window.FX_HISTORY = { mFresh: { manual: null, auto: { nodes: ['START', 'Z'], at: 5678 } } };
store.init();
eq(store.historyOf('mFresh').auto.nodes, ['START', 'Z'], '全新空缓存时也能从 FX_HISTORY 一次性导入');
eq(JSON.parse(fakeStorage.data).historyByMap.mFresh.auto.nodes, ['START', 'Z'], '导入结果同步写入 localStorage');
global.window.FX_HISTORY = undefined;

// ---------- 17. 旧草稿里的覆盖规划选项 ----------
console.log('\n[17] 旧草稿的覆盖规划选项（包括非战斗节点默认开）');
/* 老版本草稿里的 coverageOpts 没有 includeNonBattle 字段。委托解锁要求跑遍所有节点，
 * 所以这种旧草稿读出来必须是「勾上」，不能因为缺字段变成关掉。 */
fakeStorage.data = JSON.stringify({ ships: [], fleets: [], coverageOpts: { allowRetreat: false } });
store.init();
eq(store.state.coverageOpts.includeNonBattle, true, '旧草稿缺字段 → includeNonBattle 默认开');
eq(store.state.coverageOpts.allowRetreat, false, '旧草稿里已存的其他选项保持不变');
fakeStorage.data = JSON.stringify({ ships: [], fleets: [], coverageOpts: { includeNonBattle: false } });
store.init();
eq(store.state.coverageOpts.includeNonBattle, false, '草稿里明确关掉时保持关掉');

console.log(`\n=== ${pass} 通过, ${fail} 失败 ===\n`);
process.exit(fail ? 1 : 0);
