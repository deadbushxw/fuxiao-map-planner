/* 主程序: 装配界面、路线交互、海图情报卡、条件判定、油耗汇总、路线对比表与覆盖规划 */
(function (root) {
  'use strict';
  var FX = root.FX;
  var doc = root.document;
  var h = FX.fleetUi.h;

  var S = null;                // store.state
  var MAP = null;              // 当前地图
  var routeNodes = [];         // 当前路线
  var notice = '';             // 一次性提示
  var libTab = 'fleet';
  var hoveredNodeId = null;    // 当前悬停节点（驱动右上角战术情报卡）
  var bottomCollapsed = false; // 底栏是否手动折叠
  var routeCountCache = {};    // 按地图 id 缓存总航线条数

  /* ---------- 运行模式: 限时活动 / 档案 ----------
   * 地图数据一律按「限时活动」版本记录（含活动代币与金船掉落UP），见 README。
   * 「档案」是同一张图转为常驻后的版本，游戏里**没有**代币商店、也**没有**掉落加成，
   * 所以切到档案时把这两项直接忽略掉就行 —— 那是正常状态，不是数据缺失，不要报警。
   * （首次活动 / 复刻 / 闪回 在地图掉落上完全一致，本工具不再细分。） */
  function isArchive() { return !!S && S.mapMode === 'archive'; }

  /* 阵营显示成「奥鲁加（德）」 */
  function facLabel(name) {
    return root.FX_FACTION_LABEL ? root.FX_FACTION_LABEL(name) : name;
  }
  /* 条件原文里的 <阵营> 补上国家 */
  function annotate(text) {
    return root.FX_ANNOTATE_FACTIONS ? root.FX_ANNOTATE_FACTIONS(text) : text;
  }

  /* ---------- 动态加载地图文件（经典 script，file:// 下不受 CORS 限制） ---------- */

  /** file:// 下 src 带查询串会被当成文件名的一部分而找不到文件，所以只在 http(s) 下加防缓存参数 */
  function canBust() {
    return /^https?:$/i.test((root.location && root.location.protocol) || '');
  }

  function loadMaps() {
    var files = root.FX_MAP_FILES || [];
    if (!files.length) return Promise.resolve([]);
    function attempt(round) {
      var left = files.length;
      return new Promise(function (resolve) {
        files.forEach(function (f) {
          var s = doc.createElement('script');
          s.src = 'data/maps/' + f + (round && canBust() ? ('?r=' + Date.now()) : '');
          var done = function () { if (--left === 0) resolve(); };
          s.onload = done; s.onerror = done;
          doc.head.appendChild(s);
        });
      }).then(function () {
        var got = root.FX_MAPS || [];
        if (got.length >= files.length || round >= 1) return got;
        return attempt(round + 1);   // 偶发漏执行，再补一次
      });
    }
    return attempt(0);
  }

  /* ---------- 路线计算 ---------- */
  function reachableFrom(id) {
    var out = {};
    ((MAP.nodes[id] || {}).next || []).forEach(function (e) { out[e.to] = true; });
    return out;
  }

  function routeEval(nodes) {
    var fleet = FX.store.currentFleet();
    var analysis = FX.graph.analyzeRoute(MAP, nodes);
    if (!fleet) return { analysis: analysis, fleet: null, condResult: null, conflicts: [], auto: null };
    var shipMap = FX.store.shipMap();
    var ctx = FX.conditions.buildContext(fleet, shipMap);
    var conds = FX.graph.routeConds(analysis);
    return {
      analysis: analysis, fleet: fleet, ctx: ctx,
      condResult: FX.conditions.evaluateAll(conds, ctx),
      conds: conds,
      conflictInfo: FX.conditions.analyze(conds),
      auto: FX.oil.autoAssign(analysis, fleet, shipMap, S.mode),
      shipMap: shipMap
    };
  }

  /* ---------- 海图左上角战术铭牌 & 右上角节点情报悬浮卡 ---------- */

  function totalRoutesOf(map) {
    if (!map) return 0;
    if (routeCountCache[map.id] === undefined) {
      routeCountCache[map.id] = FX.graph.enumerateRoutes(map).length;
    }
    return routeCountCache[map.id];
  }

  /** 海图左上角：仿游戏内「地狱EX | 活动名 + 等级需求 Lv.XX」战术铭牌 */
  function renderMapHud() {
    var host = doc.getElementById('fx-map-hud');
    if (!host || !MAP) return;
    host.innerHTML = '';
    var sw = (MAP.screen && MAP.screen.w) || 1920;
    var sh = (MAP.screen && MAP.screen.h) || 1080;
    var nodeCount = Object.keys(MAP.nodes || {}).length;
    var routeCount = totalRoutesOf(MAP);

    host.appendChild(h('div', { class: 'fx-hud-titlebar' }, [
      h('span', { class: 'fx-hud-diff', text: MAP.difficulty || '海域' }),
      h('span', { class: 'fx-hud-event' }, [
        h('span', { text: MAP.event || MAP.id }),
        h('span', {
          class: 'fx-hud-mode-tag' + (isArchive() ? ' is-archive' : ''),
          text: isArchive() ? '常驻档案' : '限时活动'
        })
      ])
    ]));

    var metaItems = [];
    if (MAP.levelRequirement) {
      metaItems.push(h('span', {}, [
        h('span', { text: '等级需求' }),
        h('b', { text: 'Lv.' + MAP.levelRequirement })
      ]));
    }
    metaItems.push(h('span', {}, [
      h('span', { text: '节点' }),
      h('b', { text: String(nodeCount) })
    ]));
    metaItems.push(h('span', {}, [
      h('span', { text: '全航线' }),
      h('b', { text: String(routeCount) })
    ]));
    metaItems.push(h('span', { class: 'fx-hud-en', text: sw + '×' + sh }));
    host.appendChild(h('div', { class: 'fx-hud-meta' }, metaItems));
  }

  /** 海图右上角：仿游戏节点点击情报面板（分支条件 / 补给效果 / BOSS 装甲与金色掉落） */
  function renderNodeCard(nodeId) {
    hoveredNodeId = nodeId || null;
    var host = doc.getElementById('fx-node-card');
    if (!host) return;
    if (!hoveredNodeId || !MAP || !MAP.nodes[hoveredNodeId]) {
      host.style.display = 'none';
      host.innerHTML = '';
      return;
    }
    var n = MAP.nodes[hoveredNodeId];
    var tail = routeNodes[routeNodes.length - 1];
    var outs = reachableFrom(tail);
    var onPath = routeNodes.indexOf(hoveredNodeId) >= 0;
    var canGo = !!outs[hoveredNodeId];
    var canStepBack = routeNodes.length >= 2 &&
      (hoveredNodeId === tail || hoveredNodeId === routeNodes[routeNodes.length - 2]);

    host.innerHTML = '';
    host.style.display = '';

    var idCls = 'fx-nc-id' + (n.type === 'boss' ? ' is-boss' : (n.type === 'supply' ? ' is-supply' : ''));
    var statusTail = hoveredNodeId === tail && routeNodes.length > 1 ? ' · 当前所在'
                   : (onPath ? ' · 已在航线' : (canGo ? ' · 可前往' : ''));
    host.appendChild(h('div', { class: 'fx-nc-head' }, [
      h('span', { class: idCls, text: n.label || hoveredNodeId }),
      h('span', { class: 'fx-nc-type', text: FX.mapUi.typeLabel(n.type) + statusTail }),
      n.lv ? h('span', { class: 'fx-nc-lv', text: 'Lv.' + n.lv }) : null
    ]));

    // BOSS 装甲明细
    if (n.type === 'boss') {
      var armors = FX.graph.armorList(n);
      var bn = FX.graph.bossTotal(n);
      host.appendChild(h('div', {
        class: 'fx-nc-sub',
        text: '敌方装甲：' + (armors.join(' + ') || '?') + (bn > 1 ? ('（共 ' + bn + ' 个 BOSS）') : '')
      }));
      if (bn > 1 && n.bosses) {
        n.bosses.forEach(function (b) {
          host.appendChild(h('div', {
            class: 'fx-nc-sub',
            text: '· ' + b.type + ' ×' + (b.count || 1) + '（' + b.armor + '）'
          }));
        });
      }
    }

    // 补给点三类效果（严格使用 graph.supplyKind / ammoCount）
    if (n.type === 'supply') {
      var sk = FX.graph.supplyKind(n);
      var se = n.effect;
      if (sk === 'ammo') {
        var nAmmo = FX.graph.ammoCount(n);
        host.appendChild(h('div', {
          class: 'fx-nc-sub',
          style: 'color:var(--gold)',
          text: ((se && se.raw) || ('弹药-' + nAmmo)) + '：上一战出战队伍扣 ' + nAmmo + ' 发弹药（少 ' + nAmmo + ' 次作战次数）'
        }));
      } else if (sk === 'heal') {
        host.appendChild(h('div', {
          class: 'fx-nc-sub',
          style: 'color:var(--green)',
          text: (se && se.raw) || '维修回血点（不计入油耗与弹药模型）'
        }));
      } else {
        var pct = (se && se.percent) || 50;
        host.appendChild(h('div', {
          class: 'fx-nc-sub',
          style: 'color:var(--green)',
          text: '燃料补给：返还上一战出战队伍 ' + pct + '% 油耗（向下取整）'
        }));
      }
    }

    // 金色舰灵掉落
    (n.goldDrops || []).forEach(function (g) {
      var upText = isArchive() ? '' : (g.up ? ' [掉落UP]' : ' [非UP]');
      host.appendChild(h('div', {
        class: 'fx-nc-drop',
        text: '金色掉落：' + g.name + ' · ' + facLabel(g.faction) + ' · ' + g.shipType + upText
      }));
    });
    if (!isArchive()) {
      if (n.otherDropsGold && n.otherDropsGold.length) {
        host.appendChild(h('div', {
          class: 'fx-nc-sub', style: 'color:var(--warn)',
          text: '⚠ 另有非UP金船：' + n.otherDropsGold.map(function (g) { return g.name; }).join('、')
        }));
      }
      if (n.polluted) {
        host.appendChild(h('div', {
          class: 'fx-nc-sub', style: 'color:var(--warn)',
          text: '⚠ 已标记：存在金色非UP掉落（污染）'
        }));
      }
    }

    // 后续分支边（带当前编队即时判定标记）
    var fleet = FX.store.currentFleet();
    var ctx = fleet ? FX.conditions.buildContext(fleet, FX.store.shipMap()) : null;
    var nexts = n.next || [];
    if (nexts.length) {
      nexts.forEach(function (e) {
        var condTxt = annotate(e.raw || ((e.cond && e.cond.length) ? FX.conditions.fmt(e.cond[0]) : '无条件通行'));
        var badge = '';
        var borderCol = '';
        if (ctx && e.cond && e.cond.length) {
          var st = e.cond.map(function (p) { return FX.conditions.evaluate(p, ctx); });
          if (st.indexOf('fail') >= 0) { badge = '✗ '; borderCol = 'var(--red)'; }
          else if (st.indexOf('unknown') >= 0) { badge = '? '; borderCol = 'var(--warn)'; }
          else { badge = '✓ '; borderCol = 'var(--green)'; }
        }
        var hopEl = h('div', { class: 'fx-nc-hop' }, [
          h('span', { class: 'fx-nc-to', text: e.to }),
          h('span', { class: 'fx-nc-cond', text: badge + condTxt }),
          e.prob ? h('span', { class: 'fx-nc-prob', text: '概率 ' + e.prob }) : null
        ]);
        if (borderCol) hopEl.style.borderLeftColor = borderCol;
        host.appendChild(hopEl);
      });
    } else {
      host.appendChild(h('div', { class: 'fx-nc-sub', text: '终点节点（无后续分支）' }));
    }

    // 底部操作提示
    var hint = canGo ? '点击延伸航线至此节点'
             : (canStepBack ? '点击退回一步'
             : (hoveredNodeId === MAP.start ? '出击起点' : '需从相邻前序节点推进'));
    if (bottomTab === 'coverage' && hoveredNodeId !== MAP.start) {
      var vis = FX.store.isVisited(MAP.id, hoveredNodeId);
      hint += ' · Shift+点击标为' + (vis ? '未通过（当前✓已通过）' : '已通过');
    }
    host.appendChild(h('div', { class: 'fx-nc-hint', text: hint }));
  }

  /* ---------- 地图交互 ---------- */
  function onNodeClick(id) {
    var tail = routeNodes[routeNodes.length - 1];
    var outs = reachableFrom(tail);
    if (outs[id]) {
      routeNodes.push(id);
      notice = '';
      S.assign = [];
    } else if (routeNodes.length >= 2 && (id === tail || id === routeNodes[routeNodes.length - 2])) {
      // 点当前所在节点 = 取消走它；点上一个节点 = 退回一步。两者都等价于「撤回一步」。
      routeNodes.pop();
      notice = '';
      S.assign = [];
    } else {
      var can = Object.keys(outs).join(' / ') || '（无，这是终点）';
      notice = '「' + id + '」从当前所在点「' + tail + '」不可达。当前可去：' + can +
               '。想换路线请用「撤回」或「清空」重新走。';
      rerender();
      return;
    }
    S.selectedRouteKey = FX.graph.routeKey(routeNodes);
    // 在地图上一个一个点出来的 = 手动路线，记进本地历史
    recHistory('manual', routeNodes);
    FX.store.save();
    rerender();
  }

  /* ---------- 路线历史（本地，按地图隔离） ---------- */

  function fmtHistTime(ts) {
    if (!ts) return '—';
    var d = new Date(ts), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /** 把一条历史载回地图 —— 效果和点「路线对比」里某一行一样。
   *  注意这是"调阅"不是"新走一条路线"，所以不再写回历史（否则等于自己覆盖自己）。 */
  function loadHistoryRoute(nodes) {
    if (!nodes || nodes.length < 2) return;
    routeNodes = nodes.slice();
    S.selectedRouteKey = FX.graph.routeKey(routeNodes);
    S.assign = [];
    FX.store.save();
    rerender();
  }

  /** 历史改动了：标记未写盘；如果绑了 local/ 目录就顺手自动写一份 */
  function afterHistoryChange() {
    if (!FX.historyFile) return;
    FX.historyFile.markDirty();
    FX.historyFile.autoSave().then(function (ok) { if (ok) rerender(); });
  }

  /** 记历史（统一入口，避免漏掉 afterHistoryChange） */
  function recHistory(kind, nodes) {
    FX.store.recordHistory(MAP.id, kind, nodes);
    afterHistoryChange();
  }

  /* ---------- 绑定 local/ 目录 ---------- */

  /** 横幅被用户关掉的状态。只活这一次会话：刷新后没绑还是照样提示。 */
  var bindBannerDismissed = false;

  /** 一次性提示，过 ms 毫秒自己收掉（默认 4 秒）。 */
  var noticeTimer = 0;
  function flashNotice(msg, ms) {
    notice = msg;
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () {
      noticeTimer = 0;
      if (notice !== msg) return;
      notice = '';
      rerender();
    }, ms || 4000);
  }

  /** 绑定 / 重新授权 local/ 目录。**必须在用户手势里调用**（会弹系统目录选择框） */
  function bindLocalDir() {
    if (!FX.historyFile) return;
    FX.historyFile.bind().then(function (ok) {
      if (ok) flashNotice('✓ 已绑定 local/ 目录，历史会自动写进 history.local.js');
      else notice = '没有绑定成功：' + (FX.historyFile.status().error || '已取消');
      rerender();
    });
  }

  /** 顶端横幅：没绑定（或绑定过但权限失效）时提示，自带绑定按钮。 */
  function renderBindBanner() {
    var host = doc.getElementById('fx-bind-banner');
    if (!host || !FX.historyFile || !FX.historyFile.bannerFor) return;
    var info = FX.historyFile.bannerFor(FX.historyFile.status());
    host.innerHTML = '';
    if (!info.show || bindBannerDismissed) { host.style.display = 'none'; return; }
    host.style.display = '';
    host.appendChild(h('span', { class: 'fx-banner-text', text: info.text }));
    host.appendChild(h('button', {
      class: 'fx-btn fx-btn-primary', text: info.actionText,
      title: '要在当前这个页面里点才会弹目录选择框；选 local/ 目录即可',
      onclick: bindLocalDir
    }));
    host.appendChild(h('button', {
      class: 'fx-btn fx-banner-close', text: '关闭',
      title: '只是这次会话不再提示（刷新后还会出现），不会解除绑定、也不影响「导出」',
      onclick: function () {
        if (!confirm('关闭这条提示？\n\n没绑定目录的话，本次会话新产生的路线历史在关闭 / 刷新页面后会丢，' +
                     '要么手动「导出 history.local.js」，要么在「历史管理」里绑定目录。')) return;
        bindBannerDismissed = true;
        rerender();
      }
    }));
  }

  /** 地图左下角那个方框：本地图的手动 / 自动两条历史各一行，有记录的那行可以点着载回地图 */
  function renderHistoryBox() {
    var host = doc.getElementById('fx-history-box');
    if (!host) return;
    host.innerHTML = '';
    if (!MAP) return;
    host.appendChild(h('div', { class: 'fx-hist-head', text: '本图路线历史 · 点击载回' }));
    var hist = FX.store.historyOf(MAP.id);
    [['manual', '手动'], ['auto', '自动']].forEach(function (pair) {
      var kind = pair[0], label = pair[1];
      var rec = hist[kind];
      var isCurrent = !!rec && FX.graph.routeKey(rec.nodes) === S.selectedRouteKey;
      host.appendChild(h('div', {
        class: 'fx-hist-line' + (rec ? ' has-rec' : ' empty') + (isCurrent ? ' on' : ''),
        title: rec ? '点一下把这条路线载回地图' : '',
        onclick: rec ? function () { loadHistoryRoute(rec.nodes); } : null
      }, [
        h('span', { class: 'fx-hist-kind', text: label }),
        h('span', { class: 'fx-hist-route', text: rec ? rec.nodes.join('→') : '（还没有记录）' }),
        h('span', { class: 'fx-hist-time', text: rec ? fmtHistTime(rec.at) : '' })
      ]));
    });
  }

  /** 「历史管理」面板：以地图为单位，按时间从老到新排 */
  function renderHistory(host) {
    host.innerHTML = '';
    var maps = {};
    (root.FX_MAPS || []).forEach(function (m) { maps[m.id] = m; });
    var list = FX.store.historyList();

    host.appendChild(h('div', { class: 'fx-sum-line fx-sum-big', text: '路线历史（存在 local/history.local.js，不联网）' }));

    // 保存去向：默认手动导出；Chrome/Edge 上可以绑定 local/ 目录改成自动写
    if (FX.historyFile) {
      var hs = FX.historyFile.status();
      var save = h('div', { class: 'fx-hist-save' });
      var line = h('div', { class: 'fx-muted' });
      line.appendChild(h('span', { text: '保存到 ' }));
      line.appendChild(h('b', { text: 'local/history.local.js' }));
      line.appendChild(h('span', { text: hs.bound
        ? '（已绑定目录「' + hs.dirName + '」，' + (hs.needsPermission ? '需要重新授权' : '历史改动会自动写进去') + '）'
        : '（未绑定目录：改完点「导出」下载，再覆盖到 local/ 下）' }));
      if (hs.dirty) line.appendChild(h('span', { class: 'fx-warn', text: '　⚠ 本次会话有改动还没写进文件' }));
      if (hs.bound && hs.needsPermission) line.appendChild(h('span', { class: 'fx-warn', text: '　⚠ 请点「重新绑定」再授权一次' }));
      if (hs.error) line.appendChild(h('span', { class: 'fx-warn', text: '　（' + hs.error + '）' }));
      save.appendChild(line);

      var acts = h('div', { class: 'fx-row' });
      acts.appendChild(h('button', { class: 'fx-btn', text: '导出 history.local.js', onclick: function () {
        FX.store.exportHistory();
        FX.historyFile.markSaved();
        notice = '已下载 history.local.js，覆盖到 local/ 下即可';
        rerender();
      } }));
      if (hs.supported) {
        acts.appendChild(h('button', { class: 'fx-btn fx-btn-primary',
          text: hs.bound ? '重新绑定 local/ 目录' : '绑定 local/ 目录（自动保存）',
          title: '选一次 local/ 目录，之后每次历史变化都自动写 history.local.js',
          onclick: bindLocalDir }));
        if (hs.bound) {
          acts.appendChild(h('button', { class: 'fx-btn', text: '解除绑定', onclick: function () {
            FX.historyFile.unbind().then(function () { notice = '已解除绑定，改回手动导出'; rerender(); });
          } }));
        }
      } else {
        acts.appendChild(h('span', { class: 'fx-muted', text: '（这个浏览器不支持目录绑定，用「导出」即可）' }));
      }
      save.appendChild(acts);
      host.appendChild(save);
    }
    if (!list.length) {
      host.appendChild(h('div', { class: 'fx-empty', text: '还没有任何历史。在地图上点节点走出路线，或直接点「路线对比 / 覆盖规划」里的某一行，就会记下来。' }));
      return;
    }
    host.appendChild(h('div', { class: 'fx-muted', text:
      '共 ' + list.length + ' 张地图有历史，按时间从老到新排列；每张地图手动、自动各只留最新的一条。' }));

    var table = h('table', { class: 'fx-table fx-hist-table' });
    table.appendChild(h('thead', {}, [h('tr', {}, ['地图', '来源', '路线', '记录时间', ''].map(function (t) {
      return h('th', { text: t });
    }))]));
    var tb = h('tbody', {});
    list.forEach(function (item) {
      var m = maps[item.mapId];
      var name = m ? (m.event + ' / ' + m.difficulty) : item.mapId;
      [['manual', '手动'], ['auto', '自动']].forEach(function (pair, idx) {
        var kind = pair[0], label = pair[1];
        var rec = item[kind];
        // 管理面板保持"只看 + 删除"：整行刻意不可点，载回地图只走左下角那个历史框
        var tr = h('tr', { class: 'fx-hist-row' + (rec ? '' : ' none') });
        if (idx === 0) {
          tr.appendChild(h('td', { class: 'fx-hist-map', rowspan: '2', text: name }));
        }
        tr.appendChild(h('td', { class: 'fx-hist-kind-cell', text: label }));
        tr.appendChild(h('td', { class: 'fx-route-path', text: rec ? rec.nodes.join('→') : '（无）' }));
        tr.appendChild(h('td', { class: 'fx-hist-time-cell', text: rec ? fmtHistTime(rec.at) : '—' }));
        tr.appendChild(h('td', {}, [
          h('button', { class: 'fx-btn fx-btn-danger', text: '删除', disabled: rec ? null : 'disabled',
            title: rec ? ('删除这张地图的「' + label + '」历史') : '这条没有历史可删',
            onclick: function () {
              if (!confirm('删除「' + name + '」的「' + label + '」历史？')) return;
              FX.store.deleteHistory(item.mapId, kind);
              afterHistoryChange();
              rerender();
            } }),
          idx === 0 ? h('button', { class: 'fx-btn', text: '清空本图', style: 'margin-left:6px',
            title: '清空这张地图的手动 + 自动两条历史',
            onclick: function () {
              if (!confirm('清空「' + name + '」的全部路线历史？')) return;
              FX.store.clearHistory(item.mapId);
              afterHistoryChange();
              rerender();
            } }) : null
        ]));
        tb.appendChild(tr);
      });
    });
    table.appendChild(tb);
    host.appendChild(table);
  }

  /* ---------- 作战路线汇总面板（KPI 仪表 + 航点链 + BOSS 情报 + 5 格弹药架） ---------- */

  function armorBadgeClass(ar) {
    if (!ar) return 'fx-armor-badge';
    if (ar.indexOf('轻') >= 0) return 'fx-armor-badge is-light';
    if (ar.indexOf('重') >= 0) return 'fx-armor-badge is-heavy';
    return 'fx-armor-badge';
  }

  function chainNodeClass(node) {
    if (!node) return 'fx-chain-node';
    if (node.type === 'start') return 'fx-chain-node is-start';
    if (node.type === 'boss') return 'fx-chain-node is-boss';
    if (node.type === 'supply') {
      var sk = FX.graph.supplyKind(node);
      if (sk === 'ammo') return 'fx-chain-node is-ammo';
      if (sk === 'heal') return 'fx-chain-node is-heal';
      return 'fx-chain-node is-fuel';
    }
    return 'fx-chain-node';
  }

  function renderSummary(host, ev) {
    host.innerHTML = '';
    var a = ev.analysis;
    var battles = a.battles || [];
    var tk = isArchive() ? null : FX.oil.tokens(a, MAP);

    if (!ev.fleet) {
      host.appendChild(h('div', { class: 'fx-empty', text: '先在上方建一个编队，才能判定带路条件、自动分配出战并计算油耗。' }));
    }

    // 预先算出战分配与油耗，供顶部 KPI 仪表盘与下方台账共用
    var assign = null, res1 = null, res3 = null, bad = null;
    if (ev.fleet) {
      assign = (S.assign && S.assign.length === battles.length)
        ? S.assign
        : (ev.auto && ev.auto.ok ? ev.auto.assign : FX.oil.defaultAssign(a, ev.fleet));
      S.assign = assign.slice();
      res1 = FX.oil.compute(a, ev.fleet, ev.shipMap, assign, 'x1');
      res3 = FX.oil.compute(a, ev.fleet, ev.shipMap, assign, 'x3');
      bad = FX.oil.checkAssignment(a, ev.fleet, assign);
    }

    // 1) 顶部战术 KPI 仪表卡片组
    var kpis = h('div', { class: 'fx-sum-kpis' });
    var supplySub = a.oilPoints.length
      ? ('含 ' + a.oilPoints.length + ' 处油点')
      : ((a.ammoPoints && a.ammoPoints.length) ? ('含 ' + a.ammoPoints.length + ' 处弹药点') : '无油/弹节点');
    kpis.appendChild(h('div', { class: 'fx-kpi-card' }, [
      h('div', { class: 'fx-kpi-label', text: '战斗场次' }),
      h('div', { class: 'fx-kpi-val', text: battles.length + ' 战' }),
      h('div', { class: 'fx-kpi-sub', text: supplySub })
    ]));
    if (res1 && res3) {
      kpis.appendChild(h('div', { class: 'fx-kpi-card is-gold' }, [
        h('div', { class: 'fx-kpi-label', text: '一倍净耗' }),
        h('div', { class: 'fx-kpi-val', text: res1.net + ' 油' }),
        h('div', { class: 'fx-kpi-sub', text: '毛 ' + res1.gross + (res1.refund ? (' − 返 ' + res1.refund) : '') })
      ]));
      kpis.appendChild(h('div', { class: 'fx-kpi-card is-gold' }, [
        h('div', { class: 'fx-kpi-label', text: '三倍净耗' }),
        h('div', { class: 'fx-kpi-val', text: res3.net + ' 油' }),
        h('div', { class: 'fx-kpi-sub', text: '毛 ' + res3.gross + (res3.refund ? (' − 返 ' + res3.refund) : '') })
      ]));
    }
    if (tk) {
      kpis.appendChild(h('div', { class: 'fx-kpi-card is-cyan' }, [
        h('div', { class: 'fx-kpi-label', text: '一轮代币' }),
        h('div', { class: 'fx-kpi-val', text: String(tk.total) }),
        h('div', { class: 'fx-kpi-sub', text: 'BOSS×' + tk.bossCount + ' 战×' + tk.battleCount })
      ]));
    }
    host.appendChild(kpis);

    // 2) 可视化航点胶囊链
    var chain = h('div', { class: 'fx-route-chain' });
    a.nodes.forEach(function (nid, idx) {
      if (idx > 0) chain.appendChild(h('span', { class: 'fx-chain-arr', text: '›' }));
      chain.appendChild(h('span', { class: chainNodeClass(MAP.nodes[nid]), text: nid }));
    });
    host.appendChild(chain);

    if (a.oilPoints.length) {
      host.appendChild(h('div', {
        class: 'fx-muted fx-oil',
        text: '燃料补给：' + a.oilPoints.map(function (o) { return o.node + '（第' + o.afterBattle + '战后）'; }).join('、')
      }));
    }
    if (a.ammoPoints && a.ammoPoints.length) {
      host.appendChild(h('div', {
        class: 'fx-muted', style: 'color:var(--gold)',
        text: '弹药扣减：' + a.ammoPoints.map(function (o) { return o.node + '（第' + o.afterBattle + '战后 -' + (o.n || 1) + '）'; }).join('、')
      }));
    }

    // 3) 终点 BOSS 情报卡
    var term = MAP.nodes[a.terminal];
    if (term && term.type === 'boss') {
      var armors = FX.graph.armorList(term);
      var bossN = FX.graph.bossTotal(term);
      var box = h('div', { class: 'fx-boss' });
      var headItems = [
        h('span', { class: 'fx-boss-tag', text: 'BOSS' }),
        h('span', { text: '终点 ' + term.label })
      ];
      (armors.length ? armors : ['?']).forEach(function (ar) {
        headItems.push(h('span', { class: armorBadgeClass(ar), text: ar }));
      });
      if (bossN > 1) headItems.push(h('span', { class: 'fx-muted', text: '共 ' + bossN + ' 个 BOSS' }));
      headItems.push(h('span', { class: 'fx-nc-lv', text: 'Lv.' + (term.lv || '?') }));
      box.appendChild(h('div', { class: 'fx-boss-head' }, headItems));

      if (bossN > 1) {
        (term.bosses || []).forEach(function (b) {
          box.appendChild(h('div', { class: 'fx-muted', text: '· ' + b.type + ' ×' + (b.count || 1) + '　装甲 ' + b.armor }));
        });
      }
      if (term.goldDrops && term.goldDrops.length) {
        var gList = h('div', { class: 'fx-gold-list' });
        term.goldDrops.forEach(function (g) {
          // 档案没有掉落加成，「非UP」在那儿不是缺点而是常态，所以整条不加 UP 标注
          var noUp = !isArchive() && !g.up;
          gList.appendChild(h('div', { class: 'fx-gold' + (noUp ? ' no-up' : '') }, [
            h('span', { text: '金色掉落：' + g.name + ' · ' + facLabel(g.faction) + ' · ' + g.shipType }),
            isArchive() ? null : (g.up
              ? h('span', { class: 'fx-gold-up', text: '掉落 UP' })
              : h('span', { class: 'fx-muted', text: '非UP' }))
          ]));
        });
        box.appendChild(gList);
      }
      // 下面两条都是「限时活动的 UP 机制」衍生出来的概念（非UP金船稀释掉落池），
      // 档案里没有掉落加成，谈不上污染，因此档案模式下既不提示也不给标记按钮。
      if (!isArchive()) {
        if (term.otherDropsGold && term.otherDropsGold.length) {
          box.appendChild(h('div', { class: 'fx-warn', text: '⚠ 另有金色非UP掉落 ' +
            term.otherDropsGold.map(function (g) { return g.name; }).join('、') + '，会稀释掉落池' }));
        }
        if (term.polluted) box.appendChild(h('div', { class: 'fx-warn', text: '⚠ 该点已被你标记为"有金色非UP掉落"（污染）' }));
        box.appendChild(h('div', { class: 'fx-row', style: 'margin-top:6px;margin-bottom:0' }, [
          h('button', {
            class: 'fx-chip-btn',
            style: 'border-color:rgba(255,182,72,0.35);padding:2px 8px',
            text: term.polluted ? '取消污染标记' : '标记污染',
            title: '普通战斗点有时会有金色非UP舰灵，自动识别覆盖不到，由使用者手动标记',
            onclick: function () {
              term.polluted = !term.polluted;
              MAP.nodes[a.terminal].polluted = term.polluted;
              FX.store.save();
              rerender();
            }
          })
        ]));
      }
      host.appendChild(box);
    }

    if (!ev.fleet) return;

    // 4) 出战队伍分配架
    var shipMap = ev.shipMap;
    var analysis = a;
    var assignBox = h('div', { class: 'fx-assign' });
    assignBox.appendChild(h('div', { class: 'fx-sec-title', text: '出战分配（每队上限 5 战，弹药点再扣弹量；BOSS 必须强队）' }));
    if (!battles.length) {
      assignBox.appendChild(h('div', { class: 'fx-muted', text: '当前路线尚未经过战斗节点（在左侧海图点击节点延伸路线）。' }));
    } else {
      var grid = h('div', { class: 'fx-assign-grid' });
      battles.forEach(function (nid, i) {
        var isBoss = !!analysis.bossSet[nid];
        var row = h('div', { class: 'fx-assign-row' + (isBoss ? ' is-boss-row' : '') }, [
          h('span', { class: 'fx-assign-node', text: '第' + (i + 1) + '战 · ' + nid + (isBoss ? ' (BOSS)' : '') })
        ]);
        [0, 1].forEach(function (t) {
          var dis = isBoss && t !== ev.fleet.strongTeam;
          row.appendChild(h('button', {
            class: 'fx-seg' + (assign[i] === t ? ' on' : '') + (dis ? ' dis' : ''),
            text: (t + 1) + '队' + (ev.fleet.strongTeam === t ? '(强)' : ''),
            title: dis ? 'BOSS 点必须由强队出战' : '让该队打这一战',
            onclick: function () {
              if (dis) return;
              assign[i] = t; S.assign = assign.slice(); FX.store.save(); rerender();
            }
          }));
        });
        grid.appendChild(row);
      });
      assignBox.appendChild(grid);
      assignBox.appendChild(h('button', { class: 'fx-btn', text: '自动分配（最省油）', onclick: function () {
        var r = FX.oil.autoAssign(analysis, ev.fleet, shipMap, S.mode);
        if (r.ok) { S.assign = r.assign.slice(); FX.store.save(); rerender(); }
        else { notice = '自动分配失败：' + r.reason; rerender(); }
      } }));
    }
    host.appendChild(assignBox);

    if (bad) host.appendChild(h('div', { class: 'fx-warn', text: '⚠ 当前分配不合法：' + bad }));
    if (ev.auto && !ev.auto.ok) host.appendChild(h('div', { class: 'fx-warn', text: '⚠ ' + ev.auto.reason }));

    // 5) 油耗与 5 格可视化弹药台账
    var oilBox = h('div', { class: 'fx-oil-box' });
    oilBox.appendChild(h('div', { class: 'fx-sec-title', text: '油耗与弹药' }));

    var ammoBars = h('div', { class: 'fx-ammo-bars' });
    [0, 1].forEach(function (t) {
      var used = res1.ammo[t];
      var isOver = used > 5;
      var pipCount = Math.max(5, used);
      var pips = [];
      for (var p = 0; p < pipCount; p++) {
        var pCls = 'fx-pip' + (p >= 5 ? ' over' : (p < used ? ' used' : ''));
        pips.push(h('div', { class: pCls }));
      }
      ammoBars.appendChild(h('div', { class: 'fx-ammo-team' + (isOver ? ' is-over' : '') }, [
        h('div', { class: 'fx-ammo-head' }, [
          h('span', { text: (t + 1) + '队' + (ev.fleet.strongTeam === t ? '(强)' : '') + ' · ' + res1.teamOil[t] + '油/战' }),
          h('b', { text: used + '/5' })
        ]),
        h('div', { class: 'fx-pips' }, pips)
      ]));
    });
    oilBox.appendChild(ammoBars);

    oilBox.appendChild(h('div', { class: 'fx-kv' }, [
      h('span', { text: '一倍一轮油耗' }), h('b', { text: res1.net + ' 油' }),
      h('span', { class: 'fx-muted', text: '（毛耗 ' + res1.gross + ' − 返油 ' + res1.refund + '）' })
    ]));
    oilBox.appendChild(h('div', { class: 'fx-kv' }, [
      h('span', { text: '三倍一轮油耗' }), h('b', { text: res3.net + ' 油' }),
      h('span', { class: 'fx-muted', text: '（毛耗 ' + res3.gross + ' − 返油 ' + res3.refund + '）' })
    ]));
    // 一轮代币收益：紧挨着一轮油耗放，两者同一处对照。档案没有代币商店，整行不出现。
    if (tk) {
      var TR = FX.oil.TOKEN_REWARD;
      oilBox.appendChild(h('div', { class: 'fx-kv fx-token-row' }, [
        h('span', { text: '一轮代币' }), h('b', { text: tk.total + ' 代币' }),
        h('span', { class: 'fx-muted', text: '（BOSS ' + tk.bossCount + ' 个 ×' + TR.boss +
          ' ＋ 战斗点 ' + tk.battleCount + ' 个 ×' + TR.battle + '）' })
      ]));
    }
    // 弹药点：写清"扣的是哪一场的哪一队、扣几发"
    (res1.tolls || []).forEach(function (af) {
      var amount = af.amount || 1;
      var tailTxt = af.applied ? '（该队少 ' + amount + ' 次作战次数）'
        : (af.appliedAmount ? '（只扣得下 ' + af.appliedAmount + ' 发，其余无处可扣）'
                            : '（该队弹药已满，这 ' + amount + ' 发无处可扣）');
      oilBox.appendChild(h('div', { class: 'fx-muted', text: '弹药点：第' + af.afterBattle + '战后（基准 ' +
        af.battle + '，' + (af.team + 1) + '队）弹药 -' + amount + tailTxt }));
    });
    res1.refunds.forEach(function (rf) {
      oilBox.appendChild(h('div', { class: 'fx-muted', text: '油点 ' + rf.node + '：第' + rf.afterBattle + '战后（基准 ' +
        (rf.basisNode || '无') + '，' + ((rf.team === 0 || rf.team === 1) ? (rf.team + 1) + '队' : '—') +
        '）基数 ' + (rf.basisOil || 0) + ' → 返 ' + rf.refund }));
    });
    host.appendChild(oilBox);

    // 6) 带路条件逐段判定
    var cbox = h('div', { class: 'fx-cond-box' });
    cbox.appendChild(h('div', { class: 'fx-sec-title', text: '带路条件' }));
    if (!a.conditions.length) {
      cbox.appendChild(h('div', { class: 'fx-muted', text: '尚未走出任何航段。' }));
    }
    a.conditions.forEach(function (c) {
      var okMark = '—', cls = '';
      if (c.edge.cond && c.edge.cond.length) {
        var st = c.edge.cond.map(function (p) { return FX.conditions.evaluate(p, ev.ctx); });
        if (st.indexOf('fail') >= 0) { okMark = '✗ 不满足'; cls = 'bad'; }
        else if (st.indexOf('unknown') >= 0) { okMark = '? 未知'; cls = 'unk'; }
        else { okMark = '✓ 满足'; cls = 'good'; }
      }
      cbox.appendChild(h('div', { class: 'fx-cond-row ' + cls }, [
        h('span', { class: 'fx-cond-hop', text: c.from + ' → ' + c.to }),
        h('span', { text: annotate(c.edge.raw || FX.conditions.fmt((c.edge.cond && c.edge.cond[0]) || {})) }),
        h('span', { class: 'fx-cond-prob', text: c.edge.prob ? '概率 ' + c.edge.prob : '' }),
        h('span', { class: 'fx-cond-state', text: okMark })
      ]));
    });

    if (ev.conflictInfo && ev.conflictInfo.conflicts.length) {
      ev.conflictInfo.conflicts.forEach(function (cf) {
        cbox.appendChild(h('div', { class: 'fx-warn', text: '⚠ 条件互相矛盾：' + cf.conds.map(function (c) { return annotate(c.raw || FX.conditions.fmt(c)); }).join(' 与 ') +
          ' —— 同一条路上不可能同时成立，这条路物理上走不通' }));
      });
    }
    if (ev.conflictInfo) {
      var feas = ev.conflictInfo.dims.filter(function (d) { return d.feasible; })
        .map(function (d) { return FX.conditions.dimLabel(d.dimKey, facLabel) + ' ∈ [' + d.lo + ',' + d.hi + ']'; });
      if (feas.length) cbox.appendChild(h('div', { class: 'fx-muted', text: '汇总可行区间：' + feas.join('　') }));
    }
    if (ev.condResult && ev.condResult.unknown.length) {
      cbox.appendChild(h('div', { class: 'fx-muted', text: '有 ' + ev.condResult.unknown.length +
        ' 条条件无法判定（缺航速/索敌数据），在编队里手动填「舰队均速值/索敌值」即可判定' }));
    }
    host.appendChild(cbox);
  }

  /* ---------- 路线对比表 ---------- */
  var routeFilter = 'all';
  function renderRouteTable(host) {
    host.innerHTML = '';
    var all = FX.graph.enumerateRoutes(MAP);
    var fleet = FX.store.currentFleet();
    var shipMap = FX.store.shipMap();

    var bar = h('div', { class: 'fx-row' }, [h('span', { class: 'fx-sec-title', style: 'margin-bottom:0', text: '全航线油耗与条件对比' })]);
    var sel = h('select', { onchange: function (e) { routeFilter = e.target.value; rerender(); } });
    ['all'].concat(Object.keys(MAP.nodes).filter(function (id) { return !(MAP.nodes[id].next || []).length; }))
      .forEach(function (t) {
        var o = h('option', { value: t, text: t === 'all' ? '全部终点' : '终点 ' + t });
        if (t === routeFilter) o.selected = true;
        sel.appendChild(o);
      });
    bar.appendChild(sel);
    host.appendChild(bar);

    var rows = all.map(function (nodes) {
      var a = FX.graph.analyzeRoute(MAP, nodes);
      var row = { nodes: nodes, a: a };
      // 代币只跟路线经过哪些节点有关，跟编队无关，所以没建编队时也算得出来
      if (!isArchive()) row.tokens = FX.oil.tokens(a, MAP);
      if (fleet) {
        var ctx = FX.conditions.buildContext(fleet, shipMap);
        row.condResult = FX.conditions.evaluateAll(FX.graph.routeConds(a), ctx);
        var ci = FX.conditions.analyze(FX.graph.routeConds(a));
        row.conflict = ci.conflicts.length > 0;
        row.auto = FX.oil.autoAssign(a, fleet, shipMap, S.mode);
        if (row.auto.ok) {
          row.r1 = FX.oil.compute(a, fleet, shipMap, row.auto.assign, 'x1');
          row.r3 = FX.oil.compute(a, fleet, shipMap, row.auto.assign, 'x3');
        }
      }
      return row;
    }).filter(function (r) {
      if (routeFilter !== 'all' && r.a.terminal !== routeFilter) return false;
      if (S.hideUnknown && r.condResult && r.condResult.fail.length) return false;
      return true;
    }).sort(function (x, y) {
      // 主排序按油耗；油耗相同（例如还没建编队，全是 0）或不可行时退化成按战斗数
      if (fleet && x.r1 && y.r1 && x.r1.net !== y.r1.net) return x.r1.net - y.r1.net;
      if (x.a.battles.length !== y.a.battles.length) return x.a.battles.length - y.a.battles.length;
      return 0;
    });

    var table = h('table', { class: 'fx-table fx-route-table' });
    var COLS = ['路线', '战斗', '油点', '一倍油', '三倍油'];
    if (!isArchive()) COLS.push('代币');   // 档案没有代币，整列不出现
    COLS = COLS.concat(['弹药', '条件', '终点']);
    table.appendChild(h('thead', {}, [h('tr', {}, COLS.map(function (t) {
      return h('th', { text: t });
    }))]));
    var tb = h('tbody', {});
    rows.forEach(function (r) {
      var tr = h('tr', { class: 'fx-route-row' + (FX.graph.routeKey(r.nodes) === S.selectedRouteKey ? ' sel' : ''),
                         onclick: function () {
                           routeNodes = r.nodes.slice();
                           S.selectedRouteKey = FX.graph.routeKey(routeNodes);
                           S.assign = r.auto && r.auto.ok ? r.auto.assign.slice() : [];
                           // 直接点程序配好的路线 = 自动路线
                           recHistory('auto', routeNodes);
                           FX.store.save(); rerender();
                         } });
      tr.appendChild(h('td', { class: 'fx-route-path', text: r.nodes.join('→') }));
      tr.appendChild(h('td', { text: r.a.battles.length }));
      tr.appendChild(h('td', { text: r.a.oilPoints.length ? r.a.oilPoints.map(function (o) { return o.node + '@' + o.afterBattle; }).join(',') : '—' }));

      if (!fleet) {
        tr.appendChild(h('td', { text: '—' })); tr.appendChild(h('td', { text: '—' }));
        if (r.tokens) tr.appendChild(h('td', { class: 'fx-token-cell', text: r.tokens.total }));
        tr.appendChild(h('td', { text: '—' }));
        tr.appendChild(h('td', { text: '未建编队' }));
      } else if (!r.auto.ok) {
        tr.appendChild(h('td', { text: '—' })); tr.appendChild(h('td', { text: '—' }));
        if (r.tokens) tr.appendChild(h('td', { class: 'fx-token-cell', text: r.tokens.total }));
        tr.appendChild(h('td', { text: '—' }));
        tr.appendChild(h('td', { class: 'bad', text: '走不通' }));
      } else {
        tr.appendChild(h('td', { text: r.r1.net }));
        tr.appendChild(h('td', { text: r.r3.net }));
        if (r.tokens) tr.appendChild(h('td', { class: 'fx-token-cell', text: r.tokens.total }));
        tr.appendChild(h('td', { text: r.r1.ammo[0] + '/' + r.r1.ammo[1] }));
        var st = '✓';
        var cls = 'good';
        if (r.conflict) { st = '✗ 条件矛盾'; cls = 'bad'; }
        else if (r.condResult.fail.length) { st = '✗ ' + r.condResult.fail.length + ' 条不满足'; cls = 'bad'; }
        else if (r.condResult.unknown.length) { st = '? ' + r.condResult.unknown.length + ' 条未知'; cls = 'unk'; }
        tr.appendChild(h('td', { class: cls, text: st }));
      }
      var term = MAP.nodes[r.a.terminal];
      var armorTxt = (term.type === 'boss') ? FX.graph.armorText(term) : '无Boss';
      var gold = (term.goldDrops || []).map(function (g) {
        return g.name + '·' + facLabel(g.faction) + ((isArchive() || g.up) ? '' : '(非UP)');
      }).join('、');
      tr.appendChild(h('td', { text: r.a.terminal + '/' + armorTxt + (gold ? ' · ' + gold : '') +
        ((!isArchive() && term.polluted) ? ' ⚠' : '') }));
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    host.appendChild(table);
    host.appendChild(h('div', { class: 'fx-muted', style: 'margin-top:6px', text: '共 ' + rows.length + ' 条（点一行可载入到左侧地图）' }));
  }

  /* ================= 覆盖规划 =================
   * 目标: 用最少总战数把还没通过的目标节点全部走一遍（全非灰才解锁自动作战 / 委托）。 */

  var bottomTab = 'routes';

  /** 已经能判定「已通过」的节点（地图上除起点外的全部节点）。 */
  function coverageNodeIds() {
    return MAP ? FX.coverage.nodeIds(MAP) : [];
  }

  /** 还需要覆盖的目标节点 */
  function coverageTargets() {
    if (!MAP) return [];
    return FX.coverage.targets(MAP, FX.graph, FX.store.visitedOf(MAP.id), S.coverageOpts);
  }

  /** 节点 chip 上显示的标签后缀：BOSS 和补给点要能一眼认出来 */
  function chipLabel(id) {
    var n = MAP.nodes[id];
    if (n.type === 'boss') return id + '(BOSS)';
    if (!FX.graph.isBattle(n)) return id + '(' + FX.mapUi.typeLabel(n.type) + ')';
    return id;
  }

  /** 编队是否已经填够（每队至少 2 个舰灵）。 */
  function fleetReady(fleet) {
    if (!fleet || !fleet.teams || fleet.teams.length < 2) return false;
    return fleet.teams.every(function (t) { return (t.ships || []).length >= 2; });
  }

  /** 用当前编队过滤候选路线：条件明确不满足的路线不参与规划（未知的放行） */
  function coverageFilter() {
    if (!S.coverageOpts.useFleetFilter) return null;
    var fleet = FX.store.currentFleet();
    if (!fleetReady(fleet)) return null;
    var shipMap = FX.store.shipMap();
    var ctx = FX.conditions.buildContext(fleet, shipMap);
    return function (nodes) {
      var an = FX.graph.analyzeRoute(MAP, nodes);
      return FX.conditions.evaluateAll(FX.graph.routeConds(an), ctx).fail.length === 0;
    };
  }

  function chk(label, value, onchange, title) {
    var id = 'chk_' + Math.random().toString(36).slice(2, 8);
    return h('label', { class: 'fx-radio', for: id, title: title || '' }, [
      h('input', { type: 'checkbox', id: id, checked: value ? 'checked' : null,
                   onchange: function (e) { onchange(e.target.checked); } }),
      h('span', { text: label })
    ]);
  }

  /** 从截图里按每个节点记录的坐标采样图标颜色，判定已通过 / 未通过 */
  function sampleVisited(img) {
    var W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    var SW = (MAP.screen && MAP.screen.w) || 1920, SH = (MAP.screen && MAP.screen.h) || 1080;
    var ratio = W / H, target = SW / SH;
    if (Math.abs(ratio - target) > 0.04) {
      throw new Error('图片长宽比是 ' + ratio.toFixed(3) + '，和本图数据记录的 ' + SW + 'x' + SH +
                      '(' + target.toFixed(3) + ') 差太多，无法对齐坐标。请用和游戏画面同比例的原始截图。');
    }
    var canvas = doc.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    var data = ctx.getImageData(0, 0, W, H).data;
    return FX.coverage.sampleVisited(MAP, FX.graph, W, H, function (x, y) {
      var o = (y * W + x) * 4;
      return { r: data[o], g: data[o + 1], b: data[o + 2] };
    });
  }

  function readShot(file) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var msg;
      try {
        var res = sampleVisited(img);
        var ids = Object.keys(res);
        var vis = ids.filter(function (id) { return res[id] === 'visited'; });
        var unvis = ids.filter(function (id) { return res[id] === 'unvisited'; });
        var unknown = ids.length - vis.length - unvis.length;
        FX.store.setVisitedBulk(MAP.id, vis, true);
        FX.store.setVisitedBulk(MAP.id, unvis, false);
        msg = '截图识别：已通过 ' + vis.length + ' 个，未通过 ' + unvis.length + ' 个' +
              (unknown ? '，无法判定 ' + unknown + ' 个（保持原样）' : '') + '。';
      } catch (e) {
        msg = '截图识别失败：' + e.message;
      }
      URL.revokeObjectURL(url);
      notice = msg;
      onChange();
    };
    img.onerror = function () { URL.revokeObjectURL(url); notice = '图片打不开。'; onChange(); };
    img.src = url;
  }

  function renderCoverage(host) {
    host.innerHTML = '';
    if (!FX.coverage) {
      host.appendChild(h('div', { class: 'fx-empty', text: 'coverage 模块没有加载成功。' }));
      return;
    }
    var o = S.coverageOpts;
    var visited = FX.store.visitedOf(MAP.id);
    var allIds = coverageNodeIds();

    // --- 选项 ---
    var bar = h('div', { class: 'fx-row' });
    bar.appendChild(chk('包括非战斗节点', o.includeNonBattle !== false, function (v) { o.includeNonBattle = v; FX.store.save(); rerender(); },
      '委托解锁要求走遍所有节点（含补给点这类非战斗节点）；关掉后只要求通过战斗节点'));
    bar.appendChild(chk('允许中途撤退', o.allowRetreat, function (v) { o.allowRetreat = v; FX.store.save(); rerender(); },
      '允许的话候选路线会包含所有前缀，最后一趟可能不用走到底，最优解通常更省'));
    bar.appendChild(chk('包含 BOSS 点', o.includeBoss, function (v) { o.includeBoss = v; FX.store.save(); rerender(); }));
    bar.appendChild(chk('用当前编队过滤条件', o.useFleetFilter, function (v) { o.useFleetFilter = v; FX.store.save(); rerender(); },
      '开启后，带路条件明确不满足的路线不参与规划'));
    var objSel = h('select', { onchange: function (e) { o.objective = e.target.value; FX.store.save(); rerender(); } });
    [['battles', '目标：最少总战数'], ['runs', '目标：最少趟数']].forEach(function (p) {
      var opt = h('option', { value: p[0], text: p[1] });
      if (o.objective === p[0]) opt.selected = true;
      objSel.appendChild(opt);
    });
    bar.appendChild(objSel);
    host.appendChild(bar);

    // --- 已通过节点 ---
    var sec = h('div', { class: 'fx-cover-sec' });
    sec.appendChild(h('div', { class: 'fx-sec-title', text:
      '已通过节点（' + allIds.filter(function (id) { return visited[id]; }).length + '/' + allIds.length +
      '）　点击切换；地图上 Shift+点击 也可以' }));
    var chips = h('div', { class: 'fx-chips' });
    allIds.forEach(function (id) {
      var n = MAP.nodes[id];
      var tCls = n && n.type === 'boss' ? ' is-boss' : (n && n.type === 'supply' ? ' is-supply' : '');
      chips.appendChild(h('button', {
        class: 'fx-chip fx-vchip' + tCls + (visited[id] ? ' on' : ''),
        title: '点击切换「' + id + '」的已通过状态',
        text: chipLabel(id),
        onclick: function () { FX.store.toggleVisited(MAP.id, id); rerender(); }
      }));
    });
    sec.appendChild(chips);
    sec.appendChild(h('div', { class: 'fx-row' }, [
      h('button', { class: 'fx-btn', text: '全部标为已通过', onclick: function () {
        FX.store.setVisitedBulk(MAP.id, allIds, true); rerender();
      } }),
      h('button', { class: 'fx-btn', text: '全部标为未通过', onclick: function () {
        FX.store.setVisitedBulk(MAP.id, allIds, false); rerender();
      } })
    ]));

    // --- 截图识别 ---
    var drop = h('div', { class: 'fx-drop' }, [
      h('span', { text: '把游戏地图截图拖到这里自动识别已通过节点（或点这里选文件）。按节点坐标采样图标颜色：战斗点=青蓝、BOSS=红、补给点=亮绿，未通过=灰白；判定不了的保持原样。' })
    ]);
    var fileInput = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
    drop.onclick = function () { fileInput.click(); };
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.className = 'fx-drop over'; });
    drop.addEventListener('dragleave', function () { drop.className = 'fx-drop'; });
    drop.addEventListener('drop', function (e) {
      e.preventDefault(); drop.className = 'fx-drop';
      var f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) readShot(f);
    });
    fileInput.onchange = function () {
      var f = fileInput.files[0];
      if (f) readShot(f);
      fileInput.value = '';
    };
    sec.appendChild(drop);
    sec.appendChild(fileInput);
    host.appendChild(sec);

    // --- 求解 ---
    var targets = coverageTargets();
    if (!targets.length) {
      host.appendChild(h('div', { class: 'fx-empty', text: '当前选项下需要覆盖的节点都标记为已通过了，不需要规划。' }));
      return;
    }
    var fleetNow = FX.store.currentFleet();
    var filter = coverageFilter();
    var sol = FX.coverage.solve(MAP, FX.graph, targets, {
      allowRetreat: o.allowRetreat,
      objective: o.objective,
      filter: filter
    });

    if (o.useFleetFilter) {
      if (!filter) {
        host.appendChild(h('div', { class: 'fx-muted', text:
          '「用当前编队过滤条件」已开启，但编队还没填够（每队至少 2 个舰灵），本次规划没有按条件过滤。' }));
      } else {
        var allC = FX.coverage.candidates(MAP, FX.graph, { allowRetreat: o.allowRetreat }).length;
        var keptC = FX.coverage.candidates(MAP, FX.graph, { allowRetreat: o.allowRetreat, filter: filter }).length;
        host.appendChild(h('div', { class: 'fx-muted', text:
          '已按当前编队的带路条件过滤：候选路线 ' + allC + ' 条中保留 ' + keptC + ' 条，排除 ' + (allC - keptC) + ' 条。' }));
      }
    }

    if (!sol.ok) {
      host.appendChild(h('div', { class: 'fx-warn', text: '⚠ ' + sol.reason }));
      if (sol.uncovered && sol.uncovered.length) {
        host.appendChild(h('div', { class: 'fx-muted', text:
          '未覆盖到的节点：' + sol.uncovered.join('、') + '。可以试着关掉「用当前编队过滤条件」，或调整编队后再规划。' }));
      }
      return;
    }

    // --- 每趟的油耗 ---
    var fleet = fleetNow;
    var shipMap = FX.store.shipMap();
    var rows = sol.runs.map(function (run) {
      var an = FX.graph.analyzeRoute(MAP, run.nodes);
      var r = { run: run, an: an, net1: null, net3: null, why: null, assign: null };
      if (fleet) {
        var auto = FX.oil.autoAssign(an, fleet, shipMap, S.mode);
        if (auto.ok) {
          r.net1 = FX.oil.compute(an, fleet, shipMap, auto.assign, 'x1');
          r.net3 = FX.oil.compute(an, fleet, shipMap, auto.assign, 'x3');
          r.assign = auto.assign.slice();
        } else {
          r.why = auto.reason;
        }
      }
      return r;
    });
    var sum1 = rows.reduce(function (s, r) { return s + (r.net1 ? r.net1.net : 0); }, 0);
    var sum3 = rows.reduce(function (s, r) { return s + (r.net3 ? r.net3.net : 0); }, 0);
    var oilKnown = fleet && rows.every(function (r) { return r.net1; });

    var head = h('div', { class: 'fx-sum-line fx-sum-big' });
    head.appendChild(h('span', { text: '还需覆盖 ' + targets.length + ' 个节点 → ' + sol.runCount + ' 趟，共 ' + sol.totalBattles + ' 战' }));
    if (oilKnown) {
      head.appendChild(h('span', { class: 'fx-oil', text: '　合计油耗：一倍 ' + sum1 + '　三倍 ' + sum3 }));
    }
    host.appendChild(head);
    if (!fleet) host.appendChild(h('div', { class: 'fx-muted', text: '（建一个编队后会同时算出每趟油耗与弹药分配）' }));

    var table = h('table', { class: 'fx-table fx-route-table' });
    table.appendChild(h('thead', {}, [h('tr', {}, ['趟', '路线', '战数', '本趟新增覆盖', '油点', '一倍油', '三倍油'].map(function (t) {
      return h('th', { text: t });
    }))]));
    var tb = h('tbody', {});
    rows.forEach(function (r, i) {
      var tr = h('tr', { class: 'fx-route-row' + (FX.graph.routeKey(r.run.nodes) === S.selectedRouteKey ? ' sel' : ''),
                         onclick: function () {
                           routeNodes = r.run.nodes.slice();
                           S.selectedRouteKey = FX.graph.routeKey(routeNodes);
                           S.assign = r.assign ? r.assign.slice() : [];
                           recHistory('auto', routeNodes);
                           FX.store.save(); rerender();
                         } });
      tr.appendChild(h('td', { text: '第' + (i + 1) + '趟' }));
      tr.appendChild(h('td', { class: 'fx-route-path', text: r.run.nodes.join('→') }));
      tr.appendChild(h('td', { text: r.run.battles }));
      tr.appendChild(h('td', { class: 'good', text: r.run.newCovered.join(' ') || '—' }));
      tr.appendChild(h('td', { text: r.an.oilPoints.length ? r.an.oilPoints.map(function (x) { return x.node + '@' + x.afterBattle; }).join(',') : '—' }));
      tr.appendChild(h('td', { text: r.net1 ? r.net1.net : '—' }));
      tr.appendChild(h('td', { text: r.net3 ? r.net3.net : '—' }));
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    host.appendChild(table);
    host.appendChild(h('div', { class: 'fx-muted', style: 'margin-top:6px', text: '共 ' + rows.length + ' 趟（点一行可载入到左侧地图）' }));

    var problems = rows.filter(function (r) { return r.why; });
    if (problems.length) {
      host.appendChild(h('div', { class: 'fx-warn', text: '⚠ 有 ' + problems.length +
        ' 趟无法给出合法出战分配（例如超过两队各 5 战的上限）：' + problems[0].why }));
    }
    host.appendChild(h('div', { class: 'fx-muted', text:
      '规划只保证"需要覆盖的节点全部走到"（默认含非战斗节点），每趟的出战分配仍按「BOSS 强制强队、每队 ≤5 战」自动算。' }));
  }

  /* ---------- 渲染 ---------- */
  function rerender() {
    if (!MAP) return;
    var ev = routeEval(routeNodes);
    var tail = routeNodes[routeNodes.length - 1];
    // 已通过 / 待覆盖的标记只在「覆盖规划」页签下显示，其余时候地图保持干净
    var showCover = (bottomTab === 'coverage');
    var visited = showCover ? FX.store.visitedOf(MAP.id) : null;
    var pending = null;
    if (showCover) {
      pending = {};
      coverageTargets().forEach(function (id) { pending[id] = true; });
    }
    FX.mapUi.render(doc.getElementById('fx-map'), MAP, {
      routeNodes: routeNodes,
      analysis: ev.analysis,
      reachable: reachableFrom(tail),
      visited: visited,
      pending: pending,
      mapMode: S.mapMode,
      onNodeHover: renderNodeCard,
      onNodeClick: onNodeClick,
      onToggleVisited: showCover ? function (id) {
        FX.store.toggleVisited(MAP.id, id);
        notice = '「' + id + '」已标记为' + (FX.store.isVisited(MAP.id, id) ? '已通过' : '未通过');
        rerender();
      } : null
    });

    renderMapHud();
    renderNodeCard(hoveredNodeId);

    // 提示条
    var nb = doc.getElementById('fx-notice');
    nb.textContent = notice || '';
    nb.style.display = notice ? 'block' : 'none';

    // 顶端横幅（未绑定 / 需重新授权时才出现）
    renderBindBanner();

    // 地图选择
    var ms = doc.getElementById('fx-map-select');
    ms.innerHTML = '';
    (root.FX_MAPS || []).forEach(function (m) {
      var o = h('option', { value: m.id, text: m.event + ' / ' + m.difficulty });
      if (m.id === MAP.id) o.selected = true;
      ms.appendChild(o);
    });

    // 侧栏
    var libHost = doc.getElementById('fx-lib');
    if (libTab === 'fleet') {
      FX.fleetUi.renderFormation(libHost, S, onChange, (ev.analysis && ev.analysis.conditions) || []);
    } else {
      FX.fleetUi.renderLibrary(libHost, S, onChange);
    }

    doc.getElementById('fx-tab-fleet').className = 'fx-tab' + (libTab === 'fleet' ? ' on' : '');
    doc.getElementById('fx-tab-lib').className = 'fx-tab' + (libTab === 'lib' ? ' on' : '');

    renderSummary(doc.getElementById('fx-summary'), ev);

    doc.getElementById('fx-btab-routes').className = 'fx-tab' + (bottomTab === 'routes' ? ' on' : '');
    doc.getElementById('fx-btab-coverage').className = 'fx-tab' + (bottomTab === 'coverage' ? ' on' : '');
    doc.getElementById('fx-btab-history').className = 'fx-tab' + (bottomTab === 'history' ? ' on' : '');
    doc.getElementById('fx-routes').style.display = bottomTab === 'routes' ? '' : 'none';
    doc.getElementById('fx-coverage').style.display = bottomTab === 'coverage' ? '' : 'none';
    doc.getElementById('fx-history').style.display = bottomTab === 'history' ? '' : 'none';

    // 保留手动折叠状态与历史全屏状态的独立切换，互不覆盖
    var appEl = doc.getElementById('fx-app');
    appEl.classList.toggle('fx-history-open', bottomTab === 'history');
    appEl.classList.toggle('fx-bottom-collapsed', bottomCollapsed);
    var toggleBtn = doc.getElementById('fx-bottom-toggle');
    if (toggleBtn) {
      if (bottomTab === 'history') {
        toggleBtn.textContent = '返回海图 ▾';
        toggleBtn.title = '收起历史管理全屏面板，返回海图与路线对比';
      } else {
        toggleBtn.textContent = bottomCollapsed ? '展开底栏 ▴' : '收起底栏 ▾';
        toggleBtn.title = '折叠或展开底部战术面板';
      }
    }

    if (bottomTab === 'routes') renderRouteTable(doc.getElementById('fx-routes'));
    else if (bottomTab === 'coverage') renderCoverage(doc.getElementById('fx-coverage'));
    else renderHistory(doc.getElementById('fx-history'));

    renderHistoryBox();

    doc.getElementById('fx-mode-1x').className = 'fx-tab' + (S.mode === 'x1' ? ' on' : '');
    doc.getElementById('fx-mode-3x').className = 'fx-tab' + (S.mode === 'x3' ? ' on' : '');
    doc.getElementById('fx-runmode-event').className = 'fx-tab' + (isArchive() ? '' : ' on');
    doc.getElementById('fx-runmode-archive').className = 'fx-tab' + (isArchive() ? ' on' : '');
    doc.getElementById('fx-undo').disabled = routeNodes.length < 2;
    doc.getElementById('fx-storage').textContent = FX.store.isStorageOK() ? '' : '⚠ 浏览器禁用了本地存储，改动不会自动保存，请用「导出」';
  }

  function onChange(light) {
    FX.store.save();
    if (!light) rerender();
    else {
      // 轻量改动（输入框逐字）只刷新汇总与底栏表格，避免重绘导致输入框失焦
      var ev = routeEval(routeNodes);
      renderSummary(doc.getElementById('fx-summary'), ev);
      if (bottomTab === 'routes') renderRouteTable(doc.getElementById('fx-routes'));
      else if (bottomTab === 'coverage') renderCoverage(doc.getElementById('fx-coverage'));
      if (hoveredNodeId) renderNodeCard(hoveredNodeId);
    }
  }

  /* ---------- 启动 ---------- */
  function start(maps) {
    S = FX.store.init();
    if (styleBroken) notice = '⚠ 样式表 app/style.css 没加载成功，页面会没有样式（功能不受影响），按 F5 刷新一下。';
    if (!maps.length) {
      doc.getElementById('fx-map').innerHTML = '<div class="fx-empty">没有加载到地图数据。检查 data/maps/index.js 的清单和对应文件。</div>';
      return;
    }
    MAP = maps.filter(function (m) { return m.id === S.selectedMapId; })[0] || maps[0];
    S.selectedMapId = MAP.id;

    if (!S.selectedRouteKey) {
      routeNodes = [MAP.start];
    } else {
      routeNodes = S.selectedRouteKey.split('>');
      if (!MAP.nodes[routeNodes[0]]) routeNodes = [MAP.start];
    }
    if (!S.fleets.length) FX.store.addFleet();

    /* 历史的正式归宿是 local/history.local.js，浏览器草稿里那份只是会话内的临时副本 */
    root.addEventListener('pagehide', function (e) {
      if (e && e.persisted) return;
      FX.store.dropHistoryDraft();
    });

    // 启动时恢复上次绑定的 local/ 目录（只查权限、不弹窗），能写就顺手同步一次
    if (FX.historyFile) {
      if (FX.store.historyFromDraft()) FX.historyFile.markDirty();
      FX.historyFile.restore().then(function (ok) { if (ok) return FX.historyFile.autoSave(); })
        .then(function () { rerender(); });
    }

    var mapStage = doc.getElementById('fx-map');
    if (mapStage) {
      mapStage.addEventListener('mouseleave', function () { renderNodeCard(null); });
    }

    doc.getElementById('fx-map-select').addEventListener('change', function (e) {
      MAP = (root.FX_MAPS || []).filter(function (m) { return m.id === e.target.value; })[0] || MAP;
      S.selectedMapId = MAP.id;
      hoveredNodeId = null;
      routeNodes = [MAP.start]; S.selectedRouteKey = null; S.assign = [];
      FX.store.save(); rerender();
    });
    doc.getElementById('fx-tab-fleet').onclick = function () { libTab = 'fleet'; rerender(); };
    doc.getElementById('fx-tab-lib').onclick = function () { libTab = 'lib'; rerender(); };
    doc.getElementById('fx-runmode-event').onclick = function () { S.mapMode = 'event'; FX.store.save(); rerender(); };
    doc.getElementById('fx-runmode-archive').onclick = function () { S.mapMode = 'archive'; FX.store.save(); rerender(); };
    doc.getElementById('fx-btab-routes').onclick = function () { bottomTab = 'routes'; bottomCollapsed = false; rerender(); };
    doc.getElementById('fx-btab-coverage').onclick = function () { bottomTab = 'coverage'; bottomCollapsed = false; rerender(); };
    doc.getElementById('fx-btab-history').onclick = function () { bottomTab = 'history'; bottomCollapsed = false; rerender(); };
    var bToggle = doc.getElementById('fx-bottom-toggle');
    if (bToggle) {
      bToggle.onclick = function () {
        if (bottomTab === 'history') {
          bottomTab = 'routes';
          bottomCollapsed = false;
        } else {
          bottomCollapsed = !bottomCollapsed;
        }
        rerender();
      };
    }
    doc.getElementById('fx-mode-1x').onclick = function () { S.mode = 'x1'; FX.store.save(); rerender(); };
    doc.getElementById('fx-mode-3x').onclick = function () { S.mode = 'x3'; FX.store.save(); rerender(); };
    doc.getElementById('fx-undo').onclick = function () {
      if (routeNodes.length > 1) {
        routeNodes.pop(); S.assign = []; S.selectedRouteKey = FX.graph.routeKey(routeNodes);
        recHistory('manual', routeNodes);
        FX.store.save(); rerender();
      }
    };
    doc.getElementById('fx-reset').onclick = function () {
      routeNodes = [MAP.start]; S.assign = []; S.selectedRouteKey = null; FX.store.save(); rerender();
    };
    doc.getElementById('fx-export-ships').onclick = function () { FX.store.exportShips(); };
    doc.getElementById('fx-export-fleets').onclick = function () { FX.store.exportFleets(); };
    var imp = doc.getElementById('fx-import');
    imp.onchange = function (e) {
      var f = e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var ships = FX.store.parseDataFile(String(r.result), 'FX_SHIPS');
          S.ships = ships;
          S.deletedShips = [];      // 显式导入视为整库替换，墓碑一并清掉
          FX.store.save(); libTab = 'lib'; rerender();
          alert('已导入 ' + ships.length + ' 个舰灵。记得到 data/ships.js 覆盖保存。');
        } catch (err) {
          alert('导入失败：' + err.message);
        }
      };
      r.readAsText(f, 'utf-8');
      e.target.value = '';
    };

    rerender();
  }

  /* ---------- 启动失败的可见诊断 ---------- */
  function fatal(e) {
    var box = doc.getElementById('fx-map');
    var msg = (e && (e.stack || e.message)) || String(e);
    if (box) box.innerHTML = '<div class="fx-empty" style="color:#ff9;margin:20px">' +
      '启动失败：' + msg.replace(/</g, '&lt;') + '</div>';
    if (root.console) root.console.error(e);
  }

  /* ---------- 启动自愈 ----------
   * 把每个模块登记成 期望全局变量 -> 文件，启动时先补载缺失的那些，再启动。 */
  var MODULE_FILES = [
    ['FX_FACTIONS',   'data/factions.js'],
    ['FX_SHIP_TYPES', 'data/shiptypes.js'],
    ['FX_SHIPS',      'data/ships.js'],
    ['FX_FLEETS',     'data/fleets.js'],
    ['FX_MAP_FILES',  'data/maps/index.js'],
    ['FX.conditions', 'app/conditions.js'],
    ['FX.graph',      'app/graph.js'],
    ['FX.oil',        'app/oil.js'],
    ['FX.coverage',   'app/coverage.js'],
    ['FX.store',      'app/store.js'],
    ['FX.mapUi',      'app/map-ui.js'],
    ['FX.fleetUi',    'app/fleet-ui.js'],
    ['FX_LOCAL_SHIPS',  'local/ships.local.js',  true],
    ['FX_LOCAL_FLEETS', 'local/fleets.local.js', true],
    ['FX_HISTORY',      'local/history.local.js', true],
    ['FX.historyFile',  'app/history-file.js']
  ];

  /** 支持 'FX_SHIPS' 和 'FX.conditions' 两种写法 */
  function hasGlobal(path) {
    var cur = root, parts = String(path).split('.');
    for (var i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return false;
      cur = cur[parts[i]];
    }
    return cur !== undefined;
  }

  function loadScript(src, bust) {
    return new Promise(function (resolve) {
      var s = doc.createElement('script');
      s.src = (bust && canBust()) ? (src + '?r=' + Date.now()) : src;
      var done = function () { resolve(true); };
      s.onload = done;
      s.onerror = done;
      doc.head.appendChild(s);
    });
  }

  /** 补载所有缺失模块，返回仍未就位的列表（可选模块不算在内） */
  function ensureModules() {
    var missing = MODULE_FILES.filter(function (m) { return !hasGlobal(m[0]); });
    if (!missing.length) return Promise.resolve([]);
    return Promise.all(missing.map(function (m) { return loadScript(m[1], true); }))
      .then(function () {
        return MODULE_FILES.filter(function (m) { return !m[2] && !hasGlobal(m[0]); })
                           .map(function (m) { return m[0] + '(' + m[1] + ')'; });
      });
  }

  /** 样式表到底生效了没有（兼容 file:// 下的 SecurityError，回退检测 #fx-app 计算样式） */
  function cssReady() {
    var link = doc.querySelector('link[rel="stylesheet"]');
    if (link) {
      try { if (link.sheet && link.sheet.cssRules && link.sheet.cssRules.length) return true; }
      catch (e) { /* file:// 或跨源，正常现象，交给下面按计算结果判断 */ }
    }
    var app = doc.getElementById('fx-app');
    if (!app || !root.getComputedStyle) return !!link;
    var cs = root.getComputedStyle(app);
    return cs.display === 'flex' && cs.flexDirection === 'column';
  }

  function loadStylesheet() {
    return new Promise(function (resolve) {
      var old = doc.querySelector('link[rel="stylesheet"]');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var s = doc.createElement('link');
      s.rel = 'stylesheet';
      s.setAttribute('data-fx-heal', '1');
      s.href = 'app/style.css' + (canBust() ? ('?r=' + Date.now()) : '');
      s.onload = function () { resolve(true); };
      s.onerror = function () { resolve(false); };
      doc.head.appendChild(s);
    });
  }

  var styleBroken = false;
  function ensureStylesheet() {
    if (cssReady()) return Promise.resolve(true);
    return loadStylesheet().then(function () {
      if (cssReady()) return true;
      return loadStylesheet();
    }).then(function () {
      styleBroken = !cssReady();
      if (styleBroken && root.console) root.console.error('app/style.css 没有加载成功，页面会没有样式');
      return !styleBroken;
    });
  }

  doc.addEventListener('DOMContentLoaded', function () {
    ensureStylesheet().then(function () {
      return ensureModules();
    }).then(function (stillMissing) {
      if (stillMissing.length) {
        fatal('以下脚本没有加载成功：' + stillMissing.join('、') +
              '。请确认这些文件存在、路径正确，并按 F12 看 Console 有没有报错。');
        return;
      }
      return loadMaps().then(function (maps) {
        try { start(maps); } catch (e) { fatal(e); }
      });
    }).catch(fatal);
  });
})(typeof window !== 'undefined' ? window : globalThis);
