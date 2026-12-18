/* =========================================================
   雷电爆裂火箭大鞭子 · ZZB 爆抽 PQH
   Canvas 2D mini-game. No dependencies, no external assets besides /assets.
   ========================================================= */
(function () {
  "use strict";

  /* ---------------------------------------------------------
     Constants
     --------------------------------------------------------- */
  const W = 1600;
  const H = 900;
  const TAU = Math.PI * 2;
  const GROUND = 792;

  const ROUND_TIME = 60;
  const MAX_HP = 19999;
  const COMBO_WINDOW = 2.25;
  const CHARGE_TIME = 0.9;
  const PERFECT = 0.985;

  const SWING_EXT = 0.125;
  const SWING_HOLD = 0.09;
  const SWING_RETRACT = 0.17;
  const SWING_DUR = SWING_EXT + SWING_HOLD + SWING_RETRACT;

  const ULT_DUR = 3.3;
  const ULT_FINAL = 2.34;

  const HERO_H = 566;
  const HERO_W = HERO_H * (1106 / 1767);
  const HERO_X = 140;
  const HERO_AX = 0.158;
  const HERO_AY = 0.274;

  const DUMMY_H = 470;
  const DUMMY_W = DUMMY_H * (1107 / 1423);
  const DUMMY_CX = 1226;
  const DUMMY_X = DUMMY_CX - DUMMY_W / 2;
  const DUMMY_Y = GROUND - DUMMY_H;

  const ULT_BTN = { x: 1428, y: 838, r: 54, hit: 66 };

  const FONT_CN = '"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans SC",sans-serif';
  const FONT_NUM = '"Bahnschrift","DIN Alternate","Arial Narrow","Microsoft YaHei",sans-serif';
  const FONT_DISPLAY = '"STHupo","华文琥珀","Microsoft YaHei",sans-serif';
  const FONT_BRUSH = '"STXingkai","华文行楷","Microsoft YaHei",sans-serif';

  const Sfx = window.SoundEngine;

  const PQH_LINES = [
    { at: 1.0, text: "就这？给木桩挠痒痒呢？" },
    { at: 0.8, text: "等等，你怎么还带蓄力的？" },
    { at: 0.6, text: "嘶——有点麻……" },
    { at: 0.4, text: "别抽了别抽了！我裂开了！" },
    { at: 0.2, text: "我投降！我认得你叫 ZZB！" },
    { at: 0.08, text: "要…要变成劈柴了……" }
  ];

  const HERO_MILESTONES = [
    { combo: 8, text: "ZZB：木桩，接招！" },
    { combo: 18, text: "ZZB：鞭子都抽热了！" },
    { combo: 32, text: "ZZB：还没完呢！" },
    { combo: 50, text: "ZZB：雷霆，听我号令！" }
  ];

  /* ---------------------------------------------------------
     DOM / canvas
     --------------------------------------------------------- */
  const canvas = document.getElementById("scene");
  const ctx = canvas.getContext("2d");
  const startScreen = document.getElementById("startScreen");
  const resultScreen = document.getElementById("resultScreen");
  const resultCard = document.getElementById("resultCard");
  const startBtn = document.getElementById("startBtn");
  const startBtnLabel = document.getElementById("startBtnLabel");
  const startBtnHint = document.getElementById("startBtnHint");
  const againBtn = document.getElementById("againBtn");
  const homeBtn = document.getElementById("homeBtn");
  const soundBtn = document.getElementById("soundBtn");
  const fullBtn = document.getElementById("fullBtn");
  const resKicker = document.getElementById("resKicker");
  const resTitle = document.getElementById("resTitle");
  const resRank = document.getElementById("resRank");
  const resRankName = document.getElementById("resRankName");
  const resQuote = document.getElementById("resQuote");
  const resTime = document.getElementById("resTime");
  const resDamage = document.getElementById("resDamage");
  const resCombo = document.getElementById("resCombo");
  const resUlt = document.getElementById("resUlt");

  let DPR = 1;

  function resizeCanvas() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  /* ---------------------------------------------------------
     Images
     --------------------------------------------------------- */
  const IMG = {};
  let whiteDummy = null;
  let loaded = false;

  function loadImages() {
    const list = [
      ["bg", "assets/bg.webp"],
      ["hero", "assets/zzb-cut.webp"],
      ["dummy", "assets/pqh-cut.webp"],
      ["rage", "assets/zzb-rage-cut.webp"],
      ["avatar", "assets/zzb-avatar.webp"]
    ];
    return Promise.all(list.map(function (entry) {
      return new Promise(function (resolve) {
        const img = new Image();
        img.onload = function () { IMG[entry[0]] = img; resolve({ key: entry[0], ok: true }); };
        img.onerror = function () { resolve({ key: entry[0], ok: false }); };
        img.src = entry[1];
      });
    })).then(function (results) {
      const failed = results.filter(function (r) { return !r.ok; });
      if (failed.length) {
        startBtnHint.textContent = "素材加载失败：" + failed.map(function (f) { return f.key; }).join(", ");
        return false;
      }
      const d = IMG.dummy;
      const c = document.createElement("canvas");
      c.width = d.naturalWidth;
      c.height = d.naturalHeight;
      const cx = c.getContext("2d");
      cx.drawImage(d, 0, 0);
      cx.globalCompositeOperation = "source-atop";
      cx.fillStyle = "#ffffff";
      cx.fillRect(0, 0, c.width, c.height);
      whiteDummy = c;
      return true;
    });
  }

  /* ---------------------------------------------------------
     State
     --------------------------------------------------------- */
  const G = {
    state: "loading", // loading | menu | playing | ultimate | ending | result
    timeScale: 1,
    time: 0,
    anim: 0,
    roundTime: ROUND_TIME,
    battleTime: 0,
    hp: MAX_HP,
    hpShown: MAX_HP,
    combo: 0,
    maxCombo: 0,
    lastHitAt: -99,
    comboPopAt: -99,
    rage: 0,
    ults: 0,
    totalDamage: 0,
    rageReadyAnnounced: false,
    charge: { active: false, start: 0, value: 0, full: false, fxTimer: 0 },
    held: new Set(),
    swings: [],
    particles: [],
    rings: [],
    texts: [],
    bolts: [],
    dummyHit: { t: -99, power: 0, dir: 1 },
    shake: 0,
    flash: { r: 255, g: 255, b: 255, a: 0, decay: 10 },
    ult: null,
    endReason: null,
    endAt: 0,
    endStartedAt: 0,
    pqhQuote: { text: "", start: -99, until: -99 },
    heroQuote: { text: "", start: -99, until: -99 },
    quoteIndex: 0,
    heroMilestoneSaid: {},
    pointer: { x: W / 2, y: H / 2, inside: false },
    ambient: { nextAt: 1.5, boltUntil: -1, seed: 1, x: 1200, flash: 0 },
    reduceMotion: !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches),
    debug: new URLSearchParams(window.location.search).has("debug")
  };

  /* ---------------------------------------------------------
     Small helpers
     --------------------------------------------------------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rand(a, b) { if (b === undefined) { b = a; a = 0; } return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function easeInCubic(t) { t = clamp(t, 0, 1); return t * t * t; }
  function easeOutBack(t) {
    t = clamp(t, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
  function hash(n) {
    const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
    return s - Math.floor(s);
  }
  function formatInt(n) {
    return Math.round(n).toLocaleString("en-US");
  }
  function roundRectPath(c, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function heroBob() {
    return Math.sin(G.anim * 2.15) * 4 + Math.sin(G.anim * 1.2 + 1.3) * 2;
  }
  function getAnchor() {
    return {
      x: HERO_X + HERO_W * HERO_AX,
      y: GROUND - HERO_H + HERO_H * HERO_AY + heroBob()
    };
  }
  function bezPoint(A, C1, C2, B, t) {
    const mt = 1 - t;
    const a = mt * mt * mt, b = 3 * mt * mt * t, c = 3 * mt * t * t, d = t * t * t;
    return {
      x: a * A.x + b * C1.x + c * C2.x + d * B.x,
      y: a * A.y + b * C1.y + c * C2.y + d * B.y
    };
  }
  function makeBoltPoints(x1, y1, x2, y2, seed, jitter, segments) {
    let s = Math.abs(Math.floor(seed)) % 2147483646 + 1;
    function rnd() {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    }
    const pts = [[x1, y1]];
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const off = (rnd() * 2 - 1) * jitter * Math.sin(Math.PI * t);
      pts.push([x1 + dx * t + nx * off, y1 + dy * t + ny * off]);
    }
    pts.push([x2, y2]);
    return pts;
  }
  function strokePolyline(c, pts) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.stroke();
  }
  function drawBoltDirect(x1, y1, x2, y2, seed, jitter, segments, color, lw, glow) {
    const pts = makeBoltPoints(x1, y1, x2, y2, seed, jitter, segments);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    if (glow) {
      ctx.shadowColor = "#68b8ff";
      ctx.shadowBlur = 18;
    }
    strokePolyline(ctx, pts);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,.86)";
    ctx.lineWidth = Math.max(0.8, lw * 0.38);
    strokePolyline(ctx, pts);
    ctx.restore();
  }

  /* ---------------------------------------------------------
     Input / battle state helpers
     --------------------------------------------------------- */
  function sayPqh(text, duration) {
    G.pqhQuote = { text: text, start: G.time, until: G.time + duration };
  }
  function sayHero(text, duration) {
    G.heroQuote = { text: text, start: G.time, until: G.time + duration };
  }

  function resetRun() {
    cancelInputs();
    G.time = 0;
    G.roundTime = ROUND_TIME;
    G.battleTime = 0;
    G.hp = MAX_HP;
    G.hpShown = MAX_HP;
    G.combo = 0;
    G.maxCombo = 0;
    G.lastHitAt = -99;
    G.comboPopAt = -99;
    G.rage = 0;
    G.ults = 0;
    G.totalDamage = 0;
    G.rageReadyAnnounced = false;
    G.swings.length = 0;
    G.particles.length = 0;
    G.rings.length = 0;
    G.texts.length = 0;
    G.bolts.length = 0;
    G.dummyHit = { t: -99, power: 0, dir: 1 };
    G.shake = 0;
    G.flash = { r: 255, g: 255, b: 255, a: 0, decay: 10 };
    G.ult = null;
    G.endReason = null;
    G.endAt = 0;
    G.endStartedAt = 0;
    G.quoteIndex = 0;
    G.heroMilestoneSaid = {};
    G.pqhQuote = { text: "", start: -99, until: -99 };
    G.heroQuote = { text: "", start: -99, until: -99 };
    G.ambient.nextAt = G.anim + 2.2;
    G.ambient.boltUntil = -1;
    G.ambient.flash = 0;
    if (Sfx) Sfx.cancelCharge();
  }

  function cancelInputs() {
    G.held.clear();
    G.charge.active = false;
    G.charge.value = 0;
    G.charge.full = false;
    if (Sfx) Sfx.cancelCharge();
  }

  function blurActive() {
    try {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    } catch (e) { /* ignore */ }
  }

  function startGame() {
    if (!loaded || (G.state !== "menu" && G.state !== "result")) return;
    if (Sfx) { Sfx.ensure(); Sfx.click(); }
    blurActive();
    startScreen.classList.add("hidden");
    resultScreen.classList.add("hidden");
    resetRun();
    G.state = "playing";
    sayPqh(PQH_LINES[0].text, 3.4);
  }

  function goHome() {
    if (G.state !== "result") return;
    if (Sfx) Sfx.click();
    blurActive();
    resultScreen.classList.add("hidden");
    resetRun();
    G.state = "menu";
    startScreen.classList.remove("hidden");
  }

  function pressCharge(source) {
    if (G.state !== "playing") return;
    G.held.add(source);
    if (!G.charge.active) {
      G.charge.active = true;
      G.charge.start = G.time;
      G.charge.value = 0;
      G.charge.full = false;
      G.charge.fxTimer = 0;
      if (Sfx) { Sfx.ensure(); Sfx.chargeStart(); }
    }
  }

  function releaseCharge(source) {
    if (!G.held.has(source)) return;
    G.held.delete(source);
    if (G.held.size > 0) return;
    if (!G.charge.active) return;
    const heldFor = Math.max(0, G.time - G.charge.start);
    G.charge.active = false;
    G.charge.value = 0;
    G.charge.full = false;
    if (Sfx) Sfx.cancelCharge();
    if (G.state !== "playing") return;
    fireSwing(heldFor);
  }

  function pickTarget() {
    return {
      x: DUMMY_X + DUMMY_W * rand(0.33, 0.67),
      y: DUMMY_Y + DUMMY_H * rand(0.32, 0.58)
    };
  }

  function fireSwing(heldFor) {
    const power = clamp(heldFor / CHARGE_TIME, 0, 1);
    let kind;
    if (power >= PERFECT) kind = "perfect";
    else if (power >= 0.18) kind = "charged";
    else kind = "quick";
    const target = pickTarget();
    G.swings.push({
      start: G.time,
      power: power,
      kind: kind,
      target: target,
      seed: Math.random() * 100000 + 1,
      resolved: false,
      isUlt: false
    });
    if (Sfx) Sfx.whipWhoosh(power);
  }

  function pushUltSwing(target, kind) {
    G.swings.push({
      start: G.time,
      power: 1,
      kind: kind || "ult",
      target: { x: target.x, y: target.y },
      seed: Math.random() * 100000 + 1,
      resolved: true,
      isUlt: true
    });
  }

  function triggerUlt() {
    if (G.state !== "playing" || G.rage < 100) return;
    cancelInputs();
    G.swings.length = 0;
    G.rageReadyAnnounced = false;
    G.ults++;
    G.state = "ultimate";
    const targets = [];
    for (let i = 0; i < 7; i++) {
      targets.push({
        x: DUMMY_X + DUMMY_W * rand(0.28, 0.72),
        y: DUMMY_Y + DUMMY_H * rand(0.28, 0.62)
      });
    }
    const hitTimes = [0.64, 0.85, 1.06, 1.27, 1.48, 1.69, 1.9];
    G.ult = {
      t: 0,
      nextHit: 0,
      hitTimes: hitTimes,
      targets: targets,
      finalDone: false,
      finalAt: ULT_FINAL,
      seed: Math.random() * 10000 + 1
    };
    if (Sfx) { Sfx.ensure(); Sfx.ultStart(); }
    triggerFlash(150, 215, 255, 0.16, 8);
    addShake(6);
  }

  function addShake(v) {
    if (G.reduceMotion) v *= 0.25;
    G.shake = Math.min(24, Math.max(G.shake, v));
  }

  function triggerFlash(r, g, b, a, decay) {
    if (G.reduceMotion) a *= 0.35;
    if (a > G.flash.a) G.flash = { r: r, g: g, b: b, a: a, decay: decay };
  }

  /* ---------------------------------------------------------
     Combat numbers
     --------------------------------------------------------- */
  function getDamageSpec(kind, power) {
    switch (kind) {
      case "quick":
        return { base: 70, label: "", size: 38, color: "#f6fcff", stroke: "#051a3a", glow: "#63b6ff", life: 0.8 };
      case "charged":
        return {
          base: 140 + 300 * power,
          label: power > 0.8 ? "爆抽!!" : "爆抽!",
          size: 46 + Math.round(8 * power),
          color: "#a8edff", stroke: "#03204a", glow: "#42b8ff", life: 0.95
        };
      case "perfect":
        return { base: 560, label: "完美爆裂!!", size: 66, color: "#ffe35c", stroke: "#3a1200", glow: "#ff9d26", life: 1.12 };
      case "ult":
        return { base: 360, label: "", size: 40, color: "#fff2d2", stroke: "#2a1200", glow: "#ffa73a", life: 0.9 };
      case "ultFinal":
        return { base: 760, label: "爆裂!!!", size: 86, color: "#ffe35c", stroke: "#3a0c00", glow: "#ff7a1f", life: 1.35 };
      default:
        return { base: 1, label: "", size: 40, color: "#fff", stroke: "#000", glow: "#fff", life: 0.8 };
    }
  }

  function addDamageText(x, y, amount, spec) {
    if (amount <= 0) return;
    G.texts.push({
      x: x + rand(-38, 38),
      y: y - 24 + rand(-8, 8),
      tx: x,
      ty: y,
      text: "-" + formatInt(amount),
      label: spec.label,
      size: spec.size,
      color: spec.color,
      stroke: spec.stroke,
      glow: spec.glow,
      age: 0,
      life: spec.life || 0.95,
      drift: rand(-18, 18)
    });
    if (G.texts.length > 32) G.texts.shift();
  }

  function updatePqhMood() {
    const ratio = G.hp / MAX_HP;
    while (G.quoteIndex < PQH_LINES.length - 1 && ratio <= PQH_LINES[G.quoteIndex + 1].at) {
      G.quoteIndex++;
      sayPqh(PQH_LINES[G.quoteIndex].text, 3.0);
    }
  }

  function applyDamage(kind, power, target, opts) {
    opts = opts || {};
    const spec = getDamageSpec(kind, power);
    if (G.hp <= 0) return { raw: 0, spec: spec, mult: 1 };

    const continuing = G.combo > 0 && (G.state === "ultimate" || G.time - G.lastHitAt <= COMBO_WINDOW);
    G.combo = continuing ? G.combo + 1 : 1;
    if (G.combo > G.maxCombo) G.maxCombo = G.combo;
    G.lastHitAt = G.time;
    G.comboPopAt = G.time;

    const mult = 1 + Math.min(G.combo, 80) * 0.008;
    let raw = spec.base * mult;
    if (!opts.fixed) raw *= 0.95 + Math.random() * 0.1;
    raw = Math.max(1, Math.round(raw));

    const before = G.hp;
    G.hp = Math.max(0, G.hp - raw);
    G.totalDamage += Math.min(before, raw);

    // Rage only grows from normal whip hits.
    if (kind === "quick" || kind === "charged" || kind === "perfect") {
      const gain = kind === "perfect" ? 14 : kind === "charged" ? Math.round(4 + power * 6) : 3;
      G.rage = Math.min(100, G.rage + gain);
      if (G.rage >= 100 && !G.rageReadyAnnounced) {
        G.rageReadyAnnounced = true;
        if (Sfx) Sfx.ready();
        sayHero("ZZB：奥义就绪，木桩受死！", 2.8);
      } else if (G.rage < 100) {
        G.rageReadyAnnounced = false;
      }
    }

    if (G.state === "playing") {
      for (let i = 0; i < HERO_MILESTONES.length; i++) {
        const m = HERO_MILESTONES[i];
        if (G.combo === m.combo && !G.heroMilestoneSaid[m.combo]) {
          G.heroMilestoneSaid[m.combo] = true;
          sayHero(m.text, 2.6);
        }
      }
    }

    addDamageText(target.x, target.y, raw, spec);
    updatePqhMood();

    if (G.hp <= 0 && G.state === "playing") {
      beginEnding("win");
    }
    return { raw: raw, spec: spec, mult: mult };
  }

  function resolveSwing(s) {
    s.resolved = true;
    if (G.state !== "playing") return;
    const res = applyDamage(s.kind, s.power, s.target, {});
    if (res.raw <= 0) return;
    spawnImpactFX(s.target.x, s.target.y, s.power, s.kind, res);
    if (Sfx) {
      Sfx.hitWood(s.power);
      if (s.kind === "perfect") {
        Sfx.hitPerfect();
        Sfx.thunder(0.03, 0.16);
      }
    }
  }

  function strikeUlt(index) {
    const u = G.ult;
    if (!u) return;
    const target = u.targets[index];
    const res = applyDamage("ult", 1, target, {});
    pushUltSwing(target, "ult");
    spawnImpactFX(target.x, target.y, 1, "ult", res);
    addShake(10 + index);
    if (Sfx) Sfx.ultHit(index);
  }

  function ultimateFinalBlast() {
    const u = G.ult;
    if (!u) return;
    const target = { x: DUMMY_CX, y: DUMMY_Y + DUMMY_H * 0.44 };
    const res = applyDamage("ultFinal", 1, target, {});
    pushUltSwing({ x: target.x - 20, y: target.y - 15 }, "ultFinal");
    pushUltSwing({ x: target.x + 25, y: target.y + 10 }, "ultFinal");
    spawnImpactFX(target.x, target.y, 1, "ultFinal", res);
    G.bolts.push({
      x1: DUMMY_CX + rand(-120, 120), y1: -30, x2: target.x, y2: target.y,
      seed: Math.random() * 10000 + 1, jitter: 80, life: 0.42, maxLife: 0.42,
      color: "rgba(220,244,255,.95)", lw: 4.2
    });
    triggerFlash(255, 242, 208, 0.46, 5.5);
    addShake(22);
    if (Sfx) Sfx.ultFinal();
  }

  function finishUltimate() {
    if (!G.ult) return;
    G.ult = null;
    G.charge.active = false;
    G.charge.value = 0;
    G.held.clear();
    if (G.hp <= 0) {
      beginEnding("win");
      return;
    }
    G.state = "playing";
    G.rage = 0;
    G.rageReadyAnnounced = false;
    G.lastHitAt = G.time;
    sayPqh(pick(["pqh：刚才那是什么？我眼前一黑……", "pqh：别、别再用那招了！", "pqh：我木纹都吓乱了！"]), 2.4);
    if (Sfx) Sfx.click();
  }

  function beginEnding(reason) {
    if (G.state === "ending" || G.state === "result") return;
    cancelInputs();
    G.state = "ending";
    G.endReason = reason;
    G.endStartedAt = G.time;
    G.endAt = G.time + (reason === "win" ? 1.05 : 0.9);
    G.ult = null;
    if (Sfx) Sfx.cancelCharge();
    if (reason === "win") {
      if (Sfx) Sfx.ko();
      triggerFlash(255, 232, 185, 0.3, 5);
    } else {
      if (Sfx) Sfx.fail();
    }
  }

  /* ---------------------------------------------------------
     Particles / effects
     --------------------------------------------------------- */
  function addParticle(p) {
    if (G.particles.length >= 560) return;
    if (p.maxLife == null) p.maxLife = p.life;
    G.particles.push(p);
  }

  function spawnRing(x, y, r0, r1, life, rgb, lw) {
    G.rings.push({ x: x, y: y, r0: r0, r1: r1, life: life, age: 0, rgb: rgb, lw: lw });
    if (G.rings.length > 28) G.rings.shift();
  }

  function spawnSparks(x, y, count, colors, speedMin, speedMax, lifeMin, lifeMax, sizeMin, sizeMax, gravity) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const speed = rand(speedMin, speedMax);
      const life = rand(lifeMin, lifeMax);
      addParticle({
        kind: "spark",
        x: x + rand(-12, 12), y: y + rand(-12, 12),
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - rand(0, 140),
        gravity: gravity == null ? 760 : gravity, drag: 1.7,
        life: life, maxLife: life, size: rand(sizeMin, sizeMax), color: pick(colors)
      });
    }
  }

  function spawnWoodChips(x, y, count) {
    const colors = ["#d59654", "#b8783f", "#e4b06b", "#8f5a2f", "#c88945"];
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + rand(-1.45, 1.45);
      const speed = rand(160, 650);
      const life = rand(0.75, 1.5);
      addParticle({
        kind: "wood",
        x: x + rand(-20, 20), y: y + rand(-20, 20),
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - rand(30, 160),
        gravity: 1500, drag: 0.5,
        life: life, maxLife: life,
        size: rand(10, 24), color: pick(colors),
        rot: rand(0, TAU), rotV: rand(-12, 12),
        bounce: 0
      });
    }
  }

  function spawnFire(x, y, count, power) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const speed = rand(30, 230 * Math.min(2, power));
      const life = rand(0.28, 0.66);
      addParticle({
        kind: "fire",
        x: x + rand(-18, 18), y: y + rand(-18, 18),
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - rand(20, 130),
        gravity: -150, drag: 2.3,
        life: life, maxLife: life,
        size: rand(9, 24) * Math.min(1.9, power),
        color: pick(["#ff8a1f", "#ffb52c", "#ff5b1a", "#ffe98a", "#ffd23f"])
      });
    }
  }

  function spawnSmoke(x, y, count) {
    for (let i = 0; i < count; i++) {
      const life = rand(0.5, 1.0);
      addParticle({
        kind: "smoke",
        x: x + rand(-26, 26), y: y + rand(-20, 20),
        vx: rand(-45, 45), vy: rand(-90, -25),
        gravity: -18, drag: 1.2,
        life: life, maxLife: life,
        size: rand(16, 34),
        color: pick(["#8d96b5", "#6e7899", "#a8afc7"])
      });
    }
  }

  function spawnChargeParticle() {
    const A = getAnchor();
    const p = G.charge.value;
    const life = rand(0.25, 0.55);
    const angle = rand(0, TAU);
    const dist = rand(18, 44 + 34 * p);
    addParticle({
      kind: "charge",
      x: A.x + Math.cos(angle) * dist, y: A.y + Math.sin(angle) * dist,
      vx: rand(-18, 18) + Math.cos(angle) * 25 * p,
      vy: rand(-90, -30) - 50 * p,
      gravity: -25, drag: 1.0,
      life: life, maxLife: life,
      size: rand(1.4, 3.6) + 2 * p,
      color: p > 0.62 ? pick(["#ffe26a", "#ffb13b", "#aef2ff"]) : pick(["#8fe8ff", "#c9f8ff", "#5ec6ff"])
    });
  }

  function spawnImpactFX(x, y, power, kind, res) {
    const isPerfect = kind === "perfect";
    const isUlt = kind === "ult";
    const isFinal = kind === "ultFinal";
    const P = isFinal ? 2.2 : isPerfect ? 1.38 : isUlt ? 1.15 : 0.55 + power * 0.55;

    G.dummyHit = { t: G.time, power: P, dir: 1 };

    // Shock rings
    spawnRing(x, y, 16, 96 + 76 * P, 0.3, isFinal || isPerfect ? "255,205,95" : "125,225,255", 4 + 4 * P);
    spawnRing(x, y, 8, 170 + 130 * P, 0.45, isFinal ? "255,130,50" : "80,170,255", 3 + 3 * P);
    if (isPerfect || isFinal) spawnRing(x, y, 28, 250 * P, 0.56, "255,165,65", 5 + 3 * P);

    // Sparks
    const sparkColors = isFinal || isPerfect
      ? ["#fff6c0", "#ffd23f", "#ff9d3c", "#8fe9ff", "#ffffff"]
      : isUlt ? ["#fff2c8", "#ffd27a", "#9feaff", "#ffffff"]
        : ["#d9f7ff", "#ffffff", "#7fdfff", "#5ab4ff"];
    spawnSparks(x, y, Math.round((10 + 28 * P) * (isFinal ? 1.7 : 1)), sparkColors, 160, 560 + 280 * P, 0.26, 0.7, 2, 4.2, 900);

    // Wood chips
    spawnWoodChips(x, y, Math.round((4 + 8 * P) * (isFinal ? 2.0 : 1)));

    // Fire + smoke for heavy hits
    if (isPerfect || isFinal) spawnFire(x, y, Math.round(13 + 18 * P), P);
    spawnSmoke(x, y, Math.round(2 + 4 * P));

    // Impact lightning forks
    const forkCount = isFinal ? 5 : isUlt ? 2 : isPerfect ? 3 : 0;
    for (let i = 0; i < forkCount; i++) {
      const a = rand(0, TAU);
      const len = rand(70, 170) * (isFinal ? 1.6 : 1);
      G.bolts.push({
        x1: x, y1: y,
        x2: x + Math.cos(a) * len, y2: y + Math.sin(a) * len * 0.7,
        seed: Math.random() * 10000 + 1, jitter: 24, life: 0.22, maxLife: 0.22,
        color: isFinal || isPerfect ? "rgba(255,225,150,.95)" : "rgba(205,242,255,.92)",
        lw: 2.2
      });
    }
    if (G.bolts.length > 26) G.bolts.splice(0, G.bolts.length - 26);

    addShake(isFinal ? 22 : isPerfect ? 12 : isUlt ? 6 : 3.2 + 5 * power);
    if (isFinal) {
      triggerFlash(255, 242, 208, 0.44, 5.5);
    } else if (isPerfect) {
      triggerFlash(255, 214, 120, 0.17, 9);
    }
  }

  /* ---------------------------------------------------------
     Main update
     --------------------------------------------------------- */
  function updateEffects(dt) {
    // flash & shake
    if (G.flash.a > 0) G.flash.a = Math.max(0, G.flash.a - G.flash.decay * dt);
    if (G.shake > 0.05) {
      G.shake *= Math.exp(-dt * 8);
      if (G.shake < 0.06) G.shake = 0;
    } else {
      G.shake = 0;
    }

    // delayed HP bar
    if (G.hpShown > G.hp) {
      G.hpShown = Math.max(G.hp, G.hpShown - Math.max((G.hpShown - G.hp) * dt * 4.5, 28 * dt));
    } else {
      G.hpShown = G.hp;
    }

    // ambient storm
    if (G.anim >= G.ambient.nextAt) {
      G.ambient.boltUntil = G.anim + 0.26;
      G.ambient.seed = Math.random() * 10000 + 1;
      G.ambient.x = rand(260, 1380);
      G.ambient.nextAt = G.anim + rand(5.5, 10.5);
      G.ambient.flash = 1;
    }
    if (G.ambient.flash > 0) G.ambient.flash = Math.max(0, G.ambient.flash - dt * 4.2);

    // charge particles
    if (G.charge.active && G.state === "playing") {
      G.charge.fxTimer -= dt;
      if (G.charge.fxTimer <= 0) {
        spawnChargeParticle();
        if (G.charge.value > 0.55) spawnChargeParticle();
        const interval = 0.055 - 0.022 * G.charge.value;
        G.charge.fxTimer = Math.max(0.018, interval);
      }
    }

    // particles
    for (let i = G.particles.length - 1; i >= 0; i--) {
      const p = G.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        G.particles.splice(i, 1);
        continue;
      }
      p.vy += (p.gravity || 0) * dt;
      const drag = Math.exp(-(p.drag || 0) * dt);
      p.vx *= drag;
      p.vy *= p.kind === "smoke" ? Math.exp(-(p.drag || 0) * 0.5 * dt) : drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.rotV) p.rot += p.rotV * dt;
      if (p.kind === "wood" && p.y > GROUND + 6 && p.vy > 0) {
        p.y = GROUND + 6;
        p.vy *= -0.32;
        p.vx *= 0.62;
        p.rotV *= 0.55;
      }
    }

    // rings
    for (let i = G.rings.length - 1; i >= 0; i--) {
      const r = G.rings[i];
      r.age += dt;
      if (r.age >= r.life) G.rings.splice(i, 1);
    }

    // bolts
    for (let i = G.bolts.length - 1; i >= 0; i--) {
      const b = G.bolts[i];
      b.life -= dt;
      if (b.life <= 0) G.bolts.splice(i, 1);
    }

    // damage numbers
    for (let i = G.texts.length - 1; i >= 0; i--) {
      const t = G.texts[i];
      t.age += dt;
      if (t.age >= t.life) G.texts.splice(i, 1);
    }

    // expired swings
    if (G.swings.length) {
      G.swings = G.swings.filter(function (s) { return G.time - s.start < SWING_DUR + 0.08; });
    }
  }

  function processSwingImpacts() {
    for (let i = 0; i < G.swings.length; i++) {
      const s = G.swings[i];
      if (!s.resolved && G.time >= s.start + SWING_EXT) {
        if (G.state === "playing") resolveSwing(s);
        else s.resolved = true;
      }
    }
  }

  function updatePlaying(dt) {
    G.roundTime -= dt;
    G.battleTime += dt;
    if (G.roundTime <= 0) {
      G.roundTime = 0;
      beginEnding("lose");
      return;
    }
    if (G.charge.active) {
      G.charge.value = clamp((G.time - G.charge.start) / CHARGE_TIME, 0, 1);
      if (G.charge.value >= 1 && !G.charge.full) {
        G.charge.full = true;
        if (Sfx) Sfx.chargeFull();
        addShake(2.2);
      }
    }
    if (G.combo > 0 && G.time - G.lastHitAt > COMBO_WINDOW) {
      G.combo = 0;
    }
    processSwingImpacts();
  }

  function updateUltimate(dt) {
    const u = G.ult;
    if (!u) {
      G.state = "playing";
      return;
    }
    u.t += dt;
    while (u.nextHit < u.hitTimes.length && u.t >= u.hitTimes[u.nextHit]) {
      strikeUlt(u.nextHit);
      u.nextHit++;
    }
    if (!u.finalDone && u.t >= u.finalAt) {
      u.finalDone = true;
      ultimateFinalBlast();
    }
    if (u.t >= ULT_DUR) finishUltimate();
  }

  function updateEnding(dt) {
    for (let i = 0; i < G.swings.length; i++) {
      const s = G.swings[i];
      if (!s.resolved && G.time >= s.start + SWING_EXT) s.resolved = true;
    }
    if (G.time >= G.endAt) {
      showResult(G.endReason === "win" && G.hp <= 0);
    }
  }

  function showResult(win) {
    if (G.state === "result") return;
    if (!win) win = G.endReason === "win" && G.hp <= 0;
    G.state = "result";
    cancelInputs();
    G.swings.length = 0;
    G.ult = null;
    G.rageReadyAnnounced = false;

    const used = G.battleTime;
    let rank = "D";
    let rankName = "手速告急";
    if (win) {
      if (used <= 34) { rank = "S"; rankName = "雷霆主宰"; }
      else if (used <= 46) { rank = "A"; rankName = "爆抽达人"; }
      else { rank = "B"; rankName = "木桩克星"; }
    }

    resultCard.dataset.rank = rank;
    resultCard.classList.toggle("is-lose", !win);
    resKicker.textContent = win ? "MISSION COMPLETE · 木桩击破" : "TIME UP · 挑战失败";
    resTitle.textContent = win ? "PQH 木桩，击破！" : "时间到，PQH 还在嘴硬";
    resRank.textContent = rank;
    resRankName.textContent = rankName;
    resTime.innerHTML = used.toFixed(1) + "<small>秒</small>";
    resDamage.textContent = formatInt(G.totalDamage);
    resCombo.textContent = "×" + G.maxCombo;
    resUlt.textContent = "×" + G.ults;

    if (win) {
      if (rank === "S") resQuote.textContent = "pqh：我裂开了，但我不服…… ZZB 的鞭子实在太快了！";
      else if (rank === "A") resQuote.textContent = "pqh：说好的只抽一下呢？我选择投降。";
      else resQuote.textContent = "pqh：好险，差一点我就真成劈柴了……";
    } else {
      resQuote.textContent = "pqh：就这？木桩都替你着急。再来一次，让我看看你的全力！";
    }

    startScreen.classList.add("hidden");
    resultScreen.classList.remove("hidden");
  }

  /* ---------------------------------------------------------
     Drawing helpers
     --------------------------------------------------------- */
  function drawGroundShadow(cx, rx, ry, strength) {
    ctx.save();
    ctx.translate(cx, GROUND + 10);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, "rgba(0,0,0," + strength + ")");
    g.addColorStop(0.55, "rgba(0,0,0," + (strength * 0.55) + ")");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawImageCoverCrop(img, sx, sy, sw, sh, dx, dy, dw, dh) {
    const scale = Math.max(dw / sw, dh / sh);
    const cw = dw / scale, ch = dh / scale;
    const cx = sx + (sw - cw) / 2, cy = sy + (sh - ch) / 2;
    ctx.drawImage(img, cx, cy, cw, ch, dx, dy, dw, dh);
  }

  /* -------------------------- background -------------------------- */
  function drawBackground() {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const p = G.pointer;
    const mx = p.inside ? (p.x / W - 0.5) : 0;
    const my = p.inside ? (p.y / H - 0.5) : 0;
    const zoom = 1.065;
    const dw = W * zoom, dh = H * zoom;
    const dx = -(dw - W) / 2 - mx * 12;
    const dy = -(dh - H) / 2 - my * 8;

    if (IMG.bg) ctx.drawImage(IMG.bg, dx, dy, dw, dh);
    else { ctx.fillStyle = "#07112b"; ctx.fillRect(0, 0, W, H); }

    // ambient storm flash
    if (G.ambient.flash > 0) {
      ctx.fillStyle = "rgba(140,190,255," + (G.ambient.flash * 0.1) + ")";
      ctx.fillRect(0, 0, W, H);
    }

    // ambient bolt
    if (G.anim < G.ambient.boltUntil) {
      const remain = G.ambient.boltUntil - G.anim;
      const alpha = Math.min(1, remain / 0.07) * (0.65 + 0.35 * Math.abs(Math.sin(remain * 95)));
      const tx = G.ambient.x - 90 + hash(G.ambient.seed) * 180;
      drawBoltDirect(G.ambient.x, -30, tx, 460, G.ambient.seed, 52, 12, "rgba(190,228,255," + (alpha * 0.8) + ")", 2.5, true);
      drawBoltDirect(G.ambient.x, 120, tx + 150, 380, G.ambient.seed + 13, 36, 8, "rgba(160,215,255," + (alpha * 0.45) + ")", 1.6, false);
    }

    // rain
    ctx.save();
    ctx.strokeStyle = "rgba(172,216,255,.22)";
    ctx.lineWidth = 1.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    const RAIN = 66;
    for (let i = 0; i < RAIN; i++) {
      const r1 = hash(i * 3.11 + 2.7), r2 = hash(i * 7.73 + 9.1), r3 = hash(i * 1.37 + 4.4);
      const speed = 620 + r2 * 650;
      const y = ((r3 * H + G.anim * speed) % (H + 150)) - 110;
      const x = ((r1 * (W + 260)) - y * 0.24 + W + 260) % (W + 260) - 80;
      const len = 18 + r2 * 16;
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.24, y + len);
    }
    ctx.stroke();
    ctx.restore();

    // top scrim for HUD
    let g = ctx.createLinearGradient(0, 0, 0, 230);
    g.addColorStop(0, "rgba(2,6,22,.73)");
    g.addColorStop(0.55, "rgba(2,6,22,.3)");
    g.addColorStop(1, "rgba(2,6,22,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, 230);

    // bottom scrim for HUD
    g = ctx.createLinearGradient(0, 610, 0, H);
    g.addColorStop(0, "rgba(2,4,16,0)");
    g.addColorStop(0.56, "rgba(2,4,16,.5)");
    g.addColorStop(1, "rgba(1,3,12,.93)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 610, W, 290);

    // vignette
    g = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.26, W / 2, H * 0.52, H * 0.82);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.72, "rgba(0,0,8,.16)");
    g.addColorStop(1, "rgba(0,0,8,.58)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawAmbientMotes() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 26; i++) {
      const r1 = hash(i * 4.37 + 1.1), r2 = hash(i * 2.71 + 5.3), r3 = hash(i * 9.17 + 0.7);
      const x = 130 + r1 * (W - 260);
      const y = GROUND - 10 - ((r2 * 430 + G.anim * (10 + r3 * 20)) % 450);
      const tw = 0.35 + 0.35 * Math.sin(G.anim * 1.9 + i * 1.7);
      const col = r3 > 0.48 ? "255,186,86" : "118,211,255";
      ctx.fillStyle = "rgba(" + col + "," + (0.15 + 0.35 * tw) + ")";
      ctx.beginPath();
      ctx.arc(x, y, 1.2 + r3 * 1.7, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /* -------------------------- characters -------------------------- */
  function drawHero() {
    const bob = heroBob();
    const x = HERO_X;
    const y = GROUND - HERO_H + bob;

    drawGroundShadow(HERO_X + HERO_W * 0.56, 190, 34, 0.56);

    // gold aura when the ultimate is ready
    if (G.rage >= 100 && G.state === "playing") {
      const pulse = 0.5 + 0.5 * Math.sin(G.anim * 5);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(HERO_X + HERO_W * 0.55, y + HERO_H * 0.62, 20, HERO_X + HERO_W * 0.55, y + HERO_H * 0.62, 320);
      g.addColorStop(0, "rgba(255,190,70," + (0.12 + 0.08 * pulse) + ")");
      g.addColorStop(0.5, "rgba(255,135,40,.07)");
      g.addColorStop(1, "rgba(255,120,20,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(HERO_X + HERO_W * 0.55, y + HERO_H * 0.62, 320, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    if (IMG.hero) ctx.drawImage(IMG.hero, x, y, HERO_W, HERO_H);
  }

  function drawDummy() {
    const age = G.time - G.dummyHit.t;
    let rot = 0, ox = 0, sx = 1, sy = 1;
    if (age >= 0 && age < 0.8) {
      const e = Math.exp(-age * 8.4);
      rot = Math.sin(age * 40) * 0.075 * G.dummyHit.power * e;
      ox = Math.sin(age * 46 + 0.5) * 16 * G.dummyHit.power * e;
      sy = 1 - 0.055 * Math.sin(age * 52) * G.dummyHit.power * e;
      sx = 1 + 0.032 * Math.sin(age * 52) * G.dummyHit.power * e;
    }
    if (G.reduceMotion) { rot *= 0.35; ox *= 0.35; sy = 1 + (sy - 1) * 0.35; sx = 1 + (sx - 1) * 0.35; }

    const lowTremble = G.hp > 0 && G.hp / MAX_HP < 0.22 && G.state !== "result"
      ? Math.sin(G.anim * 36) * 1.25
      : 0;

    drawGroundShadow(DUMMY_CX, 170, 30, 0.5);

    ctx.save();
    ctx.translate(DUMMY_CX + ox + lowTremble, GROUND + 4);
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    if (IMG.dummy) ctx.drawImage(IMG.dummy, -DUMMY_W / 2, -DUMMY_H, DUMMY_W, DUMMY_H);

    if (age >= 0 && age < 0.24 && whiteDummy) {
      const flash = Math.pow(1 - age / 0.24, 2) * Math.min(0.92, 0.35 + G.dummyHit.power * 0.38);
      ctx.globalAlpha = flash;
      ctx.drawImage(whiteDummy, -DUMMY_W / 2, -DUMMY_H, DUMMY_W, DUMMY_H);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /* -------------------------- charge aura -------------------------- */
  function drawChargeAura() {
    if (G.state !== "playing" || !G.charge.active) return;
    const A = getAnchor();
    const p = G.charge.value;
    const pulse = 0.5 + 0.5 * Math.sin(G.anim * 19);
    const R = 46 + 62 * p + 10 * pulse;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // soft radial glow
    let g = ctx.createRadialGradient(A.x, A.y, 0, A.x, A.y, R);
    g.addColorStop(0, "rgba(255,255,255," + (0.5 + 0.4 * p) + ")");
    g.addColorStop(0.24, "rgba(112,221,255," + (0.38 + 0.3 * p) + ")");
    g.addColorStop(0.6, "rgba(50,130,255," + (0.12 + 0.1 * p) + ")");
    g.addColorStop(1, "rgba(30,70,220,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(A.x, A.y, R, 0, TAU);
    ctx.fill();

    // spinning energy arcs
    ctx.lineCap = "round";
    ctx.lineWidth = 3 + 3 * p;
    ctx.strokeStyle = "rgba(173,241,255," + (0.28 + 0.55 * p) + ")";
    for (let k = 0; k < 2; k++) {
      const st = G.anim * (2.2 + 4 * p) + k * 2.4;
      ctx.beginPath();
      ctx.arc(A.x, A.y, 34 + 30 * p + 6 * pulse, st, st + 0.9 + 1.3 * p);
      ctx.stroke();
    }

    // gold ring at full charge
    if (p >= PERFECT) {
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = "rgba(255,224,105," + (0.7 + 0.25 * pulse) + ")";
      ctx.shadowColor = "#ffb23a";
      ctx.shadowBlur = 20;
      for (let k = 0; k < 3; k++) {
        const st = -G.anim * 5.2 + k * (TAU / 3);
        ctx.beginPath();
        ctx.arc(A.x, A.y, 72 + 5 * pulse, st, st + 1.25);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    }

    // electrical licks
    if (p > 0.35) {
      const fs = Math.floor(G.anim * 22);
      for (let k = 0; k < 2; k++) {
        const ang = (k === 0 ? -0.7 : 2.3) + (hash(fs * 3.1 + k * 9.7) - 0.5) * 0.9;
        const len = 44 + 70 * p + 30 * hash(fs * 1.7 + k * 4.3);
        drawBoltDirect(
          A.x, A.y,
          A.x + Math.cos(ang) * len, A.y + Math.sin(ang) * len * 0.8,
          fs * 7.3 + k * 3.9, 16, 5,
          "rgba(195,243,255," + (0.35 + 0.5 * p) + ")", 2 + 1.5 * p, true
        );
      }
    }
    ctx.restore();
  }

  /* -------------------------- whip -------------------------- */
  function drawSwings() {
    if (!G.swings.length) return;
    const frame = Math.floor(G.time * 28);
    const A = getAnchor();

    for (let si = 0; si < G.swings.length; si++) {
      const s = G.swings[si];
      const age = G.time - s.start;
      if (age < 0) continue;
      const B = s.target;
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const lift = 178 + 86 * s.power + (s.isUlt ? 92 : 0);
      const topY = Math.min(A.y, B.y) - lift;
      const C1 = { x: A.x + dx * 0.22, y: topY };
      const C2 = { x: B.x - dx * 0.26, y: topY + lift * 0.08 };

      let u;
      if (age < SWING_EXT) u = easeOutCubic(age / SWING_EXT);
      else if (age < SWING_EXT + SWING_HOLD) u = 1;
      else u = 1 - easeInCubic((age - SWING_EXT - SWING_HOLD) / SWING_RETRACT);
      if (u <= 0.012) continue;

      const N = 18;
      const pts = [];
      const wob = (2.6 + 8.5 * s.power + (s.isUlt ? 5.5 : 0));
      for (let i = 0; i <= N; i++) {
        const tt = (i / N) * u;
        const P = bezPoint(A, C1, C2, B, tt);
        const taper = Math.sin(Math.PI * (i / N));
        const jx = (hash(s.seed * 0.013 + i * 3.17 + frame * 5.71) - 0.5) * 2 * wob * 0.42 * taper;
        const jy = (hash(s.seed * 0.017 + i * 5.31 + frame * 2.63) - 0.5) * 2 * wob * 1.15 * taper;
        pts.push([P.x + jx, P.y + jy]);
      }
      const tip = pts[pts.length - 1];
      const tipP = bezPoint(A, C1, C2, B, u);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      // wide blue glow
      const glowW = 7 + 6.5 * s.power + (s.isUlt ? 5 : 0);
      ctx.strokeStyle = "rgba(45,145,255," + (0.18 + 0.08 * Math.sin(G.anim * 30 + si)) + ")";
      ctx.lineWidth = glowW * 2.7;
      ctx.shadowColor = "#3b9dff";
      ctx.shadowBlur = 28 + 16 * s.power;
      strokePolyline(ctx, pts);
      ctx.shadowBlur = 0;

      // rocket fire under-glow
      if (s.power > 0.36 || s.isUlt) {
        ctx.strokeStyle = "rgba(255,112,28," + (0.22 + 0.32 * s.power) + ")";
        ctx.lineWidth = glowW * 1.75;
        strokePolyline(ctx, pts);
      }

      // main gradient electrical lash
      const grad = ctx.createLinearGradient(A.x, A.y, B.x, B.y);
      if (s.isUlt) {
        grad.addColorStop(0, "#9ff2ff");
        grad.addColorStop(0.36, "#ffffff");
        grad.addColorStop(0.7, "#ffd45a");
        grad.addColorStop(1, "#ff5d1e");
      } else if (s.power >= PERFECT) {
        grad.addColorStop(0, "#8fe6ff");
        grad.addColorStop(0.42, "#ffffff");
        grad.addColorStop(0.76, "#ffe064");
        grad.addColorStop(1, "#ff9b32");
      } else {
        grad.addColorStop(0, "#4aa6ff");
        grad.addColorStop(0.5, "#c9f3ff");
        grad.addColorStop(1, "#ffffff");
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = glowW;
      strokePolyline(ctx, pts);

      // white hot core
      ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.lineWidth = Math.max(1.7, glowW * 0.28);
      strokePolyline(ctx, pts);

      // lightning forks
      const forks = 1 + Math.round(s.power * 2) + (s.isUlt ? 1 : 0);
      if (u > 0.3) {
        for (let k = 0; k < forks; k++) {
          const t0 = 0.22 + 0.58 * hash(s.seed * 0.031 + k * 4.71);
          if (t0 > u * 0.9) continue;
          const P0 = bezPoint(A, C1, C2, B, t0);
          const baseAng = Math.atan2(B.y - P0.y, B.x - P0.x);
          const ang = baseAng + (hash(s.seed * 0.023 + k * 7.3 + frame * 1.37) - 0.5) * 2.1;
          const len = 56 + 110 * s.power + 90 * hash(s.seed * 0.011 + k * 2.53);
          drawBoltDirect(
            P0.x, P0.y,
            P0.x + Math.cos(ang) * len, P0.y + Math.sin(ang) * len * 0.72,
            s.seed + k * 31 + frame * 5.3, 24, 5,
            "rgba(202,242,255," + (0.42 + 0.38 * s.power) + ")",
            1.6 + 1.3 * s.power, true
          );
        }
      }

      // tip flare
      const flareR = 14 + 28 * s.power + (s.isUlt ? 8 : 0);
      const tg = ctx.createRadialGradient(tip[0], tip[1], 0, tip[0], tip[1], flareR);
      tg.addColorStop(0, "rgba(255,255,255,.95)");
      tg.addColorStop(0.3, s.power >= 0.8 || s.isUlt ? "rgba(255,214,105,.65)" : "rgba(150,232,255,.6)");
      tg.addColorStop(1, "rgba(60,150,255,0)");
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.arc(tip[0], tip[1], flareR, 0, TAU);
      ctx.fill();

      // energetic coil around the dummy while the lash is attached
      const attached = age >= SWING_EXT && age < SWING_EXT + SWING_HOLD + 0.06 && u > 0.5;
      if (attached) {
        const coilA = 0.55 * (1 - clamp((age - (SWING_EXT + SWING_HOLD)) / 0.12, 0, 1));
        ctx.lineWidth = 4.5 + 2.5 * s.power;
        ctx.strokeStyle = s.isUlt || s.power >= PERFECT
          ? "rgba(255,220,120," + coilA + ")"
          : "rgba(170,240,255," + coilA + ")";
        ctx.shadowColor = s.isUlt || s.power >= PERFECT ? "#ffb23a" : "#6fd4ff";
        ctx.shadowBlur = 18;
        for (let k = 0; k < 2; k++) {
          const st = G.anim * 11 + k * 2.6;
          ctx.beginPath();
          ctx.ellipse(DUMMY_CX, B.y + 24, 186 + k * 9, 30 + k * 5, -0.13, st, st + 1.85);
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
      }

      ctx.restore();

      // soft core dot for the tip
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ctx.beginPath();
      ctx.arc(tipP.x + (tip[0] - tipP.x), tipP.y + (tip[1] - tipP.y), 2.2 + 2.2 * s.power, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /* -------------------------- bolts, rings, particles -------------------------- */
  function drawBolts() {
    if (!G.bolts.length) return;
    for (let i = 0; i < G.bolts.length; i++) {
      const b = G.bolts[i];
      const age = b.maxLife - b.life;
      const alpha = clamp(b.life / b.maxLife, 0, 1) * (0.65 + 0.35 * Math.abs(Math.sin(age * 80 + i)));
      ctx.save();
      ctx.globalAlpha = alpha;
      drawBoltDirect(b.x1, b.y1, b.x2, b.y2, b.seed + Math.floor(G.time * 25), b.jitter, 9, b.color, b.lw, true);
      ctx.restore();
    }
  }

  function drawRings() {
    if (!G.rings.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < G.rings.length; i++) {
      const r = G.rings[i];
      const k = clamp(r.age / r.life, 0, 1);
      const radius = lerp(r.r0, r.r1, easeOutCubic(k));
      const alpha = (1 - k) * (1 - k);
      ctx.strokeStyle = "rgba(" + r.rgb + "," + (alpha * 0.85) + ")";
      ctx.lineWidth = Math.max(1, r.lw * (1 - 0.7 * k));
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, radius, radius * 0.72, -0.12, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles() {
    if (!G.particles.length) return;
    for (let i = 0; i < G.particles.length; i++) {
      const p = G.particles[i];
      const fade = Math.min(1, p.life / (p.maxLife * 0.42));

      if (p.kind === "spark") {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.026, p.y - p.vy * 0.026);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === "fire") {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.45 + 0.55 * fade), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = fade * 0.8;
        ctx.fillStyle = "#fff3c9";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.32 * fade, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === "wood") {
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life / (p.maxLife * 0.24));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot || 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size * 0.24, p.size, p.size * 0.48);
        ctx.strokeStyle = "rgba(66,33,10,.6)";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(-p.size / 2, -p.size * 0.24, p.size, p.size * 0.48);
        ctx.strokeStyle = "rgba(255,230,170,.32)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-p.size * 0.35, -p.size * 0.08);
        ctx.lineTo(p.size * 0.3, -p.size * 0.08);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === "smoke") {
        ctx.save();
        ctx.globalAlpha = fade * 0.3;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.18 - 0.35 * fade), 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === "charge") {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade * 0.9;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * fade), 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  function drawDamageTexts() {
    if (!G.texts.length) return;
    for (let i = 0; i < G.texts.length; i++) {
      const t = G.texts[i];
      const k = clamp(t.age / t.life, 0, 1);
      const rise = easeOutCubic(clamp(t.age / (t.life * 0.78), 0, 1));
      const alpha = k > 0.72 ? 1 - (k - 0.72) / 0.28 : 1;
      const pop = 1 + 0.34 * Math.exp(-t.age * 22);
      const x = t.x + t.drift * easeOutCubic(k) + Math.sin(t.age * 55) * 2.2 * Math.exp(-t.age * 9);
      const y = t.y - 66 * rise;

      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.translate(x, y);
      ctx.scale(pop, pop);
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.lineJoin = "round";

      // main number
      ctx.font = "900 " + t.size + "px " + FONT_NUM;
      ctx.shadowColor = t.glow;
      ctx.shadowBlur = t.size * 0.3;
      ctx.strokeStyle = t.stroke;
      ctx.lineWidth = Math.max(5, t.size * 0.17);
      ctx.strokeText(t.text, 0, 0);
      ctx.shadowBlur = 0;
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);

      // special label above
      if (t.label) {
        const lf = Math.max(18, t.size * 0.36);
        ctx.font = "900 " + lf + "px " + FONT_CN;
        ctx.lineWidth = Math.max(3.5, lf * 0.19);
        ctx.strokeStyle = "rgba(3,12,36,.92)";
        ctx.strokeText(t.label, 0, -t.size * 0.8);
        ctx.fillStyle = t.color;
        ctx.fillText(t.label, 0, -t.size * 0.8);
      }
      ctx.restore();
    }
  }

  /* -------------------------- speech bubbles -------------------------- */
  function drawBubbleEntity(q, cx, bottom, tailRight) {
    const now = G.time;
    if (!q.text || now < q.start || now > q.until) return;
    const age = now - q.start;
    const remain = q.until - now;
    const alpha = Math.min(1, age / 0.15, remain / 0.28);
    if (alpha <= 0) return;
    const pop = 0.84 + 0.16 * easeOutBack(Math.min(1, age / 0.24));

    const fontSize = 20;
    ctx.save();
    ctx.font = "800 " + fontSize + "px " + FONT_CN;
    const tw = ctx.measureText(q.text).width;
    const bw = tw + 46, bh = 54;

    ctx.globalAlpha = alpha;
    ctx.translate(cx, bottom);
    ctx.rotate(tailRight ? -0.03 : 0.025);
    ctx.scale(pop, pop);

    // bubble
    ctx.shadowColor = "rgba(0,0,0,.4)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = "#fffdf2";
    roundRectPath(ctx, -bw / 2, -bh, bw, bh, 18);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // tail
    const tailX = tailRight ? bw * 0.27 : -bw * 0.27;
    ctx.beginPath();
    ctx.moveTo(tailX - 13, -3);
    ctx.lineTo(tailX + 13, -3);
    ctx.lineTo(tailX + (tailRight ? 8 : -8), 17);
    ctx.closePath();
    ctx.fillStyle = "#fffdf2";
    ctx.fill();

    // faint inner outline
    roundRectPath(ctx, -bw / 2, -bh, bw, bh, 18);
    ctx.strokeStyle = "rgba(10,25,55,.16)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // text
    ctx.fillStyle = "#2d2110";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(q.text, 0, -bh / 2 + 1);
    ctx.restore();
  }

  function drawSpeechBubbles() {
    drawBubbleEntity(G.heroQuote, HERO_X + HERO_W * 0.73, GROUND - HERO_H + heroBob() - 10, false);
    drawBubbleEntity(G.pqhQuote, DUMMY_CX, DUMMY_Y - 10, true);
  }

  /* -------------------------- HUD -------------------------- */
  function timeText() {
    const remain = Math.max(0, G.roundTime);
    const t10 = Math.floor(remain * 10 + 0.0001);
    const m = Math.floor(t10 / 600);
    const s = ((t10 % 600) / 10).toFixed(1).padStart(4, "0");
    return String(m).padStart(2, "0") + ":" + s;
  }

  function drawHUD() {
    ctx.save();
    ctx.textBaseline = "alphabetic";

    // player plate
    roundRectPath(ctx, 24, 18, 338, 82, 22);
    ctx.fillStyle = "rgba(4,14,40,.58)";
    ctx.fill();
    ctx.strokeStyle = "rgba(117,198,255,.22)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // avatar
    ctx.save();
    ctx.beginPath();
    ctx.arc(66, 59, 31, 0, TAU);
    ctx.clip();
    if (IMG.avatar) ctx.drawImage(IMG.avatar, 35, 28, 62, 62);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(66, 59, 34, 0, TAU);
    ctx.strokeStyle = "rgba(113,212,255,.35)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(66, 59, 31, 0, TAU);
    ctx.strokeStyle = "#ffd66b";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 28px " + FONT_NUM;
    ctx.fillText("ZZB", 111, 55);
    ctx.fillStyle = "#a8d8ff";
    ctx.font = "600 13.5px " + FONT_CN;
    ctx.fillText("雷电鞭术大师", 111, 77);

    // timer
    const remain = Math.max(0, G.roundTime);
    const danger = remain <= 10 && G.state === "playing";
    const pulse = danger ? 0.72 + 0.28 * Math.sin(G.anim * 13) : 1;
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(178,220,255,.8)";
    ctx.font = "600 14px " + FONT_CN;
    ctx.fillText("剩余时间", 800, 27);
    ctx.fillStyle = danger ? "rgba(255,105,120," + pulse + ")" : "#ffffff";
    ctx.shadowColor = danger ? "rgba(255,65,88,.85)" : "rgba(82,176,255,.65)";
    ctx.shadowBlur = 18;
    ctx.font = "700 46px " + FONT_NUM;
    ctx.fillText(timeText(), 800, 72);
    ctx.shadowBlur = 0;

    // HP header
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffd9a3";
    ctx.font = "800 17px " + FONT_CN;
    ctx.fillText("PQH 木桩", 590, 88);
    ctx.textAlign = "right";
    ctx.fillStyle = "#eaf6ff";
    ctx.font = "600 16px " + FONT_NUM;
    ctx.fillText(formatInt(Math.ceil(G.hp)) + " / " + formatInt(MAX_HP), 1010, 88);

    // HP track
    const hx = 590, hy = 96, hw = 420, hh = 20;
    roundRectPath(ctx, hx, hy, hw, hh, 10);
    ctx.fillStyle = "rgba(2,8,24,.8)";
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, hx, hy, hw, hh, 10);
    ctx.clip();
    const shownRatio = clamp(Math.max(G.hp, G.hpShown) / MAX_HP, 0, 1);
    const ratio = clamp(G.hp / MAX_HP, 0, 1);
    ctx.fillStyle = "rgba(255,190,90,.62)";
    ctx.fillRect(hx, hy, hw * shownRatio, hh);
    const hg = ctx.createLinearGradient(hx, 0, hx + hw, 0);
    hg.addColorStop(0, "#ffb238");
    hg.addColorStop(0.55, "#ff7a34");
    hg.addColorStop(1, "#ff3f58");
    ctx.fillStyle = hg;
    ctx.fillRect(hx, hy, hw * ratio, hh);
    ctx.fillStyle = "rgba(255,255,255,.16)";
    ctx.fillRect(hx, hy + 1.5, hw * ratio, 4);
    ctx.restore();

    // HP segment marks
    for (let i = 1; i < 10; i++) {
      ctx.fillStyle = "rgba(2,8,24,.35)";
      ctx.fillRect(hx + (hw / 10) * i - 1, hy, 2, hh);
    }
    roundRectPath(ctx, hx, hy, hw, hh, 10);
    ctx.strokeStyle = "rgba(134,208,255,.32)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // combo
    if (G.combo >= 2) drawCombo();

    // charge meter
    drawChargeBar();

    // ultimate button
    drawUltButton();

    // stats
    drawStats();

    ctx.restore();
  }

  function drawCombo() {
    const combo = G.combo;
    const age = Math.max(0, G.time - G.comboPopAt);
    const pop = 1 + 0.3 * Math.exp(-age * 22);
    let color = "#8fe6ff";
    if (combo >= 40) color = "#ffb347";
    else if (combo >= 25) color = "#ffe45c";
    else if (combo >= 12) color = "#bdf5ff";

    ctx.save();
    ctx.translate(42, 140);
    ctx.scale(pop, pop);
    ctx.translate(-42, -140);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = "800 20px " + FONT_CN;
    ctx.fillStyle = "rgba(185,230,255,.85)";
    ctx.fillText("连击", 44, 142);

    const numTxt = "× " + combo;
    ctx.font = "800 66px " + FONT_NUM;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(3,10,30,.92)";
    ctx.lineWidth = 9;
    ctx.strokeText(numTxt, 40, 202);
    const gr = ctx.createLinearGradient(40, 140, 270, 206);
    gr.addColorStop(0, "#ffffff");
    gr.addColorStop(0.55, color);
    gr.addColorStop(1, combo >= 40 ? "#ff7a22" : color);
    ctx.fillStyle = gr;
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.fillText(numTxt, 40, 202);
    ctx.shadowBlur = 0;

    ctx.font = "600 14px " + FONT_CN;
    ctx.fillStyle = color;
    ctx.fillText("伤害加成 +" + Math.round(Math.min(combo, 80) * 0.8) + "%", 46, 224);
    ctx.restore();
  }

  function drawChargeBar() {
    const w = 430, h = 24, x = 585, y = 842;
    const active = G.charge.active;
    const p = active ? G.charge.value : 0;
    const full = active && p >= PERFECT;

    roundRectPath(ctx, x, y, w, h, 12);
    ctx.fillStyle = "rgba(3,10,30,.84)";
    ctx.fill();

    ctx.save();
    roundRectPath(ctx, x, y, w, h, 12);
    ctx.clip();
    // gold "perfect" zone
    ctx.fillStyle = "rgba(255,205,80,.16)";
    ctx.fillRect(x + w * 0.86, y, w * 0.14, h);
    // fill
    if (p > 0.001) {
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, "#2f8cff");
      g.addColorStop(0.5, "#5fdcff");
      g.addColorStop(0.84, "#ffe45c");
      g.addColorStop(1, "#ff8a1f");
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w * p, h);
      if (full) {
        ctx.fillStyle = "rgba(255,255,255," + (0.15 + 0.15 * Math.sin(G.anim * 24)) + ")";
        ctx.fillRect(x, y, w, h);
      }
    }
    // threshold tick
    ctx.fillStyle = "rgba(255,255,255,.4)";
    ctx.fillRect(x + w * PERFECT - 1, y, 2, h);
    // sheen
    ctx.fillStyle = "rgba(255,255,255,.12)";
    ctx.fillRect(x, y, w, 5);
    ctx.restore();

    roundRectPath(ctx, x, y, w, h, 12);
    ctx.strokeStyle = full ? "rgba(255,226,120,.9)" : "rgba(120,200,255,.32)";
    ctx.lineWidth = full ? 2 : 1.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.font = "800 16px " + FONT_CN;
    ctx.fillStyle = "#dff4ff";
    ctx.fillText("爆裂蓄力", x, y - 10);

    let status, scol;
    if (!active) {
      status = "按住蓄力 · 松开爆抽";
      scol = "rgba(181,218,250,.8)";
    } else if (full) {
      status = "MAX！快松开！";
      scol = "#ffe45c";
    } else if (p < 0.18) {
      status = "轻点也能抽";
      scol = "#9fdcff";
    } else {
      status = "蓄力中 " + Math.round(p * 100) + "%";
      scol = "#9fdcff";
    }
    ctx.textAlign = "right";
    ctx.font = "700 16px " + FONT_CN;
    ctx.fillStyle = scol;
    if (full) {
      ctx.shadowColor = "rgba(255,180,40,.8)";
      ctx.shadowBlur = 14;
    }
    ctx.fillText(status, x + w, y - 10);
    ctx.shadowBlur = 0;

    // percent inside bar
    if (active) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 14px " + FONT_NUM;
      ctx.fillStyle = "rgba(4,16,40,.85)";
      ctx.fillText(Math.round(p * 100) + "%", x + w / 2, y + h / 2 + 1);
      ctx.textBaseline = "alphabetic";
    }
  }

  function drawUltButton() {
    const bx = ULT_BTN.x, by = ULT_BTN.y, r = ULT_BTN.r;
    const ready = G.rage >= 100;
    const hover = G.state === "playing" && G.pointer.inside &&
      Math.hypot(G.pointer.x - bx, G.pointer.y - by) <= ULT_BTN.hit;

    ctx.save();

    // glow
    if (ready) {
      const pulse = 0.5 + 0.5 * Math.sin(G.anim * 6);
      const g = ctx.createRadialGradient(bx, by, r * 0.6, bx, by, r + 46 + 12 * pulse);
      g.addColorStop(0, "rgba(255,205,80," + (0.42 + 0.24 * pulse) + ")");
      g.addColorStop(0.45, "rgba(255,130,30,.24)");
      g.addColorStop(1, "rgba(255,90,20,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, r + 64, 0, TAU);
      ctx.fill();
    }

    // base disk
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, TAU);
    if (ready) {
      const g = ctx.createLinearGradient(bx, by - r, bx, by + r);
      g.addColorStop(0, "#fff5b0");
      g.addColorStop(0.48, "#ffb92e");
      g.addColorStop(1, "#ff641d");
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = "rgba(5,16,44,.86)";
    }
    ctx.fill();

    // ring track
    ctx.beginPath();
    ctx.arc(bx, by, r + 7, 0, TAU);
    ctx.strokeStyle = ready ? "rgba(255,220,120,.25)" : "rgba(100,180,255,.16)";
    ctx.lineWidth = 5;
    ctx.stroke();

    // progress ring
    ctx.beginPath();
    ctx.arc(bx, by, r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(G.rage / 100, 0, 1));
    ctx.strokeStyle = ready ? "#ffe66d" : "#62cfff";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.shadowColor = ready ? "#ffbb33" : "#3b9dff";
    ctx.shadowBlur = ready ? 18 : 8;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // border
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, TAU);
    ctx.strokeStyle = ready ? "rgba(255,250,220,.92)" : "rgba(118,196,255,.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // key badge
    const kx = bx + r * 0.72, ky = by - r * 0.72;
    ctx.beginPath();
    ctx.arc(kx, ky, 15, 0, TAU);
    ctx.fillStyle = "rgba(3,10,28,.92)";
    ctx.fill();
    ctx.strokeStyle = ready ? "#ffe66d" : "rgba(140,210,255,.5)";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 16px " + FONT_NUM;
    ctx.fillStyle = ready ? "#ffe66d" : "#cfeaff";
    ctx.fillText("E", kx, ky + 1);

    // labels
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (ready) {
      ctx.fillStyle = "#3b1a00";
      ctx.font = "900 22px " + FONT_CN;
      ctx.fillText("奥义", bx, by - 9);
      ctx.font = "800 13px " + FONT_CN;
      ctx.fillText("就绪！", bx, by + 15);
    } else {
      ctx.fillStyle = "#dff4ff";
      ctx.font = "900 20px " + FONT_CN;
      ctx.fillText("奥义", bx, by - 10);
      ctx.fillStyle = "#8fe2ff";
      ctx.font = "700 18px " + FONT_NUM;
      ctx.fillText(Math.floor(G.rage) + "%", bx, by + 15);
    }
    ctx.restore();

    if (hover && ready) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, r + 14, 0, TAU);
      ctx.strokeStyle = "rgba(255,240,190,.55)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawStats() {
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = "600 14px " + FONT_CN;
    ctx.fillStyle = "rgba(172,214,250,.8)";
    ctx.fillText("总伤害", 36, 833);
    ctx.font = "700 24px " + FONT_NUM;
    ctx.fillStyle = "#f2fbff";
    ctx.fillText(formatInt(G.totalDamage), 36, 860);

    ctx.font = "600 14px " + FONT_CN;
    ctx.fillStyle = "rgba(172,214,250,.8)";
    ctx.fillText("最高连击", 212, 833);
    ctx.font = "700 24px " + FONT_NUM;
    ctx.fillStyle = "#f2fbff";
    ctx.fillText("× " + G.maxCombo, 212, 860);
  }

  /* -------------------------- ultimate cut-in -------------------------- */
  function drawUltOverlay() {
    const u = G.ult;
    if (!u) return;
    const t = u.t;
    const fadeIn = clamp(t / 0.26, 0, 1);
    const fadeOut = clamp((t - (ULT_DUR - 0.36)) / 0.36, 0, 1);
    const a = clamp(fadeIn * (1 - fadeOut), 0, 1);
    if (a <= 0.001) return;

    ctx.save();

    // radial speed lines around the dummy
    const cx = DUMMY_CX, cy = DUMMY_Y + DUMMY_H * 0.45;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.32 * a;
    for (let i = 0; i < 34; i++) {
      const ang = hash(i * 4.13 + u.seed) * TAU;
      const r1 = 330 + hash(i * 2.71 + 3.3) * 200;
      const r2 = r1 + 150 + hash(i * 5.11 + 8.8) * 260;
      const wob = Math.sin(G.anim * 9 + i) * 0.045;
      ctx.strokeStyle = i % 3 === 0 ? "rgba(255,190,80,.26)" : "rgba(120,210,255,.24)";
      ctx.lineWidth = 2 + hash(i * 1.9 + 0.4) * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang + wob) * r1, cy + Math.sin(ang + wob) * r1 * 0.68);
      ctx.lineTo(cx + Math.cos(ang + wob) * r2, cy + Math.sin(ang + wob) * r2 * 0.68);
      ctx.stroke();
    }
    ctx.restore();

    // tint
    ctx.fillStyle = "rgba(2,5,20," + (0.34 * a) + ")";
    ctx.fillRect(0, 0, W, H);

    // cinematic bars
    const bar = 56 * easeOutCubic(fadeIn) * (1 - easeInCubic(fadeOut));
    ctx.fillStyle = "rgba(1,3,12," + (0.94 * a) + ")";
    ctx.fillRect(0, 0, W, bar);
    ctx.fillRect(0, H - bar, W, bar);
    ctx.fillStyle = "rgba(255,201,74," + (0.7 * a) + ")";
    ctx.fillRect(0, bar - 2, W, 2);
    ctx.fillRect(0, H - bar, W, 2);

    // left portrait panel
    const slideIn = easeOutCubic(clamp(t / 0.3, 0, 1));
    const slideOut = easeInCubic(clamp((t - (ULT_DUR - 0.45)) / 0.42, 0, 1));
    const px = -(1 - slideIn) * 640 - slideOut * 700;
    const panelTop = bar + 2;
    const panelBottom = H - bar - 2;
    const panelH = Math.max(10, panelBottom - panelTop);

    function panelPoly() {
      ctx.beginPath();
      ctx.moveTo(0, panelTop);
      ctx.lineTo(560, panelTop);
      ctx.lineTo(514, panelBottom);
      ctx.lineTo(0, panelBottom);
      ctx.closePath();
    }

    ctx.save();
    ctx.translate(px, 0);

    // panel backdrop
    panelPoly();
    ctx.fillStyle = "rgba(4,10,30,.94)";
    ctx.fill();
    ctx.save();
    ctx.clip();

    const pg = ctx.createRadialGradient(300, panelTop + panelH * 0.36, 30, 300, panelTop + panelH * 0.36, 560);
    pg.addColorStop(0, "rgba(65,142,255,.34)");
    pg.addColorStop(0.55, "rgba(21,59,140,.22)");
    pg.addColorStop(1, "rgba(3,8,24,0)");
    ctx.fillStyle = pg;
    ctx.fillRect(0, panelTop, 560, panelH);

    const zoom = 1 + 0.03 * Math.sin(t * 1.5);
    const sw = 1160 * zoom, sh = 1520 * zoom;
    if (IMG.rage) drawImageCoverCrop(IMG.rage, 640 - sw / 2, 820 - sh / 2, sw, sh, 0, panelTop, 560, panelH);

    // cool tint on the left, warm rim on the right
    const ig = ctx.createLinearGradient(0, 0, 560, 0);
    ig.addColorStop(0, "rgba(4,18,56,.42)");
    ig.addColorStop(0.5, "rgba(4,18,56,0)");
    ig.addColorStop(1, "rgba(3,8,26,.58)");
    ctx.fillStyle = ig;
    ctx.fillRect(0, panelTop, 560, panelH);

    // diagonal accent stripes
    ctx.save();
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = i % 2 === 0 ? "rgba(111,216,255,.42)" : "rgba(255,197,72,.32)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(380 + i * 34, panelTop + panelH);
      ctx.lineTo(520 + i * 34, panelTop);
      ctx.stroke();
    }
    ctx.restore();

    // bottom shading behind nameplate
    const bg2 = ctx.createLinearGradient(0, panelBottom - 150, 0, panelBottom);
    bg2.addColorStop(0, "rgba(2,6,20,0)");
    bg2.addColorStop(1, "rgba(2,6,20,.86)");
    ctx.fillStyle = bg2;
    ctx.fillRect(0, panelBottom - 150, 560, 150);

    ctx.restore(); // clip

    // panel outline
    panelPoly();
    ctx.strokeStyle = "rgba(136,226,255,.85)";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(548, panelTop);
    ctx.lineTo(502, panelBottom);
    ctx.strokeStyle = "rgba(255,195,70,.8)";
    ctx.lineWidth = 3;
    ctx.stroke();

    // 奥义 calligraphy
    ctx.save();
    ctx.translate(42, panelTop + 100);
    ctx.rotate(-0.06);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = "900 96px " + FONT_BRUSH;
    ctx.lineJoin = "round";
    ctx.lineWidth = 14;
    ctx.strokeStyle = "#2a0b00";
    ctx.strokeText("奥义", 0, 0);
    const og = ctx.createLinearGradient(0, -78, 0, 18);
    og.addColorStop(0, "#fffbe0");
    og.addColorStop(0.45, "#ffd542");
    og.addColorStop(1, "#ff5d1a");
    ctx.fillStyle = og;
    ctx.fillText("奥义", 0, 0);
    ctx.font = "800 17px " + FONT_NUM;
    ctx.fillStyle = "#ffe7a3";
    ctx.fillText("Z Z B   U L T I M A T E", 9, 32);
    ctx.restore();

    // nameplate
    const npy = panelBottom - 88;
    roundRectPath(ctx, 30, npy, 338, 62, 16);
    ctx.fillStyle = "rgba(3,10,30,.84)";
    ctx.fill();
    ctx.strokeStyle = "rgba(125,215,255,.38)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(66, npy + 31, 21, 0, TAU);
    ctx.clip();
    if (IMG.avatar) ctx.drawImage(IMG.avatar, 45, npy + 10, 42, 42);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(66, npy + 31, 21, 0, TAU);
    ctx.strokeStyle = "#ffd66b";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 22px " + FONT_NUM;
    ctx.fillText("ZZB", 98, npy + 28);
    ctx.fillStyle = "#a9d8ff";
    ctx.font = "600 13px " + FONT_CN;
    ctx.fillText("雷霆主宰 · 全力爆抽", 98, npy + 47);

    ctx.restore(); // panel translate

    // title
    const ta = clamp((t - 0.1) / 0.2, 0, 1) * (1 - fadeOut);
    if (ta > 0.002) {
      ctx.save();
      ctx.globalAlpha = ta;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.font = "800 18px " + FONT_NUM;
      ctx.fillStyle = "#ffdf8a";
      ctx.shadowColor = "rgba(0,0,0,.8)";
      ctx.shadowBlur = 10;
      ctx.fillText("U L T I M A T E   B U R S T", 1052, 106);
      ctx.shadowBlur = 0;

      const title = "雷电爆裂火箭大鞭子";
      ctx.font = "900 48px " + FONT_DISPLAY;
      ctx.lineJoin = "round";
      ctx.lineWidth = 11;
      ctx.strokeStyle = "#06102b";
      ctx.strokeText(title, 1052, 163);
      const tg = ctx.createLinearGradient(0, 122, 0, 170);
      tg.addColorStop(0, "#ffffff");
      tg.addColorStop(0.4, "#ffe57a");
      tg.addColorStop(1, "#ff6d21");
      ctx.fillStyle = tg;
      ctx.fillText(title, 1052, 163);

      const line = clamp((t - 0.35) / 0.25, 0, 1);
      if (line > 0.002) {
        ctx.globalAlpha = ta * line;
        ctx.font = "700 20px " + FONT_CN;
        ctx.fillStyle = "#c2ebff";
        ctx.shadowColor = "rgba(0,0,0,.9)";
        ctx.shadowBlur = 11;
        ctx.fillText("究极爆抽 · 木桩升天", 1052, 203);
        ctx.shadowBlur = 0;
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /* -------------------------- ending stamp -------------------------- */
  function drawEndingStamp() {
    if (G.state !== "ending") return;
    const age = G.time - G.endStartedAt;
    const t = clamp(age / 0.32, 0, 1);
    const s = G.reduceMotion ? 1 : easeOutBack(t);
    const win = G.endReason === "win";

    ctx.save();
    ctx.fillStyle = "rgba(1,3,12," + (0.28 * clamp(age / 0.25, 0, 1)) + ")";
    ctx.fillRect(0, 0, W, H);

    ctx.translate(800, 432);
    ctx.rotate(-0.075);
    ctx.scale(s, s);
    ctx.globalAlpha = Math.min(1, age / 0.12);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const glow = ctx.createRadialGradient(0, 0, 20, 0, 0, 500);
    glow.addColorStop(0, win ? "rgba(255,190,70,.34)" : "rgba(255,80,100,.26)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 500, 0, TAU);
    ctx.fill();

    ctx.lineJoin = "round";
    if (win) {
      ctx.font = "900 176px " + FONT_DISPLAY;
      ctx.lineWidth = 26;
      ctx.strokeStyle = "#240900";
      ctx.strokeText("击破!!", 0, -18);
      const g = ctx.createLinearGradient(0, -104, 0, 92);
      g.addColorStop(0, "#fffbd0");
      g.addColorStop(0.42, "#ffd63f");
      g.addColorStop(1, "#ff5a1f");
      ctx.fillStyle = g;
      ctx.fillText("击破!!", 0, -18);

      ctx.font = "800 28px " + FONT_CN;
      ctx.lineWidth = 7;
      ctx.strokeStyle = "rgba(3,10,30,.82)";
      ctx.strokeText("PQH 被抽到怀疑木生", 0, 102);
      ctx.fillStyle = "#eaf7ff";
      ctx.fillText("PQH 被抽到怀疑木生", 0, 102);
    } else {
      ctx.font = "900 156px " + FONT_DISPLAY;
      ctx.lineWidth = 24;
      ctx.strokeStyle = "#23070d";
      ctx.strokeText("时间到", 0, -12);
      const g = ctx.createLinearGradient(0, -92, 0, 82);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.5, "#ffd5da");
      g.addColorStop(1, "#ff4e63");
      ctx.fillStyle = g;
      ctx.fillText("时间到", 0, -12);

      ctx.font = "800 28px " + FONT_CN;
      ctx.lineWidth = 7;
      ctx.strokeStyle = "rgba(3,10,30,.82)";
      ctx.strokeText("PQH 还在嘴硬……", 0, 98);
      ctx.fillStyle = "#ffe4e8";
      ctx.fillText("PQH 还在嘴硬……", 0, 98);
    }
    ctx.restore();
  }

  /* -------------------------- render root -------------------------- */
  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    ctx.save();
    if (G.shake > 0.1) {
      const sx = (Math.random() * 2 - 1) * G.shake;
      const sy = (Math.random() * 2 - 1) * G.shake * 0.68;
      ctx.translate(sx, sy);
    }

    drawBackground();
    drawAmbientMotes();
    drawHero();
    drawDummy();
    drawChargeAura();
    drawSwings();
    drawBolts();
    drawRings();
    drawParticles();

    if (G.state === "playing" || G.state === "ending") {
      if (G.state === "playing" && !G.ult) drawSpeechBubbles();
      drawHUD();
    }
    if (G.ult) drawUltOverlay();

    drawDamageTexts();
    if (G.state === "ending") drawEndingStamp();

    ctx.restore();

    // screen flash is not shaken
    if (G.flash.a > 0.002) {
      ctx.save();
      ctx.fillStyle = "rgba(" + G.flash.r + "," + G.flash.g + "," + G.flash.b + "," + G.flash.a + ")";
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  /* ---------------------------------------------------------
     Frame loop
     --------------------------------------------------------- */
  let lastNow = performance.now();
  function frame(now) {
    const realDt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    const dt = realDt * G.timeScale;

    G.anim += dt;
    G.time += dt;

    if (G.state === "playing") updatePlaying(dt);
    else if (G.state === "ultimate") updateUltimate(dt);
    else if (G.state === "ending") updateEnding(dt);

    updateEffects(dt);
    render();
    requestAnimationFrame(frame);
  }

  /* ---------------------------------------------------------
     Input wiring
     --------------------------------------------------------- */
  function localPointFromEvent(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width * W,
      y: (e.clientY - r.top) / r.height * H
    };
  }

  function overUltButton(p) {
    return Math.hypot(p.x - ULT_BTN.x, p.y - ULT_BTN.y) <= ULT_BTN.hit;
  }

  canvas.addEventListener("pointermove", function (e) {
    const p = localPointFromEvent(e);
    G.pointer.x = p.x;
    G.pointer.y = p.y;
    G.pointer.inside = true;
    if (G.state === "playing") {
      canvas.style.cursor = overUltButton(p) && G.rage >= 100 ? "pointer" : "crosshair";
    } else {
      canvas.style.cursor = "default";
    }
  });

  canvas.addEventListener("pointerleave", function () {
    G.pointer.inside = false;
  });

  canvas.addEventListener("pointerdown", function (e) {
    if (G.state !== "playing") return;
    const p = localPointFromEvent(e);

    if (e.button === 2) {
      if (G.rage >= 100) triggerUlt();
      return;
    }
    if (e.button !== 0) return;
    if (overUltButton(p) && G.rage >= 100) {
      triggerUlt();
      return;
    }
    pressCharge("ptr:" + e.pointerId);
  });

  canvas.addEventListener("contextmenu", function (e) {
    e.preventDefault();
  });

  window.addEventListener("pointerup", function (e) {
    releaseCharge("ptr:" + e.pointerId);
  });

  window.addEventListener("pointercancel", function (e) {
    releaseCharge("ptr:" + e.pointerId);
  });

  window.addEventListener("keydown", function (e) {
    const code = e.code;

    if (code === "Space" || code === "KeyJ") {
      if (e.repeat) {
        if (G.state === "playing") e.preventDefault();
        return;
      }
      if (G.state === "menu" || G.state === "result") {
        e.preventDefault();
        startGame();
        return;
      }
      if (G.state === "playing") {
        e.preventDefault();
        pressCharge("key:" + code);
      }
      return;
    }

    if (code === "Enter") {
      if (G.state === "menu" || G.state === "result") {
        e.preventDefault();
        startGame();
      }
      return;
    }

    if (code === "KeyE" || code === "KeyK") {
      if (G.state === "playing" && !e.repeat) {
        e.preventDefault();
        triggerUlt();
      }
      return;
    }

    if (code === "KeyR") {
      if (G.state === "result" && !e.repeat) {
        e.preventDefault();
        startGame();
      }
    }
  });

  window.addEventListener("keyup", function (e) {
    if (e.code === "Space" || e.code === "KeyJ") {
      releaseCharge("key:" + e.code);
    }
  });

  window.addEventListener("blur", function () {
    cancelInputs();
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) cancelInputs();
  });

  /* ---------------------------------------------------------
     Buttons / settings
     --------------------------------------------------------- */
  function syncSoundButton() {
    const on = Sfx ? Sfx.enabled : false;
    soundBtn.classList.toggle("muted", !on);
    soundBtn.setAttribute("aria-pressed", String(on));
    soundBtn.title = on ? "音效：开" : "音效：关";
  }

  function syncFullButton() {
    const full = !!document.fullscreenElement;
    fullBtn.classList.toggle("is-full", full);
    fullBtn.title = full ? "退出全屏" : "全屏";
    fullBtn.setAttribute("aria-label", full ? "退出全屏" : "进入全屏");
  }

  soundBtn.addEventListener("click", function () {
    if (!Sfx) return;
    Sfx.ensure();
    Sfx.setEnabled(!Sfx.enabled);
    syncSoundButton();
    if (Sfx.enabled) Sfx.click();
  });

  fullBtn.addEventListener("click", function () {
    if (Sfx) { Sfx.ensure(); Sfx.click(); }
    const root = document.documentElement;
    try {
      if (!document.fullscreenElement) {
        const req = root.requestFullscreen || root.webkitRequestFullscreen;
        if (req) {
          const ret = req.call(root);
          if (ret && ret.catch) ret.catch(function () { /* ignore */ });
        }
      } else {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) {
          const ret = exit.call(document);
          if (ret && ret.catch) ret.catch(function () { /* ignore */ });
        }
      }
    } catch (err) { /* ignore */ }
  });

  document.addEventListener("fullscreenchange", syncFullButton);
  document.addEventListener("webkitfullscreenchange", syncFullButton);

  startBtn.addEventListener("click", function () {
    if (loaded && G.state === "menu") startGame();
  });

  againBtn.addEventListener("click", function () {
    if (G.state === "result") startGame();
  });

  homeBtn.addEventListener("click", function () {
    if (G.state === "result") goHome();
  });

  // prevent buttons from keeping keyboard focus and re-triggering from Space
  [startBtn, againBtn, homeBtn, soundBtn, fullBtn].forEach(function (btn) {
    btn.addEventListener("pointerup", function () { setTimeout(blurActive, 0); });
  });

  /* ---------------------------------------------------------
     Debug API (only with ?debug in the URL) & boot
     --------------------------------------------------------- */
  function exposeDebug() {
    if (!G.debug) return;
    window.__zzb = {
      G: G,
      startGame: startGame,
      goHome: goHome,
      pressCharge: pressCharge,
      releaseCharge: releaseCharge,
      fireSwing: fireSwing,
      triggerUlt: triggerUlt,
      applyDamage: applyDamage,
      showResult: showResult,
      beginEnding: beginEnding,
      getAnchor: getAnchor,
      addShake: addShake,
      triggerFlash: triggerFlash,
      spawnImpactFX: spawnImpactFX,
      finishUltimate: finishUltimate
    };
  }

  function boot() {
    syncSoundButton();
    syncFullButton();
    exposeDebug();
    loadImages().then(function (ok) {
      if (!ok) return;
      loaded = true;
      G.state = "menu";
      startBtnLabel.textContent = "开抽！";
      startBtnHint.textContent = "点击 / 按空格开始";
      startBtn.disabled = false;
    });
    requestAnimationFrame(frame);
  }

  // Support Enter on a focused start/again button as well.
  boot();
})();
