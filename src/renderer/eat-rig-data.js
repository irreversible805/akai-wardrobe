// 由 scripts/process-eat-rig.js 生成，勿手改（配置在 scripts/eat-rig-outfits.json）。
(function (root, factory) {
  const data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.AkaiEatRigData = data;
})(typeof self !== 'undefined' ? self : this, function () {
  return { EAT_RIGS: {
 "shirt-ivory|eatBowl": {
  "canvas": {
   "w": 560,
   "h": 560
  },
  "cssW": 418,
  "cycleMs": 2600,
  "arm": {
   "pivot": {
    "x": 200.97,
    "y": 276.53
   },
   "liftDeg": 8
  },
  "noodles": {
   "anchor": {
    "x": 264.66,
    "y": 261.48
   },
   "stretch": 0.085,
   "swayDeg": 2.4
  },
  "parts": {
   "base": "assets/outfits/eat-rig/shirt-ivory-eatBowl/eat-base.png",
   "arm": "assets/outfits/eat-rig/shirt-ivory-eatBowl/eat-arm.png",
   "noodles": "assets/outfits/eat-rig/shirt-ivory-eatBowl/eat-noodles.png"
  }
 }
} };
});
