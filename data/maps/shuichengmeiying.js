/* 拂晓：胜利之刻 —— 活动地图数据
 * 地图: 水城魅影 / 地狱EX
 * 版本形态: 限时活动（采集时活动页显示「水城魅影」，选中「地狱EX」，等级需求 Lv.35、剩余时间 21天）
 * 数据来源: 手机（USB adb）游戏内逐节点点击读取（点节点 -> 面板标题 / 下一节点行 / 掉落 / 敌人），
 *          采集于 2026-12-24。节点坐标是 2316x1080 横屏手机截图原图像素（页面画图与拖截图识别按 screen 缩放）。
 *
 * 图结构性质（已校验）:
 *   - 20 个节点（START + A~S）、30 条有向边、30 条简单路线；终点只有 R、S 两个 BOSS
 *   - START 按两队合并的航母数分流：≥1 去 A，没有航母去 B
 *   - A / E / I 按两队合并的舰灵总数分流：A→C(=11) / E(<11)，E→G(≥10) / I(<10)，I→K(≥9) / M(<9)
 *   - B / F / J 按两队合并的均速值分流：B→D(<34) / F(≥34)，F→H(<35) / J(≥35)，J→L(<36) / N(≥36)
 *   - C / D 是一对条件互斥的反向边：C→D(无列加杜) / G(有列加杜)，D→C(有列加杜) / H(无列加杜)。
 *     同一支舰队在 C、D 间的条件相反，不会来回横跳；graph 枚举简单路线、validate_map 检查条件互斥
 *   - O 按舰队索敌值分流：O→Q(≥600) / R(<600)
 *   - P 按「轻巡、雷巡」两种舰种的合计数量分流：P→Q(≥2) / S(<2)
 *   - Q 按两个旗舰里列加杜籍数量分流：Q→R(=2) / S(<2)
 *   - 补给点 2 个：G 是绿色爱心回血点（「可回复血量」），Q 是绿色油罐油点（「可取得50%燃料」）；
 *     G 之后无条件去 K；Q 之后按旗舰阵营分流去 R / S。本图没有弹药点，也没有普通战斗/补给终点。
 *
 * BOSS 记录:
 *   - R：面板「战斗点(BOSS)」，LV.65 / 重甲；敌人列表只有 1 个带红色 BOSS 横幅的「航战×1」，红盾 = 重甲。
 *     金色掉落是第 1 个舰灵头像 天鹰（列加杜 / 航母 / 天鹰级 / 掉落UP），其余 5 格为紫/青条。
 *   - S：面板「战斗点(BOSS)」，LV.65 / 重甲；敌人列表只有 1 个带红色 BOSS 横幅的「装母×1」，红盾 = 重甲。
 *     金色掉落是第 1 个舰灵头像 朱塞佩·加里波第（列加杜 / 轻巡 / 阿布鲁奇公爵级 / 掉落UP），其余为紫/青条。
 *
 * 掉落稀有度: 按头像顶端横条颜色（金 > 紫 > 蓝 > 绿），不是按发色判断。
 */

