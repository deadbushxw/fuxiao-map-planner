/* 地图渲染 + 交互（海军战术海图版）
 *
 * 用 SVG 按游戏内的真实坐标绘制（坐标系取地图数据的 screen，缺省 1920x1080），
 * 所以网页上的布局和游戏里一致。
 * 视觉层还原《拂晓：胜利之刻》活动海图：
 *   - 暮光深海渐变 + 主次双层战术网格 + 罗盘雷达水印 + 海面投影底座
 *   - 双环荧光青战斗六边形、棱角骷髅 BOSS 标、油罐/炮弹/维修三类补给图标、出击航标
 *   - 有向边方向箭标 + 双向互斥边（如水城魅影 C↔D）自动平行错位，避免重叠
 *
 * 交互:
 *   点可达节点 -> 延伸路线
 *   点路线末端或上一个节点 -> 退回一步
 *   Shift+点击（覆盖规划页签下）-> 切换已通过
 *   悬停节点 -> 即时驱动右上角战术节点情报卡
 */
(function (root) {
  'use strict';
  var FX = root.FX = root.FX || {};
  var SVGNS = 'http://www.w3.org/2000/svg';

  var COLOR = {
    start:  { fill: '#57dcff', stroke: '#e8fbff', glow: '#38cfff' },
    battle: { fill: '#39dcff', stroke: '#e4fbff', glow: '#22c8ff' },
    supply: { fill: '#7ef068', stroke: '#e9ffe3', glow: '#5cd846' },
    boss:   { fill: '#eb344c', stroke: '#ffd6dc', glow: '#ff2e4c' }
  };

  var AMMO_COLOR = { fill: '#ffd24a', stroke: '#fff4c8', glow: '#f5b418' };
  var HEAL_COLOR = { fill: '#64ea8e', stroke: '#e6ffee', glow: '#3ad46e' };

  function el(tag, attrs, parent) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  /** 正六边形顶点：顶点在左右两侧，上下各一条平边（和游戏图标一致） */
  function hexPoints(cx, cy, r) {
    var pts = [];
    for (var i = 0; i < 6; i++) {
      var a = Math.PI / 180 * (60 * i);
      pts.push((cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1));
    }
    return pts.join(' ');
  }

  /** BOSS 节点：还原游戏海图上的棱角战术骷髅标（带颧骨切角、斜向眼眶、鼻腔与三齿下颚） */
  function drawSkull(g, cx, cy, r, col) {
    // 红色危险光晕
    el('circle', { cx: cx, cy: cy - r * 0.05, r: r * 1.24, fill: col.glow, opacity: 0.2 }, g);
    // 颅骨 + 颧骨 + 下颚一体轮廓
    var top = cy - r * 1.02;
    var jawY = cy + r * 0.88;
    var d = [
      'M', cx, top,
      'C', (cx + r * 0.88).toFixed(1), top.toFixed(1),
           (cx + r * 1.02).toFixed(1), (cy - r * 0.18).toFixed(1),
           (cx + r * 0.78).toFixed(1), (cy + r * 0.18).toFixed(1),
      'L', (cx + r * 0.54).toFixed(1), (cy + r * 0.36).toFixed(1),
      'L', (cx + r * 0.48).toFixed(1), jawY.toFixed(1),
      'L', (cx - r * 0.48).toFixed(1), jawY.toFixed(1),
      'L', (cx - r * 0.54).toFixed(1), (cy + r * 0.36).toFixed(1),
      'L', (cx - r * 0.78).toFixed(1), (cy + r * 0.18).toFixed(1),
      'C', (cx - r * 1.02).toFixed(1), (cy - r * 0.18).toFixed(1),
           (cx - r * 0.88).toFixed(1), top.toFixed(1),
           cx, top,
      'Z'
    ].join(' ');
    el('path', { d: d, fill: col.fill, stroke: col.stroke, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, g);

    // 斜向凌厉眼眶
    el('polygon', {
      points: [
        (cx - r * 0.56).toFixed(1) + ',' + (cy - r * 0.26).toFixed(1),
        (cx - r * 0.14).toFixed(1) + ',' + (cy - r * 0.12).toFixed(1),
        (cx - r * 0.20).toFixed(1) + ',' + (cy + r * 0.14).toFixed(1),
        (cx - r * 0.58).toFixed(1) + ',' + (cy + r * 0.02).toFixed(1)
      ].join(' '),
      fill: '#23060c'
    }, g);
    el('polygon', {
      points: [
        (cx + r * 0.56).toFixed(1) + ',' + (cy - r * 0.26).toFixed(1),
        (cx + r * 0.14).toFixed(1) + ',' + (cy - r * 0.12).toFixed(1),
        (cx + r * 0.20).toFixed(1) + ',' + (cy + r * 0.14).toFixed(1),
        (cx + r * 0.58).toFixed(1) + ',' + (cy + r * 0.02).toFixed(1)
      ].join(' '),
      fill: '#23060c'
    }, g);

    // 鼻腔三角
    el('polygon', {
      points: [
        cx.toFixed(1) + ',' + (cy + r * 0.06).toFixed(1),
        (cx - r * 0.13).toFixed(1) + ',' + (cy + r * 0.34).toFixed(1),
        (cx + r * 0.13).toFixed(1) + ',' + (cy + r * 0.34).toFixed(1)
      ].join(' '),
      fill: '#23060c'
    }, g);

    // 下颚齿缝
    [-0.18, 0.18].forEach(function (ox) {
      el('line', {
        x1: (cx + r * ox).toFixed(1), y1: (cy + r * 0.54).toFixed(1),
        x2: (cx + r * ox).toFixed(1), y2: (jawY - 1.5).toFixed(1),
        stroke: '#23060c', 'stroke-width': 2.4, 'stroke-linecap': 'round'
      }, g);
    });
  }

  /** 油点：绿色军用油桶 + 提手 + 油滴浮雕 */
  function drawCan(g, cx, cy, r, col) {
    el('circle', { cx: cx, cy: cy, r: r * 1.12, fill: col.glow, opacity: 0.16 }, g);
    // 桶身
    el('rect', {
      x: cx - r * 0.64, y: cy - r * 0.56, width: r * 1.28, height: r * 1.28, rx: r * 0.2,
      fill: col.fill, stroke: col.stroke, 'stroke-width': 2.3
    }, g);
    // 顶部提手与油嘴
    el('rect', {
      x: cx - r * 0.24, y: cy - r * 0.84, width: r * 0.56, height: r * 0.28, rx: r * 0.08,
      fill: col.fill, stroke: col.stroke, 'stroke-width': 2
    }, g);
    el('rect', {
      x: cx - r * 0.56, y: cy - r * 0.8, width: r * 0.22, height: r * 0.22, rx: r * 0.05,
      fill: col.stroke
    }, g);
    // 油滴标记
    el('path', {
      d: 'M ' + cx + ' ' + (cy - r * 0.26) +
         ' C ' + (cx + r * 0.36) + ' ' + (cy + r * 0.10) + ' ' +
                 (cx + r * 0.32) + ' ' + (cy + r * 0.48) + ' ' +
                 cx + ' ' + (cy + r * 0.48) +
         ' C ' + (cx - r * 0.32) + ' ' + (cy + r * 0.48) + ' ' +
                 (cx - r * 0.36) + ' ' + (cy + r * 0.10) + ' ' +
                 cx + ' ' + (cy - r * 0.26) + ' Z',
      fill: '#1f3814'
    }, g);
  }

  /** 弹药点：金色舰炮穿甲弹（带弹带与底缘） */
  function drawBullet(g, cx, cy, r) {
    var col = AMMO_COLOR;
    el('circle', { cx: cx, cy: cy, r: r * 1.12, fill: col.glow, opacity: 0.18 }, g);
    // 弧形尖弹头
    el('path', {
      d: 'M ' + cx + ' ' + (cy - r * 0.96) +
         ' Q ' + (cx + r * 0.36) + ' ' + (cy - r * 0.62) + ' ' + (cx + r * 0.35) + ' ' + (cy - r * 0.26) +
         ' L ' + (cx - r * 0.35) + ' ' + (cy - r * 0.26) +
         ' Q ' + (cx - r * 0.36) + ' ' + (cy - r * 0.62) + ' ' + cx + ' ' + (cy - r * 0.96) + ' Z',
      fill: col.fill, stroke: col.stroke, 'stroke-width': 2.2, 'stroke-linejoin': 'round'
    }, g);
    // 弹体
    el('rect', {
      x: cx - r * 0.35, y: cy - r * 0.26, width: r * 0.7, height: r * 0.72,
      fill: col.fill, stroke: col.stroke, 'stroke-width': 2.2
    }, g);
    // 铜色导带刻线
    el('line', {
      x1: cx - r * 0.32, y1: cy + r * 0.08, x2: cx + r * 0.32, y2: cy + r * 0.08,
      stroke: '#6e4700', 'stroke-width': 2.4
    }, g);
    // 弹壳底缘
    el('rect', {
      x: cx - r * 0.44, y: cy + r * 0.44, width: r * 0.88, height: r * 0.2, rx: r * 0.05,
      fill: col.fill, stroke: col.stroke, 'stroke-width': 2
    }, g);
  }

  /** 回血点：翠绿爱心 + 维修十字角标 */
  function drawHeal(g, cx, cy, r) {
    var col = HEAL_COLOR;
    el('circle', { cx: cx, cy: cy, r: r * 1.12, fill: col.glow, opacity: 0.16 }, g);
    el('path', {
      d: 'M ' + cx + ' ' + (cy + r * 0.78) +
         ' C ' + (cx - r * 1.06) + ' ' + (cy - r * 0.10) + ' ' +
                 (cx - r * 0.60) + ' ' + (cy - r * 0.86) + ' ' +
                 cx + ' ' + (cy - r * 0.26) +
         ' C ' + (cx + r * 0.60) + ' ' + (cy - r * 0.86) + ' ' +
                 (cx + r * 1.06) + ' ' + (cy - r * 0.10) + ' ' +
                 cx + ' ' + (cy + r * 0.78) + ' z',
      fill: col.fill, stroke: col.stroke, 'stroke-width': 2.6, 'stroke-linejoin': 'round'
    }, g);
    var bx = cx + r * 0.62, by = cy + r * 0.52, br = r * 0.36;
    el('circle', { cx: bx, cy: by, r: br, fill: '#1c5c36', stroke: col.stroke, 'stroke-width': 2.2 }, g);
    var t = r * 0.085, len = r * 0.21;
    el('rect', { x: bx - t, y: by - len, width: t * 2, height: len * 2, fill: '#eafff0' }, g);
    el('rect', { x: bx - len, y: by - t, width: len * 2, height: t * 2, fill: '#eafff0' }, g);
  }

  /** 起点：还原游戏出击航标（海面青蓝波纹环 + 悬浮金色/青蓝信标针） */
  function drawPin(g, cx, cy, r, col) {
    el('ellipse', {
      cx: cx, cy: cy + r * 0.82, rx: r * 0.92, ry: r * 0.32,
      fill: 'rgba(56, 207, 255, 0.16)', stroke: col.fill, 'stroke-width': 2.2
    }, g);
    el('path', {
      d: 'M ' + cx + ' ' + (cy + r * 0.72) +
         ' L ' + (cx - r * 0.54) + ' ' + (cy - r * 0.24) +
         ' A ' + (r * 0.58) + ' ' + (r * 0.58) + ' 0 1 1 ' + (cx + r * 0.54) + ' ' + (cy - r * 0.24) + ' Z',
      fill: '#ffd633', stroke: '#fff5c0', 'stroke-width': 2.4, 'stroke-linejoin': 'round'
    }, g);
    el('circle', { cx: cx, cy: cy - r * 0.38, r: r * 0.24, fill: '#1f1600' }, g);
  }

  /** 战斗点：双层荧光青战术六边形（还原游戏已激活节点的发光六边环） */
  function drawBattleHex(g, cx, cy, r, col, isOnPath) {
    el('polygon', {
      points: hexPoints(cx, cy, r * 1.12),
      fill: 'none', stroke: isOnPath ? '#ffd633' : col.glow,
      'stroke-width': 10, opacity: isOnPath ? 0.28 : 0.22
    }, g);
    el('polygon', {
      points: hexPoints(cx, cy, r),
      fill: 'rgba(8, 25, 40, 0.78)', stroke: col.stroke, 'stroke-width': 5.5
    }, g);
    el('polygon', {
      points: hexPoints(cx, cy, r * 0.78),
      fill: 'none', stroke: col.fill, 'stroke-width': 4
    }, g);
    el('circle', {
      cx: cx, cy: cy, r: r * 0.14,
      fill: isOnPath ? '#ffd633' : col.stroke, opacity: 0.85
    }, g);
  }

  function drawNodeShape(g, node, cx, cy, r, isOnPath) {
    var col = COLOR[node.type] || COLOR.battle;
    if (node.type === 'boss') return drawSkull(g, cx, cy, r, col);
    if (node.type === 'supply') {
      var sk = FX.graph && FX.graph.supplyKind ? FX.graph.supplyKind(node) : 'fuel';
      if (sk === 'ammo') return drawBullet(g, cx, cy, r);
      if (sk === 'heal') return drawHeal(g, cx, cy, r);
      return drawCan(g, cx, cy, r, col);
    }
    if (node.type === 'start') return drawPin(g, cx, cy, r, col);
    return drawBattleHex(g, cx, cy, r, col, isOnPath);
  }

  /** 海面背景装饰：罗盘雷达圈 + 战术角标 + 经纬刻度 */
  function drawSeaDecor(svg, SW, SH) {
    var decor = el('g', { opacity: '0.9', 'pointer-events': 'none' }, svg);

    // 雷达罗盘水印（置于海图中心偏右，极低透明度不抢节点视觉）
    var rx = Math.round(SW * 0.54), ry = Math.round(SH * 0.52);
    var compass = el('g', { opacity: '0.09', stroke: '#6fd3ff', fill: 'none' }, decor);
    [150, 300, 450].forEach(function (rad, idx) {
      el('circle', {
        cx: rx, cy: ry, r: rad,
        'stroke-width': idx === 1 ? 2 : 1.3,
        'stroke-dasharray': idx === 1 ? '10 8' : ''
      }, compass);
    });
    el('line', { x1: rx - 500, y1: ry, x2: rx + 500, y2: ry, 'stroke-width': 1.2, 'stroke-dasharray': '6 10' }, compass);
    el('line', { x1: rx, y1: ry - 500, x2: rx, y2: ry + 500, 'stroke-width': 1.2, 'stroke-dasharray': '6 10' }, compass);

    // 四角战术取景框角标
    var pad = 22, arm = 36;
    var corners = [
      'M ' + pad + ' ' + (pad + arm) + ' L ' + pad + ' ' + pad + ' L ' + (pad + arm) + ' ' + pad,
      'M ' + (SW - pad - arm) + ' ' + pad + ' L ' + (SW - pad) + ' ' + pad + ' L ' + (SW - pad) + ' ' + (pad + arm),
      'M ' + pad + ' ' + (SH - pad - arm) + ' L ' + pad + ' ' + (SH - pad) + ' L ' + (pad + arm) + ' ' + (SH - pad),
      'M ' + (SW - pad - arm) + ' ' + (SH - pad) + ' L ' + (SW - pad) + ' ' + (SH - pad) + ' L ' + (SW - pad) + ' ' + (SH - pad - arm)
    ];
    corners.forEach(function (d) {
      el('path', { d: d, fill: 'none', stroke: '#4ac7f0', 'stroke-width': 2.5, opacity: 0.35 }, decor);
    });

    // 底部经度刻度线
    for (var x = 160; x < SW - 120; x += 160) {
      el('line', {
        x1: x, y1: SH - 18, x2: x, y2: SH - 10,
        stroke: '#4ac7f0', 'stroke-width': 1.5, opacity: 0.25
      }, decor);
    }
  }

  /** 带背景胶囊的地图文字（防止油点/弹药点文字被下方虚线干扰） */
  function drawPillBadge(g, cx, cy, text, fg, borderCol) {
    var w = Math.max(88, text.length * 24 + 22);
    var h = 34;
    el('rect', {
      x: (cx - w / 2).toFixed(1), y: (cy - h + 8).toFixed(1),
      width: w, height: h, rx: 6,
      fill: 'rgba(8, 20, 32, 0.88)', stroke: borderCol || fg, 'stroke-width': 1.8
    }, g);
    var t = el('text', {
      x: cx, y: cy, 'text-anchor': 'middle',
      'font-size': 23, 'font-weight': 'bold', fill: fg
    }, g);
    t.textContent = text;
  }

  function describe(node, map, isVisited, mapMode) {
    var lines = [node.label + '（' + typeLabel(node.type) + '）' + (isVisited ? ' ✓已通过' : '')];
    if (node.type === 'boss') {
      var armors = FX.graph && FX.graph.armorList ? FX.graph.armorList(node) : (node.armor ? [node.armor] : []);
      var bn = FX.graph && FX.graph.bossTotal ? FX.graph.bossTotal(node) : 0;
      lines.push('装甲: ' + (armors.join('+') || '?') + (bn > 1 ? '（' + bn + ' 个 BOSS）' : '') + '  LV.' + (node.lv || '?'));
    }
    if (node.type === 'supply') {
      var se = node.effect;
      var sk = FX.graph && FX.graph.supplyKind ? FX.graph.supplyKind(node) : ((se && se.kind) || 'fuel');
      if (!se) lines.push('补给点');
      else if (sk === 'fuel') lines.push('可取得 ' + se.percent + '% 燃料');
      else if (sk === 'ammo') {
        var nAmmo = FX.graph && FX.graph.ammoCount ? FX.graph.ammoCount(node) : 1;
        lines.push((se.raw || ('弹药-' + nAmmo)) + '（经过它要扣 ' + nAmmo +
          ' 发弹药：该点前一个战斗节点的出战队伍少 ' + nAmmo + ' 次作战次数）');
      }
      else lines.push(se.raw || '补给点');
    }
    (node.next || []).forEach(function (e) {
      lines.push('→ ' + e.to + '：' + (e.raw || '') + (e.prob ? '（概率 ' + e.prob + '）' : ''));
    });
    if (!(node.next || []).length) lines.push('（终点，无后续）');
    if (node.polluted && mapMode !== 'archive') lines.push('⚠ 已标记：有金色非UP掉落（污染）');
    return lines.join('\n');
  }

  function typeLabel(t) {
    return { start: '起点', battle: '战斗点', boss: 'BOSS点', supply: '补给点' }[t] || t;
  }

  /**
   * 渲染地图。
   * opts: { routeNodes, analysis, reachable:Set, onNodeClick, onToggleVisited, onNodeHover }
   */
  function render(host, map, opts) {
    opts = opts || {};
    var routeNodes = opts.routeNodes || [map.start];
    var tailId = routeNodes[routeNodes.length - 1];
    var analysis = opts.analysis;
    var reachable = opts.reachable || {};
    var onPath = {};
    routeNodes.forEach(function (id) { onPath[id] = true; });

    // 判断哪些边是选定路线上的连续有向步（兼容水城魅影 C↔D 这类反向边精确匹配方向）
    var pathEdgeSet = {};
    for (var pi = 0; pi < routeNodes.length - 1; pi++) {
      pathEdgeSet[routeNodes[pi] + '>' + routeNodes[pi + 1]] = true;
    }

    host.innerHTML = '';
    var SW = (map.screen && map.screen.w) || 1920, SH = (map.screen && map.screen.h) || 1080;
    var svg = el('svg', { viewBox: '0 0 ' + SW + ' ' + SH, class: 'fx-map' }, host);

    // 海图渐变与双层战术网格
    var defs = el('defs', {}, svg);
    var seaGrad = el('radialGradient', { id: 'fx-sea-grad', cx: '52%', cy: '38%', r: '72%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#16466b' }, seaGrad);
    el('stop', { offset: '55%', 'stop-color': '#0d2a43' }, seaGrad);
    el('stop', { offset: '100%', 'stop-color': '#071726' }, seaGrad);

    var patMinor = el('pattern', { id: 'fx-grid-minor', width: 80, height: 80, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M 80 0 L 0 0 0 80', fill: 'none', stroke: '#235073', 'stroke-width': 1.2, opacity: 0.45 }, patMinor);

    var patMajor = el('pattern', { id: 'fx-grid-major', width: 240, height: 240, patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M 240 0 L 0 0 0 240', fill: 'none', stroke: '#3577a8', 'stroke-width': 1.6, opacity: 0.42 }, patMajor);
    el('path', { d: 'M -6 0 L 6 0 M 0 -6 L 0 6', fill: 'none', stroke: '#62c4f0', 'stroke-width': 1.6, opacity: 0.5 }, patMajor);

    el('rect', { x: 0, y: 0, width: SW, height: SH, fill: 'url(#fx-sea-grad)' }, svg);
    el('rect', { x: 0, y: 0, width: SW, height: SH, fill: 'url(#fx-grid-minor)' }, svg);
    el('rect', { x: 0, y: 0, width: SW, height: SH, fill: 'url(#fx-grid-major)' }, svg);
    drawSeaDecor(svg, SW, SH);

    // 航线有向边（先画未选中的底边，再画当前路线高亮边，保证高亮线不被虚线压住）
    var edgeBaseLayer = el('g', {}, svg);
    var edgeActiveLayer = el('g', {}, svg);

    Object.keys(map.nodes).forEach(function (id) {
      var a = map.nodes[id];
      (a.next || []).forEach(function (e) {
        var b = map.nodes[e.to];
        if (!b) return;
        var isPath = !!pathEdgeSet[id + '>' + e.to];
        var isNextHop = !isPath && id === tailId && !!reachable[e.to];

        // 检查是否存在反向有向边（如水城魅影 C↔D），存在时将双向边向两侧法向错开 8px
        var hasRev = (b.next || []).some(function (re) { return re.to === id; });
        var dx = b.x - a.x, dy = b.y - a.y;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var ux = dx / len, uy = dy / len;
        var off = hasRev ? 8 : 0;
        var nx = -uy * off, ny = ux * off;

        var x1 = a.x + nx, y1 = a.y + ny;
        var x2 = b.x + nx, y2 = b.y + ny;
        var targetLayer = isPath ? edgeActiveLayer : edgeBaseLayer;

        if (isPath) {
          // 外层琥珀金光晕 + 核心亮金航线 + 中心高光丝
          el('line', {
            x1: x1, y1: y1, x2: x2, y2: y2,
            stroke: '#ffd633', 'stroke-width': 17, 'stroke-linecap': 'round', opacity: 0.24
          }, targetLayer);
          el('line', {
            x1: x1, y1: y1, x2: x2, y2: y2,
            stroke: '#ffd633', 'stroke-width': 7.5, 'stroke-linecap': 'round'
          }, targetLayer);
          el('line', {
            x1: x1, y1: y1, x2: x2, y2: y2,
            stroke: '#fff6c4', 'stroke-width': 2.2, 'stroke-linecap': 'round', opacity: 0.85
          }, targetLayer);
        } else {
          el('line', {
            x1: x1, y1: y1, x2: x2, y2: y2,
            stroke: isNextHop ? '#8ee5ff' : '#89a7c2',
            'stroke-width': isNextHop ? 4.8 : 3.8,
            'stroke-dasharray': isNextHop ? '12 8' : '14 10',
            'stroke-linecap': 'round',
            opacity: isNextHop ? 0.86 : 0.5
          }, targetLayer);
        }

        // 航向箭头（置于边长 62% 处，既避开两端图标，又让单向/双向流向一目了然）
        if (len > 75) {
          var mx = x1 + dx * 0.62, my = y1 + dy * 0.62;
          var asz = isPath ? 10 : (hasRev || isNextHop ? 8.5 : 7);
          var wing = asz * 0.72;
          var pts = [
            (mx + ux * asz).toFixed(1) + ',' + (my + uy * asz).toFixed(1),
            (mx - ux * asz * 0.7 - uy * wing).toFixed(1) + ',' + (my - uy * asz * 0.7 + ux * wing).toFixed(1),
            (mx - ux * asz * 0.25).toFixed(1) + ',' + (my - uy * asz * 0.25).toFixed(1),
            (mx - ux * asz * 0.7 + uy * wing).toFixed(1) + ',' + (my - uy * asz * 0.7 - ux * wing).toFixed(1)
          ].join(' ');
          el('polygon', {
            points: pts,
            fill: isPath ? '#ffe885' : (isNextHop ? '#9eeaff' : '#96b4cf'),
            opacity: isPath ? 1 : (isNextHop ? 0.92 : 0.62)
          }, targetLayer);
        }
      });
    });

    // 节点层
    var nodeLayer = el('g', {}, svg);
    Object.keys(map.nodes).forEach(function (id) {
      var n = map.nodes[id];
      var isVisited = !!(opts.visited && opts.visited[id]);
      var isTail = (id === tailId);
      var g = el('g', {
        class: 'fx-node' + (onPath[id] ? ' on-path' : '') + (reachable[id] ? ' reachable' : '') +
               (isVisited ? ' visited' : '') + (opts.pending && opts.pending[id] ? ' pending' : '') +
               (isTail ? ' is-tail' : '')
      }, nodeLayer);
      g.setAttribute('data-node', id);
      g.style.cursor = 'pointer';
      if (isVisited) g.setAttribute('opacity', '0.35');

      // 游戏同款海面椭圆阴影底座（让节点呈现悬浮于海图沙盘上的立体层次）
      if (n.type !== 'start') {
        el('ellipse', {
          cx: n.x, cy: n.y + 33, rx: 26, ry: 8.5,
          fill: '#040c14', opacity: 0.56
        }, g);
        if (onPath[id]) {
          el('ellipse', {
            cx: n.x, cy: n.y + 33, rx: 28, ry: 9.5,
            fill: 'none', stroke: isTail ? '#ffd633' : '#4ce0ff',
            'stroke-width': 2, opacity: isTail ? 0.75 : 0.42
          }, g);
        }
      }

      // 当前舰队所在末端节点的光环标记
      if (isTail && routeNodes.length > 1) {
        el('circle', {
          cx: n.x, cy: n.y, r: 44,
          fill: 'rgba(255, 214, 51, 0.08)', stroke: '#ffd633',
          'stroke-width': 2.2, opacity: 0.72
        }, g);
      }

      // 下一步可去节点：半径 40px 的黄色呼吸虚线圈
      if (reachable[id] && !onPath[id]) {
        el('circle', {
          cx: n.x, cy: n.y, r: 40,
          class: 'fx-reach-ring',
          fill: 'rgba(255, 214, 51, 0.06)', stroke: '#ffd633',
          'stroke-width': 3.2, 'stroke-dasharray': '9 6', opacity: 0.94
        }, g);
      }

      // 点击热区保持 r=40（圈内任意处可点中）
      el('circle', { cx: n.x, cy: n.y, r: 40, fill: 'transparent', 'pointer-events': 'all' }, g);

      drawNodeShape(g, n, n.x, n.y, 26, !!onPath[id]);

      // 覆盖规划下仍需覆盖的节点：左上角橙色信标点
      if (opts.pending && opts.pending[id]) {
        el('circle', {
          cx: n.x - 30, cy: n.y - 30, r: 11,
          fill: '#ff942e', stroke: '#fff0db', 'stroke-width': 2.2
        }, g);
      }

      // 节点编号（A/B/S/起点）：仿游戏青白描边粗体字，在当前路线上转为亮金色
      var labelColor = onPath[id] ? '#ffe784' : (n.type === 'boss' ? '#ffb8c3' : '#ccf4ff');
      var t = el('text', {
        x: n.x, y: n.y - 39, 'text-anchor': 'middle',
        'font-size': 33, 'font-weight': 'bold',
        'font-family': '"Bahnschrift", "Segoe UI", "Microsoft YaHei UI", sans-serif',
        fill: labelColor, stroke: '#071522', 'stroke-width': 6, 'paint-order': 'stroke'
      }, g);
      t.textContent = n.label;

      // 出战序号 / 油点与弹药点胶囊说明
      if (analysis && onPath[id]) {
        var bi = analysis.battleIndex[id];
        if (bi) {
          el('circle', {
            cx: n.x + 31, cy: n.y - 30, r: 17,
            fill: '#ffd633', stroke: '#1d1400', 'stroke-width': 2.4
          }, g);
          var bt = el('text', {
            x: n.x + 31, y: n.y - 23, 'text-anchor': 'middle',
            'font-size': 22, 'font-weight': 'bold',
            'font-family': '"Bahnschrift", "Segoe UI", sans-serif',
            fill: '#1d1400'
          }, g);
          bt.textContent = bi;
        }
        var op = analysis.oilPoints.filter(function (o) { return o.node === id; })[0];
        if (op) {
          drawPillBadge(g, n.x, n.y + 62, '第' + op.afterBattle + '战后', '#8ce870', '#489e36');
        }
        var ap = (analysis.ammoPoints || []).filter(function (o) { return o.node === id; })[0];
        if (ap) {
          drawPillBadge(g, n.x, n.y + 62, '弹药-' + (ap.n || 1), '#ffd24a', '#b38212');
        }
      }

      var title = el('title', {}, g);
      title.textContent = describe(n, map, isVisited, opts.mapMode);

      g.addEventListener('mouseenter', function () {
        opts.onNodeHover && opts.onNodeHover(id);
      });
      g.addEventListener('mouseleave', function () {
        opts.onNodeHover && opts.onNodeHover(null);
      });
      g.addEventListener('click', function (ev) {
        if (ev.shiftKey) { opts.onToggleVisited && opts.onToggleVisited(id); return; }
        opts.onNodeClick && opts.onNodeClick(id);
      });
    });

    return svg;
  }

  FX.mapUi = { render: render, COLOR: COLOR, typeLabel: typeLabel };
})(typeof window !== 'undefined' ? window : globalThis);
