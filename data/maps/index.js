/* 地图清单。新增一个活动地图时:
 *   1) 把 <活动名>.js 放进 data/maps/
 *   2) 在下面的数组里加一行文件名
 * 每个地图文件通过 window.FX_MAPS.push({...}) 注册自己, 与加载顺序无关。
 */
window.FX_MAP_FILES = [
  "bolanhui.js",
  "pinganye.js",
  "luoxiafengying.js",
  "dianyingdazuozhan.js",
  "yueguangxiaodetonghua.js",
  "huohuozhiye.js",
  "shuichengmeiying.js"
  // "next-event.js",
];
