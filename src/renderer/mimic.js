// 夜鹭拟态：绝对时间采样，允许编辑器倒拖；未列出的动作完全不碰。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.NH = root.NH || {}; root.NH.Mimic = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 秒，抬颈，前伸，S 弯（设计单位，正向喙），横移，偏头（弧度），压身；可选张嘴。
  // 弯颈与偏头错开到达，形成甩头后的二次回弹；重复姿势是有意的停顿。
  const look = [
    [0,    .14, .10,   0,  0,  .00, 0],
    [.22, -.09, .02, -12, -8,  .14, 1],
    [.44,  1.28, .65, -18, 12,  .10, 0],
    [.57,  1.02, .54,  24,  9, -.30, 0],
    [.75,  1.09, .56,  18,  8, -.23, 0],
    [1.03, 1.09, .56,  18,  8, -.23, 0],
    [1.26, .46, .24, -22,-14,  .34, 0],
    [1.44, .50, .27, -16,-10,  .26, 0],
    [1.78, .50, .27, -16,-10,  .26, 0],
    [2.20, .14, .10,   0,  0,  .00, 0],
  ];
  // 一次惊跳，颈根先刹车，头稍后才停；不循环。
  const alert = [
    [0,    0,    0,   0,  0,  .00, 0],
    [.09, -.16, .02,-12, -8,  .16, 1],
    [.21, 2.80, .15, -8, -5,  .04, 0],
    [.29, 2.32, .21, 12,  6, -.22, 0],
    [.39, 2.54, .14, -5, -2, -.04, 0],
    [.51, 2.46, .14,  0,  0, -.08, 0],
  ];
  // 两次探喙，第二次更高，随后眼巴巴等食。
  const beg = [
    [0,    .38, .20,   6,  0, -.08, 0, .10],
    [.16, -.06, .08, -14, -6,  .08, 1, .02],
    [.32,  1.24, .69, -10, 10, -.14, 0, .68],
    [.43,  1.08, .56,  18,  6, -.32, 0, .42],
    [.60,  .21, .18,  -8, -4,  .06,.7, .02],
    [.76, 1.68, .78, -14, 12, -.20, 0, .82],
    [.88,  1.32, .62,  22,  6, -.40, 0, .50],
    [1.08, 1.39, .59,  14,  4, -.28, 0, .18],
    [1.40, 1.39, .59,  14,  4, -.28, 0, .18],
    [1.80, .38, .20,   6,  0, -.08, 0, .10],
  ];
  // 与身体原有的 1.9 秒鞠躬同步，叩地停留段保留原头位。
  const courtship = [
    [0,     .95, .26,   0,  0,  .12, 0],
    [.14,  2.58, .32, -18, -8, -.06, 0],
    [.30,  2.14, .35,  21,  6, -.22, 0],
    [.54,  2.26, .32,  14,  4, -.14, 0],
    [.76,  1.86, .40, -20, -6,  .04, 0],
    [.92,    .86, .65,  18, 10,  .20, 0],
    [1.064,-.10, .38,   0,  0,  .58, 0],
    [1.52, -.10, .38,   0,  0,  .58, 0],
    [1.74,  .34, .45,  23, 10,  .46, 0],
    [1.90,  .95, .26,   0,  0,  .12, 0],
  ];
  const tilt = [
    [0,    .10, .04,   0,  0,  .00, 0],
    [.18, -.12, .02,  -8, -6, -.08,.8],
    [.38,  .51, .32,  24, 16,  .20, 0],
    [.52,  .41, .29,  18, 11,  .54, 0],
    [.69,  .43, .28,  16, 10,  .44, 0],
    [1.04, .43, .28,  16, 10,  .44, 0],
    [1.29, .23, .11, -18, -8, -.21, 0],
    [1.53, .10, .04,   0,  0,  .00, 0],
  ];

  // 懒腰是缓慢拉开、眯眼停住、卸力，不做警觉式的急刹。
  const stretch = [
    [0,     0,    0,   0,  0,  .00, 0],
    [.16, -.10, .04, -10, -6,  .15,.8],
    [.63, 1.87, .91, -22, 16, -.30, 0],
    [.81, 1.76, .98,  18, 12, -.39, 0],
    [1.03,1.76, .98,  18, 12, -.39, 0],
    [1.37, .04, .12,  -9, -4,  .12,.4],
    [1.51,   0,   0,   0,  0,  .00, 0],
  ];

  function ramp(t, start, end) {
    const x = Math.max(0, Math.min(1, (t - start) / (end - start)));
    return x * x * (3 - 2 * x);
  }

  function apply(p, anim, t, info) {
    t = Math.max(0, t);
    let keys;
    switch (anim) {
      case 'look': keys = look; t %= 2.2; break;
      case 'alert': keys = alert; break;
      case 'beg': keys = beg; t %= 1.8; break;
      case 'courtship': keys = courtship; t %= 1.9; break;
      case 'stretch': keys = stretch; break;
      case 'tilt': keys = tilt; break;
      default: return p;
    }
    let i = 1;
    while (i < keys.length - 1 && t > keys[i][0]) i++;
    const a = keys[i - 1], b = keys[i];
    const u = Math.min(1, (t - a[0]) / (b[0] - a[0]));
    const k = u * u * (3 - 2 * u);
    const sample = j => a[j] + (b[j] - a[j]) * k;
    p.neckLift = sample(1);
    p.neckExtend = sample(2);
    p.neckBend = sample(3);
    p.headDX = sample(4);
    p.headTilt = sample(5);
    const press = sample(6);
    p.squashY *= 1 - .10 * press;
    p.squashX *= 1 + .07 * press;
    p.crouch += .18 * press;
    if (keys === look) {
      // 眼睛抢先扫过两个方向，头再追上，定睛后才眨眼。
      p.lookX = .25 - 1.15 * ramp(t, 0, .10) + 1.9 * ramp(t, .18, .30)
        - 1.95 * ramp(t, .88, 1.01) + 1.2 * ramp(t, 1.78, 2.08);
      p.eyeScale = 1 + .19 * (ramp(t, .2, .4) - ramp(t, 1.04, 1.29));
      p.eyeBlink = .88 * (ramp(t, 1.59, 1.65) - ramp(t, 1.65, 1.73));
    } else if (keys === alert) {
      p.eyeScale = 1.15 + .10 * ramp(t, .09, .20) - .26 * press;
      p.beakOpen = .10 + .32 * (ramp(t, .1, .21) - ramp(t, .29, .43));
    } else if (keys === beg) {
      p.beakOpen = sample(7);
      p.eyeScale = 1.06 + .18 * p.beakOpen;
    } else if (keys === tilt) {
      p.lookX = .25 + .7 * ramp(t, .07, .23) - 1.8 * ramp(t, .91, 1.04)
        + 1.1 * ramp(t, 1.28, 1.53);
      p.eyeBlink = .39 * (ramp(t, .41, .60) - ramp(t, .83, .95));
    } else if (keys === stretch) {
      const reach = ramp(t, .16, .63) - ramp(t, 1.03, 1.37);
      p.eyeBlink = .88 * reach;
      p.beakOpen = .48 * reach;
      p.wingLift = .63 * reach;
    }
    return p;
  }

  return { apply };
});
