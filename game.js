(() => {
  "use strict";

  // =========================================================================
  // 1. TAPZONE ARCADE ECOSYSTEM & ADSGRAM COMPLIANCE
  // =========================================================================
  const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
  if (tg) {
    try {
      tg.ready();
      tg.expand();
    } catch (_) {}
  }

  const LOBBY_URL = "https://tapzone-arcade-lobby.vercel.app";
  const FIREBASE_DB_URL = "https://tapzone-arcade-default-rtdb.asia-southeast1.firebasedatabase.app";
  const urlParams = new URLSearchParams(window.location.search);
  const DEFAULT_ADSGRAM_BLOCK_ID = "63871";
  const rawBlockId = (urlParams.get("blockId") || "").trim();
  const ADSGRAM_BLOCK_ID = /^\d+$/.test(rawBlockId) ? rawBlockId : DEFAULT_ADSGRAM_BLOCK_ID;

  let adController = null;
  try {
    if (window.Adsgram && typeof window.Adsgram.init === "function") {
      adController = window.Adsgram.init({ blockId: String(ADSGRAM_BLOCK_ID) });
    }
  } catch (_) {
    adController = null;
  }

  function hydrateTelegramHash() {
    if (window.__tzAdsgram && typeof window.__tzAdsgram.hydrateHash === "function") {
      window.__tzAdsgram.hydrateHash();
      return;
    }
    try {
      const h = window.__RAW_TG_HASH__ || window.location.hash || sessionStorage.getItem("tz_tg_hash") || "";
      const p = new URLSearchParams(h.charAt(0) === "#" ? h.slice(1) : h);
      if (p.get("tgWebAppData")) {
        const nextHash = "#" + p.toString();
        try { sessionStorage.setItem("tz_tg_hash", nextHash); } catch (_) {}
        if (nextHash !== window.location.hash) {
          history.replaceState(null, "", window.location.pathname + window.location.search + nextHash);
        }
      }
    } catch (_) {}
  }

  function isInsideTelegramEnv() {
    if (window.__tzAdsgram && typeof window.__tzAdsgram.isInsideTelegram === "function") {
      return window.__tzAdsgram.isInsideTelegram();
    }
    let tzHash = "";
    try { tzHash = sessionStorage.getItem("tz_tg_hash") || ""; } catch (_) {}
    return Boolean(
      window.TelegramWebviewProxy ||
      (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.platform && window.Telegram.WebApp.platform !== "unknown") ||
      (window.location.hash || "").includes("tgWebAppData") ||
      (window.__RAW_TG_HASH__ || "").includes("tgWebAppData") ||
      tzHash.includes("tgWebAppData")
    );
  }

  function waitForAdsgram(timeoutMs = 3000) {
    if (window.__tzAdsgram && typeof window.__tzAdsgram.waitForSdk === "function") {
      return window.__tzAdsgram.waitForSdk(timeoutMs);
    }
    return new Promise((resolve) => {
      if (window.Adsgram && typeof window.Adsgram.init === "function") return resolve(window.Adsgram);
      const start = Date.now();
      const iv = setInterval(() => {
        if (window.Adsgram && typeof window.Adsgram.init === "function") {
          clearInterval(iv);
          resolve(window.Adsgram);
        } else if (Date.now() - start >= timeoutMs) {
          clearInterval(iv);
          resolve(null);
        }
      }, 100);
    });
  }

  async function showRewardedAd(onReward, onFinally) {
    hydrateTelegramHash();
    if (!isInsideTelegramEnv()) {
      showToast("Open inside Telegram to watch rewarded ads.");
      if (onFinally) onFinally();
      return;
    }
    const sdk = await waitForAdsgram(3000);
    if (!sdk) {
      showToast("Ad SDK still loading. Try again.");
      if (onFinally) onFinally();
      return;
    }
    try {
      const ctrl = adController || sdk.init({ blockId: String(ADSGRAM_BLOCK_ID) });
      adController = ctrl;
      await ctrl.show();
      onReward();
    } catch (err) {
      console.error("[AdsGram Error]", ADSGRAM_BLOCK_ID, err);
      showToast((err && (err.description || err.message)) || "Ad not filled right now, try again.");
    } finally {
      if (onFinally) onFinally();
    }
  }

  function getUserId() {
    const tgId = tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.id;
    if (tgId) return String(tgId);
    let localUid = localStorage.getItem("tapzone_uid");
    if (!localUid) {
      localUid = "guest_" + Math.random().toString(36).slice(2, 10);
      localStorage.setItem("tapzone_uid", localUid);
    }
    return localUid;
  }

  const uid = getUserId();
  const sessionId = `bb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const presenceUrl = `${FIREBASE_DB_URL}/online/${encodeURIComponent(sessionId)}.json`;
  const coinsUrl = `${FIREBASE_DB_URL}/users/${encodeURIComponent(uid)}/coins.json`;

  function updatePresence() {
    fetch(presenceUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ game: "bastion-breakers", uid, ts: Date.now() })
    }).catch(() => {});
  }

  function cleanupPresence() {
    try {
      fetch(presenceUrl, { method: "DELETE", keepalive: true }).catch(() => {});
    } catch (_) {}
  }

  updatePresence();
  const presenceInterval = setInterval(updatePresence, 30000);
  window.addEventListener("beforeunload", () => {
    clearInterval(presenceInterval);
    cleanupPresence();
  });
  window.addEventListener("pagehide", cleanupPresence);

  function goToLobby() {
    cleanupPresence();
    const hash = window.location.hash || sessionStorage.getItem("tz_tg_hash") || "";
    let target = LOBBY_URL;
    if (hash.includes("tgWebAppData")) {
      target = `${LOBBY_URL}${hash.startsWith("#") ? hash : "#" + hash}`;
    } else if (tg && tg.initData) {
      target = `${LOBBY_URL}#tgWebAppData=${encodeURIComponent(tg.initData)}`;
    }
    window.location.href = target;
  }

  if (tg && tg.BackButton) {
    try {
      tg.BackButton.show();
      tg.BackButton.onClick(goToLobby);
    } catch (_) {}
  }

  const lobbyBtn = document.getElementById("lobby-btn");
  if (lobbyBtn) lobbyBtn.addEventListener("click", goToLobby);

  // =========================================================================
  // 2. PROCEDURAL WEB AUDIO API (BGM + SFX)
  // =========================================================================
  let audioCtx = null;
  let bgmTimer = null;
  let bgmStep = 0;
  let isMuted = localStorage.getItem("bb_muted") === "1";

  function ensureAudio() {
    if (isMuted) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "triangle", volume = 0.12, slideTo = null) {
    if (isMuted) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playNoiseBurst(duration = 0.25, volume = 0.16, lowpass = 650) {
    if (isMuted) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.45));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = lowpass;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  const sfx = {
    launch() {
      playTone(230, 0.22, "sawtooth", 0.09, 660);
      playNoiseBurst(0.14, 0.08, 1250);
    },
    gate(mult) {
      const base = mult >= 50 ? 780 : mult >= 20 ? 620 : 520;
      playTone(base, 0.12, "sine", 0.11, base * 1.45);
      setTimeout(() => playTone(base * 1.25, 0.16, "triangle", 0.09), 50);
    },
    deflect() {
      playTone(920, 0.11, "square", 0.07, 420);
    },
    boom(big = false) {
      playNoiseBurst(big ? 0.48 : 0.26, big ? 0.24 : 0.14, big ? 480 : 620);
      playTone(big ? 95 : 130, big ? 0.35 : 0.2, "sawtooth", big ? 0.14 : 0.09, 34);
    },
    knockout() {
      playTone(460, 0.18, "square", 0.06, 150);
    },
    click() {
      playTone(540, 0.06, "triangle", 0.07, 680);
    },
    coin() {
      playTone(987, 0.08, "sine", 0.09);
      setTimeout(() => playTone(1318, 0.14, "sine", 0.09), 65);
    },
    win() {
      [523, 659, 784, 1046].forEach((n, i) => {
        setTimeout(() => playTone(n, 0.22, "triangle", 0.11), i * 95);
      });
    },
    lose() {
      [330, 293, 246, 196].forEach((n, i) => {
        setTimeout(() => playTone(n, 0.24, "sawtooth", 0.08), i * 120);
      });
    }
  };

  const BGM_NOTES = [220, 262, 330, 392, 349, 330, 294, 247];
  function startBgmLoop() {
    if (bgmTimer) return;
    bgmTimer = setInterval(() => {
      if (isMuted || !audioCtx || audioCtx.state !== "running") return;
      const note = BGM_NOTES[bgmStep % BGM_NOTES.length];
      playTone(note, 0.24, "triangle", 0.028);
      if (bgmStep % 4 === 0) playTone(note * 0.5, 0.3, "sine", 0.032);
      bgmStep++;
    }, 340);
  }

  function updateMuteUI() {
    const btn = document.getElementById("mute-btn");
    if (btn) btn.textContent = isMuted ? "🔇" : "🔊";
  }
  updateMuteUI();

  document.getElementById("mute-btn").addEventListener("click", () => {
    isMuted = !isMuted;
    localStorage.setItem("bb_muted", isMuted ? "1" : "0");
    updateMuteUI();
    if (!isMuted) {
      ensureAudio();
      startBgmLoop();
      sfx.click();
    }
  });

  window.addEventListener("pointerdown", () => {
    if (!isMuted) {
      ensureAudio();
      startBgmLoop();
    }
  }, { once: true });

  let lastHaptic = 0;
  function triggerHaptic(style = "light") {
    const now = performance.now();
    if (now - lastHaptic < 220) return;
    lastHaptic = now;
    try {
      if (tg && tg.HapticFeedback) tg.HapticFeedback.impactOccurred(style);
    } catch (_) {}
  }

  // =========================================================================
  // 3. GAME DATA: CUSTOMIZATION, UPGRADES, STAGES, COINS
  // =========================================================================
  const FORT_STYLES = [
    { id: "citadel", name: "Twin-Spire Stone Citadel", icon: "🏰", cost: 0, desc: "Classic twin-turret masonry fortress with arched oak gate." },
    { id: "dreadnought", name: "Ironclad Dreadnought Bastion", icon: "⚙️", cost: 220, desc: "Riveted steel bastion with armored casemate & smokestacks." },
    { id: "palace", name: "Royal Golden Palace", icon: "👑", cost: 420, desc: "Gilded domed spires, marble arches & royal battlements." },
    { id: "obsidian", name: "Obsidian Dragon Keep", icon: "🐉", cost: 680, desc: "Basalt horned citadel with glowing magma embrasures." }
  ];

  const CREW_STYLES = [
    { id: "rangers", name: "Sky Rangers", icon: "🚀", cost: 0, desc: "Visored flight-helmets & jet-pack rocket gunners." },
    { id: "raiders", name: "Skull Raiders", icon: "💀", cost: 180, desc: "Skull-masked red-coat artillery daredevils." },
    { id: "cyber", name: "Cyber Knights", icon: "🤖", cost: 360, desc: "Chrome-plated visor knights with plasma launchers." },
    { id: "grenadiers", name: "Royal Grenadiers", icon: "🎖️", cost: 540, desc: "Tall plumed shako guards with gold epaulets." }
  ];

  const COLOR_THEMES = [
    { id: "emerald", name: "Emerald Forest", icon: "🌿", cost: 0, roof: "#10b981", roofDark: "#047857", banner: "#34d399", trail: "#22d3ee", core: "#a5f3fc", desc: "Lush emerald shingles & bright cyan plasma trails." },
    { id: "crimson", name: "Crimson Siege", icon: "🔥", cost: 150, roof: "#ef4444", roofDark: "#991b1b", banner: "#fb7185", trail: "#fb923c", core: "#fef08a", desc: "Scarlet battle banners & blazing ember trails." },
    { id: "cobalt", name: "Royal Cobalt", icon: "💠", cost: 220, roof: "#3b82f6", roofDark: "#1e40af", banner: "#60a5fa", trail: "#38bdf8", core: "#e0f2fe", desc: "Sapphire spires & electric sky-blue rockets." },
    { id: "gold", name: "Solar Gold", icon: "☀️", cost: 320, roof: "#f59e0b", roofDark: "#b45309", banner: "#fde047", trail: "#facc15", core: "#fef9c3", desc: "Sun-forged gold roofs & radiant solar beams." },
    { id: "violet", name: "Violet Dusk", icon: "🔮", cost: 420, roof: "#8b5cf6", roofDark: "#5b21b6", banner: "#c084fc", trail: "#e879f9", core: "#fae8ff", desc: "Amethyst turrets & arcane magenta plasma." },
    { id: "frost", name: "Arctic Frost", icon: "❄️", cost: 520, roof: "#06b6d4", roofDark: "#155e75", banner: "#67e8f9", trail: "#bae6fd", core: "#ffffff", desc: "Glacier-blue shingles & crystalline ice rockets." }
  ];

  function loadJsonSet(key, defaultVal) {
    try {
      const arr = JSON.parse(localStorage.getItem(key) || "null");
      if (Array.isArray(arr) && arr.length) return new Set(arr);
    } catch (_) {}
    return new Set([defaultVal]);
  }

  const unlockedForts = loadJsonSet("bb_unlocked_forts", "citadel");
  const unlockedCrews = loadJsonSet("bb_unlocked_crews", "rangers");
  const unlockedThemes = loadJsonSet("bb_unlocked_themes", "emerald");

  let equippedFort = localStorage.getItem("bb_eq_fort") || "citadel";
  if (!unlockedForts.has(equippedFort)) equippedFort = "citadel";
  let equippedCrew = localStorage.getItem("bb_eq_crew") || "rangers";
  if (!unlockedCrews.has(equippedCrew)) equippedCrew = "rangers";
  let equippedTheme = localStorage.getItem("bb_eq_theme") || "emerald";
  if (!unlockedThemes.has(equippedTheme)) equippedTheme = "emerald";

  const MAX_UPGRADE_LV = 10;
  let armorLv = Math.min(MAX_UPGRADE_LV, Math.max(1, parseInt(localStorage.getItem("bb_armor_lv") || "1", 10) || 1));
  let salvoLv = Math.min(MAX_UPGRADE_LV, Math.max(1, parseInt(localStorage.getItem("bb_salvo_lv") || "1", 10) || 1));
  let powerLv = Math.min(MAX_UPGRADE_LV, Math.max(1, parseInt(localStorage.getItem("bb_power_lv") || "1", 10) || 1));

  let maxUnlockedStage = Math.min(25, Math.max(1, parseInt(localStorage.getItem("bb_max_stage") || "1", 10) || 1));
  let currentStage = Math.min(maxUnlockedStage, Math.max(1, parseInt(localStorage.getItem("bb_cur_stage") || "1", 10) || 1));

  let totalCoins = Math.max(0, parseInt(localStorage.getItem("tapzone_coins") || "0", 10) || 0);

  function getUpgradeCost(lv) {
    return 50 * lv;
  }

  function renderCoinsAndBadges() {
    document.getElementById("coin-value").textContent = String(totalCoins);
    const upgLabel = document.getElementById("upg-coins-label");
    if (upgLabel) upgLabel.textContent = String(totalCoins);

    const canAfford =
      (armorLv < MAX_UPGRADE_LV && totalCoins >= getUpgradeCost(armorLv)) ||
      (salvoLv < MAX_UPGRADE_LV && totalCoins >= getUpgradeCost(salvoLv)) ||
      (powerLv < MAX_UPGRADE_LV && totalCoins >= getUpgradeCost(powerLv));
    const dot = document.getElementById("home-upg-dot");
    if (dot) dot.classList.toggle("visible", canAfford);

    const fortObj = FORT_STYLES.find((f) => f.id === equippedFort) || FORT_STYLES[0];
    const crewObj = CREW_STYLES.find((c) => c.id === equippedCrew) || CREW_STYLES[0];
    const themeObj = COLOR_THEMES.find((t) => t.id === equippedTheme) || COLOR_THEMES[0];
    const loadoutEl = document.getElementById("home-loadout-label");
    if (loadoutEl) {
      loadoutEl.textContent = `${fortObj.name.split(" ").pop()} · ${crewObj.name} · ${themeObj.name.split(" ")[0]}`;
    }
    const homeStageEl = document.getElementById("home-stage-label");
    if (homeStageEl) homeStageEl.innerHTML = `Current Stage: <strong>Stage ${currentStage}</strong>`;
    document.getElementById("stage-badge").textContent = `STAGE ${currentStage} / 25`;
  }

  function saveCoins(newAmount) {
    totalCoins = Math.max(0, Math.floor(newAmount));
    localStorage.setItem("tapzone_coins", String(totalCoins));
    renderCoinsAndBadges();
    fetch(coinsUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(totalCoins)
    }).catch(() => {});
  }

  fetch(coinsUrl)
    .then((r) => (r.ok ? r.json() : null))
    .then((remote) => {
      if (typeof remote === "number" && remote > totalCoins) {
        totalCoins = Math.floor(remote);
        localStorage.setItem("tapzone_coins", String(totalCoins));
        renderCoinsAndBadges();
      }
    })
    .catch(() => {});

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("visible"), 2600);
  }

  // =========================================================================
  // 4. WORLD, SCENIC CANYON, MULTIPLIER GATES, DEFLECTOR SHIELDS & CAMERA
  // =========================================================================
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const WORLD_W = 2400;
  const WORLD_H = 1100;
  const GRAVITY = 580;

  const PLAYER_CASTLE_X = 340;
  const ENEMY_CASTLE_X = 2060;
  const CASTLE_GROUND_Y = 770;

  // 3 Vertical Glowing Multiplier Gates in the center canyon
  const GATES = [
    { id: "x20", mult: 20, label: "x20", x: 1200, y: 255, h: 132, color: "#facc15", glow: "rgba(250, 204, 21, 0.55)", pulse: 0 },
    { id: "x10", mult: 10, label: "x10", x: 1200, y: 465, h: 136, color: "#38bdf8", glow: "rgba(56, 189, 248, 0.55)", pulse: 1.5 },
    { id: "x50", mult: 50, label: "x50", x: 1200, y: 675, h: 122, color: "#4ade80", glow: "rgba(74, 222, 128, 0.65)", pulse: 3.1 }
  ];

  // Progressive Gate Deflector Shields (scale across stages 1-25)
  let deflectors = [];

  // Camera State (exponential lerp)
  let camX = 1200;
  let camY = 540;
  let camZoom = 0.70;
  let camTargetX = 1200;
  let camTargetY = 540;
  let camTargetZoom = 0.70;
  let camShake = 0;

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  function terrainHeightAt(x) {
    if (x < 680) return CASTLE_GROUND_Y + Math.sin(x * 0.008) * 10;
    if (x < 940) {
      const t = (x - 680) / 260;
      return CASTLE_GROUND_Y - Math.sin(t * Math.PI * 0.5) * 110;
    }
    if (x < 1130) {
      const t = (x - 940) / 190;
      return 660 + t * t * 290;
    }
    if (x <= 1270) return 950 + Math.sin(x * 0.05) * 8;
    if (x < 1460) {
      const t = 1 - (x - 1270) / 190;
      return 660 + t * t * 290;
    }
    if (x < 1720) {
      const t = (x - 1460) / 260;
      return 660 + Math.sin(t * Math.PI * 0.5) * 110;
    }
    return CASTLE_GROUND_Y + Math.sin(x * 0.008) * 10;
  }

  const CLOUDS = Array.from({ length: 8 }, (_, i) => ({
    x: 150 + i * 310,
    y: 90 + (i % 3) * 65,
    scale: 0.7 + (i % 4) * 0.22,
    speed: 8 + (i % 3) * 5
  }));

  const TREES = [
    { x: 110, s: 1.0 }, { x: 175, s: 0.85 }, { x: 540, s: 0.9 }, { x: 615, s: 1.1 },
    { x: 750, s: 0.95 }, { x: 830, s: 1.15 }, { x: 910, s: 0.88 },
    { x: 1495, s: 0.92 }, { x: 1575, s: 1.12 }, { x: 1655, s: 0.95 },
    { x: 1790, s: 1.05 }, { x: 1860, s: 0.82 }, { x: 2230, s: 0.95 }, { x: 2310, s: 1.1 }
  ];

  // =========================================================================
  // 5. COHESIVE TANK-TREAD CASTLES & JAGGED CRATER DESTRUCTION
  // =========================================================================
  function getThemePalette(themeId) {
    return COLOR_THEMES.find((t) => t.id === themeId) || COLOR_THEMES[0];
  }

  function createCastle(isPlayer, fortStyle, crewStyle, themeId, maxHp) {
    const offCanvas = document.createElement("canvas");
    offCanvas.width = 320;
    offCanvas.height = 340;
    const offCtx = offCanvas.getContext("2d");

    const castle = {
      isPlayer,
      fortStyle,
      crewStyle,
      themeId,
      baseX: isPlayer ? PLAYER_CASTLE_X : ENEMY_CASTLE_X,
      x: isPlayer ? PLAYER_CASTLE_X : ENEMY_CASTLE_X,
      y: CASTLE_GROUND_Y,
      w: 240,
      h: 270,
      maxHp,
      hp: maxHp,
      wheelAngle: 0,
      patrolPhase: isPlayer ? 0 : Math.PI,
      recoil: 0,
      hitFlash: 0,
      collapsing: false,
      collapseTimer: 0,
      tilt: 0,
      sinkY: 0,
      offCanvas,
      offCtx,
      gunners: []
    };

    buildCastleHull(castle);
    populateGunners(castle);
    return castle;
  }

  function populateGunners(castle) {
    const dir = castle.isPlayer ? 1 : -1;
    castle.gunners = [
      { ox: -54 * dir, oy: -148, alive: true },
      { ox: 0, oy: -162, alive: true },
      { ox: 54 * dir, oy: -148, alive: true },
      { ox: -28 * dir, oy: -98, alive: true },
      { ox: 32 * dir, oy: -98, alive: true }
    ];
  }

  function drawShingledRoof(c, cx, topY, halfW, height, colorMain, colorDark) {
    const grad = c.createLinearGradient(cx - halfW, topY, cx + halfW, topY + height);
    grad.addColorStop(0, colorMain);
    grad.addColorStop(1, colorDark);
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(cx, topY);
    c.lineTo(cx + halfW, topY + height);
    c.lineTo(cx - halfW, topY + height);
    c.closePath();
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = "rgba(15, 23, 42, 0.55)";
    c.stroke();

    c.strokeStyle = "rgba(255,255,255,0.2)";
    c.lineWidth = 1.5;
    for (let row = 1; row <= 3; row++) {
      const ry = topY + (height * row) / 4;
      const rw = (halfW * row) / 4;
      c.beginPath();
      c.moveTo(cx - rw + 4, ry);
      c.lineTo(cx + rw - 4, ry);
      c.stroke();
    }
  }

  function drawStoneMasonry(c, x, y, w, h, baseColor, darkColor) {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, baseColor);
    g.addColorStop(1, darkColor);
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(x, y, w, h, 8);
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = "rgba(15, 23, 42, 0.55)";
    c.stroke();

    c.strokeStyle = "rgba(15, 23, 42, 0.22)";
    c.lineWidth = 1.4;
    for (let ry = y + 18; ry < y + h - 8; ry += 18) {
      c.beginPath();
      c.moveTo(x + 4, ry);
      c.lineTo(x + w - 4, ry);
      c.stroke();
    }
  }

  function buildCastleHull(castle) {
    const c = castle.offCtx;
    const cw = castle.offCanvas.width;
    const ch = castle.offCanvas.height;
    c.clearRect(0, 0, cw, ch);

    const cx = cw / 2;
    const baseY = ch - 44;
    const pal = getThemePalette(castle.themeId);

    let wallLight = "#94a3b8";
    let wallDark = "#475569";
    if (castle.fortStyle === "dreadnought") {
      wallLight = "#64748b";
      wallDark = "#1e293b";
    } else if (castle.fortStyle === "palace") {
      wallLight = "#f1e4c3";
      wallDark = "#b89f6b";
    } else if (castle.fortStyle === "obsidian") {
      wallLight = "#3f3f46";
      wallDark = "#18181b";
    }

    drawStoneMasonry(c, cx - 54, baseY - 196, 108, 196, wallLight, wallDark);

    if (castle.fortStyle === "palace") {
      c.fillStyle = pal.roof;
      c.beginPath();
      c.ellipse(cx, baseY - 216, 42, 34, 0, Math.PI, 0);
      c.fill();
      c.strokeStyle = "#fde047";
      c.lineWidth = 2.5;
      c.stroke();
      c.fillStyle = "#fde047";
      c.fillRect(cx - 3, baseY - 266, 6, 20);
    } else if (castle.fortStyle === "dreadnought") {
      c.fillStyle = "#334155";
      c.fillRect(cx - 34, baseY - 240, 18, 46);
      c.fillRect(cx + 16, baseY - 240, 18, 46);
      c.fillStyle = pal.roof;
      c.fillRect(cx - 36, baseY - 244, 22, 8);
      c.fillRect(cx + 14, baseY - 244, 22, 8);
    } else if (castle.fortStyle === "obsidian") {
      c.fillStyle = "#18181b";
      c.beginPath();
      c.moveTo(cx - 46, baseY - 196);
      c.lineTo(cx - 24, baseY - 262);
      c.lineTo(cx - 6, baseY - 196);
      c.moveTo(cx + 6, baseY - 196);
      c.lineTo(cx + 24, baseY - 262);
      c.lineTo(cx + 46, baseY - 196);
      c.fill();
      c.strokeStyle = pal.trail;
      c.lineWidth = 2;
      c.stroke();
    } else {
      drawShingledRoof(c, cx, baseY - 252, 48, 56, pal.roof, pal.roofDark);
    }

    drawStoneMasonry(c, cx - 102, baseY - 166, 56, 166, wallLight, wallDark);
    drawStoneMasonry(c, cx + 46, baseY - 166, 56, 166, wallLight, wallDark);

    if (castle.fortStyle === "dreadnought") {
      c.fillStyle = pal.roofDark;
      c.fillRect(cx - 106, baseY - 178, 64, 16);
      c.fillRect(cx + 42, baseY - 178, 64, 16);
    } else {
      drawShingledRoof(c, cx - 74, baseY - 224, 38, 58, pal.roof, pal.roofDark);
      drawShingledRoof(c, cx + 74, baseY - 224, 38, 58, pal.roof, pal.roofDark);
    }

    drawStoneMasonry(c, cx - 112, baseY - 82, 224, 82, wallLight, wallDark);

    c.fillStyle = wallLight;
    for (let bx = cx - 104; bx <= cx + 88; bx += 26) {
      c.fillRect(bx, baseY - 94, 16, 14);
      c.strokeStyle = "rgba(15, 23, 42, 0.45)";
      c.lineWidth = 1.5;
      c.strokeRect(bx, baseY - 94, 16, 14);
    }

    // Arched Timber Door
    c.fillStyle = "#5c341b";
    c.beginPath();
    c.moveTo(cx - 26, baseY);
    c.lineTo(cx - 26, baseY - 46);
    c.arc(cx, baseY - 46, 26, Math.PI, 0);
    c.lineTo(cx + 26, baseY);
    c.closePath();
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = "#1e293b";
    c.stroke();

    c.strokeStyle = "#94a3b8";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(cx - 24, baseY - 28);
    c.lineTo(cx + 24, baseY - 28);
    c.moveTo(cx, baseY - 70);
    c.lineTo(cx, baseY);
    c.stroke();

    const winOffsets = [
      { x: cx - 54, y: baseY - 140 },
      { x: cx, y: baseY - 154 },
      { x: cx + 54, y: baseY - 140 },
      { x: cx - 30, y: baseY - 92 },
      { x: cx + 30, y: baseY - 92 }
    ];
    winOffsets.forEach((w) => {
      c.fillStyle = "#0f172a";
      c.beginPath();
      c.roundRect(w.x - 14, w.y - 22, 28, 30, [14, 14, 4, 4]);
      c.fill();
      c.strokeStyle = pal.banner;
      c.lineWidth = 1.5;
      c.stroke();
    });

    c.fillStyle = "#1e293b";
    c.beginPath();
    c.roundRect(cx - 118, baseY - 12, 236, 16, 6);
    c.fill();
    c.strokeStyle = pal.roof;
    c.lineWidth = 2;
    c.stroke();
  }

  function carveJaggedCrater(castle, worldX, worldY, radius = 34) {
    const c = castle.offCtx;
    const cw = castle.offCanvas.width;
    const ch = castle.offCanvas.height;
    const localX = worldX - castle.x + cw / 2;
    const localY = worldY - (castle.y - ch + 44);

    if (localX < -20 || localX > cw + 20 || localY < -20 || localY > ch - 38) return;

    const pts = [];
    const spikes = 14;
    for (let i = 0; i < spikes; i++) {
      const ang = (i / spikes) * Math.PI * 2;
      const r = radius * (0.68 + Math.random() * 0.56);
      pts.push({ x: localX + Math.cos(ang) * r, y: localY + Math.sin(ang) * r });
    }

    c.save();
    c.globalCompositeOperation = "destination-out";
    c.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
    c.closePath();
    c.fill();
    c.restore();

    c.save();
    c.globalCompositeOperation = "source-atop";
    c.strokeStyle = "#181210";
    c.lineWidth = 10;
    c.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
    c.closePath();
    c.stroke();

    c.strokeStyle = "rgba(251, 146, 60, 0.72)";
    c.lineWidth = 2.5;
    c.stroke();
    c.restore();

    castle.gunners.forEach((g) => {
      if (!g.alive) return;
      const gx = castle.x + g.ox;
      const gy = castle.y + g.oy;
      if (Math.hypot(gx - worldX, gy - worldY) < radius * 1.45) {
        g.alive = false;
        sfx.knockout();
        spawnRagdollGunner(gx, gy, castle.crewStyle, castle.isPlayer ? -1 : 1);
      }
    });
  }

  function drawTankTreads(ctx2d, castle) {
    const pal = getThemePalette(castle.themeId);
    const treadW = 246;
    const treadH = 38;
    const x = -treadW / 2;
    const y = -treadH + 4;

    ctx2d.fillStyle = "rgba(0, 0, 0, 0.36)";
    ctx2d.beginPath();
    ctx2d.ellipse(0, 5, 128, 12, 0, 0, Math.PI * 2);
    ctx2d.fill();

    ctx2d.fillStyle = "#111827";
    ctx2d.beginPath();
    ctx2d.roundRect(x, y, treadW, treadH, 19);
    ctx2d.fill();
    ctx2d.lineWidth = 3;
    ctx2d.strokeStyle = "#475569";
    ctx2d.stroke();

    ctx2d.fillStyle = "#1e293b";
    ctx2d.beginPath();
    ctx2d.roundRect(x + 8, y + 6, treadW - 16, treadH - 12, 13);
    ctx2d.fill();

    for (let i = 0; i < 6; i++) {
      const wx = x + 24 + i * 39.5;
      const wy = y + treadH / 2;
      ctx2d.save();
      ctx2d.translate(wx, wy);
      ctx2d.rotate(castle.wheelAngle);
      ctx2d.fillStyle = "#64748b";
      ctx2d.beginPath();
      ctx2d.arc(0, 0, 11, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.strokeStyle = "#0f172a";
      ctx2d.lineWidth = 2;
      ctx2d.stroke();

      ctx2d.fillStyle = pal.roof;
      ctx2d.fillRect(-2, -7, 4, 14);
      ctx2d.fillRect(-7, -2, 14, 4);
      ctx2d.restore();
    }
  }

  function drawGunnerCharacter(ctx2d, x, y, crewStyle, facingDir, aimAngle, time) {
    ctx2d.save();
    ctx2d.translate(x, y + Math.sin(time * 5 + x) * 1.5);

    let coat = "#0284c7";
    let helm = "#38bdf8";
    if (crewStyle === "raiders") {
      coat = "#dc2626";
      helm = "#f8fafc";
    } else if (crewStyle === "cyber") {
      coat = "#475569";
      helm = "#94a3b8";
    } else if (crewStyle === "grenadiers") {
      coat = "#b91c1c";
      helm = "#18181b";
    }

    ctx2d.fillStyle = coat;
    ctx2d.beginPath();
    ctx2d.roundRect(-8, -8, 16, 16, 4);
    ctx2d.fill();

    ctx2d.fillStyle = crewStyle === "raiders" ? "#f8fafc" : "#fed7aa";
    ctx2d.beginPath();
    ctx2d.arc(0, -14, 7, 0, Math.PI * 2);
    ctx2d.fill();

    ctx2d.fillStyle = helm;
    if (crewStyle === "grenadiers") {
      ctx2d.fillRect(-6, -27, 12, 11);
      ctx2d.fillStyle = "#facc15";
      ctx2d.fillRect(-6, -18, 12, 2);
    } else if (crewStyle === "cyber") {
      ctx2d.beginPath();
      ctx2d.arc(0, -15, 7.5, Math.PI, 0);
      ctx2d.fill();
      ctx2d.fillStyle = "#22d3ee";
      ctx2d.fillRect(facingDir > 0 ? 0 : -6, -16, 6, 3);
    } else if (crewStyle === "raiders") {
      ctx2d.fillStyle = "#0f172a";
      ctx2d.fillRect(facingDir > 0 ? 1 : -4, -15, 2.5, 2.5);
    } else {
      ctx2d.beginPath();
      ctx2d.arc(0, -16, 7.5, Math.PI, 0);
      ctx2d.fill();
      ctx2d.fillStyle = "#fde047";
      ctx2d.fillRect(facingDir > 0 ? 1 : -6, -16, 5, 3);
    }

    ctx2d.save();
    ctx2d.translate(0, -4);
    ctx2d.rotate(aimAngle);
    ctx2d.fillStyle = "#334155";
    ctx2d.fillRect(-8, -3, 22, 6);
    ctx2d.fillStyle = "#f59e0b";
    ctx2d.fillRect(11, -3.5, 4, 7);
    ctx2d.restore();

    ctx2d.restore();
  }

  function drawCastle(ctx2d, castle, time, aimAngle = -0.55) {
    const pal = getThemePalette(castle.themeId);
    ctx2d.save();
    ctx2d.translate(castle.x + castle.recoil, castle.y + castle.sinkY);
    ctx2d.rotate(castle.tilt);

    drawTankTreads(ctx2d, castle);

    const wave = Math.sin(time * 6 + castle.patrolPhase) * 4;
    const flagX = castle.isPlayer ? -8 : 8;
    ctx2d.strokeStyle = "#e2e8f0";
    ctx2d.lineWidth = 2.5;
    ctx2d.beginPath();
    ctx2d.moveTo(flagX, -250);
    ctx2d.lineTo(flagX, -285);
    ctx2d.stroke();

    ctx2d.fillStyle = pal.banner;
    ctx2d.beginPath();
    ctx2d.moveTo(flagX, -284);
    ctx2d.quadraticCurveTo(flagX + (castle.isPlayer ? 18 : -18), -280 + wave, flagX + (castle.isPlayer ? 32 : -32), -274 - wave * 0.5);
    ctx2d.lineTo(flagX, -264);
    ctx2d.closePath();
    ctx2d.fill();

    ctx2d.drawImage(
      castle.offCanvas,
      -castle.offCanvas.width / 2,
      -castle.offCanvas.height + 44
    );

    const dir = castle.isPlayer ? 1 : -1;
    const gAngle = castle.isPlayer ? aimAngle : Math.PI - aimAngle;
    castle.gunners.forEach((g) => {
      if (!g.alive) return;
      drawGunnerCharacter(ctx2d, g.ox, g.oy, castle.crewStyle, dir, gAngle, time);
    });

    if (castle.hitFlash > 0) {
      ctx2d.fillStyle = `rgba(255, 255, 255, ${castle.hitFlash * 0.35})`;
      ctx2d.beginPath();
      ctx2d.arc(0, -110, 120, 0, Math.PI * 2);
      ctx2d.fill();
    }

    ctx2d.restore();
  }

  // =========================================================================
  // 6. ROCKETS, PARTICLES, RAGDOLLS & FLOATING TEXT
  // =========================================================================
  let rockets = [];
  let particles = [];
  let ragdolls = [];
  let floatTexts = [];

  function spawnExplosion(x, y, color = "#fb923c", count = 18, big = false) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (big ? 120 : 60) + Math.random() * (big ? 280 : 180);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        size: (big ? 5 : 3) + Math.random() * (big ? 9 : 5),
        life: 0.4 + Math.random() * 0.45,
        maxLife: 0.85,
        color: i % 3 === 0 ? "#fef08a" : i % 2 === 0 ? color : "#475569",
        gravity: i % 3 === 2 ? -35 : 220
      });
    }
  }

  function spawnRagdollGunner(x, y, crewStyle, dir) {
    ragdolls.push({
      x,
      y,
      vx: dir * (70 + Math.random() * 80),
      vy: -190 - Math.random() * 90,
      rot: 0,
      vRot: dir * (7 + Math.random() * 6),
      crewStyle,
      life: 1.6
    });
  }

  function spawnFloatText(x, y, text, color = "#fde047") {
    floatTexts.push({ x, y, text, color, life: 1.15, maxLife: 1.15 });
  }

  function spawnRocket(x, y, vx, vy, isPlayer, themeId, damage, fromGate = false) {
    const pal = getThemePalette(themeId);
    rockets.push({
      x,
      y,
      vx,
      vy,
      isPlayer,
      themeId,
      trailColor: isPlayer ? pal.trail : "#f87171",
      coreColor: isPlayer ? pal.core : "#fef08a",
      damage,
      passedGates: new Set(),
      fromGate,
      trail: [],
      age: 0
    });
  }

  // =========================================================================
  // 7. BATTLE & HOME STATE MACHINE
  // =========================================================================
  let gameState = "HOME"; // "HOME" | "BATTLE" | "RESULT"
  let battlePhase = "aim"; // "aim" | "flight" | "impact_wait" | "enemy_turn" | "collapse"
  let phaseTimer = 0;

  let playerCastle = null;
  let enemyCastle = null;

  let isDragging = false;
  let dragStart = { x: 0, y: 0 };
  let dragCurrent = { x: 0, y: 0 };
  let aimVx = 690;
  let aimVy = -520;
  let enemyVolleyTimer = 0;

  function getStageConfig(stageNum) {
    const fort = FORT_STYLES[(stageNum - 1) % FORT_STYLES.length].id;
    const crew = CREW_STYLES[(stageNum - 1) % CREW_STYLES.length].id;
    const theme = COLOR_THEMES[stageNum % COLOR_THEMES.length].id;
    const isBoss = stageNum % 5 === 0;
    const enemyHp = Math.round(360 + stageNum * 115 + (isBoss ? 220 : 0));
    const burstCount = Math.min(7, 2 + Math.floor(stageNum / 4));
    const enemyDmg = Math.round(16 + stageNum * 3.2);
    const shieldCount = stageNum < 3 ? 0 : stageNum < 10 ? 1 : stageNum < 18 ? 2 : 3;
    const shieldSpeed = 1.1 + stageNum * 0.08;
    const shieldHeight = Math.min(72, 42 + stageNum * 1.2);
    return { fort, crew, theme, isBoss, enemyHp, burstCount, enemyDmg, shieldCount, shieldSpeed, shieldHeight };
  }

  function buildStageDeflectors(stageNum) {
    const cfg = getStageConfig(stageNum);
    const list = [];
    for (let i = 0; i < cfg.shieldCount; i++) {
      list.push({
        x: 1135 + (i % 2) * 20,
        baseY: i === 0 ? 465 : i === 1 ? 255 : 675,
        y: 465,
        h: cfg.shieldHeight,
        amp: 68,
        speed: cfg.shieldSpeed + i * 0.35,
        phase: i * 1.9
      });
    }
    return list;
  }

  function getPlayerMaxHp() {
    return 460 + (armorLv - 1) * 110;
  }

  function getPlayerSalvoCount() {
    return 2 + Math.floor((salvoLv + 1) / 2);
  }

  function getPlayerRocketDamage() {
    return 18 + (powerLv - 1) * 6;
  }

  function updateBattleHud() {
    if (!playerCastle || !enemyCastle) return;
    const pPct = Math.max(0, Math.min(100, (playerCastle.hp / playerCastle.maxHp) * 100));
    const ePct = Math.max(0, Math.min(100, (enemyCastle.hp / enemyCastle.maxHp) * 100));
    document.getElementById("player-hp-text").textContent = `${Math.max(0, Math.ceil(playerCastle.hp))} / ${playerCastle.maxHp}`;
    document.getElementById("enemy-hp-text").textContent = `${Math.max(0, Math.ceil(enemyCastle.hp))} / ${enemyCastle.maxHp}`;
    document.getElementById("player-hp-fill").style.width = `${pPct}%`;
    document.getElementById("enemy-hp-fill").style.width = `${ePct}%`;
    document.getElementById("salvo-pill").textContent = `🚀 x${getPlayerSalvoCount()}`;

    const turnPill = document.getElementById("turn-pill");
    turnPill.classList.remove("enemy-turn", "flight-turn");
    if (battlePhase === "aim") {
      turnPill.textContent = "DRAG TO AIM";
    } else if (battlePhase === "flight" || battlePhase === "impact_wait") {
      turnPill.textContent = "ROCKETS IN FLIGHT!";
      turnPill.classList.add("flight-turn");
    } else if (battlePhase === "enemy_turn") {
      turnPill.textContent = "ENEMY VOLLEY!";
      turnPill.classList.add("enemy-turn");
    } else {
      turnPill.textContent = "SIEGE COMPLETE";
    }
  }

  function initMatch(stageNum, isHomePreview = false) {
    const cfg = getStageConfig(stageNum);
    rockets = [];
    particles = [];
    ragdolls = [];
    floatTexts = [];
    isDragging = false;
    deflectors = isHomePreview ? [] : buildStageDeflectors(stageNum);

    playerCastle = createCastle(true, equippedFort, equippedCrew, equippedTheme, getPlayerMaxHp());
    enemyCastle = createCastle(false, cfg.fort, cfg.crew, cfg.theme, cfg.enemyHp);

    document.getElementById("enemy-name-label").textContent = cfg.isBoss
      ? `BOSS BASTION (LV ${stageNum})`
      : `ENEMY BASTION (LV ${stageNum})`;

    battlePhase = "aim";
    phaseTimer = 0;
    enemyVolleyTimer = isHomePreview ? 1.0 : 0;

    if (isHomePreview) {
      camX = camTargetX = 1200;
      camY = camTargetY = 540;
      camZoom = camTargetZoom = 0.68;
    } else {
      camTargetX = PLAYER_CASTLE_X + 140;
      camTargetY = CASTLE_GROUND_Y - 120;
      camTargetZoom = 1.25;
    }

    updateBattleHud();
  }

  function startBattle(stageNum = currentStage) {
    currentStage = stageNum;
    localStorage.setItem("bb_cur_stage", String(currentStage));
    gameState = "BATTLE";
    document.getElementById("home-screen").classList.add("hidden");
    document.getElementById("result-overlay").classList.add("hidden");
    document.getElementById("battle-hud").classList.remove("hidden");
    document.getElementById("home-btn").classList.remove("hidden");
    renderCoinsAndBadges();
    initMatch(currentStage, false);
    sfx.click();
  }

  function returnHome() {
    gameState = "HOME";
    document.getElementById("battle-hud").classList.add("hidden");
    document.getElementById("home-btn").classList.add("hidden");
    document.getElementById("result-overlay").classList.add("hidden");
    document.getElementById("home-screen").classList.remove("hidden");
    renderCoinsAndBadges();
    initMatch(currentStage, true);
  }

  document.getElementById("play-btn").addEventListener("click", () => startBattle(currentStage));
  document.getElementById("home-btn").addEventListener("click", () => {
    sfx.click();
    returnHome();
  });
  document.getElementById("result-home-btn").addEventListener("click", () => {
    sfx.click();
    returnHome();
  });

  // =========================================================================
  // 8. POINTER AIMING & PARABOLIC TRAJECTORY
  // =========================================================================
  canvas.addEventListener("pointerdown", (e) => {
    if (gameState !== "BATTLE" || battlePhase !== "aim") return;
    isDragging = true;
    dragStart = { x: e.clientX, y: e.clientY };
    dragCurrent = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!isDragging || gameState !== "BATTLE" || battlePhase !== "aim") return;
    dragCurrent = { x: e.clientX, y: e.clientY };

    let dx = dragStart.x - dragCurrent.x;
    let dy = dragStart.y - dragCurrent.y;
    if (dx < -20) {
      dx = dragCurrent.x - dragStart.x;
      dy = dragCurrent.y - dragStart.y;
    }

    const dist = Math.min(220, Math.max(35, Math.hypot(dx, dy)));
    const ang = Math.atan2(dy, Math.max(18, dx));
    const clampedAng = Math.max(-1.28, Math.min(-0.18, ang));
    const speed = 540 + (dist / 220) * 520;

    aimVx = Math.cos(clampedAng) * speed;
    aimVy = Math.sin(clampedAng) * speed;
  });

  function firePlayerSalvo() {
    if (!playerCastle) return;
    const count = getPlayerSalvoCount();
    const dmg = getPlayerRocketDamage();
    const originX = playerCastle.x + 56;
    const originY = playerCastle.y - 135;

    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * 0.045;
      const spd = Math.hypot(aimVx, aimVy);
      const ang = Math.atan2(aimVy, aimVx) + spread;
      spawnRocket(
        originX + (Math.random() - 0.5) * 10,
        originY + (Math.random() - 0.5) * 10,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        true,
        equippedTheme,
        dmg,
        false
      );
    }

    playerCastle.recoil = -10;
    sfx.launch();
    triggerHaptic("medium");
    battlePhase = "flight";
    phaseTimer = 0;
    updateBattleHud();
  }

  canvas.addEventListener("pointerup", () => {
    if (!isDragging) return;
    isDragging = false;
    if (gameState === "BATTLE" && battlePhase === "aim") {
      firePlayerSalvo();
    }
  });

  canvas.addEventListener("pointercancel", () => {
    isDragging = false;
  });

  function fireEnemyVolley() {
    if (!enemyCastle || enemyCastle.collapsing) return;
    const cfg = getStageConfig(currentStage);
    const aliveGunners = enemyCastle.gunners.filter((g) => g.alive);
    const shooters = aliveGunners.length > 0 ? aliveGunners : [{ ox: -30, oy: -130 }];

    for (let i = 0; i < cfg.burstCount; i++) {
      const g = shooters[i % shooters.length];
      const ox = enemyCastle.x + g.ox - 16;
      const oy = enemyCastle.y + g.oy;
      const targetGate = GATES[i % GATES.length];
      const dx = PLAYER_CASTLE_X - ox;
      const arcTime = 2.05 + (Math.random() - 0.5) * 0.28;
      const vx = dx / arcTime + (Math.random() - 0.5) * 35;
      const vy = (CASTLE_GROUND_Y - 110 - oy - 0.5 * GRAVITY * arcTime * arcTime) / arcTime;

      const gateAdjust = (targetGate.y - 470) * 0.08;
      spawnRocket(ox, oy, vx, vy + gateAdjust, false, enemyCastle.themeId, cfg.enemyDmg, false);
    }

    enemyCastle.recoil = 10;
    sfx.launch();
  }

  // =========================================================================
  // 9. VICTORY / DEFEAT & REWARDS
  // =========================================================================
  let lastWinReward = 0;
  let doubledAlready = false;

  function triggerBattleResult(didWin) {
    gameState = "RESULT";
    const overlay = document.getElementById("result-overlay");
    const badge = document.getElementById("result-badge");
    const title = document.getElementById("result-title");
    const sub = document.getElementById("result-subtitle");
    const starsEl = document.getElementById("result-stars");
    const coinsEl = document.getElementById("result-coins");
    const doubleBtn = document.getElementById("double-coins-ad-btn");
    const primaryBtn = document.getElementById("result-primary-btn");

    doubledAlready = false;

    if (didWin) {
      sfx.win();
      const hpRatio = playerCastle.hp / playerCastle.maxHp;
      const stars = hpRatio > 0.7 ? 3 : hpRatio > 0.35 ? 2 : 1;
      lastWinReward = 80 + currentStage * 22 + stars * 20;
      saveCoins(totalCoins + lastWinReward);

      if (currentStage >= maxUnlockedStage && maxUnlockedStage < 25) {
        maxUnlockedStage = currentStage + 1;
        localStorage.setItem("bb_max_stage", String(maxUnlockedStage));
      }

      badge.textContent = "VICTORY!";
      badge.classList.remove("defeat");
      title.textContent = `Stage ${currentStage} Conquered!`;
      sub.textContent = "Enemy bastion shattered in fiery ruin.";
      starsEl.textContent = "⭐".repeat(stars) + "☆".repeat(3 - stars);
      coinsEl.textContent = `+${lastWinReward} 🪙`;
      doubleBtn.classList.remove("hidden");
      doubleBtn.disabled = false;
      primaryBtn.textContent = currentStage < 25 ? `STAGE ${currentStage + 1} →` : "REPLAY STAGE 25";
      primaryBtn.onclick = () => startBattle(currentStage < 25 ? currentStage + 1 : 25);
    } else {
      sfx.lose();
      lastWinReward = 25;
      saveCoins(totalCoins + lastWinReward);

      badge.textContent = "DEFEAT";
      badge.classList.add("defeat");
      title.textContent = "Your Bastion Fell!";
      sub.textContent = "Upgrade your armor & salvo, then strike back.";
      starsEl.textContent = "💥";
      coinsEl.textContent = `+${lastWinReward} 🪙`;
      doubleBtn.classList.add("hidden");
      primaryBtn.textContent = "RETRY STAGE ↻";
      primaryBtn.onclick = () => startBattle(currentStage);
    }

    overlay.classList.remove("hidden");
  }

  document.getElementById("double-coins-ad-btn").addEventListener("click", () => {
    if (doubledAlready) return;
    const btn = document.getElementById("double-coins-ad-btn");
    btn.disabled = true;
    showRewardedAd(
      () => {
        doubledAlready = true;
        saveCoins(totalCoins + lastWinReward);
        document.getElementById("result-coins").textContent = `+${lastWinReward * 2} 🪙 (2x!)`;
        sfx.coin();
        showToast(`2x Victory Bonus: +${lastWinReward} coins!`);
        btn.classList.add("hidden");
      },
      () => {
        if (!doubledAlready) btn.disabled = false;
      }
    );
  });

  // =========================================================================
  // 10. SIMULATION UPDATE LOOP (PHYSICS, GATES, DEFLECTORS, CRATERS, CAMERA)
  // =========================================================================
  let lastTime = performance.now();
  let worldTime = 0;

  function updateCastleMotion(castle, dt) {
    if (!castle) return;
    castle.patrolPhase += dt * 1.4;
    const sway = Math.sin(castle.patrolPhase) * 14;
    const prevX = castle.x;
    castle.x = castle.baseX + sway;
    castle.wheelAngle += (castle.x - prevX) * 0.12;
    castle.recoil *= Math.exp(-10 * dt);
    castle.hitFlash = Math.max(0, castle.hitFlash - dt * 4);
    castle.y = terrainHeightAt(castle.x);

    if (castle.collapsing) {
      castle.collapseTimer += dt;
      castle.tilt += (castle.isPlayer ? -0.22 : 0.22) * dt;
      castle.sinkY += 38 * dt;
      if (Math.random() < 0.45) {
        spawnExplosion(
          castle.x + (Math.random() - 0.5) * 160,
          castle.y - 40 - Math.random() * 140,
          "#fb923c",
          8,
          true
        );
      }
    }
  }

  function stepSimulation(dt) {
    worldTime += dt;

    CLOUDS.forEach((c) => {
      c.x += c.speed * dt;
      if (c.x > WORLD_W + 200) c.x = -200;
    });

    GATES.forEach((g) => {
      g.pulse += dt * 3;
    });

    deflectors.forEach((d) => {
      d.y = d.baseY + Math.sin(worldTime * d.speed + d.phase) * d.amp;
    });

    updateCastleMotion(playerCastle, dt);
    updateCastleMotion(enemyCastle, dt);

    // Home screen automated live canyon battle preview
    if (gameState === "HOME") {
      enemyVolleyTimer -= dt;
      if (enemyVolleyTimer <= 0) {
        enemyVolleyTimer = 2.6;
        const g = GATES[Math.floor(Math.random() * GATES.length)];
        const ox = playerCastle.x + 56;
        const oy = playerCastle.y - 135;
        const tGate = 1.05;
        const vx = (g.x - ox) / tGate;
        const vy = (g.y - oy - 0.5 * GRAVITY * tGate * tGate) / tGate;
        for (let i = 0; i < 2; i++) {
          spawnRocket(ox, oy, vx + (i - 0.5) * 16, vy, true, equippedTheme, 18, false);
        }
        if (Math.random() < 0.65) {
          spawnRocket(enemyCastle.x - 50, enemyCastle.y - 135, -560, -540, false, enemyCastle.themeId, 14, false);
        }
      }
      if (playerCastle.hp < 120) {
        playerCastle.hp = playerCastle.maxHp;
        buildCastleHull(playerCastle);
        populateGunners(playerCastle);
      }
      if (enemyCastle.hp < 120) {
        enemyCastle.hp = enemyCastle.maxHp;
        buildCastleHull(enemyCastle);
        populateGunners(enemyCastle);
      }
    }

    const MAX_PLAYER_ROCKETS = 100;
    const nextRockets = [];
    let anyPlayerRocket = false;
    let anyEnemyRocket = false;
    let leadPlayerRocket = null;
    let leadEnemyRocket = null;

    for (let i = 0; i < rockets.length; i++) {
      const r = rockets[i];
      r.age += dt;
      const prevX = r.x;
      r.vy += GRAVITY * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;

      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 10) r.trail.shift();

      if (r.isPlayer) {
        anyPlayerRocket = true;
        if (!leadPlayerRocket || r.x > leadPlayerRocket.x) leadPlayerRocket = r;
      } else {
        anyEnemyRocket = true;
        if (!leadEnemyRocket || r.x < leadEnemyRocket.x) leadEnemyRocket = r;
      }

      // Check Gate Deflector Shields (blocks player rockets)
      let deflected = false;
      if (r.isPlayer) {
        for (const d of deflectors) {
          if (Math.abs(r.x - d.x) < 12 && Math.abs(r.y - d.y) <= d.h * 0.55) {
            deflected = true;
            spawnExplosion(r.x, r.y, "#f43f5e", 7, false);
            sfx.deflect();
            break;
          }
        }
      }
      if (deflected) continue;

      // Check Multiplier Gates
      if (r.isPlayer && !r.fromGate) {
        for (const g of GATES) {
          if (!r.passedGates.has(g.id)) {
            const crossed = (prevX <= g.x && r.x >= g.x) || Math.abs(r.x - g.x) < 18;
            if (crossed && Math.abs(r.y - g.y) <= g.h * 0.55) {
              r.passedGates.add(g.id);
              sfx.gate(g.mult);
              spawnFloatText(g.x, g.y - g.h * 0.5, `${g.label} SWARM!`, g.color);

              const currentCount = rockets.length + nextRockets.length;
              const room = Math.max(0, MAX_PLAYER_ROCKETS - currentCount);
              const spawnCount = Math.min(g.mult - 1, room);
              const dmgScale = spawnCount > 0 ? (g.mult - 1) / spawnCount : g.mult;

              if (spawnCount === 0) {
                r.damage *= g.mult;
              } else {
                for (let k = 0; k < spawnCount; k++) {
                  const fanY = (Math.random() - 0.5) * 140;
                  const fanX = (Math.random() - 0.5) * 65;
                  spawnRocket(
                    r.x + (Math.random() - 0.5) * 12,
                    r.y + (Math.random() - 0.5) * 26,
                    r.vx + fanX,
                    r.vy + fanY,
                    true,
                    r.themeId,
                    r.damage * dmgScale,
                    true
                  );
                }
              }
            }
          }
        }
      }

      // Check Castle Hit
      const target = r.isPlayer ? enemyCastle : playerCastle;
      let hit = false;
      if (
        target &&
        !target.collapsing &&
        Math.abs(r.x - target.x) < 118 &&
        r.y >= target.y - 235 &&
        r.y <= target.y + 10
      ) {
        hit = true;
        target.hp = Math.max(0, target.hp - r.damage);
        target.hitFlash = 1;
        carveJaggedCrater(target, r.x, r.y, 28 + Math.random() * 14);
        spawnExplosion(r.x, r.y, r.trailColor, 14, false);
        camShake = Math.min(14, camShake + 4.5);
        sfx.boom(false);

        if (gameState === "BATTLE") {
          updateBattleHud();
          if (target.hp <= 0 && !target.collapsing) {
            target.collapsing = true;
            target.collapseTimer = 0;
            camShake = 18;
            sfx.boom(true);
            battlePhase = "collapse";
            phaseTimer = 0;
          }
        }
      }

      if (!hit && r.y >= terrainHeightAt(r.x)) {
        hit = true;
        spawnExplosion(r.x, r.y, "#a3e635", 8, false);
      }

      if (!hit && r.x > -150 && r.x < WORLD_W + 150 && r.y < WORLD_H + 150) {
        nextRockets.push(r);
      }
    }
    rockets = nextRockets;

    particles = particles.filter((p) => {
      p.life -= dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      return p.life > 0;
    });

    ragdolls = ragdolls.filter((rg) => {
      rg.life -= dt;
      rg.vy += GRAVITY * 0.85 * dt;
      rg.x += rg.vx * dt;
      rg.y += rg.vy * dt;
      rg.rot += rg.vRot * dt;
      return rg.life > 0;
    });

    floatTexts = floatTexts.filter((ft) => {
      ft.life -= dt;
      ft.y -= 42 * dt;
      return ft.life > 0;
    });

    if (gameState === "BATTLE") {
      if (battlePhase === "aim") {
        camTargetX = PLAYER_CASTLE_X + 130;
        camTargetY = CASTLE_GROUND_Y - 125;
        camTargetZoom = 1.25;
      } else if (battlePhase === "flight") {
        if (anyPlayerRocket && leadPlayerRocket) {
          if (leadPlayerRocket.x > 1620) {
            camTargetX = ENEMY_CASTLE_X - 110;
            camTargetY = CASTLE_GROUND_Y - 125;
            camTargetZoom = 1.2;
          } else {
            camTargetX = Math.max(700, Math.min(1700, leadPlayerRocket.x + 120));
            camTargetY = 500;
            camTargetZoom = 0.82;
          }
        } else {
          battlePhase = "impact_wait";
          phaseTimer = 0.75;
          camTargetX = ENEMY_CASTLE_X - 110;
          camTargetY = CASTLE_GROUND_Y - 125;
          camTargetZoom = 1.2;
        }
      } else if (battlePhase === "impact_wait") {
        phaseTimer -= dt;
        if (phaseTimer <= 0) {
          battlePhase = "enemy_turn";
          phaseTimer = 0.5;
          fireEnemyVolley();
          updateBattleHud();
        }
      } else if (battlePhase === "enemy_turn") {
        if (anyEnemyRocket && leadEnemyRocket) {
          if (leadEnemyRocket.x < 720) {
            camTargetX = PLAYER_CASTLE_X + 120;
            camTargetY = CASTLE_GROUND_Y - 125;
            camTargetZoom = 1.2;
          } else {
            camTargetX = Math.max(700, Math.min(1700, leadEnemyRocket.x - 100));
            camTargetY = 500;
            camTargetZoom = 0.84;
          }
        } else {
          phaseTimer -= dt;
          if (phaseTimer <= 0) {
            battlePhase = "aim";
            updateBattleHud();
          }
        }
      } else if (battlePhase === "collapse") {
        const fallen = enemyCastle.collapsing ? enemyCastle : playerCastle;
        camTargetX = fallen.x;
        camTargetY = fallen.y - 110;
        camTargetZoom = 1.25;
        phaseTimer += dt;
        if (phaseTimer >= 1.85) {
          triggerBattleResult(enemyCastle.collapsing);
        }
      }
    } else if (gameState === "HOME") {
      camTargetX = 1200 + Math.sin(worldTime * 0.25) * 140;
      camTargetY = 530 + Math.cos(worldTime * 0.2) * 20;
      camTargetZoom = 0.68 + Math.sin(worldTime * 0.18) * 0.04;
    }

    const camLerp = 1 - Math.exp(-4.2 * dt);
    camX += (camTargetX - camX) * camLerp;
    camY += (camTargetY - camY) * camLerp;
    camZoom += (camTargetZoom - camZoom) * camLerp;
    camShake = Math.max(0, camShake - 28 * dt);
  }

  // =========================================================================
  // 11. RENDERING (PARALLAX VALLEY, CLIFFS, GATES, DEFLECTORS, CASTLES)
  // =========================================================================
  function renderScene() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#1d4ed8");
    sky.addColorStop(0.55, "#38bdf8");
    sky.addColorStop(1, "#bae6fd");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.fillStyle = "rgba(254, 240, 138, 0.35)";
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.16, 110, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fef9c3";
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.16, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    const shakeX = camShake > 0 ? (Math.random() - 0.5) * camShake : 0;
    const shakeY = camShake > 0 ? (Math.random() - 0.5) * camShake : 0;
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    ctx.scale(camZoom, camZoom);
    ctx.translate(-camX, -camY);

    // Distant Misty Mountain Peaks
    ctx.fillStyle = "rgba(30, 58, 138, 0.38)";
    ctx.beginPath();
    ctx.moveTo(-400, WORLD_H);
    ctx.lineTo(-400, 620);
    for (let mx = -200; mx <= WORLD_W + 400; mx += 260) {
      ctx.lineTo(mx, 340 + Math.sin(mx * 0.005) * 120);
    }
    ctx.lineTo(WORLD_W + 400, WORLD_H);
    ctx.closePath();
    ctx.fill();

    // Clouds
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    CLOUDS.forEach((c) => {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale, c.scale);
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, Math.PI * 2);
      ctx.arc(30, -8, 28, 0, Math.PI * 2);
      ctx.arc(-28, 4, 24, 0, Math.PI * 2);
      ctx.arc(54, 6, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Midground Lush Hills
    ctx.fillStyle = "#15803d";
    ctx.beginPath();
    ctx.moveTo(-400, WORLD_H);
    for (let hx = -400; hx <= WORLD_W + 400; hx += 60) {
      ctx.lineTo(hx, 690 + Math.sin(hx * 0.004 + 1) * 75);
    }
    ctx.lineTo(WORLD_W + 400, WORLD_H);
    ctx.closePath();
    ctx.fill();

    // Foreground Twin Cliffs & Chasm
    const cliffGrad = ctx.createLinearGradient(0, 620, 0, WORLD_H);
    cliffGrad.addColorStop(0, "#4d7c0f");
    cliffGrad.addColorStop(0.25, "#3f6212");
    cliffGrad.addColorStop(0.55, "#44403c");
    cliffGrad.addColorStop(1, "#1c1917");
    ctx.fillStyle = cliffGrad;
    ctx.beginPath();
    ctx.moveTo(-400, WORLD_H + 300);
    for (let tx = -400; tx <= WORLD_W + 400; tx += 24) {
      ctx.lineTo(tx, terrainHeightAt(tx));
    }
    ctx.lineTo(WORLD_W + 400, WORLD_H + 300);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#84cc16";
    ctx.lineWidth = 10;
    ctx.beginPath();
    for (let tx = -200; tx <= WORLD_W + 200; tx += 24) {
      const ty = terrainHeightAt(tx);
      if (tx === -200) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.stroke();

    // Forested Cliff Trees
    TREES.forEach((tr) => {
      const ty = terrainHeightAt(tr.x);
      ctx.save();
      ctx.translate(tr.x, ty + 4);
      ctx.scale(tr.s, tr.s);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-5, -24, 10, 26);
      ctx.fillStyle = "#166534";
      ctx.beginPath();
      ctx.moveTo(0, -82);
      ctx.lineTo(24, -24);
      ctx.lineTo(-24, -24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#22c55e";
      ctx.beginPath();
      ctx.moveTo(0, -96);
      ctx.lineTo(18, -48);
      ctx.lineTo(-18, -48);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });

    // Multiplier Gates
    GATES.forEach((g) => {
      const pulseAlpha = 0.55 + Math.sin(g.pulse) * 0.2;
      const topY = g.y - g.h / 2;
      const botY = g.y + g.h / 2;

      ctx.save();
      const beamGrad = ctx.createLinearGradient(g.x - 24, 0, g.x + 24, 0);
      beamGrad.addColorStop(0, "rgba(255,255,255,0)");
      beamGrad.addColorStop(0.5, g.glow);
      beamGrad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = beamGrad;
      ctx.fillRect(g.x - 24, topY, 48, g.h);

      ctx.strokeStyle = g.color;
      ctx.lineWidth = 4;
      ctx.globalAlpha = pulseAlpha;
      ctx.beginPath();
      ctx.moveTo(g.x, topY);
      ctx.lineTo(g.x, botY);
      ctx.stroke();
      ctx.globalAlpha = 1;

      [topY, botY].forEach((py) => {
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(g.x, py, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = g.color;
        ctx.lineWidth = 3;
        ctx.stroke();
      });

      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.beginPath();
      ctx.roundRect(g.x - 28, g.y - 16, 56, 32, 10);
      ctx.fill();
      ctx.strokeStyle = g.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = g.color;
      ctx.font = "900 17px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(g.label, g.x, g.y + 1);
      ctx.restore();
    });

    // Gate Deflector Shields
    deflectors.forEach((d) => {
      ctx.save();
      ctx.fillStyle = "rgba(244, 63, 94, 0.25)";
      ctx.strokeStyle = "#fb7185";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(d.x - 7, d.y - d.h / 2, 14, d.h, 7);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Castles
    const aimAng = Math.atan2(aimVy, aimVx);
    if (playerCastle) drawCastle(ctx, playerCastle, worldTime, aimAng);
    if (enemyCastle) drawCastle(ctx, enemyCastle, worldTime, -0.55);

    // Dotted Parabolic Trajectory Arc
    if (gameState === "BATTLE" && battlePhase === "aim" && playerCastle) {
      const ox = playerCastle.x + 56;
      const oy = playerCastle.y - 135;
      const pal = getThemePalette(equippedTheme);
      ctx.save();
      for (let step = 1; step <= 18; step++) {
        const t = step * 0.085;
        const px = ox + aimVx * t;
        const py = oy + aimVy * t + 0.5 * GRAVITY * t * t;
        if (py > terrainHeightAt(px)) break;
        ctx.fillStyle = pal.core;
        ctx.globalAlpha = Math.max(0.15, 1 - step / 20);
        ctx.beginPath();
        ctx.arc(px, py, isDragging ? 5.5 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Rockets & Trails
    rockets.forEach((r) => {
      if (r.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = r.trailColor;
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        r.trail.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();
        ctx.restore();
      }

      const ang = Math.atan2(r.vy, r.vx);
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(ang);
      ctx.fillStyle = r.trailColor;
      ctx.beginPath();
      ctx.roundRect(-10, -4, 18, 8, 4);
      ctx.fill();
      ctx.fillStyle = r.coreColor;
      ctx.beginPath();
      ctx.arc(6, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Ragdoll Gunners
    ragdolls.forEach((rg) => {
      ctx.save();
      ctx.translate(rg.x, rg.y);
      ctx.rotate(rg.rot);
      drawGunnerCharacter(ctx, 0, 0, rg.crewStyle, 1, 0, worldTime);
      ctx.restore();
    });

    // Particles
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Floating Texts
    floatTexts.forEach((ft) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.font = "900 24px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 5;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    });

    ctx.restore();
  }

  function frameLoop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    stepSimulation(dt);
    renderScene();
    requestAnimationFrame(frameLoop);
  }

  // =========================================================================
  // 12. MODALS: CUSTOMIZE ARMORY, UPGRADES, STAGES (1-25) & HOME AD
  // =========================================================================
  let activeCustTab = "fort";

  function renderCustomizeModal() {
    const grid = document.getElementById("customize-grid");
    grid.innerHTML = "";

    let list = FORT_STYLES;
    let unlockedSet = unlockedForts;
    let equippedId = equippedFort;
    let storageUnlockKey = "bb_unlocked_forts";
    let storageEquipKey = "bb_eq_fort";

    if (activeCustTab === "crew") {
      list = CREW_STYLES;
      unlockedSet = unlockedCrews;
      equippedId = equippedCrew;
      storageUnlockKey = "bb_unlocked_crews";
      storageEquipKey = "bb_eq_crew";
    } else if (activeCustTab === "theme") {
      list = COLOR_THEMES;
      unlockedSet = unlockedThemes;
      equippedId = equippedTheme;
      storageUnlockKey = "bb_unlocked_themes";
      storageEquipKey = "bb_eq_theme";
    }

    list.forEach((item) => {
      const isUnlocked = unlockedSet.has(item.id);
      const isEquipped = equippedId === item.id;

      const card = document.createElement("div");
      card.className = `cust-card${isEquipped ? " equipped" : ""}`;

      const swatchStyle = activeCustTab === "theme"
        ? `style="background: linear-gradient(135deg, ${item.roof}, ${item.trail});"`
        : "";

      card.innerHTML = `
        <div class="cust-top">
          <div class="cust-swatch" ${swatchStyle}>${item.icon}</div>
          <div>
            <div class="cust-name">${item.name}</div>
          </div>
        </div>
        <div class="cust-desc">${item.desc}</div>
        <div class="cust-actions"></div>
      `;

      const actions = card.querySelector(".cust-actions");

      if (isUnlocked) {
        const eqBtn = document.createElement("button");
        eqBtn.type = "button";
        eqBtn.className = `mini-btn ${isEquipped ? "equipped-btn" : "primary"}`;
        eqBtn.textContent = isEquipped ? "✓ Equipped" : "Equip";
        eqBtn.disabled = isEquipped;
        eqBtn.addEventListener("click", () => {
          if (activeCustTab === "fort") equippedFort = item.id;
          else if (activeCustTab === "crew") equippedCrew = item.id;
          else equippedTheme = item.id;
          localStorage.setItem(storageEquipKey, item.id);
          sfx.click();
          renderCoinsAndBadges();
          renderCustomizeModal();
          if (gameState === "HOME") initMatch(currentStage, true);
        });
        actions.appendChild(eqBtn);
      } else {
        const buyBtn = document.createElement("button");
        buyBtn.type = "button";
        buyBtn.className = "mini-btn primary";
        buyBtn.textContent = `${item.cost} 🪙`;
        buyBtn.addEventListener("click", () => {
          if (totalCoins < item.cost) {
            showToast(`Need ${item.cost} coins!`);
            return;
          }
          saveCoins(totalCoins - item.cost);
          unlockedSet.add(item.id);
          localStorage.setItem(storageUnlockKey, JSON.stringify([...unlockedSet]));
          if (activeCustTab === "fort") equippedFort = item.id;
          else if (activeCustTab === "crew") equippedCrew = item.id;
          else equippedTheme = item.id;
          localStorage.setItem(storageEquipKey, item.id);
          sfx.coin();
          showToast(`Unlocked ${item.name}!`);
          renderCoinsAndBadges();
          renderCustomizeModal();
          if (gameState === "HOME") initMatch(currentStage, true);
        });
        actions.appendChild(buyBtn);

        const adBtn = document.createElement("button");
        adBtn.type = "button";
        adBtn.className = "mini-btn ad-btn";
        adBtn.textContent = "📺 Free";
        adBtn.addEventListener("click", () => {
          adBtn.disabled = true;
          showRewardedAd(
            () => {
              unlockedSet.add(item.id);
              localStorage.setItem(storageUnlockKey, JSON.stringify([...unlockedSet]));
              if (activeCustTab === "fort") equippedFort = item.id;
              else if (activeCustTab === "crew") equippedCrew = item.id;
              else equippedTheme = item.id;
              localStorage.setItem(storageEquipKey, item.id);
              sfx.coin();
              showToast(`Unlocked ${item.name} via Ad!`);
              renderCoinsAndBadges();
              renderCustomizeModal();
              if (gameState === "HOME") initMatch(currentStage, true);
            },
            () => {
              adBtn.disabled = false;
            }
          );
        });
        actions.appendChild(adBtn);
      }

      grid.appendChild(card);
    });
  }

  document.querySelectorAll("[data-cust-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-cust-tab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeCustTab = btn.getAttribute("data-cust-tab");
      sfx.click();
      renderCustomizeModal();
    });
  });

  function renderUpgradesModal() {
    const list = document.getElementById("upgrades-list");
    list.innerHTML = "";

    const items = [
      {
        key: "armor",
        title: "🛡️ Bastion Armor",
        lv: armorLv,
        desc: `Max Bastion HP: ${getPlayerMaxHp()} → +110 HP per level`,
        apply: () => {
          armorLv++;
          localStorage.setItem("bb_armor_lv", String(armorLv));
        }
      },
      {
        key: "salvo",
        title: "🚀 Rocket Salvo",
        lv: salvoLv,
        desc: `Rockets per Shot: ${getPlayerSalvoCount()} (scales every 2 levels)`,
        apply: () => {
          salvoLv++;
          localStorage.setItem("bb_salvo_lv", String(salvoLv));
        }
      },
      {
        key: "power",
        title: "💥 Warhead Power",
        lv: powerLv,
        desc: `Base Rocket Damage: ${getPlayerRocketDamage()} → +6 DMG per level`,
        apply: () => {
          powerLv++;
          localStorage.setItem("bb_power_lv", String(powerLv));
        }
      }
    ];

    items.forEach((u) => {
      const isMax = u.lv >= MAX_UPGRADE_LV;
      const cost = getUpgradeCost(u.lv);
      const row = document.createElement("div");
      row.className = "upg-row";
      row.innerHTML = `
        <div class="upg-header">
          <span class="upg-title">${u.title}</span>
          <span class="upg-lv">${isMax ? "MAX LV 10" : `LV ${u.lv} / ${MAX_UPGRADE_LV}`}</span>
        </div>
        <div class="upg-desc">${u.desc}</div>
        <div class="upg-btns"></div>
      `;
      const btns = row.querySelector(".upg-btns");

      const coinBtn = document.createElement("button");
      coinBtn.type = "button";
      coinBtn.className = "mini-btn primary";
      coinBtn.textContent = isMax ? "Maxed Out" : `Upgrade (${cost} 🪙)`;
      coinBtn.disabled = isMax;
      coinBtn.addEventListener("click", () => {
        if (totalCoins < cost) {
          showToast(`Need ${cost} coins!`);
          return;
        }
        saveCoins(totalCoins - cost);
        u.apply();
        sfx.coin();
        renderCoinsAndBadges();
        renderUpgradesModal();
      });
      btns.appendChild(coinBtn);

      if (!isMax) {
        const adBtn = document.createElement("button");
        adBtn.type = "button";
        adBtn.className = "mini-btn ad-btn";
        adBtn.textContent = "📺 Free +1 (AD)";
        adBtn.addEventListener("click", () => {
          adBtn.disabled = true;
          showRewardedAd(
            () => {
              u.apply();
              sfx.coin();
              showToast(`${u.title} upgraded!`);
              renderCoinsAndBadges();
              renderUpgradesModal();
            },
            () => {
              adBtn.disabled = false;
            }
          );
        });
        btns.appendChild(adBtn);
      }

      list.appendChild(row);
    });
  }

  function renderStagesModal() {
    const grid = document.getElementById("stages-grid");
    grid.innerHTML = "";
    for (let s = 1; s <= 25; s++) {
      const tile = document.createElement("button");
      tile.type = "button";
      const isLocked = s > maxUnlockedStage;
      const isCleared = s < maxUnlockedStage;
      const isCurrent = s === currentStage;
      const isBoss = s % 5 === 0;
      tile.className = `stage-tile${isLocked ? " locked" : ""}${isCleared ? " cleared" : ""}${isCurrent ? " current" : ""}`;
      tile.disabled = isLocked;
      tile.innerHTML = `
        <span class="stage-num">${isLocked ? "🔒" : s}</span>
        <span class="stage-sub">${isBoss ? "BOSS" : isCleared ? "✓" : "SIEGE"}</span>
      `;
      if (!isLocked) {
        tile.addEventListener("click", () => {
          document.getElementById("stages-modal").classList.add("hidden");
          startBattle(s);
        });
      }
      grid.appendChild(tile);
    }
  }

  document.getElementById("customize-btn").addEventListener("click", () => {
    sfx.click();
    renderCustomizeModal();
    document.getElementById("customize-modal").classList.remove("hidden");
  });
  document.getElementById("close-customize-btn").addEventListener("click", () => {
    sfx.click();
    document.getElementById("customize-modal").classList.add("hidden");
  });

  document.getElementById("upgrades-btn").addEventListener("click", () => {
    sfx.click();
    renderUpgradesModal();
    document.getElementById("upgrades-modal").classList.remove("hidden");
  });
  document.getElementById("close-upgrades-btn").addEventListener("click", () => {
    sfx.click();
    document.getElementById("upgrades-modal").classList.add("hidden");
  });

  document.getElementById("stages-btn").addEventListener("click", () => {
    sfx.click();
    renderStagesModal();
    document.getElementById("stages-modal").classList.remove("hidden");
  });
  document.getElementById("close-stages-btn").addEventListener("click", () => {
    sfx.click();
    document.getElementById("stages-modal").classList.add("hidden");
  });

  document.getElementById("home-ad-btn").addEventListener("click", () => {
    const btn = document.getElementById("home-ad-btn");
    btn.disabled = true;
    showRewardedAd(
      () => {
        saveCoins(totalCoins + 150);
        sfx.coin();
        showToast("+150 Coins added!");
      },
      () => {
        btn.disabled = false;
      }
    );
  });

  renderCoinsAndBadges();
  initMatch(currentStage, true);
  requestAnimationFrame(frameLoop);
})();
