(() => {
  'use strict';

  const novaWrapper = document.getElementById('nova-wrapper');
  const canvas = document.getElementById('cosmos-canvas');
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
  let currentState = '';
  let stateElapsed = 0;
  let lastActionTick = 0;
  let moonGlowLevel = 0.25;

  const startTime = performance.now();

  // Настройка размера холста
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
    const count = Math.floor((width * height) / 6500);
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 1.8 + 0.4,
        phase: Math.random() * Math.PI * 2,
        speed: Math.random() * 0.02 + 0.008,
        hue: Math.random() > 0.7 ? 195 : (Math.random() > 0.5 ? 270 : 48)
      });
    }
  }

  // Вычисление опорных точек Nova на экране для точного спавна частиц
  function getNovaAnchors() {
    const rect = novaWrapper.getBoundingClientRect();
    const sx = rect.width / 640;
    const sy = rect.height / 540;
    return {
      mouthX: rect.left + 402 * sx,
      mouthY: rect.top + 245 * sy,
      howlMouthX: rect.left + 356 * sx,
      howlMouthY: rect.top + 168 * sy,
      pawsX: rect.left + 336 * sx,
      pawsY: rect.top + 432 * sy,
      headX: rect.left + 352 * sx,
      headY: rect.top + 170 * sy,
      centerX: rect.left + 305 * sx,
      centerY: rect.top + 305 * sy,
      noseX: rect.left + 412 * sx,
      noseY: rect.top + 405 * sy
    };
  }

  // Генераторы космических частиц для каждого действия
  function spawnStarBurst(x, y, count = 10) {
    for (let i = 0; i < count; i++) {
      const angle = -0.35 + (Math.random() - 0.5) * 0.9;
      const speed = 2.6 + Math.random() * 4.5;
      particles.push({
        type: 'star',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.6,
        size: 4 + Math.random() * 6,
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.14,
        life: 1,
        decay: 0.015 + Math.random() * 0.01,
        color: Math.random() > 0.35 ? '#9df7ff' : '#ffe680'
      });
    }
  }

  function spawnBarkRing(x, y) {
    particles.push({
      type: 'ring',
      x,
      y,
      radius: 8,
      maxRadius: 95,
      life: 1,
      decay: 0.028,
      color: '#6ce8ff'
    });
    for (let i = 0; i < 6; i++) {
      const angle = (Math.random() - 0.5) * 1.1;
      const speed = 2.5 + Math.random() * 2.5;
      particles.push({
        type: 'mote',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2 + Math.random() * 2.5,
        life: 1,
        decay: 0.025,
        color: '#8cf4ff'
      });
    }
  }

  function spawnHowlWave(x, y) {
    particles.push({
      type: 'howl-wave',
      x,
      y,
      radius: 10,
      maxRadius: 210,
      life: 1,
      decay: 0.014,
      color: '#9bf3ff'
    });
  }

  function spawnDigDust(x, y) {
    for (let i = 0; i < 6; i++) {
      particles.push({
        type: 'mote',
        x: x + (Math.random() - 0.5) * 24,
        y,
        vx: -2.2 - Math.random() * 3.2,
        vy: -1.8 - Math.random() * 2.8,
        gravity: 0.11,
        size: 2.2 + Math.random() * 3,
        life: 1,
        decay: 0.024,
        color: Math.random() > 0.4 ? '#6ae4ff' : '#c084fc'
      });
    }
  }

  function spawnShakeDroplets(x, y) {
    for (let i = 0; i < 5; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.5 + Math.random() * 3.8;
      particles.push({
        type: 'mote',
        x: x + (Math.random() - 0.5) * 70,
        y: y + (Math.random() - 0.5) * 60,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.8,
        gravity: 0.06,
        size: 2 + Math.random() * 2.6,
        life: 1,
        decay: 0.024,
        color: Math.random() > 0.5 ? '#bdfaff' : '#e0aaff'
      });
    }
  }

  function spawnHeart(x, y) {
    particles.push({
      type: 'heart',
      x: x + (Math.random() - 0.5) * 65,
      y: y - 10,
      vx: (Math.random() - 0.5) * 0.7,
      vy: -1.1 - Math.random() * 0.8,
      size: 9 + Math.random() * 7,
      life: 1,
      decay: 0.011,
      color: Math.random() > 0.4 ? '#ff7ad9' : '#9cf3ff'
    });
  }

  function spawnSleepZ(x, y) {
    particles.push({
      type: 'z',
      x: x + 22 + (Math.random() - 0.5) * 18,
      y: y + 40,
      vx: 0.45 + Math.random() * 0.35,
      vy: -0.95 - Math.random() * 0.4,
      size: 15 + Math.random() * 8,
      life: 1,
      decay: 0.0085,
      color: '#a8e6ff'
    });
  }

  function spawnAmbientMote(x, y) {
    particles.push({
      type: 'mote',
      x: x + (Math.random() - 0.5) * 200,
      y: y + (Math.random() - 0.5) * 140,
      vx: (Math.random() - 0.5) * 0.4,
      vy: -0.35 - Math.random() * 0.5,
      size: 1.4 + Math.random() * 2.2,
      life: 1,
      decay: 0.01,
      color: Math.random() > 0.5 ? '#75ebff' : '#b78aff'
    });
  }

  // Автономное моргание Nova
  function scheduleBlink() {
    const delay = 2400 + Math.random() * 3400;
    setTimeout(() => {
      if (currentState !== 'sleep' && currentState !== 'howl') {
        novaWrapper.classList.add('blinking');
        setTimeout(() => novaWrapper.classList.remove('blinking'), 140);
      }
      scheduleBlink();
    }, delay);
  }

  // Определение текущего состояния по 2-минутному таймеру
  function updateState(now) {
    const cyclePos = (now - startTime) % CYCLE_MS;
    let acc = 0;
    let active = TIMELINE[0];
    let localElapsed = 0;

    for (const step of TIMELINE) {
      if (cyclePos < acc + step.duration) {
        active = step;
        localElapsed = cyclePos - acc;
        break;
      }
      acc += step.duration;
    }

    if (active.name !== currentState) {
      if (currentState) {
        novaWrapper.classList.remove(`state-${currentState}`);
      }
      currentState = active.name;
      novaWrapper.classList.add(`state-${currentState}`);
      lastActionTick = -1;
    }
    stateElapsed = localElapsed;

    // Генерация частиц строго синхронно с фазами анимаций
    const anchors = getNovaAnchors();

    if (currentState === 'bark') {
      const beat = Math.floor(stateElapsed / 650);
      if (beat !== lastActionTick && (stateElapsed % 650) > 110) {
        lastActionTick = beat;
        spawnBarkRing(anchors.mouthX, anchors.mouthY);
      }
    } else if (currentState === 'cough') {
      const beat = Math.floor(stateElapsed / 1300);
      if (beat !== lastActionTick && (stateElapsed % 1300) > 520) {
        lastActionTick = beat;
        spawnStarBurst(anchors.mouthX, anchors.mouthY, 12);
      }
    } else if (currentState === 'howl') {
      const beat = Math.floor(stateElapsed / 1100);
      if (beat !== lastActionTick) {
        lastActionTick = beat;
        spawnHowlWave(anchors.howlMouthX, anchors.howlMouthY);
      }
    } else if (currentState === 'dig') {
      const beat = Math.floor(stateElapsed / 180);
      if (beat !== lastActionTick) {
        lastActionTick = beat;
        spawnDigDust(anchors.pawsX, anchors.pawsY);
      }
    } else if (currentState === 'shake') {
      const beat = Math.floor(stateElapsed / 110);
      if (beat !== lastActionTick) {
        lastActionTick = beat;
        spawnShakeDroplets(anchors.centerX, anchors.centerY);
      }
    } else if (currentState === 'love') {
      const beat = Math.floor(stateElapsed / 520);
      if (beat !== lastActionTick) {
        lastActionTick = beat;
        spawnHeart(anchors.headX, anchors.headY);
      }
    } else if (currentState === 'sleep') {
      const beat = Math.floor(stateElapsed / 1450);
      if (beat !== lastActionTick) {
        lastActionTick = beat;
        spawnSleepZ(anchors.headX, anchors.headY);
      }
    } else if (currentState === 'sniff') {
      const beat = Math.floor(stateElapsed / 320);
      if (beat !== lastActionTick) {
        lastActionTick = beat;
        spawnAmbientMote(anchors.noseX, anchors.noseY);
      }
    }

    if (Math.random() < 0.14) {
      spawnAmbientMote(anchors.centerX, anchors.centerY);
    }
  }

  // Отрисовка 4-конечной звёздочки
  function drawStarShape(x, y, r, rot, color, alpha) {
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

  // Отрисовка сердечка
  function drawHeartShape(x, y, s, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.3);
    ctx.bezierCurveTo(-s, -s * 0.45, -s * 0.5, -s * 1.1, 0, -s * 0.45);
    ctx.bezierCurveTo(s * 0.5, -s * 1.1, s, -s * 0.45, 0, s * 0.3);
    ctx.fill();
    ctx.restore();
  }

  // Отрисовка космической Луны (усиливается во время воя)
  function drawMoon(now) {
    const targetGlow = currentState === 'howl' ? 1 : 0.25;
    moonGlowLevel += (targetGlow - moonGlowLevel) * 0.03;

    const moonX = width * 0.8;
    const moonY = height * 0.18;
    const moonR = Math.min(width, height) * 0.065;

    ctx.save();
    // Внешнее лунное гало
    const aura = ctx.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * (3.6 + moonGlowLevel * 1.8));
    aura.addColorStop(0, `rgba(170, 240, 255, ${0.32 + moonGlowLevel * 0.32})`);
    aura.addColorStop(0.5, `rgba(110, 140, 255, ${0.12 + moonGlowLevel * 0.14})`);
    aura.addColorStop(1, 'rgba(10, 14, 42, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Диск Луны
    const disc = ctx.createRadialGradient(moonX - moonR * 0.3, moonY - moonR * 0.3, moonR * 0.1, moonX, moonY, moonR);
    disc.addColorStop(0, '#ffffff');
    disc.addColorStop(0.6, '#d9f7ff');
    disc.addColorStop(1, '#84c6ff');
    ctx.fillStyle = disc;
    ctx.shadowColor = '#9df2ff';
    ctx.shadowBlur = 18 + moonGlowLevel * 28;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    // Лёгкие кратеры
    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(92, 142, 210, ${0.18 + Math.sin(now * 0.001) * 0.02})`;
    ctx.beginPath();
    ctx.arc(moonX - moonR * 0.25, moonY + moonR * 0.15, moonR * 0.22, 0, Math.PI * 2);
    ctx.arc(moonX + moonR * 0.32, moonY - moonR * 0.18, moonR * 0.14, 0, Math.PI * 2);
    ctx.arc(moonX + moonR * 0.1, moonY + moonR * 0.42, moonR * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Основной рендер-цикл
  function render(now) {
    updateState(now);

    ctx.clearRect(0, 0, width, height);

    // Космическая туманность на фоне
    const neb1 = ctx.createRadialGradient(width * 0.28, height * 0.36, 20, width * 0.28, height * 0.36, Math.max(width, height) * 0.45);
    neb1.addColorStop(0, 'rgba(98, 60, 210, 0.16)');
    neb1.addColorStop(1, 'rgba(10, 12, 34, 0)');
    ctx.fillStyle = neb1;
    ctx.fillRect(0, 0, width, height);

    const neb2 = ctx.createRadialGradient(width * 0.72, height * 0.65, 20, width * 0.72, height * 0.65, Math.max(width, height) * 0.42);
    neb2.addColorStop(0, 'rgba(40, 196, 255, 0.14)');
    neb2.addColorStop(1, 'rgba(10, 12, 34, 0)');
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, width, height);

    // Мерцающие звёзды
    for (const s of stars) {
      s.phase += s.speed;
      const alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(s.phase));
      ctx.fillStyle = `hsla(${s.hue}, 95%, 86%, ${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    drawMoon(now);

    // Обновление и отрисовка активных частиц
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
        drawStarShape(p.x, p.y, p.size * p.life, p.rot, p.color, p.life);
      } else if (p.type === 'mote') {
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
      } else if (p.type === 'ring' || p.type === 'howl-wave') {
        p.radius += (p.maxRadius - p.radius) * 0.08;
        ctx.save();
        ctx.globalAlpha = p.life * 0.75;
        ctx.strokeStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 14;
        ctx.lineWidth = p.type === 'howl-wave' ? 3 : 2.2;
        ctx.beginPath();
        if (p.type === 'howl-wave') {
          ctx.arc(p.x, p.y, p.radius, -Math.PI * 0.45, Math.PI * 0.1);
        } else {
          ctx.arc(p.x, p.y, p.radius, -Math.PI * 0.35, Math.PI * 0.35);
        }
        ctx.stroke();
        ctx.restore();
      } else if (p.type === 'heart') {
        p.x += p.vx + Math.sin(p.life * 10) * 0.4;
        p.y += p.vy;
        drawHeartShape(p.x, p.y, p.size, p.color, p.life);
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

    requestAnimationFrame(render);
  }

  window.addEventListener('resize', resize);
  resize();
  scheduleBlink();
  requestAnimationFrame(render);
})();