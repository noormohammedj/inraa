/* 2-3D sound: synthesized with Web Audio (no audio files). Shared with the Vilaso site.
   Browsers only allow sound after the visitor's first tap or key press, so sound "unlocks" on that gesture.
   ASCII only. */
(function () {
  'use strict';
  var AC = window.AudioContext || window.webkitAudioContext;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ctx = null, out = null, nbuf = null, on = true, unlocked = false, waiters = [], lastTick = 0;
  try { on = localStorage.getItem('two3d-sound') !== 'off'; } catch (e) { /* storage blocked: keep default */ }

  function init() {
    if (ctx || !AC) return ctx;
    try { ctx = new AC(); } catch (e) { return null; }
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    out = ctx.createGain(); out.gain.value = .85;
    out.connect(comp); comp.connect(ctx.destination);
    nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    var d = nbuf.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function live() { return on && ctx && ctx.state === 'running'; }
  function chain(node, pan) {
    if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); p.connect(out); }
    else node.connect(out);
  }
  function env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, .0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  // filtered noise burst
  function noise(t, dur, o) {
    var s = ctx.createBufferSource(); s.buffer = nbuf;
    var f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.freq || 2000, t); f.Q.value = o.q || 1;
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    var g = ctx.createGain(); env(g, t, o.gain || .2, o.attack || .003, dur);
    s.connect(f); f.connect(g); chain(g, o.pan);
    s.start(t, Math.random() * .8, dur + .05);
  }
  // pitched blip
  function tone(t, freq, dur, o) {
    o = o || {};
    var s = ctx.createOscillator(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(freq, t);
    if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    var g = ctx.createGain(); env(g, t, o.gain || .1, o.attack || .002, dur);
    s.connect(g); chain(g, o.pan);
    s.start(t); s.stop(t + dur + .05);
  }

  var S = {
    // tiles scattering out across the screen: a swell, a low thud and dozens of little card flicks spread in time and space
    scatter: function () {
      if (!live()) return;
      var t0 = ctx.currentTime + .02;
      tone(t0, 110, .5, { to: 42, gain: .35 });
      noise(t0, 1.1, { type: 'bandpass', freq: 260, to: 3200, q: .7, gain: .16, attack: .3 });
      for (var i = 0; i < 30; i++) {
        var t = t0 + .06 + Math.pow(Math.random(), 1.5) * 1.15, pan = Math.random() * 2 - 1;
        noise(t, .03 + Math.random() * .04, { type: 'bandpass', freq: 1800 + Math.random() * 3800, q: 2.5, gain: .12 + Math.random() * .16, pan: pan });
        tone(t, 700 + Math.random() * 900, .05, { type: 'triangle', gain: .035, pan: pan });
      }
    },
    // soft ratchet tick each time a tile passes the front of the ring
    tick: function (pan) {
      if (!live()) return;
      var now = performance.now(); if (now - lastTick < 45) return; lastTick = now;
      var t = ctx.currentTime;
      noise(t, .022, { type: 'bandpass', freq: 3400, q: 5, gain: .09, pan: pan * .6 });
      tone(t, 1900, .018, { type: 'triangle', gain: .03, pan: pan * .6 });
    },
    // strong, solid click when a tile is chosen
    click: function () {
      if (!live()) return;
      var t = ctx.currentTime;
      tone(t, 170, .14, { to: 55, gain: .7 });
      noise(t, .05, { type: 'lowpass', freq: 2600, gain: .55 });
      noise(t, .018, { type: 'highpass', freq: 6000, gain: .35 });
      tone(t + .004, 1250, .06, { type: 'square', gain: .05 });
    },
    // bright reveal chime
    shimmer: function () {
      if (!live()) return;
      var t = ctx.currentTime + .05;
      [1046.5, 1318.5, 1568, 2093, 2637].forEach(function (f, i) {
        tone(t + i * .065, f, 1.1, { gain: .1, attack: .005 });
        tone(t + i * .065, f * 2.01, .5, { gain: .025 });
      });
    }
  };

  function unlock(e) {
    init();
    if (!ctx) return;
    var go = function () {
      if (unlocked || ctx.state !== 'running') return;
      unlocked = true;
      ['pointerdown', 'keydown', 'touchend'].forEach(function (n) { removeEventListener(n, unlock, true); });
      var w = waiters; waiters = []; w.forEach(function (fn) { fn(e); });
    };
    if (ctx.state === 'suspended') ctx.resume().then(go, function () {}); else go();
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (n) { addEventListener(n, unlock, true); });

  window.VFX = {
    sound: S,
    init: init,
    unlocked: function () { return unlocked; },
    // run fn once sound is allowed (immediately if it already is)
    whenUnlocked: function (fn) {
      init();
      if (ctx && ctx.state === 'running') { unlocked = true; fn(null); } else waiters.push(fn);
    },
    isOn: function () { return on; },
    toggle: function () {
      on = !on;
      try { localStorage.setItem('two3d-sound', on ? 'on' : 'off'); } catch (e) { /* ignore */ }
      if (on) { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); }
      return on;
    }
  };
})();
