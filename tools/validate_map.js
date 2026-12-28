/* 地图数据校验 + 路线枚举
 * 用法: node tools/validate_map.js [地图id]
 *
 * 校验项:
 *   1. 所有 next.to 都必须是已定义的节点
 *   2. 双向边检查：A->B 与 B->A 默认不允许；只有一对反向边的条件合并后必定矛盾
 *      （例如水城魅影 C↔D 的 列加杜<1 / ≥1）才放行 —— 同舰队不可能来回横跳
 *   3. 从 start 出发所有节点可达
 *   4. 终点节点 next 必须为空; 非终点必须非空
 *      —— 普通战斗点 / 补给点做终点时要在数据里写 terminal: true 明确确认，
 *         否则报"没有出边但不是 boss"的警告；反过来 terminal: true 也必须真的没有出边、
 *         且类型只能是 battle / supply（写错会报错，不是警告）
 *   5. 同一节点的多条分支条件不应完全相同
 *   6. BOSS 点的 bosses 须为非空数组；唯一例外是显式 bossesFromCard:true 且给 armor 的
 *      无红标 BOSS 面板（花火之夜 N），此时 bosses 可为空，BOSS 数记 0、装甲读大卡片 armor
 *   7. 补给点 effect 合法: kind 只能是 fuel / ammo / heal；弹药点的弹量写 effect.n
 *      （≥1 的整数，缺省 1），旧写法 effect.delta: -1 仍兼容但不再推荐；
 *      effect 只允许出现在补给点上
 * 输出: 每条 start->终点 的路线, 含战斗数、油点位置、弹药点弹量、条件链
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const graph = require(path.join(root, 'app', 'graph.js'));
const conditions = require(path.join(root, 'app', 'conditions.js'));
global.window = {};
require(path.join(root, 'data', 'maps', 'index.js'));
for (const f of global.window.FX_MAP_FILES) {
  require(path.join(root, 'data', 'maps', f));
}
const MAPS = global.window.FX_MAPS;
const wantId = process.argv[2];
const map = wantId ? MAPS.find(m => m.id === wantId) : MAPS[0];
if (!map) { console.error('map not found:', wantId); process.exit(1); }

const N = map.nodes;
let errors = 0, warns = 0;
const err = m => { errors++; console.log('  [ERROR] ' + m); };
const warn = m => { warns++; console.log('  [WARN ] ' + m); };

console.log(`\n=== ${map.event} / ${map.difficulty}  (${Object.keys(N).length} 节点) ===\n`);

console.log('--- 1. 目标节点合法性 ---');
const edges = [];
for (const [id, n] of Object.entries(N)) {
  for (const e of (n.next || [])) {
    if (!N[e.to]) err(`${id} -> ${e.to} 目标节点不存在`);
    else edges.push([id, e.to, e]);
  }
}
if (!errors) console.log(`  OK (${edges.length} 条边)`);

console.log('--- 2. 双向边检查 ---');
const byDir = {};
for (const [a, b, e] of edges) (byDir[`${a}>${b}`] = byDir[`${a}>${b}`] || []).push(e);
let bi = 0, exclusivePairs = 0;
for (const key of Object.keys(byDir)) {
  const a = key.slice(0, key.indexOf('>')), b = key.slice(key.indexOf('>') + 1);
  if (a === b) { err(`自环边: ${a} -> ${b}`); bi++; continue; }
  if (a > b) continue;                      // 每对无序节点只查一次
  const fwd = byDir[`${a}>${b}`], rev = byDir[`${b}>${a}`];
  if (!rev) continue;
  let allExclusive = true;
  for (const ea of fwd) for (const eb of rev) {
    const together = (ea.cond || []).concat(eb.cond || []);
    if (!conditions.analyze(together).conflicts.length) allExclusive = false;
  }
  if (allExclusive) exclusivePairs++;
  else { err(`条件不互斥的双向边: ${a} <-> ${b}（两条反向边的条件可能同时成立）`); bi++; }
}
if (!bi) console.log(exclusivePairs ? `  OK (${exclusivePairs} 对条件互斥的反向边，不会来回横跳)` : '  OK (无双向边)');

console.log('--- 3. 可达性 ---');
const seen = new Set([map.start]);
const q = [map.start];
while (q.length) for (const e of (N[q.pop()].next || [])) if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to); }
const unreachable = Object.keys(N).filter(id => !seen.has(id));
if (unreachable.length) err(`不可达: ${unreachable.join(', ')}`);
else console.log(`  OK (从 ${map.start} 可达全部 ${seen.size} 个节点)`);

console.log('--- 4. 终点/分支一致性 ---');
const BATTLE = new Set(['battle', 'boss']);
for (const [id, n] of Object.entries(N)) {
  const outs = n.next || [];
  // 普通战斗点 / 补给点做终点是允许的（面板上确实没有后续节点行），但要求数据里
  // 显式写 terminal: true —— 这就是对这条警告的"确认"，避免真漏采时也悄悄放过。
  // 反向也要查：标了 terminal 却还有出边、或把 terminal 用在 boss/start 上，都是数据写错了。
  if (outs.length === 0 && n.type !== 'boss' && !n.terminal) {
    warn(`${id} (${n.type}) 没有出边但不是 boss —— 确认是否真的是终点（确认后在数据里写 terminal: true）`);
  }
  if (n.terminal) {
    if (outs.length > 0) err(`${id} 标了 terminal: true 但还有 ${outs.length} 条出边`);
    if (n.type !== 'battle' && n.type !== 'supply') {
      err(`${id} 标了 terminal: true，但 terminal 只允许用在 battle / supply 上（当前类型 ${n.type}）`);
    }
  }
}
console.log(`  终点: ${Object.entries(N).filter(([, n]) => (n.next || []).length === 0).map(([id]) => id).join(', ')}`);

console.log('--- 5. 同一节点分支条件重复检查 ---');
for (const [id, n] of Object.entries(N)) {
  const raws = (n.next || []).map(e => e.raw);
  if (new Set(raws).size !== raws.length) err(`${id} 存在重复分支条件: ${raws.join(' | ')}`);
}
if (!errors) console.log('  OK');

console.log('--- 6. BOSS 点数据完整性 ---');
for (const [id, n] of Object.entries(N)) {
  if (n.type !== 'boss') continue;
  if (!Array.isArray(n.bosses)) { err(`${id} 是 BOSS 点但没有 bosses 数组`); continue; }
  if (!n.bosses.length) {
    // 极端面板：标题是战斗点(BOSS)，但敌人列表没有任何红色 BOSS 横幅（花火之夜 N）。
    // 不能为了过校验虚报 BOSS 数量；只有显式标 bossesFromCard 且给了大卡片装甲才放行。
    if (n.bossesFromCard && n.armor) {
      console.log(`  ${id}: 大卡片 ${n.armor}；无红标 BOSS 条目，bosses 留空（bossesFromCard）`);
      continue;
    }
    err(`${id} 是 BOSS 点但 bosses 为空（若确无带红标 BOSS，须写 armor + bossesFromCard: true）`);
    continue;
  }
  n.bosses.forEach((b, i) => {
    if (!b || !b.type) err(`${id} 第 ${i + 1} 个 BOSS 缺 type`);
    if (!b || !b.armor) err(`${id} 第 ${i + 1} 个 BOSS 缺 armor`);
    if (b && b.count !== undefined && (typeof b.count !== 'number' || b.count < 1)) err(`${id} 第 ${i + 1} 个 BOSS 的 count 非法: ${b.count}`);
  });
  console.log(`  ${id}: ${graph.armorText(n)}  ${graph.bossTotal(n)} 个 BOSS  ` +
    n.bosses.map(b => `${b.type}×${b.count || 1}(${b.armor})`).join(' + '));
}

console.log('--- 7. 补给点 effect（含弹药点弹量）---');
const SUPPLY_KINDS = new Set(['fuel', 'ammo', 'heal']);
const ammoList = [];
for (const [id, n] of Object.entries(N)) {
  if (n.type !== 'supply') {
    if (n.effect) warn(`${id} (${n.type}) 不是补给点却写了 effect`);
    continue;
  }
  const e = n.effect;
  if (!e) continue;                     // 不写 effect 的补给点按 fuel 处理（老数据兼容）
  const kind = e.kind || 'fuel';
  if (!SUPPLY_KINDS.has(kind)) warn(`${id} 的 effect.kind=${kind} 不是已知的 fuel / ammo / heal`);
  if (kind === 'ammo') {
    // 「弹药-N」: 弹量写在 effect.n（≥1 的整数），缺省 1；老数据写 effect.delta: -1 等价于 n: 1
    if (e.n !== undefined && (typeof e.n !== 'number' || !Number.isInteger(e.n) || e.n < 1)) {
      err(`${id} 的 effect.n 必须是 ≥1 的整数（弹药扣几发），当前 ${JSON.stringify(e.n)}`);
    }
    if (e.delta !== undefined && (typeof e.delta !== 'number' || !Number.isInteger(e.delta) || e.delta > -1)) {
      err(`${id} 的 effect.delta 必须是 ≤-1 的整数（旧写法，等价于 n: 1），当前 ${JSON.stringify(e.delta)}`);
    }
    if (e.n !== undefined && e.delta !== undefined && e.n !== -e.delta) {
      err(`${id} 的 effect.n=${e.n} 与旧写法 effect.delta=${e.delta} 对不上，只写一个`);
    }
    if (e.n === undefined && e.delta === undefined) {
      // 老图都写了 delta:-1；只写 raw 时弹量没法从数据确定，用警告让人显式写出来
      warn(`${id} 是弹药点但没写 effect.n（当前按 1 发算）；面板若是「弹药-2」请写 n: 2`);
    }
    ammoList.push(`${id}（弹药-${graph.ammoCount(n)}）`);
  } else if (e.n !== undefined) {
    err(`${id} 只有弹药点能带 effect.n（当前 kind=${kind}）`);
  }
}
if (ammoList.length) console.log('  弹药点: ' + ammoList.join(', '));
else console.log('  OK (本图没有弹药点)');

console.log(`\n--- 路线枚举 (${map.start} -> 各终点) ---`);
const paths = [];
(function dfs(cur, acc) {
  if (acc.length > 30) return;
  const outs = N[cur].next || [];
  if (outs.length === 0) { paths.push(acc.slice()); return; }
  for (const e of outs) {
    const at = acc.indexOf(e.to);
    if (at >= 0) {
      // 环上条件互相矛盾 = 同编队不可能沿这个方向绕回来，不算可疑漏边（如水城魅影 C↔D）。
      // 只有无法证明互斥的环才警告。
      const cycleConds = (e.cond || []).slice();
      for (let k = at; k + 1 < acc.length; k++) {
        const ce = (N[acc[k]].next || []).find(x => x.to === acc[k + 1]);
        if (ce) for (const c of (ce.cond || [])) cycleConds.push(c);
      }
      if (conditions.analyze(cycleConds).conflicts.length === 0)
        warn(`条件不互斥的环: ${acc.slice(at).concat(e.to).join('->')}, 已跳过该分支`);
      continue;
    }
    acc.push(e.to); dfs(e.to, acc); acc.pop();
  }
})(map.start, [map.start]);

paths.sort((a, b) => a.length - b.length);
const fmtCond = e => e.cond.length === 0 ? '无条件'
  : e.cond.map(c => `${c.scope === '旗舰' ? '旗舰中' : '舰队中'}${c.key || ''}${c.kind}${c.op}${c.n}`).join(' 且 ');
let i = 0;
for (const p of paths) {
  i++;
  const battles = p.filter(id => BATTLE.has(N[id].type));
  const supplies = p.filter(id => graph.isFuelPoint(N[id]));
  const supplyInfo = supplies.map(sid => {
    const idx = p.indexOf(sid);
    let ord = 0, prev = null;
    for (let k = 0; k < idx; k++) if (BATTLE.has(N[p[k]].type)) { ord++; prev = p[k]; }
    return `${sid}(第${ord}战后, 基准=${prev || '无'})`;
  });
  // 弹药点（effect.kind='ammo'）：不返油，只把它前面那场战斗的出战队伍弹药减 N 发
  const ammoInfo = p.filter(id => graph.supplyKind(N[id]) === 'ammo').map(aid => {
    const idx = p.indexOf(aid);
    let ord = 0, prev = null;
    for (let k = 0; k < idx; k++) if (BATTLE.has(N[p[k]].type)) { ord++; prev = p[k]; }
    return `${aid}×${graph.ammoCount(N[aid])}(第${ord}战后, 基准=${prev || '无'})`;
  });
  console.log(`\n  #${i} ${p.join(' -> ')}`);
  console.log(`     战斗 ${battles.length} 场: ${battles.join(', ')}   [终点 ${p[p.length - 1]} 装甲=${graph.armorText(N[p[p.length - 1]])}]`);
  console.log(`     油点: ${supplyInfo.length ? supplyInfo.join('; ') : '无'}`);
  if (ammoInfo.length) console.log(`     弹药点: ${ammoInfo.join('; ')}`);
  const conds = [];
  for (let k = 0; k + 1 < p.length; k++) {
    const e = (N[p[k]].next || []).find(x => x.to === p[k + 1]);
    if (e && e.cond.length) conds.push(`${p[k]}->${p[k + 1]}: ${fmtCond(e)}`);
  }
  console.log(`     条件: ${conds.length ? conds.join(' | ') : '无（全程无条件）'}`);
}

console.log(`\n=== 结果: ${errors} 个错误, ${warns} 个警告, 共 ${paths.length} 条路线 ===\n`);
process.exit(errors ? 1 : 0);
