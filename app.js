import {rankSearch, telegramQuery, flipLayout} from "./search.js?v=36";
import {createAppearance} from "./appearance.js?v=36";
import {API_BASE, PLAYER_USER_ID, checkPlayerAccess, fetchPlayerAudio, playerHeaders} from "./player-access.js?v=36";
import {appendWaveBatch, discoveryContext, waveProgress, waveRecentKey, WAVE_MIN_TRACKS, WAVE_BATCH_SIZE, buildPersonalizedBatch, recordWaveCompletion, replaceWaveTail, shuffleUpcoming as shuffleQueue} from "./wave-engine.js?v=36";
import {makeVisualizer} from "./visualizer.js?v=36";
import {mergeLibrary, decodeHandoff, createLibraryStore} from "./library-storage.js?v=36";

const el = id => document.getElementById(id);
const tg = window.Telegram?.WebApp;
const uid = tg?.initDataUnsafe?.user?.id || PLAYER_USER_ID || 0;
const haptic = (style = "light") => { try { tg?.HapticFeedback?.impactOccurred?.(style); } catch (_) {} };
const USE_BOT_API = document.documentElement.dataset.botApi === "true" || Boolean(API_BASE);
const audio = el("audio");
const auraCanvas = el("aura-canvas");
const auraWrapper = el("aura-wrapper");
const visualizer = makeVisualizer(auraCanvas);
const appearance = createAppearance(visualizer);

const getAssetUrl = path => path.endsWith(".mp3") && API_BASE
  ? API_BASE + "/api/assets/" + path.split("/").pop() : new URL(path, import.meta.url).href;
let accessGranted = false;
let accessChecking = null;
async function validateAccess() {
  if (accessChecking) return accessChecking;
  accessChecking = (async () => {
    const result = await checkPlayerAccess();
    accessGranted = result.allowed;
    document.body.classList.toggle("access-locked", !accessGranted);
    document.querySelector("main").inert = !accessGranted;
    el("access-gate").hidden = accessGranted;
    el("access-buy").hidden = result.reason !== "vip";
    el("access-retry").hidden = accessGranted;
    el("access-message").textContent = result.reason === "vip"
      ? "Плеер, личная коллекция и персональная Волна доступны с VIP. Открой свой музыкальный мир."
      : result.reason === "telegram" || result.reason === "expired" ? "Откройте новую ссылку через /wave в нашем боте — пропуск отсутствует или истёк."
      : "Сейчас не удалось проверить доступ. Повторите попытку немного позже.";
    if (!accessGranted) {
      ++currentSessionId;
      ++revision;
      stopCurrentAudio(false);
      audioBufferCache.clear();
      document.body.classList.remove("playing");
      updatePlayIcon(false);
      visualizer.setPlaying(false);
    }
    return accessGranted;
  })();
  try { return await accessChecking; } finally { accessChecking = null; }
}
el("access-retry").onclick = async () => {
  const button = el("access-retry");
  if (button.disabled) return;
  button.disabled = true;
  button.textContent = "Проверяю…";
  el("access-message").textContent = "Проверяем ваш доступ на сервере…";
  try { await init(); }
  catch (_) { el("access-message").textContent = "Не удалось проверить доступ. Попробуйте ещё раз."; }
  finally {
    button.disabled = false;
    button.textContent = "Проверить доступ";
  }
};
setInterval(() => { if (accessGranted) validateAccess().catch(showError); }, 30000);
window.addEventListener("focus", () => { if (accessGranted) validateAccess().catch(showError); });

const DEFAULT_COVER = getAssetUrl("assets/default-cover.png");
const SEARCH_RELEASES = [{
  id: "type-0-park-music",
  artist: "type_0",
  title: "park music =)))))",
  duration_sec: 135,
  aliases: ["onda andar", "онда андар", "онда андер", "типа 0", "тип 0"],
  audio_url: getAssetUrl("assets/track_type_0_park_music.mp3"),
}];

// Каталог популярных треков: реальное аудио 1-к-1 с точной реальной длительностью
const SEED_CATALOG = [
  {
    id: 101,
    artist: "fem.love",
    title: "1000-7",
    aliases: ["1000 7", "1000-7", "семь", "тысяча", "fem love", "фем лав", "дед инсайд", "dead inside", "гуль", "zxcursed"],
    duration_sec: 117,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_femlove_1000_7.mp3")
  },
  {
    id: 102,
    artist: "Shadowraze",
    title: "showdown",
    aliases: ["shadowraze", "showdown", "шадоурейз", "шоудаун", "шадоурейс", "дота", "dota", "рейз"],
    duration_sec: 120,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_shadowraze_showdown.mp3")
  },
  {
    id: 103,
    artist: "Miyagi & Andy Panda",
    title: "Minor",
    aliases: ["miyagi", "andy panda", "minor", "мияги", "энди панда", "минор", "hajime"],
    duration_sec: 182,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_miyagi_minor.mp3")
  },
  {
    id: 104,
    artist: "MACAN",
    title: "Юг",
    aliases: ["macan", "юг", "макан", "yug", "на юг"],
    duration_sec: 178,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_macan_yug.mp3")
  },
  {
    id: 105,
    artist: "Linkin Park",
    title: "Numb",
    aliases: ["linkin park", "numb", "линкин парк", "намб", "честер", "chester", "рок", "rock"],
    duration_sec: 188,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_linkinpark_numb.mp3")
  },
  {
    id: 106,
    artist: "Big Baby Tape & Kizaru",
    title: "99 Problems",
    aliases: ["big baby tape", "kizaru", "99 problems", "тэйп", "кизару", "99 проблем", "бандана", "bandana"],
    duration_sec: 159,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_tape_kizaru_99problems.mp3")
  },
  {
    id: 107,
    artist: "Macan",
    title: "ASPHALT 8",
    aliases: ["macan", "asphalt 8", "асфальт 8", "асфальт", "макан"],
    duration_sec: 125,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_macan_asphalt8.mp3")
  },
  {
    id: 108,
    artist: "LXST CXNTURY",
    title: "ODIUM",
    aliases: ["lxst cxntury", "odium", "лост сенчури", "одиум", "фонк", "phonk"],
    duration_sec: 167,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_lxstcxntury_odium.mp3")
  },
  {
    id: 109,
    artist: "DVRST",
    title: "Close Eyes",
    aliases: ["dvrst", "close eyes", "дврст", "клоуз айс", "фонк", "phonk"],
    duration_sec: 132,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_dvrst_close_eyes.mp3")
  },
  {
    id: 110,
    artist: "Скриптонит",
    title: "Положение",
    aliases: ["скриптонит", "положение", "scriptonite", "polozhenie", "скрип"],
    duration_sec: 283,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_scriptonite_polozhenie.mp3")
  },
  {
    id: 111,
    artist: "OG Buda",
    title: "Бандит",
    aliases: ["og buda", "бандит", "ог буда", "буда", "bandit"],
    duration_sec: 225,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_ogbuda_bandit.mp3")
  },
  {
    id: 112,
    artist: "PHARAOH",
    title: "Black Siemens",
    aliases: ["pharaoh", "black siemens", "фараон", "блэк сименс", "скр скр", "сименс"],
    duration_sec: 195,
    cover_url: DEFAULT_COVER,
    audio_url: getAssetUrl("assets/track_pharaoh_black_siemens.mp3")
  },
];

// Умный определитель аудио для любого трека (по ID, названию, артисту или тегам)
function resolveTrackAudio(track) {
  if (track && track.audio_url) {
    try {
      const url = new URL(track.audio_url, location.href);
      if (API_BASE && url.hostname === "pr1zrak7777.github.io" && /\/assets\/[^/]+\.mp3$/.test(url.pathname))
        return getAssetUrl("assets/" + url.pathname.split("/").pop());
    } catch (_) {}
    return track.audio_url;
  }
  if (API_BASE && /^bot-\d+$/.test(String(track?.id)))
    return API_BASE + "/api/audio/" + String(track.id).slice(4);
  const normalize = value => String(value || "").trim().toLowerCase();
  return SEED_CATALOG.find(t =>
    normalize(t.artist) === normalize(track?.artist) &&
    normalize(t.title) === normalize(track?.title)
  )?.audio_url;
}

/* ────────────────── ЕДИНЫЙ АУДИОКОНТЕКСТ И АНАЛИЗАТОР ────────────────── */
const AudioContextClass = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
let masterGain = null;
let mediaElementSource = null;
let analyser = null;
let eqLow = null;
let eqMid = null;
let eqHigh = null;
let compressor = null;
let currentVolume = 1.0;

const SOUND_PRESETS = {
  studio: [0, 0, 0],
  bass: [6.5, -0.5, 1.5],
  night: [2.5, -2, -3.5],
  vocal: [-2, 4.5, 2],
  club: [5, -1.5, 4.5],
};
const SOUND_MODE_KEY = "pr1zrak_sound_mode";
const SOUND_LABELS = {
  studio: "Студия (чистый)",
  bass: "Бас+",
  night: "Ночной",
  vocal: "Вокал",
  club: "Клуб 3D",
};
let currentSoundMode = (() => {
  try {
    const saved = localStorage.getItem(SOUND_MODE_KEY) || "studio";
    return Object.prototype.hasOwnProperty.call(SOUND_PRESETS, saved) ? saved : "studio";
  } catch (_) { return "studio"; }
})();

function getAudioEntryNode() {
  return eqLow || masterGain;
}

function applyEffectiveVolume(vol) {
  const safe = Math.max(0, Math.min(1, Number(vol) || 0));
  audio.volume = mediaElementSource ? 1 : safe;
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(safe, audioCtx.currentTime, 0.04);
  }
  visualizer.setVolume(safe);
}

function applySoundMode(mode, persist = true) {
  const next = Object.prototype.hasOwnProperty.call(SOUND_PRESETS, mode) ? mode : "studio";
  currentSoundMode = next;
  if (persist) {
    try { localStorage.setItem(SOUND_MODE_KEY, next); } catch (_) {}
  }
  const selectEl = el("sound-mode");
  if (selectEl && selectEl.value !== next) selectEl.value = next;
  const [low, mid, high] = SOUND_PRESETS[next];
  if (audioCtx && eqLow && eqMid && eqHigh) {
    const now = audioCtx.currentTime;
    eqLow.gain.setTargetAtTime(low, now, 0.05);
    eqMid.gain.setTargetAtTime(mid, now, 0.05);
    eqHigh.gain.setTargetAtTime(high, now, 0.05);
  }
}

