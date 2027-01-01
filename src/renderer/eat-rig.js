/* 骨骼剪纸（进食·挑面循环）时间线。
 * 数据由 scripts/process-eat-rig.js 生成到 eat-rig-data.js（配置在 scripts/eat-rig-outfits.json）：
 *   base    = 关键帧 K，但手臂/面条的洞区用「右臂放下」底图 R 的像素补上
 *   arm     = 右手 + 筷子（绕腕部枢轴 rotate，负角 = 逆时针抬起筷尖）
 *   noodles = 垂下的面条束（锚点粘在筷子上：与手臂同转同移，再叠加绕锚点 scaleY 拉长 + 小幅摆动）
 * 静止（R=0）时三张图层恒等叠放 = 关键帧 K 本身；动作只从 K 往上抬，露出的都是补洞区。
 * 一周期 = CYCLE ms（与 .pet-breathe 的 eatChew 2.6s 对齐）：歇 → 挑起 → 再顶 → 抖着保持 → 回落 → 回弹收势。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./eat-rig-data.js').EAT_RIGS);
  else root.AkaiEatRig = factory(root.AkaiEatRigData.EAT_RIGS);
})(typeof self !== 'undefined' ? self : this, function (EAT_RIGS) {
  'use strict';

  // EAT_RIGS['outfit|mood'] = { canvas:{w,h}, cssW, cycleMs, arm:{pivot,liftDeg}, noodles:{anchor,stretch,swayDeg}, parts:{base,arm,noodles} }
  // 坐标均为画布像素（560 空间）；pose 里的平移量也是画布像素，渲染层按 cssW/canvas.w 缩放。
  const CYCLE = 2600;
  const T_REST = 160;      // 起手前歇一拍
  const T_LIFT = 720;      // 挑起到位
  const T_PULL = 1060;     // 再往上顶
  const T_HOLD_END = 1700; // 抖着保持到
  const T_FALL_END = 2080; // 重力回落归零
  const T_SETTLE = 2520;   // 回弹收势
  const R_LIFT = 1;
  const R_PULL = 1.1;
  const HOLD_AMP = 0.012;
  const HOLD_DECAY = 0.008;
  const BOUNCE_AMP = 0.085;
  const BOB = 1.3;         // 整体随发力上浮（画布 px）
  const SWAY_PERIOD = 470;

  const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
  function easeOutQuad(u) { u = clamp01(u); return 1 - (1 - u) * (1 - u); }
  function easeOutCubic(u) { u = clamp01(u); return 1 - (1 - u) * (1 - u) * (1 - u); }

  function holdR(t) {
    return R_PULL + HOLD_AMP * Math.sin((2 * Math.PI * (t - T_PULL)) / 340) - HOLD_DECAY * ((t - T_PULL) / (T_HOLD_END - T_PULL));
  }
  const R_FALL0 = holdR(T_HOLD_END);

  // 发力包络 R：0 = 关键帧静止姿态，峰值 ~1.08
  function effort(t) {
    if (t < T_REST) return 0;
    if (t < T_LIFT) return R_LIFT * easeOutCubic((t - T_REST) / (T_LIFT - T_REST));
    if (t < T_PULL) return R_LIFT + (R_PULL - R_LIFT) * easeOutQuad((t - T_LIFT) / (T_PULL - T_LIFT));
    if (t < T_HOLD_END) return holdR(t);
    if (t < T_FALL_END) {
      const u = (t - T_HOLD_END) / (T_FALL_END - T_HOLD_END);
      return R_FALL0 * (1 - u * u);
    }
    if (t < T_SETTLE) {
      const u = (t - T_FALL_END) / (T_SETTLE - T_FALL_END);
      return BOUNCE_AMP * Math.sin(Math.PI * u) * (1 - u);
    }
    return 0;
  }

  // 摆动包络：随 R 起来（R≥0.85 满幅），回落归零；落地后从零起一段慢慢衰减的余振，周期末尾收零
  function swayEnv(t, R) {
    if (t < T_REST) return 0;
    if (t < T_FALL_END) return clamp01(R / 0.85);
    return 0.55 * clamp01((t - T_FALL_END) / 140) * Math.exp(-(t - T_FALL_END) / 300) * clamp01((CYCLE - t) / 220);
  }

  function eatPose(tMs, rigKey) {
    const cfg = EAT_RIGS[rigKey] || EAT_RIGS[Object.keys(EAT_RIGS)[0]];
    const t = ((Number(tMs) || 0) % CYCLE + CYCLE) % CYCLE;
    const R = effort(t);
    const armDeg = -cfg.arm.liftDeg * R;

    // 面条锚点粘在筷子上：平移量 = 锚点随手臂绕枢轴旋转后的位移；
    // 旋转角 = armDeg + 摆动，使 noodles 与 arm 在 sway=0、scaleY=1 时是同一个刚体变换（筷尖与面卷零滑移）
    const th = (armDeg * Math.PI) / 180;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const vx = cfg.noodles.anchor.x - cfg.arm.pivot.x;
    const vy = cfg.noodles.anchor.y - cfg.arm.pivot.y;
    const noodleDx = vx * c - vy * s - vx;
    const noodleDy = vx * s + vy * c - vy;

    const sEnv = swayEnv(t, R);
    const noodleDeg = armDeg + cfg.noodles.swayDeg * sEnv * Math.sin((2 * Math.PI * (t - T_REST)) / SWAY_PERIOD + 0.9);

    return {
      effort: R,
      armDeg,
      noodleDx,
      noodleDy,
      noodleDeg,
      noodleScaleY: 1 + cfg.noodles.stretch * R,
      bobY: -BOB * R,
    };
  }

  return { EAT_RIGS, CYCLE, eatPose };
});
