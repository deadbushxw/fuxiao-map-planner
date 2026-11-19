/* 拂晓：胜利之刻 —— 活动地图数据
 * 地图: 月光下的童话 / 地狱EX
 * 版本形态: 限时活动 —— 有活动代币（掉落列表第 0 槽是首通券，只发一次且逐点不同）与金船掉落UP
 *          （金色掉落头像右上角带「掉落UP」绿标）。档案（常驻）图这两项都没有，页面上的
 *          「限时活动 / 档案」开关负责切换；地图数据一律按限时活动版本记录。
 * 数据来源: 手机（USB adb）游戏内逐节点点击读取（点节点 -> 「起始点 / 战斗点 / 战斗点(BOSS) / 补给点」面板），
 *          采集于 2026-11-19；采集设备是 2316x1080 横屏，节点坐标就是截图原图像素
 *          （app/map-ui.js 与 app/coverage.js 都按 map.screen 的坐标系画图 / 采样）。
 *          地图界面读到「等级需求 Lv.35」「剩余时间 21天」；活动时间 11/19~12/10（兑换 11/19~12/17）。
 *
 * 图结构性质（已校验）:
 *   - 有向图，无双向边；无环：每条边都朝终点一侧推进
 *   - 起点 START 有 2 条出边（A / B，按两队合并的舰灵数量分流）
 *   - 岔口 5 处：START、A、G、I、J
 *   - 终点共 4 个：O（补给点，面板只有「可取得50%燃料」一行）、P（普通战斗点，面板是终点版式的
 *     「大卡片 + 掉落列表 + 敌人列表」）、R / S（BOSS，面板上只有大卡片 + 掉落列表 + 敌人列表）
 *   - 补给点 3 个：F 是弹药点（面板红字「弹药-2」，金色子弹图标）、
 *     J 是回血点（面板「可回复血量」，绿色爱心）、O 是油点（面板「可取得50%燃料」，绿色油罐）
 *     —— 游戏里都叫「补给点」，靠 effect.kind 区分
 *   - BOSS 2 个：R / S 的敌人列表里都只有 1 个带红色 BOSS 横幅的敌人（装母×1，盾牌红 = 重甲）。
 *     列表里另有 战巡×6（金盾 = 中甲）、战列×3（红盾 = 重甲），但它们没有 BOSS 横幅，不算 BOSS 敌人
 *
 * 条件语义（next[].cond 为谓词数组，多条谓词是「且」）:
 *   scope: "旗舰" | "舰队"
 *     - "旗舰": 对两队的旗舰计数。如 {scope:"旗舰",kind:"舰种",key:"战巡",op:"=",n:2}
 *               = 两个旗舰的舰种都是战巡
 *     - "舰队": 对两队合并计数（舰灵数/均速/索敌也是两队合并值）
 *   kind:  "舰种" | "阵营" | "舰灵数" | "均速" | "索敌"
 *   key:   舰种(驱逐/轻巡/重巡/战列/战巡/航母/轻母/装母/…)、阵营(纳榭尔/…)，或 null
 *
 *   G 点的三条分支按「两个旗舰里战巡的数量」切成 =2 / =1 / =0：
 *   面板原文是「旗舰为 战巡=2」/「旗舰为 战巡=1」/「旗舰不为 战巡」，
 *   第三条就是数量 = 0，与电影大作战 E 点「旗舰不为 战列」同一口径（写成 op:"<", n:1）。
 *   本图没有双谓词分支（每条岔口只有一条谓词）。
 *
 * 掉落稀有度横条颜色: 金 > 紫 > 蓝 > 绿（头像顶端横条），右上角绿色斜标 = 掉落UP。
 *   本图两个 BOSS 各只有 1 个金色掉落且都带 UP；普通战斗点的头像掉落按仓库既有惯例不录。
 */