function ensureAudioContext() {
  if (!audioCtx && AudioContextClass) {
    try {
      audioCtx = new AudioContextClass();
      eqLow = audioCtx.createBiquadFilter();
      eqLow.type = "lowshelf";
      eqLow.frequency.value = 95;

      eqMid = audioCtx.createBiquadFilter();
      eqMid.type = "peaking";
      eqMid.frequency.value = 1400;
      eqMid.Q.value = 1.1;

      eqHigh = audioCtx.createBiquadFilter();
      eqHigh.type = "highshelf";
      eqHigh.frequency.value = 7500;

      compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -4;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;

      masterGain = audioCtx.createGain();
      masterGain.gain.setValueAtTime(currentVolume, audioCtx.currentTime);

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;

      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      eqHigh.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(analyser);
      analyser.connect(audioCtx.destination);
      applySoundMode(currentSoundMode, false);

      audio.crossOrigin = "anonymous";
      mediaElementSource = audioCtx.createMediaElementSource(audio);
      mediaElementSource.connect(eqLow);

      visualizer.start(audioCtx, analyser);
    } catch (_) {}
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

// Глобальная разблокировка звука при любом пользовательском жесте
function unlockAudioEngine() {
  const ctx = ensureAudioContext();
  if (ctx && ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  // Тихий импульс Web Audio для снятия аппаратных ограничений WebView (iOS / Android)
  if (ctx) {
    try {
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    } catch (_) {}
  }
}

["pointerdown", "touchstart", "touchend", "click", "keydown"].forEach(evt => {
  window.addEventListener(evt, unlockAudioEngine, { capture: true, passive: true });
});

/* ────────────────── ВСТРОЕННЫЙ СИНТЕЗАТОР БИТОВ (100% ФОЛЛБЭК ЗВУКА) ────────────────── */
class ProceduralSynth {
  constructor() {
    this.isPlaying = false;
    this.step = 0;
    this.timer = null;
    this.currentTime = 0;
    this.duration = 180;
    this.tempo = 126;
  }

  setVolume(vol) {
    if (masterGain && audioCtx) {
      masterGain.gain.setValueAtTime(vol, audioCtx.currentTime);
    }
  }

  playKick(time) {
    if (!audioCtx || !masterGain || !this.isPlaying) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.setValueAtTime(160, time);
    osc.frequency.exponentialRampToValueAtTime(36, time + 0.18);
    gain.gain.setValueAtTime(1.0, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.40);
    osc.connect(gain);
    gain.connect(getAudioEntryNode());
    osc.start(time);
    osc.stop(time + 0.42);
  }

  playSnare(time) {
    if (!audioCtx || !masterGain || !this.isPlaying) return;
    const bufferSize = Math.floor(audioCtx.sampleRate * 0.14);
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 1100;
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.7, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + 0.14);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(getAudioEntryNode());
    noise.start(time);
    noise.stop(time + 0.15);
  }

  playHiHat(time) {
    if (!audioCtx || !masterGain || !this.isPlaying) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(7500, time);
    gain.gain.setValueAtTime(0.28, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    osc.connect(gain);
    gain.connect(getAudioEntryNode());
    osc.start(time);
    osc.stop(time + 0.06);
  }

  playBassNote(freq, time, duration = 0.32) {
    if (!audioCtx || !masterGain || !this.isPlaying) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, time);
    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(380, time);
    gain.gain.setValueAtTime(0.42, time);
    gain.gain.exponentialRampToValueAtTime(0.01, time + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(getAudioEntryNode());
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  start(onTick) {
    ensureAudioContext();
    this.stop();
    this.isPlaying = true;
    document.body.classList.add("playing");
    visualizer.setPlaying(true, () => this.currentTime);

    const secondsPerBeat = 60.0 / this.tempo;
    const stepDuration = secondsPerBeat / 4; // 16th notes
    const notes = [55, 55, 65.41, 73.42, 55, 82.41, 73.42, 65.41]; // Phonk bass line

    const schedule = () => {
      if (!this.isPlaying || !audioCtx) return;
      const now = audioCtx.currentTime;
      const s = this.step % 16;

      if (s === 0 || s === 6 || s === 10) {
        this.playKick(now);
      }
      if (s === 4 || s === 12) {
        this.playSnare(now);
      }
      if (s % 2 === 0) {
        this.playHiHat(now);
      }
      if (s === 0 || s === 3 || s === 8 || s === 11) {
        const n = notes[(Math.floor(this.step / 4)) % notes.length];
        this.playBassNote(n, now, stepDuration * 3);
      }

      this.step++;
      this.currentTime += stepDuration;

      if (this.currentTime >= this.duration) {
        this.stop();
        if (onTick) onTick(this.duration, this.duration);
        return;
      }

      if (onTick) onTick(this.currentTime, this.duration);
      this.timer = setTimeout(schedule, stepDuration * 1000);
    };

    schedule();
  }

  stop() {
    this.isPlaying = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.currentTime = 0;
    this.step = 0;
  }
}

const synth = new ProceduralSynth();

/* ────────────────── ДЕКОДИРОВАННЫЙ WEB AUDIO БУФЕРНЫЙ ПЛЕЕР (СТРОГАЯ МОНОПОЛИЯ) ────────────────── */
let currentSessionId = 0;
const audioBufferCache = new Map();
const audioBufferPendingLoads = new Map();
const activeBufferSources = new Set();
let currentBufferSource = null;
let bufferPlaybackStartTime = 0;
let bufferPauseOffset = 0;
let isBufferPlaying = false;
let currentDecodedBuffer = null;

async function loadAudioBuffer(url) {
  if (audioBufferCache.has(url)) return audioBufferCache.get(url);
  if (audioBufferPendingLoads.has(url)) return audioBufferPendingLoads.get(url);

  const promise = (async () => {
    try {
      const res = await fetchPlayerAudio(url);
      if (!res.ok) throw new Error("fetch failed");
      const arrayBuf = await res.arrayBuffer();
      const ctx = ensureAudioContext();
      if (!ctx) return null;
      const decoded = await new Promise((resolve, reject) => {
        try {
          const r = ctx.decodeAudioData(arrayBuf, resolve, reject);
          if (r && typeof r.then === "function") {
            r.then(resolve, reject);
          }
        } catch (e) {
          reject(e);
        }
      });
      // A decoded stereo track can use tens of megabytes. Blob IDs never repeat.
      if (accessGranted && !url.startsWith("blob:") && decoded.length * decoded.numberOfChannels * 4 <= 64 * 1024 ** 2) {
        audioBufferCache.clear();
        audioBufferCache.set(url, decoded);
      }
      return decoded;
    } catch (_) {
      return null;
    } finally {
      audioBufferPendingLoads.delete(url);
    }
  })();

  audioBufferPendingLoads.set(url, promise);
  return promise;
}

function stopCurrentAudio(keepPauseState = false) {
  // 1. Немедленно останавливаем и отключаем ВСЕ буферные ноды
  for (const s of activeBufferSources) {
    try {
      s.onended = null;
      s.stop(0);
      s.disconnect();
    } catch (_) {}
  }
  activeBufferSources.clear();
  currentBufferSource = null;
  isBufferPlaying = false;

  if (!keepPauseState) {
    bufferPauseOffset = 0;
    currentDecodedBuffer = null;
    if (objectURL) {
      URL.revokeObjectURL(objectURL);
      objectURL = null;
    }
    activeListenState = null;
    document.body.classList.remove("playing");
    visualizer.setPlaying(false);
    updatePlayIcon(false);
    setProgress(0);
    el("time").textContent = el("time-total").textContent = "0:00";
  }

  // 2. Глушим HTML5 audio (при паузе сохраняем src для быстрого resumePlayback)
  try {
    audio.onended = null;
    audio.pause();
    if (!keepPauseState) {
      audio.removeAttribute("src");
      audio.load();
    }
  } catch (_) {}

  // 3. Глушим синтезатор
  if (synth.isPlaying) {
    synth.stop();
  }

  // 4. Останавливаем опрос времени
  stopProgressTicker();
}

function playBufferSource(buffer, offset = 0, sessionId = currentSessionId) {
  if (sessionId !== currentSessionId) return false;

  // Очищаем любые предыдущие звуки
  for (const s of activeBufferSources) {
    try {
      s.onended = null;
      s.stop(0);
      s.disconnect();
    } catch (_) {}
  }
  activeBufferSources.clear();

  try {
    audio.onended = null;
    audio.pause();
    audio.removeAttribute("src");
  } catch (_) {}
  if (synth.isPlaying) {
    synth.stop();
  }

  const ctx = ensureAudioContext();
  if (!ctx || !masterGain) return false;

  let source;
  try {
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(getAudioEntryNode());
  } catch (_) {
    return false;
  }

  const maxOffset = Math.max(0, (buffer.duration || 0) - 0.05);
  const safeOffset = Math.max(0, Math.min(offset, maxOffset));

  currentBufferSource = source;
  currentDecodedBuffer = buffer;
  activeBufferSources.add(source);
  bufferPlaybackStartTime = ctx.currentTime - safeOffset;
  bufferPauseOffset = safeOffset;
  isBufferPlaying = true;

  source.onended = () => {
    activeBufferSources.delete(source);
    const wasPlaying = isBufferPlaying && (currentBufferSource === source);
    if (currentBufferSource === source) {
      currentBufferSource = null;
      isBufferPlaying = false;
    }
    // Автопереход на следующий трек ТОЛЬКО если это была текущая сессия
    if (sessionId === currentSessionId && wasPlaying) {
      handleTrackEnd();
    }
  };

  try {
    source.start(0, safeOffset);
    return true;
  } catch (_) {
    activeBufferSources.delete(source);
    if (currentBufferSource === source) {
      currentBufferSource = null;
      isBufferPlaying = false;
    }
    return false;
  }
}

/* ────────────────── СОСТОЯНИЕ ПЛЕЕРА И КАТАЛОГА ────────────────── */
let tracks = [], liked = new Set(), index = 0, list = "wave", revision = 0, objectURL = null, refilling = false;
let libraryTracks = [];
let waveSession = {completed: 0, library: []};
let lastCompletedWaveSession = -1;
let waveInitialized = false;
const libraryStore = createLibraryStore(tg?.CloudStorage, localStorage, uid);
const savedTrack = t => t && libraryTracks.find(saved =>
  saved.artist.trim().toLowerCase() === t.artist.trim().toLowerCase() &&
  saved.title.trim().toLowerCase() === t.title.trim().toLowerCase());
let repeatMode = "off"; // "off" | "all" | "one"
let isShuffle = false;
const recentKey = `pr1zrak_recent_${uid}`;
const historyKey = `pr1zrak_history_${uid}`;
const recentPlayed = new Set((() => {
  try {
    const saved = JSON.parse(localStorage.getItem(recentKey) || "[]");
    return Array.isArray(saved) ? saved.slice(-200) : [];
  } catch (_) { return []; }
})());
const listenedTracksKey = `pr1zrak_listened_tracks_${uid}`;
const skippedTracksKey = `pr1zrak_skipped_tracks_${uid}`;
const WAVE_LISTEN_CONFIRM_SEC = 20;
const listenedTracks = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(listenedTracksKey) || "[]");
    return Array.isArray(saved) ? saved.slice(-50) : [];
  } catch (_) { return []; }
})();
const skippedTracks = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(skippedTracksKey) || "[]");
    return Array.isArray(saved) ? saved.slice(-30) : [];
  } catch (_) { return []; }
})();
let activeListenState = null;

function markRecentPlayed(trackOrId) {
  const id = typeof trackOrId === "object" ? trackOrId?.id : trackOrId;
  if (!id) return;
  recentPlayed.delete(id);
  recentPlayed.add(id);
  if (typeof trackOrId === "object" && trackOrId.artist && trackOrId.title) {
    const key = waveRecentKey(trackOrId);
    recentPlayed.delete(key);
    recentPlayed.add(key);
  }
  while (recentPlayed.size > 200) {
    recentPlayed.delete(recentPlayed.values().next().value);
  }
  try { localStorage.setItem(recentKey, JSON.stringify([...recentPlayed])); } catch (_) {}
}

