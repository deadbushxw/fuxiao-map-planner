/* 图模型: 路线枚举 + 路线分析（战斗数、油点定位、条件链）
 *
 * 「路线」= 从起点到某个终点的节点序列。普通活动图是无环的；枚举仍用 visited 去重并带环检测，
 * 以便同一套代码用于可能出现环的活动地图（水城魅影 C↔D 条件互斥，原始边成环但同一舰队不能回头）。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else { root.FX = root.FX || {}; root.FX.graph = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var BATTLE_TYPES = { battle: true, boss: true };
  var MAX_NODES = 40; // 防御性上限，避免异常数据把枚举撑爆

  function isBattle(node) { return !!BATTLE_TYPES[node && node.type]; }

  /** 补给点的效果分类：'fuel'(返油) | 'ammo'(弹药-N，扣 N 发) | 其它按 effect.kind 原样返回。
   *  游戏里三类补给点（油点 / 弹药点 / 回血点）都叫「补给点」，靠图标与效果文本区分，
   *  所以类型仍是 'supply'，差别只在 effect.kind。
   *  约定: 没写 effect 的补给点按 'fuel' 处理（tools/test_core.js 的隔离场景依赖这一条）。 */
  function supplyKind(node) {
    if (!node || node.type !== 'supply') return null;
    var e = node.effect;
    if (!e) return 'fuel';
    return e.kind || 'fuel';
  }

  /** 是否是「返燃料」的补给点。弹药点/回血点不返油，不能当油点参与
   *  "返上一战一半油耗"的计算。 */
  function isFuelPoint(node) { return supplyKind(node) === 'fuel'; }

  /** 弹药点要扣几发（N）。写在 effect.n 里：正整数字，缺省 1。
   *  所以新图的「弹药-2」写成 { kind: 'ammo', n: 2 }，老数据不写 n（或写 delta: -1）都还是 1 发。
   *  非弹药点返回 0。判弹量一律用这个函数，不要自己读 effect.n —— 旧写法 delta 也要认。 */
  function ammoCount(node) {
    if (supplyKind(node) !== 'ammo') return 0;
    var e = node.effect || {};
    var n = e.n;
    if (n === undefined || n === null) {
      // 旧数据写法 effect.delta: -1（面板原文「弹药-1」）—— 等价于 n: 1
      n = (typeof e.delta === 'number' && e.delta < 0) ? -e.delta : 1;
    }
    n = Math.floor(Number(n));
    return (isFinite(n) && n >= 1) ? n : 1;   // 数据写坏时按 1 发兜底，不悄悄多扣
  }

  /** 取 a -> b 这条边（没有则 null） */
  function edgeBetween(map, a, b) {
    var outs = (map.nodes[a] && map.nodes[a].next) || [];
    for (var i = 0; i < outs.length; i++) if (outs[i].to === b) return outs[i];
    return null;
  }

  /** 枚举起点到所有终点的全部简单路径 */
  function enumerateRoutes(map) {
    var routes = [];
    var start = map.start;
    if (!map.nodes[start]) return routes;
    (function dfs(cur, acc, seen) {
      if (acc.length > MAX_NODES) return;
      var outs = (map.nodes[cur].next || []);
      if (outs.length === 0) { routes.push(acc.slice()); return; }
      for (var i = 0; i < outs.length; i++) {
        var to = outs[i].to;
        if (!map.nodes[to]) continue;
        if (seen[to]) continue;            // 环保护
        seen[to] = true; acc.push(to);
        dfs(to, acc, seen);
        acc.pop(); seen[to] = false;
      }
    })(start, [start], (function () { var s = {}; s[start] = true; return s; })());
    return routes;
  }

  /**
   * 分析一条路线。返回:
   *   nodes       节点序列
   *   terminal    终点节点 id
   *   battles     战斗节点 id 列表（按顺序）
   *   battleIndex {节点id: 第几战(从1开始)}
   *   oilPoints   [{ node, afterBattle, basisNode, ordinal }]
   *                afterBattle = 该油点是第几战之后; basisNode = 返油基数取哪一战的出战队伍
   *   ammoPoints  [{ node, afterBattle, basisNode, n }]
   *                n = 该弹药点扣几发; ammoAfter[i] = 第 i 战之后一共扣几发（各点 n 之和）
   *   conditions  [{ from, to, edge }] 路线上每条边的条件
   */
  function analyzeRoute(map, nodes) {
    var battles = [], battleIndex = {}, bossSet = {};
    for (var i = 0; i < nodes.length; i++) {
      var n = map.nodes[nodes[i]];
      if (!n) continue;
      if (isBattle(n)) { battles.push(nodes[i]); battleIndex[nodes[i]] = battles.length; }
      if (n.type === 'boss') bossSet[nodes[i]] = true;
    }

    var oilPoints = [];
    for (var j = 0; j < nodes.length; j++) {
      if (!isFuelPoint(map.nodes[nodes[j]])) continue;
      var ord = 0, basis = null;
      for (var k = 0; k < j; k++) {
        if (isBattle(map.nodes[nodes[k]])) { ord++; basis = nodes[k]; }
      }
      oilPoints.push({ node: nodes[j], afterBattle: ord, basisNode: basis, ordinal: ord });
    }

    /* 弹药点：效果是「使该点前一个战斗节点的出战队伍弹药 -N」（游戏面板原文「弹药-1」，
     * 新图也出现「弹药-2」—— N 由 ammoCount() 从 effect 里取，缺省 1）。
     * ammoPoints 与 oilPoints 同构，多带一个 n（该点扣几发）；
     * ammoAfter[i] = 第 i 场战斗紧后跟的弹药点**一共扣几发**（各点 n 之和），
     * 给 app/oil.js 的弹药台账直接按战斗序号取用，不必自己再走一遍节点序列。 */
    var ammoPoints = [], ammoAfter = [];
    for (var b = 0; b < battles.length; b++) ammoAfter.push(0);
    for (var j2 = 0; j2 < nodes.length; j2++) {
      if (supplyKind(map.nodes[nodes[j2]]) !== 'ammo') continue;
      var ord2 = 0, basis2 = null;
      for (var k2 = 0; k2 < j2; k2++) {
        if (isBattle(map.nodes[nodes[k2]])) { ord2++; basis2 = nodes[k2]; }
      }
      var nAmmo = ammoCount(map.nodes[nodes[j2]]);
      ammoPoints.push({ node: nodes[j2], afterBattle: ord2, basisNode: basis2, n: nAmmo });
      if (basis2 !== null) ammoAfter[ord2 - 1] += nAmmo;
    }

    var conditions = [];
    for (var m = 0; m + 1 < nodes.length; m++) {
      var e = edgeBetween(map, nodes[m], nodes[m + 1]);
      if (e) conditions.push({ from: nodes[m], to: nodes[m + 1], edge: e });
    }

    return {
      nodes: nodes,
      terminal: nodes[nodes.length - 1],
      battles: battles,
      battleIndex: battleIndex,
      bossSet: bossSet,
      oilPoints: oilPoints,
      ammoPoints: ammoPoints,
      ammoAfter: ammoAfter,
      conditions: conditions
    };
  }

  /** 路线上所有条件谓词（扁平） */
  function routeConds(analysis) {
    var out = [];
    analysis.conditions.forEach(function (c) {
      (c.edge.cond || []).forEach(function (p) { out.push(p); });
    });
    return out;
  }

  /** 路线标识，用于在界面上记住选中的路线 */
  function routeKey(nodes) { return nodes.join('>'); }

  /** 节点上所有 BOSS 的装甲类型（去重）。一个 boss 点可能有多个 BOSS 敌人，
   *  装甲类型也可能不止一种 —— 例如 S 点是 轻巡(轻甲) + 战巡(中甲)。 */
  function armorList(node) {
    var out = [];
    ((node && node.bosses) || []).forEach(function (b) {
      if (b && b.armor && out.indexOf(b.armor) < 0) out.push(b.armor);
    });
    if (!out.length && node && node.armor) out.push(node.armor);   // 兼容只写单个 armor 的旧数据
    return out;
  }

  /** 该点的 BOSS 敌人总数 */
  function bossTotal(node) {
    return ((node && node.bosses) || []).reduce(function (s, b) { return s + (b.count || 1); }, 0);
  }

  /** 「轻甲+中甲」这样的一行描述 */
  function armorText(node) {
    var a = armorList(node);
    return a.length ? a.join('+') : '?';
  }

  return {
    BATTLE_TYPES: BATTLE_TYPES, MAX_NODES: MAX_NODES,
    isBattle: isBattle, isFuelPoint: isFuelPoint, supplyKind: supplyKind, ammoCount: ammoCount,
    edgeBetween: edgeBetween,
    enumerateRoutes: enumerateRoutes, analyzeRoute: analyzeRoute,
    routeConds: routeConds, routeKey: routeKey,
    armorList: armorList, bossTotal: bossTotal, armorText: armorText
  };
});
