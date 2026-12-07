(() => {
  "use strict";

  // =========================================================================
  // 1. TAPZONE ARCADE ECOSYSTEM & ADSGRAM AUDIT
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
  const DEFAULT_ADSGRAM_BLOCK_ID = "64076";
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

  // Next-Stage Ad Trigger: always advances safely in onComplete, onSkip, or onError/non-Telegram fallback
  async function showNextStageAd(onContinue) {
    hydrateTelegramHash();
    if (!isInsideTelegramEnv()) {
      onContinue();
      return;
    }
    const sdk = await waitForAdsgram(2000);
    if (!sdk) {
      onContinue();
      return;
    }
    try {
      const ctrl = adController || sdk.init({ blockId: String(ADSGRAM_BLOCK_ID) });
      adController = ctrl;
      await ctrl.show();
    } catch (err) {
      console.warn("[AdsGram Next-Stage Skip/Error]", ADSGRAM_BLOCK_ID, err);
    } finally {
      onContinue();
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
    const hash = (window.__tzAdsgram && window.__tzAdsgram.getFullHash()) || window.location.hash || sessionStorage.getItem("tz_full_tg_hash") || localStorage.getItem("tz_full_tg_hash") || sessionStorage.getItem("tz_tg_hash") || "";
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
      playTone(note, 0.24, "triangle", 0.054);
      if (bgmStep % 4 === 0) playTone(note * 0.5, 0.3, "sine", 0.062);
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
  // 3. GAME DATA: BIOMES, CUSTOMIZATION, UPGRADES, UNLIMITED STAGES, COINS
  // =========================================================================
  const BIOMES = [
    {
      name: "Emerald Meadow",
      skyTop: "#2563eb", skyBot: "#bae6fd",
      mountain: "#60a5fa", hill: "#22c55e", hillShade: "#16a34a",
      grass: "#84cc16", cliff: "#78716c", cliffShade: "#57534e",
      treeLight: "#4ade80", treeDark: "#15803d", sun: "#fef08a", stars: false
    },
    {
      name: "Golden Sunset",
      skyTop: "#7c2d12", skyBot: "#fdba74",
      mountain: "#c2410c", hill: "#ca8a04", hillShade: "#a16207",
      grass: "#eab308", cliff: "#78350f", cliffShade: "#451a03",
      treeLight: "#fb923c", treeDark: "#c2410c", sun: "#fde047", stars: false
    },
    {
      name: "Arctic Snow",
      skyTop: "#0284c7", skyBot: "#e0f2fe",
      mountain: "#7dd3fc", hill: "#bae6fd", hillShade: "#38bdf8",
      grass: "#f8fafc", cliff: "#64748b", cliffShade: "#334155",
      treeLight: "#67e8f9", treeDark: "#0e7490", sun: "#ffffff", stars: false
    },
    {
      name: "Volcanic Lava",
      skyTop: "#450a0a", skyBot: "#ef4444",
      mountain: "#7f1d1d", hill: "#3f3f46", hillShade: "#18181b",
      grass: "#f97316", cliff: "#27272a", cliffShade: "#09090b",
      treeLight: "#fb923c", treeDark: "#9a3412", sun: "#fca5a5", stars: false
    },
    {
      name: "Desert Canyon",
      skyTop: "#0ea5e9", skyBot: "#fef3c7",
      mountain: "#d97706", hill: "#f59e0b", hillShade: "#b45309",
      grass: "#fbbf24", cliff: "#b45309", cliffShade: "#78350f",
      treeLight: "#4ade80", treeDark: "#15803d", sun: "#fef9c3", stars: false
    },
    {
      name: "Starlit Night",
      skyTop: "#090d1e", skyBot: "#312e81",
      mountain: "#3730a3", hill: "#4c1d95", hillShade: "#2e1065",
      grass: "#a855f7", cliff: "#334155", cliffShade: "#0f172a",
      treeLight: "#34d399", treeDark: "#065f46", sun: "#e2e8f0", stars: true
    }
  ];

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
    { id: "emerald", name: "Emerald Forest", icon: "🌿", cost: 0, roof: "#22c55e", roofDark: "#15803d", banner: "#4ade80", trail: "#38bdf8", core: "#e0f2fe", desc: "Lush emerald shingles & bright cyan plasma trails." },
    { id: "crimson", name: "Crimson Siege", icon: "🔥", cost: 150, roof: "#ef4444", roofDark: "#b91c1c", banner: "#fb7185", trail: "#fb923c", core: "#fef08a", desc: "Scarlet battle banners & blazing ember trails." },
    { id: "cobalt", name: "Royal Cobalt", icon: "💠", cost: 220, roof: "#3b82f6", roofDark: "#1d4ed8", banner: "#60a5fa", trail: "#38bdf8", core: "#e0f2fe", desc: "Sapphire spires & electric sky-blue rockets." },
    { id: "gold", name: "Solar Gold", icon: "☀️", cost: 320, roof: "#f59e0b", roofDark: "#b45309", banner: "#fde047", trail: "#facc15", core: "#fef9c3", desc: "Sun-forged gold roofs & radiant solar beams." },
    { id: "violet", name: "Violet Dusk", icon: "🔮", cost: 420, roof: "#8b5cf6", roofDark: "#6d28d9", banner: "#c084fc", trail: "#e879f9", core: "#fae8ff", desc: "Amethyst turrets & arcane magenta plasma." },
    { id: "frost", name: "Arctic Frost", icon: "❄️", cost: 520, roof: "#06b6d4", roofDark: "#0e7490", banner: "#67e8f9", trail: "#bae6fd", core: "#ffffff", desc: "Glacier-blue shingles & crystalline ice rockets." }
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

  const MAX_UPGRADE_LV = 15;
  let armorLv = Math.min(MAX_UPGRADE_LV, Math.max(1, parseInt(localStorage.getItem("bb_armor_lv") || "1", 10) || 1));
  let salvoLv = Math.min(MAX_UPGRADE_LV, Math.max(1, parseInt(localStorage.getItem("bb_salvo_lv") || "1", 10) || 1));
  let powerLv = Math.min(MAX_UPGRADE_LV, Math.max(1, parseInt(localStorage.getItem("bb_power_lv") || "1", 10) || 1));

  // Unlimited stages: no 25-stage cap!
  let maxUnlockedStage = Math.max(1, parseInt(localStorage.getItem("bb_max_stage") || "1", 10) || 1);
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
    const biome = BIOMES[(currentStage - 1) % BIOMES.length];

    const loadoutEl = document.getElementById("home-loadout-label");
    if (loadoutEl) {
      loadoutEl.textContent = `${fortObj.name.split(" ").pop()} · ${crewObj.name} · ${themeObj.name.split(" ")[0]}`;
    }
    const homeStageEl = document.getElementById("home-stage-label");
    if (homeStageEl) homeStageEl.textContent = `Stage ${currentStage} · ${biome.name}`;
    document.getElementById("stage-badge").textContent = `STAGE ${currentStage}`;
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
  // 4. PROCEDURAL STAGE VARIATION, TERRAIN, GATES & CAMERA
  // =========================================================================
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const WORLD_W = 2400;
  const WORLD_H = 1100;
  const GRAVITY = 580;
  const FIXED_DT = 1 / 60;
  const INK = "#0f172a";

  const PLAYER_MIN_X = 180;
  const PLAYER_MAX_X = 560;
  const PLAYER_START_X = 340;
  const ENEMY_CASTLE_X = 2060;
  const CASTLE_GROUND_Y = 770;

  let currentBiome = BIOMES[0];
  let stageLayout = { leftCliffBoost: 110, rightCliffBoost: 110, chasmHalfW: 80 };

  function seededRand(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  // 3 Vertical Glowing Multiplier Gates (oscillate vertically per stage)
  const GATES = [
    { id: "x20", mult: 20, label: "x20", x: 1200, baseY: 255, y: 255, h: 128, oscSpeed: 0, oscAmp: 0, color: "#facc15", glow: "#fef08a", pulse: 0 },
    { id: "x10", mult: 10, label: "x10", x: 1200, baseY: 465, y: 465, h: 132, oscSpeed: 0, oscAmp: 0, color: "#38bdf8", glow: "#bae6fd", pulse: 1.5 },
    { id: "x50", mult: 50, label: "x50", x: 1200, baseY: 675, y: 675, h: 118, oscSpeed: 0, oscAmp: 0, color: "#4ade80", glow: "#bbf7d0", pulse: 3.1 }
  ];

  let deflectors = [];

  // Camera State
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
    const { leftCliffBoost, rightCliffBoost, chasmHalfW } = stageLayout;
    const chasmL = 1200 - chasmHalfW;
    const chasmR = 1200 + chasmHalfW;

    if (x < 680) return CASTLE_GROUND_Y + Math.sin(x * 0.008) * 8;
    if (x < 940) {
      const t = (x - 680) / 260;
      return CASTLE_GROUND_Y - Math.sin(t * Math.PI * 0.5) * leftCliffBoost;
    }
    if (x < chasmL) {
      const t = (x - 940) / Math.max(40, chasmL - 940);
      const peakY = CASTLE_GROUND_Y - leftCliffBoost;
      return peakY + t * t * (955 - peakY);
    }
    if (x <= chasmR) return 955 + Math.sin(x * 0.05) * 6;
    if (x < 1460) {
      const t = 1 - (x - chasmR) / Math.max(40, 1460 - chasmR);
      const peakY = CASTLE_GROUND_Y - rightCliffBoost;
      return peakY + t * t * (955 - peakY);
    }
    if (x < 1720) {
      const t = (x - 1460) / 260;
      return (CASTLE_GROUND_Y - rightCliffBoost) + Math.sin(t * Math.PI * 0.5) * rightCliffBoost;
    }
    return CASTLE_GROUND_Y + Math.sin(x * 0.008) * 8;
  }

  const CLOUDS = Array.from({ length: 8 }, (_, i) => ({
    x: 150 + i * 310,
    y: 90 + (i % 3) * 65,
    scale: 0.72 + (i % 4) * 0.2,
    speed: 8 + (i % 3) * 5
  }));

  const STARS = Array.from({ length: 42 }, (_, i) => ({
    x: ((i * 197) % 2300) + 50,
    y: ((i * 113) % 420) + 30,
    r: 1.5 + (i % 3) * 1.1
  }));

  const TREES = [
    { x: 105, s: 1.0 }, { x: 615, s: 1.05 },
    { x: 755, s: 0.95 }, { x: 845, s: 1.12 }, { x: 915, s: 0.88 },
    { x: 1495, s: 0.92 }, { x: 1575, s: 1.1 }, { x: 1655, s: 0.95 },
    { x: 1790, s: 1.05 }, { x: 2260, s: 1.05 }
  ];

  // =========================================================================
  // 5. 2D CARTOON TANK-TREAD CASTLES & JAGGED CRATER DESTRUCTION
  // =========================================================================
  function getThemePalette(themeId) {
    return COLOR_THEMES.find((t) => t.id === themeId) || COLOR_THEMES[0];
  }

  function createCastle(isPlayer, fortStyle, crewStyle, themeId, maxHp, turretCount = 2) {
    const offCanvas = document.createElement("canvas");
    offCanvas.width = 340;
    offCanvas.height = 350;
    const offCtx = offCanvas.getContext("2d");

    const castle = {
      isPlayer,
      fortStyle,
      crewStyle,
      themeId,
      turretCount,
      baseX: isPlayer ? PLAYER_START_X : ENEMY_CASTLE_X,
      x: isPlayer ? PLAYER_START_X : ENEMY_CASTLE_X,
      y: CASTLE_GROUND_Y,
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
    const slots = [
      { ox: -54 * dir, oy: -148, alive: true },
      { ox: 0, oy: -162, alive: true },
      { ox: 54 * dir, oy: -148, alive: true },
      { ox: -28 * dir, oy: -98, alive: true },
      { ox: 32 * dir, oy: -98, alive: true }
    ];
    if (castle.turretCount >= 4) {
      slots.push({ ox: -86 * dir, oy: -120, alive: true });
    }
    castle.gunners = slots;
  }

  function drawCartoonRoof(c, cx, topY, halfW, height, colorMain, colorDark) {
    c.fillStyle = colorMain;
    c.beginPath();
    c.moveTo(cx, topY);
    c.lineTo(cx + halfW, topY + height);
    c.lineTo(cx - halfW, topY + height);
    c.closePath();
    c.fill();

    // Cel-shaded right shadow half
    c.fillStyle = colorDark;
    c.beginPath();
    c.moveTo(cx, topY);
    c.lineTo(cx + halfW, topY + height);
    c.lineTo(cx, topY + height);
    c.closePath();
    c.fill();

    // Bold 2D cartoon ink outline
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.beginPath();
    c.moveTo(cx, topY);
    c.lineTo(cx + halfW, topY + height);
    c.lineTo(cx - halfW, topY + height);
    c.closePath();
    c.stroke();
  }

  function drawCartoonStone(c, x, y, w, h, baseColor, shadeColor) {
    c.fillStyle = baseColor;
    c.beginPath();
    c.roundRect(x, y, w, h, 8);
    c.fill();

    // Two-tone cel shade on right edge
    c.fillStyle = shadeColor;
    c.beginPath();
    c.roundRect(x + w * 0.65, y, w * 0.35, h, [0, 8, 8, 0]);
    c.fill();

    // Crisp dark ink outline
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.beginPath();
    c.roundRect(x, y, w, h, 8);
    c.stroke();

    // Bold cartoon brick accents
    c.strokeStyle = "rgba(15, 23, 42, 0.28)";
    c.lineWidth = 2;
    for (let ry = y + 22; ry < y + h - 10; ry += 22) {
      c.beginPath();
      c.moveTo(x + 8, ry);
      c.lineTo(x + w - 8, ry);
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

    let wallLight = "#cbd5e1";
    let wallDark = "#94a3b8";
    if (castle.fortStyle === "dreadnought") {
      wallLight = "#94a3b8";
      wallDark = "#475569";
    } else if (castle.fortStyle === "palace") {
      wallLight = "#fef3c7";
      wallDark = "#fcd34d";
    } else if (castle.fortStyle === "obsidian") {
      wallLight = "#52525b";
      wallDark = "#27272a";
    }

    // Central Keep
    drawCartoonStone(c, cx - 54, baseY - 196, 108, 196, wallLight, wallDark);

    if (castle.fortStyle === "palace") {
      c.fillStyle = pal.roof;
      c.beginPath();
      c.ellipse(cx, baseY - 216, 42, 34, 0, Math.PI, 0);
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = "#fde047";
      c.fillRect(cx - 3, baseY - 266, 6, 20);
      c.strokeRect(cx - 3, baseY - 266, 6, 20);
    } else if (castle.fortStyle === "dreadnought") {
      c.fillStyle = "#475569";
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.fillRect(cx - 34, baseY - 240, 18, 46);
      c.strokeRect(cx - 34, baseY - 240, 18, 46);
      c.fillRect(cx + 16, baseY - 240, 18, 46);
      c.strokeRect(cx + 16, baseY - 240, 18, 46);
      c.fillStyle = pal.roof;
      c.fillRect(cx - 36, baseY - 244, 22, 10);
      c.strokeRect(cx - 36, baseY - 244, 22, 10);
      c.fillRect(cx + 14, baseY - 244, 22, 10);
      c.strokeRect(cx + 14, baseY - 244, 22, 10);
    } else if (castle.fortStyle === "obsidian") {
      c.fillStyle = "#27272a";
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(cx - 46, baseY - 196);
      c.lineTo(cx - 24, baseY - 262);
      c.lineTo(cx - 6, baseY - 196);
      c.moveTo(cx + 6, baseY - 196);
      c.lineTo(cx + 24, baseY - 262);
      c.lineTo(cx + 46, baseY - 196);
      c.fill();
      c.stroke();
    } else {
      drawCartoonRoof(c, cx, baseY - 252, 48, 56, pal.roof, pal.roofDark);
    }

    // Twin Flanking Turrets
    drawCartoonStone(c, cx - 102, baseY - 166, 56, 166, wallLight, wallDark);
    drawCartoonStone(c, cx + 46, baseY - 166, 56, 166, wallLight, wallDark);

    // Extra outer turret on high-stage Enemy Castles (turretCount >= 3)
    if (castle.turretCount >= 3) {
      drawCartoonStone(c, cx - 126, baseY - 134, 34, 134, wallLight, wallDark);
      drawCartoonRoof(c, cx - 109, baseY - 174, 24, 40, pal.roof, pal.roofDark);
    }

    if (castle.fortStyle === "dreadnought") {
      c.fillStyle = pal.roofDark;
      c.strokeStyle = INK;
      c.lineWidth = 3;
      c.fillRect(cx - 106, baseY - 180, 64, 16);
      c.strokeRect(cx - 106, baseY - 180, 64, 16);
      c.fillRect(cx + 42, baseY - 180, 64, 16);
      c.strokeRect(cx + 42, baseY - 180, 64, 16);
    } else {
      drawCartoonRoof(c, cx - 74, baseY - 224, 38, 58, pal.roof, pal.roofDark);
      drawCartoonRoof(c, cx + 74, baseY - 224, 38, 58, pal.roof, pal.roofDark);
    }

    // Lower Front Bastion Hull
    drawCartoonStone(c, cx - 112, baseY - 82, 224, 82, wallLight, wallDark);

    // Battlements
    c.fillStyle = wallLight;
    c.strokeStyle = INK;
    c.lineWidth = 2.5;
    for (let bx = cx - 104; bx <= cx + 88; bx += 26) {
      c.fillRect(bx, baseY - 94, 16, 14);
      c.strokeRect(bx, baseY - 94, 16, 14);
    }

    // Arched Timber Door
    c.fillStyle = "#92400e";
    c.beginPath();
    c.moveTo(cx - 26, baseY);
    c.lineTo(cx - 26, baseY - 46);
    c.arc(cx, baseY - 46, 26, Math.PI, 0);
    c.lineTo(cx + 26, baseY);
    c.closePath();
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = INK;
    c.stroke();

    // Window Embrasures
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
      c.lineWidth = 2;
      c.stroke();
    });

    // Armored Chassis Trim above tank treads
    c.fillStyle = "#334155";
    c.beginPath();
    c.roundRect(cx - 118, baseY - 12, 236, 16, 6);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 3;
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
    c.strokeStyle = INK;
    c.lineWidth = 10;
    c.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
    c.closePath();
    c.stroke();

    c.strokeStyle = "#f97316";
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

    ctx2d.fillStyle = "rgba(15, 23, 42, 0.35)";
    ctx2d.beginPath();
    ctx2d.ellipse(0, 6, 128, 11, 0, 0, Math.PI * 2);
    ctx2d.fill();

    ctx2d.fillStyle = "#1e293b";
    ctx2d.beginPath();
    ctx2d.roundRect(x, y, treadW, treadH, 19);
    ctx2d.fill();
    ctx2d.lineWidth = 3.5;
    ctx2d.strokeStyle = INK;
    ctx2d.stroke();

    ctx2d.fillStyle = "#334155";
    ctx2d.beginPath();
    ctx2d.roundRect(x + 8, y + 6, treadW - 16, treadH - 12, 13);
    ctx2d.fill();

    for (let i = 0; i < 6; i++) {
      const wx = x + 24 + i * 39.5;
      const wy = y + treadH / 2;
      ctx2d.save();
      ctx2d.translate(wx, wy);
      ctx2d.rotate(castle.wheelAngle);
      ctx2d.fillStyle = "#94a3b8";
      ctx2d.beginPath();
      ctx2d.arc(0, 0, 11, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.strokeStyle = INK;
      ctx2d.lineWidth = 2.5;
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

    let coat = "#0ea5e9";
    let helm = "#38bdf8";
    if (crewStyle === "raiders") {
      coat = "#ef4444";
      helm = "#ffffff";
    } else if (crewStyle === "cyber") {
      coat = "#64748b";
      helm = "#cbd5e1";
    } else if (crewStyle === "grenadiers") {
      coat = "#dc2626";
      helm = "#18181b";
    }

    ctx2d.fillStyle = coat;
    ctx2d.strokeStyle = INK;
    ctx2d.lineWidth = 2.5;
    ctx2d.beginPath();
    ctx2d.roundRect(-8, -8, 16, 16, 4);
    ctx2d.fill();
    ctx2d.stroke();

    ctx2d.fillStyle = crewStyle === "raiders" ? "#ffffff" : "#fed7aa";
    ctx2d.beginPath();
    ctx2d.arc(0, -14, 7, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.stroke();

    ctx2d.fillStyle = helm;
    if (crewStyle === "grenadiers") {
      ctx2d.fillRect(-6, -27, 12, 11);
      ctx2d.strokeRect(-6, -27, 12, 11);
      ctx2d.fillStyle = "#facc15";
      ctx2d.fillRect(-6, -18, 12, 2);
    } else if (crewStyle === "cyber") {
      ctx2d.beginPath();
      ctx2d.arc(0, -15, 7.5, Math.PI, 0);
      ctx2d.fill();
      ctx2d.stroke();
      ctx2d.fillStyle = "#22d3ee";
      ctx2d.fillRect(facingDir > 0 ? 0 : -6, -16, 6, 3);
    } else if (crewStyle === "raiders") {
      ctx2d.fillStyle = INK;
      ctx2d.fillRect(facingDir > 0 ? 1 : -4, -15, 2.5, 2.5);
    } else {
      ctx2d.beginPath();
      ctx2d.arc(0, -16, 7.5, Math.PI, 0);
      ctx2d.fill();
      ctx2d.stroke();
      ctx2d.fillStyle = "#fde047";
      ctx2d.fillRect(facingDir > 0 ? 1 : -6, -16, 5, 3);
    }

    ctx2d.save();
    ctx2d.translate(0, -4);
    ctx2d.rotate(aimAngle);
    ctx2d.fillStyle = "#475569";
    ctx2d.strokeStyle = INK;
    ctx2d.lineWidth = 2;
    ctx2d.fillRect(-8, -3.5, 22, 7);
    ctx2d.strokeRect(-8, -3.5, 22, 7);
    ctx2d.fillStyle = "#facc15";
    ctx2d.fillRect(11, -4, 4, 8);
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
    ctx2d.strokeStyle = INK;
    ctx2d.lineWidth = 3.5;
    ctx2d.beginPath();
    ctx2d.moveTo(flagX, -250);
    ctx2d.lineTo(flagX, -285);
    ctx2d.stroke();

    ctx2d.fillStyle = pal.banner;
    ctx2d.strokeStyle = INK;
    ctx2d.lineWidth = 2.5;
    ctx2d.beginPath();
    ctx2d.moveTo(flagX, -284);
    ctx2d.quadraticCurveTo(flagX + (castle.isPlayer ? 18 : -18), -280 + wave, flagX + (castle.isPlayer ? 32 : -32), -274 - wave * 0.5);
    ctx2d.lineTo(flagX, -264);
    ctx2d.closePath();
    ctx2d.fill();
    ctx2d.stroke();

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
      ctx2d.fillStyle = `rgba(255, 255, 255, ${castle.hitFlash * 0.4})`;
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
        size: (big ? 6 : 4) + Math.random() * (big ? 9 : 5),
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

  // Exact physics prediction matching FIXED_DT = 1/60 rocket integration
  function predictTrajectory(ox, oy, vx0, vy0) {
    let px = ox;
    let py = oy;
    let vx = vx0;
    let vy = vy0;
    const points = [];
    let impact = null;

    for (let step = 1; step <= 260; step++) {
      vy += GRAVITY * FIXED_DT;
      px += vx * FIXED_DT;
      py += vy * FIXED_DT;

      if (step % 4 === 0) points.push({ x: px, y: py });

      // Check deflector collision
      let hitDeflector = false;
      for (const d of deflectors) {
        if (Math.abs(px - d.x) < 12 && Math.abs(py - d.y) <= d.h * 0.55) {
          impact = { x: px, y: py, kind: "shield" };
          hitDeflector = true;
          break;
        }
      }
      if (hitDeflector) break;

      // Check Enemy Castle collision
      if (
        enemyCastle &&
        !enemyCastle.collapsing &&
        Math.abs(px - enemyCastle.x) < 118 &&
        py >= enemyCastle.y - 235 &&
        py <= enemyCastle.y + 10
      ) {
        impact = { x: px, y: py, kind: "castle" };
        break;
      }

      // Check Terrain collision
      if (py >= terrainHeightAt(px)) {
        impact = { x: px, y: terrainHeightAt(px), kind: "ground" };
        break;
      }

      if (px > WORLD_W + 100 || py > WORLD_H + 100) break;
    }

    return { points, impact };
  }

  // =========================================================================
  // 7. BATTLE, MANUAL DRIVE CONTROLS & UNLIMITED PROCEDURAL STAGES
  // =========================================================================
  let gameState = "HOME"; // "HOME" | "BATTLE" | "RESULT"
  let battlePhase = "aim"; // "aim" | "flight" | "impact_wait" | "enemy_turn" | "collapse"
  let phaseTimer = 0;

  let playerCastle = null;
  let enemyCastle = null;

  let driveLeftHeld = false;
  let driveRightHeld = false;

  let isDragging = false;
  let dragStart = { x: 0, y: 0 };
  let dragCurrent = { x: 0, y: 0 };
  let aimVx = 760;
  let aimVy = -530;
  let enemyVolleyTimer = 0;
  let physicsAccum = 0;

  function getStageConfig(stageNum) {
    const biome = BIOMES[(stageNum - 1) % BIOMES.length];
    const fort = FORT_STYLES[(stageNum - 1) % FORT_STYLES.length].id;
    const crew = CREW_STYLES[(stageNum - 1) % CREW_STYLES.length].id;
    const theme = COLOR_THEMES[stageNum % COLOR_THEMES.length].id;
    const isBoss = stageNum % 5 === 0;
    const turretCount = stageNum >= 12 ? 4 : stageNum >= 5 ? 3 : 2;

    const enemyHp = Math.round(350 + stageNum * 120 + (isBoss ? 240 : 0));
    const burstCount = Math.min(9, 2 + Math.floor(stageNum / 3));
    const enemyDmg = Math.round(15 + stageNum * 3.5);

    const leftCliffBoost = 85 + Math.round(seededRand(stageNum * 3 + 1) * 75);
    const rightCliffBoost = 85 + Math.round(seededRand(stageNum * 3 + 2) * 75);
    const chasmHalfW = 62 + Math.round(seededRand(stageNum * 3 + 3) * 48);

    const gateOscSpeed = stageNum < 2 ? 0 : Math.min(2.6, 0.55 + stageNum * 0.08);
    const gateOscAmp = stageNum < 2 ? 0 : Math.min(44, 16 + stageNum * 1.4);

    // Sliding steel deflector shields starting from Stage 4+
    const shieldCount = stageNum < 4 ? 0 : stageNum < 9 ? 1 : stageNum < 16 ? 2 : 3;
    const shieldSpeed = 1.2 + stageNum * 0.08;
    const shieldHeight = Math.min(78, 44 + stageNum * 1.3);

    return {
      biome, fort, crew, theme, isBoss, turretCount,
      enemyHp, burstCount, enemyDmg,
      leftCliffBoost, rightCliffBoost, chasmHalfW,
      gateOscSpeed, gateOscAmp,
      shieldCount, shieldSpeed, shieldHeight
    };
  }

  function buildStageDeflectors(cfg) {
    const list = [];
    for (let i = 0; i < cfg.shieldCount; i++) {
      const minY = 220;
      const maxY = 565;
      list.push({
        x: 1125 + (i % 2) * 18,
        minY,
        maxY,
        y: (minY + maxY) * 0.5,
        h: cfg.shieldHeight,
        speed: cfg.shieldSpeed + i * 0.28,
        phase: i * 2.1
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
    currentBiome = cfg.biome;
    stageLayout = {
      leftCliffBoost: cfg.leftCliffBoost,
      rightCliffBoost: cfg.rightCliffBoost,
      chasmHalfW: cfg.chasmHalfW
    };

    GATES.forEach((g, idx) => {
      g.oscSpeed = cfg.gateOscSpeed * (idx % 2 === 0 ? 1 : -1.15);
      g.oscAmp = cfg.gateOscAmp;
      g.y = g.baseY;
    });

    rockets = [];
    particles = [];
    ragdolls = [];
    floatTexts = [];
    isDragging = false;
    deflectors = isHomePreview ? [] : buildStageDeflectors(cfg);

    playerCastle = createCastle(true, equippedFort, equippedCrew, equippedTheme, getPlayerMaxHp(), 2);
    enemyCastle = createCastle(false, cfg.fort, cfg.crew, cfg.theme, cfg.enemyHp, cfg.turretCount);

    document.getElementById("enemy-name-label").textContent = cfg.isBoss
      ? `BOSS BASTION (STG ${stageNum})`
      : `ENEMY BASTION (STG ${stageNum})`;

    battlePhase = "aim";
    phaseTimer = 0;
    enemyVolleyTimer = isHomePreview ? 1.0 : 0;

    if (isHomePreview) {
      camX = camTargetX = 1200;
      camY = camTargetY = 540;
      camZoom = camTargetZoom = 0.68;
    } else {
      camTargetX = playerCastle.x + 140;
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
    document.getElementById("drive-controls").classList.remove("hidden");
    document.getElementById("home-btn").classList.remove("hidden");
    renderCoinsAndBadges();
    initMatch(currentStage, false);
    sfx.click();
  }

  function returnHome() {
    gameState = "HOME";
    driveLeftHeld = false;
    driveRightHeld = false;
    document.getElementById("battle-hud").classList.add("hidden");
    document.getElementById("drive-controls").classList.add("hidden");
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

  // Manual Drive Buttons & Keyboard Bindings
  const leftBtn = document.getElementById("drive-left-btn");
  const rightBtn = document.getElementById("drive-right-btn");

  function bindDriveHold(btn, setFn) {
    const start = (e) => {
      e.preventDefault();
      e.stopPropagation();
      setFn(true);
      btn.classList.add("active");
    };
    const end = (e) => {
      if (e) e.stopPropagation();
      setFn(false);
      btn.classList.remove("active");
    };
    btn.addEventListener("pointerdown", start);
    btn.addEventListener("pointerup", end);
    btn.addEventListener("pointercancel", end);
    btn.addEventListener("pointerleave", end);
  }

  bindDriveHold(leftBtn, (v) => { driveLeftHeld = v; });
  bindDriveHold(rightBtn, (v) => { driveRightHeld = v; });

  window.addEventListener("keydown", (e) => {
    if (gameState !== "BATTLE") return;
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      driveLeftHeld = true;
      leftBtn.classList.add("active");
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      driveRightHeld = true;
      rightBtn.classList.add("active");
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      driveLeftHeld = false;
      leftBtn.classList.remove("active");
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      driveRightHeld = false;
      rightBtn.classList.remove("active");
    }
  });

  // =========================================================================
  // 8. POINTER AIMING & PIXEL-ACCURATE LAUNCH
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
      const spread = (i - (count - 1) / 2) * 0.04;
      const spd = Math.hypot(aimVx, aimVy);
      const ang = Math.atan2(aimVy, aimVx) + spread;
      spawnRocket(
        originX,
        originY,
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
    const targetX = playerCastle ? playerCastle.x : PLAYER_START_X;

    for (let i = 0; i < cfg.burstCount; i++) {
      const g = shooters[i % shooters.length];
      const ox = enemyCastle.x + g.ox - 16;
      const oy = enemyCastle.y + g.oy;
      const targetGate = GATES[i % GATES.length];
      const dx = targetX - ox;
      const arcTime = 2.0 + (Math.random() - 0.5) * 0.28;
      const vx = dx / arcTime + (Math.random() - 0.5) * 35;
      const vy = (CASTLE_GROUND_Y - 110 - oy - 0.5 * GRAVITY * arcTime * arcTime) / arcTime;

      const gateAdjust = (targetGate.y - 470) * 0.08;
      spawnRocket(ox, oy, vx, vy + gateAdjust, false, enemyCastle.themeId, cfg.enemyDmg, false);
    }

    enemyCastle.recoil = 10;
    sfx.launch();
  }

  // =========================================================================
  // 9. VICTORY / DEFEAT & NEXT-STAGE AD TRIGGER
  // =========================================================================
  let lastWinReward = 0;
  let doubledAlready = false;

  function triggerBattleResult(didWin) {
    gameState = "RESULT";
    driveLeftHeld = false;
    driveRightHeld = false;
    document.getElementById("drive-controls").classList.add("hidden");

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
      lastWinReward = 80 + currentStage * 24 + stars * 20;
      saveCoins(totalCoins + lastWinReward);

      if (currentStage >= maxUnlockedStage) {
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
      primaryBtn.disabled = false;
      primaryBtn.textContent = `NEXT STAGE (${currentStage + 1}) ➔`;
      primaryBtn.onclick = () => {
        primaryBtn.disabled = true;
        showNextStageAd(() => {
          primaryBtn.disabled = false;
          startBattle(currentStage + 1);
        });
      };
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
      primaryBtn.disabled = false;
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
  // 10. SIMULATION UPDATE LOOP (MANUAL DRIVE + FIXED-STEP ROCKETS + CAMERA)
  // =========================================================================
  let lastTime = performance.now();
  let worldTime = 0;

  function updateCastleMotion(castle, dt) {
    if (!castle) return;
    if (castle.isPlayer) {
      // Manual Left/Right controls ONLY (no auto-patrol!)
      if (gameState === "BATTLE" && !castle.collapsing) {
        const moveDir = (driveRightHeld ? 1 : 0) - (driveLeftHeld ? 1 : 0);
        if (moveDir !== 0) {
          const prevX = castle.x;
          castle.x = Math.max(PLAYER_MIN_X, Math.min(PLAYER_MAX_X, castle.x + moveDir * 175 * dt));
          castle.wheelAngle += (castle.x - prevX) * 0.14;
        }
      }
    } else {
      // Enemy castle gently patrols on right hill
      castle.patrolPhase += dt * 1.1;
      const prevX = castle.x;
      castle.x = castle.baseX + Math.sin(castle.patrolPhase) * 18;
      castle.wheelAngle += (castle.x - prevX) * 0.12;
    }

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

  function stepRocketsFixed(stepDt) {
    const MAX_PLAYER_ROCKETS = 100;
    const nextRockets = [];

    for (let i = 0; i < rockets.length; i++) {
      const r = rockets[i];
      r.age += stepDt;
      const prevX = r.x;
      r.vy += GRAVITY * stepDt;
      r.x += r.vx * stepDt;
      r.y += r.vy * stepDt;

      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 10) r.trail.shift();

      // Sliding steel deflector shields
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

      // Multiplier gates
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

      // Castle Hit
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
        spawnExplosion(r.x, r.y, currentBiome.grass, 8, false);
      }

      if (!hit && r.x > -150 && r.x < WORLD_W + 150 && r.y < WORLD_H + 150) {
        nextRockets.push(r);
      }
    }
    rockets = nextRockets;
  }

  function stepSimulation(dt) {
    worldTime += dt;

    CLOUDS.forEach((c) => {
      c.x += c.speed * dt;
      if (c.x > WORLD_W + 200) c.x = -200;
    });

    GATES.forEach((g) => {
      g.pulse += dt * 3;
      if (g.oscSpeed !== 0) {
        g.y = g.baseY + Math.sin(worldTime * g.oscSpeed) * g.oscAmp;
      }
    });

    deflectors.forEach((d) => {
      const t = 0.5 - 0.5 * Math.cos(worldTime * d.speed + d.phase);
      d.y = d.minY + t * (d.maxY - d.minY);
    });

    updateCastleMotion(playerCastle, dt);
    updateCastleMotion(enemyCastle, dt);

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

    // Fixed-timestep rocket simulation for exact trajectory preview parity
    physicsAccum += dt;
    while (physicsAccum >= FIXED_DT) {
      stepRocketsFixed(FIXED_DT);
      physicsAccum -= FIXED_DT;
    }

    let anyPlayerRocket = false;
    let anyEnemyRocket = false;
    let leadPlayerRocket = null;
    let leadEnemyRocket = null;
    for (const r of rockets) {
      if (r.isPlayer) {
        anyPlayerRocket = true;
        if (!leadPlayerRocket || r.x > leadPlayerRocket.x) leadPlayerRocket = r;
      } else {
        anyEnemyRocket = true;
        if (!leadEnemyRocket || r.x < leadEnemyRocket.x) leadEnemyRocket = r;
      }
    }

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
        // Stabilize camera during active drag-aiming so finger/mouse never causes jitter
        if (!isDragging && playerCastle) {
          camTargetX = playerCastle.x + 130;
          camTargetY = CASTLE_GROUND_Y - 125;
          camTargetZoom = 1.25;
        }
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
          if (leadEnemyRocket.x < 720 && playerCastle) {
            camTargetX = playerCastle.x + 120;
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

    if (!(gameState === "BATTLE" && battlePhase === "aim" && isDragging)) {
      const camLerp = 1 - Math.exp(-4.2 * dt);
      camX += (camTargetX - camX) * camLerp;
      camY += (camTargetY - camY) * camLerp;
      camZoom += (camTargetZoom - camZoom) * camLerp;
    }
    camShake = Math.max(0, camShake - 28 * dt);
  }

  // =========================================================================
  // 11. RENDERING (2D CARTOON OUTLINES, CEL-SHADING, AIM CROSSHAIR)
  // =========================================================================
  function renderScene() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    // Sky gradient by biome
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, currentBiome.skyTop);
    sky.addColorStop(1, currentBiome.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Sun / Moon with crisp cartoon outline
    ctx.save();
    ctx.fillStyle = currentBiome.sun;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.16, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    const shakeX = camShake > 0 ? (Math.random() - 0.5) * camShake : 0;
    const shakeY = camShake > 0 ? (Math.random() - 0.5) * camShake : 0;
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    ctx.scale(camZoom, camZoom);
    ctx.translate(-camX, -camY);

    // Starlight for Starlit Night biome
    if (currentBiome.stars) {
      ctx.fillStyle = "#ffffff";
      STARS.forEach((st) => {
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // Distant Cartoon Mountain Range
    ctx.fillStyle = currentBiome.mountain;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-400, WORLD_H);
    ctx.lineTo(-400, 620);
    for (let mx = -200; mx <= WORLD_W + 400; mx += 260) {
      ctx.lineTo(mx, 340 + Math.sin(mx * 0.005) * 110);
    }
    ctx.lineTo(WORLD_W + 400, WORLD_H);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fluffy Cartoon Clouds with crisp ink outlines
    CLOUDS.forEach((c) => {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale, c.scale);
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-28, 6, 22, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(0, -10, 30, Math.PI, 0);
      ctx.arc(32, -4, 24, Math.PI * 1.3, Math.PI * 0.3);
      ctx.lineTo(-28, 28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Midground Cartoon Rolling Hills
    ctx.fillStyle = currentBiome.hill;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-400, WORLD_H);
    for (let hx = -400; hx <= WORLD_W + 400; hx += 60) {
      ctx.lineTo(hx, 690 + Math.sin(hx * 0.004 + 1) * 70);
    }
    ctx.lineTo(WORLD_W + 400, WORLD_H);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Foreground Twin Cliffs & Chasm
    ctx.fillStyle = currentBiome.cliff;
    ctx.beginPath();
    ctx.moveTo(-400, WORLD_H + 300);
    for (let tx = -400; tx <= WORLD_W + 400; tx += 24) {
      ctx.lineTo(tx, terrainHeightAt(tx));
    }
    ctx.lineTo(WORLD_W + 400, WORLD_H + 300);
    ctx.closePath();
    ctx.fill();

    // Thick Cartoon Grass Cap + Dark Ink Outline
    ctx.strokeStyle = currentBiome.grass;
    ctx.lineWidth = 14;
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (let tx = -200; tx <= WORLD_W + 200; tx += 24) {
      const ty = terrainHeightAt(tx);
      if (tx === -200) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.stroke();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let tx = -200; tx <= WORLD_W + 200; tx += 24) {
      const ty = terrainHeightAt(tx) - 7;
      if (tx === -200) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.stroke();

    // Cartoon Trees with Two-Tone Cel Shading & Ink Outlines
    TREES.forEach((tr) => {
      const ty = terrainHeightAt(tr.x) - 5;
      ctx.save();
      ctx.translate(tr.x, ty);
      ctx.scale(tr.s, tr.s);
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;

      ctx.fillStyle = "#92400e";
      ctx.fillRect(-6, -26, 12, 28);
      ctx.strokeRect(-6, -26, 12, 28);

      ctx.fillStyle = currentBiome.treeDark;
      ctx.beginPath();
      ctx.moveTo(0, -86);
      ctx.lineTo(26, -24);
      ctx.lineTo(-26, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = currentBiome.treeLight;
      ctx.beginPath();
      ctx.moveTo(0, -100);
      ctx.lineTo(20, -48);
      ctx.lineTo(-20, -48);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Multiplier Gates (2D Cartoon Outlined Beams & Badges)
    GATES.forEach((g) => {
      const topY = g.y - g.h / 2;
      const botY = g.y + g.h / 2;

      ctx.save();
      ctx.fillStyle = g.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.78 + Math.sin(g.pulse) * 0.15;
      ctx.beginPath();
      ctx.roundRect(g.x - 8, topY, 16, g.h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 1;

      [topY, botY].forEach((py) => {
        ctx.fillStyle = "#334155";
        ctx.beginPath();
        ctx.arc(g.x, py, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.stroke();
      });

      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.roundRect(g.x - 30, g.y - 17, 60, 34, 11);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = INK;
      ctx.font = "900 17px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(g.label, g.x, g.y + 1);
      ctx.restore();
    });

    // Sliding Steel Deflector Shields
    deflectors.forEach((d) => {
      ctx.save();
      ctx.fillStyle = "#94a3b8";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(d.x - 8, d.y - d.h / 2, 16, d.h, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(d.x - 3, d.y - d.h * 0.35, 6, d.h * 0.7);
      ctx.restore();
    });

    // Castles
    const aimAng = Math.atan2(aimVy, aimVx);
    if (playerCastle) drawCastle(ctx, playerCastle, worldTime, aimAng);
    if (enemyCastle) drawCastle(ctx, enemyCastle, worldTime, -0.55);

    // Pixel-Accurate Dotted Aim Preview + Pulsing 2D Target Crosshair (⊕)
    if (gameState === "BATTLE" && battlePhase === "aim" && playerCastle) {
      const ox = playerCastle.x + 56;
      const oy = playerCastle.y - 135;
      const pal = getThemePalette(equippedTheme);
      const pred = predictTrajectory(ox, oy, aimVx, aimVy);

      ctx.save();
      pred.points.forEach((pt, idx) => {
        const alpha = Math.max(0.25, 1 - idx / (pred.points.length + 4));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pal.core;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isDragging ? 5.5 : 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      if (pred.impact) {
        const pulseR = 16 + Math.sin(worldTime * 8) * 3;
        const ix = pred.impact.x;
        const iy = pred.impact.y;
        const chColor = pred.impact.kind === "castle" ? "#ef4444" : pred.impact.kind === "shield" ? "#f43f5e" : "#fde047";

        ctx.globalAlpha = 1;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(ix, iy, pulseR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = chColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(ix, iy, pulseR, 0, Math.PI * 2);
        ctx.moveTo(ix - pulseR - 6, iy);
        ctx.lineTo(ix + pulseR + 6, iy);
        ctx.moveTo(ix, iy - pulseR - 6);
        ctx.lineTo(ix, iy + pulseR + 6);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Rockets & Cartoon Outlined Trails
    rockets.forEach((r) => {
      if (r.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = r.trailColor;
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.globalAlpha = 0.72;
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
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-10, -4.5, 19, 9, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = r.coreColor;
      ctx.beginPath();
      ctx.arc(6, 0, 3.2, 0, Math.PI * 2);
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

    // Cartoon Particles with Ink Rim
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Floating Multiplier Texts
    floatTexts.forEach((ft) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.font = "900 26px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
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
  // 12. MODALS: CUSTOMIZE ARMORY, UPGRADES, UNLIMITED STAGES & HOME AD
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
          <span class="upg-lv">${isMax ? `MAX LV ${MAX_UPGRADE_LV}` : `LV ${u.lv} / ${MAX_UPGRADE_LV}`}</span>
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
        adBtn.textContent = "📺 Free Upgrade";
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
    const displayLimit = Math.max(25, maxUnlockedStage + 5);
    for (let s = 1; s <= displayLimit; s++) {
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
        <span class="stage-sub">${isBoss ? "BOSS" : isCleared ? "✓" : BIOMES[(s - 1) % BIOMES.length].name.split(" ")[0].toUpperCase()}</span>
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