window.FX_MAPS = window.FX_MAPS || [];
window.FX_MAPS.push({
  id: "yueguangxiaodetonghua-dex",
  event: "月光下的童话",
  difficulty: "地狱EX",
  levelRequirement: 35,
  screen: { w: 2316, h: 1080 },
  start: "START",

  nodes: {
    // 起始点。面板原文: 可是这儿什么都没有～ (ノ>ω<)ノ
    // 图标是地图上方的蓝色 pin（叠在上面的剧情 / 经验UP 之类标记属于 HUD，不是节点本身）
    START: {
      label: "起点", type: "start", icon: "pin", x: 699, y: 300,
      next: [
        { to: "A", prob: "中", raw: "舰灵数量>6", cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: ">", n: 6 } ] },
        { to: "B", prob: "中", raw: "舰灵数量≤6", cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: "≤", n: 6 } ] }
      ]
    },

    A: {
      label: "A", type: "battle", icon: "hex", x: 958, y: 267, lv: 55,
      next: [
        { to: "C", prob: "中", raw: "舰队中<纳榭尔>数量<2", cond: [ { scope: "舰队", kind: "阵营", key: "纳榭尔", op: "<", n: 2 } ] },
        { to: "D", prob: "中", raw: "舰队中<纳榭尔>数量≥2", cond: [ { scope: "舰队", kind: "阵营", key: "纳榭尔", op: "≥", n: 2 } ] }
      ]
    },

    B: {
      label: "B", type: "battle", icon: "hex", x: 950, y: 431, lv: 55,
      next: [ { to: "D", prob: "大", raw: "无条件", cond: [] } ]
    },

    C: {
      label: "C", type: "battle", icon: "hex", x: 1241, y: 258, lv: 55,
      next: [ { to: "E", prob: "大", raw: "无条件", cond: [] } ]
    },

    D: {
      label: "D", type: "battle", icon: "hex", x: 1114, y: 430, lv: 55,
      next: [ { to: "F", prob: "大", raw: "无条件", cond: [] } ]
    },

    E: {
      label: "E", type: "battle", icon: "hex", x: 1461, y: 336, lv: 55,
      next: [ { to: "G", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 补给点，但效果不是返油：面板上只有一行红字「弹药-2」，地图图标是**金色子弹**
    // （油点是绿色油罐、回血点是绿色爱心，三类在游戏里都叫「补给点」）。
    // effect.kind='ammo' ⇒ graph.supplyKind() 返回 'ammo'，于是：
    //   - 不进 oilPoints，不参与「返上一战油耗的一半」；
    //   - 进 ammoPoints，按 effect.n=2 扣「该点前一个战斗节点（= D）的出战队伍」2 发弹药
    //     （= 那一队少两次作战次数）；扣在哪一队由 oil.js 的穷举按「净油耗最小」自己定。
    F: {
      label: "F", type: "supply", icon: "bullet", x: 1296, y: 442,
      effect: { kind: "ammo", n: 2, raw: "弹药-2" },
      next: [ { to: "G", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 三条分支按「两个旗舰里战巡的数量」切成 =2 / =1 / =0，合起来正好覆盖全部情况
    G: {
      label: "G", type: "battle", icon: "hex", x: 1407, y: 559, lv: 55,
      next: [
        { to: "H", prob: "中", raw: "旗舰为 战巡=2", cond: [ { scope: "旗舰", kind: "舰种", key: "战巡", op: "=", n: 2 } ] },
        { to: "J", prob: "中", raw: "旗舰为 战巡=1", cond: [ { scope: "旗舰", kind: "舰种", key: "战巡", op: "=", n: 1 } ] },
        { to: "N", prob: "中", raw: "旗舰不为 战巡", cond: [ { scope: "旗舰", kind: "舰种", key: "战巡", op: "<", n: 1 } ] }
      ]
    },

    H: {
      label: "H", type: "battle", icon: "hex", x: 1130, y: 631, lv: 55,
      next: [ { to: "I", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 按两队合并的均速值 32 分流（均速是实数维度，阈值这里是整数 32）
    I: {
      label: "I", type: "battle", icon: "hex", x: 899, y: 650, lv: 55,
      next: [
        { to: "M", prob: "中", raw: "舰队均速值≥32", cond: [ { scope: "舰队", kind: "均速", key: null, op: "≥", n: 32 } ] },
        { to: "Q", prob: "中", raw: "舰队均速值<32",  cond: [ { scope: "舰队", kind: "均速", key: null, op: "<", n: 32 } ] }
      ]
    },

    // 补给点: 回血（面板原文「可回复血量」，绿色爱心），不进油耗 / 弹药模型。
    // 两条分支按重巡数量切分: =1 / <1（<1 就是 0，两者合起来正好覆盖）
    J: {
      label: "J", type: "supply", icon: "heart", x: 1289, y: 754,
      effect: { kind: "heal", raw: "可回复血量" },
      next: [
        { to: "K", prob: "中", raw: "舰队中 重巡 数量=1", cond: [ { scope: "舰队", kind: "舰种", key: "重巡", op: "=", n: 1 } ] },
        { to: "P", prob: "中", raw: "舰队中 重巡 数量<1", cond: [ { scope: "舰队", kind: "舰种", key: "重巡", op: "<", n: 1 } ] }
      ]
    },

    K: {
      label: "K", type: "battle", icon: "hex", x: 1069, y: 826, lv: 55,
      next: [ { to: "L", prob: "大", raw: "无条件", cond: [] } ]
    },

    L: {
      label: "L", type: "battle", icon: "hex", x: 877, y: 869, lv: 55,
      next: [ { to: "M", prob: "大", raw: "无条件", cond: [] } ]
    },

    M: {
      label: "M", type: "battle", icon: "hex", x: 706, y: 704, lv: 55,
      next: [ { to: "R", prob: "大", raw: "无条件", cond: [] } ]
    },

    N: {
      label: "N", type: "battle", icon: "hex", x: 1547, y: 655, lv: 55,
      next: [ { to: "O", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 终点（补给点）。面板上只有「可取得50%燃料」一行，没有任何后续节点行。
    O: {
      label: "O", type: "supply", icon: "can", x: 1610, y: 805,
      effect: { kind: "fuel", percent: 50, basis: "上一战斗节点的出战队伍油耗" },
      terminal: true,
      next: []
    },

    // 终点（普通战斗点，没有出边）。面板是终点版式: 大卡片（LV.55、装甲类型 轻甲）+ 掉落列表 + 敌人列表。
    // 首通券 160。大卡片上的装甲是第一个敌人的装甲，不是 BOSS 装甲，故不写 armor 字段。
    P: {
      label: "P", type: "battle", icon: "hex", x: 1233, y: 905, lv: 55,
      terminal: true,
      next: []
    },

    Q: {
      label: "Q", type: "battle", icon: "hex", x: 759, y: 537, lv: 65,
      next: [ { to: "S", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 终点 BOSS。大卡片 LV.65、装甲类型 重甲；敌人列表里只有 1 个带红色 BOSS 横幅的敌人
    // （装母×1，盾牌红 = 重甲）。首通券 180（采集时已领取）。
    R: {
      label: "R", type: "boss", icon: "skull", x: 548, y: 697, lv: 65,
      bosses: [ { type: "装母", count: 1, armor: "重甲" } ],
      token: "活动代币（限时活动版）：掉落列表第0槽是首通券，只发一次且逐点不同（普通战斗点 80、终点战斗点 P 160、BOSS 180；已领取的点卡片上标「已领取」）；可重复获得的那张在掉落列表靠后位置（滑到不能再滑一般能看到）",
      goldDrops: [ { name: "敦刻尔克", faction: "纳榭尔", shipType: "战巡", shipClass: "敦刻尔克级", up: true } ],
      otherDropsGold: [], polluted: false,
      next: []
    },

    // 终点 BOSS。编成与 R 相同（游戏里这两个点复用了同一套 BOSS 编成）：大卡片 LV.65、装甲 重甲；
    // 敌人列表里只有 1 个带红色 BOSS 横幅的敌人（装母×1，盾牌红）。首通券 180（采集时未领取）。
    S: {
      label: "S", type: "boss", icon: "skull", x: 604, y: 424, lv: 65,
      bosses: [ { type: "装母", count: 1, armor: "重甲" } ],
      token: "活动代币（限时活动版）：掉落列表第0槽是首通券，只发一次且逐点不同（普通战斗点 80、终点战斗点 P 160、BOSS 180；已领取的点卡片上标「已领取」）；可重复获得的那张在掉落列表靠后位置（滑到不能再滑一般能看到）",
      goldDrops: [ { name: "希佩尔海军上将", faction: "奥鲁加", shipType: "重巡", shipClass: "希佩尔海军上将级", up: true } ],
      otherDropsGold: [], polluted: false,
      next: []
    }
  },

  /* 已知空缺 / 待确认:
   *  1. 本文件只录「地狱EX」。同一活动在游戏里还有 普通 / 困难 / 地狱 三档（地图界面左侧档位页签），
   *     图结构未采集，不要拿这份数据的节点字母去套其它难度。
   *  2. 首通券（掉落列表第 0 槽）逐点不同，已逐点读:
   *     普通战斗点 80（A / B / C / D / E / G / H / I / K / L / M / N / Q）、
   *     终点战斗点 P 160、BOSS R / S 180。采集时已领取的点（卡片上标「已领取」）:
   *     B / D / G / H / I / M / R（正好是已打过的首通路线 START->B->D->F->G->H->I->M->R 上的战斗点）。
   *     可重复获得的那张代币卡没有逐点滑到底读，一轮收益页面仍按 app/oil.js 的 TOKEN_REWARD
   *     （普通战斗点 40 / BOSS 90）估算；实测有出入改那一处。
   *  3. 普通战斗点只记了 敌人等级（与既有四张图一致，编成不逐个录入）:
   *     LV.55 = A / B / C / D / E / G / H / I / K / L / M / N / P；LV.65 = Q（Q 本身是普通战斗点，但等级已到 65）。
   *     「敌人等级」同一行还有 建议索敌 / 建议制空，读到:
   *     建议索敌 全为 169；建议制空 A 150 / B 134 / C 0 / D 134 / E 64 / G 134 / H 574 /
   *     I 150 / K 0 / L 288 / M 134 / N 373 / P 249 / Q 150；两个 BOSS R / S 是 索敌 189 / 制空 156。
   *  4. P 是普通战斗点终点，面板是「大卡片 + 掉落列表 + 敌人列表」的终点版式，卡片显示 装甲类型 轻甲
   *     （那是第一个敌人的装甲，不是 BOSS 装甲，所以不写 armor / bosses 字段）。
   *  5. O（补给点终点）与 P（普通战斗点终点）都写了 terminal: true —— 面板上确实没有后续节点行，
   *     不是漏采；validate_map 靠这个标记把它们和"真的漏了出边"区分开。
   *  6. 地图上的金色「S」气泡与白色气泡是右下角「离线委托」的路线标志，属于 HUD 覆盖层而不是节点，
   *     采集时一律不录。节点图标颜色会骗人（未通过的 BOSS 是白色骷髅、已通过是红色骷髅），
   *     类型一律以点开后的面板标题为准。
   *  7. 采集设备是 2316x1080 横屏手机（与「电影大作战」同尺寸），节点坐标是截图原图像素；
   *     换设备截图要同比例才能识别。
   *  8. 首次通关前游戏地图只显示一条固定路线（玩家确认），实测走的是
   *     START->B->D->F->G->H->I->M->R（7 场战斗 + F 弹药-2）。当时两队旗舰是轻巡 / 驱逐，
   *     并不满足 G->H 的「旗舰为 战巡=2」，却仍按这条路线通过了 —— 首通路线是否不看带路条件、
   *     以及「旗舰」在这张图里的计数口径，**待二次出击复测**。本文件的 next/cond 一律照面板原文记录。
   */
});