function unskipTrack(track) {
  if (!track?.artist || !track?.title) return;
  const key = trackKey(track);
  const idx = skippedTracks.findIndex(item => trackKey(item) === key);
  if (idx >= 0) {
    skippedTracks.splice(idx, 1);
    try { localStorage.setItem(skippedTracksKey, JSON.stringify(skippedTracks)); } catch (_) {}
  }
}

function recordTrackSkip(track) {
  if (!track?.artist || !track?.title) return;
  const key = trackKey(track);
  const idx = skippedTracks.findIndex(item => trackKey(item) === key);
  if (idx >= 0) skippedTracks.splice(idx, 1);
  skippedTracks.push({artist: track.artist, title: track.title});
  if (skippedTracks.length > 30) skippedTracks.splice(0, skippedTracks.length - 30);
  try { localStorage.setItem(skippedTracksKey, JSON.stringify(skippedTracks)); } catch (_) {}
}

function recordTrackListen(track) {
  if (!track?.artist || !track?.title) return;
  unskipTrack(track);
  const key = trackKey(track);
  const existingIdx = listenedTracks.findIndex(item => trackKey(item) === key);
  if (existingIdx >= 0) listenedTracks.splice(existingIdx, 1);
  listenedTracks.push({artist: track.artist, title: track.title});
  if (listenedTracks.length > 50) listenedTracks.splice(0, listenedTracks.length - 50);
  try { localStorage.setItem(listenedTracksKey, JSON.stringify(listenedTracks)); } catch (_) {}
  try {
    if (track.id) {
      const historyStr = localStorage.getItem(historyKey);
      const history = historyStr ? JSON.parse(historyStr) : [];
      if (!history.includes(track.id)) {
        history.push(track.id);
        if (history.length > 50) history.shift();
        localStorage.setItem(historyKey, JSON.stringify(history));
      }
    }
  } catch (_) {}
  waveContext();
  const listenedId = catalogId(track);
  if (listenedId) api("listen", {method: "POST", body: JSON.stringify({id: listenedId})}).catch(() => {});
}

function confirmActiveListen(state = activeListenState) {
  if (!state || state.confirmed) return;
  state.confirmed = true;
  if (activeListenState === state) activeListenState = null;
  recordTrackListen(state.track);
}
const knownWaveTracks = new Map([...SEED_CATALOG, ...SEARCH_RELEASES].map(t => [t.id, t]));
function waveContext() {
  let history = [];
  try { history = JSON.parse(localStorage.getItem(historyKey) || "[]"); } catch (_) {}
  if (!Array.isArray(history)) history = [];
  for (const t of [...tracks, ...libraryTracks]) knownWaveTracks.set(t.id, t);
  const context = discoveryContext([...knownWaveTracks.values()], history, recentPlayed, liked);
  try {
    const saved = JSON.parse(localStorage.getItem(`pr1zrak_listened_artists_${uid}`) || "[]");
    if (Array.isArray(saved)) for (const artist of saved) context.artists.add(artist);
    if (context.ids.size) localStorage.setItem(`pr1zrak_listened_artists_${uid}`, JSON.stringify([...context.artists]));
  } catch (_) {}
  return context;
}
function shuffleUpcoming(queue, position) {
  shuffleQueue(queue, position, waveContext().ids);
}

const current = () => tracks[index];
const clock = s => {
  if (!s || isNaN(s)) return "0:00";
  return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
};

function getCurrentPlaybackTime() {
  if (isBufferPlaying && audioCtx) {
    return Math.max(0, audioCtx.currentTime - bufferPlaybackStartTime);
  }
  if (!audio.paused && audio.currentTime > 0) {
    return audio.currentTime;
  }
  if (synth.isPlaying) {
    return synth.currentTime;
  }
  return bufferPauseOffset || 0;
}

function getCurrentTotalDuration() {
  if (currentDecodedBuffer) {
    return currentDecodedBuffer.duration;
  }
  if (audio.duration && !isNaN(audio.duration)) {
    return audio.duration;
  }
  return current()?.duration_sec || 180;
}

async function api(path, options = {}) {
  if (!API_BASE) return null;
  try {
    const r = await fetch(API_BASE + "/api/" + path, {
      signal: AbortSignal.timeout(6000),
      ...options,
      headers: {
        ...playerHeaders(),
        "Content-Type": "application/json"
      }
    });
    if (!r.ok) throw Error("bad status " + r.status);
    return r;
  } catch (err) {
    return null;
  }
}

function showError(e) {
  if (e?.message && !e.message.includes("supported sources")) {
    if (el("status")) el("status").textContent = e.message;
  }
}

function updatePlayIcon(isPlaying) {
  auraWrapper.setAttribute("aria-label", isPlaying ? "Пауза" : "Воспроизвести");
  el("play").title = isPlaying ? "Пауза" : "Воспроизвести";
  const icon = el("play-icon");
  if (!icon) return;
  if (isPlaying) {
    icon.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`;
    el("play").setAttribute("aria-label", "Пауза");
  } else {
    icon.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="7,4 20,12 7,20"/></svg>`;
    el("play").setAttribute("aria-label", "Воспроизвести");
  }
}

function updateLikeIcon(isLiked) {
  const icon = el("like-icon");
  if (!icon) return;
  if (isLiked) {
    icon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
  } else {
    icon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
  }
}

function updateRepeatIcon(mode) {
  const icon = el("repeat-icon");
  const btn = el("repeat");
  if (!icon || !btn) return;

  btn.setAttribute("data-mode", mode);

  if (mode === "off") {
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", "Повтор выключен");
    btn.setAttribute("title", "Режим повтора: выкл");
    icon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;
  } else if (mode === "all") {
    btn.setAttribute("aria-pressed", "true");
    btn.setAttribute("aria-label", "Повтор всего списка");
    btn.setAttribute("title", "Режим повтора: весь список");
    icon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;
  } else if (mode === "one") {
    btn.setAttribute("aria-pressed", "true");
    btn.setAttribute("aria-label", "Повтор текущего трека");
    btn.setAttribute("title", "Режим повтора: один трек (1)");
    icon.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/><text x="12" y="15.5" font-size="8.5" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif" font-weight="900" text-anchor="middle" fill="currentColor" stroke="none">1</text></svg>`;
  }
}

function updateShuffleIcon(active) {
  const btn = el("shuffle");
  if (!btn) return;
  btn.setAttribute("aria-pressed", String(active));
  btn.setAttribute("title", active ? "Случайный порядок включен" : "Перемешать треки");
}

const trackKey = track => JSON.stringify([track.artist.trim().toLowerCase(), track.title.trim().toLowerCase()]);
const catalogId = track => Number(/^bot-(\d+)$/.exec(String(track?.id))?.[1]) || null;
const orderKey = `pr1zrak_order_${uid}`;
const pendingOrderKey = orderKey + "_pending";
const selectedTracks = new Set();
const trackMenu = el("track-menu");
const removeDialog = el("confirm-remove");
let selectingTracks = false;
let removingTracks = false;
let libraryRevision = 0;
let pendingOrderWrite = Promise.resolve();
let libraryRequest;
let menuTrack;
let removalKeys = [];
let activeDrag;

function orderLibrary(items, order) {
  const ranks = new Map(order.map((key, i) => [key, i]));
  return [...items].sort((a, b) => (ranks.get(trackKey(a)) ?? Infinity) - (ranks.get(trackKey(b)) ?? Infinity));
}

function replaceQueue(items) {
  const playing = current();
  const nextIndex = playing ? items.findIndex(t => trackKey(t) === trackKey(playing)) : -1;
  if (playing && nextIndex < 0) {
    ++currentSessionId;
    stopCurrentAudio(false);
    document.body.classList.remove("playing");
    visualizer.setPlaying(false);
    updatePlayIcon(false);
  }
  tracks = items;
  index = Math.max(0, nextIndex);
}

function showCollection() {
  const hearts = list === "hearts";
  replaceQueue(hearts ? libraryTracks.filter(t => t.starred === true) : [...libraryTracks]);
  el("status").textContent = hearts ? (tracks.length ? "Избранное" : "Нажмите ♡ у любимого трека")
    : (tracks.length ? "Личная библиотека" : "В библиотеке пока пусто.");
}

function updateLibrary(items) {
  const prevKeys = new Set(libraryTracks.map(trackKey));
  const nextKeys = new Set(items.map(trackKey));
  const membershipChanged = prevKeys.size !== nextKeys.size || [...nextKeys].some(k => !prevKeys.has(k));
  libraryTracks = items;
  liked = new Set(items.filter(t => t.starred === true).map(track => track.id));
  libraryStore.cache(items);
  if (list === "favorites" || list === "hearts") {
    showCollection();
  } else if (waveInitialized && list === "wave" && membershipChanged && waveProgress(items).unlocked) {
    waveSession.library = [...items];
    if (tracks.length) {
      refill(true).catch(showError);
    } else {
      select("wave").catch(showError);
      return;
    }
  }
  render();
}

async function refreshLibrary() {
  if (!API_BASE || removingTracks || activeDrag) return;
  if (libraryRequest) return libraryRequest;
  const version = libraryRevision;
  libraryRequest = (async () => {
    const response = await api("library");
    if (!response) return;
    const profile = await response.json();
    if (version !== libraryRevision || activeDrag || removingTracks) return;
    if (!Array.isArray(profile?.tracks)) return;
    const tracksFromBot = profile.tracks.filter(t => t && typeof t.artist === "string" && typeof t.title === "string").map(track => ({...track, fromBotProfile: true}));
    const keys = new Set(tracksFromBot.map(trackKey));
    const previous = libraryTracks.filter(track => !track.fromBotProfile || keys.has(trackKey(track)));
    let pending, order;
    try {
      pending = localStorage.getItem(pendingOrderKey);
      order = pending && JSON.parse(pending);
    } catch (_) { order = null; }
    if (!Array.isArray(order)) {
      pending = null;
      order = Array.isArray(profile.order) ? profile.order : [];
    }
    const items = orderLibrary(mergeLibrary(previous, tracksFromBot), order);
    try { localStorage.setItem(orderKey, JSON.stringify(order)); } catch (_) {}
    if (JSON.stringify(items) !== JSON.stringify(libraryTracks)) updateLibrary(items);
    if (pending) saveProfileOrder(pending);
  })();
  try { await libraryRequest; } finally { libraryRequest = null; }
}

function saveProfileOrder(order) {
  pendingOrderWrite = pendingOrderWrite.then(async () => {
    if (localStorage.getItem(pendingOrderKey) !== order) return;
    const response = await api("library", {method: "POST", body: `{"order":${order}}`});
    if (!response) {
      showToast("Порядок сохранён на устройстве. Синхронизация повторится при подключении.");
    } else if (localStorage.getItem(pendingOrderKey) === order) {
      localStorage.removeItem(pendingOrderKey);
    }
  }).catch(showError);
}

function moveLibraryTrack(from, to) {
  if (removingTracks || from === to || from < 0 || to < 0 || to >= libraryTracks.length) return;
  ++libraryRevision;
  const items = [...libraryTracks];
  items.splice(to, 0, items.splice(from, 1)[0]);
  const order = JSON.stringify(items.map(trackKey));
  localStorage.setItem(orderKey, order);
  if (API_BASE) {
    localStorage.setItem(pendingOrderKey, order);
    saveProfileOrder(order);
  }
  updateLibrary(items);
}