window.FX_MAPS = window.FX_MAPS || [];
window.FX_MAPS.push({
  id: "shuichengmeiying-dex",
  event: "水城魅影",
  difficulty: "地狱EX",
  levelRequirement: 35,
  screen: { w: 2316, h: 1080 },
  start: "START",

  nodes: {
    // 起点：屏幕下方中间的青色定位 pin。面板原文「起始点 · 可是这儿什么都没有～」，两队合并航母数分流。
    START: {
      label: "起点", type: "start", icon: "pin", x: 1182, y: 800,
      next: [
        { to: "A", prob: "中", raw: "舰队中 航母 数量≥1", cond: [ { scope: "舰队", kind: "舰种", key: "航母", op: "≥", n: 1 } ] },
        { to: "B", prob: "中", raw: "舰队中没有 航母", cond: [ { scope: "舰队", kind: "舰种", key: "航母", op: "<", n: 1 } ] }
      ]
    },

    // A/E/I 三点都按两队合并的舰灵总数分流；A 的阈值是 =11 / <11。
    A: {
      label: "A", type: "battle", icon: "hex", x: 1038, y: 806, lv: 65,
      next: [
        { to: "C", prob: "中", raw: "舰灵数量=11", cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: "=", n: 11 } ] },
        { to: "E", prob: "中", raw: "舰灵数量<11", cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: "<", n: 11 } ] }
      ]
    },

    // B/F/J 三点都按两队合并的均速值分流；B 的阈值是 <34 / ≥34。
    B: {
      label: "B", type: "battle", icon: "hex", x: 1326, y: 806, lv: 65,
      next: [
        { to: "D", prob: "中", raw: "舰队均速值<34", cond: [ { scope: "舰队", kind: "均速", key: null, op: "<", n: 34 } ] },
        { to: "F", prob: "中", raw: "舰队均速值≥34", cond: [ { scope: "舰队", kind: "均速", key: null, op: "≥", n: 34 } ] }
      ]
    },

    // C / D 是两点间的条件互斥反向边：同一舰队不可能在 C→D 后（无列加杜）又满足 D→C（有列加杜）。
    C: {
      label: "C", type: "battle", icon: "hex", x: 1038, y: 519, lv: 65,
      next: [
        { to: "D", prob: "中", raw: "舰队中没有<列加杜>", cond: [ { scope: "舰队", kind: "阵营", key: "列加杜", op: "<", n: 1 } ] },
        { to: "G", prob: "中", raw: "舰队中<列加杜>数量≥1", cond: [ { scope: "舰队", kind: "阵营", key: "列加杜", op: "≥", n: 1 } ] }
      ]
    },

    D: {
      label: "D", type: "battle", icon: "hex", x: 1326, y: 519, lv: 65,
      next: [
        { to: "C", prob: "中", raw: "舰队中<列加杜>数量≥1", cond: [ { scope: "舰队", kind: "阵营", key: "列加杜", op: "≥", n: 1 } ] },
        { to: "H", prob: "中", raw: "舰队中没有<列加杜>", cond: [ { scope: "舰队", kind: "阵营", key: "列加杜", op: "<", n: 1 } ] }
      ]
    },

    // E 的阈值是舰灵数量 ≥10 去 G（回血点），<10 去 I。
    E: {
      label: "E", type: "battle", icon: "hex", x: 894, y: 806, lv: 65,
      next: [
        { to: "G", prob: "中", raw: "舰灵数量≥10", cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: "≥", n: 10 } ] },
        { to: "I", prob: "中", raw: "舰灵数量<10", cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: "<", n: 10 } ] }
      ]
    },

    // F 的均速阈值是 <35 去 H，≥35 去 J。
    F: {
      label: "F", type: "battle", icon: "hex", x: 1470, y: 806, lv: 65,
      next: [
        { to: "H", prob: "中", raw: "舰队均速值<35", cond: [ { scope: "舰队", kind: "均速", key: null, op: "<", n: 35 } ] },
        { to: "J", prob: "中", raw: "舰队均速值≥35", cond: [ { scope: "舰队", kind: "均速", key: null, op: "≥", n: 35 } ] }
      ]
    },

    // 补给点：绿色爱心，回血；不进油耗 / 弹药模型。补给后无条件去 K。
    G: {
      label: "G", type: "supply", icon: "heart", x: 894, y: 519,
      effect: { kind: "heal", raw: "可回复血量" },
      next: [ { to: "K", prob: "大", raw: "无条件", cond: [] } ]
    },

    H: {
      label: "H", type: "battle", icon: "hex", x: 1470, y: 519, lv: 65,
      next: [ { to: "L", prob: "大", raw: "无条件", cond: [] } ]
    },

    // I 的阈值是舰灵数量 ≥9 去 K，<9 去 M。
    I: {
      label: "I", type: "battle", icon: "hex", x: 750, y: 806, lv: 65,
      next: [
        { to: "K", prob: "中", raw: "舰灵数量≥9", cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: "≥", n: 9 } ] },
        { to: "M", prob: "中", raw: "舰灵数量<9", cond: [ { scope: "舰队", kind: "舰灵数", key: null, op: "<", n: 9 } ] }
      ]
    },

    // J 的均速阈值是 <36 去 L，≥36 去 N。
    J: {
      label: "J", type: "battle", icon: "hex", x: 1614, y: 805, lv: 65,
      next: [
        { to: "L", prob: "中", raw: "舰队均速值<36", cond: [ { scope: "舰队", kind: "均速", key: null, op: "<", n: 36 } ] },
        { to: "N", prob: "中", raw: "舰队均速值≥36", cond: [ { scope: "舰队", kind: "均速", key: null, op: "≥", n: 36 } ] }
      ]
    },

    K: {
      label: "K", type: "battle", icon: "hex", x: 750, y: 519, lv: 65,
      next: [ { to: "O", prob: "大", raw: "无条件", cond: [] } ]
    },

    L: {
      label: "L", type: "battle", icon: "hex", x: 1614, y: 519, lv: 65,
      next: [ { to: "P", prob: "大", raw: "无条件", cond: [] } ]
    },

    M: {
      label: "M", type: "battle", icon: "hex", x: 606, y: 806, lv: 65,
      next: [ { to: "O", prob: "大", raw: "无条件", cond: [] } ]
    },

    N: {
      label: "N", type: "battle", icon: "hex", x: 1757, y: 806, lv: 65,
      next: [ { to: "P", prob: "大", raw: "无条件", cond: [] } ]
    },

    // O 按舰队索敌值分流：≥600 去油点 Q，<600 去终点 BOSS R。
    O: {
      label: "O", type: "battle", icon: "hex", x: 606, y: 518, lv: 65,
      next: [
        { to: "Q", prob: "中", raw: "舰队索敌值≥600", cond: [ { scope: "舰队", kind: "索敌", key: null, op: "≥", n: 600 } ] },
        { to: "R", prob: "中", raw: "舰队索敌值<600", cond: [ { scope: "舰队", kind: "索敌", key: null, op: "<", n: 600 } ] }
      ]
    },

    // P 的「任意包含 轻巡、雷巡」是两类合计：key 用顿号并列，多项之和 ≥2 去 Q，<2 去 S。
    P: {
      label: "P", type: "battle", icon: "hex", x: 1757, y: 518, lv: 65,
      next: [
        { to: "Q", prob: "中", raw: "舰队中任意包含 轻巡、雷巡数量≥2", cond: [ { scope: "舰队", kind: "舰种", key: "轻巡、雷巡", op: "≥", n: 2 } ] },
        { to: "S", prob: "中", raw: "舰队中任意包含 轻巡、雷巡数量<2", cond: [ { scope: "舰队", kind: "舰种", key: "轻巡、雷巡", op: "<", n: 2 } ] }
      ]
    },

    // 补给点：绿色油罐，返还上一场出战队伍的一半油；之后按两个旗舰里的列加杜籍数量去 R 或 S。
    Q: {
      label: "Q", type: "supply", icon: "can", x: 1181, y: 237,
      effect: { kind: "fuel", percent: 50, basis: "上一战斗节点的出战队伍油耗" },
      next: [
        { to: "R", prob: "中", raw: "旗舰为 列加杜=2", cond: [ { scope: "旗舰", kind: "阵营", key: "列加杜", op: "=", n: 2 } ] },
        { to: "S", prob: "中", raw: "旗舰为 列加杜<2", cond: [ { scope: "旗舰", kind: "阵营", key: "列加杜", op: "<", n: 2 } ] }
      ]
    },

    // 终点 BOSS R：LV.65 / 重甲；唯一带红标 BOSS 横幅的敌人是 航战×1（红盾 = 重甲）。
    R: {
      label: "R", type: "boss", icon: "skull", x: 606, y: 307, lv: 65,
      bosses: [ { type: "航战", count: 1, armor: "重甲" } ],
      token: "活动代币（限时活动版）：掉落列表第0槽是首通卡，只发一次；采集时已领取，读到 80。可重复获得的一轮代币未逐点滑到底读，页面按 TOKEN_REWARD（普通战斗点 40 / BOSS 90）估算。",
      goldDrops: [ { name: "天鹰", faction: "列加杜", shipType: "航母", shipClass: "天鹰级", up: true } ],
      otherDropsGold: [], polluted: false,
      next: []
    },

    // 终点 BOSS S：LV.65 / 重甲；唯一带红标 BOSS 横幅的敌人是 装母×1（红盾 = 重甲）。
    S: {
      label: "S", type: "boss", icon: "skull", x: 1758, y: 307, lv: 65,
      bosses: [ { type: "装母", count: 1, armor: "重甲" } ],
      token: "活动代币（限时活动版）：掉落列表第0槽是首通卡，只发一次；采集时已领取，读到 80。可重复获得的一轮代币未逐点滑到底读，页面按 TOKEN_REWARD（普通战斗点 40 / BOSS 90）估算。",
      goldDrops: [ { name: "朱塞佩·加里波第", faction: "列加杜", shipType: "轻巡", shipClass: "阿布鲁奇公爵级", up: true } ],
      otherDropsGold: [], polluted: false,
      next: []
    }
  },

  /* 已知空缺 / 待确认:
   *  1. 只录「地狱EX」。同一活动的普通 / 困难 / 地狱档位图结构不同，未采，不要把这张图的节点字母套到其它难度。
   *  2. C↔D 是条件互斥的反向边：C→D 要求没有列加杜、D→C 要求列加杜≥1，同一支舰队只能走其中一个方向。
   *     graph 按简单路线枚举，validate_map 只对条件合并后必定矛盾的反向边放行；不要删掉任一方向，也不要为了过校验把它改成无条件边。
   *  3. P 的「舰队中任意包含 轻巡、雷巡数量≥2」按两类舰种的合计数量求值（轻巡 1 + 雷巡 1 即达标，不要求每类各 ≥2）。
   *     数据写作 kind=舰种、key="轻巡、雷巡"；conditions.typeKeys 按顿号拆分求和。
   *  4. 普通战斗点只记了敌人等级 LV.65，未逐个录普通护卫编成；面板上的建议索敌 / 制空也未作为节点字段保存。
   *  5. R / S 的面板大卡片都写 重甲，也都只有一个带红色 BOSS 横幅的敌人（R=航战×1、S=装母×1），
   *     没有发现第二个红标条目；这里记 bosses 各一项，不把普通掉落里的其它舰种算成 BOSS。
   *  6. R 的金色掉落是 天鹰（列加杜 / 航母 / 天鹰级 / 掉落UP）；S 的金色掉落是 朱塞佩·加里波第
   *     （列加杜 / 轻巡 / 阿布鲁奇公爵级 / 掉落UP）。两者都已点开头像核对国籍、舰种、舰级；只见到第 1 格金条。
   *  7. 补给点 G / Q 都是非终点：G 回血后无条件去 K；Q 取得 50% 燃料后按旗舰列加杜数量去 R / S。
   *     本图没有弹药点；遇到 Q 时按 app/oil.js 的通用规则返还上一场出战队伍的一半油。
   *  8. 采集时图中全部节点已显示为已通过配色；截图里的半透明「剩余时间 / 等级需求」公告条压住了左上 R 的标签，
   *     但 R 的红色骷髅和点击区域仍可正常打开面板，坐标按骷髅中心记录。
   *  9. 采集时全部战斗/BOSS 的首通卡都显示「已领取」、读数均为 80；可重复代币卡未滑到底读，
   *     页面仍按 app/oil.js 的 TOKEN_REWARD 估算，若实测有出入改那一处。
   */
});
