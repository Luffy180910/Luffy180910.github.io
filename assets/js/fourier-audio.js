/**
 * FourierAudio — Smart Dual-Mode Harmonic Soundtrack for the Home Frontispiece
 *
 * Dual-mode architecture:
 *   1. Studio Track Mode: probes `/assets/audio/fourier-{1,2,3}.mp3` (exported
 *      from Google Flow Music). When present, streams the MP3 with a 1.2s fade.
 *   2. Real-time Fourier Synthesis Mode: when an MP3 is not yet placed in
 *      `assets/audio/` (or fails to load), seamlessly synthesizes the track
 *      in real time via Web Audio sinusoidal harmonic superposition:
 *        - Track I   (主打): Felt Piano & Sine Pad (D Lydian)
 *        - Track II  (备用): Baroque Two-Voice Counterpoint Canon (D minor)
 *        - Track III (备用): Pure Natural Harmonic Series Drone (f0 = 110 Hz)
 *
 * Trigger policy:
 *   Fades in gently on the visitor's first in-page interaction unless the user
 *   previously muted audio (`localStorage['dsh-audio-muted'] === '1'`).
 */
(function (global) {
  'use strict';

  var MUTE_KEY = 'dsh-audio-muted';
  var TRACK_KEY = 'dsh-audio-track';

  var TRACKS = {
    1: { id: 1, numeral: 'Ⅰ', name: 'Felt Piano', mp3: '/assets/audio/fourier-1.mp3', mode: 'felt' },
    2: { id: 2, numeral: 'Ⅱ', name: 'Counterpoint', mp3: '/assets/audio/fourier-2.mp3', mode: 'canon' },
    3: { id: 3, numeral: 'Ⅲ', name: 'Harmonics', mp3: '/assets/audio/fourier-3.mp3', mode: 'drone' }
  };

  function readStorage(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v !== null ? v : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeStorage(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (_) {}
  }

  function midiToHz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function mount(opts) {
    opts = opts || {};
    var onChange = typeof opts.onChange === 'function' ? opts.onChange : function () {};

    var savedTrack = parseInt(readStorage(TRACK_KEY, '1'), 10);
    var currentTrack = TRACKS[savedTrack] ? savedTrack : 1;
    var userMuted = readStorage(MUTE_KEY, '0') === '1';

    var playing = false;
    var resumeAfterHide = false;
    var mp3Cache = {}; // trackId -> true | false

    // Web Audio engine state
    var ctx = null;
    var masterGain = null;
    var synthBus = null;
    var synthTimers = [];
    var synthNodes = [];

    // HTMLAudioElement state (for Google Flow MP3s)
    var audioEl = null;
    var fadeRaf = 0;

    function notify() {
      onChange({
        playing: playing,
        muted: userMuted,
        track: currentTrack,
        meta: TRACKS[currentTrack]
      });
    }

    function ensureContext() {
      if (!ctx) {
        var AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        masterGain = ctx.createGain();
        masterGain.gain.value = 0.0001;

        synthBus = ctx.createGain();
        synthBus.gain.value = 0.85;

        // Warm acoustic room tail via filtered stereo-like delay feedback
        var delay = ctx.createDelay();
        delay.delayTime.value = 0.36;
        var fb = ctx.createGain();
        fb.gain.value = 0.30;
        var damp = ctx.createBiquadFilter();
        damp.type = 'lowpass';
        damp.frequency.value = 1550;
        var wet = ctx.createGain();
        wet.gain.value = 0.30;

        synthBus.connect(masterGain);
        synthBus.connect(delay);
        delay.connect(damp);
        damp.connect(fb);
        fb.connect(delay);
        damp.connect(wet);
        wet.connect(masterGain);

        masterGain.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function clearSynth() {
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
          if (n.gain && n.gain.setTargetAtTime) n.gain.setTargetAtTime(0.0001, now, 0.08);
          if (n.stop) n.stop(now + 0.25);
        } catch (_) {}
      }
      synthNodes = [];
    }

    function stopMp3(immediate) {
      if (fadeRaf) {
        cancelAnimationFrame(fadeRaf);
        fadeRaf = 0;
      }
      if (!audioEl) return;
      if (immediate) {
        audioEl.pause();
        audioEl.removeAttribute('src');
        audioEl.load();
        return;
      }
      var el = audioEl;
      var startVol = el.volume;
      var t0 = performance.now();
      function stepFade(now) {
        var u = Math.min(1, (now - t0) / 450);
        el.volume = Math.max(0, startVol * (1 - u));
        if (u < 1) {
          fadeRaf = requestAnimationFrame(stepFade);
        } else {
          el.pause();
        }
      }
      fadeRaf = requestAnimationFrame(stepFade);
    }

    function playHarmonicNote(freq, partials, p) {
      if (!ctx || !playing) return;
      var now = ctx.currentTime + (p.offset || 0);
      var dur = p.decay || 2.6;
      var env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.peak || 0.12, now + (p.attack || 0.04));
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(p.cutoff || 1300, now);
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
        osc.stop(now + dur + 0.06);
        synthNodes.push(osc);
      }
      synthNodes.push(env);
    }

    // Track I Synth: Minimalist Felt Piano + Sine Pad (D Lydian -> Bm9 -> Gmaj7 -> Asus4)
    function startFeltSynth() {
      var padNotes = [38, 45, 54]; // D2, A2, F#3
      padNotes.forEach(function (m, idx) {
        var osc = ctx.createOscillator();
        var gNode = ctx.createGain();
        var lfo = ctx.createOscillator();
        var lfoGain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = midiToHz(m);
        var base = idx === 2 ? 0.020 : 0.036;
        gNode.gain.setValueAtTime(0.0001, ctx.currentTime);
        gNode.gain.linearRampToValueAtTime(base, ctx.currentTime + 1.8);

        lfo.frequency.value = 0.09 + idx * 0.035;
        lfoGain.gain.value = base * 0.3;
        lfo.connect(lfoGain);
        lfoGain.connect(gNode.gain);

        osc.connect(gNode);
        gNode.connect(synthBus);
        osc.start();
        lfo.start();
        synthNodes.push(osc, lfo, gNode);
      });

      var bars = [
        [[62, 0.00], [66, 0.78], [69, 1.56], [73, 2.34], [76, 3.12], [69, 4.10]],
        [[59, 0.00], [66, 0.78], [69, 1.56], [74, 2.34], [73, 3.30], [66, 4.10]],
        [[55, 0.00], [62, 0.78], [66, 1.56], [71, 2.34], [73, 3.12], [69, 4.10]],
        [[57, 0.00], [64, 0.78], [69, 1.56], [73, 2.34], [74, 3.30], [69, 4.10]]
      ];
      var partials = [[1, 1.0], [2, 0.33], [3, 0.11], [4, 0.045], [6, 0.015]];
      var barIdx = 0;

      function scheduleBar() {
        var notes = bars[barIdx % bars.length];
        for (var i = 0; i < notes.length; i++) {
          playHarmonicNote(midiToHz(notes[i][0]), partials, {
            offset: notes[i][1],
            attack: 0.048,
            decay: 3.3,
            peak: i === 0 ? 0.13 : 0.095,
            cutoff: 1100,
            endCutoff: 300
          });
        }
        if (barIdx % 2 === 0) {
          playHarmonicNote(midiToHz(barIdx % 4 === 0 ? 81 : 78), [[1, 1.0], [2.001, 0.22]], {
            offset: 3.12,
            attack: 0.025,
            decay: 4.0,
            peak: 0.036,
            cutoff: 2800,
            endCutoff: 1000
          });
        }
        barIdx++;
      }

      scheduleBar();
      synthTimers.push(setInterval(scheduleBar, 5050));
    }

    // Track II Synth: Baroque Two-Voice Mathematical Counterpoint (D minor)
    function startCanonSynth() {
      var upper = [62, 65, 69, 67, 65, 64, 62, 61, 62, 69, 67, 65, 64, 62, 64, 61];
      var lower = [50, 48, 46, 45, 43, 45, 46, 45, 38, 41, 43, 45, 46, 43, 45, 38];
      var step = 0;

      function tick() {
        var u = upper[step % upper.length];
        var l = lower[step % lower.length];
        playHarmonicNote(midiToHz(u), [[1, 0.9], [2, 0.52], [3, 0.28], [4, 0.14], [5, 0.07]], {
          offset: 0,
          attack: 0.015,
          decay: 0.9,
          peak: 0.082,
          cutoff: 2100,
          endCutoff: 620
        });
        if (step % 2 === 0) {
          playHarmonicNote(midiToHz(l), [[1, 1.0], [2, 0.62], [3, 0.32], [4, 0.14]], {
            offset: 0,
            attack: 0.085,
            decay: 1.25,
            peak: 0.105,
            cutoff: 860,
            endCutoff: 340
          });
        }
        step++;
      }

      tick();
      synthTimers.push(setInterval(tick, 480));
    }

    // Track III Synth: Natural Overtone Series Ambient Drone (f0 = 110 Hz)
    function startDroneSynth() {
      var f0 = 110;
      var harmonics = [1, 2, 3, 4, 5, 6, 8, 9, 10, 12];
      harmonics.forEach(function (k, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        var lfo = ctx.createOscillator();
        var depth = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.value = f0 * k;

        var baseAmp = 0.072 / Math.pow(k, 0.86);
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.linearRampToValueAtTime(baseAmp, ctx.currentTime + 2.0 + idx * 0.25);

        lfo.type = 'sine';
        lfo.frequency.value = 0.045 + k * 0.017;
        depth.gain.value = baseAmp * 0.68;

        lfo.connect(depth);
        depth.connect(gain.gain);
        osc.connect(gain);
        gain.connect(synthBus);

        osc.start();
        lfo.start();
        synthNodes.push(osc, lfo, gain);
      });
    }

    function startSynthFor(trackId) {
      if (!ensureContext()) return;
      clearSynth();
      var now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
      masterGain.gain.linearRampToValueAtTime(0.55, now + 1.2);

      var mode = TRACKS[trackId].mode;
      if (mode === 'felt') startFeltSynth();
      else if (mode === 'canon') startCanonSynth();
      else startDroneSynth();
    }

    function probeMp3(trackId) {
      if (trackId in mp3Cache) return Promise.resolve(mp3Cache[trackId]);
      if (!global.fetch) {
        mp3Cache[trackId] = false;
        return Promise.resolve(false);
      }
      return global.fetch(TRACKS[trackId].mp3, { method: 'HEAD', credentials: 'same-origin' })
        .then(function (res) {
          var ct = (res && res.headers && res.headers.get('content-type')) || '';
          var ok = !!(res && res.ok && ct.indexOf('text/html') === -1);
          mp3Cache[trackId] = ok;
          return ok;
        })
        .catch(function () {
          mp3Cache[trackId] = false;
          return false;
        });
    }

    function startMp3(trackId) {
      clearSynth();
      if (fadeRaf) {
        cancelAnimationFrame(fadeRaf);
        fadeRaf = 0;
      }
      if (!audioEl) {
        audioEl = new Audio();
        audioEl.loop = true;
        audioEl.preload = 'auto';
      }
      var targetSrc = TRACKS[trackId].mp3;
      if (audioEl.getAttribute('data-track') !== String(trackId)) {
        audioEl.src = targetSrc;
        audioEl.setAttribute('data-track', String(trackId));
      }
      audioEl.volume = 0;
      var p = audioEl.play();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          if (!playing || currentTrack !== trackId) return;
          var t0 = performance.now();
          function fadeIn(now) {
            var u = Math.min(1, (now - t0) / 1200);
            audioEl.volume = 0.48 * (u * u * (3 - 2 * u));
            if (u < 1 && playing) fadeRaf = requestAnimationFrame(fadeIn);
          }
          fadeRaf = requestAnimationFrame(fadeIn);
        }).catch(function () {
          // Fallback to Web Audio synth if MP3 stream fails
          mp3Cache[trackId] = false;
          if (playing && currentTrack === trackId) startSynthFor(trackId);
        });
      }
    }

    function play() {
      if (playing) return;
      playing = true;
      userMuted = false;
      writeStorage(MUTE_KEY, '0');
      notify();

      // Unlock AudioContext synchronously inside user gesture
      ensureContext();

      var requested = currentTrack;
      probeMp3(requested).then(function (hasMp3) {
        if (!playing || currentTrack !== requested) return;
        if (hasMp3) startMp3(requested);
        else startSynthFor(requested);
      });
    }

    function pause(persistMute) {
      if (!playing) {
        if (persistMute) {
          userMuted = true;
          writeStorage(MUTE_KEY, '1');
          notify();
        }
        return;
      }
      playing = false;
      if (persistMute) {
        userMuted = true;
        writeStorage(MUTE_KEY, '1');
      }
      if (ctx && masterGain) {
        var now = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(0.0001, now, 0.12);
      }
      setTimeout(function () {
        if (!playing) clearSynth();
      }, 320);
      stopMp3(false);
      notify();
    }

    function toggle() {
      if (playing) pause(true);
      else play();
    }

    function setTrack(id) {
      if (!TRACKS[id]) return;
      var changed = currentTrack !== id;
      currentTrack = id;
      writeStorage(TRACK_KEY, String(id));
      if (!playing) {
        play();
        return;
      }
      if (!changed) return;
      stopMp3(true);
      clearSynth();
      notify();
      probeMp3(id).then(function (hasMp3) {
        if (!playing || currentTrack !== id) return;
        if (hasMp3) startMp3(id);
        else startSynthFor(id);
      });
    }

    // Gentle auto-start on first in-page interaction (unless previously muted)
    var armed = !userMuted;
    function onFirstGesture(e) {
      if (!armed) return;
      var target = e.target;
      if (target && target.closest) {
        // Ignore clicks that navigate away or directly hit audio controls (handled by their own listeners)
        var link = target.closest('a[href]');
        if (link) return;
        if (target.closest('[data-audio-control]')) {
          disarm();
          return;
        }
      }
      disarm();
      if (!userMuted && !playing) play();
    }

    function disarm() {
      if (!armed) return;
      armed = false;
      document.removeEventListener('pointerdown', onFirstGesture);
      document.removeEventListener('keydown', onFirstGesture);
    }

    if (armed) {
      document.addEventListener('pointerdown', onFirstGesture, { passive: true });
      document.addEventListener('keydown', onFirstGesture, { passive: true });
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (playing) {
          resumeAfterHide = true;
          pause(false);
        }
      } else if (resumeAfterHide && !userMuted) {
        resumeAfterHide = false;
        play();
      }
    });

    notify();

    return {
      play: play,
      pause: function () { pause(true); },
      toggle: toggle,
      setTrack: setTrack,
      getState: function () {
        return { playing: playing, muted: userMuted, track: currentTrack };
      }
    };
  }

  global.FourierAudio = { mount: mount };
})(window);