function updateSelection() {
  const count = selectedTracks.size;
  el("library-tools").hidden = list !== "favorites";
  el("select-tracks").textContent = selectingTracks ? "Готово" : "Выбрать";
  el("select-tracks").setAttribute("aria-pressed", String(selectingTracks));
  el("selection-actions").hidden = list !== "favorites" || !selectingTracks;
  el("delete-selected").disabled = !count || removingTracks;
  el("delete-selected").textContent = `Удалить выбранные (${count})`;
}

function confirmRemoval(keys) {
  if (removingTracks || !keys.length) return;
  removalKeys = keys;
  el("confirm-remove-title").textContent = `Удалить треки из библиотеки (${keys.length})?`;
  removeDialog.returnValue = "";
  removeDialog.showModal();
}

async function removeLibraryTracks(keys) {
  if (removingTracks) return;
  const selected = new Set(keys);
  const removed = libraryTracks.filter(track => selected.has(trackKey(track)));
  const ids = removed.flatMap(track => [track.id, ...(track.libraryIds || [])])
    .map(id => catalogId({id})).filter(Boolean);
  ++libraryRevision;
  removingTracks = true;
  updateSelection();
  try {
    if (ids.length && API_BASE && !await api("library", {method: "DELETE", body: JSON.stringify({ids})})) {
      throw Error("Не удалось удалить треки. Проверьте соединение и повторите.");
    }
    for (const key of keys) selectedTracks.delete(key);
    updateLibrary(libraryTracks.filter(track => !selected.has(trackKey(track))));
    try { await libraryStore.save([], removed.flatMap(track => [track.id, ...(track.libraryIds || [])])); }
    catch (_) { showToast("Удалено на этом устройстве. Синхронизация с Telegram ожидает подключения."); }
  } finally {
    removingTracks = false;
    updateSelection();
  }
}

el("select-tracks").onclick = () => {
  selectingTracks = !selectingTracks;
  selectedTracks.clear();
  render();
};
el("delete-selected").onclick = () => confirmRemoval([...selectedTracks]);
removeDialog.onclose = () => {
  if (removeDialog.returnValue === "delete") removeLibraryTracks(removalKeys).catch(showError);
};

function closeTrackMenu() {
  if (!trackMenu.hidden) {
    trackMenu.hidden = true;
    menuTrack?.button.setAttribute("aria-expanded", "false");
  }
}

function openTrackMenu(track, button) {
  const same = !trackMenu.hidden && menuTrack?.button === button;
  closeTrackMenu();
  if (same) return;
  menuTrack = {track, button};
  const saved = Boolean(savedTrack(track));
  el("menu-save").hidden = saved;
  el("menu-heart").textContent = savedTrack(track)?.starred ? "Убрать из избранного" : "В избранное";
  el("menu-promote").hidden = !saved;
  el("menu-remove").hidden = !saved;
  trackMenu.hidden = false;
  button.setAttribute("aria-expanded", "true");
  positionTrackMenu();
  el("menu-download").focus({preventScroll: true});
}

function positionTrackMenu() {
  if (trackMenu.hidden) return;
  const bounds = menuTrack.button.getBoundingClientRect();
  if (bounds.bottom < 0 || bounds.top > innerHeight) {
    closeTrackMenu();
    return;
  }
  trackMenu.style.left = Math.max(8, bounds.right - trackMenu.offsetWidth) + "px";
  trackMenu.style.top = (bounds.bottom + trackMenu.offsetHeight + 8 > innerHeight
    ? Math.max(8, bounds.top - trackMenu.offsetHeight - 4) : bounds.bottom + 4) + "px";
}

el("menu-save").onclick = () => { closeTrackMenu(); saveChoice(menuTrack.track, false); };
el("menu-heart").onclick = () => { closeTrackMenu(); saveChoice(menuTrack.track, true); };
el("menu-download").onclick = () => {
  closeTrackMenu();
  triggerDirectDownload(menuTrack.track).catch(showError);
};
el("menu-promote").onclick = () => {
  closeTrackMenu();
  moveLibraryTrack(libraryTracks.findIndex(t => trackKey(t) === trackKey(menuTrack.track)), 0);
};
el("menu-remove").onclick = () => {
  closeTrackMenu();
  confirmRemoval([trackKey(menuTrack.track)]);
};
document.addEventListener("pointerdown", event => {
  if (!trackMenu.contains(event.target) && !event.target.closest(".track-more")) closeTrackMenu();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !trackMenu.hidden) {
    closeTrackMenu();
    menuTrack.button.focus();
  }
});
window.addEventListener("scroll", positionTrackMenu, {passive: true});
window.addEventListener("resize", positionTrackMenu);

function attachDrag(handle, row, track) {
  handle.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0 || removingTracks) return;
    handle.setPointerCapture(event.pointerId);
    const from = libraryTracks.findIndex(item => trackKey(item) === trackKey(track));
    const start = event.clientY;
    let x = event.clientX, y = start, target, frame;
    const draw = () => {
      if (Math.abs(y - start) >= 5 || row.classList.contains("dragging")) {
        row.classList.add("dragging");
        row.style.transform = `translate3d(0, ${y - start}px, 0)`;
        if (y < 52) window.scrollBy(0, -12);
        if (y > innerHeight - 52) window.scrollBy(0, 12);
        const hit = document.elementFromPoint(x, y)?.closest("[data-track-index]");
        if (hit !== target && hit) {
          target?.classList.remove("drop-target");
          target = hit;
          target.classList.add("drop-target");
        }
      }
      frame = requestAnimationFrame(draw);
    };
    const finish = commit => {
      cancelAnimationFrame(frame);
      row.classList.remove("dragging");
      row.style.transform = "";
      target?.classList.remove("drop-target");
      handle.onpointermove = handle.onpointerup = handle.onlostpointercapture = null;
      activeDrag = null;
      if (commit && target) moveLibraryTrack(from, Number(target.dataset.trackIndex));
    };
    activeDrag = () => finish(false);
    handle.onpointermove = move => { x = move.clientX; y = move.clientY; };
    handle.onpointerup = () => finish(true);
    handle.onlostpointercapture = () => finish(false);
    frame = requestAnimationFrame(draw);
  };
  handle.onkeydown = event => {
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const from = libraryTracks.findIndex(item => trackKey(item) === trackKey(track));
    const to = from + (event.key === "ArrowUp" ? -1 : 1);
    moveLibraryTrack(from, to);
    el("queue").children[to]?.querySelector(".track-drag")?.focus();
  };
}

