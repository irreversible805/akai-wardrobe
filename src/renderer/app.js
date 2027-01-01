(() => {
  'use strict';

  if (/[?&]demo=1/.test(window.location.search)) document.documentElement.classList.add('demo');
  const api = window.buddy;
  const $ = (id) => document.getElementById(id);

  const app = $('app');
  const bubble = $('bubble');
  const bubbleText = $('bubble-text');
  const petWrap = $('pet-wrap');
  const quietChip = $('quiet-chip');
  const dock = $('dock');
  const dragHandle = $('drag-handle');
  const dockMain = $('dock-main');
  const dockProgress = $('dock-progress');
  const progressFill = $('dock-progress-fill');
  const sheetWrap = $('sheet-wrap');
  const sheet = $('sheet');
  const sheetTitle = $('sheet-title');
  const sheetBody = $('sheet-body');
  const sheetFoot = $('sheet-foot');
  const sheetClose = $('sheet-close');
  const modalWrap = $('modal-wrap');
  const modalTitle = $('modal-title');
  const modalText = $('modal-text');
  const modalCancel = $('modal-cancel');
  const modalConfirm = $('modal-confirm');
  const poseRig = $('pose-rig');
  const rigSway = $('rig-sway');
  const rigBody = $('rig-body');
  const rigBase = $('rig-base');
  const rigArmL = $('rig-arm-l');
  const rigArmR = $('rig-arm-r');
  const eatRig = $('eat-rig');
  const eatRigBase = $('eat-rig-base');
  const eatRigArm = $('eat-rig-arm');
  const eatRigNoodles = $('eat-rig-noodles');

  const OUTFIT_BASE = 'assets/outfits/';
  const DRINK_MOODS = ['drink', 'drinkWater', 'drinkTea', 'drinkCocoa'];
  const EAT_MOODS = [
    'eatBowl', 'eatWonton', 'eatPorridge', 'eatRice', 'eatBaozi',
    'eatSandwich', 'eatOnigiri', 'eatRoujiamo',
    'eatOsmanthus', 'eatTanghulu', 'eatWalnut', 'eatOrange',
  ];

  const ICONS = {
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5c2.6-.8 5.3-.7 8 1 2.7-1.7 5.4-1.8 8-1V18c-2.6-.8-5.3-.7-8 1-2.7-1.7-5.4-1.8-8-1z"/><path d="M12 6.5V19"/></svg>',
    stats: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V11M12 20V4M19 20v-6"/></svg>',
    settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h8M16 7h4M4 17h2M10 17h10M4 12h3M11 12h9"/><circle cx="14" cy="7" r="2"/><circle cx="8" cy="17" r="2"/><circle cx="9" cy="12" r="2"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.5v13M15.5 5.5v13"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor" stroke="none"/></svg>',
    feed: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5h16a8 8 0 0 1-5.2 7.4l-.3 1.1H9.5l-.3-1.1A8 8 0 0 1 4 11.5z"/><path d="M9 8c0-1.2 1-1.2 1-2.4M13.5 8c0-1.2 1-1.2 1-2.4"/></svg>',
    hanger: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.8V7.4a2 2 0 1 1 2-2"/><path d="M12 8.8l-8.4 6.4h16.8z"/></svg>',
  };

  const MODE_META = [
    { id: 'gentle', name: '温和提醒', desc: '发现娱乐窗口只轻声提醒，不弹全屏护盾。' },
    { id: 'strict', name: '严格护盾', desc: '先提醒；几秒内不离开，就拉起全屏专注护盾。', badge: '推荐' },
    { id: 'lockdown', name: '强制锁屏', desc: '一切换到娱乐内容，几秒后直接拉起护盾，不先提醒。' },
  ];

  let snap = null;
  let builtPhase = null;
  let builtTask = null;
  let timerTimeEl = null;
  let timerSubEl = null;

  let sheetOpen = false;
  let currentPanel = null;
  let modalOpen = false;
  let settingsDraft = null;
  let pendingPanelSection = '';
  let phoneBoxKey = '';

  let currentMood = null;
  let activeImg = 'a';
  let shownBubbleAt = 0;
  let shownBubbleText = '';
  let nextFlipAt = 0;
  let nextStepAt = 0;
  let lastPhase = null;
  let dockShown = false;
  let dockTimer = null;
  let pendingPetTap = null;

  let clickThrough = true;
  let overlaySent = false;
  let audioCtx = null;
  let drag = null;
  let suppressClickUntil = 0;
  let motionState = { walking: false, facing: 'right', scale: 1, far: false, back: false };

  function el(tag, opts = {}, ...children) {
    const node = document.createElement(tag);
    if (opts.class) node.className = opts.class;
    if (opts.text != null) node.textContent = opts.text;
    if (opts.html != null) node.innerHTML = opts.html;
    if (opts.attrs) {
      for (const [key, value] of Object.entries(opts.attrs)) {
        if (value === false || value == null) continue;
        if (value === true) node.setAttribute(key, '');
        else node.setAttribute(key, String(value));
      }
    }
    if (opts.props) Object.assign(node, opts.props);
    if (opts.on) {
      for (const [key, handler] of Object.entries(opts.on)) node.addEventListener(key, handler);
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function iconSpan(name) {
    return el('span', { class: 'ic', html: ICONS[name] });
  }

  let outfitId = null;
  let poseKey = null;
  const DESK_MOODS = ['deskRead', 'eyeMassage'];
  const EAT_SCENE_MOODS = new Set([...DRINK_MOODS, ...EAT_MOODS]);
  const eatReady = new Map();

  function swapImage(src) {
    const nextId = activeImg === 'a' ? 'b' : 'a';
    const nextImg = $(`pet-img-${nextId}`);
    const prevImg = $(`pet-img-${activeImg}`);
    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      nextImg.classList.add('show');
      prevImg.classList.remove('show');
      activeImg = nextId;
    };
    nextImg.onload = () => { nextImg.onload = null; reveal(); };
    nextImg.onerror = () => { nextImg.onload = null; nextImg.onerror = null; reveal(); };
    nextImg.alt = '阿楷';
    nextImg.src = src;
    if (nextImg.complete && nextImg.naturalWidth > 0) reveal();
    setTimeout(reveal, 420);
  }

  // 立绘按「穿搭 + 场景」选图（交叉淡入）：平时站姿；专注读书 / 捏睛明穴换坐书桌场景；
  // 进食/饮水在该食物的坐姿场景图存在时切过去，缺图就退回站姿（探测结果按 穿搭|mood 缓存）。
  function applyPose() {
    if (!outfitId) return;
    let scene = 'stand';
    if (DESK_MOODS.includes(currentMood)) scene = 'desk';
    else if (EAT_SCENE_MOODS.has(currentMood)) {
      const readyKey = `${outfitId}|${currentMood}`;
      if (eatReady.get(readyKey) === true) scene = 'eat';
      else if (!eatReady.has(readyKey)) {
        const id = outfitId;
        const mood = currentMood;
        const probe = new Image();
        probe.onload = () => {
          eatReady.set(readyKey, true);
          if (outfitId === id && currentMood === mood) applyPose();
        };
        probe.onerror = () => { eatReady.set(readyKey, false); };
        probe.src = `${OUTFIT_BASE}${id}-${mood}.png`;
      }
    }
    const rig = currentMood === 'stretch' ? rigConfigFor() : null;
    const eatRigCfg = scene === 'eat' ? eatRigConfigFor() : null;
    // 幂等启停：同一 穿搭|mood 已在播就不重头再来（避免每次状态广播重置循环），没在播就起
    if (!eatRigCfg) stopEatRig();
    else if (!eatRigRun || eatRigRun.key !== `${outfitId}|${currentMood}`) startEatRig(eatRigCfg);
    const key = scene === 'eat' ? `${outfitId}|eat|${currentMood}` : `${outfitId}|${scene}${rig ? '|rig' : ''}`;
    if (key === poseKey) return;
    poseKey = key;
    petWrap.dataset.scene = scene;
    if (scene === 'eat') swapImage(`${OUTFIT_BASE}${outfitId}-${currentMood}.png`);
    else swapImage(scene === 'desk' ? `${OUTFIT_BASE}${outfitId}-desk.png` : `${OUTFIT_BASE}${outfitId}.png`);
    if (rig) startRig(rig);
    else stopRig();
  }

  function setOutfit(id) {
    if (id) outfitId = id;
  }

  function setMood(rawMood) {
    const mood = rawMood || 'idle';
    if (mood === currentMood) return;
    const now = Date.now();
    // Walking away and back returns to the same pose; don't replay the pose's foley.
    const fromWalk = currentMood === 'walk' || currentMood === 'walkAway';
    if (mood === 'eyeMassage') playFoley('glasses');
    else if (mood === 'deskRead') {
      nextFlipAt = now + 380;
      if (currentMood === 'eyeMassage') playFoley('glasses');
    } else if (mood === 'read') nextFlipAt = now + 380;
    else if (mood === 'rest') {
      if (!fromWalk) playFoley('glasses');
    } else if (mood === 'wipe' || mood === 'meditate' || mood === 'stretch') {
      if (!fromWalk) playFoley('sigh');
    } else if (DRINK_MOODS.includes(mood)) {
      playFoley('sip');
    } else if (EAT_MOODS.includes(mood)) {
      playFoley('clink');
    } else if (mood === 'wash') {
      playFoley('splash');
    }
    currentMood = mood;
    petWrap.dataset.mood = mood;
    petWrap.classList.remove('hand-hover');
  }

  // ---------- 骨骼剪纸：伸懒腰（rig.js + 部件图） ----------
  const RIG_REF_H = 784;   // 立绘归一化画布高（.pet-img 以 520 CSS px 显示）
  const RIG_CSS_H = 520;
  let rigLoadedKey = null;
  let rigRun = null;

  function rigConfigFor() {
    if (!outfitId || !window.AkaiRig || !window.AkaiRig.RIGS) return null;
    return window.AkaiRig.RIGS[outfitId] || null;
  }

  function prepareRig(cfg) {
    if (rigLoadedKey === outfitId) return;
    rigLoadedKey = outfitId;
    rigBase.src = cfg.parts.base;
    rigArmL.src = cfg.parts.armL;
    rigArmR.src = cfg.parts.armR;
    const s = RIG_CSS_H / RIG_REF_H;
    poseRig.style.width = `${(cfg.canvas.w * s).toFixed(2)}px`;
    poseRig.style.height = `${(cfg.canvas.h * s).toFixed(2)}px`;
    rigSway.style.transformOrigin = `50% ${(cfg.feetY * s).toFixed(2)}px`;
    rigBody.style.transformOrigin = `${((cfg.canvas.w / 2) * s).toFixed(2)}px ${(cfg.feetY * s).toFixed(2)}px`;
    rigArmL.style.transformOrigin = `${(cfg.armL.pivot.x * s).toFixed(2)}px ${(cfg.armL.pivot.y * s).toFixed(2)}px`;
    rigArmR.style.transformOrigin = `${(cfg.armR.pivot.x * s).toFixed(2)}px ${(cfg.armR.pivot.y * s).toFixed(2)}px`;
  }

  function applyRigPose(pose) {
    poseRig.style.opacity = pose.opacity.toFixed(3);
    petWrap.style.setProperty('--rig-op', pose.opacity.toFixed(3));
    rigSway.style.transform = `rotate(${pose.swayDeg.toFixed(3)}deg)`;
    rigBody.style.transform = `scaleY(${pose.bodyScaleY.toFixed(4)})`;
    rigArmL.style.transform = `rotate(${pose.armLDeg.toFixed(2)}deg)`;
    rigArmR.style.transform = `rotate(${pose.armRDeg.toFixed(2)}deg)`;
  }

  function stopRig() {
    if (rigRun) cancelAnimationFrame(rigRun.raf);
    rigRun = null;
    petWrap.classList.remove('rig-on');
    document.body.classList.remove('rig-on');
    petWrap.style.removeProperty('--rig-op');
    poseRig.style.opacity = '0';
  }

  function startRig(cfg) {
    prepareRig(cfg);
    if (rigRun) cancelAnimationFrame(rigRun.raf);
    const run = { raf: 0, start: performance.now() };
    rigRun = run;
    const show = () => {
      petWrap.classList.add('rig-on');
      document.body.classList.add('rig-on');
    };
    const hide = () => {
      petWrap.classList.remove('rig-on');
      document.body.classList.remove('rig-on');
      petWrap.style.removeProperty('--rig-op');
      poseRig.style.opacity = '0';
    };
    show();
    applyRigPose(window.AkaiRig.stretchPose(0, outfitId));
    const tick = (now) => {
      if (rigRun !== run) return;
      const t = now - run.start;
      if (t >= cfg.cycleMs) {
        // 一周期结束交回立绘；真实流程此刻 mood 已换走（stopRig），
        // 若 mood 仍是 stretch（--demo=stretch 停留 60s），隔 0.9s 再播一遍
        if (t >= cfg.cycleMs + 900) {
          run.start = now;
          show();
          applyRigPose(window.AkaiRig.stretchPose(0, outfitId));
        } else if (petWrap.classList.contains('rig-on')) {
          hide();
        }
        run.raf = requestAnimationFrame(tick);
        return;
      }
      applyRigPose(window.AkaiRig.stretchPose(t, outfitId));
      run.raf = requestAnimationFrame(tick);
    };
    run.raf = requestAnimationFrame(tick);
  }

  // 截图/调试：把伸懒腰定格在时间线 tMs 毫秒（--shot 流程调用；正常播放时不使用）
  window.__rigPreview = (tMs) => {
    const cfg = rigConfigFor();
    if (!cfg || !window.AkaiRig) return false;
    prepareRig(cfg);
    if (rigRun) cancelAnimationFrame(rigRun.raf);
    rigRun = null;
    petWrap.classList.add('rig-on');
    document.body.classList.add('rig-on');
    applyRigPose(window.AkaiRig.stretchPose(Number(tMs) || 0, outfitId));
    return true;
  };

  // ---------- 骨骼剪纸：进食挑面循环（eat-rig.js + 三图层：base / arm / noodles） ----------
  let eatRigLoadedKey = null;
  let eatRigRun = null;

  function eatRigConfigFor() {
    if (!outfitId || !window.AkaiEatRig || !window.AkaiEatRig.EAT_RIGS) return null;
    return window.AkaiEatRig.EAT_RIGS[`${outfitId}|${currentMood}`] || null;
  }

  function prepareEatRig(cfg) {
    const key = `${outfitId}|${currentMood}`;
    if (eatRigLoadedKey === key) return;
    eatRigLoadedKey = key;
    const k = cfg.cssW / cfg.canvas.w;
    eatRig.style.width = `${cfg.cssW}px`;
    eatRig.style.height = `${(cfg.canvas.h * k).toFixed(2)}px`;
    eatRigBase.src = cfg.parts.base;
    eatRigArm.src = cfg.parts.arm;
    eatRigNoodles.src = cfg.parts.noodles;
    eatRigArm.style.transformOrigin = `${(cfg.arm.pivot.x * k).toFixed(2)}px ${(cfg.arm.pivot.y * k).toFixed(2)}px`;
    eatRigNoodles.style.transformOrigin = `${(cfg.noodles.anchor.x * k).toFixed(2)}px ${(cfg.noodles.anchor.y * k).toFixed(2)}px`;
  }

  function applyEatPose(pose, cfg) {
    const k = cfg.cssW / cfg.canvas.w;
    eatRig.style.transform = `translateX(-50%) translateY(${(pose.bobY * k).toFixed(2)}px)`;
    eatRigArm.style.transform = `rotate(${pose.armDeg.toFixed(3)}deg)`;
    eatRigNoodles.style.transform = `translate(${(pose.noodleDx * k).toFixed(2)}px, ${(pose.noodleDy * k).toFixed(2)}px) rotate(${pose.noodleDeg.toFixed(3)}deg) scaleY(${pose.noodleScaleY.toFixed(4)})`;
  }

  function stopEatRig() {
    if (eatRigRun) cancelAnimationFrame(eatRigRun.raf);
    eatRigRun = null;
    petWrap.classList.remove('eat-rig-on');
  }

  function startEatRig(cfg) {
    prepareEatRig(cfg);
    if (eatRigRun) cancelAnimationFrame(eatRigRun.raf);
    const rigKey = `${outfitId}|${currentMood}`;
    const run = { raf: 0, start: performance.now(), key: rigKey };
    eatRigRun = run;
    petWrap.classList.add('eat-rig-on');
    applyEatPose(window.AkaiEatRig.eatPose(0, rigKey), cfg);
    const tick = (now) => {
      if (eatRigRun !== run) return;
      const t = (now - run.start) % cfg.cycleMs;
      applyEatPose(window.AkaiEatRig.eatPose(t, run.key), cfg);
      run.raf = requestAnimationFrame(tick);
    };
    run.raf = requestAnimationFrame(tick);
  }

  // 截图/调试：把挑面循环定格在时间线 tMs 毫秒（--shot 流程调用；正常播放时不使用）
  window.__eatRigPreview = (tMs) => {
    const cfg = eatRigConfigFor();
    if (!cfg || !window.AkaiEatRig) return false;
    prepareEatRig(cfg);
    if (eatRigRun) cancelAnimationFrame(eatRigRun.raf);
    eatRigRun = null;
    petWrap.classList.add('eat-rig-on');
    applyEatPose(window.AkaiEatRig.eatPose(Number(tMs) || 0, `${outfitId}|${currentMood}`), cfg);
    return true;
  };

  // ---------- Physical foley (no musical chimes) ----------
  function getAudio() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function soundEnabled() {
    return Boolean(snap && snap.config && snap.config.soundEnabled !== false);
  }

  const NOISE_SECONDS = 1;
  function noiseBuffer(ctx) {
    if (!ctx._buddyNoise) {
      const length = Math.floor(ctx.sampleRate * NOISE_SECONDS);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      ctx._buddyNoise = buffer;
    }
    return ctx._buddyNoise;
  }

  // 白噪声经滤波与包络塑形：纸页沙沙、镜架轻响、脚步落地、一口长气。
  function noiseBurst(ctx, opts) {
    const {
      at = 0, duration = 0.12, gain = 0.05, type = 'bandpass',
      freq = 1200, freqEnd = 0, q = 0.8, attack = 0.015,
    } = opts;
    const t0 = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    filter.Q.value = q;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.max(0.004, attack));
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);
    const offset = Math.random() * (NOISE_SECONDS - 0.6);
    src.start(t0, offset);
    src.stop(t0 + duration + 0.06);
  }

  const FOLEY = {
    flip(ctx) {
      noiseBurst(ctx, { at: 0, duration: 0.11, gain: 0.05, type: 'bandpass', freq: 2200, freqEnd: 3400, q: 0.7, attack: 0.02 });
      noiseBurst(ctx, { at: 0.08, duration: 0.15, gain: 0.036, type: 'highpass', freq: 1700, q: 0.5, attack: 0.03 });
      noiseBurst(ctx, { at: 0.2, duration: 0.07, gain: 0.02, type: 'bandpass', freq: 1400, q: 0.9, attack: 0.012 });
    },
    glasses(ctx) {
      noiseBurst(ctx, { at: 0, duration: 0.05, gain: 0.03, type: 'bandpass', freq: 2800, q: 1.2, attack: 0.008 });
      noiseBurst(ctx, { at: 0.07, duration: 0.04, gain: 0.026, type: 'bandpass', freq: 3600, q: 1.6, attack: 0.006 });
      noiseBurst(ctx, { at: 0.14, duration: 0.1, gain: 0.018, type: 'lowpass', freq: 320, q: 0.6, attack: 0.012 });
    },
    steps(ctx) {
      for (let i = 0; i < 3; i += 1) {
        noiseBurst(ctx, { at: i * 0.22, duration: 0.085, gain: 0.045, type: 'lowpass', freq: 280, freqEnd: 140, q: 0.7, attack: 0.012 });
      }
    },
    sigh(ctx) {
      noiseBurst(ctx, { at: 0, duration: 0.9, gain: 0.032, type: 'bandpass', freq: 820, freqEnd: 420, q: 0.6, attack: 0.24 });
    },
    sip(ctx) {
      noiseBurst(ctx, { at: 0, duration: 0.16, gain: 0.026, type: 'bandpass', freq: 520, freqEnd: 280, q: 1.1, attack: 0.04 });
      noiseBurst(ctx, { at: 0.26, duration: 0.15, gain: 0.02, type: 'bandpass', freq: 440, freqEnd: 250, q: 1.1, attack: 0.04 });
    },
    clink(ctx) {
      noiseBurst(ctx, { at: 0, duration: 0.05, gain: 0.02, type: 'highpass', freq: 3000, q: 0.8, attack: 0.006 });
      noiseBurst(ctx, { at: 0.34, duration: 0.045, gain: 0.016, type: 'highpass', freq: 3400, q: 0.8, attack: 0.006 });
    },
    splash(ctx) {
      noiseBurst(ctx, { at: 0, duration: 0.34, gain: 0.028, type: 'highpass', freq: 1900, freqEnd: 1200, q: 0.5, attack: 0.05 });
      noiseBurst(ctx, { at: 0.42, duration: 0.2, gain: 0.016, type: 'bandpass', freq: 1400, freqEnd: 900, q: 0.7, attack: 0.03 });
    },
  };

  function playFoley(name) {
    if (!soundEnabled()) return;
    const recipe = FOLEY[name];
    if (!recipe) return;
    const ctx = getAudio();
    if (!ctx) return;
    try { recipe(ctx); } catch { /* sound is best effort */ }
  }

  // ---------- Formatting ----------
  function fmtClock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function fmtDuration(seconds) {
    const mins = Math.round((seconds || 0) / 60);
    if (mins < 60) return `${mins} 分钟`;
    const hours = Math.floor(mins / 60);
    const rest = mins % 60;
    return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
  }

  // ---------- Click-through hover ----------
  function setClickThrough(next) {
    if (next === clickThrough) return;
    clickThrough = next;
    api.setClickThrough(next);
  }

  function syncOverlay() {
    const open = Boolean(sheetOpen || modalOpen);
    if (open === overlaySent) return;
    overlaySent = open;
    api.setOverlay(open);
  }

  function syncMouse() {
    const interactive = sheetOpen || modalOpen;
    syncOverlay();
    if (interactive) setClickThrough(false);
  }

  document.addEventListener('mousemove', (event) => {
    const target = event.target;
    const interactive = Boolean(
      sheetOpen || modalOpen || (target && target.closest && target.closest('[data-interactive]'))
    );
    setClickThrough(!interactive);
  });

  document.addEventListener('mouseleave', () => {
    if (!sheetOpen && !modalOpen) setClickThrough(true);
  });

  // ---------- Dock ----------
  function makeTimer() {
    timerTimeEl = el('div', { class: 'timer-time', text: '--:--' });
    timerSubEl = el('div', { class: 'timer-sub' });
    return el('div', { class: 'timer' }, timerTimeEl, timerSubEl);
  }

  function iconButton(iconName, title, onClick, dockKey) {
    const button = el('button', {
      class: 'icon-btn',
      attrs: { type: 'button', title, 'aria-label': title },
      on: { click: onClick },
    }, iconSpan(iconName));
    if (dockKey) button.dataset.dock = dockKey;
    return button;
  }

  function feedDockButton() {
    return iconButton('feed', '投喂阿楷', () => openPanel('feed'), 'feed');
  }

  function buildDock(p) {
    dockMain.textContent = '';
    timerTimeEl = null;
    timerSubEl = null;
    builtPhase = p.phase;
    builtTask = p.session ? p.session.task : (p.lastCompleted ? p.lastCompleted.task : '');
    dockProgress.hidden = true;
    progressFill.style.width = '0%';

    if (p.phase === 'idle') {
      dockMain.append(
        el('button', {
          class: 'btn btn-primary dock-grow',
          attrs: { type: 'button' },
          on: { click: () => openPanel('setup') },
        }, iconSpan('book'), '开始专注'),
        feedDockButton(),
        iconButton('hanger', '阿楷的衣橱', () => api.openWardrobe(), 'wardrobe'),
        iconButton('stats', '专注战绩', () => openPanel('stats')),
        iconButton('settings', '设置', () => openPanel('settings'))
      );
    } else if (p.phase === 'focusing') {
      dockMain.append(
        makeTimer(),
        iconButton('pause', '暂停', () => api.pauseFocus()),
        iconButton('stop', '结束本轮', openAbandonModal)
      );
    } else if (p.phase === 'paused') {
      dockMain.append(
        makeTimer(),
        el('button', {
          class: 'btn btn-primary btn-compact',
          attrs: { type: 'button' },
          on: { click: () => api.resumeFocus() },
        }, '继续'),
        feedDockButton(),
        iconButton('stop', '结束本轮', openAbandonModal)
      );
    } else if (p.phase === 'break') {
      dockMain.append(
        makeTimer(),
        el('button', {
          class: 'btn btn-ghost',
          attrs: { type: 'button' },
          on: { click: () => api.skipBreak() },
        }, '跳过休息'),
        feedDockButton()
      );
    } else if (p.phase === 'done') {
      const breakMinutes = (p.config && p.config.breakMinutes) || 5;
      dockMain.append(
        makeTimer(),
        el('button', {
          class: 'btn btn-primary btn-compact',
          attrs: { type: 'button' },
          on: { click: () => api.startBreak() },
        }, `休息 ${breakMinutes} 分钟`),
        el('button', {
          class: 'btn btn-ghost',
          attrs: { type: 'button' },
          on: { click: () => api.dismissDone() },
        }, '知道了')
      );
    }
  }

  function updateClock(p) {
    if (!timerTimeEl || !timerSubEl) return;
    const drift = Math.max(0, Date.now() - p.now);
    if (p.phase === 'focusing' && p.session) {
      const remaining = Math.max(0, p.session.remainingMs - drift);
      timerTimeEl.textContent = fmtClock(remaining);
      timerTimeEl.classList.remove('paused', 'done');
      timerSubEl.textContent = '';
      timerSubEl.append(el('span', { class: 'dot-live' }), `专注中 · ${p.session.task}`);
      dockProgress.hidden = false;
      const ratio = p.session.plannedMs > 0 ? Math.min(1, (p.session.plannedMs - remaining) / p.session.plannedMs) : 0;
      progressFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    } else if (p.phase === 'paused' && p.session) {
      const remaining = Math.max(0, p.session.remainingMs);
      timerTimeEl.textContent = fmtClock(remaining);
      timerTimeEl.classList.add('paused');
      timerTimeEl.classList.remove('done');
      timerSubEl.textContent = `已暂停 · ${p.session.task}`;
      dockProgress.hidden = false;
      const ratio = p.session.plannedMs > 0 ? Math.min(1, (p.session.plannedMs - remaining) / p.session.plannedMs) : 0;
      progressFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    } else if (p.phase === 'break' && p.breakInfo) {
      const remaining = Math.max(0, p.breakInfo.remainingMs - drift);
      timerTimeEl.textContent = fmtClock(remaining);
      timerTimeEl.classList.add('paused');
      timerTimeEl.classList.remove('done');
      timerSubEl.textContent = '休息中 · 摘了眼镜，看会儿远处';
      dockProgress.hidden = false;
      const ratio = p.breakInfo.plannedMs > 0 ? Math.min(1, (p.breakInfo.plannedMs - remaining) / p.breakInfo.plannedMs) : 0;
      progressFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    } else if (p.phase === 'done' && p.lastCompleted) {
      timerTimeEl.textContent = '完成';
      timerTimeEl.classList.add('done');
      timerTimeEl.classList.remove('paused');
      timerSubEl.textContent = `${p.lastCompleted.task} · ${p.lastCompleted.minutes} 分钟`;
      dockProgress.hidden = false;
      progressFill.style.width = '100%';
    }
  }

  // ---------- Bubble ----------
  function renderBubble(p) {
    const b = p.bubble;
    const text = b && typeof b.text === 'string' ? b.text : '';
    if (!text) {
      bubble.hidden = true;
      shownBubbleAt = 0;
      shownBubbleText = '';
      bubbleText.textContent = '';
      return;
    }
    bubble.hidden = false;
    if (!b || b.updatedAt !== shownBubbleAt || text !== shownBubbleText) {
      shownBubbleAt = b.updatedAt;
      shownBubbleText = text;
      bubbleText.textContent = text;
      bubble.classList.remove('pop');
      void bubble.offsetWidth;
      bubble.classList.add('pop');
    }
  }

  // ---------- Dock visibility (hidden by default; double-click pet for 10s) ----------
  const DOCK_AUTO_MS = 10000;
  function clearDockTimer() {
    if (dockTimer) {
      clearTimeout(dockTimer);
      dockTimer = null;
    }
  }
  function armDockHide(ms = DOCK_AUTO_MS) {
    clearDockTimer();
    dockTimer = setTimeout(() => {
      dockTimer = null;
      if (sheetOpen || modalOpen) {
        armDockHide(800);
        return;
      }
      dockShown = false;
      dock.classList.remove('show');
      syncMouse();
    }, ms);
  }
  function revealDock(ms = DOCK_AUTO_MS) {
    dockShown = true;
    dock.classList.add('show');
    armDockHide(ms);
    syncMouse();
  }
  function hideDockNow() {
    clearDockTimer();
    dockShown = false;
    dock.classList.remove('show');
    syncMouse();
  }

  // ---------- Modal ----------
  function openAbandonModal() {
    if (!snap || !snap.session || modalOpen) return;
    modalOpen = true;
    clearDockTimer();
    modalWrap.hidden = false;
    modalTitle.textContent = '要收起这一轮吗？';
    const elapsedMin = Math.max(0, Math.round(snap.session.elapsedMs / 60000));
    modalText.textContent = `「${snap.session.task}」已经专注了 ${elapsedMin} 分钟。现在结束，这一轮会记为未完成。`;
    syncMouse();
  }

  function closeAbandonModal() {
    if (!modalOpen) return;
    modalOpen = false;
    modalWrap.hidden = true;
    if (dockShown) armDockHide(1200);
    syncMouse();
  }

  // ---------- Panels ----------
  function closePanel() {
    if (!sheetOpen) return;
    sheetOpen = false;
    currentPanel = null;
    syncOverlay();
    if (dockShown) armDockHide(1200);
    sheetWrap.classList.remove('open');
    setTimeout(() => {
      if (sheetOpen) return;
      sheetWrap.hidden = true;
      sheetBody.textContent = '';
      sheetFoot.textContent = '';
      sheetFoot.hidden = true;
      sheetTitle.textContent = '';
    }, 200);
  }

  async function openPanel(name, payload = {}) {
    if (!snap) return;
    if (modalOpen) closeAbandonModal();
    currentPanel = name;
    sheetOpen = true;
    clearDockTimer();
    sheetWrap.hidden = false;
    sheetTitle.textContent = name === 'setup' ? '开始这一轮' : name === 'stats' ? '专注战绩' : name === 'feed' ? '投喂阿楷' : '设置';
    sheetBody.textContent = '';
    sheetFoot.textContent = '';
    sheetFoot.hidden = true;
    sheetBody.scrollTop = 0;
    pendingPanelSection = payload && payload.section ? payload.section : '';
    requestAnimationFrame(() => sheetWrap.classList.add('open'));
    syncMouse();
    if (name === 'stats') {
      try {
        const fresh = await api.getState();
        if (fresh) applyState(fresh);
      } catch { /* use the latest snapshot */ }
      if (currentPanel === 'stats' && sheetOpen) renderStats();
    } else if (name === 'setup') {
      renderSetup(payload);
    } else if (name === 'feed') {
      renderFeed();
    } else if (name === 'settings') {
      renderSettings();
    }
  }

  function renderSetup(payload) {
    const p = snap;
    const active = ['focusing', 'paused'].includes(p.phase);
    const onBreak = p.phase === 'break';
    if (active || onBreak) {
      sheetBody.append(
        el('div', {
          class: 'notice',
          text: active ? '一轮专注正在进行中。先把这一轮走完，再开下一轮。' : '现在是休息时间。休息结束或跳过之后，再开始新的一轮。',
        }),
        el('button', {
          class: 'btn btn-primary btn-wide',
          attrs: { type: 'button' },
          on: { click: closePanel },
        }, '回到当前状态')
      );
      return;
    }

    const presets = [25, 50, 90];
    let minutes = presets.includes(Number(payload.minutes))
      ? Number(payload.minutes)
      : (presets.includes(Number(p.config.focusMinutes)) ? Number(p.config.focusMinutes) : 25);
    let mode = ['gentle', 'strict', 'lockdown'].includes(payload.mode)
      ? payload.mode
      : (['gentle', 'strict', 'lockdown'].includes(p.config.mode) ? p.config.mode : 'strict');

    const initialTask = payload.task != null ? String(payload.task) : String(p.lastTask || '');
    const taskInput = el('input', {
      class: 'text-input',
      attrs: { type: 'text', maxlength: '80', placeholder: '例如：精读 E1 论文 Method 部分', spellcheck: 'false' },
      props: { value: initialTask },
    });

    const seg = el('div', { class: 'seg' });
    const segButtons = presets.map((value) => {
      const button = el('button', {
        class: `seg-btn${value === minutes ? ' active' : ''}`,
        attrs: { type: 'button', 'data-minutes': value },
        text: `${value} 分钟`,
      });
      button.addEventListener('click', () => {
        minutes = value;
        for (const item of segButtons) item.classList.toggle('active', Number(item.dataset.minutes) === minutes);
      });
      seg.append(button);
      return button;
    });

    const modeList = el('div', { class: 'mode-list' });
    const modeButtons = MODE_META.map((meta) => {
      const radio = el('span', { class: 'mode-radio' });
      const nameRow = el('div', { class: 'mode-name' }, meta.name, meta.badge ? el('span', { class: 'badge', text: meta.badge }) : null);
      const card = el('button', {
        class: `mode-card${meta.id === mode ? ' active' : ''}`,
        attrs: { type: 'button', 'data-mode': meta.id },
      }, radio, el('div', { class: 'mode-info' }, nameRow, el('div', { class: 'mode-desc', text: meta.desc })));
      card.addEventListener('click', () => {
        mode = meta.id;
        for (const item of modeButtons) item.classList.toggle('active', item.dataset.mode === mode);
      });
      modeList.append(card);
      return card;
    });

    const startBtn = el('button', {
      class: 'btn btn-primary btn-wide',
      attrs: { type: 'button', id: 'setup-start' },
    }, '开始专注');
    startBtn.addEventListener('click', async () => {
      if (startBtn.disabled) return;
      startBtn.disabled = true;
      const task = taskInput.value.trim() || '专注学习';
      await api.startFocus({ task, minutes, mode });
      closePanel();
    });
    taskInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        startBtn.click();
      }
    });

    sheetBody.append(
      el('div', { class: 'field' },
        el('div', { class: 'field-label' }, el('span', { text: '这一轮做什么' }), el('span', { class: 'field-hint', text: '只挑一件最想推进的事' })),
        taskInput
      ),
      el('div', { class: 'field' },
        el('div', { class: 'field-label' }, el('span', { text: '时长' })),
        seg
      ),
      el('div', { class: 'field' },
        el('div', { class: 'field-label' }, el('span', { text: '监督方式' })),
        modeList
      ),
      el('div', { class: 'sheet-actions' }, startBtn)
    );

    setTimeout(() => {
      if (currentPanel !== 'setup' || !sheetOpen) return;
      taskInput.focus();
      if (taskInput.value) taskInput.select();
    }, 220);
  }

  function renderStats() {
    const today = snap.today || { focusSeconds: 0, completed: 0, abandoned: 0, distractions: 0 };
    const recent = Array.isArray(snap.recent) ? snap.recent : [];
    const todayMinutes = Math.round((today.focusSeconds || 0) / 60);

    const tile = (value, unit, label) => el('div', { class: 'stat-tile' },
      el('div', { class: 'stat-value' }, String(value), el('small', { text: unit })),
      el('div', { class: 'stat-label', text: label })
    );

    const maxSeconds = Math.max(1, ...recent.map((day) => day.focusSeconds || 0));
    const chart = el('div', { class: 'chart' });
    for (const day of recent) {
      const minutes = Math.round((day.focusSeconds || 0) / 60);
      const zero = !day.focusSeconds;
      const pct = zero ? 0 : Math.max(7, Math.round((day.focusSeconds / maxSeconds) * 100));
      const fill = el('div', { class: 'bar-fill' });
      fill.style.height = zero ? '3px' : `${pct}%`;
      const col = el('div', {
        class: `bar-col${day.label === '今天' ? ' today' : ''}${zero ? ' zero' : ''}`,
        attrs: { title: `${day.shortDate}：${minutes} 分钟` },
      },
        el('div', { class: 'bar-val', text: minutes > 0 ? String(minutes) : '' }),
        el('div', { class: 'bar-track' }, fill),
        el('div', { class: 'bar-label', text: day.label })
      );
      chart.append(col);
    }

    const totalSeconds = recent.reduce((sum, day) => sum + (day.focusSeconds || 0), 0);
    const totalCompleted = recent.reduce((sum, day) => sum + (day.completed || 0), 0);
    const totalBlocked = recent.reduce((sum, day) => sum + (day.distractions || 0), 0);
    const weekText = totalSeconds > 0
      ? `近 7 天：专注 ${fmtDuration(totalSeconds)} · 完成 ${totalCompleted} 轮 · 拦回 ${totalBlocked} 次`
      : '还没有记录。完成第一轮专注后，这里会留下痕迹。';

    sheetBody.append(
      el('div', { class: 'stat-grid' },
        tile(todayMinutes, '分', '今日专注'),
        tile(today.completed || 0, '轮', '完成轮数'),
        tile(today.distractions || 0, '次', '拦回次数')
      ),
      el('div', { class: 'chart-card' },
        el('div', { class: 'chart-title' }, '近 7 天专注（分钟）', el('span', { text: '每日合计' })),
        chart
      ),
      el('div', { class: 'stats-week', text: weekText }),
      el('div', { class: 'stats-foot', text: '数据只保存在这台电脑上。拦回次数包含提醒与护盾；未完成的一轮只计入实际专注时长。' })
    );
  }

  // ---------- Feeding panel ----------
  const FOOD_GROUPS = [['drink', '喝的'], ['meal', '正餐 · 外卖'], ['snack', '点心小食']];

  function meterLabel(value) {
    if (value >= 85) return '充足';
    if (value >= 60) return '不错';
    if (value >= 35) return '一般';
    return '偏低';
  }

  function meterRow(label, value, key) {
    const pct = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
    const fill = el('i', { class: 'meter-fill', attrs: key ? { 'data-meter-fill': key } : null });
    fill.style.width = `${pct}%`;
    const valAttrs = key ? { 'data-meter-val': key } : null;
    return el('div', { class: 'meter-row' },
      el('div', { class: 'meter-head' }, el('span', { text: label }), el('span', { class: 'meter-val', attrs: valAttrs, text: `${pct} · ${meterLabel(pct)}` })),
      el('div', { class: 'meter' }, fill)
    );
  }

  function feedBlockText(rhythm) {
    if (!rhythm) return '';
    if (rhythm.asleep) return '他睡着了，等他醒过来再喂吧。';
    if (rhythm.flow) {
      const cue = rhythm.flow.kind === 'selfOrder' && rhythm.flow.step === 'cue';
      return cue ? '' : '他手上正忙着，等这一会儿过去再喂。';
    }
    if (['focusing', 'paused'].includes(snap.phase)) return '专注中，先不打扰他；等休息或待机时再喂。';
    if (rhythm.satiety >= 90) return '他吃得饱饱的，等饿了再喂吧。';
    return '';
  }

  function renderFeed() {
    const rhythm = (snap && snap.rhythm) || {};
    const menu = Array.isArray(rhythm.menu) ? rhythm.menu : [];
    const block = feedBlockText(rhythm);
    sheetBody.append(
      el('div', { class: 'rhythm-card' },
        el('div', { class: 'rhythm-meters' }, meterRow('饱食度', rhythm.satiety, 'satiety'), meterRow('精力值', rhythm.energy, 'energy')),
        el('div', { class: 'rhythm-status', attrs: { id: 'feed-status' }, text: rhythm.statusText || '' })
      ),
      el('div', { class: 'notice', attrs: { id: 'feed-notice', hidden: !block }, text: block })
    );
    for (const [kind, heading] of FOOD_GROUPS) {
      const items = menu.filter((item) => item.kind === kind);
      if (!items.length) continue;
      const grid = el('div', { class: 'food-grid' });
      for (const item of items) {
        const chip = el('button', {
          class: 'food-chip',
          attrs: { type: 'button', 'data-food-id': item.id, 'data-interactive': true },
          on: { click: () => selectFood(item.id) },
        },
          el('div', { class: 'food-name', text: item.name }),
          el('div', { class: 'food-note', text: item.note || '' }),
          el('div', { class: 'food-plus', text: `饱食 +${item.satiety} · 精力 +${item.energy}` })
        );
        if (block) chip.disabled = true;
        grid.append(chip);
      }
      sheetBody.append(el('div', { class: 'food-group' }, el('div', { class: 'food-head', text: heading }), grid));
    }
    sheetBody.append(el('div', {
      class: 'field-hint',
      text: '阿楷饿了会自己去点外卖；平时双击阿楷打开侧栏，也能带点吃的给他。专注时先不打扰，休息和待机时都可以喂。',
    }));
  }

  function feedReasonText(reason) {
    if (reason === 'sleeping') return '他睡着了，等他醒过来再喂吧。';
    if (reason === 'full') return '还饱着呢，先放着吧。';
    if (reason === 'busy') return '他现在正忙着，等一会儿再喂。';
    return '这份暂时点不了，换一样试试。';
  }

  function showFeedNotice(text) {
    const node = $('feed-notice');
    if (!node) return;
    node.dataset.sticky = '1';
    node.textContent = text;
    node.hidden = false;
  }

  function updateFeedLive(next) {
    const rhythm = (next && next.rhythm) || {};
    for (const key of ['satiety', 'energy']) {
      const fill = sheetBody.querySelector(`[data-meter-fill="${key}"]`);
      const valNode = sheetBody.querySelector(`[data-meter-val="${key}"]`);
      if (!fill || !valNode) continue;
      const pct = Math.max(0, Math.min(100, Math.round(Number(rhythm[key]) || 0)));
      fill.style.width = `${pct}%`;
      valNode.textContent = `${pct} · ${meterLabel(pct)}`;
    }
    const statusNode = $('feed-status');
    if (statusNode) statusNode.textContent = rhythm.statusText || '';
    const block = feedBlockText(rhythm);
    const chips = sheetBody.querySelectorAll('.food-chip');
    for (const chip of chips) chip.disabled = Boolean(block);
    const notice = $('feed-notice');
    if (notice && notice.dataset.sticky !== '1') {
      notice.hidden = !block;
      notice.textContent = block;
    }
  }

  async function selectFood(itemId) {
    let res = null;
    try { res = await api.orderFood(itemId); } catch { res = null; }
    if (res && res.ok) {
      if (currentPanel === 'feed') closePanel();
      return res;
    }
    showFeedNotice(feedReasonText(res && res.reason));
    return res;
  }

  // ---------- Fake cursor for meals Q orders himself ----------
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function placeFakeCursor(x, y) {
    const cursor = $('fake-cursor');
    if (!cursor) return;
    cursor.style.left = `${x}px`;
    cursor.style.top = `${y}px`;
  }

  function cursorPointOn(target) {
    const rect = target.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height * 0.55 };
  }

  async function moveFakeCursorTo(target, ms) {
    const cursor = $('fake-cursor');
    if (!cursor || !target) return;
    const { x, y } = cursorPointOn(target);
    if (cursor.hidden) {
      placeFakeCursor(Math.min(window.innerWidth - 46, x + 110), Math.min(window.innerHeight - 64, y + 140));
      cursor.hidden = false;
      void cursor.offsetWidth;
    }
    cursor.style.transitionDuration = `${ms}ms, ${ms}ms, 240ms, 160ms`;
    cursor.classList.add('show');
    requestAnimationFrame(() => placeFakeCursor(x, y));
    await sleep(ms + 40);
  }

  function clickFakeCursor(target) {
    const cursor = $('fake-cursor');
    if (!cursor || !target) return;
    const { x, y } = cursorPointOn(target);
    cursor.classList.remove('press');
    void cursor.offsetWidth;
    cursor.classList.add('press');
    setTimeout(() => cursor.classList.remove('press'), 180);
    const ring = el('span', { class: 'fake-ripple' });
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    app.append(ring);
    setTimeout(() => ring.remove(), 520);
  }

  function hideFakeCursor() {
    const cursor = $('fake-cursor');
    if (!cursor) return;
    cursor.classList.remove('show', 'press');
    setTimeout(() => {
      if (cursor.classList.contains('show')) return;
      cursor.hidden = true;
      cursor.style.left = '';
      cursor.style.top = '';
    }, 280);
  }

  let selfOrderBusy = false;

  async function runSelfOrder(itemId) {
    if (!snap || !itemId || selfOrderBusy) return;
    if (sheetOpen || modalOpen) {
      if (sheetOpen && currentPanel === 'feed') await selectFood(itemId);
      else { try { await api.orderFood(itemId); } catch { /* ignore */ } }
      return;
    }
    selfOrderBusy = true;
    try {
      revealDock(DOCK_AUTO_MS);
      await sleep(460);
      const feedBtn = dockMain.querySelector('[data-dock="feed"]');
      if (!feedBtn) {
        try { await api.orderFood(itemId); } catch { /* ignore */ }
        return;
      }
      await moveFakeCursorTo(feedBtn, 620);
      clickFakeCursor(feedBtn);
      await sleep(240);
      openPanel('feed');
      await sleep(380);
      const chip = sheetBody.querySelector(`[data-food-id="${itemId}"]`);
      if (!chip) {
        try { await api.orderFood(itemId); } catch { /* ignore */ }
        return;
      }
      try { chip.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ }
      await sleep(140);
      await moveFakeCursorTo(chip, 560);
      clickFakeCursor(chip);
      await sleep(220);
      await selectFood(itemId);
    } catch {
      try { await api.orderFood(itemId); } catch { /* ignore */ }
    } finally {
      selfOrderBusy = false;
      hideFakeCursor();
    }
  }

  function parseList(text) {
    return [...new Set(String(text || '').split(/[\n,，、;；]+/).map((item) => item.trim().toLowerCase()).filter(Boolean))];
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function monitorStatusText(p) {
    if (!p.config.monitorEnabled) return '窗口监测：已暂停';
    return p.monitor && p.monitor.connected ? '窗口监测：运行中' : '窗口监测：未连接，可尝试重启阿楷';
  }

  function drawQrCanvas(canvas, text) {
    if (typeof qrcode !== 'function') return false;
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 4;
      const total = count + quiet * 2;
      const scale = Math.max(3, Math.floor(228 / total));
      const size = total * scale;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fffdf8';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#342c24';
      for (let r = 0; r < count; r += 1) {
        for (let c = 0; c < count; c += 1) {
          if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
      canvas.dataset.payload = text;
      return true;
    } catch {
      return false;
    }
  }

  function renderPhoneBoxInto(box) {
    box.textContent = '';
    if (!settingsDraft) return;
    if (!settingsDraft.phoneGuardEnabled) {
      box.append(el('div', { class: 'phone-note', text: '打开开关并保存后，这里会出现绑定二维码。' }));
      return;
    }
    const phone = (snap && snap.phone) || null;
    if (!phone || !phone.enabled) {
      box.append(el('div', { class: 'phone-note', text: '保存设置后生成绑定二维码。' }));
      return;
    }
    const appVersion = phone.appVersion && phone.appVersion.versionCode
      ? { code: Number(phone.appVersion.versionCode), name: String(phone.appVersion.versionName || phone.appVersion.versionCode) }
      : null;
    if (phone.connected) {
      const dev = phone.device || {};
      const model = [dev.model, dev.android ? `Android ${dev.android}` : ''].filter(Boolean).join(' · ');
      const devCode = Number(dev.versionCode) || 0;
      const devVer = dev.versionName ? `v${dev.versionName}` : (devCode ? `v${devCode}` : '');
      const th = Math.round((phone.thresholdMs || (settingsDraft.phoneGuardSeconds || 4) * 1000) / 1000);
      box.append(el('div', { class: 'phone-state', text: `已绑定：${model || '手机'}${devVer ? ` · 手机端 ${devVer}` : ''}` }));
      box.append(el('div', { class: 'phone-note', text: `专注时手机解锁亮屏超过 ${th} 秒会自动息屏；现在${phone.focusing ? '正在专注监督' : '待命，开始专注后生效'}。` }));
      if (appVersion && devCode && devCode < appVersion.code) {
        box.append(el('div', { class: 'phone-note', text: `发现新版本 v${appVersion.name}，正在为手机自动下载更新；手机上会弹一次安装确认，点「更新」即可。` }));
      } else if (appVersion) {
        box.append(el('div', { class: 'phone-note', text: `手机端已是最新（v${appVersion.name}）；以后电脑版更新时，手机会自动跟着更新。` }));
      }
      if (phone.needAdmin) {
        box.append(el('div', { class: 'phone-note warn', text: '手机还没开启锁屏权限：请在手机「阿楷专注」里点「开启锁屏权限（必需）」。' }));
      }
      return;
    }
    const hosts = Array.isArray(phone.hosts) ? phone.hosts : [];
    const payload = phone.port > 0 && phone.token && hosts.length
      ? JSON.stringify({ v: 1, t: 'xq-phone', hosts, port: phone.port, token: phone.token })
      : '';
    if (!payload) {
      box.append(el('div', { class: 'phone-note', text: phone.error ? `配对服务未能启动：${phone.error}` : '正在准备配对服务…' }));
      return;
    }
    const canvas = el('canvas', { class: 'qr-canvas' });
    if (!drawQrCanvas(canvas, payload)) {
      box.append(el('div', { class: 'phone-note warn', text: '二维码生成失败，请刷新设置重试。' }));
      return;
    }
    box.append(
      canvas,
      el('div', { class: 'phone-state', text: '等待手机扫码绑定' }),
      el('div', { class: 'phone-note', text: '手机打开「阿楷专注」→ 点「扫二维码绑定电脑」→ 对准上面的二维码。' }),
      el('div', { class: 'phone-note', text: `电脑地址：${hosts[0]}:${phone.port}（手机和电脑需在同一 Wi‑Fi）` }),
      el('div', { class: 'phone-note', text: `绑定后手机端会自动跟随电脑版更新${appVersion ? `（当前安装包 v${appVersion.name}）` : ''}。` })
    );
  }

  function updatePhoneBox(force = false) {
    const box = $('settings-phone-box');
    if (!box) {
      phoneBoxKey = '';
      return;
    }
    const key = JSON.stringify([settingsDraft && settingsDraft.phoneGuardEnabled, snap && snap.phone]);
    if (!force && key === phoneBoxKey) return;
    phoneBoxKey = key;
    renderPhoneBoxInto(box);
  }

  async function renderSettings() {
    let cfg;
    try {
      cfg = await api.getConfig();
    } catch {
      return;
    }
    if (!cfg || currentPanel !== 'settings' || !sheetOpen) return;

    settingsDraft = {
      mode: cfg.mode || 'strict',
      soundEnabled: cfg.soundEnabled !== false,
      monitorEnabled: cfg.monitorEnabled !== false,
      autoLaunch: cfg.autoLaunch === true,
      roamEnabled: cfg.roamEnabled !== false,
      rhythmEnabled: cfg.rhythmEnabled !== false,
      phoneGuardEnabled: cfg.phoneGuardEnabled === true,
    };
    phoneBoxKey = '';

    const callNameInput = el('input', {
      class: 'text-input', attrs: { type: 'text', maxlength: '12', spellcheck: 'false' }, props: { value: cfg.callName || '嘿' },
    });
    const modeSeg = el('div', { class: 'seg' });
    const modeOptions = [['gentle', '温和'], ['strict', '严格'], ['lockdown', '强制']];
    const modeButtons = modeOptions.map(([value, label]) => {
      const button = el('button', {
        class: `seg-btn${value === settingsDraft.mode ? ' active' : ''}`,
        attrs: { type: 'button' }, text: label,
      });
      button.addEventListener('click', () => {
        settingsDraft.mode = value;
        for (const item of modeButtons) item.classList.toggle('active', item === button);
      });
      modeSeg.append(button);
      return button;
    });

    const numField = (label, value, min, max) => {
      const input = el('input', {
        class: 'num-input', attrs: { type: 'number', min: String(min), max: String(max), step: '1' }, props: { value: String(value) },
      });
      return { node: el('div', { class: 'mini-field' }, el('div', { class: 'mini-label', text: label }), input), input };
    };
    const breakField = numField('休息（分钟）', cfg.breakMinutes, 1, 30);
    const gentleField = numField('首次等待（秒）', cfg.gentleSeconds, 2, 20);
    const escalateField = numField('升级护盾（秒）', cfg.escalateSeconds, 3, 30);
    const phoneField = numField('亮屏容忍（秒）', cfg.phoneGuardSeconds || 4, 2, 30);

    const wakeInput = el('input', {
      class: 'text-input time-input', attrs: { type: 'time', step: '60' }, props: { value: cfg.wakeTime || '06:00' },
    });
    const tiredInput = el('input', {
      class: 'text-input time-input', attrs: { type: 'time', step: '60' }, props: { value: cfg.tiredTime || '22:00' },
    });
    const wakeNode = el('div', { class: 'mini-field' }, el('div', { class: 'mini-label', text: '起床时间' }), wakeInput);
    const tiredNode = el('div', { class: 'mini-field' }, el('div', { class: 'mini-label', text: '就寝提醒' }), tiredInput);
    const gapField = numField('两餐间隔（小时）', cfg.mealGapHours || 6, 3, 8);

    const toggleRow = (key, label, desc) => {
      const sw = el('button', {
        class: `switch${settingsDraft[key] ? ' on' : ''}`,
        attrs: { type: 'button', role: 'switch', 'aria-label': label, 'aria-checked': settingsDraft[key] ? 'true' : 'false' },
      });
      sw.addEventListener('click', () => {
        settingsDraft[key] = !settingsDraft[key];
        sw.classList.toggle('on', settingsDraft[key]);
        sw.setAttribute('aria-checked', settingsDraft[key] ? 'true' : 'false');
      });
      return el('div', { class: 'toggle-row' },
        el('div', {}, el('div', { class: 'toggle-label', text: label }), el('div', { class: 'toggle-desc', text: desc })),
        sw
      );
    };

    const monitorStatus = el('div', { class: 'monitor-status', attrs: { id: 'settings-monitor-status' }, text: monitorStatusText(snap) });

    const phoneToggle = toggleRow('phoneGuardEnabled', '手机专注监督', '手机装「阿楷专注」后扫下方二维码绑定。专注时手机解锁亮屏超过设定秒数，会自动息屏。');
    phoneToggle.querySelector('.switch').addEventListener('click', () => updatePhoneBox(true));
    const phoneBox = el('div', { class: 'phone-box', attrs: { id: 'settings-phone-box' } });
    const rhythmBox = el('div', { attrs: { id: 'settings-rhythm-box' } });

    const makeTextarea = (placeholder, value) => el('textarea', {
      class: 'textarea', attrs: { placeholder, spellcheck: 'false' }, props: { value: value || '' },
    });
    const blockedKw = makeTextarea('哔哩哔哩、youtube、微博……', (cfg.blockedKeywords || []).join('\n'));
    const whiteKw = makeTextarea('论文、网课、算法、教程……', (cfg.whitelistKeywords || []).join('\n'));
    const blockedProc = makeTextarea('steam、douyin、bilibili……', (cfg.blockedProcesses || []).join('\n'));
    const allowedProc = makeTextarea('qoder cn、code、zotero、winword……', (cfg.allowedProcesses || []).join('\n'));

    const statusEl = el('div', { class: 'save-status' });
    const collect = () => ({
      callName: callNameInput.value.trim() || '嘿',
      mode: settingsDraft.mode,
      breakMinutes: clampNumber(breakField.input.value, 1, 30, 5),
      gentleSeconds: clampNumber(gentleField.input.value, 2, 20, 4),
      escalateSeconds: clampNumber(escalateField.input.value, 3, 30, 7),
      soundEnabled: settingsDraft.soundEnabled,
      monitorEnabled: settingsDraft.monitorEnabled,
      autoLaunch: settingsDraft.autoLaunch,
      roamEnabled: settingsDraft.roamEnabled,
      rhythmEnabled: settingsDraft.rhythmEnabled,
      wakeTime: wakeInput.value || '06:00',
      tiredTime: tiredInput.value || '22:00',
      mealGapHours: clampNumber(gapField.input.value, 3, 8, 6),
      phoneGuardEnabled: settingsDraft.phoneGuardEnabled,
      phoneGuardSeconds: clampNumber(phoneField.input.value, 2, 30, 4),
      blockedKeywords: parseList(blockedKw.value),
      whitelistKeywords: parseList(whiteKw.value),
      blockedProcesses: parseList(blockedProc.value),
      allowedProcesses: parseList(allowedProc.value),
    });

    const saveBtn = el('button', {
      class: 'btn btn-primary', attrs: { type: 'button', id: 'settings-save' }, text: '保存设置',
    });
    let statusTimer = null;
    const flashStatus = (text, ok = true) => {
      statusEl.style.color = ok ? '#71835f' : '#a3483a';
      statusEl.textContent = text;
      if (statusTimer) clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { statusEl.textContent = ''; }, 2600);
    };
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      statusEl.style.color = '#98846e';
      statusEl.textContent = '保存中…';
      try {
        const saved = await api.saveConfig(collect());
        if (saved) {
          settingsDraft = {
            mode: saved.mode,
            soundEnabled: saved.soundEnabled !== false,
            monitorEnabled: saved.monitorEnabled !== false,
            autoLaunch: saved.autoLaunch === true,
            roamEnabled: saved.roamEnabled !== false,
            rhythmEnabled: saved.rhythmEnabled !== false,
            phoneGuardEnabled: saved.phoneGuardEnabled === true,
          };
          updatePhoneBox(true);
          flashStatus('已保存，下次提醒就按新设置来');
        } else {
          flashStatus('保存失败，请再试一次', false);
        }
      } catch {
        flashStatus('保存失败，请再试一次', false);
      }
      saveBtn.disabled = false;
    });

    const resetBtn = el('button', {
      class: 'btn btn-ghost', attrs: { type: 'button' }, text: '恢复默认规则',
    });
    resetBtn.addEventListener('click', async () => {
      resetBtn.disabled = true;
      try {
        const saved = await api.saveConfig({
          ...collect(),
          blockedKeywords: null,
          whitelistKeywords: null,
          blockedProcesses: null,
          allowedProcesses: null,
        });
        if (saved) {
          blockedKw.value = (saved.blockedKeywords || []).join('\n');
          whiteKw.value = (saved.whitelistKeywords || []).join('\n');
          blockedProc.value = (saved.blockedProcesses || []).join('\n');
          allowedProc.value = (saved.allowedProcesses || []).join('\n');
          flashStatus('已恢复默认规则');
        }
      } catch {
        flashStatus('恢复失败，请再试一次', false);
      }
      resetBtn.disabled = false;
    });

    sheetBody.append(
      el('div', { class: 'field' },
        el('div', { class: 'field-label' }, el('span', { text: '阿楷怎么称呼你' })),
        callNameInput
      ),
      el('div', { class: 'field' },
        el('div', { class: 'field-label' }, el('span', { text: '默认监督方式' })),
        modeSeg
      ),
      el('div', { class: 'settings-sub', text: '节奏' }),
      el('div', { class: 'mini-grid' }, breakField.node, gentleField.node, escalateField.node),
      el('div', { class: 'field-hint', text: '发现娱乐窗口后，等「首次等待」秒再提醒；严格模式下，提醒后「升级护盾」秒仍未离开就拉起护盾。' }),
      el('div', { class: 'settings-sub', text: '开关' }),
      toggleRow('soundEnabled', '环境拟音', '翻书、摘眼镜、脚步、舒气等轻微物理拟音，不含音乐旋律。'),
      toggleRow('monitorEnabled', '监督开关', '关闭后本轮不再识别娱乐窗口，计时照常。'),
      monitorStatus,
      toggleRow('roamEnabled', '自动走动', '阿楷会自己找空位、隔一阵横穿屏幕踱几步；遇到满屏文章时，会退到远角变小，不挡住文字。也可以随时按住他拖动。'),
      toggleRow('autoLaunch', '开机自动启动', '登录 Windows 后自动在桌面待命。'),
    );
    rhythmBox.appendChild(
      toggleRow('rhythmEnabled', '作息与三餐', '按本地时间过日子：早上起床洗漱后自己去点早餐；太久没吃会饿，会先停下专注去吃饭，吃完再继续；晚上到点会疲惫，然后按时睡觉。')
    );
    rhythmBox.appendChild(el('div', { class: 'mini-grid' }, wakeNode, tiredNode, gapField.node));
    rhythmBox.appendChild(el('div', { class: 'field-hint', text: '起床时间前后会有 15 分钟波动；醒着时超过「两餐间隔」没吃东西就算饿；到「就寝提醒」开始疲惫，一小时后睡着。' }));
    sheetBody.append(
      el('div', { class: 'settings-sub', text: '阿楷的作息' }),
      rhythmBox,
      el('div', { class: 'settings-sub', text: '手机专注监督' }),
      phoneToggle,
      el('div', { class: 'mini-grid' }, phoneField.node),
      el('div', { class: 'field-hint', text: '在手机上装好「阿楷专注」（安装包在电脑上阿楷的程序目录里），扫码绑定并开启锁屏权限。专注时手机解锁亮屏超过设定秒数就会自动息屏；休息和空闲不管。绑定后手机端会自动跟随电脑版更新：更新时手机弹一次「更新」确认，若提示「允许安装未知应用」，点允许即可。' }),
      phoneBox,
      el('div', { class: 'settings-sub', text: '识别规则' }),
      el('details', { class: 'rules' },
        el('summary', {}, '关键词与进程名单'),
        el('div', { class: 'rules-body' },
          el('div', { class: 'field-hint', text: '每行一个，也可以用逗号分隔。白名单优先于黑名单：例如「哔哩哔哩」被拦，但标题里带「论文」「教程」时算学习。' }),
          el('div', { class: 'field' }, el('div', { class: 'field-label' }, el('span', { text: '娱乐关键词（窗口标题包含就提醒）' })), blockedKw),
          el('div', { class: 'field' }, el('div', { class: 'field-label' }, el('span', { text: '学习白名单关键词（优先放行）' })), whiteKw),
          el('div', { class: 'field' }, el('div', { class: 'field-label' }, el('span', { text: '娱乐进程名' })), blockedProc),
          el('div', { class: 'field' }, el('div', { class: 'field-label' }, el('span', { text: '学习/工作进程（直接放行）' })), allowedProc)
        )
      ),
    );

    sheetFoot.append(
      el('div', { class: 'save-row' }, saveBtn, resetBtn),
      statusEl
    );
    sheetFoot.hidden = false;
    updatePhoneBox(true);
    if (pendingPanelSection === 'phone' || pendingPanelSection === 'rhythm') {
      const target = pendingPanelSection === 'phone' ? phoneBox : rhythmBox;
      pendingPanelSection = '';
      try {
        target.scrollIntoView({ block: 'start' });
      } catch { /* ignore */ }
      requestAnimationFrame(() => {
        try {
          target.scrollIntoView({ block: 'start' });
        } catch { /* ignore */ }
      });
    }
  }

  // ---------- State ----------
  function applyMotion(motion) {
    if (!motion) return;
    const rawScale = Number(motion.scale);
    const scale = Number.isFinite(rawScale) && rawScale > 0 ? Math.min(1, Math.max(0.28, rawScale)) : 1;
    const facing = motion.facing === 'left' ? 'left' : 'right';
    const walking = Boolean(motion.walking);
    const far = Boolean(motion.far);
    const back = Boolean(motion.back);
    if (
      scale === motionState.scale &&
      facing === motionState.facing &&
      walking === motionState.walking &&
      far === motionState.far &&
      back === motionState.back
    ) return;
    const wasWalking = motionState.walking;
    motionState = { walking, facing, scale, far, back };
    if (walking && !wasWalking) nextStepAt = Date.now() + 180;
    app.style.setProperty('--pet-scale', String(scale));
    app.dataset.far = far ? '1' : '0';
    petWrap.classList.toggle('facing-left', facing === 'left');
    petWrap.classList.toggle('moving', walking);
  }

  function applyState(next) {
    if (!next) return;
    snap = next;
    if (next.app && next.app.isDemo && !window.__buddyDemo) {
      window.__buddyDemo = {
        revealDock: (ms) => revealDock(Number(ms) || DOCK_AUTO_MS),
        hideDock: () => hideDockNow(),
      };
    }
    const prevPhase = lastPhase;
    lastPhase = next.phase;
    app.dataset.phase = next.phase;
    if (prevPhase && prevPhase !== next.phase && (next.phase === 'break' || next.phase === 'done')) {
      revealDock(DOCK_AUTO_MS);
    }

    const taskKey = next.session ? next.session.task : (next.lastCompleted ? next.lastCompleted.task : '');
    if (builtPhase !== next.phase || builtTask !== taskKey) {
      buildDock(next);
    }
    updateClock(next);

    quietChip.hidden = !(next.config && next.config.monitorEnabled === false && ['focusing', 'paused'].includes(next.phase));

    renderBubble(next);
    applyMotion(next.motion);
    if (next.outfit && next.outfit.currentId) setOutfit(next.outfit.currentId);
    const baseMood = next.bubble && next.bubble.mood;
    const walking = Boolean(next.motion && next.motion.walking);
    const walkMood = next.motion && next.motion.back ? 'walkAway' : 'walk';
    setMood(walking ? walkMood : baseMood);
    applyPose();

    if (modalOpen && !['focusing', 'paused'].includes(next.phase)) closeAbandonModal();

    const statusNode = $('settings-monitor-status');
    if (statusNode && sheetOpen && currentPanel === 'settings') {
      statusNode.textContent = monitorStatusText(next);
    }
    if (sheetOpen && currentPanel === 'settings') updatePhoneBox();
    if (sheetOpen && currentPanel === 'feed') updateFeedLive(next);
  }

  // ---------- Drag to move ----------
  function endDrag() {
    if (!drag) return;
    const wasActive = drag.active;
    try {
      if (drag.target && drag.target.releasePointerCapture) drag.target.releasePointerCapture(drag.pointerId);
    } catch { /* ignore */ }
    drag = null;
    document.body.classList.remove('dragging');
    petWrap.classList.remove('dragging');
    if (wasActive) {
      suppressClickUntil = Date.now() + 260;
      api.endDrag();
    }
  }

  function onDragPointerDown(event) {
    if (event.button !== 0 || drag) return;
    if (sheetOpen || modalOpen) return;
    drag = { pointerId: event.pointerId, startX: event.screenX, startY: event.screenY, active: false, target: event.currentTarget };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* ignore */ }
  }

  function onDragPointerMove(event) {
    if (!drag || event.pointerId !== drag.pointerId || drag.active) return;
    const dx = event.screenX - drag.startX;
    const dy = event.screenY - drag.startY;
    if (dx * dx + dy * dy < 25) return;
    drag.active = true;
    document.body.classList.add('dragging');
    petWrap.classList.add('dragging');
    petWrap.classList.remove('hand-hover');
    api.beginDrag().then((ok) => {
      if (!ok && drag && drag.active) {
        drag.active = false;
        document.body.classList.remove('dragging');
        petWrap.classList.remove('dragging');
      }
    }).catch(() => {});
    event.preventDefault();
  }

  function onDragPointerEnd(event) {
    if (!drag || (event && event.pointerId !== drag.pointerId)) return;
    endDrag();
  }

  // ---------- Events ----------
  function petBoxPoint(event) {
    const rect = petWrap.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    return { x: motionState.facing === 'left' ? 1 - nx : nx, y: ny };
  }

  function isOnHand(event) {
    const hotspots = window.PetHotspots;
    if (!hotspots) return false;
    const point = petBoxPoint(event);
    if (!point) return false;
    return hotspots.hitHand('idle', point.x, point.y);
  }

  bubble.addEventListener('click', () => api.petClick());
  petWrap.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    api.contextMenu();
  });
  function firePetTap(onHand) {
    if (onHand) api.petHandTap();
    else api.petClick();
  }
  // Single tap waits for the double-tap window to close, so the two can never both fire.
  const PET_TAP_DELAY_MS = 300;
  const PET_DOUBLE_TAP_MS = 300;
  function clearPendingPetTap() {
    if (!pendingPetTap) return;
    clearTimeout(pendingPetTap.timer);
    pendingPetTap = null;
  }
  petWrap.addEventListener('click', (event) => {
    if (Date.now() < suppressClickUntil) return;
    const now = Date.now();
    const onHand = isOnHand(event);
    if (pendingPetTap && now - pendingPetTap.at <= PET_DOUBLE_TAP_MS) {
      clearPendingPetTap();
      revealDock(DOCK_AUTO_MS);
      return;
    }
    if (pendingPetTap) {
      const prev = pendingPetTap;
      clearPendingPetTap();
      firePetTap(prev.onHand);
    }
    const tap = {
      at: now,
      onHand,
      timer: setTimeout(() => {
        if (pendingPetTap === tap) pendingPetTap = null;
        firePetTap(onHand);
      }, PET_TAP_DELAY_MS),
    };
    pendingPetTap = tap;
  });
  petWrap.addEventListener('pointermove', (event) => {
    petWrap.classList.toggle('hand-hover', !drag && isOnHand(event));
  });
  petWrap.addEventListener('pointerleave', () => petWrap.classList.remove('hand-hover'));
  petWrap.addEventListener('pointerdown', onDragPointerDown);
  dragHandle.addEventListener('pointerdown', onDragPointerDown);
  window.addEventListener('pointermove', onDragPointerMove);
  window.addEventListener('pointerup', onDragPointerEnd);
  window.addEventListener('pointercancel', onDragPointerEnd);
  window.addEventListener('mouseup', () => endDrag());
  window.addEventListener('blur', () => endDrag());
  sheetClose.addEventListener('click', closePanel);
  sheetWrap.addEventListener('click', (event) => {
    if (event.target === sheetWrap) closePanel();
  });
  modalCancel.addEventListener('click', closeAbandonModal);
  modalWrap.addEventListener('click', (event) => {
    if (event.target === modalWrap) closeAbandonModal();
  });
  modalConfirm.addEventListener('click', async () => {
    closeAbandonModal();
    await api.abandonFocus();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (modalOpen) closeAbandonModal();
    else if (sheetOpen) closePanel();
  });

  async function boot() {
    api.onPanel((message) => {
      if (!message || !message.panel) return;
      openPanel(message.panel, message);
    });
    api.onSelfOrder((message) => {
      if (!message || !message.itemId) return;
      runSelfOrder(message.itemId);
    });
    api.onState(applyState);

    try {
      const state = await api.getState();
      applyState(state);
    } catch {
      /* wait for the next state broadcast */
    }

    const outfitIds = snap && snap.outfit && Array.isArray(snap.outfit.outfits)
      ? snap.outfit.outfits.map((item) => item.id)
      : [];
    for (const id of outfitIds) {
      const image = new Image();
      image.src = `${OUTFIT_BASE}${id}.png`;
      const deskImage = new Image();
      deskImage.src = `${OUTFIT_BASE}${id}-desk.png`;
    }
    setInterval(() => {
      if (snap) updateClock(snap);
      if (!soundEnabled()) return;
      const now = Date.now();
      if ((currentMood === 'read' || currentMood === 'deskRead') && now >= nextFlipAt) {
        playFoley('flip');
        nextFlipAt = now + 4200 + Math.random() * 2600;
      }
      if (motionState.walking && now >= nextStepAt) {
        playFoley('steps');
        nextStepAt = now + 600;
      }
    }, 250);
  }

  boot();
})();
