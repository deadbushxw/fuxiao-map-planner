/* 拂晓：胜利之刻 —— 活动地图数据
 * 地图: 花火之夜 / 地狱EX
 * 版本形态: 限时活动（2026-12-17 闪回）—— 有活动代币「枫叶」与金色掉落 UP；
 *          地图数据按仓库约定记「限时活动」版本，页面上的「限时活动 / 档案」开关负责切换。
 * 数据来源: 手机（USB adb）游戏内逐节点点击读取（点节点 -> 面板标题 / 下一节点行 / 掉落 / 敌人），
 *          采集于 2026-12-17。地图界面读到「等级需求 Lv.35」「剩余时间 7天」，当前选中「地狱EX」。
 *          采集设备是 2316x1080 横屏，节点坐标是截图原图像素（页面画图和拖截图识别都按 screen 缩放）。
 *
 * 图结构性质（已校验）:
 *   - 有向无环图，18 个节点（START + A~Q）、21 条边、6 条路线
 *   - 起点 START 向下一条边到 A；A->B->C->D 为共同主干
 *   - 岔口 5 处：D、F、G、L、P；终点 2 个：N（右上红骷髅）、Q（风车中心红骷髅）
 *   - D->E/F 按两队合并的舰灵数量（<5 / ≥5）分流
 *   - F->H/J 按两队合并的 <列加杜> 数量（<2 / ≥2）分流
 *   - G->I/K 按舰队索敌值（≥550 / <550）分流
 *   - L->M/N 按两个旗舰里的战列数量（<2 / =2）分流
 *   - P->N/Q 按两个旗舰里的重巡数量（=2 / <2）分流
 *   - 补给点 2 个：L 是绿色爱心回血点（「可回复血量」），P 是绿色油罐油点（「可取得50%燃料」）；
 *     本图没有弹药点。L、P 本身也有出边，补给后继续分流。
 *
 * BOSS 记录:
 *   - Q：面板「战斗点(BOSS)」，大卡片 LV.60 / 装甲类型 中甲。敌人列表里两个带红色 BOSS
 *     横幅的条目都是 航母×1，盾牌金 = 中甲（另有 轻母×8、战巡×2、战列×1 是普通护卫）。
 *     金色掉落只有第 1 个舰灵头像（波拉，列加杜 / 重巡 / 扎拉级），带掉落UP。
 *   - N：面板同样是「战斗点(BOSS)」、红骷髅；大卡片 LV.60 / 装甲类型 轻甲。但敌人列表五项
 *     都没有红色 BOSS 横幅，按「只数带红标条目」bosses 应为空。这里保留 type=boss（标题/红骷髅/
 *     强队约束），bosses: [] 不虚报 BOSS 数量，装甲用旧版 armor 字段记大卡片原文「轻甲」，
 *     bossesFromCard: true 标明来源。详见文末已知空缺。
 *     金色掉落只有第 1 个舰灵头像（厌战，洛蒙瑞亚 / 战列 / 伊丽莎白女王级），带掉落UP。
 *
 * 掉落稀有度: 按头像顶端横条颜色（金 > 紫 > 蓝 > 绿），不是按发色判断。
 *   Q / N 各只有 1 个金条；已逐个头像核对，无第二个金条。
 */