// A local vinyl avatar for tracks whose catalog image is missing or unavailable.
// Only numeric colours and coordinates go into the SVG, never artist/title text.
function vinylAvatar(key) {
  let seed = 0;
  for (const ch of key) seed = (Math.imul(seed, 31) + ch.codePointAt(0)) >>> 0;
  const hue = seed % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="320" height="320">
    <defs><radialGradient id="a" cx="25%" cy="20%" r="85%">
      <stop stop-color="hsl(${hue},90%,76%)"/>
      <stop offset=".55" stop-color="hsl(${(hue+45)%360},68%,41%)"/>
      <stop offset="1" stop-color="#0b102b"/>
    </radialGradient></defs>
    <circle cx="80" cy="80" r="80" fill="url(#a)"/>
    <g fill="none" stroke="#fff" stroke-opacity=".22">
      ${Array.from({length:10},(_,i)=>`<circle cx="80" cy="80" r="${34+i*4.5}"/>`).join("")}
    </g>
    <circle cx="80" cy="80" r="29" fill="#121027" fill-opacity=".72"/>
    <path d="M66 76v8m7-16v24m7-31v38m7-29v20m7-14v8" stroke="#fff" stroke-linecap="round" stroke-width="4"/>
  </svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

function renderCover(track) {
  const cover = el("disc-cover");
  const key = track ? trackKey(track) : "";
  const images = [...new Set([track?.cover_url, savedTrack(track)?.cover_url]
    .filter(url => url && url !== DEFAULT_COVER && /^https:\/\//i.test(url)))];
  const request = JSON.stringify([key, ...images]);
  if (cover.dataset.request === request) return;
  cover.dataset.request = request;
  cover.hidden = true;
  cover.onerror = cover.onload = null;
  cover.removeAttribute("src");
  appearance.setCover(DEFAULT_COVER);
  if (!track) return;
  function loadNext() {
    if (cover.dataset.request !== request) return;
    const url = images.shift();
    cover.onerror = url ? loadNext : null;
    cover.onload = () => {
      if (cover.dataset.request !== request || !cover.naturalWidth) return;
      cover.hidden = false;
      if (url) appearance.setCover(url);
    };
    cover.src = url || vinylAvatar(key);
  }
  loadNext();
}

function render() {
  activeDrag?.();
  closeTrackMenu();
  el("shuffle").disabled = list === "favorites";
  updateSelection();
  const progress = waveProgress(libraryTracks);
  const locked = list === "wave" && !progress.unlocked;
  el("wave-locked").hidden = !locked;
  el("wave-progress").value = Math.min(WAVE_MIN_TRACKS, progress.count);
  el("wave-progress-text").textContent = `Собрано ${progress.count}/${WAVE_MIN_TRACKS} треков для обучения Волны. Осталось ${progress.remaining}.`;
  el("queue").hidden = locked;
  el("list-title").hidden = locked;
  if (el("wave-refresh")) el("wave-refresh").hidden = list !== "wave" || locked;
  const t = current();
  renderCover(t);
  for (const id of ["play","download-tg","seek","prev","next"]) el(id).disabled = !t;
  if (!isBufferPlaying && !audio.getAttribute("src")) el("time-total").textContent = clock(t?.duration_sec || 0);
  el("like").disabled = !t;
  el("title").textContent = t ? t.title : (list === "hearts" ? "Избранное" : list === "favorites" ? "Мои треки" : "ПРИЗРАК");
  el("artist").textContent = t ? t.artist : (list === "favorites" ? "Личная библиотека" : "PR1ZRAK Sound");

  const isLiked = savedTrack(t)?.starred === true;
  el("like").title = isLiked ? "Убрать из избранного" : "В избранное";
  el("like").setAttribute("aria-label", el("like").title);
  updateLikeIcon(isLiked);
  el("like").setAttribute("aria-pressed", String(isLiked));

  updateRepeatIcon(repeatMode);
  updateShuffleIcon(isShuffle);
  updateMediaSession(t);

  const queueEl = el("queue");
  queueEl.innerHTML = "";

  if (!tracks.length) {
    const emptyLi = document.createElement("li");
    emptyLi.className = "track-empty-msg";
    emptyLi.style.cssText = "color: rgba(255,255,255,0.45); text-align: center; padding: 28px 16px; font-size: 13px; list-style: none; line-height: 1.6;";
    if (list === "favorites") {
      emptyLi.innerHTML = "В «Моих треках» пока пусто.<br>Отправьте себе трек через бота или сохраните его в плеере.";
    } else {
      emptyLi.textContent = list === "hearts" ? "Здесь появятся треки, которые вы отметите сердцем." : "Список воспроизведения пуст.";
    }
    queueEl.append(emptyLi);
    return;
  }

  tracks.forEach((track, i) => {
    const li = document.createElement("li");
    li.className = "track-row" + (i === index ? " active" : "");
    li.setAttribute("role", "button");
    li.setAttribute("tabindex", "0");
    li.title = `Воспроизвести ${track.artist} — ${track.title}`;

    const infoSpan = document.createElement("span");
    infoSpan.className = "track-info-btn";
    const song = document.createElement("strong");
    const artist = document.createElement("small");
    song.textContent = track.title;
    artist.textContent = track.artist;
    infoSpan.append(song, artist);
    infoSpan.setAttribute("aria-label", li.title);

    const trackDur = document.createElement("span");
    trackDur.className = "track-duration-text";
    trackDur.textContent = track.is_preview ? `${clock(track.full_duration_sec || 180)} (превью)` : clock(track.duration_sec);

    li.dataset.trackIndex = i;
    if (list === "favorites" && selectingTracks) {
      const checkbox = document.createElement("input");
      const key = trackKey(track);
      checkbox.type = "checkbox";
      checkbox.checked = selectedTracks.has(key);
      checkbox.setAttribute("aria-label", `Выбрать ${track.artist} — ${track.title}`);
      checkbox.onchange = () => {
        if (checkbox.checked) selectedTracks.add(key);
        else selectedTracks.delete(key);
        updateSelection();
      };
      li.removeAttribute("role");
      li.removeAttribute("tabindex");
      li.removeAttribute("title");
      li.onclick = event => { if (event.target !== checkbox) checkbox.click(); };
      li.append(checkbox, infoSpan, trackDur);
    } else {
      if (list === "favorites") {
        const handle = document.createElement("button");
        handle.className = "track-drag";
        handle.textContent = "⠿";
        handle.setAttribute("aria-label", `Переместить ${track.title}`);
        handle.onclick = event => event.stopPropagation();
        attachDrag(handle, li, track);
        li.append(handle);
      }
      const more = document.createElement("button");
      more.className = "track-more";
      more.textContent = "⋮";
      more.setAttribute("aria-label", `Действия: ${track.artist} — ${track.title}`);
      more.setAttribute("aria-controls", "track-menu");
      more.setAttribute("aria-expanded", "false");
      more.onclick = event => { event.stopPropagation(); openTrackMenu(track, more); };
      if (i === index) {
        const eq = document.createElement("span");
        eq.className = "eq-bars";
        eq.setAttribute("aria-hidden", "true");
        eq.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
        li.append(eq, infoSpan, trackDur, more);
      } else {
        li.append(infoSpan, trackDur, more);
      }
      li.onclick = () => play(i).catch(showError);
      li.onkeydown = event => {
        if (event.target === li && ["Enter", " "].includes(event.key)) {
          event.preventDefault();
          play(i).catch(showError);
        }
      };
    }

    queueEl.append(li);
  });
}

const WAVE_QUEUE_SIZE = WAVE_BATCH_SIZE || 20;
const SEED_TRACK_LIST = [...SEED_CATALOG, ...SEARCH_RELEASES].map(t => ({...t, isSeed: true}));
const unavailableWaveIds = new Set();
let refillPromise = null;

function attachTrackAudio(track) {
  if (!track) return track;
  const audio_url = resolveTrackAudio(track);
  return audio_url ? {...track, audio_url} : track;
}

function waveCatalog() {
  return [...SEED_TRACK_LIST, ...libraryTracks]
    .filter(track => !unavailableWaveIds.has(track.id))
    .map(attachTrackAudio);
}

function sanitizeWaveMeta(value) {
  return String(value || "").replace(/[\p{C}]+/gu, " ").trim().slice(0, 200);
}

function sanitizeWavePairs(items, limit) {
  const out = [];
  for (const item of items.slice(-limit)) {
    const artist = sanitizeWaveMeta(item?.artist);
    const title = sanitizeWaveMeta(item?.title);
    if (artist || title) out.push({artist, title});
  }
  return out;
}

async function fetchRemoteWave(limit = WAVE_QUEUE_SIZE, excludedTracks = [], softRecentIds = []) {
  if (!USE_BOT_API) return [];
  const mergedRecent = [...new Set([...recentPlayed, ...softRecentIds]
    .map(sanitizeWaveMeta).filter(id => id && !id.startsWith("song:")))].slice(-200);
  const res = await api(`wave/${uid}?limit=${limit}`, {
    method: "POST",
    body: JSON.stringify({
      limit,
      library: sanitizeWavePairs(libraryTracks, 150),
      listened: sanitizeWavePairs(listenedTracks, 50),
      skipped: sanitizeWavePairs(skippedTracks, 30),
      recent: mergedRecent,
      exclude: [...new Set([...excludedTracks.map(t => t?.id), ...unavailableWaveIds])]
        .map(sanitizeWaveMeta).filter(Boolean).slice(0, 100),
    }),
  });
  if (!res || !res.ok) return [];
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows)
    ? rows.map(attachTrackAudio).filter(t => t?.audio_url && !unavailableWaveIds.has(t.id))
    : [];
}

async function refill(refreshTaste = false) {
  if (list !== "wave") return;
  if (!refreshTaste && tracks.length - index > 5) return;
  if (refilling) {
    if (!refreshTaste || !refillPromise) return;
    await refillPromise.catch(() => {});
    if (list !== "wave") return;
  }
  const r = revision;
  refilling = true;
  const run = (async () => {
    try {
      const protectedTracks = refreshTaste ? tracks.slice(index, index + 3) : tracks.slice(index);
      const remote = await fetchRemoteWave(WAVE_QUEUE_SIZE, protectedTracks);
      if (r !== revision || list !== "wave") return;
      const candidates = buildPersonalizedBatch([...remote, ...waveCatalog()], waveSession.library,
        recentPlayed, protectedTracks, WAVE_QUEUE_SIZE, Math.random, listenedTracks, skippedTracks, unavailableWaveIds);
      if (refreshTaste) replaceWaveTail(tracks, index, candidates);
      else appendWaveBatch(tracks, index, candidates, recentPlayed);
      render();
    } finally {
      if (r === revision) refilling = false;
    }
  })();
  refillPromise = run;
  try {
    await run;
  } finally {
    if (refillPromise === run) refillPromise = null;
  }
}

async function refreshWaveQueue() {
  if (list !== "wave") return select("wave");
  if (!waveProgress(libraryTracks).unlocked) return;
  const isPlaying = document.body.classList.contains("playing");
  if (!isPlaying || !tracks.length) {
    const previousQueueIds = tracks.map(t => t?.id).filter(Boolean);
    await select("wave", previousQueueIds);
    showToast("Волна обновлена под ваш вкус");
    return;
  }
  const cur = current();
  if (cur?.id) markRecentPlayed(cur);
  const r = revision;
  if (refilling) return;
  refilling = true;
  try {
    const protectedTracks = cur ? [cur] : [];
    const previousTailIds = tracks.slice(index + 1).map(t => t?.id).filter(Boolean);
    const remote = await fetchRemoteWave(WAVE_QUEUE_SIZE, protectedTracks, previousTailIds);
    if (r !== revision || list !== "wave") return;
    const softRecent = new Set([...recentPlayed, ...previousTailIds]);
    const candidates = buildPersonalizedBatch([...remote, ...waveCatalog()], libraryTracks,
      softRecent, protectedTracks, WAVE_QUEUE_SIZE, Math.random, listenedTracks, skippedTracks, unavailableWaveIds);
    replaceWaveTail(tracks, index, candidates, 0);
    render();
    showToast("Волна обновлена под ваш вкус");
  } finally {
    if (r === revision) refilling = false;
  }
}

// Регулярный опрос таймера воспроизведения для плавного обновления ползунка и таймкодов
function setProgress(value) {
  const slider = el("seek");
  slider.value = value;
  slider.style.setProperty("--progress", slider.value + "%");
}

let progressTicker = null;
function startProgressTicker(sessionId) {
  if (progressTicker) {
    clearInterval(progressTicker);
    progressTicker = null;
  }
  progressTicker = setInterval(() => {
    if (sessionId !== currentSessionId) {
      clearInterval(progressTicker);
      progressTicker = null;
      return;
    }
    const cur = getCurrentPlaybackTime();
    const dur = getCurrentTotalDuration();
    if (activeListenState && activeListenState.sessionId === sessionId && !activeListenState.confirmed) {
      activeListenState.maxSeconds = Math.max(activeListenState.maxSeconds || 0, cur);
      const confirmAt = dur > 0 ? Math.min(WAVE_LISTEN_CONFIRM_SEC, dur * 0.45) : WAVE_LISTEN_CONFIRM_SEC;
      if (cur >= confirmAt) confirmActiveListen(activeListenState);
    }
    if (dur > 0) {
      el("time").textContent = clock(cur);
      el("time-total").textContent = clock(dur);
      setProgress(Math.min(100, (100 * cur) / dur));
    }
  }, 250);
}

function stopProgressTicker() {
  if (progressTicker) {
    clearInterval(progressTicker);
    progressTicker = null;
  }
}

/* ────────────────── ВОСПРОИЗВЕДЕНИЕ ТРЕКА (СТРОГАЯ МОНОПОЛИЯ) ────────────────── */
async function play(i, unavailableBudget = 2) {
  const prevState = activeListenState && !activeListenState.confirmed && list === "wave"
    ? {
        state: activeListenState,
        elapsed: Math.max(activeListenState.maxSeconds || 0, getCurrentPlaybackTime()),
        prevTrack: activeListenState.track,
      }
    : null;
  const before = currentSessionId;
  if (!await validateAccess() || before !== currentSessionId) return;
  if (!tracks || tracks.length === 0) return;
  if (!tracks[i]) {
    i = 0;
  }
  if (prevState && prevState.state === activeListenState && !prevState.state.confirmed) {
    if (prevState.prevTrack !== tracks[i]) {
      if (prevState.elapsed < WAVE_LISTEN_CONFIRM_SEC) {
        recordTrackSkip(prevState.prevTrack);
      } else {
        confirmActiveListen(prevState.state);
      }
      activeListenState = null;
    }
  }
  const sessionId = ++currentSessionId;
  index = i;
  const selected = tracks[i];
  matches.hidden = true;

  // СТРОГАЯ МОНОПОЛИЯ: немедленно глушим абсолютно все звуки и ноды
  stopCurrentAudio(false);
  render();

  document.body.classList.remove("playing");
  updatePlayIcon(false);
  visualizer.setPlaying(false);
  el("status").textContent = "Загружаю аудио…";

  // СИНХРОННАЯ разблокировка аудиоконтекста в контексте клика
  unlockAudioEngine();

  let streamSrc = resolveTrackAudio(selected);
  if (streamSrc && API_BASE && streamSrc.startsWith(API_BASE + "/api/")) {
    try {
      const response = await fetchPlayerAudio(streamSrc);
      if (sessionId !== currentSessionId) return;
      if (!response.ok) {
        if (response.status === 404 && list === "wave") {
          unavailableWaveIds.add(selected.id);
          if (unavailableBudget > 0 && tracks[i + 1]) return play(i + 1, unavailableBudget - 1);
        }
        const access = response.status === 403 ? await response.json().catch(() => ({})) : {};
        if (sessionId !== currentSessionId) return;
        el("status").textContent = access.error === "onboarding_required"
          ? "Откройте бот и проверьте подписку на канал."
          : [401, 403].includes(response.status) ? "Обновите ссылку на плеер командой /wave в боте."
          : response.status === 404 ? "Запись недоступна. Попробуйте другой трек."
          : "Сервер аудио временно недоступен. Нажмите ▶, чтобы повторить.";
        return;
      }
      const blob = await response.blob();
      if (sessionId !== currentSessionId) return;
      if (objectURL) URL.revokeObjectURL(objectURL);
      streamSrc = objectURL = URL.createObjectURL(blob);
    } catch (_) {
      if (sessionId === currentSessionId)
        el("status").textContent = "Не удалось связаться с сервером аудио. Повторите или откройте плеер заново через /wave.";
      return;
    }
  } else if (!streamSrc && USE_BOT_API && selected?.id) {
    try {
      const res = await api("audio/" + selected.id);
      if (sessionId !== currentSessionId) return; // ПРЕРЫВАЕМ если сессия сменилась
      if (res && res.ok) {
        const blob = await res.blob();
        if (sessionId !== currentSessionId) return; // ПРЕРЫВАЕМ если сессия сменилась
        if (objectURL) URL.revokeObjectURL(objectURL);
        streamSrc = objectURL = URL.createObjectURL(blob);
      }
    } catch (_) {}
  }

  if (sessionId !== currentSessionId) return; // ПРЕРЫВАЕМ если пользователь скипнул!
  if (!streamSrc) {
    el("status").textContent = "Для трека нет публичного MP3. Аудиофайл доступен в чате бота.";
    return;
  }

  // 1. Попытка воспроизведения через Web Audio Buffer
  let playedSuccessfully = false;
  let buf = audioBufferCache.get(streamSrc);

  if (!buf) {
    try {
      buf = await loadAudioBuffer(streamSrc);
    } catch (_) {}
  }

  if (sessionId !== currentSessionId) return; // ПРЕРЫВАЕМ если пользователь скипнул во время загрузки!

  if (buf) {
    playedSuccessfully = playBufferSource(buf, 0, sessionId);
  }

  // 2. Фолбэк на HTML5 audio ТОЛЬКО если буфер не сработал и сессия всё ещё активна
  if (!playedSuccessfully && sessionId === currentSessionId) {
    try {
      audio.onended = () => {
        if (sessionId === currentSessionId) {
          handleTrackEnd();
        }
      };
      audio.src = streamSrc;
      audio.volume = mediaElementSource ? 1 : currentVolume;
      audio.muted = false;
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        await playPromise;
      }
      if (sessionId !== currentSessionId) return;
      playedSuccessfully = true;
    } catch (err) {
      if (sessionId !== currentSessionId) return;
      playedSuccessfully = false;
    }
  }

  // Финальная проверка сессии перед переходом в режим воспроизведения
  if (sessionId !== currentSessionId) return;

  if (!playedSuccessfully) {
    stopCurrentAudio();
    el("status").textContent = "Не удалось воспроизвести трек.";
    return;
  }

  if (selected && selected.is_preview) {
    el("status").textContent = "Превью 30 секунд • Полную версию можно найти в боте";
  } else {
    el("status").textContent = "";
  }
  document.body.classList.add("playing");
  updatePlayIcon(true);
  visualizer.setPlaying(true, getCurrentPlaybackTime);
  startProgressTicker(sessionId);
  updateMediaSession(selected);
  haptic("light");

  activeListenState = selected ? {sessionId, track: selected, confirmed: false, maxSeconds: 0} : null;

  // Анти-повтор: фиксация ID (зачёт прослушивания в профиль — через 20с или в конце трека)
  if (selected && selected.id) {
    markRecentPlayed(selected);
  }
  refill().catch(() => {});
}

function handleTrackEnd() {
  if (activeListenState && activeListenState.sessionId === currentSessionId) {
    confirmActiveListen(activeListenState);
  }
  if (sleepUntil === "end" || (sleepUntil && Date.now() >= sleepUntil)) {
    finishSleep(true);
    return;
  }
  if (list === "wave" && lastCompletedWaveSession !== currentSessionId) {
    lastCompletedWaveSession = currentSessionId;
    if (recordWaveCompletion(waveSession, libraryTracks)) {
      const endedSession = currentSessionId;
      refill(true).then(() => {
        if (endedSession === currentSessionId) handleTrackEnd();
      }).catch(showError);
      return;
    }
  }
  if (repeatMode === "one") {
    // Зацикливание текущего трека на повтор с 0:00 при завершении
    play(index).catch(showError);
  } else if (index + 1 < tracks.length) {
    play(index + 1).catch(showError);
  } else if (repeatMode === "all") {
    // Повтор всего списка по кругу
    if (isShuffle && tracks.length > 1) {
      shuffleUpcoming(tracks, -1);
    }
    play(0).catch(showError);
  } else if (list === "wave") {
    const sessionId = currentSessionId;
    refill().then(() => {
      if (sessionId !== currentSessionId) return;
      if (index + 1 < tracks.length) {
        play(index + 1).catch(showError);
      } else {
        pausePlayback();
        el("status").textContent = "Подходящие треки в очереди закончились. Попробуйте обновить Волну.";
      }
    }).catch(() => {
      if (sessionId === currentSessionId) pausePlayback();
    });
  } else {
    // Окончание списка воспроизведения
    pausePlayback();
    setProgress(0);
    el("time").textContent = "0:00";
  }
}

function pausePlayback() {
  ++currentSessionId;
  bufferPauseOffset = getCurrentPlaybackTime();
  // Останавливаем воспроизведение, но сохраняем буфер для resume
  stopCurrentAudio(true);
  document.body.classList.remove("playing");
  updatePlayIcon(false);
  visualizer.setPlaying(false);
  updateMediaSession(current());
}

function resumePlayback() {
  unlockAudioEngine();
  haptic("light");
  const sessionId = ++currentSessionId;
  if (activeListenState) activeListenState.sessionId = sessionId;
  if (currentDecodedBuffer && bufferPauseOffset >= 0) {
    playBufferSource(currentDecodedBuffer, bufferPauseOffset, sessionId);
    document.body.classList.add("playing");
    updatePlayIcon(true);
    visualizer.setPlaying(true, getCurrentPlaybackTime);
    startProgressTicker(sessionId);
    updateMediaSession(current());
  } else if (audio.getAttribute("src")) {
    audio.onended = () => {
      if (sessionId === currentSessionId) {
        handleTrackEnd();
      }
    };
    audio.muted = false;
    audio.play().then(() => {
      if (sessionId !== currentSessionId) return;
      document.body.classList.add("playing");
      updatePlayIcon(true);
      visualizer.setPlaying(true, getCurrentPlaybackTime);
      startProgressTicker(sessionId);
      updateMediaSession(current());
    }).catch(() => {
      if (sessionId === currentSessionId) play(index).catch(showError);
    });
  } else {
    play(index).catch(showError);
  }
}

function togglePlayPause() {
  if (document.body.classList.contains("playing")) {
    pausePlayback();
  } else {
    resumePlayback();
  }
}

function updateMediaSession(track) {
  try {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = document.body.classList.contains("playing") ? "playing" : "paused";
    if (!track) return;
    if (typeof MediaMetadata !== "undefined") {
      const art = track.cover_url && /^https:\/\//i.test(track.cover_url) ? track.cover_url : DEFAULT_COVER;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title || "ПРИЗРАК",
        artist: track.artist || "PR1ZRAK Sound",
        artwork: art ? [{src: art, sizes: "512x512", type: "image/png"}] : [],
      });
    }
    if (!updateMediaSession._bound) {
      updateMediaSession._bound = true;
      navigator.mediaSession.setActionHandler("play", () => { if (!document.body.classList.contains("playing")) resumePlayback(); });
      navigator.mediaSession.setActionHandler("pause", () => { if (document.body.classList.contains("playing")) pausePlayback(); });
      navigator.mediaSession.setActionHandler("previoustrack", () => el("prev")?.click());
      navigator.mediaSession.setActionHandler("nexttrack", () => el("next")?.click());
      navigator.mediaSession.setActionHandler("seekto", details => {
        const dur = getCurrentTotalDuration();
        if (dur > 0 && Number.isFinite(details?.seekTime)) {
          const pct = Math.max(0, Math.min(100, (details.seekTime / dur) * 100));
          const seekEl = el("seek");
          if (seekEl) {
            seekEl.value = pct;
            seekEl.dispatchEvent(new Event("input"));
          }
        }
      });
    }
  } catch (_) {}
}

