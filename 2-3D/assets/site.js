/* 2-3D sales page behaviour.
   1. Hero tile ring (from the Vilaso orbit): renders roll around the headline; drag to spin, tap to look closer, with sound.
   2. Marquee, reveal on scroll, cost calculator, before/after tabs, explainer video, walkthrough films, lightbox. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var FX = window.VFX, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  var PLANS = { temple: 'Temple hall', villa: 'Villa', residence: 'Residence', apartment: '2 BHK apartment' };
  var VIEWS = { aerial: 'aerial view', persp: 'perspective', 'inside-1': 'inside', 'inside-2': 'inside' };
  var TILES = [];
  Object.keys(VIEWS).forEach(function (v) { Object.keys(PLANS).forEach(function (k) { TILES.push({ src: 'assets/renders/' + k + '-' + v + '.jpg', label: PLANS[k] + ' · ' + VIEWS[v] }); }); });
  // plot sites and carving panels are mixed in so every visitor sees their own kind of work
  [['assets/plots/aerial.jpg', 'Plotted layout · 3D site'], ['assets/carving/raking.jpg', 'Carved panel · teak'], ['assets/plots/street.jpg', 'Plotted layout · street view'], ['assets/carving/detail.jpg', 'Carved panel · detail']]
    .forEach(function (t, i) { TILES.splice(2 + i * 4, 0, { src: t[0], label: t[1] }); });

  /* ---------- 1. tile ring ---------- */
  var hero = $('.hero'), ring = $('#ring'), sky = $('#sky'), help = $('#help');
  var cards = [], st = { w: 0, h: 0, cx: 0, cy: 0, rx: 0, ry: 0, n: 0, nFar: 0 };
  var phase = 0, farPhase = .4, vel = 0, base = reduce ? 0 : .12, speed = base, hot = null, visible = true, raf = 0, last = 0, frontIdx = null;
  var drag = { on: false, x: 0, t: 0, moved: 0, used: false, sign: 1 }, dots = [];

  function build() {
    var html = '', i;
    for (i = 0; i < 16; i++) html += tileHTML(TILES[i % TILES.length], 'main', i);
    for (i = 0; i < 12; i++) html += tileHTML(TILES[(i + 5) % TILES.length], 'far', i);
    ring.innerHTML = html;
    cards = $$('.tile', ring).map(function (el) { return { el: el, ring: el.dataset.ring, i: +el.dataset.i, t: TILES[+el.dataset.t], lift: 0, spawn: reduce ? 1 : 0 }; });
    cards.forEach(function (c) {
      if (c.ring !== 'main') { c.el.tabIndex = -1; c.el.setAttribute('aria-hidden', 'true'); return; }
      if (fine) {
        c.el.addEventListener('pointerenter', function () { if (!drag.on) setHot(c); });
        c.el.addEventListener('pointerleave', function () { if (hot === c) setHot(null); });
      }
      c.el.addEventListener('focus', function () { setHot(c); });
      c.el.addEventListener('blur', function () { if (hot === c) setHot(null); });
      c.el.addEventListener('click', function (e) { e.preventDefault(); if (drag.used) return; if (FX) FX.sound.click(); openLB(c.t); });
    });
  }
  function tileHTML(t, ringName, i) {
    var k = TILES.indexOf(t);
    return '<button class="tile" type="button" data-ring="' + ringName + '" data-i="' + i + '" data-t="' + k + '" aria-label="' + t.label + '">' +
      '<span class="tt"><img src="' + t.src + '" alt="" loading="' + (i < 8 ? 'eager' : 'lazy') + '" decoding="async" draggable="false"></span>' +
      (ringName === 'main' ? '<span class="tl">' + t.label + '</span>' : '') + '</button>';
  }
  function setHot(c) {
    if (hot === c) return;
    if (hot) hot.el.classList.remove('hot');
    hot = c; if (c) c.el.classList.add('hot');
    kick();
  }
  function layout() {
    var r = hero.getBoundingClientRect(), core = $('#core').getBoundingClientRect();
    st.w = r.width; st.h = r.height; st.cx = st.w / 2; st.cy = (core.top + core.bottom) / 2 - r.top;
    var tw = st.w < 640 ? 104 : st.w < 1024 ? 128 : 150;
    ring.style.setProperty('--tw', tw + 'px');
    st.rx = st.w < 640 ? st.w * .72 : st.w < 1024 ? st.w * .52 : Math.min(st.w * .45, 820);
    st.ry = Math.min(st.h * .5 - tw * .55, core.height / 2 + tw * 1.0);
    if (st.w < 640) st.ry = Math.max(st.ry, st.h * .38);
    st.n = st.w < 640 ? 11 : st.w < 1024 ? 14 : 16;
    st.nFar = st.w < 640 ? 7 : 12;
    cards.forEach(function (c) { c.el.style.display = c.i < (c.ring === 'main' ? st.n : st.nFar) ? '' : 'none'; });
    var dpr = Math.min(devicePixelRatio || 1, 1.5);
    sky.width = Math.round(st.w * dpr); sky.height = Math.round(st.h * dpr); sky._dpr = dpr;
    var n = st.w < 640 ? 70 : 140;
    if (dots.length !== n) dots = Array.from({ length: n }, function (_, i) { return { x: Math.random(), y: Math.random(), r: i % 6 === 0 ? 2 + Math.random() * 3 : .8 + Math.random() * 1.6, a: Math.random() * 6.28, z: .2 + Math.random() * .8 }; });
    kick();
  }
  function drawSky(t) {
    var g = sky.getContext('2d'), d = sky._dpr || 1;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, st.w, st.h);
    for (var i = 0; i < dots.length; i++) {
      var s = dots[i], tw = .55 + .45 * Math.sin(t * .0012 * (1 + s.z) + s.a);
      var x = ((s.x * st.w + phase * 22 * s.z) % st.w + st.w) % st.w;
      g.globalAlpha = tw * (.18 + .4 * s.z);
      g.fillStyle = i % 9 === 0 ? '#ffffff' : '#c99400';
      g.beginPath(); g.arc(x, s.y * st.h, s.r, 0, 6.283); g.fill();
    }
    g.globalAlpha = 1;
  }
  function ease(k, dt) { return 1 - Math.exp(-k * dt); }
  function frame(t) {
    raf = 0;
    var dt = Math.min(.05, (t - (last || t)) / 1000); last = t;
    var target = hot ? base * .06 : base;
    speed += (target - speed) * ease(3, dt);
    if (!drag.on) vel *= Math.exp(-dt * 1.5);
    phase -= (speed + (drag.on ? 0 : vel)) * dt;
    farPhase += (speed * .6 + (drag.on ? 0 : vel * .4)) * dt;
    var sc = Math.min(1, Math.max(0, scrollY / Math.max(1, st.h)));
    var grow = 1 + sc * .7;
    ring.style.opacity = (1 - sc * .9).toFixed(3);
    var moving = Math.abs(speed) > .0005 || Math.abs(vel) > .002 || drag.on;
    for (var j = 0; j < cards.length; j++) {
      var c = cards[j], main = c.ring === 'main', n = main ? st.n : st.nFar;
      if (c.i >= n) continue;
      if (c.spawn < 1) { c.spawn = Math.min(1, c.spawn + dt * .55); moving = true; }
      var sp = 1 - Math.pow(1 - c.spawn, 3);
      var a = (main ? phase : farPhase) + c.i / n * 6.2832 + (1 - sp) * 2.2 * (main ? 1 : -1);
      var tilt = main ? -.1 : .28, sn = Math.sin(a), cs = Math.cos(a);
      var rx = st.rx * (main ? 1 : .74) * grow * sp, ry = st.ry * (main ? 1 : 1.25) * (1 + sc * .25) * sp;
      var x0 = rx * cs, y0 = ry * sn;
      var X = st.cx + x0 * Math.cos(tilt) - y0 * Math.sin(tilt), Y = st.cy - sc * st.h * .15 + x0 * Math.sin(tilt) + y0 * Math.cos(tilt);
      var depth = (sn + 1) / 2, isHot = main && hot === c;
      c.lift += ((isHot ? 1 : 0) - c.lift) * ease(9, dt);
      if (Math.abs((isHot ? 1 : 0) - c.lift) > .003) moving = true;
      var s = main ? .52 + .62 * depth : .3 + .2 * depth;
      s = (s + (Math.max(s, 1) * 1.22 - s) * c.lift) * (.35 + .65 * sp);
      var yaw = -cs * (main ? 22 : 0) * (1 - c.lift), rot = (main ? sn * 4 : 0) * (1 - c.lift);
      var op = main ? .55 + .45 * depth : .25 + .25 * depth; op += (1 - op) * c.lift;
      c.el.style.transform = 'translate3d(' + X.toFixed(1) + 'px,' + Y.toFixed(1) + 'px,0) scale(' + s.toFixed(3) + ') rotateY(' + yaw.toFixed(1) + 'deg) rotate(' + rot.toFixed(1) + 'deg)';
      c.el.style.zIndex = isHot ? 400 : Math.round(depth * 100) + (main ? 100 : 0);
      c.el.style.filter = main ? '' : 'blur(' + (1.8 - depth).toFixed(1) + 'px)';
      c.el.style.opacity = (op * sp).toFixed(3);
    }
    if (FX && st.n && cards.length && cards[0].spawn >= 1) {
      var fi = Math.round((1.5708 - phase) / 6.2832 * st.n);
      if (frontIdx !== null && fi !== frontIdx) FX.sound.tick(Math.max(-1, Math.min(1, vel / 4)));
      frontIdx = fi;
    }
    drawSky(t);
    if ((moving || !reduce) && visible && !document.hidden) kick();
  }
  function kick() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); }

  hero.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || e.target.closest('.h-core a, .h-core button')) return;
    var r = hero.getBoundingClientRect();
    drag.on = true; drag.x = e.clientX; drag.t = performance.now(); drag.moved = 0; drag.used = false;
    drag.sign = e.clientY - r.top > st.cy ? -1 : 1; vel *= .2; kick();
  });
  addEventListener('pointermove', function (e) {
    if (!drag.on) return;
    var t = performance.now(), dx = e.clientX - drag.x, dts = Math.max(1, t - drag.t) / 1000;
    drag.x = e.clientX; drag.t = t; drag.moved += Math.abs(dx);
    var d = drag.sign * dx / (st.rx * .85);
    phase += d; farPhase -= d * .4; vel = vel * .6 - d / dts * .4;
    if (drag.moved > 6 && !drag.used) { drag.used = true; hero.classList.add('grabbing'); setHot(null); help.classList.add('gone'); }
    kick();
  }, { passive: true });
  function endDrag() {
    if (!drag.on) return;
    drag.on = false; hero.classList.remove('grabbing');
    vel = Math.max(-7, Math.min(7, vel));
    setTimeout(function () { drag.used = false; }, 0); kick();
  }
  addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);
  new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) { last = 0; kick(); } }).observe(hero);
  document.addEventListener('visibilitychange', function () { last = 0; kick(); });
  addEventListener('resize', function () { clearTimeout(layout._t); layout._t = setTimeout(layout, 120); });
  addEventListener('scroll', function () { $('#hdr').classList.toggle('solid', scrollY > 40); kick(); }, { passive: true });
  build(); layout();
  $('#hdr').classList.toggle('solid', scrollY > 40);

  // Sound: first tap or key press unlocks audio; the tiles scatter back out with a flourish.
  if (FX) {
    FX.whenUnlocked(function (e) {
      if (e && e.target && e.target.closest && e.target.closest('#snd')) return;
      if (scrollY < innerHeight * .6) { cards.forEach(function (c) { c.spawn = 0; }); frontIdx = null; kick(); FX.sound.scatter(); }
    });
    var sb = $('#snd');
    var syncSnd = function () { var on = FX.isOn(); sb.setAttribute('aria-pressed', String(on)); sb.setAttribute('aria-label', on ? 'Sound on' : 'Sound off'); };
    sb.addEventListener('click', function () { FX.toggle(); syncSnd(); if (FX.isOn()) FX.sound.click(); });
    syncSnd();
  }

  /* ---------- 2. page ---------- */
  // marquee: two copies of the wide renders for a seamless loop
  var wide = Object.keys(PLANS).map(function (k) { return 'assets/renders/' + k + '-wide.jpg'; })
    .concat(Object.keys(PLANS).map(function (k) { return 'assets/renders/' + k + '-inside-1.jpg'; }));
  $('#marq').innerHTML = wide.concat(wide).map(function (s) { return '<img src="' + s + '" alt="" loading="lazy" decoding="async">'; }).join('');

  // reveal on scroll, staggered within a row
  var io = new IntersectionObserver(function (en) {
    en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px' });
  $$('.rv').forEach(function (el) {
    var sib = el.parentElement ? $$(':scope > .rv', el.parentElement) : [];
    el.style.setProperty('--d', (Math.max(0, sib.indexOf(el)) % 4 * .08) + 's');
    io.observe(el);
  });

  // cost calculator
  var sq = $('#sqft');
  function money(n) { return '₹' + Math.round(n).toLocaleString('en-IN'); }
  function calc() {
    var a = +sq.value;
    $('#sqftO').textContent = a.toLocaleString('en-IN') + ' sq ft';
    $('#oldCost').textContent = money(a * 3 + 15000) + ' – ' + money(a * 12 + 35000);
  }
  sq.addEventListener('input', calc); calc();

  // before / after
  $$('#baTabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.dataset.k;
      $$('#baTabs button').forEach(function (o) { o.setAttribute('aria-selected', String(o === b)); });
      [['#baPlan', 'assets/plans/' + k + '.png', '2D floor plan of a ' + PLANS[k]], ['#baModel', 'assets/renders/' + k + '-wide.jpg', '3D model of the same ' + PLANS[k] + ' made by 2-3D']].forEach(function (x) {
        var img = $(x[0]); img.style.opacity = 0;
        setTimeout(function () { img.src = x[1]; img.alt = x[2]; img.onload = function () { img.style.opacity = 1; }; }, 200);
      });
      if (FX) FX.sound.tick(0);
    });
  });

  // explainer video
  var vid = $('#vid'), vbox = $('#video');
  function play() {
    vbox.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    vbox.classList.add('playing'); vid.controls = true; vid.play().catch(function () {});
  }
  $$('[data-play]').forEach(function (b) { b.addEventListener('click', play); });
  vid.addEventListener('ended', function () { vbox.classList.remove('playing'); vid.controls = false; });

  // walkthrough films play only while on screen
  var vio = new IntersectionObserver(function (en) {
    en.forEach(function (e) { var v = e.target; if (e.isIntersecting) { if (v.preload === 'none') v.preload = 'auto'; v.play().catch(function () {}); } else v.pause(); });
  }, { threshold: .35 });
  if (!reduce) $$('video[data-auto]').forEach(function (v) { vio.observe(v); });
  else $$('video[data-auto]').forEach(function (v) { v.controls = true; v.preload = 'metadata'; });

  // lightbox
  var lb = $('#lb');
  function openLB(t) { $('#lbImg').src = t.src; $('#lbImg').alt = t.label; $('#lbCap').textContent = t.label; lb.hidden = false; $('.lb-x').focus(); }
  function closeLB() { lb.hidden = true; }
  lb.addEventListener('click', function (e) { if (e.target === lb || e.target.closest('.lb-x')) closeLB(); });
  addEventListener('keydown', function (e) { if (e.key === 'Escape' && !lb.hidden) closeLB(); });
})();
