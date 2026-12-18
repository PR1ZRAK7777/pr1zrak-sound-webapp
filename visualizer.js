export function makeVisualizer(auraCanvas, legacySpectrum = null, legacySleeve = null) {
  let ctx = null;
  let analyser = null;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  const aCtx = auraCanvas && auraCanvas.getContext ? auraCanvas.getContext("2d") : null;
  const VIRTUAL_SIZE = 340;
  const cx = VIRTUAL_SIZE / 2; // 170.0
  const cy = VIRTUAL_SIZE / 2; // 170.0

  let animFrame = null;
  let prevTime = performance.now();
  function syncCanvasSize() {
    if (!auraCanvas || !aCtx) return;
    const rect = auraCanvas.getBoundingClientRect();
    const size = Math.round(Math.min(rect.width, rect.height)) || 320;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelSize = Math.round(size * dpr);
    if (auraCanvas.width !== pixelSize || auraCanvas.height !== pixelSize) {
      auraCanvas.width = pixelSize;
      auraCanvas.height = pixelSize;
    }
    const scale = pixelSize / VIRTUAL_SIZE;
    aCtx.setTransform(scale, 0, 0, scale, 0, 0);
    startLoop();
  }

  syncCanvasSize();
  window.addEventListener("resize", syncCanvasSize);
  if (typeof ResizeObserver !== "undefined" && auraCanvas) {
    try {
      const ro = new ResizeObserver(() => syncCanvasSize());
      ro.observe(auraCanvas);
    } catch (_) {}
  }

  // Система 160 монохромных светящихся флюидных частиц-искр (80 строго симметричных пар)
  const PARTICLE_PAIRS = 80;
  const particles = [];
  for (let i = 0; i < PARTICLE_PAIRS; i++) {
    const baseAngle = (i / PARTICLE_PAIRS) * Math.PI * 2;
    const offset = (Math.random() - 0.5) * 16;
    const angVel = (Math.random() - 0.5) * 0.015;
    const sz = 0.8 + Math.random() * 1.8;
    const al = 0.35 + Math.random() * 0.65;
    particles.push({
      angle: baseAngle,
      dist: 72 + offset,
      baseOffset: offset,
      radialVel: 0,
      angularVel: angVel,
      size: sz,
      alpha: al
    });
    particles.push({
      angle: baseAngle + Math.PI,
      dist: 72 + offset,
      baseOffset: offset,
      radialVel: 0,
      angularVel: angVel,
      size: sz,
      alpha: al
    });
  }

  // Параметрическая сетка волнового кольца (26 полос x 144 точки = 3744 частицы)
  const BANDS = 26;
  const POINTS_PER_BAND = 144;
  const TWO_PI = Math.PI * 2;
  const cosU = new Float32Array(POINTS_PER_BAND);
  const sinU = new Float32Array(POINTS_PER_BAND);
  const u4 = new Float32Array(POINTS_PER_BAND);
  const u6 = new Float32Array(POINTS_PER_BAND);
  const u8 = new Float32Array(POINTS_PER_BAND);
  const binIdx = new Uint8Array(POINTS_PER_BAND);
  for (let p = 0; p < POINTS_PER_BAND; p++) {
    const u = (p / POINTS_PER_BAND) * TWO_PI;
    cosU[p] = Math.cos(u);
    sinU[p] = Math.sin(u);
    u4[p] = u * 4;
    u6[p] = u * 6;
    u8[p] = u * 8;
    binIdx[p] = Math.min(31, Math.floor(Math.abs(Math.sin(u * 2)) * 28));
  }
  const vArr = new Float32Array(BANDS);
  const bandCore = new Uint8Array(BANDS);
  const bandAlphaBase = new Float32Array(BANDS);
  const bandZBase = new Float32Array(BANDS);
  const bandCosVPi = new Float32Array(BANDS);
  for (let b = 0; b < BANDS; b++) {
    const v = (b / (BANDS - 1)) - 0.5;
    vArr[b] = v;
    bandCore[b] = Math.abs(v) < 0.18 ? 1 : 0;
    bandAlphaBase[b] = 1.0 - Math.abs(v) * 1.1;
    bandZBase[b] = Math.sin(v * Math.PI) * 10;
    bandCosVPi[b] = 0.9 + Math.cos(v * Math.PI);
  }

  let beatPhase = 0;
  let smoothedBass = 0;
  let isCurrentlyPlaying = false;
  let externalTimeGetter = null;
  let volume = 1;
  let visualVolume = 1;
  let rgb = "255, 255, 255";
  let intensity = 1, sensitivity = 1, speed = 1, sparks = true;
  const mark = document.getElementById("pulse-mark");

  let bins;
  function renderFrame(now) {
    if (!reduce.matches && !isCurrentlyPlaying && now - prevTime < 1000 / 24 && Math.abs(volume - visualVolume) < .001) {
      animFrame = requestAnimationFrame(renderFrame);
      return;
    }
    const dt = Math.min((now - prevTime) / 1000, 0.1);
    prevTime = now;
    visualVolume += (volume - visualVolume) * Math.min(1, dt * 10);

    // 1. Получение басовой энергии
    let bass = 0;
    let treble = 0;
    if (analyser && !reduce.matches && isCurrentlyPlaying) {
      if (bins?.length !== analyser.frequencyBinCount) bins = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(bins);
      const average = (start, end) => {
        let total = 0;
        for (let i = start; i < end; ++i) total += bins[i] || 0;
        return total / ((end - start) * 255);
      };
      const subEnergy = average(0, 4);
      const kickEnergy = average(4, 9);
      const trebleEnergy = average(20, 40);

      const rawBass = Math.max(subEnergy * 1.35, kickEnergy * 1.15);
      if (rawBass > 0.04) {
        bass = Math.min(1.0, rawBass);
        treble = trebleEnergy;
      }
    }

    // Если нет сигнала от analyser, но плеер активен — ритмическая физика битов (128 BPM)
    if (!analyser && isCurrentlyPlaying) {
      const curTime = externalTimeGetter ? externalTimeGetter() : (now / 1000);
      const bpm = 128;
      const beatFreq = bpm / 60; // ~2.133 Гц
      const beatProgress = (curTime * beatFreq) % 1;

      // Четкая атака бочки (Kick) на сильную долю и быстрый спад
      const kickImpulse = Math.max(0, Math.exp(-beatProgress * 7.5));
      const subRumble = Math.abs(Math.sin(curTime * Math.PI * 4)) * 0.28;
      bass = Math.min(1.0, kickImpulse * 0.90 + subRumble);
      treble = Math.abs(Math.sin(curTime * 14)) * 0.4;
    } else if (!isCurrentlyPlaying && bass === 0) {
      // Состояние покоя/паузы: спокойное дыхание кольца
      bass = (Math.sin(now / 750) + 1) * 0.08;
      treble = 0.04;
    }

    if (reduce.matches) bass = treble = 0;
    bass = Math.min(1, bass * visualVolume * intensity * sensitivity);
    treble *= visualVolume * intensity;
    // Плавное сглаживание: мгновенная атака удара, плавный спад
    if (bass > smoothedBass) {
      smoothedBass += (bass - smoothedBass) * 0.82; // взрывная атака
    } else {
      smoothedBass += (bass - smoothedBass) * 0.16; // естественное затухание
    }

    if (!reduce.matches) beatPhase += dt * speed * (2.0 + smoothedBass * 4.2);
    if (mark) {
      const strength = isCurrentlyPlaying && !reduce.matches ? smoothedBass : 0;
      mark.style.transform = "scaleY(" + (.72 + strength * .60) + ")";
    }

    // 2. Отрисовка круговой флюидной ауры на Canvas (340x340)
    if (aCtx && auraCanvas) {
      aCtx.clearRect(0, 0, VIRTUAL_SIZE, VIRTUAL_SIZE);
      aCtx.save();
      const auraScale = 0.76 + visualVolume * 0.24;
      aCtx.translate(cx, cy);
      aCtx.scale(auraScale, auraScale);
      aCtx.translate(-cx, -cy);

      // ДИНАМИЧЕСКИЙ РАДИУС АУРЫ: УВЕЛИЧИВАЕТСЯ ПОД БИТ!
      // В покое: 68px, при сильном басе: 96px (+41% расширение)
      // Гарантирует абсолютную центровку и достаточный запас до краев Canvas (340x340)
      const baseRadius = 68;
      const currentRadius = baseRadius + smoothedBass * 28;
      const ribbonWidth = 22 + smoothedBass * 12;

      // А. Фоновое мягкое неоновое белое свечение (Smoky White Bloom)
      // Внутри радиуса пустота, свечение снаружи
      const innerVoidR = Math.max(12, currentRadius * 0.45);
      const outerBloomR = Math.min(160, currentRadius * 1.48);
      const glowGrad = aCtx.createRadialGradient(cx, cy, innerVoidR, cx, cy, outerBloomR);
      glowGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
      glowGrad.addColorStop(0.35, `rgba(${rgb}, ${0.04 + smoothedBass * 0.09})`);
      glowGrad.addColorStop(0.68, `rgba(${rgb}, ${0.07 + smoothedBass * 0.17})`);
      glowGrad.addColorStop(0.92, `rgba(${rgb}, ${0.02 + smoothedBass * 0.06})`);
      glowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      aCtx.save();
      aCtx.fillStyle = glowGrad;
      aCtx.beginPath();
      aCtx.arc(cx, cy, outerBloomR, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.restore();

      // Внутренний ореол вокруг обложки/диска
      aCtx.save();
      aCtx.strokeStyle = `rgba(${rgb}, ${(0.18 + smoothedBass * 0.42) * (0.4 + visualVolume * 0.6)})`;
      aCtx.lineWidth = 1.6 + smoothedBass * 1.8;
      aCtx.beginPath();
      aCtx.arc(cx, cy, currentRadius * 0.56 + smoothedBass * 4, 0, TWO_PI);
      aCtx.stroke();
      aCtx.restore();

      // Б. Вспышки лучей (Radial Bloom Needles) при басовых ударах
      if (smoothedBass > 0.20) {
        const rayCount = 32;
        aCtx.save();
        const rayAlpha = Math.min(0.85, (smoothedBass - 0.20) * 1.15);
        const rInner = currentRadius + ribbonWidth * 0.38;
        const rOuter = Math.min(156, currentRadius + ribbonWidth * 0.48 + 6 + smoothedBass * 24);
        aCtx.lineCap = "round";
        // Мягкий внешний ореол без дорогого GPU shadowBlur
        aCtx.strokeStyle = `rgba(${rgb}, ${rayAlpha * 0.25})`;
        aCtx.lineWidth = 3.2;
        aCtx.beginPath();
        for (let r = 0; r < rayCount; r++) {
          const rayAngle = (r / rayCount) * TWO_PI + beatPhase * 0.06;
          const ca = Math.cos(rayAngle), sa = Math.sin(rayAngle);
          aCtx.moveTo(cx + ca * rInner, cy + sa * rInner);
          aCtx.lineTo(cx + ca * rOuter, cy + sa * rOuter);
        }
        aCtx.stroke();
        aCtx.strokeStyle = `rgba(${rgb}, ${rayAlpha})`;
        aCtx.lineWidth = 1.1;
        aCtx.beginPath();
        for (let r = 0; r < rayCount; r++) {
          const rayAngle = (r / rayCount) * TWO_PI + beatPhase * 0.06;
          const ca = Math.cos(rayAngle), sa = Math.sin(rayAngle);
          aCtx.moveTo(cx + ca * rInner, cy + sa * rInner);
          aCtx.lineTo(cx + ca * rOuter, cy + sa * rOuter);
        }
        aCtx.stroke();
        aCtx.restore();
      }

      // В. Отрисовка объёмной 3D-сетки флюидного волнового кольца (Particle Mesh Ribbon)
      // СТРОГО СИММЕТРИЧНЫЕ ЧЁТНЫЕ ГАРМОНИКИ (4, 6, 8): центр ауры ВСЕГДА в идеальном центре (cx, cy)
      const bp14 = beatPhase * 1.4;
      const bp18 = beatPhase * 1.8;
      const bp24 = beatPhase * 2.4;
      const bp30 = beatPhase * 3.0;
      const amp1 = 3.5 + smoothedBass * 9;
      const amp2 = 2.0 + smoothedBass * 6;
      const amp3 = 1.2 + smoothedBass * 4;
      const freqScale = (4 + smoothedBass * 10) / 255;
      const hasBins = Boolean(bins && isCurrentlyPlaying && !reduce.matches);
      const meshGlobalAlpha = (0.25 + visualVolume * 0.75) * (0.55 + intensity * 0.45);
      const sizePulse = 1 + smoothedBass * 0.22;

      aCtx.globalAlpha = meshGlobalAlpha;
      for (let b = 0; b < BANDS; b++) {
        const v = vArr[b];
        const bandOffset = v * ribbonWidth;
        const layerAlpha = Math.max(0.12, Math.min(1.0, bandAlphaBase[b] * (0.45 + smoothedBass * 0.55)));
        aCtx.fillStyle = bandCore[b] ? `rgba(${rgb}, ${layerAlpha})` : `rgba(${rgb}, ${layerAlpha * 0.8})`;
        const v16 = v * 1.6;
        const v22 = v * 2.2;
        const zBand = bandZBase[b];
        const pBase = bandCosVPi[b] * sizePulse;

        for (let p = 0; p < POINTS_PER_BAND; p++) {
          const w1 = Math.sin(u4[p] + bp24 + v16) * amp1;
          const w2 = Math.cos(u6[p] - bp18 + v22) * amp2;
          const w3 = Math.sin(u8[p] + bp30) * amp3;
          const freqWarp = hasBins ? bins[binIdx[p]] * freqScale : 0;
          const r = currentRadius + bandOffset + w1 + w2 + w3 + freqWarp;
          const z = Math.cos(u4[p] + bp14) * 12 + zBand;
          const depthScale = 1.0 + (z / 120);
          const radialScale = r * depthScale;
          const px = cx + cosU[p] * radialScale;
          const py = cy + sinU[p] * radialScale;
          const pSize = pBase * depthScale;
          aCtx.fillRect(px - pSize * 0.5, py - pSize * 0.5, pSize, pSize);
        }
      }

      // Г. Отрисовка флюидных монохромных частиц-искр (Blooming Sparks)
      aCtx.save();
      aCtx.globalAlpha = meshGlobalAlpha;
      const dt60 = dt * 60;
      const sparkStep = smoothedBass * 0.007;
      for (let i = 0; sparks && i < particles.length; i++) {
        const pt = particles[i];
        if (!reduce.matches) pt.angle += (pt.angularVel + sparkStep) * dt60 * speed;

        // Импульс от баса: частицы взрываются наружу
        if (smoothedBass > 0.18) {
          pt.radialVel += smoothedBass * 22 * dt;
        }

        pt.dist += pt.radialVel;
        pt.radialVel *= 0.90;

        const targetD = currentRadius + pt.baseOffset;
        pt.dist += (targetD - pt.dist) * 0.08;

        const cosA = Math.cos(pt.angle);
        const sinA = Math.sin(pt.angle);
        const px = cx + cosA * pt.dist;
        const py = cy + sinA * pt.dist;

        const pAlpha = Math.min(1.0, pt.alpha * (0.65 + smoothedBass * 0.65));
        const rDot = pt.size * (1 + smoothedBass * 0.35);
        aCtx.fillStyle = `rgba(${rgb}, ${pAlpha * 0.24})`;
        aCtx.beginPath();
        aCtx.arc(px, py, rDot * 2.1, 0, TWO_PI);
        aCtx.fill();
        aCtx.fillStyle = `rgba(${rgb}, ${pAlpha})`;
        aCtx.beginPath();
        aCtx.arc(px, py, rDot, 0, TWO_PI);
        aCtx.fill();

        if (smoothedBass > 0.38 && pt.dist > currentRadius + 5) {
          const tailLen = 3 + smoothedBass * 8;
          aCtx.strokeStyle = `rgba(${rgb}, ${pAlpha * 0.55})`;
          aCtx.lineWidth = 0.8;
          aCtx.beginPath();
          aCtx.moveTo(px, py);
          aCtx.lineTo(px + cosA * tailLen, py + sinA * tailLen);
          aCtx.stroke();
        }
      }
      aCtx.restore();

      // Д. Тёмная сердцевина ауры (Dark Void Core): глубокий космический чёрный центр
      // Гарантирует абсолютную чистоту центра без плеера и винила (полная прозрачность/чернота)
      const coreVoidRadius = currentRadius - ribbonWidth * 0.55;
      if (coreVoidRadius > 10) {
        aCtx.save();
        aCtx.globalCompositeOperation = "destination-out";
        aCtx.globalAlpha = 1;
        aCtx.fillStyle = "#000000";
        aCtx.beginPath();
        aCtx.arc(cx, cy, coreVoidRadius, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.restore();
      }
      aCtx.restore();
    }

    animFrame = !reduce.matches || Math.abs(volume - visualVolume) > .001
      ? requestAnimationFrame(renderFrame) : null;
  }

  function startLoop() {
    if (!animFrame) {
      prevTime = performance.now();
      animFrame = requestAnimationFrame(renderFrame);
    }
  }

  startLoop();
  reduce.addEventListener("change", startLoop);

  return {
    setVolume: value => {
      volume = Math.max(0, Math.min(1, Number(value) || 0));
      startLoop();
    },
    setPlaying: (playing, timeGetter = null) => {
      isCurrentlyPlaying = Boolean(playing);
      if (timeGetter) externalTimeGetter = timeGetter;
      startLoop();
    },
    setAppearance: (color, level, options = {}) => {
      sensitivity = (options.bass ?? 100) / 100;
      speed = (options.speed ?? 100) / 100;
      sparks = options.sparks !== "off";
      if (Array.isArray(color) && color.length === 3 && color.every(n => Number.isFinite(n) && n >= 0 && n <= 255))
        rgb = color.map(Math.round).join(", ");
      intensity = level === "calm" ? 0.55 : 1;
      startLoop();
    },
    start: async function (externalAudioCtx = null, externalAnalyser = null) {
      if (externalAudioCtx) ctx = externalAudioCtx;
      if (externalAnalyser) analyser = externalAnalyser;
      syncCanvasSize();
      startLoop();
    },
    stop: function () {
      if (animFrame) {
        cancelAnimationFrame(animFrame);
        animFrame = null;
      }
    }
  };
}
