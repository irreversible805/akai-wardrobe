/* 骨骼剪纸（伸懒腰）时间线。
 * 各套装的部件图 / 枢轴 / 旋转角由 scripts/process-rig.js 生成到 rig-data.js（配置在 scripts/rig-outfits.json）：
 *   base  = 躯干（双臂原件抠除后）  arm-l / arm-r = 整条抬起的袖子（含肩部转轴圆盘）
 * 运行时各部件按原画布坐标叠放；手臂绕肩点旋转（CSS rotate），躯干绕脚底 scaleY，整体绕脚底微晃。
 * 时间线一周期 = CYCLE ms（与主进程 BREAK_STRETCH_MS 对齐）：
 *   0→140ms 淡入 → 上扬回弹(0–620) → 再向上顶(620–1230) → 舒展保持+颤抖(1230–2300)
 *   → 卸力下落并淡出(2300–3060，截在肩部干净范围内) → 归位立绘。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rig-data.js').RIGS);
  else root.AkaiRig = factory(root.AkaiRigData.RIGS);
})(typeof self !== 'undefined' ? self : this, function (RIGS) {
  'use strict';

  // RIGS[id] = { canvas:{w,h}, feetY, armL:{pivot,downDeg}, armR:{...}, parts:{base,armL,armR}, cycleMs }
  // 坐标均为画布像素；downDeg = 手臂垂下时相对关键帧(举起)姿态的旋转角
  // （CSS 正角为屏幕顺时针：左臂经左侧为负，右臂经右侧为正）。
  const CYCLE = 3600;
  const FADE_IN = 140;
  const FADE_OUT_START = 2900;
  const FADE_OUT_END = 3060;

  const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
  function easeOutQuad(u) { u = clamp01(u); return 1 - (1 - u) * (1 - u); }
  function easeInOutQuad(u) { u = clamp01(u); return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u); }
  function easeOutCubic(u) { u = clamp01(u); return 1 - (1 - u) * (1 - u) * (1 - u); }
  function easeOutBack(u) {
    u = clamp01(u);
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
  }

  // raisedness R：1 = 关键帧姿态（双臂举到顶），downDeg 对应 R=0（垂下）
  const R_END = 0.36; // 淡出前落到这个抬起程度（模拟再往下肩部就开始穿帮）
  const HOLD_BASE = 1.06;
  const HOLD_END = HOLD_BASE + 0.012 * Math.sin((2 * Math.PI * 1070) / 360) - 0.006;
  const BS_END = 1.048 + 0.004 * Math.sin((2 * Math.PI * 1070) / 420);

  function stretchPose(tMs, rigId) {
    const cfg = RIGS[rigId] || RIGS['shirt-ivory'];
    const t = ((Number(tMs) || 0) % CYCLE + CYCLE) % CYCLE;

    // 整体不透明度：淡入 → 保持 → 淡出
    let opacity;
    if (t < FADE_IN) opacity = easeOutQuad(t / FADE_IN);
    else opacity = 1 - easeInOutQuad((t - FADE_OUT_START) / (FADE_OUT_END - FADE_OUT_START));

    // 抬起程度 R
    let R;
    if (t < 620) R = 0.88 + 0.12 * easeOutBack(t / 620);
    else if (t < 1230) R = 1 + 0.06 * easeOutCubic((t - 620) / 610);
    else if (t < 2300) R = HOLD_BASE + 0.012 * Math.sin((2 * Math.PI * (t - 1230)) / 360) - 0.006 * ((t - 1230) / 1070);
    else if (t < 3100) {
      const u = (t - 2300) / 800;
      R = HOLD_END + (R_END - HOLD_END) * u * u;
    } else R = R_END;

    // 保持阶段的细微发力颤抖（随下落很快收住）
    const tw = t < 1230 ? 0 : t < 1340 ? (t - 1230) / 110 : t < 2300 ? 1 : t < 2520 ? 1 - (t - 2300) / 220 : 0;
    const trembleL = tw * 0.9 * Math.sin((2 * Math.PI * (t - 1230)) / 300);
    const trembleR = tw * 0.8 * Math.sin((2 * Math.PI * (t - 1230)) / 270 + 1.2);

    // 躯干沿脚底纵向舒展
    let bodyScaleY;
    if (t < 620) bodyScaleY = 1 + 0.028 * easeOutCubic(t / 620);
    else if (t < 1230) bodyScaleY = 1.028 + 0.02 * easeOutCubic((t - 620) / 610);
    else if (t < 2300) bodyScaleY = 1.048 + 0.004 * Math.sin((2 * Math.PI * (t - 1230)) / 420);
    else if (t < 2900) bodyScaleY = BS_END + (1 - BS_END) * easeInOutQuad((t - 2300) / 600);
    else bodyScaleY = 1;

    // 整体绕脚底轻晃（两头收零，淡入淡出时与立绘对位）
    const g = clamp01((t - 140) / 260) * clamp01((2900 - t) / 420);
    const swayDeg = 0.55 * Math.sin((2 * Math.PI * (t - 140)) / 1600) * g;

    return {
      opacity,
      raisedness: R,
      armLDeg: cfg.armL.downDeg * (1 - R) + trembleL,
      armRDeg: cfg.armR.downDeg * (1 - R) + trembleR,
      bodyScaleY,
      swayDeg,
    };
  }

  return { RIGS, CYCLE, stretchPose };
});