window.FX_MAPS = window.FX_MAPS || [];
window.FX_MAPS.push({
  id: "huohuozhiye-dex",
  event: "花火之夜",
  difficulty: "地狱EX",
  levelRequirement: 35,
  screen: { w: 2316, h: 1080 },
  start: "START",

  nodes: {
    // 起点：最下方的青色定位 pin。面板原文「起始点 · 可是这儿什么都没有～」，下一节点 A 无条件。
    START: {
      label: "起点", type: "start", icon: "pin", x: 1264, y: 1011,
      next: [ { to: "A", prob: "大", raw: "无条件", cond: [] } ]
    },

    // A->B->C->D 是共同主干，四段都无条件、概率大；四个图标在屏幕下方同一竖列。
    A: {
      label: "A", type: "battle", icon: "hex", x: 1264, y: 920, lv: 60,
      next: [ { to: "B", prob: "大", raw: "无条件", cond: [] } ]
    },

    B: {
      label: "B", type: "battle", icon: "hex", x: 1264, y: 831, lv: 60,
      next: [ { to: "C", prob: "大", raw: "无条件", cond: [] } ]
    },

    C: {
      label: "C", type: "battle", icon: "hex", x: 1264, y: 741, lv: 60,
      next: [ { to: "D", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 主干末端第一个岔口：两队合并舰灵数 <5 走 E，≥5 走 F。
    D: {
      label: "D", type: "battle", icon: "hex", x: 1264, y: 648, lv: 60,
      next: [
        { to: "E", prob: "中", raw: "舰灵数量<5",  cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: "<", n: 5 } ] },
        { to: "F", prob: "中", raw: "舰灵数量≥5", cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: "≥", n: 5 } ] }
      ]
    },

    E: {
      label: "E", type: "battle", icon: "hex", x: 749, y: 676, lv: 60,
      next: [ { to: "G", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 右下岔口：舰队（两队合并）里 <列加杜> 的数量 <2 / ≥2。
    F: {
      label: "F", type: "battle", icon: "hex", x: 1460, y: 499, lv: 60,
      next: [
        { to: "H", prob: "中", raw: "舰队中<列加杜>数量<2",  cond: [ { scope: "舰队", kind: "阵营", key: "列加杜", op: "<", n: 2 } ] },
        { to: "J", prob: "中", raw: "舰队中<列加杜>数量≥2", cond: [ { scope: "舰队", kind: "阵营", key: "列加杜", op: "≥", n: 2 } ] }
      ]
    },

    // 左下岔口：舰队索敌值 ≥550 去中心，<550 去左上油点支路。
    G: {
      label: "G", type: "battle", icon: "hex", x: 910, y: 591, lv: 60,
      next: [
        { to: "I", prob: "中", raw: "舰队索敌值≥550", cond: [ { scope: "舰队", kind: "索敌", key: null, op: "≥", n: 550 } ] },
        { to: "K", prob: "中", raw: "舰队索敌值<550", cond: [ { scope: "舰队", kind: "索敌", key: null, op: "<", n: 550 } ] }
      ]
    },

    H: {
      label: "H", type: "battle", icon: "hex", x: 1696, y: 664, lv: 60,
      next: [ { to: "L", prob: "大", raw: "无条件", cond: [] } ]
    },

    I: {
      label: "I", type: "battle", icon: "hex", x: 1131, y: 485, lv: 60,
      next: [ { to: "Q", prob: "大", raw: "无条件", cond: [] } ]
    },

    J: {
      label: "J", type: "battle", icon: "hex", x: 1366, y: 450, lv: 60,
      next: [ { to: "Q", prob: "大", raw: "无条件", cond: [] } ]
    },

    // K 在「等级需求」半透明面板后，两半轮廓仍可见；中心约 (769, 160)。
    K: {
      label: "K", type: "battle", icon: "hex", x: 769, y: 160, lv: 60,
      next: [ { to: "O", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 补给点：绿色爱心，回血；不进油耗 / 弹药模型。补给后按两个旗舰里的战列数量分流。
    L: {
      label: "L", type: "supply", icon: "heart", x: 1604, y: 218,
      effect: { kind: "heal", raw: "可回复血量" },
      next: [
        { to: "M", prob: "中", raw: "旗舰为 战列<2", cond: [ { scope: "旗舰", kind: "舰种", key: "战列", op: "<", n: 2 } ] },
        { to: "N", prob: "中", raw: "旗舰为 战列=2", cond: [ { scope: "旗舰", kind: "舰种", key: "战列", op: "=", n: 2 } ] }
      ]
    },

    M: {
      label: "M", type: "battle", icon: "hex", x: 1429, y: 274, lv: 60,
      next: [ { to: "Q", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 终点 BOSS N：战斗点(BOSS) 面板、红骷髅，但五格敌人都没有红色 BOSS 横幅 → bosses 留空，
    // 只按大卡片装甲类型记 armor。详见文末「N 点的 BOSS 标记」。
    N: {
      label: "N", type: "boss", icon: "skull", x: 1750, y: 146, lv: 60,
      armor: "轻甲", bosses: [], bossesFromCard: true,
      token: "活动代币「枫叶」（限时活动版）：首通卡只发一次，采集时已领取；N 点首通槽读数为 80（虽然面板标题是战斗点(BOSS)，它不是 180 的中心 BOSS Q）。可重复获得的一轮代币未逐点滑到底读，页面按 TOKEN_REWARD 估算。",
      goldDrops: [ { name: "厌战", faction: "洛蒙瑞亚", shipType: "战列", shipClass: "伊丽莎白女王级", up: true } ],
      otherDropsGold: [], polluted: false,
      next: []
    },

    // O 在「等级需求」半透明面板后（右侧，标签 O 在上方）；中心约 (907, 221)。
    O: {
      label: "O", type: "battle", icon: "hex", x: 907, y: 221, lv: 60,
      next: [ { to: "P", prob: "大", raw: "无条件", cond: [] } ]
    },

    // 补给点：绿色油罐，返还上一场出战队伍的一半油；补给后按两个旗舰里的重巡数量分流。
    P: {
      label: "P", type: "supply", icon: "can", x: 1042, y: 276,
      effect: { kind: "fuel", percent: 50, basis: "上一战斗节点的出战队伍油耗" },
      next: [
        { to: "N", prob: "中", raw: "旗舰为 重巡=2", cond: [ { scope: "旗舰", kind: "舰种", key: "重巡", op: "=", n: 2 } ] },
        { to: "Q", prob: "中", raw: "旗舰为 重巡<2", cond: [ { scope: "旗舰", kind: "舰种", key: "重巡", op: "<", n: 2 } ] }
      ]
    },

    // 终点 BOSS Q：大卡片 中甲 LV.60。两个带红色 BOSS 横幅的敌人都是 航母×1，金盾。
    Q: {
      label: "Q", type: "boss", icon: "skull", x: 1259, y: 359, lv: 60,
      bosses: [ { type: "航母", count: 1, armor: "中甲" }, { type: "航母", count: 1, armor: "中甲" } ],
      token: "活动代币「枫叶」（限时活动版）：首通卡只发一次，采集时已领取；Q 点首通槽读数为 180，普通战斗点与 N 点为 80。可重复获得的一轮代币未逐点滑到底读，页面按 TOKEN_REWARD（普通战斗点 40 / BOSS 90）估算。",
      goldDrops: [ { name: "波拉", faction: "列加杜", shipType: "重巡", shipClass: "扎拉级", up: true } ],
      otherDropsGold: [], polluted: false,
      next: []
    }
  },

  /* 已知空缺 / 待确认:
   *  1. 只录「地狱EX」。同一活动的普通 / 困难 / 地狱三档图结构未采，不要把节点字母套用到其它难度。
   *  2. N 点的 BOSS 标记（游戏面板特殊情况）:
   *     - 地图图标是红骷髅，点开标题是「战斗点(BOSS)」，所以节点类型保留 boss（强队约束照旧）；
   *     - 但五格敌人都没有红色 BOSS 横幅（对比 Q 的前两格清楚带 BOSS）。按仓库「只数带红标条目」
   *       的口径，bosses 留空，不把普通护卫写成 BOSS；bossTotal(N)=0；
   *     - 面板明确显示「装甲类型: 轻甲」，大卡片头像与敌人列表首格同为轻巡（首格 轻巡×8）。
   *       为不丢装甲信息，用 graph.armorList 兼容的旧版 armor 字段记大卡片装甲「轻甲」，
   *       并加 bossesFromCard: true 标明它不是来自红标敌人。validate_map 仅对此显式标记允许
   *       bosses: []，其余 boss 点仍必须写非空 bosses。
   *     - 游戏里这种「标题是 BOSS、却没有带标 BOSS 敌人」是否只是漏绘横幅、还是 N 点本就不同，
   *       待复测。首通槽读数 N=80、Q=180（N 更像普通奖励档）。不要直接把 N 降为普通战斗点：
   *       面板标题、红骷髅与组队约束都指向 BOSS 点；也不要为了通过校验把普通护卫虚报成 BOSS。
   *  3. 普通战斗点只记了敌人等级 LV.60（所有 A~D / E~G / H~K / M / O）与面板概率，不逐个录护卫编成。
   *     Q 的普通护卫为 轻母×8（轻甲）、战巡×2（中甲）、战列×1（重甲）；N 的五格依次为
   *     轻巡×8（轻甲）、驱逐×6（轻甲）、战巡×4（中甲）、重巡×3（中甲）、雷巡×3（轻甲）。
   *  4. 首通卡：Q=180（已领取）；N 虽然也是 BOSS 标题却只读到 80（已领取）；其余普通战斗点读到 80。
   *     可重复获得的一轮代币卡没有逐点滑到底读，页面按 app/oil.js 的 TOKEN_REWARD
   *     （普通战斗点 40 / BOSS 90）估算；N 的普通点首通数是否另有规则未查。
   *  5. 金色掉落：Q=波拉（列加杜 / 重巡 / 扎拉级），N=厌战（洛蒙瑞亚 / 战列 / 伊丽莎白女王级），
   *     都是各自唯一金条且带掉落UP。Q 面板有三个不同装甲的舰灵（含普通护卫），不是三个 BOSS；
   *     只把带红色 BOSS 横幅的两个中甲航母记为 BOSS。
   *  6. K / O 被「等级需求」半透明面板压住，坐标按可见轮廓中心估算；点开面板已逐项复核。
   *     当前截图里两点的图标环被压暗，颜色落在灰白判据里，拖截图自动识别会把已通过的它们报成
   *     「未通过」（实测，其余 15 个可判节点均正确）；需在自动识别给出的通过清单里手动点掉 K / O。
   */
});
