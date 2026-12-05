/**
 * Fourier Acoustic & Music Spectrum Analyzer + Five Expressive Monograph Plates
 *
 * Part I — Universal Analytical Plates:
 *   FIG. 1 — Log-Frequency Rolling Spectrogram (C1 32.7 Hz – C9 8372 Hz, 8 octaves)
 *   FIG. 2 — Instantaneous Power Spectrum |X(f)| with parabolic sub-bin peak detection
 *   FIG. 3 — 12-Pitch-Class Tonal Chromagram (Z_12 instantaneous pitch folding)
 *
 * Part II — Expressive Harmonic Geometry Plates:
 *   PLATE 1 — Harmonic Stem Plot (discrete hairline stems + ink dots on log axis)
 *   PLATE 2 — Lissajous Counterpoint Knot (live dual-voice ratio + pure interval presets)
 *   PLATE 3 — Standing Wave & Harmonic String (normal modes sin(k*pi*x) superposition)
 *   PLATE 4 — Pitch-Class Ink Bloom & Modal Polygon (onset halo + sustained modal shape)
 *   PLATE 5 — XY Oscilloscope Music ("烨神" stereo audio L(t)->X, R(t)->Y vector scope)
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var F_MIN = 32.70319566257483;   // C1 (MIDI 24)
  var F_MAX = 8372.018089619156;   // C9 (MIDI 120) — exact 8 octaves
  var OCTAVES = 8;
  var LOG_RATIO = Math.log(F_MAX / F_MIN);

  var SPEC_COLS = 900;
  var SPEC_ROWS = 280;
  var DB_FLOOR = -96;
  var DB_CEIL = -14;
  var XY_PERIOD = 2048;
  var XY_FUNDAMENTAL = 55.0;       // A1 = 55 Hz fundamental for XY Oscilloscope Music

  var NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  var FIFTHS_ORDER = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];

  var BUILTIN = {
    1: { id: 1, title: 'Ⅰ · 毛毡钢琴与正弦铺底 (D Lydian)', mp3: '/assets/audio/fourier-1.mp3', mode: 'felt' },
    2: { id: 2, title: 'Ⅱ · 古典巴洛克双声部复调 (D minor)', mp3: '/assets/audio/fourier-2.mp3', mode: 'canon' },
    3: { id: 3, title: 'Ⅲ · 自然泛音列音景 (A2 = 110 Hz)', mp3: '/assets/audio/fourier-3.mp3', mode: 'drone' }
  };

  var LISSAJOUS_PRESETS = {
    '3:2':   { p: 3, q: 2, label: '3 : 2 · 纯五度' },
    '4:3':   { p: 4, q: 3, label: '4 : 3 · 纯四度' },
    '5:4':   { p: 5, q: 4, label: '5 : 4 · 大三度' },
    'sqrt2': { p: Math.SQRT2, q: 1, label: '√2 : 1 · 三全音（不闭合）' }
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function midiToHz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function hzToPitch(hz) {
    if (!(hz > 0)) return { name: '—', cents: 0, midi: 0, pc: 0 };
    var m = 69 + 12 * (Math.log(hz / 440) / Math.LN2);
    var m0 = Math.round(m);
    var cents = Math.round((m - m0) * 100);
    var pc = ((m0 % 12) + 12) % 12;
    var oct = Math.floor(m0 / 12) - 1;
    var sign = cents >= 0 ? '+' : '';
    return { name: NOTE_NAMES[pc] + oct, cents: sign + cents + '¢', midi: m0, pc: pc };
  }

  function approximateRatio(fHigh, fLow) {
    if (!(fHigh > 0 && fLow > 0)) return { p: 3, q: 2, text: '3 : 2' };
    var r = fHigh / fLow;
    while (r > 2.05) r *= 0.5;
    while (r < 0.98) r *= 2.0;
    var bestP = 1, bestQ = 1, bestErr = 99;
    for (var q = 1; q <= 8; q++) {
      var p = Math.round(r * q);
      if (p < 1 || p > 12) continue;
      var err = Math.abs(r - p / q);
      if (err < bestErr - 0.012) {
        bestErr = err;
        bestP = p;
        bestQ = q;
      }
    }
    if (bestErr < 0.045) {
      return { p: bestP, q: bestQ, text: bestP + ' : ' + bestQ };
    }
    return { p: r, q: 1, text: r.toFixed(2) + ' : 1' };
  }

  function formatClock(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var s = Math.floor(sec);
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  function parseColor(raw, fb) {
    if (!raw) return fb;
    var s = String(raw).trim();
    if (s.charAt(0) === '#') {
      var hex = s.slice(1);
      if (hex.length === 3) hex = hex.replace(/./g, '$&$&');
      if (hex.length >= 6) {
        return [
          parseInt(hex.slice(0, 2), 16),
          parseInt(hex.slice(2, 4), 16),
          parseInt(hex.slice(4, 6), 16)
        ];
      }
    }
    var m = s.match(/rgba?\(([^)]+)\)/i);
    if (m) {
      var p = m[1].trim().split(/[\s,\/]+/);
      if (p.length >= 3) return [parseFloat(p[0]) || 0, parseFloat(p[1]) || 0, parseFloat(p[2]) || 0];
    }
    return fb;
  }

  function lerpStops(stops, u) {
    u = clamp(u, 0, 1);
    for (var i = 0; i < stops.length - 1; i++) {
      var a = stops[i], b = stops[i + 1];
      if (u >= a[0] && u <= b[0]) {
        var t = (u - a[0]) / ((b[0] - a[0]) || 1);
        return [
          Math.round(a[1][0] + (b[1][0] - a[1][0]) * t),
          Math.round(a[1][1] + (b[1][1] - a[1][1]) * t),
          Math.round(a[1][2] + (b[1][2] - a[1][2]) * t)
        ];
      }
    }
    return stops[stops.length - 1][1];
  }

  function init() {
    var specCanvas = document.getElementById('spec-canvas');
    var fftCanvas = document.getElementById('fft-canvas');
    var chromaCanvas = document.getElementById('chroma-canvas');
    var seekCanvas = document.getElementById('seek-canvas');

    var stemCanvas = document.getElementById('stem-canvas');
    var lissCanvas = document.getElementById('lissajous-canvas');
    var stringCanvas = document.getElementById('string-canvas');
    var bloomCanvas = document.getElementById('bloom-canvas');
    var xyCanvas = document.getElementById('xy-canvas');

    if (!specCanvas || !fftCanvas || !chromaCanvas) return;

    var specCtx = specCanvas.getContext('2d');
    var fftCtx = fftCanvas.getContext('2d');
    var chromaCtx = chromaCanvas.getContext('2d');
    var seekCtx = seekCanvas ? seekCanvas.getContext('2d') : null;

    var stemCtx = stemCanvas ? stemCanvas.getContext('2d') : null;
    var lissCtx = lissCanvas ? lissCanvas.getContext('2d') : null;
    var stringCtx = stringCanvas ? stringCanvas.getContext('2d') : null;
    var bloomCtx = bloomCanvas ? bloomCanvas.getContext('2d') : null;
    var xyCtx = xyCanvas ? xyCanvas.getContext('2d') : null;

    var playBtn = document.getElementById('btn-play');
    var statusEl = document.getElementById('deck-status');
    var seekBar = document.getElementById('seek-bar');
    var seekTimeEl = document.getElementById('seek-time');
    var fileInput = document.getElementById('audio-file');
    var deckEl = document.getElementById('analyzer-deck');

    var specReadout = document.getElementById('spec-readout');
    var fftReadout = document.getElementById('fft-readout');
    var chromaReadout = document.getElementById('chroma-readout');
    var stemReadout = document.getElementById('stem-readout');
    var lissReadout = document.getElementById('lissajous-readout');
    var stringReadout = document.getElementById('string-readout');
    var bloomReadout = document.getElementById('bloom-readout');
    var xyReadout = document.getElementById('xy-readout');

    var trackBtns = document.querySelectorAll('[data-source-track]');
    var fftBtns = document.querySelectorAll('[data-fft-size]');
    var circleBtns = document.querySelectorAll('[data-circle-mode]');
    var lissBtns = document.querySelectorAll('[data-lissajous]');

    var oscPlayBtn = document.getElementById('osc-play-btn');
    var oscGlyphBtns = document.querySelectorAll('[data-osc-glyph]');
    var oscTermBtns = document.querySelectorAll('[data-osc-terms]');

    // Theme & colormap LUT
    var palette = {
      dark: true,
      bg: [22, 19, 15],
      accent: '#c8a869',
      accentRgb: [200, 168, 105],
      accentTint: 'rgba(200,168,105,0.14)',
      ink: '#e9e3d7',
      muted: '#8a8174',
      mutedRgb: [138, 129, 116],
      rule: 'rgba(233,227,215,0.12)',
      lut: new Uint8Array(256 * 3)
    };

    // Spectrogram ring buffer
    var specRing = new Uint8Array(SPEC_COLS * SPEC_ROWS);
    var ringHead = 0;
    var offCanvas = document.createElement('canvas');
    offCanvas.width = SPEC_COLS;
    offCanvas.height = SPEC_ROWS;
    var offCtx = offCanvas.getContext('2d');
    var offImg = offCtx.createImageData(SPEC_COLS, SPEC_ROWS);

    // Web Audio state
    var ctx = null;
    var analyser = null;
    var synthBus = null;
    var floatBins = new Float32Array(1024);
    var fftSize = 8192;
    var circleMode = 'fifths';

    // Playback state
    var sourceKind = 'builtin'; // 'builtin' | 'file' | 'osc'
    var currentTrack = 1;
    var playing = false;
    var synthTimers = [];
    var synthNodes = [];

    // Buffer playback state
    var activeBuffer = null;
    var activeBufferLabel = '';
    var bufferNode = null;
    var bufferOffset = 0;
    var bufferStartedAt = 0;
    var waveformPeaks = null;
    var mp3BufferCache = {};

    // Analysis & Expressive state
    var currentSpectrum = new Float32Array(SPEC_ROWS);
    for (var s0 = 0; s0 < SPEC_ROWS; s0++) currentSpectrum[s0] = DB_FLOOR;
    var chromaSmooth = new Float32Array(12);
    var prevChroma = new Float32Array(12);
    var detectedPeaks = [];

    // Expressive Plate 1–4 state
    var stemBaseHz = 110.0;
    var stemAmps = new Float32Array(12);     // k = 1..12 normalized [0..1]
    var lissMode = 'auto';                   // 'auto' | '3:2' | '4:3' | '5:4' | 'sqrt2'
    var coVoiceUpper = 440.0;
    var coVoiceLower = 293.66;
    var lissPhase = 0;
    var stringPhase = 0;
    var stringModes = new Float32Array(8);   // k = 1..8 amplitudes
    var noteBloom = new Float32Array(12);    // fast onset halo
    var modalTrace = new Float32Array(12);   // slow modal polygon memory

    // Expressive Plate 5 (XY Oscilloscope Music) state
    var fourierGlyphData = null;             // loaded from /assets/data/fourier-yeshen.json
    var oscPlaying = false;
    var oscGlyphChoice = '0';                // '0' (烨) | '1' (神) | 'cycle'
    var oscActiveIdx = 0;
    var oscTerms = 64;
    var oscCycleTimer = 0;
    var oscSource = null;
    var oscGain = null;
    var analyserX = null;
    var analyserY = null;
    var xyTimeL = new Float32Array(2048);
    var xyTimeR = new Float32Array(2048);
    var staticWaves = {};                    // cache key -> { x: Float32Array, y: Float32Array, brk: Uint8Array }

    // Hover probes
    var specHover = null;
    var fftHover = null;

    var dims = {
      spec: { w: 600, h: 280, dpr: 1 },
      fft: { w: 400, h: 250, dpr: 1 },
      chroma: { w: 320, h: 250, dpr: 1 },
      seek: { w: 500, h: 36, dpr: 1 },
      stem: { w: 400, h: 245, dpr: 1 },
      liss: { w: 400, h: 245, dpr: 1 },
      string: { w: 400, h: 245, dpr: 1 },
      bloom: { w: 400, h: 245, dpr: 1 },
      xy: { w: 600, h: 300, dpr: 1 }
    };

    function rgbaAccent(alpha) {
      var c = palette.accentRgb;
      return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + clamp(alpha, 0, 1).toFixed(3) + ')';
    }

    function rgbaMuted(alpha) {
      var c = palette.mutedRgb;
      return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + clamp(alpha, 0, 1).toFixed(3) + ')';
    }

    function refreshPalette() {
      var root = document.documentElement;
      var cs = global.getComputedStyle(root);
      var isLight = root.getAttribute('data-theme') === 'light';
      palette.dark = !isLight;
      palette.accent = cs.getPropertyValue('--accent').trim() || (isLight ? '#2c4a63' : '#c8a869');
      palette.accentRgb = parseColor(palette.accent, isLight ? [44, 74, 99] : [200, 168, 105]);
      palette.ink = cs.getPropertyValue('--ink').trim() || (isLight ? '#1b1a18' : '#e9e3d7');
      palette.muted = cs.getPropertyValue('--ink-muted').trim() || '#8a8174';
      palette.mutedRgb = parseColor(palette.muted, [138, 129, 116]);
      palette.rule = cs.getPropertyValue('--rule').trim() || 'rgba(128,128,128,0.15)';
      palette.accentTint = cs.getPropertyValue('--accent-tint').trim() || 'rgba(200,168,105,0.10)';
      palette.bg = parseColor(cs.getPropertyValue('--paper'), isLight ? [250, 248, 244] : [22, 19, 15]);

      var stops = isLight
        ? [
            [0.00, palette.bg],
            [0.18, [235, 236, 235]],
            [0.45, [156, 174, 188]],
            [0.74, [66, 98, 124]],
            [1.00, [24, 42, 58]]
          ]
        : [
            [0.00, palette.bg],
            [0.18, [39, 32, 23]],
            [0.48, [108, 86, 52]],
            [0.78, [200, 168, 105]],
            [1.00, [242, 234, 217]]
          ];

      for (var i = 0; i < 256; i++) {
        var u = Math.pow(i / 255, 1.15);
        var rgb = lerpStops(stops, u);
        palette.lut[i * 3] = rgb[0];
        palette.lut[i * 3 + 1] = rgb[1];
        palette.lut[i * 3 + 2] = rgb[2];
      }

      rebuildSpectrogramImage();
      renderAll();
    }

    function rebuildSpectrogramImage() {
      var data = offImg.data;
      var lut = palette.lut;
      for (var x = 0; x < SPEC_COLS; x++) {
        var col = (ringHead + x) % SPEC_COLS;
        var colOffset = col * SPEC_ROWS;
        for (var y = 0; y < SPEC_ROWS; y++) {
          var val = specRing[colOffset + (SPEC_ROWS - 1 - y)];
          var p = (y * SPEC_COLS + x) * 4;
          var c = val * 3;
          data[p] = lut[c];
          data[p + 1] = lut[c + 1];
          data[p + 2] = lut[c + 2];
          data[p + 3] = 255;
        }
      }
      offCtx.putImageData(offImg, 0, 0);
    }

    function pushSpectrogramColumn(colBytes) {
      var colOffset = ringHead * SPEC_ROWS;
      for (var r = 0; r < SPEC_ROWS; r++) specRing[colOffset + r] = colBytes[r];
      ringHead = (ringHead + 1) % SPEC_COLS;
      rebuildSpectrogramImage();
    }

    // Co-generated note hook for Expressive Plates
    function triggerNoteEvent(midi, strength) {
      var pc = ((Math.round(midi) % 12) + 12) % 12;
      noteBloom[pc] = Math.min(1, Math.max(noteBloom[pc], strength || 0.85));
      modalTrace[pc] = Math.min(1, Math.max(modalTrace[pc], (strength || 0.85) * 0.92));
    }

    function seedAnalyticalPreview(trackId) {
      specRing.fill(0);
      chromaSmooth.fill(0);
      noteBloom.fill(0);
      modalTrace.fill(0);
      currentSpectrum.fill(DB_FLOOR);
      detectedPeaks = [];

      var baseNotes = trackId === 1
        ? [62, 66, 69, 73, 76]
        : (trackId === 2 ? [50, 62, 65, 69] : [45]);

      var partials = trackId === 3
        ? [1, 2, 3, 4, 5, 6, 8, 9, 10, 12]
        : [1, 2, 3, 4, 5, 6];

      var col = new Uint8Array(SPEC_ROWS);
      for (var x = 0; x < SPEC_COLS; x++) {
        col.fill(0);
        var phase = x / SPEC_COLS;
        for (var ni = 0; ni < baseNotes.length; ni++) {
          var f0 = midiToHz(baseNotes[ni]);
          var active = trackId === 3 ? 1 : Math.max(0, Math.sin(phase * Math.PI * (2 + ni) + ni));
          if (active < 0.05) continue;
          for (var pi = 0; pi < partials.length; pi++) {
            var k = partials[pi];
            var fk = f0 * k;
            if (fk < F_MIN || fk > F_MAX) continue;
            var row = Math.round(((Math.log(fk / F_MIN)) / LOG_RATIO) * (SPEC_ROWS - 1));
            var amp = (trackId === 3 ? (0.85 / Math.pow(k, 0.72)) : (0.82 / Math.pow(k, 1.25))) *
                      (0.65 + 0.35 * Math.sin(phase * 12 + k));
            var v = clamp(Math.round(amp * 215 * active), 0, 240);
            for (var dr = -2; dr <= 2; dr++) {
              var rr = row + dr;
              if (rr >= 0 && rr < SPEC_ROWS) {
                var fall = dr === 0 ? v : (Math.abs(dr) === 1 ? (v * 0.58) | 0 : (v * 0.2) | 0);
                if (fall > col[rr]) col[rr] = fall;
              }
            }
          }
        }
        var off = x * SPEC_ROWS;
        for (var r = 0; r < SPEC_ROWS; r++) specRing[off + r] = col[r];
      }
      ringHead = 0;

      for (var r2 = 0; r2 < SPEC_ROWS; r2++) {
        var u = specRing[(SPEC_COLS - 1) * SPEC_ROWS + r2] / 255;
        currentSpectrum[r2] = DB_FLOOR + u * (DB_CEIL - DB_FLOOR);
      }

      // Seed expressive plates so idle state looks like a printed monograph plate
      stemBaseHz = trackId === 3 ? 110.0 : (trackId === 2 ? 146.83 : 293.66);
      for (var k2 = 0; k2 < 12; k2++) {
        var nOrder = k2 + 1;
        var pAmp = trackId === 3
          ? ([1, 2, 3, 4, 5, 6, 8, 9, 10, 12].indexOf(nOrder) >= 0 ? 0.92 / Math.pow(nOrder, 0.62) : 0.04)
          : 0.90 / Math.pow(nOrder, 1.15);
        stemAmps[k2] = pAmp;
        if (k2 < 8) stringModes[k2] = pAmp;
      }

      if (trackId === 1) {
        // D Lydian heptagon: D E F# G# A B C# -> pc 2, 4, 6, 8, 9, 11, 1
        [2, 6, 9, 1, 4, 11, 8].forEach(function (pc, idx) {
          var w = idx < 4 ? 0.85 - idx * 0.1 : 0.42;
          chromaSmooth[pc] = w;
          modalTrace[pc] = w;
          if (idx < 3) noteBloom[pc] = 0.55 - idx * 0.12;
        });
        coVoiceUpper = 440.0;
        coVoiceLower = 293.66;
      } else if (trackId === 2) {
        [2, 5, 9, 7, 10, 1].forEach(function (pc, idx) {
          var w = 0.85 - idx * 0.1;
          chromaSmooth[pc] = w;
          modalTrace[pc] = w;
        });
        coVoiceUpper = 440.0;
        coVoiceLower = 293.66;
      } else {
        chromaSmooth[9] = 1.0; chromaSmooth[4] = 0.62; chromaSmooth[1] = 0.42; chromaSmooth[7] = 0.28;
        modalTrace.set(chromaSmooth);
        noteBloom[9] = 0.65; noteBloom[4] = 0.40;
        coVoiceUpper = 330.0;
        coVoiceLower = 220.0;
      }

      detectPeaksFromLogSpectrum();
      rebuildSpectrogramImage();
      renderAll();
    }

    function resizeOne(canvas, c2d, slot) {
      if (!canvas || !c2d) return;
      var rect = canvas.getBoundingClientRect();
      var w = Math.max(10, Math.round(rect.width));
      var h = Math.max(10, Math.round(rect.height));
      var dpr = Math.min(global.devicePixelRatio || 1, 2);
      slot.w = w;
      slot.h = h;
      slot.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function resizeAll() {
      resizeOne(specCanvas, specCtx, dims.spec);
      resizeOne(fftCanvas, fftCtx, dims.fft);
      resizeOne(chromaCanvas, chromaCtx, dims.chroma);
      if (seekCanvas && seekBar && !seekBar.hidden) resizeOne(seekCanvas, seekCtx, dims.seek);
      resizeOne(stemCanvas, stemCtx, dims.stem);
      resizeOne(lissCanvas, lissCtx, dims.liss);
      resizeOne(stringCanvas, stringCtx, dims.string);
      resizeOne(bloomCanvas, bloomCtx, dims.bloom);
      resizeOne(xyCanvas, xyCtx, dims.xy);
      renderAll();
    }

    function ensureAudio() {
      if (!ctx) {
        var AC = global.AudioContext || global.webkitAudioContext;
        ctx = new AC();

        analyser = ctx.createAnalyser();
        analyser.fftSize = fftSize;
        analyser.smoothingTimeConstant = 0.76;
        floatBins = new Float32Array(analyser.frequencyBinCount);

        synthBus = ctx.createGain();
        synthBus.gain.value = 0.72;

        var delay = ctx.createDelay();
        delay.delayTime.value = 0.35;
        var fb = ctx.createGain();
        fb.gain.value = 0.28;
        var damp = ctx.createBiquadFilter();
        damp.type = 'lowpass';
        damp.frequency.value = 1600;
        var wet = ctx.createGain();
        wet.gain.value = 0.28;

        synthBus.connect(analyser);
        synthBus.connect(delay);
        delay.connect(damp);
        damp.connect(fb);
        fb.connect(delay);
        damp.connect(wet);
        wet.connect(analyser);

        analyser.connect(ctx.destination);

        // Dual-channel XY oscilloscope analysers
        analyserX = ctx.createAnalyser();
        analyserY = ctx.createAnalyser();
        analyserX.fftSize = 2048;
        analyserY.fftSize = 2048;
        xyTimeL = new Float32Array(analyserX.fftSize);
        xyTimeR = new Float32Array(analyserY.fftSize);
      }
      if (ctx.state === 'suspended') ctx.resume();
    }

    function stopSynth() {
      for (var i = 0; i < synthTimers.length; i++) clearInterval(synthTimers[i]);
      synthTimers = [];
      if (!ctx) {
        synthNodes = [];
        return;
      }
      var now = ctx.currentTime;
      for (var j = 0; j < synthNodes.length; j++) {
        var n = synthNodes[j];
        try {
          if (n.gain && n.gain.setTargetAtTime) n.gain.setTargetAtTime(0.0001, now, 0.06);
          if (n.stop) n.stop(now + 0.18);
        } catch (_) {}
      }
      synthNodes = [];
    }

    function stopBufferNode(recordProgress) {
      if (!bufferNode) return;
      if (recordProgress && ctx && activeBuffer) {
        bufferOffset = (bufferOffset + (ctx.currentTime - bufferStartedAt)) % activeBuffer.duration;
      }
      try {
        bufferNode.onended = null;
        bufferNode.stop();
        bufferNode.disconnect();
      } catch (_) {}
      bufferNode = null;
    }

    function stopOscilloscopeAudio() {
      if (oscCycleTimer) {
        clearInterval(oscCycleTimer);
        oscCycleTimer = 0;
      }
      oscPlaying = false;
      if (oscPlayBtn) {
        oscPlayBtn.textContent = '▶ 聆听字形声波';
        oscPlayBtn.classList.remove('is-playing');
      }
      if (oscGain && ctx) {
        try {
          oscGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06);
        } catch (_) {}
      }
      if (oscSource) {
        var oldSrc = oscSource;
        oscSource = null;
        setTimeout(function () {
          try { oldSrc.stop(); oldSrc.disconnect(); } catch (_) {}
        }, 180);
      }
    }

    function playHarmonicNote(midi, partials, p) {
      if (!ctx || !playing) return;
      var freq = midiToHz(midi);
      var delayMs = Math.max(0, Math.round((p.offset || 0) * 1000));
      setTimeout(function () {
        if (playing) {
          stemBaseHz = freq;
          triggerNoteEvent(midi, clamp((p.peak || 0.12) * 7.5, 0.35, 1.0));
        }
      }, delayMs);

      var now = ctx.currentTime + (p.offset || 0);
      var dur = p.decay || 2.6;
      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.peak || 0.13, now + (p.attack || 0.04));
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(p.cutoff || 1350, now);
      filter.frequency.exponentialRampToValueAtTime(p.endCutoff || 360, now + dur);

      env.connect(filter);
      filter.connect(synthBus);

      for (var i = 0; i < partials.length; i++) {
        var osc = ctx.createOscillator();
        var gNode = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * partials[i][0], now);
        gNode.gain.value = partials[i][1];
        osc.connect(gNode);
        gNode.connect(env);
        osc.start(now);
        osc.stop(now + dur + 0.05);
        synthNodes.push(osc);
      }
      synthNodes.push(env);
    }

    function startSynthMode(mode) {
      stopSynth();
      stopBufferNode(false);
      stopOscilloscopeAudio();

      if (mode === 'felt') {
        [38, 45, 54].forEach(function (m, idx) {
          var osc = ctx.createOscillator();
          var g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = midiToHz(m);
          g.gain.setValueAtTime(0.0001, ctx.currentTime);
          g.gain.linearRampToValueAtTime(idx === 2 ? 0.022 : 0.038, ctx.currentTime + 1.2);
          osc.connect(g);
          g.connect(synthBus);
          osc.start();
          synthNodes.push(osc, g);
        });
        coVoiceLower = midiToHz(38);
        var bars = [
          [[62, 0.00], [66, 0.76], [69, 1.52], [73, 2.28], [76, 3.04], [69, 4.00]],
          [[59, 0.00], [66, 0.76], [69, 1.52], [74, 2.28], [73, 3.20], [66, 4.00]],
          [[55, 0.00], [62, 0.76], [66, 1.52], [71, 2.28], [73, 3.04], [69, 4.00]],
          [[57, 0.00], [64, 0.76], [69, 1.52], [73, 2.28], [74, 3.20], [69, 4.00]]
        ];
        var partials = [[1, 1.0], [2, 0.34], [3, 0.12], [4, 0.05], [6, 0.018]];
        var bIdx = 0;
        var runBar = function () {
          var notes = bars[bIdx % bars.length];
          for (var i = 0; i < notes.length; i++) {
            var mNote = notes[i][0];
            setTimeout((function (mn) {
              return function () { if (playing) coVoiceUpper = midiToHz(mn); };
            })(mNote), Math.round(notes[i][1] * 1000));
            playHarmonicNote(mNote, partials, {
              offset: notes[i][1],
              attack: 0.045,
              decay: 3.2,
              peak: i === 0 ? 0.14 : 0.105,
              cutoff: 1200,
              endCutoff: 320
            });
          }
          bIdx++;
        };
        runBar();
        synthTimers.push(setInterval(runBar, 4900));
      } else if (mode === 'canon') {
        var upper = [62, 65, 69, 67, 65, 64, 62, 61, 62, 69, 67, 65, 64, 62, 64, 61];
        var lower = [50, 48, 46, 45, 43, 45, 46, 45, 38, 41, 43, 45, 46, 43, 45, 38];
        var step = 0;
        var tick = function () {
          var uMidi = upper[step % upper.length];
          var lMidi = lower[step % lower.length];
          coVoiceUpper = midiToHz(uMidi);
          playHarmonicNote(uMidi, [[1, 0.9], [2, 0.54], [3, 0.30], [4, 0.16], [5, 0.08]], {
            offset: 0, attack: 0.014, decay: 0.88, peak: 0.095, cutoff: 2300, endCutoff: 650
          });
          if (step % 2 === 0) {
            coVoiceLower = midiToHz(lMidi);
            playHarmonicNote(lMidi, [[1, 1.0], [2, 0.64], [3, 0.34], [4, 0.15]], {
              offset: 0, attack: 0.08, decay: 1.2, peak: 0.115, cutoff: 900, endCutoff: 350
            });
          }
          step++;
        };
        tick();
        synthTimers.push(setInterval(tick, 470));
      } else {
        var f0 = 110;
        stemBaseHz = f0;
        coVoiceLower = 110;
        coVoiceUpper = 165; // 3:2 fifth partial
        [1, 2, 3, 4, 5, 6, 8, 9, 10, 12].forEach(function (k, idx) {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          var lfo = ctx.createOscillator();
          var depth = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = f0 * k;
          var base = 0.085 / Math.pow(k, 0.82);
          gain.gain.setValueAtTime(0.0001, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(base, ctx.currentTime + 1.2 + idx * 0.18);
          lfo.frequency.value = 0.06 + k * 0.021;
          depth.gain.value = base * 0.68;
          lfo.connect(depth);
          depth.connect(gain.gain);
          osc.connect(gain);
          gain.connect(synthBus);
          osc.start();
          lfo.start();
          synthNodes.push(osc, lfo, gain);
        });
      }
    }

    function computeWaveformPeaks(buffer) {
      var ch = buffer.getChannelData(0);
      var buckets = 480;
      var out = new Float32Array(buckets);
      var step = Math.max(1, Math.floor(ch.length / buckets));
      var maxPeak = 0.001;
      for (var i = 0; i < buckets; i++) {
        var start = i * step;
        var end = Math.min(ch.length, start + step);
        var pk = 0;
        for (var j = start; j < end; j += 4) {
          var a = Math.abs(ch[j]);
          if (a > pk) pk = a;
        }
        out[i] = pk;
        if (pk > maxPeak) maxPeak = pk;
      }
      for (var k = 0; k < buckets; k++) out[k] /= maxPeak;
      return out;
    }

    function startBufferPlayback(offsetSec) {
      if (!ctx || !activeBuffer) return;
      stopSynth();
      stopBufferNode(false);
      stopOscilloscopeAudio();

      var dur = activeBuffer.duration || 1;
      bufferOffset = ((offsetSec % dur) + dur) % dur;

      var src = ctx.createBufferSource();
      src.buffer = activeBuffer;
      src.loop = true;
      src.connect(analyser);
      src.start(0, bufferOffset);
      bufferStartedAt = ctx.currentTime;
      bufferNode = src;
    }

    function tryLoadTrackBuffer(trackId) {
      if (trackId in mp3BufferCache) return Promise.resolve(mp3BufferCache[trackId]);
      if (!global.fetch) {
        mp3BufferCache[trackId] = null;
        return Promise.resolve(null);
      }
      var url = BUILTIN[trackId].mp3;
      return global.fetch(url, { method: 'HEAD', credentials: 'same-origin' })
        .then(function (headRes) {
          var ct = (headRes && headRes.headers && headRes.headers.get('content-type')) || '';
          if (!headRes || !headRes.ok || ct.indexOf('text/html') !== -1) {
            mp3BufferCache[trackId] = null;
            return null;
          }
          return global.fetch(url, { credentials: 'same-origin' })
            .then(function (r) { return r.arrayBuffer(); })
            .then(function (ab) {
              ensureAudio();
              return ctx.decodeAudioData(ab);
            })
            .then(function (buf) {
              mp3BufferCache[trackId] = buf;
              return buf;
            });
        })
        .catch(function () {
          mp3BufferCache[trackId] = null;
          return null;
        });
    }

    function updateDeckUI() {
      var mainActive = playing && !oscPlaying;
      if (playBtn) {
        playBtn.textContent = mainActive ? '❚❚ 冻结' : '▶ 分析播放';
        playBtn.classList.toggle('is-playing', mainActive);
      }
      for (var i = 0; i < trackBtns.length; i++) {
        var tid = parseInt(trackBtns[i].getAttribute('data-source-track'), 10);
        trackBtns[i].classList.toggle('is-active', sourceKind === 'builtin' && tid === currentTrack);
      }
      var showSeek = !!activeBuffer && !oscPlaying;
      if (seekBar) {
        var wasHidden = seekBar.hidden;
        seekBar.hidden = !showSeek;
        if (showSeek && wasHidden) resizeOne(seekCanvas, seekCtx, dims.seek);
      }
    }

    function setStatus(text) {
      if (statusEl) statusEl.textContent = text;
    }

    function selectBuiltinTrack(trackId, autoPlay) {
      if (!BUILTIN[trackId]) return;
      stopOscilloscopeAudio();
      sourceKind = 'builtin';
      currentTrack = trackId;
      stopSynth();
      stopBufferNode(false);
      activeBuffer = null;
      waveformPeaks = null;
      bufferOffset = 0;

      if (!autoPlay) {
        playing = false;
        setStatus('待命 · ' + BUILTIN[trackId].title);
        updateDeckUI();
        seedAnalyticalPreview(trackId);
        return;
      }

      ensureAudio();
      playing = true;
      specRing.fill(0);
      ringHead = 0;
      modalTrace.fill(0);
      rebuildSpectrogramImage();
      setStatus('正在加载 · ' + BUILTIN[trackId].title);
      updateDeckUI();

      tryLoadTrackBuffer(trackId).then(function (buf) {
        if (!playing || sourceKind !== 'builtin' || currentTrack !== trackId) return;
        if (buf) {
          activeBuffer = buf;
          activeBufferLabel = BUILTIN[trackId].title + ' (MP3)';
          waveformPeaks = computeWaveformPeaks(buf);
          setStatus('正在分析录音室音轨 · ' + BUILTIN[trackId].title);
          updateDeckUI();
          startBufferPlayback(0);
        } else {
          setStatus('正在分析实时泛音合成 · ' + BUILTIN[trackId].title);
          updateDeckUI();
          startSynthMode(BUILTIN[trackId].mode);
        }
      });
    }

    function loadLocalFile(file) {
      if (!file) return;
      ensureAudio();
      stopOscilloscopeAudio();
      stopSynth();
      stopBufferNode(false);
      playing = false;
      setStatus('正在本地解码 · ' + file.name + ' …');
      updateDeckUI();

      var reader = new FileReader();
      reader.onload = function () {
        ctx.decodeAudioData(reader.result).then(function (buf) {
          sourceKind = 'file';
          activeBuffer = buf;
          activeBufferLabel = file.name;
          waveformPeaks = computeWaveformPeaks(buf);
          bufferOffset = 0;
          specRing.fill(0);
          ringHead = 0;
          modalTrace.fill(0);
          rebuildSpectrogramImage();

          playing = true;
          setStatus('本地音频 · ' + file.name + ' (' + Math.round(buf.sampleRate / 100) / 10 + ' kHz)');
          updateDeckUI();
          startBufferPlayback(0);
        }).catch(function () {
          setStatus('无法解码该音频格式，请尝试 MP3 / WAV / FLAC / M4A');
        });
      };
      reader.readAsArrayBuffer(file);
    }

    function togglePlay() {
      if (oscPlaying) {
        stopOscilloscopeAudio();
        playing = false;
      }
      if (playing) {
        playing = false;
        stopSynth();
        stopBufferNode(true);
        setStatus('已冻结画面 · 移动鼠标可在图版上测量频率与音高');
        updateDeckUI();
        renderAll();
        return;
      }

      ensureAudio();
      if (sourceKind === 'osc') sourceKind = 'builtin';
      if (activeBuffer) {
        playing = true;
        setStatus('正在分析 · ' + activeBufferLabel);
        updateDeckUI();
        startBufferPlayback(bufferOffset);
      } else {
        selectBuiltinTrack(currentTrack, true);
      }
    }

    // =========================================================================
    // PLATE 5 — XY Oscilloscope Music Synthesis from fourier-yeshen.json
    // =========================================================================
    function buildGlyphWave(charIdx, maxTerms) {
      if (!fourierGlyphData || !fourierGlyphData.chars || !fourierGlyphData.chars[charIdx]) return null;
      var key = charIdx + ':' + maxTerms;
      if (staticWaves[key]) return staticWaves[key];

      var src = fourierGlyphData.chars[charIdx];
      var terms = src.terms;
      var m = Math.min(terms.length, maxTerms);
      var xs = new Float32Array(XY_PERIOD);
      var ys = new Float32Array(XY_PERIOD);
      var brk = new Uint8Array(XY_PERIOD);
      var bridges = src.bridges || [];

      var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (var n = 0; n < XY_PERIOD; n++) {
        var t = n / XY_PERIOD;
        var rx = 0, ry = 0;
        for (var j = 0; j < m; j++) {
          var f = terms[j][0];
          var cre = terms[j][1];
          var cim = terms[j][2];
          var ang = TAU * f * t;
          var ca = Math.cos(ang), sa = Math.sin(ang);
          rx += cre * ca - cim * sa;
          ry += cre * sa + cim * ca;
        }
        xs[n] = rx;
        ys[n] = ry;
        if (rx < minX) minX = rx;
        if (rx > maxX) maxX = rx;
        if (ry < minY) minY = ry;
        if (ry > maxY) maxY = ry;

        for (var b = 0; b < bridges.length; b++) {
          if (t >= bridges[b][0] && t < bridges[b][1]) { brk[n] = 1; break; }
        }
      }

      var cx = 0.5 * (minX + maxX);
      var cy = 0.5 * (minY + maxY);
      var scale = 1.65 / (Math.max(maxX - minX, maxY - minY) || 1);
      for (var i = 0; i < XY_PERIOD; i++) {
        xs[i] = (xs[i] - cx) * scale;
        ys[i] = -(ys[i] - cy) * scale; // invert Y for screen coordinates
      }

      var out = { x: xs, y: ys, brk: brk, char: src.char || (charIdx === 0 ? '烨' : '神') };
      staticWaves[key] = out;
      return out;
    }

    function startOscilloscopeVoice(charIdx) {
      if (!ctx || !fourierGlyphData) return;
      var wave = buildGlyphWave(charIdx, oscTerms);
      if (!wave) return;

      if (oscSource) {
        try { oscSource.stop(); oscSource.disconnect(); } catch (_) {}
        oscSource = null;
      }

      // Create stereo AudioBuffer: Left = X(t), Right = Y(t)
      var buf = ctx.createBuffer(2, XY_PERIOD, ctx.sampleRate);
      buf.getChannelData(0).set(wave.x);
      buf.getChannelData(1).set(wave.y);

      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      // Tune playback rate so 1 cycle = XY_FUNDAMENTAL (55 Hz, A1)
      src.playbackRate.value = (XY_FUNDAMENTAL * XY_PERIOD) / ctx.sampleRate;

      var splitter = ctx.createChannelSplitter(2);
      src.connect(splitter);
      splitter.connect(analyserX, 0);
      splitter.connect(analyserY, 1);

      // Gentle listening output (soft low-pass shelf so high harmonics feel warm)
      var toneFilter = ctx.createBiquadFilter();
      toneFilter.type = 'lowpass';
      toneFilter.frequency.value = 2400;

      oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      oscGain.gain.linearRampToValueAtTime(0.16, ctx.currentTime + 0.35);

      src.connect(toneFilter);
      toneFilter.connect(oscGain);
      oscGain.connect(analyser); // Also feeds universal STFT & stem plot!

      src.start();
      oscSource = src;
      oscActiveIdx = charIdx;
      stemBaseHz = XY_FUNDAMENTAL;

      if (xyReadout) {
        xyReadout.textContent = '正在发声绘字「' + wave.char + '」 · f₀ = 55.0 Hz (A1) · M = ' + oscTerms;
      }
      setStatus('示波器音乐 · 立体声波正在逆向绘制「' + wave.char + '」 (55 Hz × ' + oscTerms + ' 谐波)');
    }

    function toggleOscilloscopeMusic() {
      if (oscPlaying) {
        stopOscilloscopeAudio();
        playing = false;
        setStatus('示波器声波已停止');
        updateDeckUI();
        renderAll();
        return;
      }

      ensureAudio();
      stopSynth();
      stopBufferNode(true);

      sourceKind = 'osc';
      playing = true;
      oscPlaying = true;
      specRing.fill(0);
      ringHead = 0;
      rebuildSpectrogramImage();

      if (oscPlayBtn) {
        oscPlayBtn.textContent = '■ 停止声波';
        oscPlayBtn.classList.add('is-playing');
      }
      updateDeckUI();

      var startIdx = oscGlyphChoice === '1' ? 1 : 0;
      startOscilloscopeVoice(startIdx);

      if (oscGlyphChoice === 'cycle') {
        oscCycleTimer = setInterval(function () {
          if (!oscPlaying) return;
          startOscilloscopeVoice(oscActiveIdx === 0 ? 1 : 0);
        }, 4800);
      }
    }

    // --- Signal Analysis Step ---
    var tempCol = new Uint8Array(SPEC_ROWS);

    function detectPeaksFromLogSpectrum() {
      var peaks = [];
      for (var r = 4; r < SPEC_ROWS - 4; r++) {
        var v = currentSpectrum[r];
        if (v < -74) continue;
        if (v > currentSpectrum[r - 1] && v >= currentSpectrum[r + 1] &&
            v > currentSpectrum[r - 3] + 2.5 && v > currentSpectrum[r + 3] + 2.5) {
          var alpha = currentSpectrum[r - 1];
          var beta = v;
          var gamma = currentSpectrum[r + 1];
          var denom = alpha - 2 * beta + gamma;
          var delta = Math.abs(denom) > 1e-5 ? 0.5 * (alpha - gamma) / denom : 0;
          var exactRow = r + clamp(delta, -0.5, 0.5);
          var hz = F_MIN * Math.pow(F_MAX / F_MIN, exactRow / (SPEC_ROWS - 1));
          peaks.push({ row: exactRow, db: beta, hz: hz });
        }
      }
      peaks.sort(function (a, b) { return b.db - a.db; });
      var chosen = [];
      for (var i = 0; i < peaks.length && chosen.length < 4; i++) {
        var cand = peaks[i];
        var tooClose = false;
        for (var j = 0; j < chosen.length; j++) {
          if (Math.abs(cand.row - chosen[j].row) < 12) { tooClose = true; break; }
        }
        if (!tooClose) chosen.push(cand);
      }
      chosen.sort(function (a, b) { return a.hz - b.hz; });
      detectedPeaks = chosen;
    }

    function readDbAtHz(hz, nyquist, nBins) {
      if (!(hz > 0) || hz >= nyquist) return DB_FLOOR;
      var bf = (hz / nyquist) * nBins;
      var b0 = Math.floor(bf);
      if (b0 < 1 || b0 >= nBins - 1) return DB_FLOOR;
      return Math.max(floatBins[b0 - 1], floatBins[b0], floatBins[b0 + 1]);
    }

    function stepAnalysis(dt) {
      if (!analyser || !ctx) return;
      if (floatBins.length !== analyser.frequencyBinCount) {
        floatBins = new Float32Array(analyser.frequencyBinCount);
      }
      analyser.getFloatFrequencyData(floatBins);

      var nyquist = ctx.sampleRate / 2;
      var nBins = floatBins.length;

      // 1. Log-frequency spectrogram column
      for (var r = 0; r < SPEC_ROWS; r++) {
        var f = F_MIN * Math.pow(F_MAX / F_MIN, r / (SPEC_ROWS - 1));
        var binFloat = (f / nyquist) * nBins;
        var b0 = Math.floor(binFloat);
        var frac = binFloat - b0;
        var db = DB_FLOOR;
        if (b0 >= 0 && b0 < nBins - 1) {
          var fNext = F_MIN * Math.pow(F_MAX / F_MIN, (r + 1) / (SPEC_ROWS - 1));
          var b1 = Math.min(nBins - 1, Math.ceil((fNext / nyquist) * nBins));
          if (b1 > b0 + 1) {
            var maxDb = -140;
            for (var bk = b0; bk <= b1; bk++) if (floatBins[bk] > maxDb) maxDb = floatBins[bk];
            db = maxDb;
          } else {
            db = floatBins[b0] * (1 - frac) + floatBins[b0 + 1] * frac;
          }
        }
        if (!isFinite(db)) db = DB_FLOOR;
        currentSpectrum[r] = db;
        var norm = clamp((db - DB_FLOOR) / (DB_CEIL - DB_FLOOR), 0, 1);
        tempCol[r] = Math.round(norm * 255);
      }

      pushSpectrogramColumn(tempCol);

      // 2. Parabolic sub-bin peak detection
      var rawPeaks = [];
      var minBin = Math.max(2, Math.ceil((F_MIN / nyquist) * nBins));
      var maxBin = Math.min(nBins - 3, Math.floor((F_MAX / nyquist) * nBins));
      for (var bi = minBin; bi <= maxBin; bi++) {
        var v = floatBins[bi];
        if (v < -72) continue;
        if (v > floatBins[bi - 1] && v >= floatBins[bi + 1] &&
            v > floatBins[bi - 2] + 2.0 && v > floatBins[bi + 2] + 2.0) {
          var a = floatBins[bi - 1], b = v, g = floatBins[bi + 1];
          var den = a - 2 * b + g;
          var d = Math.abs(den) > 1e-5 ? 0.5 * (a - g) / den : 0;
          var exactHz = ((bi + clamp(d, -0.5, 0.5)) * nyquist) / nBins;
          var rowPos = ((Math.log(exactHz / F_MIN)) / LOG_RATIO) * (SPEC_ROWS - 1);
          rawPeaks.push({ hz: exactHz, db: b, row: rowPos });
        }
      }
      rawPeaks.sort(function (x, y) { return y.db - x.db; });
      var sel = [];
      for (var pi = 0; pi < rawPeaks.length && sel.length < 4; pi++) {
        var cnd = rawPeaks[pi];
        var clash = false;
        for (var pj = 0; pj < sel.length; pj++) {
          var semi = Math.abs(12 * Math.log(cnd.hz / sel[pj].hz) / Math.LN2);
          if (semi < 2.2) { clash = true; break; }
        }
        if (!clash) sel.push(cnd);
      }
      sel.sort(function (x, y) { return x.hz - y.hz; });
      detectedPeaks = sel;

      // Update fundamental & voice pair when playing buffer/file audio
      if (activeBuffer && detectedPeaks.length >= 1) {
        stemBaseHz = stemBaseHz * 0.85 + detectedPeaks[0].hz * 0.15;
        if (detectedPeaks.length >= 2) {
          coVoiceLower = detectedPeaks[0].hz;
          coVoiceUpper = detectedPeaks[1].hz;
        }
      }

      // Update harmonic stem amplitudes & standing-wave string mode amplitudes (with 200ms smoothing)
      var fFund = clamp(stemBaseHz, F_MIN, 1200);
      for (var hk = 1; hk <= 12; hk++) {
        var hDb = readDbAtHz(fFund * hk, nyquist, nBins);
        var hNorm = clamp((hDb - (DB_FLOOR + 12)) / (DB_CEIL - (DB_FLOOR + 12)), 0, 1);
        stemAmps[hk - 1] = stemAmps[hk - 1] * 0.82 + hNorm * 0.18;
        if (hk <= 8) {
          stringModes[hk - 1] = stringModes[hk - 1] * 0.84 + hNorm * 0.16;
        }
      }

      // 3. 12 Pitch-Class Chroma + Ink Bloom onset detection
      var rawChroma = new Float32Array(12);
      var bStart = Math.max(2, Math.floor((55 / nyquist) * nBins));
      var bEnd = Math.min(nBins - 1, Math.ceil((4186 / nyquist) * nBins));
      for (var k = bStart; k <= bEnd; k++) {
        var dbVal = floatBins[k];
        if (dbVal < -78) continue;
        var mag = Math.pow(10, (dbVal - DB_CEIL) / 26);
        var fk = (k * nyquist) / nBins;
        var midi = 69 + 12 * (Math.log(fk / 440) / Math.LN2);
        var nearest = Math.round(midi);
        var diff = Math.abs(midi - nearest);
        if (diff < 0.42) {
          var pc = ((nearest % 12) + 12) % 12;
          rawChroma[pc] += mag * (1 - diff / 0.42);
        }
      }
      var maxC = 0.0001;
      for (var ci = 0; ci < 12; ci++) if (rawChroma[ci] > maxC) maxC = rawChroma[ci];

      var bloomDecay = Math.exp(-dt / 0.42);
      var traceDecay = Math.exp(-dt / 2.6);
      for (var cj = 0; cj < 12; cj++) {
        var target = maxC > 0.015 ? rawChroma[cj] / maxC : 0;
        var nextSmooth = chromaSmooth[cj] * 0.80 + target * 0.20;
        // Detect spectral onset for uploaded MP3s too
        var flux = nextSmooth - prevChroma[cj];
        if (flux > 0.11 && target > 0.35) {
          noteBloom[cj] = Math.min(1, Math.max(noteBloom[cj], target));
        }
        prevChroma[cj] = nextSmooth;
        chromaSmooth[cj] = nextSmooth;

        noteBloom[cj] *= bloomDecay;
        modalTrace[cj] = Math.max(modalTrace[cj] * traceDecay, nextSmooth * 0.88);
      }

      // Read live stereo XY time-domain samples when oscilloscope voice is playing
      if (oscPlaying && analyserX && analyserY) {
        analyserX.getFloatTimeDomainData(xyTimeL);
        analyserY.getFloatTimeDomainData(xyTimeR);
      }
    }

    // =========================================================================
    // Renderers: Part I (FIG. 1–3)
    // =========================================================================
    function renderSpectrogram() {
      var w = dims.spec.w, h = dims.spec.h;
      var padR = 40;
      var plotW = Math.max(10, w - padR);
      specCtx.clearRect(0, 0, w, h);

      specCtx.drawImage(offCanvas, 0, 0, SPEC_COLS, SPEC_ROWS, 0, 0, plotW, h);

      specCtx.fillStyle = 'rgb(' + palette.bg[0] + ',' + palette.bg[1] + ',' + palette.bg[2] + ')';
      specCtx.fillRect(plotW, 0, padR, h);
      specCtx.strokeStyle = palette.rule;
      specCtx.lineWidth = 1;
      specCtx.beginPath();
      specCtx.moveTo(plotW + 0.5, 0);
      specCtx.lineTo(plotW + 0.5, h);
      specCtx.stroke();

      specCtx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      specCtx.textBaseline = 'middle';
      for (var oct = 1; oct < OCTAVES; oct++) {
        var y = Math.round(h * (1 - oct / OCTAVES)) + 0.5;
        specCtx.strokeStyle = palette.rule;
        specCtx.beginPath();
        specCtx.moveTo(0, y);
        specCtx.lineTo(plotW, y);
        specCtx.stroke();
        specCtx.fillStyle = palette.muted;
        specCtx.fillText('C' + (oct + 1), plotW + 7, y);
      }

      if (specHover && specHover.x < plotW) {
        var uY = 1 - clamp(specHover.y / h, 0, 1);
        var hz = F_MIN * Math.pow(F_MAX / F_MIN, uY);
        var pitch = hzToPitch(hz);
        var colIdx = (ringHead + Math.min(SPEC_COLS - 1, Math.floor((specHover.x / plotW) * SPEC_COLS))) % SPEC_COLS;
        var rowIdx = Math.min(SPEC_ROWS - 1, Math.round(uY * (SPEC_ROWS - 1)));
        var byteVal = specRing[colIdx * SPEC_ROWS + rowIdx];
        var estDb = (DB_FLOOR + (byteVal / 255) * (DB_CEIL - DB_FLOOR)).toFixed(1);

        specCtx.save();
        specCtx.strokeStyle = palette.accent;
        specCtx.lineWidth = 1;
        specCtx.setLineDash([4, 4]);
        specCtx.beginPath();
        specCtx.moveTo(0, specHover.y + 0.5);
        specCtx.lineTo(plotW, specHover.y + 0.5);
        specCtx.moveTo(specHover.x + 0.5, 0);
        specCtx.lineTo(specHover.x + 0.5, h);
        specCtx.stroke();
        specCtx.restore();

        if (specReadout) {
          specReadout.textContent = hz.toFixed(1) + ' Hz · ' + pitch.name + ' (' + pitch.cents + ') · ' + estDb + ' dB';
        }
      } else if (specReadout) {
        if (detectedPeaks.length) {
          var p0 = detectedPeaks[0];
          var pt = hzToPitch(p0.hz);
          specReadout.textContent = '主峰 ' + pt.name + ' · ' + p0.hz.toFixed(1) + ' Hz';
        } else {
          specReadout.textContent = 'C1 (32.7 Hz) – C9 (8372 Hz)';
        }
      }
    }

    function renderFFT() {
      var w = dims.fft.w, h = dims.fft.h;
      var padT = 26, padB = 24, padL = 10, padR = 10;
      var pw = Math.max(10, w - padL - padR);
      var ph = Math.max(10, h - padT - padB);
      fftCtx.clearRect(0, 0, w, h);

      fftCtx.font = '10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      fftCtx.textAlign = 'center';
      fftCtx.textBaseline = 'top';
      for (var oct = 1; oct < OCTAVES; oct++) {
        var x = Math.round(padL + (oct / OCTAVES) * pw) + 0.5;
        fftCtx.strokeStyle = palette.rule;
        fftCtx.lineWidth = 1;
        fftCtx.beginPath();
        fftCtx.moveTo(x, padT);
        fftCtx.lineTo(x, padT + ph);
        fftCtx.stroke();
        fftCtx.fillStyle = palette.muted;
        fftCtx.fillText('C' + (oct + 1), x, padT + ph + 6);
      }

      [-30, -60, -90].forEach(function (dbLine) {
        var u = (dbLine - DB_FLOOR) / (DB_CEIL - DB_FLOOR);
        var y = Math.round(padT + ph * (1 - u)) + 0.5;
        fftCtx.strokeStyle = palette.rule;
        fftCtx.beginPath();
        fftCtx.moveTo(padL, y);
        fftCtx.lineTo(padL + pw, y);
        fftCtx.stroke();
      });

      fftCtx.beginPath();
      for (var r = 0; r < SPEC_ROWS; r++) {
        var ux = r / (SPEC_ROWS - 1);
        var uy = clamp((currentSpectrum[r] - DB_FLOOR) / (DB_CEIL - DB_FLOOR), 0, 1);
        var sx = padL + ux * pw;
        var sy = padT + ph * (1 - uy);
        if (r === 0) fftCtx.moveTo(sx, sy);
        else fftCtx.lineTo(sx, sy);
      }
      fftCtx.strokeStyle = palette.accent;
      fftCtx.lineWidth = 1.35;
      fftCtx.stroke();

      fftCtx.lineTo(padL + pw, padT + ph);
      fftCtx.lineTo(padL, padT + ph);
      fftCtx.closePath();
      fftCtx.fillStyle = palette.accentTint;
      fftCtx.fill();

      fftCtx.font = '10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      fftCtx.textAlign = 'center';
      fftCtx.textBaseline = 'bottom';
      for (var i = 0; i < detectedPeaks.length; i++) {
        var pk = detectedPeaks[i];
        var px = padL + (pk.row / (SPEC_ROWS - 1)) * pw;
        var py = padT + ph * (1 - clamp((pk.db - DB_FLOOR) / (DB_CEIL - DB_FLOOR), 0, 1));
        var info = hzToPitch(pk.hz);

        fftCtx.fillStyle = palette.accent;
        fftCtx.beginPath();
        fftCtx.arc(px, py, 2.6, 0, TAU);
        fftCtx.fill();

        var labelX = clamp(px, padL + 26, padL + pw - 26);
        fftCtx.fillStyle = palette.ink;
        fftCtx.fillText(info.name + ' · ' + Math.round(pk.hz), labelX, Math.max(14, py - 6));
      }

      if (fftHover) {
        var uHover = clamp((fftHover.x - padL) / pw, 0, 1);
        var fHover = F_MIN * Math.pow(F_MAX / F_MIN, uHover);
        var pHover = hzToPitch(fHover);
        var rHover = Math.round(uHover * (SPEC_ROWS - 1));
        var dbHover = currentSpectrum[rHover];

        fftCtx.save();
        fftCtx.strokeStyle = palette.accent;
        fftCtx.setLineDash([3, 3]);
        fftCtx.beginPath();
        fftCtx.moveTo(fftHover.x + 0.5, padT);
        fftCtx.lineTo(fftHover.x + 0.5, padT + ph);
        fftCtx.stroke();
        fftCtx.restore();

        if (fftReadout) {
          fftReadout.textContent = fHover.toFixed(1) + ' Hz · ' + pHover.name + ' · ' + dbHover.toFixed(1) + ' dB';
        }
      } else if (fftReadout) {
        fftReadout.textContent = 'Δf = ' + ((ctx ? ctx.sampleRate : 48000) / fftSize).toFixed(1) + ' Hz';
      }
    }

    function renderChromagram() {
      var w = dims.chroma.w, h = dims.chroma.h;
      chromaCtx.clearRect(0, 0, w, h);

      var cx = w / 2, cy = h / 2;
      var radius = Math.max(30, Math.min(w, h) * 0.36);
      var order = circleMode === 'fifths' ? FIFTHS_ORDER : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

      chromaCtx.strokeStyle = palette.rule;
      chromaCtx.lineWidth = 1;
      [0.5, 1.0].forEach(function (scale) {
        chromaCtx.beginPath();
        chromaCtx.arc(cx, cy, radius * scale, 0, TAU);
        chromaCtx.stroke();
      });

      chromaCtx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      chromaCtx.textAlign = 'center';
      chromaCtx.textBaseline = 'middle';

      var pts = [];
      var sumX = 0, sumY = 0, sumW = 0;
      var strongestPc = -1, strongestVal = 0.08;

      for (var i = 0; i < 12; i++) {
        var pc = order[i];
        var angle = -Math.PI / 2 + (i / 12) * TAU;
        var cos = Math.cos(angle), sin = Math.sin(angle);

        chromaCtx.strokeStyle = palette.rule;
        chromaCtx.beginPath();
        chromaCtx.moveTo(cx, cy);
        chromaCtx.lineTo(cx + cos * radius, cy + sin * radius);
        chromaCtx.stroke();

        var val = clamp(chromaSmooth[pc], 0, 1);
        if (val > strongestVal) { strongestVal = val; strongestPc = pc; }

        chromaCtx.fillStyle = val > 0.38 ? palette.accent : palette.muted;
        chromaCtx.fillText(NOTE_NAMES[pc], cx + cos * (radius + 17), cy + sin * (radius + 17));

        var rMag = radius * (0.08 + 0.90 * val);
        pts.push([cx + cos * rMag, cy + sin * rMag, val]);
        sumX += cos * val;
        sumY += sin * val;
        sumW += val;
      }

      chromaCtx.beginPath();
      for (var j = 0; j < 12; j++) {
        if (j === 0) chromaCtx.moveTo(pts[j][0], pts[j][1]);
        else chromaCtx.lineTo(pts[j][0], pts[j][1]);
      }
      chromaCtx.closePath();
      chromaCtx.fillStyle = palette.accentTint;
      chromaCtx.fill();
      chromaCtx.strokeStyle = palette.accent;
      chromaCtx.lineWidth = 1.4;
      chromaCtx.stroke();

      for (var vIdx = 0; vIdx < 12; vIdx++) {
        var p = pts[vIdx];
        if (p[2] < 0.15) continue;
        chromaCtx.fillStyle = palette.accent;
        chromaCtx.beginPath();
        chromaCtx.arc(p[0], p[1], 1.6 + p[2] * 2.2, 0, TAU);
        chromaCtx.fill();
      }

      if (sumW > 0.2) {
        var tx = cx + (sumX / sumW) * radius * 0.85;
        var ty = cy + (sumY / sumW) * radius * 0.85;
        chromaCtx.strokeStyle = palette.ink;
        chromaCtx.lineWidth = 1;
        chromaCtx.beginPath();
        chromaCtx.moveTo(cx, cy);
        chromaCtx.lineTo(tx, ty);
        chromaCtx.stroke();
        chromaCtx.fillStyle = palette.ink;
        chromaCtx.beginPath();
        chromaCtx.arc(tx, ty, 2.5, 0, TAU);
        chromaCtx.fill();
      }

      if (chromaReadout) {
        var activeNames = [];
        for (var m = 0; m < 12; m++) {
          if (chromaSmooth[m] > 0.36) activeNames.push({ n: NOTE_NAMES[m], w: chromaSmooth[m] });
        }
        activeNames.sort(function (a, b) { return b.w - a.w; });
        chromaReadout.textContent = activeNames.length
          ? activeNames.slice(0, 5).map(function (x) { return x.n; }).join(' · ')
          : (strongestPc >= 0 ? NOTE_NAMES[strongestPc] : (circleMode === 'fifths' ? 'Circle of Fifths' : 'Chromatic'));
      }
    }

    // =========================================================================
    // Renderers: Part II (Expressive Monograph Plates 1–5)
    // =========================================================================

    // 1. Harmonic Stem Plot
    function renderStemPlot() {
      if (!stemCtx) return;
      var w = dims.stem.w, h = dims.stem.h;
      var padL = 18, padR = 18, padT = 26, padB = 28;
      var pw = Math.max(10, w - padL - padR);
      var ph = Math.max(10, h - padT - padB);
      var baseY = padT + ph;
      stemCtx.clearRect(0, 0, w, h);

      // Baseline & octave ticks
      stemCtx.strokeStyle = palette.rule;
      stemCtx.lineWidth = 1;
      stemCtx.beginPath();
      stemCtx.moveTo(padL, baseY + 0.5);
      stemCtx.lineTo(padL + pw, baseY + 0.5);
      stemCtx.stroke();

      stemCtx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
      stemCtx.textAlign = 'center';
      stemCtx.textBaseline = 'top';
      for (var oct = 1; oct < OCTAVES; oct++) {
        var ox = Math.round(padL + (oct / OCTAVES) * pw) + 0.5;
        stemCtx.strokeStyle = palette.rule;
        stemCtx.beginPath();
        stemCtx.moveTo(ox, baseY);
        stemCtx.lineTo(ox, baseY + 4);
        stemCtx.stroke();
        stemCtx.fillStyle = palette.muted;
        stemCtx.fillText('C' + (oct + 1), ox, baseY + 7);
      }

      var f0 = clamp(stemBaseHz, F_MIN, 1200);
      stemCtx.textBaseline = 'bottom';

      for (var k = 1; k <= 12; k++) {
        var fk = f0 * k;
        if (fk < F_MIN || fk > F_MAX) continue;
        var ux = Math.log(fk / F_MIN) / LOG_RATIO;
        var sx = Math.round(padL + ux * pw) + 0.5;
        var amp = clamp(stemAmps[k - 1], 0.03, 1);
        var sy = baseY - amp * ph * 0.90;

        // Ink opacity & weight scale with amplitude (restraint principle)
        var alpha = 0.16 + 0.80 * amp;
        stemCtx.strokeStyle = rgbaAccent(alpha);
        stemCtx.lineWidth = 0.85 + 0.65 * amp;
        stemCtx.beginPath();
        stemCtx.moveTo(sx, baseY);
        stemCtx.lineTo(sx, sy);
        stemCtx.stroke();

        stemCtx.fillStyle = rgbaAccent(Math.min(1, alpha + 0.12));
        stemCtx.beginPath();
        stemCtx.arc(sx, sy, 1.7 + 1.3 * amp, 0, TAU);
        stemCtx.fill();

        if (amp > 0.14 && (k <= 6 || k % 2 === 0)) {
          stemCtx.fillStyle = amp > 0.45 ? palette.ink : rgbaMuted(0.75);
          stemCtx.fillText(k === 1 ? 'f₀' : k + 'f₀', sx, sy - 5);
        }
      }

      if (stemReadout) {
        var pInfo = hzToPitch(f0);
        stemReadout.textContent = 'f₀ = ' + f0.toFixed(1) + ' Hz (' + pInfo.name + ')';
      }
    }

    // 2. Lissajous Counterpoint Knot
    function renderLissajous() {
      if (!lissCtx) return;
      var w = dims.liss.w, h = dims.liss.h;
      lissCtx.clearRect(0, 0, w, h);

      var cx = w / 2, cy = h / 2;
      var R = Math.max(24, Math.min(w, h) * 0.39);

      // Subtle crosshair & bounding box
      lissCtx.strokeStyle = palette.rule;
      lissCtx.lineWidth = 1;
      lissCtx.strokeRect(Math.round(cx - R) + 0.5, Math.round(cy - R) + 0.5, Math.round(R * 2), Math.round(R * 2));
      lissCtx.beginPath();
      lissCtx.moveTo(cx - R, cy + 0.5);
      lissCtx.lineTo(cx + R, cy + 0.5);
      lissCtx.moveTo(cx + 0.5, cy - R);
      lissCtx.lineTo(cx + 0.5, cy + R);
      lissCtx.stroke();

      var pRatio = 3, qRatio = 2, label = '3 : 2 · 纯五度';
      if (lissMode !== 'auto' && LISSAJOUS_PRESETS[lissMode]) {
        pRatio = LISSAJOUS_PRESETS[lissMode].p;
        qRatio = LISSAJOUS_PRESETS[lissMode].q;
        label = LISSAJOUS_PRESETS[lissMode].label;
      } else {
        var hi = Math.max(coVoiceUpper, coVoiceLower);
        var lo = Math.min(coVoiceUpper, coVoiceLower);
        var approx = approximateRatio(hi, lo);
        pRatio = approx.p;
        qRatio = approx.q;
        label = approx.text + ' (' + Math.round(hi) + ':' + Math.round(lo) + ' Hz)';
      }

      // Irrational ratios need more turns to reveal their non-closing lattice
      var turns = (pRatio === Math.SQRT2 || pRatio % 1 !== 0) ? 14 : Math.min(10, Math.max(2, qRatio * 2));
      var steps = 540;
      var span = turns * TAU;

      // Trailing echo curve + crisp foreground knot
      for (var pass = 0; pass < 2; pass++) {
        var phOff = lissPhase - (pass === 0 ? 0.26 : 0);
        lissCtx.beginPath();
        for (var i = 0; i <= steps; i++) {
          var th = (i / steps) * span;
          var x = cx + Math.sin(pRatio * th + phOff) * (R * 0.88);
          var y = cy - Math.sin(qRatio * th) * (R * 0.88);
          if (i === 0) lissCtx.moveTo(x, y);
          else lissCtx.lineTo(x, y);
        }
        lissCtx.strokeStyle = pass === 0 ? rgbaMuted(0.22) : rgbaAccent(0.86);
        lissCtx.lineWidth = pass === 0 ? 0.9 : 1.35;
        lissCtx.stroke();
      }

      // Current phase stylus dot
      var tipX = cx + Math.sin(lissPhase) * (R * 0.88);
      var tipY = cy;
      lissCtx.fillStyle = palette.accent;
      lissCtx.beginPath();
      lissCtx.arc(tipX, tipY, 2.5, 0, TAU);
      lissCtx.fill();

      if (lissReadout) lissReadout.textContent = label;
    }

    // 3. Standing Wave & Harmonic String
    function renderStandingString() {
      if (!stringCtx) return;
      var w = dims.string.w, h = dims.string.h;
      stringCtx.clearRect(0, 0, w, h);

      var padX = 24;
      var L = Math.max(20, w - padX * 2);
      var midY = h * 0.5;
      var maxAmp = h * 0.34;

      // Equilibrium string hairline
      stringCtx.strokeStyle = palette.rule;
      stringCtx.lineWidth = 1;
      stringCtx.beginPath();
      stringCtx.moveTo(padX, midY + 0.5);
      stringCtx.lineTo(padX + L, midY + 0.5);
      stringCtx.stroke();

      var samples = 128;
      var strongestK = 1, strongestA = 0;

      // Individual normal modes k = 1..8 (delicate ghost partials)
      for (var k = 1; k <= 8; k++) {
        var ak = clamp(stringModes[k - 1], 0, 1);
        if (ak > strongestA) { strongestA = ak; strongestK = k; }
        if (ak < 0.05) continue;

        var timeFactor = Math.cos(stringPhase * (0.65 + k * 0.38));
        stringCtx.beginPath();
        for (var s = 0; s <= samples; s++) {
          var u = s / samples;
          var y = midY - Math.sin(k * Math.PI * u) * timeFactor * (ak * maxAmp * 0.52);
          if (s === 0) stringCtx.moveTo(padX + u * L, y);
          else stringCtx.lineTo(padX + u * L, y);
        }
        stringCtx.strokeStyle = rgbaMuted(0.14 + 0.34 * ak);
        stringCtx.lineWidth = 0.85;
        stringCtx.stroke();
      }

      // Composite vibrating string superposition
      stringCtx.beginPath();
      var normSum = 0;
      for (var m = 0; m < 8; m++) normSum += stringModes[m];
      var scaleK = normSum > 1.3 ? 1.3 / normSum : 1;

      for (var i = 0; i <= samples; i++) {
        var ux = i / samples;
        var sum = 0;
        for (var k2 = 1; k2 <= 8; k2++) {
          var a2 = stringModes[k2 - 1];
          if (a2 < 0.02) continue;
          sum += a2 * Math.sin(k2 * Math.PI * ux) * Math.cos(stringPhase * (0.65 + k2 * 0.38));
        }
        var sy = midY - sum * scaleK * maxAmp * 0.78;
        if (i === 0) stringCtx.moveTo(padX + ux * L, sy);
        else stringCtx.lineTo(padX + ux * L, sy);
      }
      stringCtx.strokeStyle = palette.accent;
      stringCtx.lineWidth = 1.55;
      stringCtx.stroke();

      // Node markers for dominant harmonic + fixed bridge pins
      stringCtx.fillStyle = palette.ink;
      [0, 1].forEach(function (endU) {
        stringCtx.beginPath();
        stringCtx.arc(padX + endU * L, midY, 2.8, 0, TAU);
        stringCtx.fill();
      });

      if (strongestK > 1) {
        stringCtx.fillStyle = rgbaAccent(0.75);
        for (var nd = 1; nd < strongestK; nd++) {
          stringCtx.beginPath();
          stringCtx.arc(padX + (nd / strongestK) * L, midY, 1.9, 0, TAU);
          stringCtx.fill();
        }
      }

      if (stringReadout) {
        stringReadout.textContent = '主驻波阶 k = ' + strongestK + ' (' + (strongestK - 1) + ' 波节)';
      }
    }

    // 4. Pitch-Class Ink Bloom & Modal Polygon
    function renderPitchBloom() {
      if (!bloomCtx) return;
      var w = dims.bloom.w, h = dims.bloom.h;
      bloomCtx.clearRect(0, 0, w, h);

      var cx = w / 2, cy = h / 2;
      var R = Math.max(30, Math.min(w, h) * 0.35);
      var order = circleMode === 'fifths' ? FIFTHS_ORDER : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

      // Outer reference hairline ring
      bloomCtx.strokeStyle = palette.rule;
      bloomCtx.lineWidth = 1;
      bloomCtx.beginPath();
      bloomCtx.arc(cx, cy, R, 0, TAU);
      bloomCtx.stroke();

      var activeVerts = [];
      var activeLabels = [];

      bloomCtx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      bloomCtx.textAlign = 'center';
      bloomCtx.textBaseline = 'middle';

      for (var i = 0; i < 12; i++) {
        var pc = order[i];
        var ang = -Math.PI / 2 + (i / 12) * TAU;
        var vx = cx + Math.cos(ang) * R;
        var vy = cy + Math.sin(ang) * R;
        var trace = clamp(modalTrace[pc], 0, 1);
        var bloom = clamp(noteBloom[pc], 0, 1);

        if (trace > 0.24) {
          activeVerts.push({ x: vx, y: vy, w: trace });
          activeLabels.push({ name: NOTE_NAMES[pc], w: trace });
        }

        // Expanding ink halo when a note strikes
        if (bloom > 0.04) {
          var haloR = 4 + (1 - bloom) * 14;
          bloomCtx.strokeStyle = rgbaAccent(bloom * 0.65);
          bloomCtx.lineWidth = 1.1;
          bloomCtx.beginPath();
          bloomCtx.arc(vx, vy, haloR, 0, TAU);
          bloomCtx.stroke();
        }

        // Node dot on perimeter
        bloomCtx.fillStyle = trace > 0.24 ? rgbaAccent(0.35 + 0.65 * trace) : palette.rule;
        bloomCtx.beginPath();
        bloomCtx.arc(vx, vy, trace > 0.24 ? 2.4 + trace * 2.0 : 1.8, 0, TAU);
        bloomCtx.fill();

        var lx = cx + Math.cos(ang) * (R + 18);
        var ly = cy + Math.sin(ang) * (R + 18);
        bloomCtx.fillStyle = trace > 0.24 ? palette.ink : palette.muted;
        bloomCtx.fillText(NOTE_NAMES[pc], lx, ly);
      }

      // Connect active modal pitch classes into an inscribed chord/scale polygon
      if (activeVerts.length >= 2) {
        // Subtle internal chord diagonals
        bloomCtx.strokeStyle = rgbaMuted(0.18);
        bloomCtx.lineWidth = 0.75;
        bloomCtx.beginPath();
        for (var a = 0; a < activeVerts.length; a++) {
          for (var b = a + 1; b < activeVerts.length; b++) {
            bloomCtx.moveTo(activeVerts[a].x, activeVerts[a].y);
            bloomCtx.lineTo(activeVerts[b].x, activeVerts[b].y);
          }
        }
        bloomCtx.stroke();

        // Modal perimeter polygon
        bloomCtx.beginPath();
        for (var m = 0; m < activeVerts.length; m++) {
          if (m === 0) bloomCtx.moveTo(activeVerts[m].x, activeVerts[m].y);
          else bloomCtx.lineTo(activeVerts[m].x, activeVerts[m].y);
        }
        bloomCtx.closePath();
        bloomCtx.fillStyle = palette.accentTint;
        bloomCtx.fill();
        bloomCtx.strokeStyle = rgbaAccent(0.88);
        bloomCtx.lineWidth = 1.4;
        bloomCtx.stroke();
      }

      if (bloomReadout) {
        var shapeNames = { 3: '三和弦三角形', 4: '七和弦四边形', 5: '五声五边形', 6: '六音六边形', 7: '七声调式七边形' };
        var nV = activeVerts.length;
        bloomReadout.textContent = shapeNames[nV] || (nV > 0 ? nV + ' 音活跃几何形' : '等待音符点亮');
      }
    }

    // 5. XY Oscilloscope Music ("烨神" Vector Scope)
    function renderXYOscilloscope() {
      if (!xyCtx) return;
      var w = dims.xy.w, h = dims.xy.h;
      xyCtx.clearRect(0, 0, w, h);

      // Subtle oscilloscope graticule crosshair & ticks
      var midX = Math.round(w * 0.5) + 0.5;
      var midY = Math.round(h * 0.5) + 0.5;
      xyCtx.strokeStyle = palette.rule;
      xyCtx.lineWidth = 1;
      xyCtx.beginPath();
      xyCtx.moveTo(16, midY);
      xyCtx.lineTo(w - 16, midY);
      xyCtx.moveTo(midX, 14);
      xyCtx.lineTo(midX, h - 14);
      xyCtx.stroke();

      if (oscPlaying && analyserX && analyserY) {
        // Plot REAL live stereo audio samples (Left -> X, Right -> Y)!
        var scale = Math.min(w * 0.42, h * 0.44);
        xyCtx.lineCap = 'round';
        xyCtx.lineJoin = 'round';
        var len = xyTimeL.length;

        // Draw segmented beam so fast pen-lift jumps look fainter like a true CRT beam
        for (var i = 1; i < len; i++) {
          var x0 = midX + xyTimeL[i - 1] * scale;
          var y0 = midY + xyTimeR[i - 1] * scale;
          var x1 = midX + xyTimeL[i] * scale;
          var y1 = midY + xyTimeR[i] * scale;
          var dist = Math.hypot(x1 - x0, y1 - y0);
          var dwellAlpha = clamp(0.88 / (1 + dist * 0.085), 0.06, 0.88);
          xyCtx.strokeStyle = rgbaAccent(dwellAlpha);
          xyCtx.lineWidth = dist > 14 ? 0.65 : 1.35;
          xyCtx.beginPath();
          xyCtx.moveTo(x0, y0);
          xyCtx.lineTo(x1, y1);
          xyCtx.stroke();
        }
        return;
      }

      // Idle / Static Monograph Vector Preview (draws selected character or side-by-side pair)
      if (!fourierGlyphData) {
        xyCtx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
        xyCtx.fillStyle = palette.muted;
        xyCtx.textAlign = 'center';
        xyCtx.fillText('正在载入「烨神」傅里叶相量数据…', w * 0.5, h * 0.5);
        return;
      }

      var indices = oscGlyphChoice === 'cycle' ? [0, 1] : [parseInt(oscGlyphChoice, 10) || 0];
      var s = Math.min(w / (indices.length === 2 ? 4.4 : 2.5), h * 0.43);

      for (var c = 0; c < indices.length; c++) {
        var wave = buildGlyphWave(indices[c], oscTerms);
        if (!wave) continue;
        var ox = indices.length === 2 ? w * (c === 0 ? 0.31 : 0.69) : w * 0.5;
        var oy = h * 0.5;

        // Continuous faint electron-beam bridge path
        xyCtx.beginPath();
        for (var n = 0; n < XY_PERIOD; n++) {
          var bx = ox + wave.x[n] * s;
          var by = oy + wave.y[n] * s;
          if (n === 0) xyCtx.moveTo(bx, by);
          else xyCtx.lineTo(bx, by);
        }
        xyCtx.closePath();
        xyCtx.strokeStyle = rgbaMuted(0.18);
        xyCtx.lineWidth = 0.7;
        xyCtx.stroke();

        // Foreground calligraphic XY vector trace
        xyCtx.beginPath();
        for (var k = 0; k < XY_PERIOD; k++) {
          var px = ox + wave.x[k] * s;
          var py = oy + wave.y[k] * s;
          if (k === 0 || wave.brk[k]) xyCtx.moveTo(px, py);
          else xyCtx.lineTo(px, py);
        }
        xyCtx.strokeStyle = rgbaAccent(0.86);
        xyCtx.lineWidth = 1.4;
        xyCtx.stroke();
      }

      if (xyReadout && !oscPlaying) {
        var gLabel = oscGlyphChoice === 'cycle' ? '烨 · 神' : (oscGlyphChoice === '1' ? '神' : '烨');
        xyReadout.textContent = '静态预览「' + gLabel + '」 · M = ' + oscTerms + ' 谐波（点上方按钮可听声波绘字）';
      }
    }

    function renderSeekBar() {
      if (!seekCtx || !activeBuffer || !waveformPeaks || !seekBar || seekBar.hidden) return;
      var w = dims.seek.w, h = dims.seek.h;
      seekCtx.clearRect(0, 0, w, h);

      var dur = activeBuffer.duration || 1;
      var pos = playing && ctx ? (bufferOffset + (ctx.currentTime - bufferStartedAt)) % dur : bufferOffset;
      var progress = clamp(pos / dur, 0, 1);

      var n = waveformPeaks.length;
      var mid = h / 2;
      for (var i = 0; i < n; i++) {
        var u = i / n;
        var x = Math.round(u * w) + 0.5;
        var amp = Math.max(1.5, waveformPeaks[i] * (h * 0.44));
        seekCtx.strokeStyle = u <= progress ? palette.accent : palette.rule;
        seekCtx.lineWidth = 1;
        seekCtx.beginPath();
        seekCtx.moveTo(x, mid - amp);
        seekCtx.lineTo(x, mid + amp);
        seekCtx.stroke();
      }

      var px = Math.round(progress * w) + 0.5;
      seekCtx.strokeStyle = palette.ink;
      seekCtx.lineWidth = 1.2;
      seekCtx.beginPath();
      seekCtx.moveTo(px, 2);
      seekCtx.lineTo(px, h - 2);
      seekCtx.stroke();

      if (seekTimeEl) seekTimeEl.textContent = formatClock(pos) + ' / ' + formatClock(dur);
    }

    function renderAll() {
      renderSpectrogram();
      renderFFT();
      renderChromagram();
      renderStemPlot();
      renderLissajous();
      renderStandingString();
      renderPitchBloom();
      renderXYOscilloscope();
      renderSeekBar();
    }

    var lastNow = 0;
    var reducedMotion = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);

    function loop(now) {
      requestAnimationFrame(loop);
      if (document.hidden) return;
      var dt = lastNow ? Math.min(0.08, (now - lastNow) / 1000) : 0.016;
      lastNow = now;

      if (playing) {
        lissPhase += dt * 0.52;
        stringPhase += dt * 2.1;
        stepAnalysis(dt);
        renderAll();
      } else if (!reducedMotion && lissMode !== 'auto') {
        // Gentle motion when exploring Lissajous interval presets while paused
        lissPhase += dt * 0.45;
        renderLissajous();
      }
    }

    // --- Event Bindings ---
    if (playBtn) playBtn.addEventListener('click', togglePlay);

    for (var i = 0; i < trackBtns.length; i++) {
      trackBtns[i].addEventListener('click', function () {
        var tid = parseInt(this.getAttribute('data-source-track'), 10);
        selectBuiltinTrack(tid, true);
      });
    }

    for (var fi = 0; fi < fftBtns.length; fi++) {
      fftBtns[fi].addEventListener('click', function () {
        var nextSize = parseInt(this.getAttribute('data-fft-size'), 10);
        if (!nextSize) return;
        fftSize = nextSize;
        if (analyser) analyser.fftSize = fftSize;
        for (var j = 0; j < fftBtns.length; j++) {
          fftBtns[j].classList.toggle('is-active', fftBtns[j] === this);
        }
        renderFFT();
      });
    }

    for (var ci = 0; ci < circleBtns.length; ci++) {
      circleBtns[ci].addEventListener('click', function () {
        circleMode = this.getAttribute('data-circle-mode') || 'fifths';
        for (var j = 0; j < circleBtns.length; j++) {
          circleBtns[j].classList.toggle('is-active', circleBtns[j] === this);
        }
        renderChromagram();
        renderPitchBloom();
      });
    }

    for (var li = 0; li < lissBtns.length; li++) {
      lissBtns[li].addEventListener('click', function () {
        lissMode = this.getAttribute('data-lissajous') || 'auto';
        for (var j = 0; j < lissBtns.length; j++) {
          lissBtns[j].classList.toggle('is-active', lissBtns[j] === this);
        }
        renderLissajous();
      });
    }

    if (oscPlayBtn) {
      oscPlayBtn.addEventListener('click', toggleOscilloscopeMusic);
    }

    for (var gi = 0; gi < oscGlyphBtns.length; gi++) {
      oscGlyphBtns[gi].addEventListener('click', function () {
        oscGlyphChoice = this.getAttribute('data-osc-glyph') || '0';
        for (var j = 0; j < oscGlyphBtns.length; j++) {
          oscGlyphBtns[j].classList.toggle('is-active', oscGlyphBtns[j] === this);
        }
        if (oscPlaying) {
          if (oscCycleTimer) { clearInterval(oscCycleTimer); oscCycleTimer = 0; }
          if (oscGlyphChoice === 'cycle') {
            startOscilloscopeVoice(0);
            oscCycleTimer = setInterval(function () {
              if (oscPlaying) startOscilloscopeVoice(oscActiveIdx === 0 ? 1 : 0);
            }, 4800);
          } else {
            startOscilloscopeVoice(parseInt(oscGlyphChoice, 10) || 0);
          }
        } else {
          renderXYOscilloscope();
        }
      });
    }

    for (var ti = 0; ti < oscTermBtns.length; ti++) {
      oscTermBtns[ti].addEventListener('click', function () {
        oscTerms = parseInt(this.getAttribute('data-osc-terms'), 10) || 64;
        for (var j = 0; j < oscTermBtns.length; j++) {
          oscTermBtns[j].classList.toggle('is-active', oscTermBtns[j] === this);
        }
        if (oscPlaying) startOscilloscopeVoice(oscActiveIdx);
        else renderXYOscilloscope();
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', function () {
        if (this.files && this.files[0]) loadLocalFile(this.files[0]);
      });
    }

    function onDragOver(e) {
      e.preventDefault();
      if (deckEl) deckEl.classList.add('is-dragover');
    }
    function onDragLeave() {
      if (deckEl) deckEl.classList.remove('is-dragover');
    }
    function onDrop(e) {
      e.preventDefault();
      if (deckEl) deckEl.classList.remove('is-dragover');
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) loadLocalFile(files[0]);
    }
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('dragleave', onDragLeave);
    document.addEventListener('drop', onDrop);

    if (seekCanvas) {
      seekCanvas.addEventListener('pointerdown', function (e) {
        if (!activeBuffer) return;
        var rect = seekCanvas.getBoundingClientRect();
        var u = clamp((e.clientX - rect.left) / (rect.width || 1), 0, 1);
        bufferOffset = u * activeBuffer.duration;
        if (playing) {
          ensureAudio();
          startBufferPlayback(bufferOffset);
        } else {
          renderSeekBar();
        }
      });
    }

    specCanvas.addEventListener('pointermove', function (e) {
      var rect = specCanvas.getBoundingClientRect();
      specHover = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (!playing) renderSpectrogram();
    });
    specCanvas.addEventListener('pointerleave', function () {
      specHover = null;
      if (!playing) renderSpectrogram();
    });

    fftCanvas.addEventListener('pointermove', function (e) {
      var rect = fftCanvas.getBoundingClientRect();
      fftHover = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (!playing) renderFFT();
    });
    fftCanvas.addEventListener('pointerleave', function () {
      fftHover = null;
      if (!playing) renderFFT();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && playing) {
        if (oscPlaying) stopOscilloscopeAudio();
        playing = false;
        stopSynth();
        stopBufferNode(true);
        updateDeckUI();
      }
    });

    document.addEventListener('dsh:themechange', refreshPalette);
    global.addEventListener('resize', resizeAll);

    // Load Fourier glyph data for Plate 5 XY Oscilloscope Music
    if (global.fetch) {
      global.fetch('/assets/data/fourier-yeshen.json', { credentials: 'same-origin' })
        .then(function (r) { return r && r.ok ? r.json() : null; })
        .then(function (data) {
          if (data) {
            fourierGlyphData = data;
            renderXYOscilloscope();
          }
        })
        .catch(function () {});
    }

    var m = /[?&]track=([123])(?:&|$)/.exec(global.location.search);
    if (m) currentTrack = parseInt(m[1], 10);

    resizeAll();
    refreshPalette();
    selectBuiltinTrack(currentTrack, false);
    requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