let sleepUntil = null, sleepInterval = null;
const timer = el("timer");
function finishSleep(ended = false) {
  clearInterval(sleepInterval);
  sleepUntil = null;
  el("sleep-left").textContent = "";
  el("sleep").classList.remove("active");
  if (ended) {
    ++currentSessionId;
    stopCurrentAudio();
  } else {
    pausePlayback();
  }
  applyEffectiveVolume(currentVolume);
  showToast("Таймер сна · музыка остановлена");
}
function checkSleep() {
  if (!sleepUntil || sleepUntil === "end") return;
  const left = sleepUntil - Date.now();
  if (left <= 0) {
    finishSleep();
  } else {
    el("sleep-left").textContent = Math.ceil(left / 60000) + " мин";
    if (left <= 8000 && document.body.classList.contains("playing")) {
      applyEffectiveVolume(currentVolume * (left / 8000));
    }
  }
}
el("sleep").onclick = () => {
  timer.returnValue = "cancel";
  timer.querySelector('[value=off]').hidden = !sleepUntil;
  timer.showModal();
};
timer.addEventListener("close", () => {
  const choice = timer.returnValue;
  if (choice === "cancel") return;
  clearInterval(sleepInterval);
  sleepUntil = choice === "end" ? "end" : choice === "off" ? null : Date.now() + Number(choice) * 60000;
  el("sleep").classList.toggle("active", Boolean(sleepUntil));
  el("sleep-left").textContent = choice === "end" ? "До конца" : "";
  if (typeof sleepUntil === "number") {
    checkSleep();
    sleepInterval = setInterval(checkSleep, 1000);
  }
  if (!sleepUntil) {
    applyEffectiveVolume(currentVolume);
    showToast("Таймер выключен");
  }
});
document.addEventListener("visibilitychange", checkSleep);
document.addEventListener("pointerdown", event => {
  if (!event.target.closest(".appearance")) el("appearance-panel").open = false;
});
auraWrapper.addEventListener("keydown", e => {
  if (["Enter"," "].includes(e.key)) {
    e.preventDefault();
    togglePlayPause();
  }
});
let auraSwipeStart = null;
let suppressAuraClick = false;
auraWrapper?.addEventListener("pointerdown", e => {
  auraSwipeStart = {x: e.clientX, y: e.clientY};
});
auraWrapper?.addEventListener("pointerup", e => {
  if (!auraSwipeStart) return;
  const dx = e.clientX - auraSwipeStart.x;
  const dy = e.clientY - auraSwipeStart.y;
  auraSwipeStart = null;
  if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
    suppressAuraClick = true;
    setTimeout(() => { suppressAuraClick = false; }, 120);
    (dx < 0 ? el("next") : el("prev"))?.click();
  }
});
auraWrapper?.addEventListener("pointercancel", () => { auraSwipeStart = null; });
el("play").onclick = togglePlayPause;
auraWrapper?.addEventListener("click", () => {
  if (suppressAuraClick) { suppressAuraClick = false; return; }
  togglePlayPause();
});

