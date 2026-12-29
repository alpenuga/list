(() => {
  'use strict';

  function initNova() {
    const canvas = document.getElementById('nova-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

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

    let blinkAmount = 0;
    let nextBlinkAt = performance.now() + 2600;
    let isBlinking = false;

    let moonBoost = 0;
    let boneOpacity = 0;

    // Скелет кибер-щенка Nova (в локальных координатах, y=0 — уровень земли)
    const rig = {
      torsoX: -12,
      torsoY: -112,
      torsoPitch: 0,
      headX: 66,
      headY: -162,
      headAngle: 0,
      headTilt: 0,
      jawOpen: 0,
      earNearAngle: 0.25,
      earFarAngle: -0.18,
      tailWag: 0,
      tailLift: -0.35,
      footBF: { x: -64, y: -7 },
      footBN: { x: -48, y: 0 },
      footFF: { x: 52, y: -7 },
      footFN: { x: 34, y: 0 }
    };

    function lerp(a, b, t) {
      return a + (b - a) * t;
    }

    function clamp(v, min, max) {
      return Math.max(min, Math.min(max, v));
    }

    // Универсальный скруглённый прямоугольник (работает во всех WebView/PWA)
    function roundRectPath(x, y, w, h, r, newPath = true) {
      const rw = Math.max(0, w);
      const rh = Math.max(0, h);
      const rad = Math.max(0, Math.min(r, rw / 2, rh / 2));
      if (newPath) ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.lineTo(x + rw - rad, y);
      ctx.quadraticCurveTo(x + rw, y, x + rw, y + rad);
      ctx.lineTo(x + rw, y + rh - rad);
      ctx.quadraticCurveTo(x + rw, y + rh, x + rw - rad, y + rh);
      ctx.lineTo(x + rad, y + rh);
      ctx.quadraticCurveTo(x, y + rh, x, y + rh - rad);
      ctx.lineTo(x, y + rad);
      ctx.quadraticCurveTo(x, y, x + rad, y);
      ctx.closePath();
    }

    // Правильная собачья кинематика суставов:
    // preferForward = true  -> колено задней лапы всегда смотрит вперёд (+X)
    // preferForward = false -> локоть передней лапы всегда смотрит назад (-X)
    function solveCanineIK(rootX, rootY, targetX, targetY, len1, len2, preferForward) {
      const dx = targetX - rootX;
      const dy = targetY - rootY;
      const rawDist = Math.hypot(dx, dy) || 0.001;
      const maxDist = (len1 + len2) * 0.985;
      const minDist = Math.abs(len1 - len2) + 3;
      const d = clamp(rawDist, minDist, maxDist);

      const baseAngle = Math.atan2(dy, dx);
      const cosAngle = clamp((len1 * len1 + d * d - len2 * len2) / (2 * len1 * d), -1, 1);
      const offsetAngle = Math.acos(cosAngle);

      const j1x = rootX + Math.cos(baseAngle + offsetAngle) * len1;
      const j1y = rootY + Math.sin(baseAngle + offsetAngle) * len1;
      const j2x = rootX + Math.cos(baseAngle - offsetAngle) * len1;
      const j2y = rootY + Math.sin(baseAngle - offsetAngle) * len1;

      const pickFirst = preferForward ? (j1x >= j2x) : (j1x <= j2x);
      const jointX = pickFirst ? j1x : j2x;
      const jointY = pickFirst ? j1y : j2y;

      const endX = rootX + (dx / rawDist) * d;
      const endY = rootY + (dy / rawDist) * d;

      return { jointX, jointY, endX, endY };
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth || window.innerWidth || document.documentElement.clientWidth || 360;
      height = canvas.clientHeight || window.innerHeight || document.documentElement.clientHeight || 640;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initStars();
    }

    function initStars() {
      stars.length = 0;
      const count = Math.max(45, Math.floor((width * height) / 6800));
      for (let i = 0; i < count; i++) {
        stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          r: Math.random() * 1.7 + 0.5,
          phase: Math.random() * Math.PI * 2,
          speed: 0.008 + Math.random() * 0.02,
          color: Math.random() > 0.72 ? '#7ee4ff' : (Math.random() > 0.45 ? '#d8e9ff' : '#cbb8ff')
        });
      }
    }

    function getStageTransform() {
      const scale = clamp(Math.min(width / 380, height / 430), 0.65, 1.5);
      const originX = width * 0.47;
      const originY = height * 0.74;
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

    // =======================================================================
    // Генераторы космических частиц для действий
    // =======================================================================
    function spawnStarsCough(lx, ly) {
      const p = localToScreen(lx, ly);
      for (let i = 0; i < 12; i++) {
        const a = -0.22 + (Math.random() - 0.5) * 0.85;
        const spd = (3.0 + Math.random() * 4.5) * p.scale;
        particles.push({
          type: 'star',
          x: p.x,
          y: p.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 0.4 * p.scale,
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
        maxR: 95 * p.scale,
        angleStart: -0.5,
        angleEnd: 0.5,
        life: 1,
        decay: 0.032,
        color: '#2dd4ff'
      });
      for (let i = 0; i < 5; i++) {
        const a = (Math.random() - 0.5) * 0.8;
        const spd = (2.4 + Math.random() * 2.6) * p.scale;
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
        maxR: 220 * p.scale,
        angleStart: -Math.PI * 0.48,
        angleEnd: Math.PI * 0.04,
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
          vx: (-2.5 - Math.random() * 3.4) * p.scale,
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
        x: p.x + (Math.random() - 0.5) * 60 * p.scale,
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
        angleStart: -Math.PI * 0.78,
        angleEnd: -Math.PI * 0.22,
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

    // =======================================================================
    // Расчёт поз для всех 13 действий в 2-минутном цикле
    // =======================================================================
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

      const t = now * 0.001;
      const target = {
        torsoX: -12,
        torsoY: -112 + Math.sin(t * 2.2) * 2.2,
        torsoPitch: 0,
        headX: 66,
        headY: -162 + Math.sin(t * 2.2 - 0.4) * 2.5,
        headAngle: 0,
        headTilt: 0,
        jawOpen: 0,
        earNearAngle: 0.25 + Math.sin(t * 2.2) * 0.03,
        earFarAngle: -0.18 - Math.sin(t * 2.2) * 0.03,
        tailWag: Math.sin(t * 3.5) * 0.2,
        tailLift: -0.35,
        footBF: { x: -64, y: -7 },
        footBN: { x: -48, y: 0 },
        footFF: { x: 52, y: -7 },
        footFN: { x: 34, y: 0 }
      };

      if (currentState === 'wag') {
        const bounce = Math.abs(Math.sin(t * 7.2));
        target.torsoY = -112 - bounce * 6;
        target.torsoPitch = -0.03;
        target.headY = -164 - bounce * 7;
        target.headAngle = -0.05;
        target.headTilt = Math.sin(t * 3.6) * 0.1;
        target.tailWag = Math.sin(t * 16) * 0.72;
        target.tailLift = -0.62;
        target.earNearAngle = 0.12 + bounce * 0.14;
        target.earFarAngle = -0.12 - bounce * 0.14;

      } else if (currentState === 'sniff') {
        const prowl = Math.sin(t * 2.1);
        const bob = Math.sin(t * 11) * 3.5;
        target.torsoX = -8 + prowl * 16;
        target.torsoY = -102 + Math.abs(prowl) * 3;
        target.torsoPitch = 0.2;
        target.headX = 82 + prowl * 16;
        target.headY = -58 + bob;
        target.headAngle = 0.58 + Math.sin(t * 9) * 0.06;
        target.earNearAngle = 0.55;
        target.earFarAngle = 0.25;
        target.tailWag = Math.sin(t * 5) * 0.28;
        target.tailLift = -0.15;
        const stepA = Math.max(0, Math.sin(t * 4.2)) * 9;
        const stepB = Math.max(0, -Math.sin(t * 4.2)) * 9;
        target.footBF = { x: -64 + prowl * 14, y: -7 - stepB };
        target.footBN = { x: -46 + prowl * 14, y: -stepA };
        target.footFF = { x: 54 + prowl * 14, y: -7 - stepA };
        target.footFN = { x: 36 + prowl * 14, y: -stepB };

      } else if (currentState === 'dig') {
        const phase = stateElapsed * 0.017;
        target.torsoX = -16;
        target.torsoY = -98 + Math.sin(phase * 2) * 3.5;
        target.torsoPitch = 0.28;
        target.headX = 76;
        target.headY = -78 + Math.sin(phase * 2) * 4;
        target.headAngle = 0.45;
        target.earNearAngle = 0.42;
        target.earFarAngle = 0.1;
        target.tailWag = Math.sin(t * 15) * 0.58;
        target.tailLift = -0.55;
        target.footBF = { x: -68, y: -7 };
        target.footBN = { x: -50, y: 0 };
        target.footFN = {
          x: 42 + Math.cos(phase) * 20,
          y: -12 + Math.sin(phase) * 16
        };
        target.footFF = {
          x: 60 + Math.cos(phase + Math.PI) * 20,
          y: -16 + Math.sin(phase + Math.PI) * 16
        };

        const beat = Math.floor(stateElapsed / 170);
        if (beat !== lastActionBeat) {
          lastActionBeat = beat;
          spawnDigParticles(44, -2);
        }

      } else if (currentState === 'bark') {
        const cycle = (stateElapsed % 650) / 650;
        const hop = cycle < 0.35 ? Math.sin((cycle / 0.35) * Math.PI) : 0;
        target.torsoY = -112 - hop * 15;
        target.torsoPitch = -0.08 * hop;
        target.headX = 70;
        target.headY = -168 - hop * 20;
        target.headAngle = -0.24 * hop;
        target.jawOpen = 0.42 * hop;
        target.earNearAngle = 0.1 - hop * 0.26;
        target.earFarAngle = -0.1 + hop * 0.22;
        target.tailWag = Math.sin(t * 17) * 0.65;
        target.tailLift = -0.6;
        target.footFN = { x: 34 + hop * 6, y: -hop * 14 };
        target.footFF = { x: 52 + hop * 6, y: -7 - hop * 14 };

        const beat = Math.floor(stateElapsed / 650);
        if (beat !== lastActionBeat && cycle > 0.12) {
          lastActionBeat = beat;
          spawnBarkPulse(136, -152);
        }

      } else if (currentState === 'cough') {
        const cycle = (stateElapsed % 1300) / 1300;
        const inhale = cycle < 0.35 ? Math.sin((cycle / 0.35) * Math.PI * 0.5) : 0;
        const cough = cycle >= 0.35 && cycle < 0.62 ? Math.sin(((cycle - 0.35) / 0.27) * Math.PI) : 0;
        target.torsoX = -12 + cough * 8 - inhale * 4;
        target.torsoY = -110 - inhale * 6 + cough * 10;
        target.torsoPitch = -0.06 * inhale + 0.15 * cough;
        target.headX = 72 + cough * 18 - inhale * 8;
        target.headY = -158 - inhale * 8 + cough * 26;
        target.headAngle = -0.14 * inhale + 0.28 * cough;
        target.jawOpen = 0.46 * cough;
        target.earNearAngle = 0.32 + cough * 0.25;
        target.earFarAngle = -0.15 - cough * 0.16;

        const beat = Math.floor(stateElapsed / 1300);
        if (beat !== lastActionBeat && cycle > 0.42) {
          lastActionBeat = beat;
          spawnStarsCough(142, -108);
        }

      } else if (currentState === 'shake') {
        const shimmy = Math.sin(t * 36);
        target.torsoX = -12 + shimmy * 7;
        target.torsoY = -110 + Math.abs(shimmy) * 3;
        target.torsoPitch = shimmy * 0.07;
        target.headX = 66 - shimmy * 9;
        target.headY = -156;
        target.headAngle = 0.08;
        target.headTilt = shimmy * 0.34;
        target.earNearAngle = 0.25 + Math.sin(t * 36 - 0.7) * 0.65;
        target.earFarAngle = -0.25 - Math.sin(t * 36 - 0.7) * 0.65;
        target.tailWag = Math.sin(t * 36 - 1.4) * 0.85;

        const beat = Math.floor(stateElapsed / 110);
        if (beat !== lastActionBeat) {
          lastActionBeat = beat;
          spawnShakeSparks(18, -135);
        }

      } else if (currentState === 'listen') {
        const tiltWave = Math.sin(t * 1.6);
        target.torsoY = -114;
        target.headX = 66;
        target.headY = -168;
        target.headAngle = -0.06;
        target.headTilt = tiltWave * 0.26;
        target.earNearAngle = -0.42 + Math.sin(t * 6) * 0.08; // ушко приподнято и насторожено
        target.earFarAngle = 0.22 - Math.sin(t * 6) * 0.08;
        target.tailWag = Math.sin(t * 2) * 0.1;

        const beat = Math.floor(stateElapsed / 1400);
        if (beat !== lastActionBeat) {
          lastActionBeat = beat;
          spawnListenRipple(48, -218);
        }

      } else if (currentState === 'sit') {
        target.torsoX = -24;
        target.torsoY = -82 + Math.sin(t * 2.2) * 2;
        target.torsoPitch = -0.42;
        target.headX = 36;
        target.headY = -172 + Math.sin(t * 2.2 - 0.3) * 2.5;
        target.headAngle = -0.02;
        target.headTilt = Math.sin(t * 1.1) * 0.05;
        target.tailWag = Math.sin(t * 3.8) * 0.26;
        target.tailLift = -0.05;
        target.footBF = { x: -50, y: -7 };
        target.footBN = { x: -24, y: 0 };
        target.footFF = { x: 50, y: -7 };
        target.footFN = { x: 32, y: 0 };

      } else if (currentState === 'scratch') {
        const rub = Math.sin(t * 28);
        target.torsoX = -28;
        target.torsoY = -78;
        target.torsoPitch = -0.35;
        target.headX = 24;
        target.headY = -150 + rub * 3.5;
        target.headAngle = 0.2;
        target.headTilt = -0.26 + rub * 0.06;
        target.earNearAngle = 0.55 + rub * 0.16;
        target.earFarAngle = -0.15;
        target.tailWag = Math.sin(t * 6) * 0.22;
        target.tailLift = -0.05;
        target.footBF = { x: -50, y: -7 };
        // Задняя лапа тянется прямо к основанию уха и чешет его
        target.footBN = { x: -4 + rub * 8, y: -154 + rub * 8 };
        target.footFF = { x: 52, y: -7 };
        target.footFN = { x: 34, y: 0 };

      } else if (currentState === 'howl') {
        const pulse = Math.sin(t * 3.2);
        target.torsoX = -24;
        target.torsoY = -83 + pulse * 2;
        target.torsoPitch = -0.44;
        target.headX = 28;
        target.headY = -176;
        target.headAngle = -0.66 + pulse * 0.04;
        target.jawOpen = 0.3 + pulse * 0.08;
        target.earNearAngle = 0.45;
        target.earFarAngle = -0.32;
        target.tailWag = Math.sin(t * 2) * 0.14;
        target.tailLift = -0.1;
        target.footBF = { x: -50, y: -7 };
        target.footBN = { x: -24, y: 0 };
        target.footFF = { x: 50, y: -7 };
        target.footFN = { x: 32, y: 0 };

        const beat = Math.floor(stateElapsed / 1050);
        if (beat !== lastActionBeat) {
          lastActionBeat = beat;
          spawnHowlWave(76, -218);
        }

      } else if (currentState === 'chew') {
        const chomp = Math.sin(t * 16);
        target.torsoX = -24;
        target.torsoY = -44;
        target.torsoPitch = 0.14;
        target.headX = 64;
        target.headY = -62 + chomp * 4.5;
        target.headAngle = 0.36 + chomp * 0.08;
        target.jawOpen = 0.22 + (chomp * 0.5 + 0.5) * 0.22;
        target.headTilt = Math.sin(t * 4) * 0.07;
        target.earNearAngle = 0.38;
        target.earFarAngle = -0.18;
        target.tailWag = Math.sin(t * 11) * 0.5;
        target.tailLift = -0.15;
        target.footBF = { x: -72, y: -7 };
        target.footBN = { x: -52, y: 0 };
        target.footFF = { x: 88, y: -7 };
        target.footFN = { x: 64, y: 0 };

      } else if (currentState === 'love') {
        const sway = Math.sin(t * 2.6);
        target.torsoX = -24;
        target.torsoY = -82;
        target.torsoPitch = -0.38;
        target.headX = 40;
        target.headY = -172;
        target.headAngle = -0.06;
        target.headTilt = sway * 0.18;
        target.earNearAngle = 0.15;
        target.earFarAngle = -0.1;
        target.tailWag = Math.sin(t * 14) * 0.68;
        target.tailLift = -0.15;
        target.footBF = { x: -50, y: -7 };
        target.footBN = { x: -24, y: 0 };
        target.footFF = { x: 50, y: -7 };
        target.footFN = { x: 32, y: 0 };

        const beat = Math.floor(stateElapsed / 520);
        if (beat !== lastActionBeat) {
          lastActionBeat = beat;
          spawnHeart(46, -218);
        }

      } else if (currentState === 'sleep') {
        const breath = Math.sin(t * 1.4);
        target.torsoX = -24;
        target.torsoY = -36 + breath * 2.2;
        target.torsoPitch = 0.06;
        target.headX = 62;
        target.headY = -34 + breath * 1.8;
        target.headAngle = 0.16;
        target.headTilt = 0.05;
        target.earNearAngle = 0.65;
        target.earFarAngle = -0.4;
        target.tailWag = 0.35;
        target.tailLift = 0.14;
        target.footBF = { x: -72, y: -7 };
        target.footBN = { x: -52, y: 0 };
        target.footFF = { x: 86, y: -7 };
        target.footFN = { x: 60, y: 0 };

        const beat = Math.floor(stateElapsed / 1450);
        if (beat !== lastActionBeat) {
          lastActionBeat = beat;
          spawnSleepZ(74, -84);
        }
      }

      const smooth = 1 - Math.exp(-dt * 0.011);
      const fastSmooth = 1 - Math.exp(-dt * 0.022);
      const legSmooth = currentState === 'dig' || currentState === 'scratch' ? fastSmooth : smooth;

      rig.torsoX = lerp(rig.torsoX, target.torsoX, smooth);
      rig.torsoY = lerp(rig.torsoY, target.torsoY, smooth);
      rig.torsoPitch = lerp(rig.torsoPitch, target.torsoPitch, smooth);
      rig.headX = lerp(rig.headX, target.headX, smooth);
      rig.headY = lerp(rig.headY, target.headY, smooth);
      rig.headAngle = lerp(rig.headAngle, target.headAngle, smooth);
      rig.headTilt = lerp(rig.headTilt, target.headTilt, smooth);
      rig.jawOpen = lerp(rig.jawOpen, target.jawOpen, fastSmooth);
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

    // =======================================================================
    // Космический фон и Луна
    // =======================================================================
    function drawBackdrop(now) {
      const bg = ctx.createRadialGradient(width * 0.5, height * 0.36, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.85);
      bg.addColorStop(0, '#12203f');
      bg.addColorStop(0.55, '#070d1d');
      bg.addColorStop(1, '#02040b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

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

      const moonX = width * 0.8;
      const moonY = height * 0.18;
      const moonR = Math.max(18, Math.min(width, height) * 0.062);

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

    // =======================================================================
    // Скульптурные бронепластины и детали кибер-собаки
    // =======================================================================
    function drawTaperedArmorLimb(x1, y1, x2, y2, r1, r2, isFar, accent) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const angle = Math.atan2(dy, dx);
      const len = Math.hypot(dx, dy);

      ctx.save();
      ctx.translate(x1, y1);
      ctx.rotate(angle);

      // Тёмный внутренний титановый каркас
      ctx.fillStyle = isFar ? '#090f1e' : '#10182b';
      roundRectPath(-r1 * 0.4, -r1 * 0.55, len + r1 * 0.4 + r2 * 0.4, r1 * 1.1, r1 * 0.5);
      ctx.fill();

      // Скульптурная белая керамическая броня
      const grad = ctx.createLinearGradient(0, -r1, 0, r1);
      if (isFar) {
        grad.addColorStop(0, '#96afd4');
        grad.addColorStop(0.5, '#597199');
        grad.addColorStop(1, '#2b3b5c');
      } else {
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.45, '#dde9fb');
        grad.addColorStop(0.85, '#89a7d1');
        grad.addColorStop(1, '#4b638a');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-r1 * 0.25, -r1 * 0.88);
      ctx.quadraticCurveTo(len * 0.45, -r1 * 0.95, len + r2 * 0.1, -r2 * 0.82);
      ctx.arc(len, 0, r2 * 0.82, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.quadraticCurveTo(len * 0.45, r1 * 0.85, -r1 * 0.25, r1 * 0.82);
      ctx.arc(0, 0, r1 * 0.85, Math.PI * 0.5, -Math.PI * 0.5);
      ctx.closePath();
      ctx.fill();

      // Тонкий неоновый акцент вдоль бронепластины
      if (accent && !isFar) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(len * 0.18, -r1 * 0.38);
        ctx.lineTo(len * 0.72, -r2 * 0.34);
        ctx.stroke();
      }

      ctx.restore();
    }

    function drawCanineLeg(rootX, rootY, targetX, targetY, len1, len2, isHind, isFar) {
      // Задняя нога: колено вперёд (true); Передняя нога: локоть назад (false)
      const ik = solveCanineIK(rootX, rootY, targetX, targetY, len1, len2, isHind);

      // Верхняя броня бедра / лопатки
      drawTaperedArmorLimb(rootX, rootY, ik.jointX, ik.jointY, 15.5, 10.5, isFar, isHind ? null : '#ff4d6d');

      // Механический шарнир колена / локтя с голубым кольцом
      ctx.save();
      ctx.fillStyle = '#090f1d';
      ctx.beginPath();
      ctx.arc(ik.jointX, ik.jointY, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isFar ? '#1c80b5' : '#2dd4ff';
      ctx.lineWidth = 2.2;
      if (!isFar) {
        ctx.shadowColor = '#2dd4ff';
        ctx.shadowBlur = 8;
      }
      ctx.beginPath();
      ctx.arc(ik.jointX, ik.jointY, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Нижняя броня голени / предплечья
      drawTaperedArmorLimb(ik.jointX, ik.jointY, ik.endX, ik.endY, 10.5, 8.5, isFar, '#2dd4ff');

      // Скульптурная кибер-лапка с чёрной пяткой и белой накладкой (как на 2 картинке!)
      ctx.save();
      ctx.translate(ik.endX, ik.endY);

      // Тёмная амортизирующая пятка/подушка
      ctx.fillStyle = isFar ? '#0b101e' : '#111829';
      ctx.beginPath();
      ctx.ellipse(-1, -1, 13, 8.5, 0, Math.PI, 0);
      ctx.lineTo(15, 3.5);
      ctx.quadraticCurveTo(2, 6, -13, 3.5);
      ctx.closePath();
      ctx.fill();

      // Белый носочек-броня лапки
      const pawGrad = ctx.createLinearGradient(-4, -10, 12, 4);
      if (isFar) {
        pawGrad.addColorStop(0, '#96afd4');
        pawGrad.addColorStop(1, '#3d5278');
      } else {
        pawGrad.addColorStop(0, '#ffffff');
        pawGrad.addColorStop(0.65, '#d8e7fc');
        pawGrad.addColorStop(1, '#6c89b3');
      }
      ctx.fillStyle = pawGrad;
      ctx.beginPath();
      ctx.moveTo(-6, -8);
      ctx.quadraticCurveTo(8, -11, 15, 0);
      ctx.lineTo(15, 3);
      ctx.quadraticCurveTo(4, 4, -4, 0);
      ctx.closePath();
      ctx.fill();

      // Тонкая светящаяся голубая подошва
      ctx.fillStyle = isFar ? '#1b79ab' : '#2dd4ff';
      if (!isFar) {
        ctx.shadowColor = '#2dd4ff';
        ctx.shadowBlur = 9;
      }
      ctx.beginPath();
      ctx.ellipse(3, 3.8, 10, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawCanineTail(tailBaseX, tailBaseY, now) {
      ctx.save();
      ctx.translate(tailBaseX, tailBaseY);

      const wave = rig.tailWag;
      const lift = rig.tailLift;

      const c1x = -24;
      const c1y = -18 + lift * 22 + wave * 12;
      const c2x = -48;
      const c2y = -52 + lift * 34 + wave * 26;
      const tipX = -66 + wave * 20;
      const tipY = -72 + lift * 28 - Math.abs(wave) * 10;

      // Тёмный гибкий позвоночник хвоста
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#121b33';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tipX, tipY);
      ctx.stroke();

      // Белая корневая втулка
      ctx.strokeStyle = '#e2eeff';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(c1x * 0.55, c1y * 0.55);
      ctx.stroke();

      // Неоновая жила внутри хвоста
      ctx.strokeStyle = '#2dd4ff';
      ctx.shadowColor = '#2dd4ff';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, tipX, tipY);
      ctx.stroke();

      // Светящаяся звёздная капля на кончике хвоста
      const shimmer = 0.8 + 0.2 * Math.sin(now * 0.01);
      const tipGrad = ctx.createRadialGradient(tipX, tipY, 1, tipX, tipY, 15);
      tipGrad.addColorStop(0, '#ffffff');
      tipGrad.addColorStop(0.4, `rgba(56, 224, 255, ${shimmer})`);
      tipGrad.addColorStop(1, 'rgba(45, 212, 255, 0)');
      ctx.fillStyle = tipGrad;
      ctx.beginPath();
      ctx.arc(tipX, tipY, 15, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(tipX, tipY, 3.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawMechanicalNeck(attachX, attachY) {
      const neckEndX = rig.headX - 18;
      const neckEndY = rig.headY + 12;

      ctx.save();
      ctx.lineCap = 'round';

      // Основной тёмный каркас шеи (как на 2 картинке)
      ctx.strokeStyle = '#0c1324';
      ctx.lineWidth = 28;
      ctx.beginPath();
      ctx.moveTo(attachX, attachY);
      ctx.quadraticCurveTo((attachX + neckEndX) * 0.5 - 6, (attachY + neckEndY) * 0.5 - 4, neckEndX, neckEndY);
      ctx.stroke();

      // Металлические гидравлические линии
      ctx.strokeStyle = '#334873';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(attachX - 6, attachY - 4);
      ctx.lineTo(neckEndX - 8, neckEndY - 4);
      ctx.moveTo(attachX + 6, attachY + 4);
      ctx.lineTo(neckEndX + 4, neckEndY + 5);
      ctx.stroke();

      // Светящиеся голубые оптические провода внутри шеи
      ctx.strokeStyle = '#2dd4ff';
      ctx.shadowColor = '#2dd4ff';
      ctx.shadowBlur = 8;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(attachX, attachY);
      ctx.quadraticCurveTo((attachX + neckEndX) * 0.5, (attachY + neckEndY) * 0.5, neckEndX, neckEndY);
      ctx.stroke();

      ctx.restore();
    }

    function drawTorso(now) {
      ctx.save();
      ctx.translate(rig.torsoX, rig.torsoY);
      ctx.rotate(rig.torsoPitch);

      // 1. Полупрозрачная тёмная центральная капсула (как на 2 картинке)
      const coreShell = ctx.createLinearGradient(-40, -34, 40, 34);
      coreShell.addColorStop(0, '#17284a');
      coreShell.addColorStop(0.5, '#091122');
      coreShell.addColorStop(1, '#040812');
      ctx.fillStyle = coreShell;
      ctx.beginPath();
      ctx.moveTo(-48, -22);
      ctx.quadraticCurveTo(0, -36, 48, -26);
      ctx.quadraticCurveTo(60, 4, 44, 28);
      ctx.quadraticCurveTo(0, 36, -42, 22);
      ctx.quadraticCurveTo(-58, 4, -48, -22);
      ctx.closePath();
      ctx.fill();

      // Лёгкое космическое свечение внутри полупрозрачного корпуса
      const pulse = 0.75 + 0.25 * Math.sin(now * (currentState === 'sleep' ? 0.002 : 0.005));
      const innerGlow = ctx.createRadialGradient(-4, 2, 2, -4, 2, 34);
      innerGlow.addColorStop(0, `rgba(48, 212, 255, ${0.42 * pulse})`);
      innerGlow.addColorStop(0.6, 'rgba(72, 100, 255, 0.16)');
      innerGlow.addColorStop(1, 'rgba(10, 20, 45, 0)');
      ctx.fillStyle = innerGlow;
      ctx.beginPath();
      ctx.arc(-4, 2, 34, 0, Math.PI * 2);
      ctx.fill();

      // 2. Задняя тазовая белая броня (округлая, аэродинамичная)
      const rumpGrad = ctx.createLinearGradient(-64, -30, -18, 26);
      rumpGrad.addColorStop(0, '#ffffff');
      rumpGrad.addColorStop(0.55, '#d6e5fa');
      rumpGrad.addColorStop(1, '#6884b0');
      ctx.fillStyle = rumpGrad;
      ctx.beginPath();
      ctx.moveTo(-58, -10);
      ctx.quadraticCurveTo(-48, -33, -18, -30);
      ctx.quadraticCurveTo(-24, 0, -28, 22);
      ctx.quadraticCurveTo(-56, 20, -58, -10);
      ctx.closePath();
      ctx.fill();

      // 3. Передняя нагрудная броня с голубым реактором-индикатором (как на 2 картинке)
      const chestGrad = ctx.createLinearGradient(12, -32, 60, 30);
      chestGrad.addColorStop(0, '#ffffff');
      chestGrad.addColorStop(0.5, '#dceaff');
      chestGrad.addColorStop(1, '#6a86b3');
      ctx.fillStyle = chestGrad;
      ctx.beginPath();
      ctx.moveTo(14, -30);
      ctx.quadraticCurveTo(48, -32, 58, -4);
      ctx.quadraticCurveTo(56, 26, 32, 32);
      ctx.quadraticCurveTo(18, 22, 14, -30);
      ctx.closePath();
      ctx.fill();

      // Тёмный щиток на груди + светящееся кольцо и планка
      ctx.save();
      ctx.translate(45, 2);
      ctx.rotate(-0.18);
      ctx.fillStyle = '#0a1224';
      roundRectPath(-10, -18, 18, 36, 8);
      ctx.fill();

      ctx.strokeStyle = '#2dd4ff';
      ctx.shadowColor = '#2dd4ff';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(-1, -4, 4.5, 6.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#2dd4ff';
      roundRectPath(-6, 8, 11, 5, 2.5);
      ctx.fill();
      ctx.restore();

      // 4. Глянцевый блик сверху корпуса
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-42, -26);
      ctx.quadraticCurveTo(0, -34, 40, -26);
      ctx.stroke();

      ctx.restore();
    }

    // Висячее аэродинамическое ухо кибер-собаки (как на 2 картинке)
    function drawCanineEar(x, y, angle, isFar) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);

      // Тёмное крепление уха
      ctx.fillStyle = isFar ? '#0c1324' : '#141f38';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();

      const earGrad = ctx.createLinearGradient(-16, -6, 12, 48);
      if (isFar) {
        earGrad.addColorStop(0, '#96afd4');
        earGrad.addColorStop(1, '#3d547d');
      } else {
        earGrad.addColorStop(0, '#ffffff');
        earGrad.addColorStop(0.55, '#dceaff');
        earGrad.addColorStop(1, '#718fb8');
      }

      ctx.fillStyle = earGrad;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.quadraticCurveTo(16, 4, 10, 32);
      ctx.quadraticCurveTo(2, 50, -14, 44);
      ctx.quadraticCurveTo(-20, 26, -10, 0);
      ctx.closePath();
      ctx.fill();

      // Тёмная внутренняя грань и голубая полоса сенсора
      if (!isFar) {
        ctx.strokeStyle = '#2dd4ff';
        ctx.shadowColor = '#2dd4ff';
        ctx.shadowBlur = 7;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-4, 12);
        ctx.quadraticCurveTo(-6, 26, -8, 36);
        ctx.stroke();
      }

      ctx.restore();
    }

    function drawEyeHeart(x, y, size, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(0, size * 0.4);
      ctx.bezierCurveTo(-size * 1.1, -size * 0.4, -size * 0.55, -size * 1.25, 0, -size * 0.45);
      ctx.bezierCurveTo(size * 0.55, -size * 1.25, size * 1.1, -size * 0.4, 0, size * 0.4);
      ctx.fill();
      ctx.restore();
    }

    // Скульптурная голова собаки с вытянутой мордой, носом и нижней челюстью (как на 2 картинке!)
    function drawCanineHead(now) {
      ctx.save();
      ctx.translate(rig.headX, rig.headY);
      ctx.rotate(rig.headAngle + rig.headTilt * 0.45);

      // Дальнее ухо (за черепом)
      drawCanineEar(14, -32, rig.earFarAngle - 0.55, true);

      // 1. ПОДВИЖНАЯ НИЖНЯЯ ЧЕЛЮСТЬ (открывается при лае, вое, кашле, грызении)
      ctx.save();
      ctx.translate(10, 8);
      ctx.rotate(rig.jawOpen);

      // Внутреннее свечение рта при лае/вое/кашле
      if (rig.jawOpen > 0.08) {
        ctx.fillStyle = '#2dd4ff';
        ctx.shadowColor = '#2dd4ff';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.ellipse(30, -2, 16, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      const jawGrad = ctx.createLinearGradient(0, -4, 48, 12);
      jawGrad.addColorStop(0, '#b8cce8');
      jawGrad.addColorStop(1, '#58729c');
      ctx.fillStyle = jawGrad;
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.lineTo(52, -2);
      ctx.quadraticCurveTo(54, 9, 40, 11);
      ctx.lineTo(0, 11);
      ctx.quadraticCurveTo(-12, 8, -6, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 2. ТЁМНАЯ ОСНОВА ЧЕРЕПА И ГЛАЗНИЦЫ (как на 2 картинке)
      ctx.fillStyle = '#0a1122';
      ctx.beginPath();
      ctx.moveTo(-36, -6);
      ctx.quadraticCurveTo(-34, -38, 6, -38);
      ctx.quadraticCurveTo(30, -34, 44, -14);
      ctx.lineTo(66, -2);
      ctx.quadraticCurveTo(72, 10, 58, 14);
      ctx.lineTo(6, 14);
      ctx.quadraticCurveTo(-28, 16, -36, -6);
      ctx.closePath();
      ctx.fill();

      // 3. БЕЛАЯ СКУЛЬПТУРНАЯ БРОНЯ ЛБА И ВЫТЯНУТОЙ МОРДЫ
      const skullGrad = ctx.createLinearGradient(-32, -40, 66, 14);
      skullGrad.addColorStop(0, '#ffffff');
      skullGrad.addColorStop(0.55, '#e2edff');
      skullGrad.addColorStop(1, '#85a3cf');

      ctx.fillStyle = skullGrad;
      ctx.beginPath();
      ctx.moveTo(-35, -8);
      ctx.quadraticCurveTo(-34, -40, 6, -40);
      ctx.quadraticCurveTo(28, -38, 44, -18); // плавный собачий спуск ото лба к морде!
      ctx.lineTo(70, -6);
      ctx.quadraticCurveTo(75, 2, 70, 9);
      ctx.lineTo(56, 11);
      // Вырез под тёмную боковую панель с глазом
      ctx.quadraticCurveTo(46, -12, 22, -16);
      ctx.quadraticCurveTo(-4, -18, -10, 6);
      ctx.quadraticCurveTo(-28, 12, -35, -8);
      ctx.closePath();
      ctx.fill();

      // Светлый блик по гребню носа и лба
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-16, -33);
      ctx.quadraticCurveTo(14, -35, 34, -20);
      ctx.lineTo(62, -6);
      ctx.stroke();

      // 4. ГЕОМЕТРИЧЕСКИЙ ГЛЯНЦЕВЫЙ ЧЁРНЫЙ НОС-БЛОК НА КОНЧИКЕ МОРДЫ
      ctx.fillStyle = '#080e1c';
      ctx.beginPath();
      ctx.moveTo(64, -7);
      ctx.lineTo(74, -4);
      ctx.quadraticCurveTo(78, 3, 72, 10);
      ctx.lineTo(61, 10);
      ctx.quadraticCurveTo(58, 1, 64, -7);
      ctx.closePath();
      ctx.fill();

      // Блик на носу
      ctx.fillStyle = 'rgba(130, 230, 255, 0.6)';
      ctx.beginPath();
      ctx.ellipse(69, -2, 3.5, 1.5, 0.4, 0, Math.PI * 2);
      ctx.fill();

      // Луч сканера при нюхании
      if (currentState === 'sniff') {
        const scanGrad = ctx.createLinearGradient(72, 6, 118, 66);
        scanGrad.addColorStop(0, 'rgba(45, 212, 255, 0.42)');
        scanGrad.addColorStop(1, 'rgba(45, 212, 255, 0)');
        ctx.fillStyle = scanGrad;
        ctx.beginPath();
        ctx.moveTo(70, 6);
        ctx.lineTo(124, 58);
        ctx.lineTo(84, 68);
        ctx.closePath();
        ctx.fill();
      }

      // 5. ТЁМНЫЙ ГЛАЗНОЙ ВИЗОР И ЖИВОЙ СВЕТЯЩИЙСЯ ГОЛУБОЙ ГЛАЗ
      const ex = 15;
      const ey = -4;
      const cyan = '#2dd4ff';

      // Мягкая синяя подсветка внутри глазницы
      const socketGlow = ctx.createRadialGradient(ex, ey, 2, ex, ey, 22);
      socketGlow.addColorStop(0, 'rgba(45, 212, 255, 0.35)');
      socketGlow.addColorStop(1, 'rgba(10, 17, 34, 0)');
      ctx.fillStyle = socketGlow;
      ctx.beginPath();
      ctx.arc(ex, ey, 22, 0, Math.PI * 2);
      ctx.fill();

      if (currentState === 'sleep') {
        ctx.strokeStyle = cyan;
        ctx.shadowColor = cyan;
        ctx.shadowBlur = 12;
        ctx.lineWidth = 3.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey, 9, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
        ctx.shadowBlur = 0;

      } else if (currentState === 'love') {
        const pulse = 1 + Math.sin(now * 0.008) * 0.09;
        drawEyeHeart(ex, ey + 2, 11 * pulse, '#38d8ff');

        // Нежный румянец под глазом
        ctx.fillStyle = 'rgba(255, 110, 210, 0.45)';
        ctx.shadowColor = '#ff6ed2';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.ellipse(ex - 4, ey + 13, 8, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

      } else if (currentState === 'cough') {
        ctx.strokeStyle = cyan;
        ctx.shadowColor = cyan;
        ctx.shadowBlur = 12;
        ctx.lineWidth = 3.8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(ex - 7, ey - 6);
        ctx.lineTo(ex + 5, ey);
        ctx.lineTo(ex - 7, ey + 6);
        ctx.stroke();
        ctx.shadowBlur = 0;

      } else if (currentState === 'howl' || currentState === 'chew' || currentState === 'scratch') {
        ctx.strokeStyle = cyan;
        ctx.shadowColor = cyan;
        ctx.shadowBlur = 12;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey + 3, 9, 1.15 * Math.PI, 1.85 * Math.PI);
        ctx.stroke();
        ctx.shadowBlur = 0;

      } else {
        // Живой светящийся кибер-глаз (как на 2 картинке + мимика моргания)
        let eyeH = 14 * (1 - blinkAmount * 0.86);
        if (currentState === 'listen') eyeH *= 1.15;
        if (currentState === 'dig') eyeH *= 0.8;
        eyeH = Math.max(2.5, eyeH);

        const lookY = currentState === 'sniff' ? 2.5 : (currentState === 'listen' ? -1.5 : 0);

        ctx.fillStyle = cyan;
        ctx.shadowColor = cyan;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.ellipse(ex + 1, ey + lookY, 10.5, eyeH * 0.55, -0.1, 0, Math.PI * 2);
        ctx.fill();

        // Яркий зрачковый блик внутри
        ctx.fillStyle = '#c8f8ff';
        ctx.shadowBlur = 0;
        if (eyeH > 5) {
          ctx.beginPath();
          ctx.ellipse(ex + 3, ey + lookY - 1.5, 4, eyeH * 0.2, -0.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 6. БЛИЖНЕЕ УХО НА МАКУШКЕ (с лёгким смещением при наклоне головы)
      drawCanineEar(-18, -32, rig.earNearAngle + rig.headTilt * 0.35, false);

      ctx.restore();
    }

    function drawCyberBone(now) {
      if (boneOpacity <= 0.01) return;
      ctx.save();
      ctx.globalAlpha = boneOpacity;
      ctx.translate(88, -7);
      ctx.rotate(-0.06 + Math.sin(now * 0.016) * 0.04);

      ctx.shadowColor = '#38d8ff';
      ctx.shadowBlur = 16;
      const boneGrad = ctx.createLinearGradient(-26, -10, 26, 10);
      boneGrad.addColorStop(0, '#ffffff');
      boneGrad.addColorStop(0.5, '#7deaff');
      boneGrad.addColorStop(1, '#32b8ff');
      ctx.fillStyle = boneGrad;

      roundRectPath(-20, -5, 40, 10, 5, true);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(-20, -5.5, 7, 0, Math.PI * 2);
      ctx.arc(-20, 5.5, 7, 0, Math.PI * 2);
      ctx.arc(20, -5.5, 7, 0, Math.PI * 2);
      ctx.arc(20, 5.5, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawNova(now) {
      const { scale, originX, originY } = getStageTransform();

      ctx.save();
      ctx.translate(originX, originY);
      ctx.scale(scale, scale);

      // Отражение / свечение под лапами на полу
      const shadowGrad = ctx.createRadialGradient(4, 6, 10, 4, 6, 138);
      shadowGrad.addColorStop(0, 'rgba(45, 200, 255, 0.32)');
      shadowGrad.addColorStop(0.55, 'rgba(60, 105, 255, 0.14)');
      shadowGrad.addColorStop(1, 'rgba(6, 10, 24, 0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(4, 6, 138, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Суставы туловища
      const cosP = Math.cos(rig.torsoPitch);
      const sinP = Math.sin(rig.torsoPitch);
      const attach = (ox, oy) => ({
        x: rig.torsoX + ox * cosP - oy * sinP,
        y: rig.torsoY + ox * sinP + oy * cosP
      });

      const tailSocket = attach(-52, -14);
      const neckSocket = attach(40, -18);
      const hipFar = attach(-36, 4);
      const hipNear = attach(-30, 10);
      const shoulderFar = attach(36, 4);
      const shoulderNear = attach(28, 12);

      // 1. Хвост
      drawCanineTail(tailSocket.x, tailSocket.y, now);

      // 2. Дальние лапы
      drawCanineLeg(hipFar.x, hipFar.y, rig.footBF.x, rig.footBF.y, 56, 56, true, true);
      drawCanineLeg(shoulderFar.x, shoulderFar.y, rig.footFF.x, rig.footFF.y, 54, 54, false, true);

      // 3. Корпус и механическая шея
      drawMechanicalNeck(neckSocket.x, neckSocket.y);
      drawTorso(now);

      // 4. Кость (при грызении)
      drawCyberBone(now);

      // 5. Ближние лапы
      drawCanineLeg(hipNear.x, hipNear.y, rig.footBN.x, rig.footBN.y, 58, 58, true, false);
      drawCanineLeg(shoulderNear.x, shoulderNear.y, rig.footFN.x, rig.footFN.y, 54, 54, false, false);

      // 6. Голова кибер-собаки
      drawCanineHead(now);

      ctx.restore();
    }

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
          drawEyeHeart(p.x, p.y, p.size, p.color);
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
      const dt = Math.min(48, Math.max(1, now - lastFrameTime));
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
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initNova);
  } else {
    initNova();
  }
})();
