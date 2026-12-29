(() => {
  'use strict';

  const canvas = document.getElementById('nova-canvas');
  const ctx = canvas.getContext('2d');

  // Полный цикл всех 13 действий ровно 120 секунд (2 минуты)
  const CYCLE_MS = 120000;
  const TIMELINE = [
    { name: 'wag',     duration: 8000  }, // 00–08с:  виляет хвостом
    { name: 'sniff',   duration: 9000  }, // 08–17с:  что-то ищет, нюхает
    { name: 'dig',     duration: 8000  }, // 17–25с:  копает
    { name: 'bark',    duration: 8000  }, // 25–33с:  лает
    { name: 'cough',   duration: 8000  }, // 33–41с:  кашляет звёздами
    { name: 'shake',   duration: 8000  }, // 41–49с:  отряхивается
    { name: 'listen',  duration: 9000  }, // 49–58с:  слушает
    { name: 'sit',     duration: 9000  }, // 58–67с:  сидит
    { name: 'scratch', duration: 9000  }, // 67–76с:  чешет ухо
    { name: 'howl',    duration: 10000 }, // 76–86с:  воет на луну
    { name: 'chew',    duration: 11000 }, // 86–97с:  грызет кость
    { name: 'love',    duration: 10000 }, // 97–107с: влюбленно смотрит
    { name: 'sleep',   duration: 13000 }  // 107–120с: спит
  ];

  let width = 0;
  let height = 0;
  let dpr = 1;

  const stars = [];
  const particles = [];
  const startTime = performance.now();

  let currentState = 'wag';
  let stateElapsed = 0;
  let lastActionBeat = -1;
  let lastFrameTime = performance.now();

  // Моргание глаз на визоре
  let blinkAmount = 0;
  let nextBlinkAt = performance.now() + 2600;
  let isBlinking = false;

  // Плавное состояние Луны и кости
  let moonBoost = 0;
  let boneOpacity = 0;

  // Плавный скелет Nova (все значения интерполируются между кадрами)
  const rig = {
    torsoX: -12,
    torsoY: -102,
    torsoPitch: 0,
    headX: 52,
    headY: -158,
    headAngle: 0,
    headRoll: 0,
    earNearAngle: 0.2,
    earFarAngle: -0.15,
    tailWag: 0,
    tailLift: -0.4,
    // Целевые точки лап (в локальных координатах, где y=0 — поверхность)
    footBF: { x: -64, y: -6 },
    footBN: { x: -46, y: 0 },
    footFF: { x: 46, y: -6 },
    footFN: { x: 24, y: 0 }
  };

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  // Двухсуставная инверсная кинематика (2-bone IK) — суставы никогда не отрываются
  function solveIK(rootX, rootY, targetX, targetY, len1, len2, bendDir) {
    const dx = targetX - rootX;
    const dy = targetY - rootY;
    const rawDist = Math.hypot(dx, dy) || 0.001;
    const maxDist = (len1 + len2) * 0.985;
    const minDist = Math.abs(len1 - len2) + 2;
    const d = clamp(rawDist, minDist, maxDist);

    const baseAngle = Math.atan2(dy, dx);
    const cosAngle = clamp((len1 * len1 + d * d - len2 * len2) / (2 * len1 * d), -1, 1);
    const offsetAngle = Math.acos(cosAngle);

    const jointAngle = baseAngle + bendDir * offsetAngle;
    const jointX = rootX + Math.cos(jointAngle) * len1;
    const jointY = rootY + Math.sin(jointAngle) * len1;

    const endX = rootX + (dx / rawDist) * d;
    const endY = rootY + (dy / rawDist) * d;

    return {
      jointX,
      jointY,
      endX,
      endY
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initStars();
  }

  function initStars() {
    stars.length = 0;
    const count = Math.floor((width * height) / 6800);
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.7 + 0.4,
        phase: Math.random() * Math.PI * 2,
        speed: 0.008 + Math.random() * 0.02,
        color: Math.random() > 0.72 ? '#7ee4ff' : (Math.random() > 0.45 ? '#d8e9ff' : '#cbb8ff')
      });
    }
  }

  // Перевод локальных координат Nova в экранные (для точного спавна частиц)
  function getStageTransform() {
    const scale = Math.min(width / 660, height / 520, 1.35);
    const originX = width * 0.48;
    const originY = height * 0.76;
    return { scale, originX, originY };
  }

  function localToScreen(lx, ly) {
    const { scale, originX, originY } = getStageTransform();
    return {
      x: originX + lx * scale,
      y: originY + ly * scale,
      scale
    };
  }

  // =========================================================================
  // Генераторы космических частиц для действий
  // =========================================================================
  function spawnStarsCough(lx, ly) {
    const p = localToScreen(lx, ly);
    for (let i = 0; i < 11; i++) {
      const a = -0.25 + (Math.random() - 0.5) * 0.9;
      const spd = (2.8 + Math.random() * 4.5) * p.scale;
      particles.push({
        type: 'star',
        x: p.x,
        y: p.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.5 * p.scale,
        size: (5 + Math.random() * 6.5) * p.scale,
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.14,
        life: 1,
        decay: 0.015 + Math.random() * 0.01,
        color: Math.random() > 0.35 ? '#4fe0ff' : '#ffe885'
      });
    }
  }

  function spawnBarkPulse(lx, ly) {
    const p = localToScreen(lx, ly);
    particles.push({
      type: 'arc',
      x: p.x,
      y: p.y,
      r: 12 * p.scale,
      maxR: 92 * p.scale,
      angleStart: -0.55,
      angleEnd: 0.55,
      life: 1,
      decay: 0.032,
      color: '#32d2ff'
    });
    for (let i = 0; i < 5; i++) {
      const a = (Math.random() - 0.5) * 0.9;
      const spd = (2.2 + Math.random() * 2.5) * p.scale;
      particles.push({
        type: 'dot',
        x: p.x,
        y: p.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: (2 + Math.random() * 2.2) * p.scale,
        life: 1,
        decay: 0.028,
        color: '#80ecff'
      });
    }
  }

  function spawnHowlWave(lx, ly) {
    const p = localToScreen(lx, ly);
    particles.push({
      type: 'arc',
      x: p.x,
      y: p.y,
      r: 14 * p.scale,
      maxR: 210 * p.scale,
      angleStart: -Math.PI * 0.48,
      angleEnd: Math.PI * 0.05,
      life: 1,
      decay: 0.014,
      color: '#6de5ff'
    });
  }

  function spawnDigParticles(lx, ly) {
    const p = localToScreen(lx, ly);
    for (let i = 0; i < 4; i++) {
      particles.push({
        type: 'dot',
        x: p.x + (Math.random() - 0.5) * 18 * p.scale,
        y: p.y,
        vx: (-2.5 - Math.random() * 3.2) * p.scale,
        vy: (-2.2 - Math.random() * 2.8) * p.scale,
        gravity: 0.14 * p.scale,
        size: (2.2 + Math.random() * 2.8) * p.scale,
        life: 1,
        decay: 0.026,
        color: Math.random() > 0.35 ? '#3dd8ff' : '#a884ff'
      });
    }
  }

  function spawnShakeSparks(lx, ly) {
    const p = localToScreen(lx, ly);
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (2.4 + Math.random() * 3.8) * p.scale;
      particles.push({
        type: 'dot',
        x: p.x + (Math.random() - 0.5) * 70 * p.scale,
        y: p.y + (Math.random() - 0.5) * 60 * p.scale,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.6 * p.scale,
        gravity: 0.07 * p.scale,
        size: (2 + Math.random() * 2.4) * p.scale,
        life: 1,
        decay: 0.026,
        color: Math.random() > 0.5 ? '#5be4ff' : '#ffffff'
      });
    }
  }

  function spawnHeart(lx, ly) {
    const p = localToScreen(lx, ly);
    particles.push({
      type: 'heart',
      x: p.x + (Math.random() - 0.5) * 65 * p.scale,
      y: p.y,
      vx: (Math.random() - 0.5) * 0.6 * p.scale,
      vy: (-1.1 - Math.random() * 0.8) * p.scale,
      size: (9 + Math.random() * 6) * p.scale,
      life: 1,
      decay: 0.011,
      color: Math.random() > 0.35 ? '#ff6fd8' : '#4ce0ff'
    });
  }

  function spawnSleepZ(lx, ly) {
    const p = localToScreen(lx, ly);
    particles.push({
      type: 'z',
      x: p.x + 15 * p.scale,
      y: p.y - 10 * p.scale,
      vx: 0.45 * p.scale,
      vy: -0.95 * p.scale,
      size: (15 + Math.random() * 6) * p.scale,
      life: 1,
      decay: 0.0085,
      color: '#7ee6ff'
    });
  }

  function spawnListenRipple(lx, ly) {
    const p = localToScreen(lx, ly);
    particles.push({
      type: 'arc',
      x: p.x,
      y: p.y,
      r: 8 * p.scale,
      maxR: 48 * p.scale,
      angleStart: -Math.PI * 0.75,
      angleEnd: -Math.PI * 0.25,
      life: 1,
      decay: 0.024,
      color: '#5fe2ff'
    });
  }

  function spawnAmbientSpark() {
    const p = localToScreen((Math.random() - 0.5) * 260, -20 - Math.random() * 190);
    particles.push({
      type: 'dot',
      x: p.x,
      y: p.y,
      vx: (Math.random() - 0.5) * 0.35 * p.scale,
      vy: (-0.3 - Math.random() * 0.45) * p.scale,
      size: (1.2 + Math.random() * 1.8) * p.scale,
      life: 1,
      decay: 0.01,
      color: Math.random() > 0.4 ? '#4ce0ff' : '#b092ff'
    });
  }

  // =========================================================================
  // Расчёт целевой позы и плавная кинематика по всем 13 состояниям
  // =========================================================================
  function updateTimelineAndRig(now, dt) {
    const cyclePos = (now - startTime) % CYCLE_MS;
    let acc = 0;
    let active = TIMELINE[0];
    let elapsed = 0;

    for (const step of TIMELINE) {
      if (cyclePos < acc + step.duration) {
        active = step;
        elapsed = cyclePos - acc;
        break;
      }
      acc += step.duration;
    }

    if (active.name !== currentState) {
      currentState = active.name;
      lastActionBeat = -1;
    }
    stateElapsed = elapsed;

    // Моргание глаз
    if (now >= nextBlinkAt && currentState !== 'sleep' && currentState !== 'howl') {
      isBlinking = true;
      nextBlinkAt = now + 2400 + Math.random() * 3400;
    }
    if (isBlinking) {
      blinkAmount += dt * 0.014;
      if (blinkAmount >= 1) {
        blinkAmount = 1;
        isBlinking = false;
      }
    } else if (blinkAmount > 0) {
      blinkAmount = Math.max(0, blinkAmount - dt * 0.012);
    }

    // Базовая стойка (стоя)
    const t = now * 0.001;
    let target = {
      torsoX: -14,
      torsoY: -102 + Math.sin(t * 2.2) * 2.5,
      torsoPitch: 0,
      headX: 52,
      headY: -158 + Math.sin(t * 2.2 - 0.4) * 2.8,
      headAngle: 0,
      headRoll: 0,
      earNearAngle: 0.16 + Math.sin(t * 2.2) * 0.03,
      earFarAngle: -0.14 - Math.sin(t * 2.2) * 0.03,
      tailWag: Math.sin(t * 3.5) * 0.2,
      tailLift: -0.35,
      footBF: { x: -66, y: -6 },
      footBN: { x: -46, y: 0 },
      footFF: { x: 46, y: -6 },
      footFN: { x: 24, y: 0 }
    };

    // Поведения для каждого из 13 действий
    if (currentState === 'wag') {
      const bounce = Math.abs(Math.sin(t * 7.2));
      target.torsoY = -102 - bounce * 7;
      target.torsoPitch = -0.04;
      target.headY = -160 - bounce * 8;
      target.headAngle = -0.06;
      target.headRoll = Math.sin(t * 3.6) * 0.12;
      target.tailWag = Math.sin(t * 16) * 0.72;
      target.tailLift = -0.58;
      target.earNearAngle = 0.08 + bounce * 0.12;
      target.earFarAngle = -0.08 - bounce * 0.12;

    } else if (currentState === 'sniff') {
      const prowl = Math.sin(t * 2.1);
      const bob = Math.sin(t * 11) * 4;
      target.torsoX = -10 + prowl * 16;
      target.torsoY = -94 + Math.abs(prowl) * 3;
      target.torsoPitch = 0.18;
      target.headX = 72 + prowl * 16;
      target.headY = -72 + bob;
      target.headAngle = 0.46 + Math.sin(t * 9) * 0.05;
      target.earNearAngle = 0.36;
      target.earFarAngle = 0.15;
      target.tailWag = Math.sin(t * 5) * 0.28;
      target.tailLift = -0.15;
      const stepA = Math.max(0, Math.sin(t * 4.2)) * 8;
      const stepB = Math.max(0, -Math.sin(t * 4.2)) * 8;
      target.footBF = { x: -64 + prowl * 14, y: -6 - stepB };
      target.footBN = { x: -42 + prowl * 14, y: -stepA };
      target.footFF = { x: 48 + prowl * 14, y: -6 - stepA };
      target.footFN = { x: 26 + prowl * 14, y: -stepB };

    } else if (currentState === 'dig') {
      const phase = stateElapsed * 0.017;
      target.torsoX = -16;
      target.torsoY = -88 + Math.sin(phase * 2) * 3.5;
      target.torsoPitch = 0.25;
      target.headX = 64;
      target.headY = -92 + Math.sin(phase * 2) * 4;
      target.headAngle = 0.38;
      target.earNearAngle = 0.28;
      target.earFarAngle = 0.05;
      target.tailWag = Math.sin(t * 15) * 0.55;
      target.tailLift = -0.5;
      target.footBF = { x: -68, y: -6 };
      target.footBN = { x: -48, y: 0 };
      target.footFN = {
        x: 34 + Math.cos(phase) * 20,
        y: -12 + Math.sin(phase) * 16
      };
      target.footFF = {
        x: 52 + Math.cos(phase + Math.PI) * 20,
        y: -16 + Math.sin(phase + Math.PI) * 16
      };

      const beat = Math.floor(stateElapsed / 170);
      if (beat !== lastActionBeat) {
        lastActionBeat = beat;
        spawnDigParticles(36, -2);
      }

    } else if (currentState === 'bark') {
      const cycle = (stateElapsed % 650) / 650;
      const hop = cycle < 0.35 ? Math.sin((cycle / 0.35) * Math.PI) : 0;
      target.torsoY = -102 - hop * 16;
      target.torsoPitch = -0.08 * hop;
      target.headX = 56;
      target.headY = -162 - hop * 22;
      target.headAngle = -0.22 * hop;
      target.earNearAngle = 0.1 - hop * 0.24;
      target.earFarAngle = -0.1 + hop * 0.2;
      target.tailWag = Math.sin(t * 17) * 0.6;
      target.tailLift = -0.55;
      target.footFN = { x: 24 + hop * 6, y: -hop * 14 };
      target.footFF = { x: 46 + hop * 6, y: -6 - hop * 14 };

      const beat = Math.floor(stateElapsed / 650);
      if (beat !== lastActionBeat && cycle > 0.12) {
        lastActionBeat = beat;
        spawnBarkPulse(105, -162);
      }

    } else if (currentState === 'cough') {
      const cycle = (stateElapsed % 1300) / 1300;
      const inhale = cycle < 0.35 ? Math.sin((cycle / 0.35) * Math.PI * 0.5) : 0;
      const cough = cycle >= 0.35 && cycle < 0.62 ? Math.sin(((cycle - 0.35) / 0.27) * Math.PI) : 0;
      target.torsoX = -14 + cough * 8 - inhale * 4;
      target.torsoY = -100 - inhale * 6 + cough * 10;
      target.torsoPitch = -0.06 * inhale + 0.14 * cough;
      target.headX = 56 + cough * 18 - inhale * 8;
      target.headY = -152 - inhale * 8 + cough * 26;
      target.headAngle = -0.14 * inhale + 0.26 * cough;
      target.earNearAngle = 0.25 + cough * 0.22;
      target.earFarAngle = -0.15 - cough * 0.16;

      const beat = Math.floor(stateElapsed / 1300);
      if (beat !== lastActionBeat && cycle > 0.42) {
        lastActionBeat = beat;
        spawnStarsCough(108, -118);
      }

    } else if (currentState === 'shake') {
      const shimmy = Math.sin(t * 36);
      target.torsoX = -14 + shimmy * 7;
      target.torsoY = -100 + Math.abs(shimmy) * 3;
      target.torsoPitch = shimmy * 0.08;
      target.headX = 52 - shimmy * 9;
      target.headY = -154;
      target.headAngle = 0.08;
      target.headRoll = shimmy * 0.32;
      target.earNearAngle = 0.2 + Math.sin(t * 36 - 0.7) * 0.55;
      target.earFarAngle = -0.2 - Math.sin(t * 36 - 0.7) * 0.55;
      target.tailWag = Math.sin(t * 36 - 1.4) * 0.85;

      const beat = Math.floor(stateElapsed / 110);
      if (beat !== lastActionBeat) {
        lastActionBeat = beat;
        spawnShakeSparks(12, -125);
      }

    } else if (currentState === 'listen') {
      const tiltWave = Math.sin(t * 1.6);
      target.torsoY = -104;
      target.headX = 52;
      target.headY = -164;
      target.headAngle = -0.05;
      target.headRoll = tiltWave * 0.26;
      target.earNearAngle = -0.18 + Math.sin(t * 6) * 0.08;
      target.earFarAngle = 0.16 - Math.sin(t * 6) * 0.08;
      target.tailWag = Math.sin(t * 2) * 0.1;

      const beat = Math.floor(stateElapsed / 1400);
      if (beat !== lastActionBeat) {
        lastActionBeat = beat;
        spawnListenRipple(42, -215);
      }

    } else if (currentState === 'sit') {
      target.torsoX = -26;
      target.torsoY = -74 + Math.sin(t * 2.2) * 2;
      target.torsoPitch = -0.38;
      target.headX = 24;
      target.headY = -164 + Math.sin(t * 2.2 - 0.3) * 2.5;
      target.headAngle = -0.02;
      target.headRoll = Math.sin(t * 1.1) * 0.05;
      target.tailWag = Math.sin(t * 3.8) * 0.25;
      target.tailLift = -0.05;
      target.footBF = { x: -50, y: -6 };
      target.footBN = { x: -24, y: 0 };
      target.footFF = { x: 46, y: -6 };
      target.footFN = { x: 24, y: 0 };

    } else if (currentState === 'scratch') {
      const rub = Math.sin(t * 28);
      target.torsoX = -28;
      target.torsoY = -72;
      target.torsoPitch = -0.32;
      target.headX = 14;
      target.headY = -142 + rub * 3.5;
      target.headAngle = 0.16;
      target.headRoll = -0.26 + rub * 0.06;
      target.earNearAngle = 0.42 + rub * 0.16;
      target.earFarAngle = -0.15;
      target.tailWag = Math.sin(t * 6) * 0.22;
      target.tailLift = -0.05;
      target.footBF = { x: -50, y: -6 };
      // Ближняя задняя лапа дотягивается прямо к ушку и чешет его!
      target.footBN = { x: -16 + rub * 9, y: -144 + rub * 9 };
      target.footFF = { x: 48, y: -6 };
      target.footFN = { x: 26, y: 0 };

    } else if (currentState === 'howl') {
      const pulse = Math.sin(t * 3.2);
      target.torsoX = -26;
      target.torsoY = -75 + pulse * 2;
      target.torsoPitch = -0.4;
      target.headX = 16;
      target.headY = -168;
      target.headAngle = -0.58 + pulse * 0.04;
      target.earNearAngle = 0.32;
      target.earFarAngle = -0.28;
      target.tailWag = Math.sin(t * 2) * 0.14;
      target.tailLift = -0.1;
      target.footBF = { x: -50, y: -6 };
      target.footBN = { x: -24, y: 0 };
      target.footFF = { x: 46, y: -6 };
      target.footFN = { x: 24, y: 0 };

      const beat = Math.floor(stateElapsed / 1050);
      if (beat !== lastActionBeat) {
        lastActionBeat = beat;
        spawnHowlWave(62, -206);
      }

    } else if (currentState === 'chew') {
      const chomp = Math.sin(t * 16);
      target.torsoX = -22;
      target.torsoY = -44;
      target.torsoPitch = 0.12;
      target.headX = 56;
      target.headY = -66 + chomp * 5;
      target.headAngle = 0.38 + chomp * 0.1;
      target.headRoll = Math.sin(t * 4) * 0.08;
      target.earNearAngle = 0.28;
      target.earFarAngle = -0.18;
      target.tailWag = Math.sin(t * 11) * 0.48;
      target.tailLift = -0.15;
      target.footBF = { x: -72, y: -6 };
      target.footBN = { x: -52, y: 0 };
      target.footFF = { x: 86, y: -6 };
      target.footFN = { x: 60, y: 0 };

    } else if (currentState === 'love') {
      const sway = Math.sin(t * 2.6);
      target.torsoX = -24;
      target.torsoY = -74;
      target.torsoPitch = -0.35;
      target.headX = 28;
      target.headY = -164;
      target.headAngle = -0.08;
      target.headRoll = sway * 0.18;
      target.earNearAngle = 0.06;
      target.earFarAngle = -0.06;
      target.tailWag = Math.sin(t * 14) * 0.65;
      target.tailLift = -0.15;
      target.footBF = { x: -50, y: -6 };
      target.footBN = { x: -24, y: 0 };
      target.footFF = { x: 46, y: -6 };
      target.footFN = { x: 24, y: 0 };

      const beat = Math.floor(stateElapsed / 520);
      if (beat !== lastActionBeat) {
        lastActionBeat = beat;
        spawnHeart(30, -218);
      }

    } else if (currentState === 'sleep') {
      const breath = Math.sin(t * 1.4);
      target.torsoX = -24;
      target.torsoY = -36 + breath * 2.5;
      target.torsoPitch = 0.05;
      target.headX = 48;
      target.headY = -46 + breath * 2;
      target.headAngle = 0.24;
      target.headRoll = 0.06;
      target.earNearAngle = 0.44;
      target.earFarAngle = -0.34;
      target.tailWag = 0.35;
      target.tailLift = 0.12;
      target.footBF = { x: -72, y: -6 };
      target.footBN = { x: -52, y: 0 };
      target.footFF = { x: 82, y: -6 };
      target.footFN = { x: 56, y: 0 };

      const beat = Math.floor(stateElapsed / 1450);
      if (beat !== lastActionBeat) {
        lastActionBeat = beat;
        spawnSleepZ(58, -96);
      }
    }

    // Плавная инерция всех суставов и поз
    const smooth = 1 - Math.exp(-dt * 0.011);
    const fastSmooth = 1 - Math.exp(-dt * 0.022);
    const legSmooth = currentState === 'dig' || currentState === 'scratch' ? fastSmooth : smooth;

    rig.torsoX = lerp(rig.torsoX, target.torsoX, smooth);
    rig.torsoY = lerp(rig.torsoY, target.torsoY, smooth);
    rig.torsoPitch = lerp(rig.torsoPitch, target.torsoPitch, smooth);
    rig.headX = lerp(rig.headX, target.headX, smooth);
    rig.headY = lerp(rig.headY, target.headY, smooth);
    rig.headAngle = lerp(rig.headAngle, target.headAngle, smooth);
    rig.headRoll = lerp(rig.headRoll, target.headRoll, smooth);
    rig.earNearAngle = lerp(rig.earNearAngle, target.earNearAngle, fastSmooth);
    rig.earFarAngle = lerp(rig.earFarAngle, target.earFarAngle, fastSmooth);
    rig.tailWag = lerp(rig.tailWag, target.tailWag, fastSmooth);
    rig.tailLift = lerp(rig.tailLift, target.tailLift, smooth);

    rig.footBF.x = lerp(rig.footBF.x, target.footBF.x, legSmooth);
    rig.footBF.y = lerp(rig.footBF.y, target.footBF.y, legSmooth);
    rig.footBN.x = lerp(rig.footBN.x, target.footBN.x, legSmooth);
    rig.footBN.y = lerp(rig.footBN.y, target.footBN.y, legSmooth);
    rig.footFF.x = lerp(rig.footFF.x, target.footFF.x, legSmooth);
    rig.footFF.y = lerp(rig.footFF.y, target.footFF.y, legSmooth);
    rig.footFN.x = lerp(rig.footFN.x, target.footFN.x, legSmooth);
    rig.footFN.y = lerp(rig.footFN.y, target.footFN.y, legSmooth);

    moonBoost = lerp(moonBoost, currentState === 'howl' ? 1 : 0, 0.04);
    boneOpacity = lerp(boneOpacity, currentState === 'chew' ? 1 : 0, 0.08);

    if (Math.random() < 0.14) {
      spawnAmbientSpark();
    }
  }

  // =========================================================================
  // Отрисовка фона: космос, звёзды, туманности и Луна
  // =========================================================================
  function drawBackdrop(now) {
    const bg = ctx.createRadialGradient(width * 0.5, height * 0.36, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.85);
    bg.addColorStop(0, '#12203f');
    bg.addColorStop(0.55, '#070d1d');
    bg.addColorStop(1, '#02040b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Туманность
    const neb = ctx.createRadialGradient(width * 0.25, height * 0.32, 10, width * 0.25, height * 0.32, Math.max(width, height) * 0.42);
    neb.addColorStop(0, 'rgba(42, 165, 255, 0.11)');
    neb.addColorStop(1, 'rgba(8, 12, 28, 0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, width, height);

    const neb2 = ctx.createRadialGradient(width * 0.78, height * 0.65, 10, width * 0.78, height * 0.65, Math.max(width, height) * 0.4);
    neb2.addColorStop(0, 'rgba(110, 75, 235, 0.12)');
    neb2.addColorStop(1, 'rgba(8, 12, 28, 0)');
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, width, height);

    // Звёзды
    for (const s of stars) {
      s.phase += s.speed;
      const alpha = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(s.phase));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Луна (особо ярко сияет во время воя)
    const moonX = width * 0.8;
    const moonY = height * 0.19;
    const moonR = Math.min(width, height) * 0.062;

    ctx.save();
    const aura = ctx.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * (3.6 + moonBoost * 2.2));
    aura.addColorStop(0, `rgba(120, 235, 255, ${0.26 + moonBoost * 0.36})`);
    aura.addColorStop(0.5, `rgba(75, 130, 255, ${0.09 + moonBoost * 0.14})`);
    aura.addColorStop(1, 'rgba(8, 12, 28, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 6, 0, Math.PI * 2);
    ctx.fill();

    const disc = ctx.createRadialGradient(moonX - moonR * 0.28, moonY - moonR * 0.28, moonR * 0.1, moonX, moonY, moonR);
    disc.addColorStop(0, '#ffffff');
    disc.addColorStop(0.6, '#d9f6ff');
    disc.addColorStop(1, '#79c2ff');
    ctx.fillStyle = disc;
    ctx.shadowColor = '#6fe2ff';
    ctx.shadowBlur = 18 + moonBoost * 30;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(78, 128, 198, ${0.18 + Math.sin(now * 0.001) * 0.02})`;
    ctx.beginPath();
    ctx.arc(moonX - moonR * 0.22, moonY + moonR * 0.16, moonR * 0.2, 0, Math.PI * 2);
    ctx.arc(moonX + moonR * 0.3, moonY - moonR * 0.16, moonR * 0.13, 0, Math.PI * 2);
    ctx.arc(moonX + moonR * 0.08, moonY + moonR * 0.38, moonR * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // =========================================================================
  // Отрисовка деталей Astro Bot щенка Nova
  // =========================================================================
  function drawCapsuleSegment(x1, y1, x2, y2, thickness, isDark, isFar) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const angle = Math.atan2(dy, dx);
    const len = Math.hypot(dx, dy);

    ctx.save();
    ctx.translate(x1, y1);
    ctx.rotate(angle);

    // Внутренний тёмный каркас сустава
    ctx.fillStyle = isFar ? '#0b1224' : '#141e38';
    ctx.beginPath();
    ctx.roundRect(-thickness * 0.35, -thickness * 0.38, len + thickness * 0.7, thickness * 0.76, thickness * 0.38);
    ctx.fill();

    // Керамическая белая/перламутровая броня Astro Bot
    const armorGrad = ctx.createLinearGradient(0, -thickness * 0.55, 0, thickness * 0.55);
    if (isFar) {
      armorGrad.addColorStop(0, '#9db8dc');
      armorGrad.addColorStop(0.55, '#647ea8');
      armorGrad.addColorStop(1, '#364b73');
    } else if (isDark) {
      armorGrad.addColorStop(0, '#2a3d66');
      armorGrad.addColorStop(1, '#0e172e');
    } else {
      armorGrad.addColorStop(0, '#ffffff');
      armorGrad.addColorStop(0.48, '#dbeaff');
      armorGrad.addColorStop(1, '#7999c4');
    }

    ctx.fillStyle = armorGrad;
    ctx.beginPath();
    ctx.roundRect(-thickness * 0.15, -thickness * 0.52, len + thickness * 0.3, thickness * 1.04, thickness * 0.5);
    ctx.fill();

    ctx.restore();
  }

  function drawRoboticLeg(rootX, rootY, targetX, targetY, len1, len2, bendDir, isFar) {
    const ik = solveIK(rootX, rootY, targetX, targetY, len1, len2, bendDir);

    // Верхняя часть (бедро/плечо)
    drawCapsuleSegment(rootX, rootY, ik.jointX, ik.jointY, 20, false, isFar);

    // Светящийся шарнир колена/локтя
    ctx.save();
    ctx.fillStyle = '#0d1528';
    ctx.beginPath();
    ctx.arc(ik.jointX, ik.jointY, 9.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isFar ? '#1e8ec4' : '#32d4ff';
    ctx.lineWidth = 2.4;
    if (!isFar) {
      ctx.shadowColor = '#32d4ff';
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.arc(ik.jointX, ik.jointY, 5.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Голень/предплечье
    drawCapsuleSegment(ik.jointX, ik.jointY, ik.endX, ik.endY, 17, false, isFar);

    // Округлая магнитная лапка Astro Bot со светящейся подушечкой
    ctx.save();
    ctx.translate(ik.endX, ik.endY);

    const pawGrad = ctx.createRadialGradient(-3, -5, 2, 0, 0, 16);
    if (isFar) {
      pawGrad.addColorStop(0, '#a8c2e4');
      pawGrad.addColorStop(1, '#445d87');
    } else {
      pawGrad.addColorStop(0, '#ffffff');
      pawGrad.addColorStop(0.6, '#d4e6ff');
      pawGrad.addColorStop(1, '#6f8fb8');
    }

    ctx.fillStyle = pawGrad;
    ctx.beginPath();
    ctx.ellipse(3, -1, 14.5, 10, 0, Math.PI, 0);
    ctx.lineTo(17, 4);
    ctx.quadraticCurveTo(3, 8, -11, 4);
    ctx.closePath();
    ctx.fill();

    // Голубая неоновая подошва
    ctx.fillStyle = isFar ? '#1f88bd' : '#32d4ff';
    if (!isFar) {
      ctx.shadowColor = '#32d4ff';
      ctx.shadowBlur = 10;
    }
    ctx.beginPath();
    ctx.ellipse(3, 4.5, 11.5, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTail(tailBaseX, tailBaseY, now) {
    ctx.save();
    ctx.translate(tailBaseX, tailBaseY);

    const wave = rig.tailWag;
    const lift = rig.tailLift;

    const c1x = -26;
    const c1y = -18 + lift * 22 + wave * 14;
    const c2x = -54;
    const c2y = -52 + lift * 35 + wave * 28;
    const tipX = -70 + wave * 22;
    const tipY = -74 + lift * 30 - Math.abs(wave) * 12;

    // Тёмный гибкий кабель хвоста
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#182442';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tipX, tipY);
    ctx.stroke();

    // Светящаяся голубая трубка внутри
    ctx.strokeStyle = '#33d4ff';
    ctx.shadowColor = '#33d4ff';
    ctx.shadowBlur = 12;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tipX, tipY);
    ctx.stroke();

    // Светящаяся комета на кончике хвоста (как комета на скриншоте!)
    const tipAngle = Math.atan2(tipY - c2y, tipX - c2x);
    ctx.translate(tipX, tipY);
    ctx.rotate(tipAngle);

    const cometGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
    cometGrad.addColorStop(0, '#ffffff');
    cometGrad.addColorStop(0.35, '#54e2ff');
    cometGrad.addColorStop(1, 'rgba(51, 212, 255, 0)');
    ctx.fillStyle = cometGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();

    // Хвостик кометы + микро-искры
    const shimmer = 0.75 + 0.25 * Math.sin(now * 0.01);
    ctx.fillStyle = `rgba(220, 250, 255, ${shimmer})`;
    ctx.beginPath();
    ctx.ellipse(-6, 0, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(2, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawTorso(now) {
    ctx.save();
    ctx.translate(rig.torsoX, rig.torsoY);
    ctx.rotate(rig.torsoPitch);

    // Тёмный внутренний остов корпуса
    ctx.fillStyle = '#11192e';
    ctx.beginPath();
    ctx.ellipse(0, 4, 58, 36, 0, 0, Math.PI * 2);
    ctx.fill();

    // Гладкая перламутровая броня спины и боков (стиль Astro Bot)
    const bodyGrad = ctx.createLinearGradient(-40, -42, 40, 42);
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.45, '#ddeaff');
    bodyGrad.addColorStop(0.85, '#8faed9');
    bodyGrad.addColorStop(1, '#5874a3');

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(-58, -32, 116, 66, 33);
    ctx.fill();

    // Сине-голубая накладка спины / рюкзачок энергии
    const packGrad = ctx.createLinearGradient(-30, -34, 10, 10);
    packGrad.addColorStop(0, '#1e3a6e');
    packGrad.addColorStop(1, '#0b142b');
    ctx.fillStyle = packGrad;
    ctx.beginPath();
    ctx.roundRect(-42, -33, 66, 32, 16);
    ctx.fill();

    // Неоновая полоса вдоль шва корпуса
    ctx.strokeStyle = '#32d4ff';
    ctx.shadowColor = '#32d4ff';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-36, -12);
    ctx.quadraticCurveTo(-8, -4, 18, -12);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Прозрачное космическое ядро-туманность на груди
    ctx.save();
    ctx.translate(36, 2);
    ctx.fillStyle = '#070e20';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();

    const pulse = 0.8 + 0.2 * Math.sin(now * (currentState === 'sleep' ? 0.002 : 0.005));
    const coreGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, 15);
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.35, `rgba(60, 220, 255, ${pulse})`);
    coreGrad.addColorStop(0.75, 'rgba(92, 85, 255, 0.7)');
    coreGrad.addColorStop(1, 'rgba(10, 20, 45, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#6be2ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 16.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Светящийся ошейник
    ctx.save();
    ctx.translate(42, -20);
    ctx.rotate(-0.45);
    ctx.fillStyle = '#18284d';
    ctx.beginPath();
    ctx.roundRect(-16, -6, 36, 12, 6);
    ctx.fill();
    ctx.strokeStyle = '#38d8ff';
    ctx.shadowColor = '#38d8ff';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(16, 0);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawEar(x, y, angle, isFar) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Шарнирное крепление уха
    ctx.fillStyle = isFar ? '#121b33' : '#1b294a';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();

    // Лопасть уха Astro Bot
    const earGrad = ctx.createLinearGradient(-10, -4, 14, 52);
    if (isFar) {
      earGrad.addColorStop(0, '#9eb8db');
      earGrad.addColorStop(1, '#4b6591');
    } else {
      earGrad.addColorStop(0, '#ffffff');
      earGrad.addColorStop(0.55, '#d5e6ff');
      earGrad.addColorStop(1, '#7a9ac4');
    }

    ctx.fillStyle = earGrad;
    ctx.beginPath();
    ctx.roundRect(-12, -2, 24, 54, 12);
    ctx.fill();

    // Внутренняя светящаяся вставка-антенна
    ctx.fillStyle = '#091124';
    ctx.beginPath();
    ctx.roundRect(-7, 8, 14, 34, 7);
    ctx.fill();

    ctx.fillStyle = isFar ? '#2194cc' : '#32d4ff';
    if (!isFar) {
      ctx.shadowColor = '#32d4ff';
      ctx.shadowBlur = 10;
    }
    ctx.beginPath();
    ctx.roundRect(-3.5, 13, 7, 24, 3.5);
    ctx.fill();

    ctx.restore();
  }

  // Отрисовка сердечка для глаз на визоре
  function drawVisorHeart(x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.4);
    ctx.bezierCurveTo(-size * 1.1, -size * 0.4, -size * 0.55, -size * 1.25, 0, -size * 0.45);
    ctx.bezierCurveTo(size * 0.55, -size * 1.25, size * 1.1, -size * 0.4, 0, size * 0.4);
    ctx.fill();
    ctx.restore();
  }

  // Фирменный тёмный экран-визор с глазами-капсулами из скриншота пользователя!
  function drawHead(now) {
    ctx.save();
    ctx.translate(rig.headX, rig.headY);
    ctx.rotate(rig.headAngle + rig.headRoll);

    // Дальнее ухо (рисуется за головой)
    drawEar(36, -24, rig.earFarAngle, true);

    // Гладкий объёмный шлем Astro Bot щенка
    const headGrad = ctx.createRadialGradient(-16, -28, 10, 0, 0, 72);
    headGrad.addColorStop(0, '#ffffff');
    headGrad.addColorStop(0.55, '#dceaff');
    headGrad.addColorStop(0.88, '#8daed9');
    headGrad.addColorStop(1, '#5b78a6');

    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.roundRect(-58, -48, 122, 92, 44);
    ctx.fill();

    // Сине-голубая подсветка макушки / сенсорная звёздочка
    ctx.fillStyle = '#32d4ff';
    ctx.shadowColor = '#32d4ff';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(-8, -48, 30, 5, 2.5);
    ctx.fill();
    ctx.shadowBlur = 0;

    // -----------------------------------------------------------------------
    // ТЁМНЫЙ СТЕКЛЯННЫЙ ВИЗОР (в точности как мордочка на вашем скриншоте)
    // -----------------------------------------------------------------------
    const vx = -36;
    const vy = -34;
    const vw = 94;
    const vh = 68;

    // Тёмно-синий ободок корпуса визора
    ctx.fillStyle = '#18243d';
    ctx.beginPath();
    ctx.roundRect(vx - 3, vy - 3, vw + 6, vh + 6, 26);
    ctx.fill();

    // Внутренняя глубокая темнота экрана
    const screenGrad = ctx.createLinearGradient(vx, vy, vx, vy + vh);
    screenGrad.addColorStop(0, '#070d1b');
    screenGrad.addColorStop(0.5, '#03060f');
    screenGrad.addColorStop(1, '#091224');
    ctx.fillStyle = screenGrad;
    ctx.beginPath();
    ctx.roundRect(vx, vy, vw, vh, 23);
    ctx.fill();

    // Положение глаз на визоре (с учётом лёгкого поворота взгляда)
    const eyeCenterX = vx + vw * 0.54;
    const eyeCenterY = vy + vh * 0.48;
    const leftEyeX = eyeCenterX - 18;
    const rightEyeX = eyeCenterX + 18;

    const cyan = '#2dc8ff';

    // Эмоции глаз на экране-визоре
    if (currentState === 'sleep') {
      // Сонные светящиеся дуги
      ctx.strokeStyle = cyan;
      ctx.shadowColor = cyan;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      for (const ex of [leftEyeX, rightEyeX]) {
        ctx.beginPath();
        ctx.arc(ex, eyeCenterY + 2, 10, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;

    } else if (currentState === 'love') {
      // Влюблённые глаза-сердечки + неоновый румянец
      const pulse = 1 + Math.sin(now * 0.008) * 0.08;
      drawVisorHeart(leftEyeX, eyeCenterY + 3, 13 * pulse, '#38d8ff');
      drawVisorHeart(rightEyeX, eyeCenterY + 3, 13 * pulse, '#38d8ff');

      ctx.fillStyle = 'rgba(255, 110, 210, 0.5)';
      ctx.shadowColor = '#ff6ed2';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.ellipse(leftEyeX - 10, eyeCenterY + 18, 7, 3.2, 0, 0, Math.PI * 2);
      ctx.ellipse(rightEyeX + 10, eyeCenterY + 18, 7, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

    } else if (currentState === 'cough') {
      // Прищуренные > < при кашле звёздами
      ctx.strokeStyle = cyan;
      ctx.shadowColor = cyan;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(leftEyeX - 8, eyeCenterY - 8);
      ctx.lineTo(leftEyeX + 6, eyeCenterY);
      ctx.lineTo(leftEyeX - 8, eyeCenterY + 8);
      ctx.moveTo(rightEyeX + 8, eyeCenterY - 8);
      ctx.lineTo(rightEyeX - 6, eyeCenterY);
      ctx.lineTo(rightEyeX + 8, eyeCenterY + 8);
      ctx.stroke();
      ctx.shadowBlur = 0;

    } else if (currentState === 'howl' || currentState === 'chew' || currentState === 'scratch') {
      // Счастливые дуги ^ ^ (или подмигивание при чесании уха)
      ctx.strokeStyle = cyan;
      ctx.shadowColor = cyan;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(leftEyeX, eyeCenterY + 5, 10, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();

      if (currentState === 'scratch') {
        // Второй глаз слегка приоткрыт
        ctx.fillStyle = cyan;
        ctx.beginPath();
        ctx.roundRect(rightEyeX - 9, eyeCenterY - 7, 18, 16, 8);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(rightEyeX, eyeCenterY + 5, 10, 1.15 * Math.PI, 1.85 * Math.PI);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;

    } else {
      // ВАШИ ИКОНИЧЕСКИЕ ГЛАЗА-КАПСУЛЫ со скриншота!
      const eyeW = 21;
      let eyeH = 31 * (1 - blinkAmount * 0.88);
      if (currentState === 'listen') eyeH *= 1.12;
      if (currentState === 'dig') eyeH *= 0.82;

      const lookOffsetY = currentState === 'sniff' ? 4 : (currentState === 'listen' ? -2 : 0);

      ctx.fillStyle = cyan;
      ctx.shadowColor = cyan;
      ctx.shadowBlur = 18;

      ctx.beginPath();
      ctx.roundRect(leftEyeX - eyeW / 2, eyeCenterY - eyeH / 2 + lookOffsetY, eyeW, Math.max(3, eyeH), 10.5);
      ctx.roundRect(rightEyeX - eyeW / 2, eyeCenterY - eyeH / 2 + lookOffsetY, eyeW, Math.max(3, eyeH), 10.5);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Если нюхает — лёгкая линия сканера вниз
      if (currentState === 'sniff') {
        const scanGrad = ctx.createLinearGradient(vx + vw - 10, vy + vh, vx + vw + 38, vy + vh + 70);
        scanGrad.addColorStop(0, 'rgba(45, 200, 255, 0.35)');
        scanGrad.addColorStop(1, 'rgba(45, 200, 255, 0)');
        ctx.fillStyle = scanGrad;
        ctx.beginPath();
        ctx.moveTo(vx + vw - 16, vy + vh - 6);
        ctx.lineTo(vx + vw + 46, vy + vh + 56);
        ctx.lineTo(vx + vw - 12, vy + vh + 64);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Цифровой голографический ротик/индикатор голоса при лае или вое
    if (currentState === 'bark' || currentState === 'howl') {
      const voiceAmp = currentState === 'bark'
        ? Math.max(0.2, Math.abs(Math.sin(now * 0.02)))
        : 0.65 + 0.35 * Math.sin(now * 0.015);
      ctx.fillStyle = '#5be4ff';
      ctx.shadowColor = '#32d4ff';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.roundRect(eyeCenterX - 9, vy + vh - 12 - voiceAmp * 3, 18, 4 + voiceAmp * 6, 4);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Блик на изогнутом стекле визора
    const glassShine = ctx.createLinearGradient(vx, vy, vx, vy + 24);
    glassShine.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    glassShine.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glassShine;
    ctx.beginPath();
    ctx.roundRect(vx + 6, vy + 4, vw - 12, 22, 14);
    ctx.fill();

    // Милый глянцевый носик-датчик на краю мордочки
    ctx.fillStyle = '#19294d';
    ctx.beginPath();
    ctx.ellipse(vx + vw + 2, vy + vh * 0.56, 7.5, 5.5, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6fe6ff';
    ctx.beginPath();
    ctx.ellipse(vx + vw + 1, vy + vh * 0.54, 3, 1.5, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Ближнее ухо (рисуется поверх боковой панели головы)
    drawEar(-38, -16, rig.earNearAngle, false);

    ctx.restore();
  }

  // Кибер-кость для действия "грызёт кость"
  function drawCyberBone(now) {
    if (boneOpacity <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = boneOpacity;
    ctx.translate(78, -8);
    ctx.rotate(-0.08 + Math.sin(now * 0.016) * 0.04);

    ctx.shadowColor = '#38d8ff';
    ctx.shadowBlur = 16;
    const boneGrad = ctx.createLinearGradient(-28, -10, 28, 10);
    boneGrad.addColorStop(0, '#ffffff');
    boneGrad.addColorStop(0.5, '#7deaff');
    boneGrad.addColorStop(1, '#32b8ff');
    ctx.fillStyle = boneGrad;

    ctx.beginPath();
    ctx.arc(-22, -6, 7.5, 0, Math.PI * 2);
    ctx.arc(-22, 6, 7.5, 0, Math.PI * 2);
    ctx.arc(22, -6, 7.5, 0, Math.PI * 2);
    ctx.arc(22, 6, 7.5, 0, Math.PI * 2);
    ctx.roundRect(-22, -5.5, 44, 11, 5);
    ctx.fill();

    ctx.restore();
  }

  // Отрисовка всего щенка Nova в сборе (правильный порядок слоёв глубины)
  function drawNova(now) {
    const { scale, originX, originY } = getStageTransform();

    ctx.save();
    ctx.translate(originX, originY);
    ctx.scale(scale, scale);

    // Светящаяся тень / отражение на поверхности под Nova
    const shadowGrad = ctx.createRadialGradient(0, 6, 10, 0, 6, 130);
    shadowGrad.addColorStop(0, 'rgba(45, 200, 255, 0.34)');
    shadowGrad.addColorStop(0.55, 'rgba(60, 105, 255, 0.14)');
    shadowGrad.addColorStop(1, 'rgba(6, 10, 24, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(0, 6, 132, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Координаты тазобедренных и плечевых суставов, привязанные к наклону туловища
    const cosP = Math.cos(rig.torsoPitch);
    const sinP = Math.sin(rig.torsoPitch);
    const attach = (ox, oy) => ({
      x: rig.torsoX + ox * cosP - oy * sinP,
      y: rig.torsoY + ox * sinP + oy * cosP
    });

    const tailSocket = attach(-54, -8);
    const hipFar = attach(-36, 10);
    const hipNear = attach(-28, 18);
    const shoulderFar = attach(34, 8);
    const shoulderNear = attach(26, 18);

    // 1. Хвост
    drawTail(tailSocket.x, tailSocket.y, now);

    // 2. Дальние лапы (слегка затемнены для объёма)
    drawRoboticLeg(hipFar.x, hipFar.y, rig.footBF.x, rig.footBF.y, 50, 48, 1, true);
    drawRoboticLeg(shoulderFar.x, shoulderFar.y, rig.footFF.x, rig.footFF.y, 46, 46, -1, true);

    // 3. Корпус
    drawTorso(now);

    // 4. Кость (лежит между передними лапами)
    drawCyberBone(now);

    // 5. Ближние лапы
    drawRoboticLeg(hipNear.x, hipNear.y, rig.footBN.x, rig.footBN.y, 52, 50, 1, false);
    drawRoboticLeg(shoulderNear.x, shoulderNear.y, rig.footFN.x, rig.footFN.y, 46, 46, -1, false);

    // 6. Голова и визор
    drawHead(now);

    ctx.restore();
  }

  // =========================================================================
  // Отрисовка частиц
  // =========================================================================
  function drawStar(x, y, r, rot, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a + Math.PI / 4) * (r * 0.36), Math.sin(a + Math.PI / 4) * (r * 0.36));
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function updateAndDrawParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= p.decay;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }

      if (p.type === 'star') {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.04;
        p.rot += p.vRot;
        drawStar(p.x, p.y, p.size * p.life, p.rot, p.color, p.life);
      } else if (p.type === 'dot') {
        p.x += p.vx;
        p.y += p.vy;
        if (p.gravity) p.vy += p.gravity;
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'arc') {
        p.r += (p.maxR - p.r) * 0.09;
        ctx.save();
        ctx.globalAlpha = p.life * 0.8;
        ctx.strokeStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 14;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, p.angleStart, p.angleEnd);
        ctx.stroke();
        ctx.restore();
      } else if (p.type === 'heart') {
        p.x += p.vx + Math.sin(p.life * 9) * 0.45;
        p.y += p.vy;
        ctx.save();
        ctx.globalAlpha = p.life;
        drawVisorHeart(p.x, p.y, p.size, p.color);
        ctx.restore();
      } else if (p.type === 'z') {
        p.x += p.vx;
        p.y += p.vy;
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.font = `700 ${Math.round(p.size)}px system-ui, sans-serif`;
        ctx.fillText('Z', p.x, p.y);
        ctx.restore();
      }
    }
  }

  function render(now) {
    const dt = Math.min(48, now - lastFrameTime);
    lastFrameTime = now;

    updateTimelineAndRig(now, dt);
    drawBackdrop(now);
    drawNova(now);
    updateAndDrawParticles();

    requestAnimationFrame(render);
  }

  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(render);
})();