(() => {
  'use strict';

  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d');
  const countEl = document.getElementById('count');
  const joinForm = document.getElementById('join-form');
  const nameInput = document.getElementById('name-input');
  const statusInput = document.getElementById('status-input');
  const statusCounter = document.getElementById('status-counter');
  const avatarList = document.getElementById('avatar-list');
  const selfLine = document.getElementById('self-line');

  let W = 0;
  let H = 0;
  let DPR = 1;
  const mouse = { x: -9999, y: -9999 };
  const tilt = { x: 0, y: 0 };
  let lastActivity = performance.now();

  const SELF_LIMIT_MS = 10 * 60 * 1000;
  const STATUS_MAX = 25;
  const AVATAR_COUNT = 12;
  const STORAGE_KEY = 'forest:self';

  let fireflies = [];
  let self = null;
  let selectedAvatar = 0;

  // ---------- deterministic randomness ----------
  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashString(str) {
    let h = 2166136261;
    for (const ch of str) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // ---------- pixel creature avatars (7x7, mirrored, zero assets) ----------
  function buildCreature(index) {
    const rand = mulberry32(hashString(`firefly-creature-${index}`));
    const c = document.createElement('canvas');
    c.width = 7;
    c.height = 7;
    const g = c.getContext('2d');
    const hue = Math.floor(rand() * 360);
    const sat = 55 + Math.floor(rand() * 30);
    const half = 4;

    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < half; x++) {
        if (rand() < 0.48) {
          const light = y < 2 ? 72 : y < 4 ? 56 : 42;
          g.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
          g.fillRect(x, y, 1, 1);
          g.fillRect(6 - x, y, 1, 1);
        }
      }
    }

    // spine, eyes and feet make it read as a critter
    g.fillStyle = `hsl(${hue} ${sat}% 55%)`;
    for (let y = 2; y < 6; y++) g.fillRect(3, y, 1, 1);
    g.fillStyle = '#f6ffe8';
    g.fillRect(2, 1, 1, 1);
    g.fillRect(4, 1, 1, 1);
    g.fillStyle = '#0a0f0a';
    g.fillRect(2, 2, 1, 1);
    g.fillRect(4, 2, 1, 1);
    g.fillStyle = `hsl(${hue} ${sat}% 38%)`;
    g.fillRect(2, 6, 1, 1);
    g.fillRect(4, 6, 1, 1);

    return c;
  }

  const AVATAR_CANVAS = [];
  for (let i = 0; i < AVATAR_COUNT; i++) AVATAR_CANVAS.push(buildCreature(i));

  function avatarCanvas(index, size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(AVATAR_CANVAS[index % AVATAR_COUNT], 0, 0, size, size);
    return c;
  }

  // ---------- forest layers ----------
  const LAYERS = [
    { trees: 26, hMin: 0.10, hMax: 0.20, base: 0.72, color: '#0c1c15', parallax: 2 },
    { trees: 19, hMin: 0.16, hMax: 0.30, base: 0.82, color: '#081610', parallax: 5 },
    { trees: 13, hMin: 0.28, hMax: 0.46, base: 0.94, color: '#04100b', parallax: 9 },
    { trees: 8, hMin: 0.45, hMax: 0.68, base: 1.06, color: '#020806', parallax: 15 },
  ];
  const layerCanvases = [];

  function drawFir(g, rand, x, baseY, h, maxW, color) {
    g.fillStyle = color;
    g.fillRect(x - maxW * 0.045, baseY - h * 0.3, maxW * 0.09, h * 0.3);
    const tiers = 6 + Math.floor(rand() * 4);
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const y = baseY - h * 0.22 - t * h * 0.72;
      const half = maxW * (1 - t) * (0.55 + rand() * 0.5);
      g.beginPath();
      g.moveTo(x, y - h * 0.24);
      g.lineTo(x - half, y);
      g.lineTo(x + half, y);
      g.closePath();
      g.fill();
    }
  }

  function buildLayers() {
    layerCanvases.length = 0;
    LAYERS.forEach((layer, li) => {
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const g = off.getContext('2d');
      const rand = mulberry32(1337 + li * 97);
      const baseY = H * layer.base;
      for (let i = 0; i < layer.trees; i++) {
        const x = rand() * (W + 120) - 60;
        const h = H * (layer.hMin + rand() * (layer.hMax - layer.hMin));
        drawFir(g, rand, x, baseY, h, h * (0.32 + rand() * 0.22), layer.color);
      }
      layerCanvases.push(off);
    });
  }

  // ---------- glow sprites ----------
  function makeGlow(r, g, b) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g2 = c.getContext('2d');
    const grad = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, `rgba(${r},${g},${b},0.9)`);
    grad.addColorStop(0.18, `rgba(${r},${g},${b},0.45)`);
    grad.addColorStop(0.5, `rgba(${r},${g},${b},0.12)`);
    grad.addColorStop(0.8, `rgba(${r},${g},${b},0.03)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    g2.fillStyle = grad;
    g2.fillRect(0, 0, 128, 128);
    return c;
  }
  const SPRITES = [makeGlow(255, 232, 150), makeGlow(200, 255, 150)];

  // ---------- firefly anatomy ----------
  // a = antennae, h = head, o = pronotum, w = wing covers, g = lantern
  const FIREFLY_BODY = [
    '..a.a..',
    '.a...a.',
    '..hhh..',
    '..ooo..',
    '.wwwww.',
    '.wwwww.',
    '..www..',
    '..ggg..',
    '...g...',
  ];
  const glowCache = new Map();

  function lanternGlow(hue) {
    const key = Math.round(hue / 10) * 10;
    if (glowCache.has(key)) return glowCache.get(key);
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, `hsla(${key}, 90%, 70%, 0.9)`);
    grad.addColorStop(0.3, `hsla(${key}, 90%, 60%, 0.35)`);
    grad.addColorStop(1, `hsla(${key}, 90%, 50%, 0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    glowCache.set(key, c);
    return c;
  }

  // ---------- fireflies ----------
  const NPCS = [
    ['lan', 'VN'], ['minh', 'VN'], ['sofia', 'BR'], ['kenji', 'JP'],
    ['amara', 'NG'], ['noah', 'US'], ['mai', 'VN'], ['priya', 'IN'],
    ['lucas', 'FR'], ['hyun', 'KR'], ['anya', 'PL'], ['tom', 'GB'],
  ];
  const NPC_STATUSES = [
    'chasing bugs', 'lost in the fog', 'napping', 'hunting nectar',
    'just landed', 'drifting', 'glowing softly', 'looking for home',
  ];

  class Firefly {
    constructor({ name, country, avatar = 0, status = '', isSelf = false }) {
      this.name = name;
      this.country = country;
      this.avatar = avatar;
      this.status = status;
      this.isSelf = isSelf;
      this.x = W * (0.15 + Math.random() * 0.7);
      this.y = H * (0.35 + Math.random() * 0.5);
      this.z = 0.3 + Math.random() * 0.7;
      this.phase = Math.random() * Math.PI * 2;
      this.blink = 0.5 + Math.random() * 1.2;
      this.sprite = Math.random() < 0.5 ? 0 : 1;
      this.hue = 60 + ((avatar * 37) % 80);
      this.r = 1.6 + this.z * 2.2;
      this.leaving = false;
      this.dead = false;
      this.alpha = 0;
      this.hovered = false;
      this.pinned = false;
    }

    update(dt, t) {
      const speed = 0.25 + this.z * 0.6;
      const hasCursor = mouse.x > -9999;

      if (this.isSelf && hasCursor) {
        // your own firefly chases the pointer with easing
        const dx = mouse.x - this.x;
        const dy = mouse.y - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.5) {
          const step = Math.min(dist, Math.max(1.2, dist * 0.09)) * (dt / 16.7);
          this.x += (dx / dist) * step;
          this.y += (dy / dist) * step;
        }
        this.x += Math.cos(t * 0.002 + this.phase) * 0.35;
        this.y += Math.sin(t * 0.0026 + this.phase) * 0.35;
      } else {
        this.x += Math.cos(t * 0.00045 + this.phase) * 0.25 * speed;
        this.y += Math.sin(t * 0.0006 + this.phase * 1.7) * 0.18 * speed;

        const dx = mouse.x - this.x;
        const dy = mouse.y - this.y;
        const dist2 = dx * dx + dy * dy;
        if (dist2 < 220 * 220 && dist2 > 1) {
          const pull = (1 - Math.sqrt(dist2) / 220) * 0.02 * this.z;
          this.x += dx * pull * dt * 0.06;
          this.y += dy * pull * dt * 0.06;
        }
      }

      const m = 60;
      if (this.x < -m) this.x = W + m;
      if (this.x > W + m) this.x = -m;
      if (this.y < H * 0.18) this.y = H * 0.18;
      if (this.y > H * 0.94) this.y = H * 0.94;

      const target = this.leaving ? 0 : 1;
      this.alpha += (target - this.alpha) * Math.min(1, dt * 0.004);
      if (this.leaving && this.alpha < 0.02) this.dead = true;
    }

    draw(t) {
      const twinkle = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.001 * this.blink + this.phase), 2);
      const a = this.alpha * twinkle;
      const size = this.r * 22 * (0.65 + this.z * 0.7);
      ctx.globalAlpha = a;
      ctx.drawImage(SPRITES[this.sprite], this.x - size / 2, this.y - size / 2, size, size);
      ctx.globalAlpha = Math.min(1, a * 1.4);
      ctx.fillStyle = '#f4ffe0';
      ctx.beginPath();
      ctx.arc(this.x, this.y, Math.max(0.7, this.r * 0.45), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // a little firefly body: head, wing covers and a glowing lantern
      this.drawBody(t);

      if (this.hovered || this.pinned || (this.isSelf && this.alpha > 0.6)) this.drawLabel();
    }

    drawBody(t) {
      const px = Math.max(1, Math.round((5 + this.z * 6) / 7));
      const bw = 7 * px;
      const bh = FIREFLY_BODY.length * px;
      const ox = Math.round(this.x - bw / 2);
      const oy = Math.round(this.y - bh / 2);

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = Math.min(1, this.alpha);

      for (let y = 0; y < FIREFLY_BODY.length; y++) {
        for (let x = 0; x < 7; x++) {
          const cell = FIREFLY_BODY[y][x];
          if (cell === '.') continue;
          if (cell === 'g') {
            const pulse = 0.65 + 0.35 * Math.sin(t * 0.004 * this.blink + this.phase);
            ctx.fillStyle = `hsl(${this.hue}, 90%, ${Math.round(45 + 30 * pulse)}%)`;
          } else if (cell === 'a') ctx.fillStyle = '#5b6b5a';
          else if (cell === 'h') ctx.fillStyle = '#1d1710';
          else if (cell === 'o') ctx.fillStyle = '#c0562f';
          else ctx.fillStyle = '#14100c';
          ctx.fillRect(ox + x * px, oy + y * px, px, px);
        }
      }

      // wings flicker now and then
      if (Math.sin(t * 0.003 + this.phase) > 0.55) {
        ctx.globalAlpha = Math.min(1, this.alpha) * 0.45;
        ctx.fillStyle = '#dcecff';
        ctx.fillRect(ox - px, oy + 4 * px, px, px * 2);
        ctx.fillRect(ox + bw, oy + 4 * px, px, px * 2);
      }

      // lantern light
      const size = px * 16;
      const gx = ox + 3.5 * px;
      const gy = oy + 7.5 * px;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, this.alpha);
      ctx.drawImage(lanternGlow(this.hue), gx - size / 2, gy - size / 2, size, size);

      ctx.globalAlpha = 1;
    }

    drawLabel() {
      const line1 = `${this.name} · ${this.country}${this.isSelf ? ' · you' : ''}`;
      const line2 = this.status;
      ctx.font = '12px ui-monospace, Menlo, monospace';
      const textW = Math.max(ctx.measureText(line1).width, line2 ? ctx.measureText(line2).width : 0);
      const avatarSize = 12;
      const w = avatarSize + 5 + textW + 14;
      const h = line2 ? 36 : 20;
      const x = Math.min(Math.max(this.x - w / 2, 8), W - w - 8);
      const y = this.y - 26 - (line2 ? 16 : 0);

      ctx.fillStyle = 'rgba(6,14,9,0.82)';
      ctx.strokeStyle = 'rgba(120,180,120,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y - 14, w, h, 5);
      ctx.fill();
      ctx.stroke();

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(AVATAR_CANVAS[this.avatar % AVATAR_COUNT], x + 7, y - 11, avatarSize, avatarSize);
      ctx.imageSmoothingEnabled = true;

      ctx.fillStyle = '#cfead0';
      ctx.fillText(line1, x + 7 + avatarSize + 5, y);
      if (line2) {
        ctx.fillStyle = '#8fb795';
        ctx.fillText(line2, x + 7 + avatarSize + 5, y + 15);
      }
    }
  }

  function spawnNpc() {
    const [name, country] = NPCS[Math.floor(Math.random() * NPCS.length)];
    const avatar = Math.floor(Math.random() * AVATAR_COUNT);
    const status = NPC_STATUSES[Math.floor(Math.random() * NPC_STATUSES.length)];
    fireflies.push(new Firefly({ name, country, avatar, status }));
    updateCount();
  }

  function updateCount() {
    countEl.textContent = String(fireflies.filter((f) => !f.leaving).length);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function join(name, avatar, status) {
    if (!name || !name.trim()) return;
    if (self) leaveSelf();
    self = new Firefly({
      name: name.trim(),
      country: 'VN',
      avatar,
      status: String(status || '').trim().slice(0, STATUS_MAX),
      isSelf: true,
    });
    fireflies.push(self);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: self.name, avatar, status: self.status }));
    } catch {}

    nameInput.value = '';
    statusInput.value = '';
    statusCounter.textContent = `0/${STATUS_MAX}`;
    joinForm.classList.add('hidden');
    selfLine.classList.remove('hidden');
    selfLine.innerHTML = `<strong>${escapeHtml(self.name)}</strong>${self.status ? ` · ${escapeHtml(self.status)}` : ''} · <a id="leave-link" href="#">leave</a>`;
    selfLine.prepend(avatarCanvas(avatar, 18));
    document.getElementById('leave-link').addEventListener('click', (e) => {
      e.preventDefault();
      leaveSelf();
    });
    lastActivity = performance.now();
    updateCount();
    if (navigator.vibrate) navigator.vibrate(12);
  }

  function leaveSelf() {
    if (!self) return;
    self.leaving = true;
    self = null;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
    joinForm.classList.remove('hidden');
    selfLine.classList.add('hidden');
    selfLine.textContent = '';
    updateCount();
  }

  // ---------- resize ----------
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, W < 768 ? 1.5 : 2);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    buildLayers();
  }

  // ---------- frame ----------
  let prev = performance.now();
  let nextNpcChange = performance.now() + 6000;
  let rafId = 0;
  let running = true;

  function frame(now) {
    if (!running) return;
    const dt = Math.min(50, now - prev);
    prev = now;

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#050a0d');
    sky.addColorStop(0.45, '#081410');
    sky.addColorStop(1, '#0a1710');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    const moon = ctx.createRadialGradient(W * 0.82, H * 0.16, 0, W * 0.82, H * 0.16, H * 0.45);
    moon.addColorStop(0, 'rgba(180,220,190,0.10)');
    moon.addColorStop(0.4, 'rgba(140,190,160,0.04)');
    moon.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = moon;
    ctx.fillRect(0, 0, W, H);

    const px = Math.max(-1, Math.min(1, (mouse.x / W - 0.5) * 2)) + tilt.x * 0.6;
    const py = Math.max(-1, Math.min(1, (mouse.y / H - 0.5) * 2)) + tilt.y * 0.6;
    layerCanvases.forEach((layer, i) => {
      ctx.drawImage(layer, -px * LAYERS[i].parallax, -py * LAYERS[i].parallax * 0.6);
    });

    const mist = ctx.createLinearGradient(0, H * 0.55, 0, H);
    mist.addColorStop(0, 'rgba(20,40,28,0)');
    mist.addColorStop(0.7, 'rgba(26,52,36,0.18)');
    mist.addColorStop(1, 'rgba(10,24,14,0.5)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, H * 0.55, W, H * 0.45);

    ctx.globalCompositeOperation = 'lighter';
    for (const f of fireflies) f.draw(now);
    ctx.globalCompositeOperation = 'source-over';

    const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    for (const f of fireflies) f.update(dt, now);
    fireflies = fireflies.filter((f) => !f.dead);

    if (now > nextNpcChange) {
      nextNpcChange = now + 3000 + Math.random() * 5000;
      const active = fireflies.filter((f) => !f.leaving).length;
      const npc = fireflies.find((f) => !f.isSelf && !f.leaving);
      if (npc && active > 8) {
        npc.leaving = true;
        updateCount();
      }
      if (active < 14) setTimeout(spawnNpc, 600);
    }

    if (self && now - lastActivity > SELF_LIMIT_MS) leaveSelf();

    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true;
    prev = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(rafId);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else start();
  });

  // ---------- input ----------
  function setPointer(e) {
    mouse.x = e.clientX;
    mouse.y = e.pointerType === 'touch' ? e.clientY - 56 : e.clientY;
    lastActivity = performance.now();
  }

  window.addEventListener('pointermove', (e) => {
    setPointer(e);
    if (e.pointerType === 'touch') return;
    let hovered = null;
    let best = 26 * 26;
    for (const f of fireflies) {
      const dx = f.x - e.clientX;
      const dy = f.y - e.clientY;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        hovered = f;
      }
    }
    for (const f of fireflies) f.hovered = f === hovered;
  });

  window.addEventListener('pointerdown', (e) => {
    setPointer(e);
    enableTilt();

    let picked = null;
    let best = 44 * 44;
    for (const f of fireflies) {
      const dx = f.x - e.clientX;
      const dy = f.y - e.clientY;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        picked = f;
      }
    }
    for (const f of fireflies) f.pinned = f === picked ? !f.pinned : false;
    if (picked && navigator.vibrate) navigator.vibrate(8);
  });

  function handleOrientation(e) {
    tilt.x = Math.max(-1, Math.min(1, (e.gamma || 0) / 45));
    tilt.y = Math.max(-1, Math.min(1, ((e.beta || 0) - 45) / 45));
  }

  let tiltAsked = false;
  async function enableTilt() {
    if (tiltAsked) return;
    tiltAsked = true;
    if (typeof DeviceOrientationEvent === 'undefined') return;
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const answer = await DeviceOrientationEvent.requestPermission();
        if (answer !== 'granted') return;
      }
      window.addEventListener('deviceorientation', handleOrientation);
    } catch {}
  }

  window.addEventListener('keydown', () => {
    lastActivity = performance.now();
  });

  window.addEventListener('resize', resize);

  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    join(nameInput.value, selectedAvatar, statusInput.value);
  });

  statusInput.addEventListener('input', () => {
    statusCounter.textContent = `${statusInput.value.length}/${STATUS_MAX}`;
  });

  for (let i = 0; i < AVATAR_COUNT; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'avatar-btn' + (i === selectedAvatar ? ' selected' : '');
    btn.setAttribute('aria-label', `avatar ${i + 1}`);
    btn.appendChild(avatarCanvas(i, 22));
    btn.addEventListener('click', () => {
      selectedAvatar = i;
      for (const el of avatarList.children) el.classList.toggle('selected', el === btn);
    });
    avatarList.appendChild(btn);
  }

  // ---------- boot ----------
  resize();
  const initialNpcs = window.innerWidth < 768 ? 7 : 10;
  for (let i = 0; i < initialNpcs; i++) spawnNpc();

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && saved.name) join(saved.name, saved.avatar || 0, saved.status || '');
  } catch {}

  requestAnimationFrame((now) => {
    prev = now;
    rafId = requestAnimationFrame(frame);
  });
})();
