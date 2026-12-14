/* Inraa voice assistant: a floating robot that talks with visitors (speech in and out, or typing),
   finds out who they are and why they came, and emails the details to the team.

   - Job seekers hear the current openings (read live from /careers/), answer a few screening questions,
     and are asked to email their portfolio.
   - Clients describe what they want built, or hear about our products, then leave contact details.
   Details are sent to LEAD_TO through FormSubmit (the same service the careers form uses).
   Voice uses the browser's own speech engine, so there is no server or API cost. Browsers without
   speech recognition (Firefox) get the same conversation by typing.

   Add to a page:  <script src="/assets/js/config.js"></script>  <script src="/assets/js/voice-agent.js" defer></script>  */
(function () {
  if (window.__inraaVA) return;
  window.__inraaVA = true;

  var CFG = window.INRAA || {};
  var LEAD_TO = CFG.email || 'hello@inraasolution.com';
  var CAREERS_URL = '/careers/';
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var TTS = 'speechSynthesis' in window;

  // ------------------------------------------------------------------ styles
  var css = `
.iva-fab{position:fixed;right:max(18px,env(safe-area-inset-right,0px));bottom:max(18px,env(safe-area-inset-bottom,0px));z-index:70;width:76px;height:76px;border:0;padding:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
.iva-fab{border-radius:50%;background:radial-gradient(circle at 30% 25%,#9cc3ff 0,#5b8fe0 45%,#2b62c4 100%);box-shadow:0 10px 26px rgba(34,109,180,.45)}
.iva-fab svg{position:absolute;inset:7px;width:calc(100% - 14px);height:calc(100% - 14px);overflow:visible;filter:drop-shadow(0 4px 6px rgba(10,40,110,.35));animation:iva-bob 3.2s ease-in-out infinite}
.iva-fab:focus-visible{outline:2px solid #226db4;outline-offset:4px;border-radius:50%}
.iva-fab .iva-arm-l{transform-origin:24px 52px;animation:iva-wave 3.2s ease-in-out infinite}
.iva-fab .iva-eyes{transform-origin:50px 50px;animation:iva-blink 4.5s infinite}
.iva-ring{position:absolute;inset:0;border-radius:50%;border:3px solid rgba(43,98,196,.55);animation:iva-ring 2.4s ease-out infinite;pointer-events:none}
.iva-badge{position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;border-radius:10px;background:#e42527;color:#fff;font:600 12px/20px var(--z-font,"DM Sans",sans-serif);text-align:center;box-shadow:0 0 0 2px #fff;animation:iva-pop 1.6s ease-in-out infinite}
.iva-tip{position:fixed;right:max(104px,calc(env(safe-area-inset-right,0px) + 104px));bottom:calc(max(18px,env(safe-area-inset-bottom,0px)) + 20px);z-index:70;max-width:230px;background:#fff;color:#1f1f1f;border:1px solid #e6e6e6;border-radius:14px 14px 4px 14px;padding:10px 30px 10px 14px;font:400 14px/1.4 var(--z-font,"DM Sans",sans-serif);box-shadow:0 10px 30px rgba(0,0,0,.12);cursor:pointer;animation:iva-in .35s ease-out}
.iva-tip b{display:block;font-weight:600;color:#000}
.iva-tip .iva-x{position:absolute;top:4px;right:6px;border:0;background:none;color:#8a8a8a;font-size:18px;line-height:1;cursor:pointer;padding:2px 4px}
.iva-panel{position:fixed;right:max(18px,env(safe-area-inset-right,0px));bottom:max(18px,env(safe-area-inset-bottom,0px));z-index:71;width:380px;height:min(620px,calc(100vh - 110px));display:flex;flex-direction:column;background:#fff;border:1px solid #e6e6e6;border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.18);overflow:hidden;font-family:var(--z-font,"DM Sans",sans-serif);color:#1f1f1f;animation:iva-in .25s ease-out}
.iva-panel[hidden],.iva-tip[hidden],.iva-fab[hidden]{display:none}
.iva-head{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 14px;background:linear-gradient(135deg,#226db4,#5b8fe0);color:#fff}
.iva-head svg{width:40px;height:40px;flex:none}
.iva-head .t{flex:1;line-height:1.25}.iva-head .t b{display:block;font-weight:600;font-size:15px}.iva-head .t span{font-size:12px;opacity:.85}
.iva-ib{border:0;background:rgba(255,255,255,.16);color:#fff;width:32px;height:32px;border-radius:50%;cursor:pointer;display:grid;place-items:center;flex:none}
.iva-ib:hover{background:rgba(255,255,255,.28)}.iva-ib svg{width:17px;height:17px}
.iva-log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:8px;background:#f7f9fc}
.iva-m{max-width:86%;padding:9px 12px;border-radius:14px;font-size:14.5px;line-height:1.45;white-space:pre-line;word-wrap:break-word}
.iva-m.b{align-self:flex-start;background:#fff;border:1px solid #e6e6e6;border-bottom-left-radius:4px}
.iva-m.u{align-self:flex-end;background:#226db4;color:#fff;border-bottom-right-radius:4px}
.iva-m a{color:inherit;text-decoration:underline}
.iva-cards{display:flex;flex-direction:column;gap:6px;align-self:stretch}
.iva-card{display:block;padding:9px 12px;border:1px solid #e6e6e6;border-radius:12px;background:#fff;color:#1f1f1f;font-size:13.5px;line-height:1.4;text-decoration:none}
.iva-card b{color:#226db4;font-weight:600}.iva-card:hover{border-color:#226db4;text-decoration:none}
.iva-chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 14px 0;background:#fff}
.iva-chip{border:1px solid #226db4;background:#fff;color:#226db4;border-radius:16px;padding:5px 11px;font-weight:500;font-size:13px;font-family:inherit;cursor:pointer}
.iva-chip:hover{background:#ecf3fc}
.iva-bar{display:flex;align-items:center;gap:8px;padding:10px 12px 12px;background:#fff;border-top:1px solid #f0f0f0}
.iva-bar input{flex:1;min-width:0;border:1px solid #e6e6e6;border-radius:20px;padding:9px 14px;font-weight:400;font-size:14.5px;font-family:inherit;color:#1f1f1f;background:#fff}
.iva-bar input:focus{outline:none;border-color:#226db4}
.iva-mic,.iva-send{width:40px;height:40px;border-radius:50%;border:0;cursor:pointer;display:grid;place-items:center;flex:none}
.iva-mic{background:#ecf3fc;color:#226db4}.iva-mic svg,.iva-send svg{width:19px;height:19px}
.iva-mic.on{background:#e42527;color:#fff;animation:iva-pulse 1.2s ease-in-out infinite}
.iva-send{background:#226db4;color:#fff}
.iva-status{font-size:12px;color:#8a8a8a;padding:0 14px 2px;min-height:0;background:#fff}
.iva-form{align-self:stretch;background:#fff;border:1px solid #e6e6e6;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px}
.iva-form label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:#5c5c5c}
.iva-form input,.iva-form select,.iva-form textarea{border:1px solid #e6e6e6;border-radius:8px;padding:7px 9px;font-weight:400;font-size:14px;font-family:inherit;color:#1f1f1f;background:#fff;width:100%;box-sizing:border-box}
.iva-form textarea{min-height:64px;resize:vertical}
.iva-form .iva-go{margin-top:4px;border:0;border-radius:20px;background:#e42527;color:#fff;font-weight:600;font-size:14px;font-family:inherit;padding:10px;cursor:pointer}
.iva-form .iva-go:disabled{opacity:.6;cursor:default}
.iva-form .iva-err{color:#e42527;font-size:12.5px}
.iva-form .iva-note{font-size:11.5px;color:#8a8a8a}
.iva-speaking .iva-mouth{animation:iva-talk .28s ease-in-out infinite alternate}
.iva-dots span{display:inline-block;width:6px;height:6px;margin:0 2px;border-radius:50%;background:#8a8a8a;animation:iva-dot 1s infinite}.iva-dots span:nth-child(2){animation-delay:.15s}.iva-dots span:nth-child(3){animation-delay:.3s}
body.mm-open .iva-fab,body.mm-open .iva-tip{display:none}
@keyframes iva-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes iva-wave{0%,55%,100%{transform:rotate(0)}62%{transform:rotate(-22deg)}70%{transform:rotate(8deg)}78%{transform:rotate(-18deg)}86%{transform:rotate(4deg)}}
@keyframes iva-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes iva-ring{0%{transform:scale(.85);opacity:.9}100%{transform:scale(1.35);opacity:0}}
@keyframes iva-pop{0%,100%{transform:scale(1)}50%{transform:scale(1.15)}}
@keyframes iva-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes iva-pulse{0%,100%{box-shadow:0 0 0 0 rgba(228,37,39,.5)}50%{box-shadow:0 0 0 8px rgba(228,37,39,0)}}
@keyframes iva-talk{from{transform:scaleY(.6)}to{transform:scaleY(1.5)}}
@keyframes iva-dot{0%,100%{opacity:.3}50%{opacity:1}}
@media (max-width:560px){.iva-panel{right:0;left:0;bottom:0;width:auto;height:min(88vh,680px);border-radius:18px 18px 0 0}.iva-fab{width:66px;height:66px}.iva-tip{right:92px}}
@media (prefers-reduced-motion:reduce){.iva-fab svg,.iva-fab .iva-arm-l,.iva-ring,.iva-badge{animation:none}}`;
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  // ------------------------------------------------------------------ robot (drawn from the supplied design)
  function robot(id) {
    return '<svg viewBox="0 0 100 100" aria-hidden="true"><defs>' +
      '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe7f5"/></linearGradient>' +
      '<linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bfe0ff"/><stop offset="1" stop-color="#6fa8f0"/></linearGradient>' +
      '<radialGradient id="' + id + 'g" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset="1" stop-color="#e8f3ff" stop-opacity=".9"/></radialGradient></defs>' +
      '<ellipse class="iva-arm-l" cx="17" cy="40" rx="7" ry="13" transform="rotate(-28 17 40)" fill="url(#' + id + 'b)" stroke="#cdd9ee" stroke-width="1"/>' +
      '<ellipse cx="86" cy="64" rx="5.5" ry="9" transform="rotate(10 86 64)" fill="url(#' + id + 'b)" stroke="#cdd9ee" stroke-width="1"/>' +
      '<path d="M30 30 L34 18 Q36 14 40 19 L44 25 L56 25 L60 19 Q64 14 66 18 L70 30 Q82 38 82 58 Q82 84 50 86 Q18 84 18 58 Q18 38 30 30 Z" fill="url(#' + id + 'b)" stroke="#cdd9ee" stroke-width="1"/>' +
      '<rect x="28" y="36" width="44" height="34" rx="14" fill="url(#' + id + 's)"/>' +
      '<rect x="30" y="38" width="40" height="30" rx="12" fill="#9fcdfc" opacity=".55"/>' +
      '<g class="iva-eyes"><rect x="38" y="45" width="8" height="7" rx="2.2" fill="url(#' + id + 'g)"/><rect x="54" y="45" width="8" height="7" rx="2.2" fill="url(#' + id + 'g)"/></g>' +
      '<path class="iva-mouth" style="transform-origin:50px 60px" d="M45 58 Q50 63 55 58" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '</svg>';
  }
  var ICON = {
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M17 10l4 4M21 10l-4 4"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l16-8-6 16-2-6z"/></svg>',
  };

  // ------------------------------------------------------------------ DOM
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var fab = el('button', 'iva-fab', robot('ivf') + '<span class="iva-ring"></span><span class="iva-badge">1</span>');
  fab.type = 'button';
  fab.setAttribute('aria-label', 'Talk to Inraa’s voice assistant');
  var tip = el('div', 'iva-tip', '<button class="iva-x" type="button" aria-label="Dismiss">×</button><b>Hi! Need help?</b>Tap me and just talk, I’ll answer your questions.');
  tip.hidden = true;
  var panel = el('section', 'iva-panel');
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Inraa voice assistant');
  panel.innerHTML =
    '<div class="iva-head">' + robot('ivh') + '<div class="t"><b>Inraa Assistant</b><span class="iva-sub">' + (SR ? 'Talk or type' : 'Type your answers') + '</span></div>' +
    (TTS ? '<button class="iva-ib iva-snd" type="button" aria-label="Mute voice">' + ICON.sound + '</button>' : '') +
    '<button class="iva-ib iva-cls" type="button" aria-label="Close">' + ICON.close + '</button></div>' +
    '<div class="iva-log" aria-live="polite"></div><div class="iva-chips"></div><div class="iva-status"></div>' +
    '<form class="iva-bar">' + (SR ? '<button class="iva-mic" type="button" aria-label="Speak">' + ICON.mic + '</button>' : '') +
    '<input type="text" aria-label="Your answer" placeholder="' + (SR ? 'Speak, or type here…' : 'Type here…') + '" autocomplete="off">' +
    '<button class="iva-send" type="submit" aria-label="Send">' + ICON.send + '</button></form>';
  document.body.appendChild(tip);
  document.body.appendChild(fab);
  document.body.appendChild(panel);

  var log = panel.querySelector('.iva-log'), chipsBox = panel.querySelector('.iva-chips'), status = panel.querySelector('.iva-status');
  var bar = panel.querySelector('.iva-bar'), input = bar.querySelector('input'), micBtn = bar.querySelector('.iva-mic');
  var sndBtn = panel.querySelector('.iva-snd'), head = panel.querySelector('.iva-head');

  // Get noticed: show the tip after a few seconds, once per visit.
  var seen = false;
  try { seen = sessionStorage.getItem('iva-seen') === '1'; } catch (e) {}
  if (!seen) setTimeout(function () { if (panel.hidden) tip.hidden = false; }, 4000);
  tip.addEventListener('click', function (e) { if (e.target.closest('.iva-x')) { tip.hidden = true; markSeen(); return; } open(); });
  function markSeen() { try { sessionStorage.setItem('iva-seen', '1'); } catch (e) {} var b = fab.querySelector('.iva-badge'); if (b) b.remove(); var r = fab.querySelector('.iva-ring'); if (r) r.remove(); }

  // ------------------------------------------------------------------ speech
  var muted = false, voiceOn = !!SR, rec = null, listening = false, speakTimer = null;
  try { muted = localStorage.getItem('iva-muted') === '1'; } catch (e) {}
  function paintSnd() { if (sndBtn) { sndBtn.innerHTML = muted ? ICON.mute : ICON.sound; sndBtn.setAttribute('aria-label', muted ? 'Unmute voice' : 'Mute voice'); } }
  paintSnd();
  if (sndBtn) sndBtn.addEventListener('click', function () { muted = !muted; try { localStorage.setItem('iva-muted', muted ? '1' : '0'); } catch (e) {} if (muted && TTS) speechSynthesis.cancel(); paintSnd(); });

  var voice = null;
  function pickVoice() {
    if (!TTS) return;
    var vs = speechSynthesis.getVoices();
    voice = vs.find(function (v) { return /en-IN/i.test(v.lang) && /female|heera|neerja|veena|google/i.test(v.name); }) ||
      vs.find(function (v) { return /en-IN/i.test(v.lang); }) ||
      vs.find(function (v) { return /en-(GB|US)/i.test(v.lang) && /female|zira|aria|jenny|samantha|google/i.test(v.name); }) ||
      vs.find(function (v) { return /^en/i.test(v.lang); }) || null;
  }
  if (TTS) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  function speak(text, then) {
    var plain = text.replace(/<[^>]+>/g, '').replace(/hello@inraasolution\.com/g, 'hello at inraa solution dot com').replace(/₹/g, 'rupees ');
    if (!TTS || muted || panel.hidden) { if (then) then(); return; }
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(plain);
    if (voice) u.voice = voice;
    u.lang = voice ? voice.lang : 'en-IN';
    u.rate = 1.02;
    var done = false;
    function fin() { if (done) return; done = true; clearTimeout(speakTimer); head.classList.remove('iva-speaking'); if (then) then(); }
    u.onend = fin; u.onerror = fin;
    head.classList.add('iva-speaking');
    speechSynthesis.speak(u);
    speakTimer = setTimeout(fin, 2500 + plain.length * 75); // some browsers never fire onend
  }

  function listen() {
    if (!SR || !voiceOn || listening || panel.hidden) return;
    rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    var finalText = '';
    rec.onresult = function (e) {
      var t = '';
      for (var i = e.resultIndex; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) finalText += e.results[i][0].transcript; }
      input.value = finalText || t;
    };
    rec.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { voiceOn = false; setStatus('Microphone is blocked, so please type your answers.'); }
    };
    rec.onend = function () {
      listening = false; micBtn.classList.remove('on'); setStatus('');
      var t = (finalText || '').trim();
      if (t) { input.value = ''; handle(t); }
    };
    try { if (TTS) speechSynthesis.cancel(); rec.start(); listening = true; micBtn.classList.add('on'); setStatus('Listening… speak now'); } catch (e) { listening = false; }
  }
  function stopListening() { if (rec && listening) { try { rec.abort(); } catch (e) {} } listening = false; if (micBtn) micBtn.classList.remove('on'); setStatus(''); }
  if (micBtn) micBtn.addEventListener('click', function () { if (listening) { stopListening(); return; } voiceOn = true; listen(); });
  function setStatus(t) { status.textContent = t; status.style.padding = t ? '4px 14px 0' : '0 14px'; }

  // ------------------------------------------------------------------ chat primitives
  var transcript = [];
  function add(who, html) {
    var m = el('div', 'iva-m ' + who, html);
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
    transcript.push((who === 'b' ? 'Assistant: ' : 'Visitor: ') + m.textContent);
    return m;
  }
  function chips(list) {
    chipsBox.innerHTML = '';
    (list || []).forEach(function (c) {
      var b = el('button', 'iva-chip', esc(c));
      b.type = 'button';
      b.addEventListener('click', function () { stopListening(); handle(c); });
      chipsBox.appendChild(b);
    });
  }
  // Bot says something; when it finishes speaking, listen for the reply (unless a form is waiting).
  function say(html, opts) {
    opts = opts || {};
    chips(opts.chips);
    add('b', html);
    speak(opts.speak || html, function () { if (!opts.noListen && step) listen(); });
  }
  function cards(items) {
    var box = el('div', 'iva-cards');
    items.forEach(function (it) {
      var a = el('a', 'iva-card', '<b>' + esc(it.name) + '</b> · ' + esc(it.text));
      a.href = it.url; if (/^https?:/.test(it.url)) { a.target = '_blank'; a.rel = 'noopener'; }
      box.appendChild(a);
    });
    log.appendChild(box);
    log.scrollTop = log.scrollHeight;
  }

  bar.addEventListener('submit', function (e) {
    e.preventDefault();
    var t = input.value.trim();
    if (!t) return;
    input.value = '';
    stopListening();
    handle(t);
  });

  // ------------------------------------------------------------------ understanding answers
  var low = function (s) { return s.toLowerCase(); };
  function has(s, words) { s = low(s); return words.some(function (w) { return s.indexOf(w) >= 0; }); }
  function yes(s) { return has(s, ['yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'of course', 'definitely', 'willing', 'ready', 'can do', 'fine', 'absolutely', 'haan', 'already']) && !no(s); }
  function no(s) { return /\b(no|nope|not|never|can't|cannot|won't|unable|don't)\b/i.test(s); }
  function cleanName(s) {
    s = s.replace(/^(hi|hello|hey)[,!. ]*/i, '').replace(/^(my name is|my name's|this is|i am|i'm|it's|it is|call me|name is)\s+/i, '').replace(/[.!?,]+$/, '').trim();
    s = s.split(/\s+/).slice(0, 4).join(' ');
    return s.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  function cleanPlace(s) { return s.replace(/^(i am |i'm )?(from|in|based in|connecting from|calling from)\s+/i, '').replace(/^(i am|i'm)\s+(from|in)\s+/i, '').replace(/[.!?]+$/, '').trim(); }
  function spokenEmail(s) {
    var t = ' ' + low(s) + ' ';
    t = t.replace(/\s(at the rate( of)?|at)\s/g, '@').replace(/\s(dot|period|point)\s/g, '.').replace(/\s(underscore)\s/g, '_').replace(/\s(dash|hyphen)\s/g, '-');
    t = t.replace(/^(my email (id )?is|email (id )?is|it is|it's)\s*/i, '').replace(/\s+/g, '');
    return t.replace(/[.,]+$/, '');
  }
  var NUM = { zero: '0', oh: '0', o: '0', one: '1', two: '2', to: '2', too: '2', three: '3', four: '4', for: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
  function spokenPhone(s) {
    var out = '', words = low(s).replace(/plus/g, ' + ').split(/[\s,.-]+/), rep = 1;
    words.forEach(function (w) {
      if (w === 'double') { rep = 2; return; }
      if (w === 'triple') { rep = 3; return; }
      var d = /^\+?\d+$/.test(w) ? w : NUM[w];
      if (w === '+') { out += '+'; return; }
      if (d != null) { out += rep > 1 && d.length === 1 ? Array(rep + 1).join(d) : d; }
      rep = 1;
    });
    return out;
  }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

  // ------------------------------------------------------------------ data from the site
  var openings = null; // [{title, facts:[...], url}]
  function loadOpenings() {
    if (openings) return Promise.resolve(openings);
    return fetch(CAREERS_URL, { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
      var d = new DOMParser().parseFromString(html, 'text/html');
      var h = d.querySelector('.job h1, main h1');
      openings = h ? [{ title: h.textContent.trim(), facts: Array.prototype.map.call(d.querySelectorAll('.facts span'), function (s) { return s.textContent.trim(); }), url: CAREERS_URL }] : [];
      return openings;
    }).catch(function () { openings = []; return openings; });
  }
  function products() {
    var p = CFG.products || {};
    var list = Object.keys(p).map(function (k) { return { name: p[k].name, text: p[k].tagline + (p[k].price ? ' (' + p[k].price + ')' : ''), url: p[k].url || '/#products' }; });
    if (!list.length) list = [
      { name: 'Plotskart', text: 'Plot and flat sales for real-estate developers', url: 'https://plotskart.in' },
      { name: 'Mandapkart', text: 'Online bookings for mahals and wedding venues', url: 'https://mandapkart.in' },
      { name: 'Fitcheq', text: 'Diet, workouts and progress for gyms', url: 'https://fitcheq.inraasolution.com/demo/' },
      { name: 'SmartCAD', text: 'Parking drawings to PTV Vissim models', url: '/SmartCAD/' },
    ];
    list.push({ name: '2-3D', text: 'Drawings to 3D in the browser for builders, plot promoters and interior designers', url: '/2-3D/' });
    return list;
  }

  // ------------------------------------------------------------------ conversation
  var lead = {}, step = null;
  var INTENTS = ['Looking for a job or internship', 'I want an app or software built', 'Just exploring your products'];
  var CLIENT_KINDS = ['Convert my website into an app', 'I have an app idea', 'Explore your products'];
  var SKILLS = ['App development (mobile or web apps)', 'Front-end / UI', 'Backend / databases', 'Data or AI', 'Testing / QA', 'Design', 'Something else'];

  function go(next, html, opts) { step = next; say(html, opts); }

  function start() {
    lead = { page: location.href, started: new Date().toString() };
    transcript = [];
    log.innerHTML = '';
    go('name', 'Hi, I’m the Inraa Assistant. 👋\nI can tell you about our products, help you start a project, or tell you about jobs at Inraa.\n\nFirst, what’s your name?',
      { speak: 'Hi, I’m the Inraa Assistant. I can tell you about our products, help you start a project, or tell you about jobs at Inraa. First, what’s your name?' });
  }

  function handle(text) {
    add('u', esc(text));
    chips([]);
    var s = step;
    if (!s) return;

    if (s === 'name') {
      lead.name = cleanName(text) || text;
      return go('where', 'Nice to meet you, ' + esc(lead.name) + '. Where are you connecting from? (City and country)');
    }
    if (s === 'where') {
      lead.location = cleanPlace(text) || text;
      return go('intent', 'Thanks! What brings you to Inraa today?', { chips: INTENTS });
    }
    if (s === 'intent') {
      if (has(text, ['job', 'career', 'intern', 'placement', 'hiring', 'vacanc', 'opening', 'work for', 'work with you', 'join', 'fresher', 'resume', 'cv', 'apply'])) return candidate();
      if (has(text, ['explor', 'product', 'offering', 'just looking', 'browsing', 'what do you', 'what you do', 'services'])) { lead.type = 'Client'; return explore(); }
      if (has(text, ['app', 'software', 'website', 'site', 'build', 'develop', 'project', 'quote', 'idea', 'convert', 'automat', 'business', 'client', 'need'])) return client();
      return go('intent', 'Sorry, I didn’t catch that. Are you looking for a job, do you want something built, or are you exploring our products?', { chips: INTENTS });
    }

    // ---------- job seeker
    if (s === 'relocate') {
      lead.relocate = yes(text) ? 'Yes' : no(text) ? 'No' : text;
      var msg = lead.relocate === 'No' ? 'Thanks for being upfront. The role is in our Coimbatore office, five days a week, so do keep that in mind.\n\n' : 'Great. ';
      return go('skill', msg + 'What are you best at?', { chips: SKILLS });
    }
    if (s === 'skill') {
      lead.skill = text;
      lead.appDev = has(text, ['app', 'android', 'ios', 'flutter', 'react', 'kotlin', 'swift', 'mobile', 'full stack', 'fullstack', 'full-stack', 'javascript', 'web app']);
      if (lead.appDev) return go('built', 'That’s exactly what we’re looking for. Tell me briefly about an app you’ve built: what it does and what you used to build it.');
      return go('built', 'Thanks. Right now we’re specifically looking for people who are good at application development. Have you built any apps, even small or college projects? Tell me briefly.');
    }
    if (s === 'built') {
      lead.projects = text;
      return go('cemail', 'Thanks for sharing. What’s your email address, so our team can reply to you?');
    }
    if (s === 'cemail') {
      var em = spokenEmail(text);
      if (!EMAIL_RE.test(em)) return go('cemail', 'I couldn’t quite get that email. Could you type it in the box below?', { noListen: true });
      lead.email = em;
      return showForm();
    }

    // ---------- client
    if (s === 'kind') {
      if (has(text, ['explor', 'product', 'offering'])) return explore();
      if (has(text, ['website', 'site', 'convert', 'existing', 'web'])) { lead.need = 'Convert an existing website into an app'; return go('url', 'Got it. What’s your website address?'); }
      if (has(text, ['idea', 'new', 'build', 'start'])) { lead.need = 'Build an app from an idea'; return go('idea', 'Exciting! Describe your idea in a sentence or two: what should the app do, and who will use it?'); }
      return go('kind', 'Which of these fits best?', { chips: CLIENT_KINDS });
    }
    if (s === 'url') {
      lead.website = text.replace(/\s+dot\s+/gi, '.').replace(/\s+/g, '');
      return go('req', 'Thanks. What should the app do? Tell me the must-have features, for example online orders, payments, bookings or notifications.');
    }
    if (s === 'idea') { lead.requirement = text; return go('platform', 'Who should it run on?', { chips: ['Android and iPhone', 'Android only', 'iPhone only', 'Web', 'Not sure yet'] }); }
    if (s === 'req') { lead.requirement = text; return go('platform', 'Which platforms do you need?', { chips: ['Android and iPhone', 'Android only', 'iPhone only', 'Web', 'Not sure yet'] }); }
    if (s === 'platform') { lead.platform = text; return go('when', 'When would you like it to go live?', { chips: ['Within 1 month', '1–3 months', '3–6 months', 'No fixed date'] }); }
    if (s === 'when') { lead.timeline = text; return contactStep(); }
    if (s === 'wantContact') {
      if (yes(text) || has(text, ['call', 'contact', 'demo', 'talk'])) { lead.need = lead.need || 'Interested in our products'; return go('interest', 'Which product interests you most, or what would you like to talk about?', { chips: products().map(function (p) { return p.name; }).concat(['Something custom']) }); }
      step = 'done';
      return say('No problem. You can browse everything on this site, or write to us any time at <a href="mailto:' + LEAD_TO + '">' + LEAD_TO + '</a>. Have a great day, ' + esc(lead.name) + '!', { chips: ['Start over'] });
    }
    if (s === 'interest') { lead.requirement = 'Interested in: ' + text; return contactStep(); }
    if (s === 'mode') {
      lead.mode = has(text, ['phone', 'call', 'whatsapp', 'mobile']) ? 'Phone' : 'Email';
      if (lead.mode === 'Phone') return go('time', 'What’s a good time to call you? (Your local time)', { chips: ['Morning (9–12)', 'Afternoon (12–4)', 'Evening (4–7)', 'Any time'] });
      return go('email', 'And your email address?');
    }
    if (s === 'time') { lead.callTime = text; return go('phone', 'What’s your phone number, with country code?'); }
    if (s === 'phone') {
      var ph = spokenPhone(text);
      if (ph.replace(/\D/g, '').length < 7) return go('phone', 'I couldn’t get the full number. Could you type it below, with the country code?', { noListen: true });
      lead.phone = ph;
      return go('email', 'Thanks. And your email address?');
    }
    if (s === 'email') {
      var e2 = spokenEmail(text);
      if (!EMAIL_RE.test(e2)) return go('email', 'I couldn’t quite get that email. Could you type it in the box below?', { noListen: true });
      lead.email = e2;
      if (lead.mode === 'Email') return go('phoneOpt', 'Would you like to share a phone number too? Say the number, or say “skip”.', { chips: ['Skip'] });
      return showForm();
    }
    if (s === 'phoneOpt') {
      if (!has(text, ['skip', 'no'])) { var p2 = spokenPhone(text); if (p2.replace(/\D/g, '').length >= 7) lead.phone = p2; }
      return showForm();
    }
    if (s === 'done') { if (has(text, ['start', 'over', 'again'])) return start(); }
  }

  function candidate() {
    lead.type = 'Job seeker';
    step = 'relocate';
    var thinking = add('b', '<span class="iva-dots"><span></span><span></span><span></span></span>');
    loadOpenings().then(function (list) {
      thinking.remove(); transcript.pop();
      var o = list[0];
      var txt = o
        ? 'Here’s what we’re hiring for right now:\n\n• ' + esc(o.title) + (o.facts.length ? ' (' + esc(o.facts.join(', ')) + ')' : '') + '\n\nYou can read the full details on our <a href="' + o.url + '">careers page</a>.'
        : 'There are no open positions listed right now, but we’re always happy to meet good developers.';
      lead.opening = o ? o.title : 'No listed opening';
      say(txt + '\n\nThe role is in person at our Coimbatore office, five days a week. Are you willing to move to Coimbatore and work from the office?', {
        chips: ['Yes, I can', 'I’m already in Coimbatore', 'No'],
        speak: (o ? 'Right now we’re hiring for ' + o.title + '. ' + o.facts.join(', ') + '. ' : '') + 'The role is in person at our Coimbatore office, five days a week. Are you willing to move to Coimbatore and work from the office?',
      });
    });
  }

  function client() {
    lead.type = 'Client';
    go('kind', 'Great, we’d love to help. Which of these fits best?', { chips: CLIENT_KINDS });
  }

  function explore() {
    lead.need = 'Exploring products';
    var list = products();
    step = 'wantContact';
    chips([]);
    add('b', 'Here’s what we offer. Each one is run by us and judged on the result it delivers for your business:');
    cards(list);
    say('Tap any of them to learn more. We also build custom apps and software.\n\nWould you like our team to contact you for a demo or a chat?', {
      chips: ['Yes, please contact me', 'No, just browsing'],
      speak: 'Here’s what we offer: ' + list.map(function (p) { return p.name + ', ' + p.text.replace(/\(.*\)/, ''); }).join('. ') + '. We also build custom apps. Would you like our team to contact you for a demo or a chat?',
    });
  }

  function contactStep() {
    go('mode', 'Thanks, ' + esc(lead.name) + '. How would you like us to contact you?', { chips: ['Email', 'Phone call'] });
  }

  // Review form: everything collected, editable, then sent to the team.
  function showForm() {
    step = 'form';
    stopListening();
    chips([]);
    var isJob = lead.type === 'Job seeker';
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) {}
    var fields = isJob
      ? [['name', 'Name', 'text'], ['location', 'Current location', 'text'], ['relocate', 'Willing to work from Coimbatore, 5 days a week', 'text'], ['skill', 'Best at', 'text'], ['projects', 'Apps you’ve built', 'area'], ['email', 'Email', 'email']]
      : [['name', 'Name', 'text'], ['location', 'Country / city', 'text'], ['need', 'What you need', 'text'], ['website', 'Website (if any)', 'text'], ['requirement', 'Requirement', 'area'], ['platform', 'Platforms', 'text'], ['timeline', 'Timeline', 'text'],
        ['mode', 'Contact me by', 'select'], ['callTime', 'Best time to call (' + (tz || 'your local time') + ')', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone (with country code)', 'tel']];
    var f = el('form', 'iva-form');
    f.noValidate = true;
    var html = '<div style="font-size:13.5px;color:#1f1f1f;font-weight:600">Please check your details</div>';
    fields.forEach(function (x) {
      var v = esc(lead[x[0]] || '');
      if (x[2] === 'area') html += '<label>' + x[1] + '<textarea name="' + x[0] + '">' + v + '</textarea></label>';
      else if (x[2] === 'select') html += '<label>' + x[1] + '<select name="' + x[0] + '"><option' + (lead.mode !== 'Phone' ? ' selected' : '') + '>Email</option><option' + (lead.mode === 'Phone' ? ' selected' : '') + '>Phone</option></select></label>';
      else html += '<label>' + x[1] + '<input name="' + x[0] + '" type="' + x[2] + '" value="' + v + '"></label>';
    });
    html += '<div class="iva-err" hidden></div><button class="iva-go" type="submit">' + (isJob ? 'Send my details' : 'Send to Inraa') + '</button>' +
      '<div class="iva-note">Your details go only to Inraa’s team at ' + LEAD_TO + ', so we can reply to you.</div>';
    f.innerHTML = html;
    var msg = isJob ? 'Almost done. Please check your details below and fix anything I misheard, then tap Send.' : 'Here’s a summary of your request. Please check it, fix anything I misheard, and tap Send.';
    add('b', msg);
    log.appendChild(f);
    log.scrollTop = log.scrollHeight;
    speak(msg);

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = f.querySelector('.iva-err'), btn = f.querySelector('.iva-go');
      fields.forEach(function (x) { lead[x[0]] = f.elements[x[0]].value.trim(); });
      err.hidden = true;
      if (!lead.name) { err.textContent = 'Please add your name.'; err.hidden = false; return; }
      if (!EMAIL_RE.test(lead.email || '')) { err.textContent = 'Please check your email address.'; err.hidden = false; f.elements.email.focus(); return; }
      if (!isJob && lead.mode === 'Phone' && (lead.phone || '').replace(/\D/g, '').length < 7) { err.textContent = 'Please add a phone number so we can call you.'; err.hidden = false; f.elements.phone.focus(); return; }
      btn.disabled = true; btn.textContent = 'Sending…';
      send(isJob).then(function () {
        f.remove();
        finish(isJob);
      }).catch(function () {
        btn.disabled = false; btn.textContent = 'Try again';
        err.innerHTML = 'Sorry, that didn’t send. Please try again, or email us at <a href="mailto:' + LEAD_TO + '">' + LEAD_TO + '</a>.';
        err.hidden = false;
      });
    });
  }

  function send(isJob) {
    var data = isJob
      ? { 'Lead type': 'Job seeker', Name: lead.name, 'Current location': lead.location, Opening: lead.opening, 'Willing to work from Coimbatore 5 days': lead.relocate, 'Best at': lead.skill, 'Good at app development': lead.appDev ? 'Yes' : 'Not stated', 'Apps built': lead.projects, email: lead.email }
      : { 'Lead type': 'Client', Name: lead.name, 'Country / city': lead.location, Need: lead.need, Website: lead.website, Requirement: lead.requirement, Platforms: lead.platform, Timeline: lead.timeline, 'Contact by': lead.mode, 'Best time to call': lead.callTime, Phone: lead.phone, email: lead.email };
    Object.keys(data).forEach(function (k) { if (!data[k]) delete data[k]; });
    data['Page'] = lead.page;
    data['Conversation'] = transcript.join('\n').slice(0, 4000);
    data._subject = (isJob ? 'Voice assistant · Job seeker: ' : 'Voice assistant · New client lead: ') + lead.name;
    data._replyto = lead.email;
    data._template = 'table';
    data._captcha = 'false';
    return fetch('https://formsubmit.co/ajax/' + LEAD_TO, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data),
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok || String(j.success) !== 'true') throw new Error(j.message || 'send failed'); }); });
  }

  function finish(isJob) {
    step = 'done';
    if (isJob) {
      var m = lead.appDev ? 'Thank you, ' + esc(lead.name) + '! Your details are with our team.\n\nYour next step: email your portfolio and resume to <a href="mailto:' + LEAD_TO + '?subject=Portfolio%20-%20' + encodeURIComponent(lead.name) + '">' + LEAD_TO + '</a>, with links to the apps you’ve built.'
        : 'Thank you, ' + esc(lead.name) + '! Your details are with our team.\n\nPlease email your portfolio and resume to <a href="mailto:' + LEAD_TO + '?subject=Portfolio%20-%20' + encodeURIComponent(lead.name) + '">' + LEAD_TO + '</a>. Include any apps you’ve built; that’s what we look at first.';
      return say(m + '\n\nGood luck!', { chips: ['Start over'], noListen: true, speak: 'Thank you, ' + lead.name + '! Your details are with our team. Please email your portfolio and resume to hello@inraasolution.com. Good luck!' });
    }
    var when = lead.mode === 'Phone' ? 'We’ll call you' + (lead.callTime ? ' in the ' + lead.callTime.toLowerCase().replace(/\s*\(.*\)/, '') : '') + ', usually within one working day.' : 'We’ll email you within one working day.';
    say('Thank you, ' + esc(lead.name) + '! Your request is with our team. ' + when + '\n\nYou can also write to us any time at <a href="mailto:' + LEAD_TO + '">' + LEAD_TO + '</a>.', { chips: ['Start over'], noListen: true });
  }

  // ------------------------------------------------------------------ open / close
  function open() {
    tip.hidden = true; markSeen();
    panel.hidden = false; fab.hidden = true;
    if (!step && !log.children.length) start();
    else input.focus();
  }
  function close() {
    stopListening();
    if (TTS) speechSynthesis.cancel();
    head.classList.remove('iva-speaking');
    panel.hidden = true; fab.hidden = false;
  }
  fab.addEventListener('click', open);
  panel.querySelector('.iva-cls').addEventListener('click', close);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) close(); });
})();