async function select(name, softRecentIds = []) {
  if (name === "search") { searchInput.focus(); return; }
  searchRequest?.abort();
  el("matches").hidden = true;
  const r = ++revision;
  const sessionId = ++currentSessionId;
  activeListenState = null;
  stopCurrentAudio(false);

  tracks = [];
  index = 0;
  if (name !== "favorites") {
    selectingTracks = false;
    selectedTracks.clear();
  }
  list = name;
  refilling = false;
  if (name === "wave") {
    waveSession = {completed: 0, library: [...libraryTracks]};
    lastCompletedWaveSession = -1;
  }
  render();

  const tabSearch = el("tab-search");
  if (name !== "search" && tabSearch) tabSearch.style.display = "none";
  for (const b of document.querySelectorAll("[data-list]")) {
    b.setAttribute("aria-pressed", String(b.dataset.list === name));
  }

  const lt = el("list-title");
  if (lt) {
    lt.textContent = name === "hearts" ? "Избранное" : name === "favorites" ? "Мои треки" : "Моя Волна";
  }

  if (name === "favorites" || name === "hearts") {
    showCollection();
    render();
    await refreshLibrary();
    return;
  }

  if (name === "wave" && !waveProgress(libraryTracks).unlocked) {
    el("status").textContent = "";
    return;
  }

  const remote = name === "wave" ? await fetchRemoteWave(WAVE_QUEUE_SIZE, [], softRecentIds) : [];

  if (r !== revision || sessionId !== currentSessionId) return;

  const effectiveRecent = softRecentIds.length ? new Set([...recentPlayed, ...softRecentIds]) : recentPlayed;
  const result = buildPersonalizedBatch([...remote, ...waveCatalog()], waveSession.library,
    effectiveRecent, [], WAVE_QUEUE_SIZE, Math.random, listenedTracks, skippedTracks, unavailableWaveIds);

  if (r !== revision || sessionId !== currentSessionId) return;
  tracks = result;
  if (isShuffle && tracks.length > 1) {
    shuffleUpcoming(tracks, -1);
    index = 0;
  }
  render();

  if (name === "favorites" && tracks.length === 0) {
    el("status").textContent = "В Моих треках пока пусто. Сохраняйте треки из бота или плеера.";
  } else {
    el("status").textContent = tracks.length ? "" : "Пока нет треков.";
  }

  // Фоновая предзагрузка первых MP3 в буфер Web Audio
  const firstUrl = resolveTrackAudio(tracks[0]);
  if (firstUrl && !(API_BASE && firstUrl.startsWith(API_BASE + "/api/"))) loadAudioBuffer(firstUrl).catch(() => {});
}

el("wave-refresh")?.addEventListener("click", () => refreshWaveQueue().catch(showError));

for (const b of document.querySelectorAll("[data-list]")) {
  b.onclick = () => {
    if (b.dataset.list === "wave" && list === "wave") {
      refreshWaveQueue().catch(showError);
    } else {
      select(b.dataset.list).catch(showError);
    }
  };
}

el("next").onclick = () => {
  if (!tracks.length) return;
  haptic("light");
  if (index + 1 < tracks.length) {
    play(index + 1).catch(showError);
  } else if (repeatMode === "all") {
    play(0).catch(showError);
  } else if (list === "wave") {
    const sessionId = currentSessionId;
    refill().then(() => {
      if (sessionId !== currentSessionId) return;
      if (index + 1 < tracks.length) {
        play(index + 1).catch(showError);
      }
    }).catch(showError);
  }
};

el("prev").onclick = () => {
  if (!tracks.length) return;
  haptic("light");
  const curTime = getCurrentPlaybackTime();
  if (curTime > 3) {
    if (isBufferPlaying && currentDecodedBuffer) {
      playBufferSource(currentDecodedBuffer, 0, currentSessionId);
    } else if (audio.duration && !audio.paused) {
      audio.currentTime = 0;
    } else if (synth.isPlaying) {
      synth.currentTime = 0;
    } else {
      bufferPauseOffset = 0;
    }
    el("time").textContent = "0:00";
    el("seek").value = 0;
    setProgress(0);
    return;
  }
  if (index > 0) {
    play(index - 1).catch(showError);
  } else if (repeatMode === "all") {
    play(tracks.length - 1).catch(showError);
  } else {
    play(0).catch(showError);
  }
};

el("shuffle").onclick = () => {
  isShuffle = !isShuffle;
  updateShuffleIcon(isShuffle);
  if (isShuffle) {
    const isPlaying = document.body.classList.contains("playing");
    shuffleUpcoming(tracks, isPlaying ? index : -1);
    if (!isPlaying) index = 0;
  }
  render();
};

const repeatBtn = el("repeat");
if (repeatBtn) {
  repeatBtn.onclick = () => {
    if (repeatMode === "off") {
      repeatMode = "all";
    } else if (repeatMode === "all") {
      repeatMode = "one";
    } else {
      repeatMode = "off";
    }
    updateRepeatIcon(repeatMode);
  };
}

el("seek").oninput = e => {
  const dur = getCurrentTotalDuration();
  if (dur > 0) {
    setProgress(e.target.value);
    const newPos = (dur * e.target.value) / 100;
    if (isBufferPlaying && currentDecodedBuffer) {
      playBufferSource(currentDecodedBuffer, newPos, currentSessionId);
    } else if (audio.duration && audio.getAttribute("src")) {
      audio.currentTime = newPos;
      bufferPauseOffset = newPos;
    } else if (synth.isPlaying) {
      synth.currentTime = newPos;
    } else {
      bufferPauseOffset = newPos;
    }
    el("time").textContent = clock(newPos);
  }
};

el("volume").oninput = e => {
  currentVolume = e.target.value / 100;
  audio.volume = mediaElementSource ? 1 : currentVolume;
  if (masterGain && audioCtx) {
    masterGain.gain.setValueAtTime(currentVolume, audioCtx.currentTime);
  }
  synth.setVolume(currentVolume);
  visualizer.setVolume(currentVolume);
  try { localStorage.setItem("pr1zrak_volume", String(currentVolume)); } catch (_) {}
};
try { currentVolume = Math.max(0, Math.min(1, Number(localStorage.getItem("pr1zrak_volume") ?? 1) || 0)); } catch (_) {}
audio.volume = mediaElementSource ? 1 : currentVolume;
el("volume").value = currentVolume * 100;
visualizer.setVolume(currentVolume);
el("volume-toggle").onclick = () => {
  const open = document.querySelector(".top-volume").classList.toggle("open");
  el("volume-toggle").setAttribute("aria-expanded", String(open));
};
document.addEventListener("pointerdown", e => {
  if (!e.target.closest(".top-volume")) {
    document.querySelector(".top-volume").classList.remove("open");
    el("volume-toggle").setAttribute("aria-expanded", "false");
  }
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    el("appearance-panel").open = false;
    document.querySelector(".top-volume").classList.remove("open");
    el("volume-toggle").setAttribute("aria-expanded", "false");
    if (document.activeElement === el("volume")) el("volume").blur();
    if (el("search-history")) el("search-history").hidden = true;
    return;
  }
  if (e.target.closest("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]")) return;
  if (e.code === "Space") {
    e.preventDefault();
    togglePlayPause();
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    if (e.shiftKey) { el("next")?.click(); return; }
    const dur = getCurrentTotalDuration();
    if (dur > 0) {
      const pct = Math.min(100, ((getCurrentPlaybackTime() + 5) / dur) * 100);
      el("seek").value = pct;
      el("seek").dispatchEvent(new Event("input"));
    }
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    if (e.shiftKey) { el("prev")?.click(); return; }
    const dur = getCurrentTotalDuration();
    if (dur > 0) {
      const pct = Math.max(0, ((getCurrentPlaybackTime() - 5) / dur) * 100);
      el("seek").value = pct;
      el("seek").dispatchEvent(new Event("input"));
    }
  } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault();
    const nextPct = Math.max(0, Math.min(100, Number(el("volume").value) + (e.key === "ArrowUp" ? 5 : -5)));
    el("volume").value = nextPct;
    el("volume").dispatchEvent(new Event("input"));
  } else if (e.code === "KeyM") {
    e.preventDefault();
    if (currentVolume > 0) {
      el("volume").dataset.prevVol = String(Math.round(currentVolume * 100));
      el("volume").value = 0;
    } else {
      el("volume").value = el("volume").dataset.prevVol || "100";
    }
    el("volume").dispatchEvent(new Event("input"));
  } else if (e.code === "KeyL") {
    e.preventDefault();
    el("like")?.click();
  }
});

const soundModeEl = el("sound-mode");
if (soundModeEl) {
  soundModeEl.value = currentSoundMode;
  soundModeEl.addEventListener("change", () => {
    applySoundMode(soundModeEl.value, true);
    haptic("light");
    showToast(`Звук: ${SOUND_LABELS[currentSoundMode] || currentSoundMode}`);
  });
}
el("appearance-reset")?.addEventListener("click", () => {
  applySoundMode("studio", false);
  try { localStorage.removeItem(SOUND_MODE_KEY); } catch (_) {}
});


const searchInput = el("search-input");
const searchBtn = el("search-btn");
const searchHistoryEl = el("search-history");
const searchHistKey = `pr1zrak_search_hist_${uid}`;
let searchHistory = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(searchHistKey) || "[]");
    return Array.isArray(saved) ? saved.filter(v => typeof v === "string" && v.trim()).slice(0, 5) : [];
  } catch (_) { return []; }
})();

function saveSearchHistory(q) {
  const cleanQ = String(q || "").trim();
  if (!cleanQ) return;
  searchHistory = [cleanQ, ...searchHistory.filter(x => x.toLowerCase() !== cleanQ.toLowerCase())].slice(0, 5);
  try { localStorage.setItem(searchHistKey, JSON.stringify(searchHistory)); } catch (_) {}
}

function renderSearchHistory() {
  if (!searchHistoryEl) return;
  searchHistoryEl.replaceChildren();
  if (searchInput.value.trim() || !searchHistory.length) {
    searchHistoryEl.hidden = true;
    return;
  }
  for (const q of searchHistory) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.textContent = q;
    chip.onclick = () => {
      searchInput.value = q;
      searchHistoryEl.hidden = true;
      doSearch().catch(showError);
    };
    searchHistoryEl.append(chip);
  }
  searchHistoryEl.hidden = false;
}

let searchRequest;
const matches = el("matches");
const localResults = () => [...libraryTracks, ...SEARCH_RELEASES, ...SEED_CATALOG];
function showResults(results) {
  matches.hidden = true;
  if (searchHistoryEl) searchHistoryEl.hidden = true;
  ++revision;
  ++currentSessionId;
  stopCurrentAudio();
  tracks = results;
  index = 0;
  list = "search";
  refilling = selectingTracks = false;
  selectedTracks.clear();
  el("tab-search").style.display = "";
  for (const b of document.querySelectorAll("[data-list]")) {
    b.setAttribute("aria-pressed", String(b.dataset.list === list));
  }
  el("list-title").textContent = `Результаты поиска (${tracks.length})`;
  el("status").textContent = "";
  render();
}

