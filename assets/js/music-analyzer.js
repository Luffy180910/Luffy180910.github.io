/**
 * Fourier Acoustic & Music Spectrum Analyzer
 *
 * Three synchronized monograph plates:
 *   FIG. 1 — Log-Frequency Rolling Spectrogram (C1 32.7 Hz – C9 8372 Hz, 8 octaves)
 *            Backed by a 900x320 intensity ring buffer so theme toggles and
 *            window resizes re-render historical columns cleanly without loss.
 *   FIG. 2 — Instantaneous Power Spectrum |X(f)| with parabolic sub-bin peak
 *            interpolation and automatic harmonic pitch labeling.
 *   FIG. 3 — 12-Pitch-Class Tonal Chromagram (Chromatic vs Circle-of-Fifths
 *            inscribed polygon + tonal centroid vector).
 *
 * Audio pipeline:
 *   - Built-in Tracks I / II / III: probes `/assets/audio/fourier-{1,2,3}.mp3`
 *     first (decoded as seekable AudioBuffer); falls back seamlessly to
 *     real-time Web Audio harmonic synthesis.
 *   - Local file drag-and-drop / file picker: client-side `decodeAudioData`
 *     with full-track min/max amplitude envelope seek bar.
 */
(function (global) {
  'use strict';

  var F_MIN = 32.70319566257483;   // C1 (MIDI 24)
  var F_MAX = 8372.018089619156;   // C9 (MIDI 120) — exact 8 octaves
  var OCTAVES = 8;
  var LOG_RATIO = Math.log(F_MAX / F_MIN);

  var SPEC_COLS = 900;
  var SPEC_ROWS = 280;
  var DB_FLOOR = -96;
  var DB_CEIL = -14;

  var NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  var FIFTHS_ORDER = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];

  var BUILTIN = {
    1: { id: 1, title: 'Ⅰ · 毛毡钢琴与正弦铺底 (D Lydian)', mp3: '/assets/audio/fourier-1.mp3', mode: 'felt' },
    2: { id: 2, title: 'Ⅱ · 古典巴洛克双声部复调 (D minor)', mp3: '/assets/audio/fourier-2.mp3', mode: 'canon' },
    3: { id: 3, title: 'Ⅲ · 自然泛音列音景 (A2 = 110 Hz)', mp3: '/assets/audio/fourier-3.mp3', mode: 'drone' }
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function midiToHz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function hzToPitch(hz) {
    if (!(hz > 0)) return { name: '—', cents: 0, midi: 0 };
    var m = 69 + 12 * (Math.log(hz / 440) / Math.LN2);
    var m0 = Math.round(m);
    var cents = Math.round((m - m0) * 100);
    var pc = ((m0 % 12) + 12) % 12;
    var oct = Math.floor(m0 / 12) - 1;
    var sign = cents >= 0 ? '+' : '';
    return {
      name: NOTE_NAMES[pc] + oct,
      cents: sign + cents + '¢',
      midi: m0,
      pc: pc
    };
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
    if (!specCanvas || !fftCanvas || !chromaCanvas) return;

    var specCtx = specCanvas.getContext('2d');
    var fftCtx = fftCanvas.getContext('2d');
    var chromaCtx = chromaCanvas.getContext('2d');
    var seekCtx = seekCanvas ? seekCanvas.getContext('2d') : null;

    var playBtn = document.getElementById('btn-play');
    var statusEl = document.getElementById('deck-status');
    var seekBar = document.getElementById('seek-bar');
    var seekTimeEl = document.getElementById('seek-time');
    var fileInput = document.getElementById('audio-file');
    var deckEl = document.getElementById('analyzer-deck');

    var specReadout = document.getElementById('spec-readout');
    var fftReadout = document.getElementById('fft-readout');
    var chromaReadout = document.getElementById('chroma-readout');

    var trackBtns = document.querySelectorAll('[data-source-track]');
    var fftBtns = document.querySelectorAll('[data-fft-size]');
    var circleBtns = document.querySelectorAll('[data-circle-mode]');

    // Theme & colormap LUT (256 RGB triplets)
    var palette = {
      dark: true,
      bg: [22, 19, 15],
      accent: '#c8a869',
      accentTint: 'rgba(200,168,105,0.14)',
      ink: '#e9e3d7',
      muted: '#8a8174',
      rule: 'rgba(233,227,215,0.12)',
      lut: new Uint8Array(256 * 3)
    };

    // Offscreen spectrogram pixel canvas (SPEC_COLS x SPEC_ROWS) + intensity ring buffer
    var specRing = new Uint8Array(SPEC_COLS * SPEC_ROWS);
    var ringHead = 0; // next column index to write [0..SPEC_COLS-1]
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
    var circleMode = 'fifths'; // 'fifths' | 'chromatic'

    // Playback state
    var sourceKind = 'builtin'; // 'builtin' | 'file'
    var currentTrack = 1;
    var playing = false;
    var synthTimers = [];
    var synthNodes = [];

    // Buffer playback state (for MP3 or uploaded local audio)
    var activeBuffer = null;
    var activeBufferLabel = '';
    var bufferNode = null;
    var bufferOffset = 0;
    var bufferStartedAt = 0;
    var waveformPeaks = null; // Float32Array(480)
    var mp3BufferCache = {};

    // Smoothed analysis arrays
    var currentSpectrum = new Float32Array(SPEC_ROWS);
    for (var s0 = 0; s0 < SPEC_ROWS; s0++) currentSpectrum[s0] = DB_FLOOR;
    var chromaSmooth = new Float32Array(12);
    var detectedPeaks = [];

    // Hover probes
    var specHover = null; // { uX, uY }
    var fftHover = null;  // { uX }

    // Canvas logical sizes
    var dims = {
      spec: { w: 600, h: 280, dpr: 1 },
      fft: { w: 400, h: 250, dpr: 1 },
      chroma: { w: 320, h: 250, dpr: 1 },
      seek: { w: 500, h: 36, dpr: 1 }
    };

    function refreshPalette() {
      var root = document.documentElement;
      var cs = global.getComputedStyle(root);
      var isLight = root.getAttribute('data-theme') === 'light';
      palette.dark = !isLight;
      palette.accent = cs.getPropertyValue('--accent').trim() || (isLight ? '#2c4a63' : '#c8a869');
      palette.ink = cs.getPropertyValue('--ink').trim() || (isLight ? '#1b1a18' : '#e9e3d7');
      palette.muted = cs.getPropertyValue('--ink-muted').trim() || '#8a8174';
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
        // Slight gamma curve so quiet room noise stays paper-clean while overtones pop crisply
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
      // Display oldest column at x=0, newest column at x=SPEC_COLS-1
      for (var x = 0; x < SPEC_COLS; x++) {
        var col = (ringHead + x) % SPEC_COLS;
        var colOffset = col * SPEC_ROWS;
        for (var y = 0; y < SPEC_ROWS; y++) {
          // y=0 is top (F_MAX), row index SPEC_ROWS-1-y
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
      for (var r = 0; r < SPEC_ROWS; r++) {
        specRing[colOffset + r] = colBytes[r];
      }
      ringHead = (ringHead + 1) % SPEC_COLS;
      rebuildSpectrogramImage();
    }

    // Seed an analytical preview signature when switching tracks while paused
    function seedAnalyticalPreview(trackId) {
      specRing.fill(0);
      chromaSmooth.fill(0);
      currentSpectrum.fill(DB_FLOOR);
      detectedPeaks = [];

      var baseNotes = trackId === 1
        ? [62, 66, 69, 73, 76]       // D Lydian: D4 F#4 A4 C#5 E5
        : (trackId === 2 ? [50, 62, 65, 69] : [45]); // D minor vs A2=110Hz

      var partials = trackId === 3
        ? [1, 2, 3, 4, 5, 6, 8, 9, 10, 12]
        : [1, 2, 3, 4, 5];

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

      // Populate instantaneous spectrum & chroma from the last column
      for (var r2 = 0; r2 < SPEC_ROWS; r2++) {
        var u = specRing[(SPEC_COLS - 1) * SPEC_ROWS + r2] / 255;
        currentSpectrum[r2] = DB_FLOOR + u * (DB_CEIL - DB_FLOOR);
      }
      baseNotes.forEach(function (m, idx) {
        chromaSmooth[((m % 12) + 12) % 12] = idx === 0 ? 0.92 : 0.62;
      });
      if (trackId === 3) {
        // A2 harmonic series excites A, E, C#
        chromaSmooth[9] = 1.0;
        chromaSmooth[4] = 0.58;
        chromaSmooth[1] = 0.36;
        chromaSmooth[7] = 0.22;
      }
      detectPeaksFromLogSpectrum();
      rebuildSpectrogramImage();
      renderAll();
    }

    function resizeOne(canvas, c2d, slot) {
      if (!canvas) return;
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
      if (seekCanvas && !seekBar.hidden) resizeOne(seekCanvas, seekCtx, dims.seek);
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

        // Warm studio room reflection for built-in synthesis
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

    function playHarmonicNote(freq, partials, p) {
      if (!ctx || !playing) return;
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
            playHarmonicNote(midiToHz(notes[i][0]), partials, {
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
          playHarmonicNote(midiToHz(upper[step % upper.length]), [[1, 0.9], [2, 0.54], [3, 0.30], [4, 0.16], [5, 0.08]], {
            offset: 0, attack: 0.014, decay: 0.88, peak: 0.095, cutoff: 2300, endCutoff: 650
          });
          if (step % 2 === 0) {
            playHarmonicNote(midiToHz(lower[step % lower.length]), [[1, 1.0], [2, 0.64], [3, 0.34], [4, 0.15]], {
              offset: 0, attack: 0.08, decay: 1.2, peak: 0.115, cutoff: 900, endCutoff: 350
            });
          }
          step++;
        };
        tick();
        synthTimers.push(setInterval(tick, 470));
      } else {
        var f0 = 110;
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
      if (playBtn) {
        playBtn.textContent = playing ? '❚❚ 冻结' : '▶ 分析播放';
        playBtn.classList.toggle('is-playing', playing);
      }
      for (var i = 0; i < trackBtns.length; i++) {
        var tid = parseInt(trackBtns[i].getAttribute('data-source-track'), 10);
        trackBtns[i].classList.toggle('is-active', sourceKind === 'builtin' && tid === currentTrack);
      }
      var showSeek = !!activeBuffer;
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
      if (activeBuffer) {
        playing = true;
        setStatus('正在分析 · ' + activeBufferLabel);
        updateDeckUI();
        startBufferPlayback(bufferOffset);
      } else {
        selectBuiltinTrack(currentTrack, true);
      }
    }

    // --- Signal Analysis Step (runs each animation frame while playing) ---
    var tempCol = new Uint8Array(SPEC_ROWS);

    function detectPeaksFromLogSpectrum() {
      var peaks = [];
      // Minimum separation of ~10 rows (~3.4 semitones) so each harmonic gets clean label space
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

    function stepAnalysis() {
      if (!analyser || !ctx) return;
      if (floatBins.length !== analyser.frequencyBinCount) {
        floatBins = new Float32Array(analyser.frequencyBinCount);
      }
      analyser.getFloatFrequencyData(floatBins);

      var nyquist = ctx.sampleRate / 2;
      var nBins = floatBins.length;

      // 1. Resample onto logarithmic frequency grid [F_MIN..F_MAX] with linear bin interpolation
      for (var r = 0; r < SPEC_ROWS; r++) {
        var f = F_MIN * Math.pow(F_MAX / F_MIN, r / (SPEC_ROWS - 1));
        var binFloat = (f / nyquist) * nBins;
        var b0 = Math.floor(binFloat);
        var frac = binFloat - b0;
        var db = DB_FLOOR;
        if (b0 >= 0 && b0 < nBins - 1) {
          // For narrow low-frequency bins vs wide high-frequency log buckets, also capture max in span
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

      // 2. Sub-bin parabolic peak detection directly on FFT bins for razor-sharp Hz accuracy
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

      // 3. Fold energy into 12 Pitch-Class Chroma buckets (A1=55Hz to C8=4186Hz)
      var rawChroma = new Float32Array(12);
      var bStart = Math.max(2, Math.floor((55 / nyquist) * nBins));
      var bEnd = Math.min(nBins - 1, Math.ceil((4186 / nyquist) * nBins));
      for (var k = bStart; k <= bEnd; k++) {
        var dbVal = floatBins[k];
        if (dbVal < -78) continue;
        var mag = Math.pow(10, (dbVal - DB_CEIL) / 26); // perceptual power compression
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
      for (var cj = 0; cj < 12; cj++) {
        var target = maxC > 0.015 ? rawChroma[cj] / maxC : 0;
        chromaSmooth[cj] = chromaSmooth[cj] * 0.80 + target * 0.20;
      }
    }

    // --- Rendering FIG. 1: Log-Frequency Spectrogram ---
    function renderSpectrogram() {
      var w = dims.spec.w, h = dims.spec.h;
      var padR = 40;
      var plotW = Math.max(10, w - padR);
      specCtx.clearRect(0, 0, w, h);

      // Blit offscreen spectrogram image
      specCtx.drawImage(offCanvas, 0, 0, SPEC_COLS, SPEC_ROWS, 0, 0, plotW, h);

      // Right axis background & hairline
      specCtx.fillStyle = 'rgb(' + palette.bg[0] + ',' + palette.bg[1] + ',' + palette.bg[2] + ')';
      specCtx.fillRect(plotW, 0, padR, h);
      specCtx.strokeStyle = palette.rule;
      specCtx.lineWidth = 1;
      specCtx.beginPath();
      specCtx.moveTo(plotW + 0.5, 0);
      specCtx.lineTo(plotW + 0.5, h);
      specCtx.stroke();

      // Octave grid hairlines (C2..C8)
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

      // Hover crosshair probe
      if (specHover && specHover.x < plotW) {
        var uY = 1 - clamp(specHover.y / h, 0, 1);
        var hz = F_MIN * Math.pow(F_MAX / F_MIN, uY);
        var pitch = hzToPitch(hz);

        // Read historical dB at hovered (x, y)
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

    // --- Rendering FIG. 2: Instantaneous FFT Spectrum |X(f)| ---
    function renderFFT() {
      var w = dims.fft.w, h = dims.fft.h;
      var padT = 26, padB = 24, padL = 10, padR = 10;
      var pw = Math.max(10, w - padL - padR);
      var ph = Math.max(10, h - padT - padB);
      fftCtx.clearRect(0, 0, w, h);

      // Octave vertical hairlines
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

      // Horizontal dB reference rules (-30dB, -60dB, -90dB)
      [-30, -60, -90].forEach(function (dbLine) {
        var u = (dbLine - DB_FLOOR) / (DB_CEIL - DB_FLOOR);
        var y = Math.round(padT + ph * (1 - u)) + 0.5;
        fftCtx.strokeStyle = palette.rule;
        fftCtx.beginPath();
        fftCtx.moveTo(padL, y);
        fftCtx.lineTo(padL + pw, y);
        fftCtx.stroke();
      });

      // Spectrum curve + subtle ink wash fill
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

      // Peak markers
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
        fftCtx.arc(px, py, 2.6, 0, Math.PI * 2);
        fftCtx.fill();

        var labelX = clamp(px, padL + 26, padL + pw - 26);
        fftCtx.fillStyle = palette.ink;
        fftCtx.fillText(info.name + ' · ' + Math.round(pk.hz), labelX, Math.max(14, py - 6));
      }

      // Hover frequency probe on FFT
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

    // --- Rendering FIG. 3: 12-Pitch-Class Tonal Chromagram ---
    function renderChromagram() {
      var w = dims.chroma.w, h = dims.chroma.h;
      chromaCtx.clearRect(0, 0, w, h);

      var cx = w / 2, cy = h / 2;
      var radius = Math.max(30, Math.min(w, h) * 0.36);
      var order = circleMode === 'fifths' ? FIFTHS_ORDER : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

      // Reference circles & spokes
      chromaCtx.strokeStyle = palette.rule;
      chromaCtx.lineWidth = 1;
      [0.5, 1.0].forEach(function (scale) {
        chromaCtx.beginPath();
        chromaCtx.arc(cx, cy, radius * scale, 0, Math.PI * 2);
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
        var angle = -Math.PI / 2 + (i / 12) * Math.PI * 2;
        var cos = Math.cos(angle), sin = Math.sin(angle);

        chromaCtx.strokeStyle = palette.rule;
        chromaCtx.beginPath();
        chromaCtx.moveTo(cx, cy);
        chromaCtx.lineTo(cx + cos * radius, cy + sin * radius);
        chromaCtx.stroke();

        var val = clamp(chromaSmooth[pc], 0, 1);
        if (val > strongestVal) {
          strongestVal = val;
          strongestPc = pc;
        }

        // Labels brighten when active
        var lx = cx + cos * (radius + 17);
        var ly = cy + sin * (radius + 17);
        chromaCtx.fillStyle = val > 0.38 ? palette.accent : palette.muted;
        chromaCtx.fillText(NOTE_NAMES[pc], lx, ly);

        var rMag = radius * (0.08 + 0.90 * val);
        var vx = cx + cos * rMag;
        var vy = cy + sin * rMag;
        pts.push([vx, vy, val]);

        sumX += cos * val;
        sumY += sin * val;
        sumW += val;
      }

      // Inscribed harmonic polygon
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

      // Active vertices
      for (var vIdx = 0; vIdx < 12; vIdx++) {
        var p = pts[vIdx];
        if (p[2] < 0.15) continue;
        chromaCtx.fillStyle = palette.accent;
        chromaCtx.beginPath();
        chromaCtx.arc(p[0], p[1], 1.6 + p[2] * 2.2, 0, Math.PI * 2);
        chromaCtx.fill();
      }

      // Tonal centroid vector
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
        chromaCtx.arc(tx, ty, 2.5, 0, Math.PI * 2);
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

    // --- Rendering Waveform Seek Bar (when an AudioBuffer is active) ---
    function renderSeekBar() {
      if (!seekCtx || !activeBuffer || !waveformPeaks || seekBar.hidden) return;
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

      // Playhead hairline
      var px = Math.round(progress * w) + 0.5;
      seekCtx.strokeStyle = palette.ink;
      seekCtx.lineWidth = 1.2;
      seekCtx.beginPath();
      seekCtx.moveTo(px, 2);
      seekCtx.lineTo(px, h - 2);
      seekCtx.stroke();

      if (seekTimeEl) {
        seekTimeEl.textContent = formatClock(pos) + ' / ' + formatClock(dur);
      }
    }

    function renderAll() {
      renderSpectrogram();
      renderFFT();
      renderChromagram();
      renderSeekBar();
    }

    function loop() {
      requestAnimationFrame(loop);
      if (playing && !document.hidden) {
        stepAnalysis();
        renderAll();
      }
    }

    // --- Event Bindings ---
    if (playBtn) {
      playBtn.addEventListener('click', togglePlay);
    }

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
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', function () {
        if (this.files && this.files[0]) loadLocalFile(this.files[0]);
      });
    }

    // Drag & drop support across the deck & page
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

    // Seek bar scrubbing
    if (seekCanvas) {
      var seekToEvent = function (e) {
        if (!activeBuffer) return;
        var rect = seekCanvas.getBoundingClientRect();
        var u = clamp((e.clientX - rect.left) / (rect.width || 1), 0, 1);
        var target = u * activeBuffer.duration;
        bufferOffset = target;
        if (playing) {
          ensureAudio();
          startBufferPlayback(target);
        } else {
          renderSeekBar();
        }
      };
      seekCanvas.addEventListener('pointerdown', seekToEvent);
    }

    // Hover probes on FIG. 1 and FIG. 2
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

    document.addEventListener('dsh:themechange', refreshPalette);
    global.addEventListener('resize', resizeAll);

    // Read ?track=1|2|3 if navigated from home frontispiece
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