async function fetchSearchProviders(q, signal) {
  const server = API_BASE ? api("search?q=" + encodeURIComponent(q), {signal})
    .then(res => (res?.ok ? res.json().catch(() => null) : null)).catch(() => null) : null;
  const previews = fetch("https://itunes.apple.com/search?term=" + encodeURIComponent(q) + "&entity=song&limit=30&country=RU",
    {signal}).then(res => (res.ok ? res.json().catch(() => null) : null)).catch(() => null);
  const [remote, data] = await Promise.all([server, previews]);
  const remoteRows = Array.isArray(remote) ? remote.map(attachTrackAudio) : [];
  const clips = Array.isArray(data?.results) ? data.results.filter(t => t?.trackId && /^https:\/\//i.test(t.previewUrl))
    .map(t => ({
      id: "global-" + t.trackId, artist: t.artistName || "Артист", title: t.trackName || q,
      is_preview:true, full_duration_sec:Math.round((t.trackTimeMillis || 30000) / 1000), duration_sec:29,
      cover_url:String(t.artworkUrl100 || "").replace("100x100bb","600x600bb") || DEFAULT_COVER,
      audio_url:t.previewUrl
    })) : [];
  return {remote, data, combined: [...remoteRows, ...clips]};
}

async function doSearch() {
  const query = searchInput.value.trim();
  if (!/[\p{L}\p{N}]/u.test(query)) {
    showToast("Введите название трека или имя артиста");
    return;
  }
  searchRequest?.abort();
  const request = searchRequest = new AbortController();
  const timeout = setTimeout(() => request.abort(), 6000);
  matches.hidden = true;
  if (searchHistoryEl) searchHistoryEl.hidden = true;
  const r = revision;
  searchBtn.textContent = "Ищу…";
  searchInput.blur();
  const local = localResults();
  let {remote, data, combined} = await fetchSearchProviders(query, request.signal);
  if (request !== searchRequest) { clearTimeout(timeout); return; }
  let results = rankSearch(query, local, combined);
  if (!results.length) {
    const flipped = flipLayout(query);
    if (flipped && flipped.toLowerCase() !== query.toLowerCase()) {
      const retry = await fetchSearchProviders(flipped, request.signal);
      if (request !== searchRequest) { clearTimeout(timeout); return; }
      results = rankSearch(flipped, local, retry.combined);
      if (results.length) {
        remote = retry.remote || remote;
        data = retry.data || data;
        showToast(`Показаны результаты для «${flipped}»`);
      }
    }
  }
  clearTimeout(timeout);
  if (request !== searchRequest) return;
  searchBtn.textContent = "Искать";
  if (r !== revision || !accessGranted || searchInput.value.trim() !== query) return;
  if (!results.length) {
    showToast(!data && !remote ? "Поиск недоступен. Проверьте соединение." : "Ничего не найдено. Уточните название.");
    return;
  }
  saveSearchHistory(query);
  showResults(results);
}

searchInput.addEventListener("focus", renderSearchHistory);
searchInput.addEventListener("input", () => {
  searchRequest?.abort();
  searchRequest = null;
  searchBtn.textContent = "Искать";
  matches.replaceChildren();
  const q = searchInput.value.trim();
  if (q) {
    if (searchHistoryEl) searchHistoryEl.hidden = true;
  } else {
    renderSearchHistory();
  }
  const hits = q.length >= 2 ? rankSearch(q, localResults()).slice(0,4) : [];
  for (const hit of hits) {
    const button = document.createElement("button");
    button.textContent = hit.artist + " — " + hit.title;
    button.onclick = () => {
      searchInput.value = hit.title;
      showResults([hit, ...hits.filter(t => t !== hit)]);
      play(0).catch(showError);
    };
    matches.append(button);
  }
  matches.hidden = !hits.length;
});
document.addEventListener("pointerdown", e => {
  if (!e.target.closest(".search-bar, #matches, #search-history")) {
    matches.hidden = true;
    if (searchHistoryEl) searchHistoryEl.hidden = true;
  }
});
searchBtn.addEventListener("click", doSearch);
searchInput.addEventListener("keydown", e => {
  if (e.key === "Escape") matches.hidden = true;
  if (e.key === "Enter" && !e.isComposing) doSearch();
});

const savingChoices = new Set();
el("like").onclick = () => saveChoice(current(), true);
async function saveChoice(t, toggleHeart) {
  if (!t || removingTracks || savingChoices.has(trackKey(t))) return;
  const saved = savedTrack(t);
  if (saved && !toggleHeart) return;
  savingChoices.add(trackKey(t));
  haptic("medium");
  el("like").disabled = true;
  try {
    ++libraryRevision;
    const id = saved ? null : catalogId(t);
    if (id && API_BASE && !await api("like", {method: "POST", body: JSON.stringify({id})})) {
      throw Error("Не удалось сохранить трек на сервере");
    }
    const track = {...(saved || t), starred: toggleHeart && !saved?.starred};
    if (id && API_BASE) track.fromBotProfile = true;
    if (!saved || track.starred) unskipTrack(track);
    ++libraryRevision;
    updateLibrary(mergeLibrary(libraryTracks, [track]));
    showToast(track.starred ? "В избранном" : saved ? "Убрано из избранного" : "Добавлено в мои треки");
    try { await libraryStore.save([track]); }
    catch (_) { showToast("Сохранено на устройстве. Синхронизация с Telegram ожидает подключения."); }
  } catch (e) {
    showError(e);
  } finally {
    savingChoices.delete(trackKey(t));
    el("like").disabled = !current();
  }
};

function showToast(text, duration = 2500) {
  const toast = el("toast");
  if (!toast) return;
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.remove("show");
  }, duration);
}

function openDownloadModal() {
  const t = current();
  if (!t) {
    showToast("⚠️ Сначала выберите трек");
    return;
  }
  const modal = el("dl-modal");
  const desc = el("modal-track-desc");
  if (desc) desc.textContent = `${t.artist} — ${t.title}`;
  if (modal) {
    modal.style.display = "flex";
    modal.setAttribute("aria-hidden", "false");
  }
}

function closeDownloadModal() {
  const modal = el("dl-modal");
  if (modal) {
    modal.style.display = "none";
    modal.setAttribute("aria-hidden", "true");
  }
}

async function triggerDirectDownload(track = null) {
  if (!await validateAccess()) return;
  const t = track?.id ? track : current();
  if (!t) return;
  closeDownloadModal();

  const audioUrl = resolveTrackAudio(t);
  if (t.is_preview) {
    showToast("Это превью. Полную версию можно найти в боте.");
    return;
  }
  if (!audioUrl && !Number.isInteger(t.id)) {
    showToast("Для этого трека нет публичного MP3. Аудиофайл доступен в чате бота.", 4500);
    return;
  }

  showToast("⏳ Сохраняю аудиофайл...");
  const extension = audioUrl ? new URL(audioUrl, location.href).pathname.match(/\.(mp3|m4a|ogg|wav)$/i)?.[0] || ".mp3" : ".mp3";
  const cleanFilename = `${t.artist} - ${t.title}`.replace(/[\\/:*?"<>|#]/g, "_").trim() + extension;
  if (audioUrl?.startsWith("https://") && !audioUrl.startsWith(API_BASE + "/api/") && tg?.downloadFile && tg.isVersionAtLeast?.("8.0") &&
      ["android", "ios", "tdesktop", "macos"].includes(tg.platform)) {
    try {
      tg.downloadFile({url: audioUrl, file_name: cleanFilename}, accepted =>
        showToast(accepted ? "Загрузка передана Telegram на устройстве" : "Скачивание отменено"));
      return;
    } catch (_) { /* Older clients use the browser download below. */ }
  }

  try {
    const response = audioUrl ? await fetchPlayerAudio(audioUrl) : await api("audio/" + t.id);
    if (!response.ok) throw new Error("fetch failed");
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = cleanFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
    showToast("Загрузка передана устройству");
  } catch (_) {
    showToast("Не удалось скачать файл. Проверьте соединение и повторите.", 4500);
  }
}

function triggerTelegramDownload() {
  const t = current();
  if (!t) return;
  closeDownloadModal();

  const code = telegramQuery(t.artist, t.title);
  const deepLink = `https://t.me/PR1ZRAKWORK_BOT?start=${code}`;
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(deepLink);
  } else {
    window.open(deepLink, "_blank");
  }
}

const dlBtn = el("download-tg");
if (dlBtn) dlBtn.onclick = () => triggerDirectDownload().catch(showError);

el("modal-close")?.addEventListener("click", closeDownloadModal);
el("dl-modal")?.addEventListener("click", e => {
  if (e.target === el("dl-modal")) closeDownloadModal();
});
el("btn-dl-device")?.addEventListener("click", triggerDirectDownload);
el("btn-dl-telegram")?.addEventListener("click", triggerTelegramDownload);

async function importLaunchTracks() {
  try {
    const imported = decodeHandoff(window.location.hash, uid);
    if (imported.length) {
      const before = libraryTracks;
      libraryTracks = mergeLibrary(libraryTracks, imported);
      libraryStore.cache(libraryTracks);
      const removed = before.filter(t => !libraryTracks.some(item => item.id === t.id)).map(t => t.id);
      const synced = await libraryStore.save(imported, removed);
      if (synced) {
        const fragment = new URLSearchParams(window.location.hash.slice(1));
        fragment.delete("library");
        history.replaceState(null, "", window.location.pathname + window.location.search + (fragment.size ? "#" + fragment : ""));
      }
      showToast(synced ? `Сохранено в Telegram: ${imported.length} треков` : "Треки сохранены на устройстве");
    }
  } catch (error) { showToast(error.message || "Не удалось сохранить импорт в облаке", 5000); }
  liked = new Set(libraryTracks.filter(t => t.starred === true).map(t => t.id));

}

async function init() {
  tg?.ready();
  tg?.expand();
  if (!await validateAccess()) return;
  if (tg) {
    tg.ready();
    tg.expand();
    if (tg.setHeaderColor) tg.setHeaderColor("#000000");
    if (tg.setBackgroundColor) tg.setBackgroundColor("#000000");
  }

  const saved = await libraryStore.load();
  let order;
  try { order = JSON.parse(localStorage.getItem(orderKey) || "[]"); } catch (_) { order = []; }
  libraryTracks = orderLibrary(saved.tracks, Array.isArray(order) ? order : []);
  if (saved.error) showToast("Облако недоступно. Загружена копия с устройства.", 4000);
  // Preserve the previous player's locally saved catalog favorites on upgrade.
  try {
    const migrationKey = `pr1zrak_legacy_migrated_${uid}`;
    if (!localStorage.getItem(migrationKey)) {
      const legacy = JSON.parse(localStorage.getItem("pr1zrak_favs") || "[]");
      const restored = [...SEED_CATALOG, ...SEARCH_RELEASES].filter(t => legacy.includes(t.id));
      if (restored.length && !libraryTracks.length) {
        libraryTracks = mergeLibrary(libraryTracks, restored);
        libraryStore.cache(libraryTracks);
        await libraryStore.save(restored);
      }
      localStorage.setItem(migrationKey, "1");
    }
  } catch (_) { /* Pending cloud writes will retry on the next launch. */ }
  await importLaunchTracks();

  await refreshLibrary();

  waveInitialized = true;
  await select("wave");
}

window.addEventListener("hashchange", async () => {
  el("appearance-panel").open = false;
  await importLaunchTracks();
  if (list === "favorites" || list === "hearts" || list === "wave") await select(list);
  else render();
});
function refreshActiveLists() {
  if (!accessGranted || document.hidden) return;
  refreshLibrary().catch(showError);
}
window.addEventListener("focus", refreshActiveLists);
document.addEventListener("visibilitychange", refreshActiveLists);
setInterval(refreshActiveLists, 10000);
init().catch(showError);
