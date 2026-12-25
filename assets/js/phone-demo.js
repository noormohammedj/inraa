/* Phone agent demo: a phone the visitor can "call". They choose what the caller says; the agent answers aloud, and the
   order slip and call-back note fill in as it happens. The shop is made up and every line is recorded in advance
   (tools/phone/record.py), so nothing is sent anywhere and there is no cost per visit.
   Put <div data-phone-demo></div> on a page and load this file with defer. */
(function () {
  /* lines:start */
  var LINES = {
    hello: ['a', 'Hello, thank you for calling Demo Sweets. I’m Maya, the shop’s AI assistant. I can take an order, check a delivery or answer a question. How can I help?'],
    order: ['c', 'I want one kilo of Mysore pak and half a kilo of murukku.'],
    order_a: ['a', 'Sure. One kilo of Mysore pak is ₹640, and half a kilo of murukku is ₹180. I’ve added both. Anything else?'],
    more: ['c', 'Actually, make the Mysore pak two kilos.'],
    more_a: ['a', 'Done, two kilos of Mysore pak. That also makes your delivery free, because you’re above ₹1,000. Anything else?'],
    gift: ['c', 'What do you suggest for a gift?'],
    gift_a: ['a', 'Kaju katli is a good choice. It’s ₹980 a kilo, and it comes in a gift box. Shall I add half a kilo?'],
    giftyes: ['c', 'Yes, add half a kilo.'],
    giftyes_a: ['a', 'Added, half a kilo of kaju katli in a gift box. Anything else?'],
    giftno: ['c', 'No, not now.'],
    giftno_a: ['a', 'No problem. What else can I do for you?'],
    track: ['c', 'Where is my order? The number is 1042.'],
    track_a: ['a', 'Let me check. Order 1042 left the shop at four o’clock, and should reach you by six this evening. Anything else?'],
    bulk: ['c', 'I need 300 boxes for a wedding, with our names printed on them.'],
    bulk_a: ['a', 'Congratulations! I don’t have a price for printed boxes, so I won’t guess. Our sales team will call you with it. May I have your name?'],
    name: ['c', 'It’s Karthik.'],
    name_a: ['a', 'Thank you, Karthik. Shall they call you on this same number, and what time suits you?'],
    time: ['c', 'Yes, this number. After five is good.'],
    time_a: ['a', 'Noted. The sales team will call you after five today about 300 printed boxes for a wedding. Is there anything else?'],
    real: ['c', 'Wait, are you a real person?'],
    real_a: ['a', 'No, I’m an AI assistant. I can help with most things, and if you’d like a person, I’ll ask someone to call you. What would you like to do?'],
    done: ['c', 'That’s all. Please place the order.'],
    sum_a: ['a', 'Let me read it back. One kilo of Mysore pak and half a kilo of murukku. With ₹50 for delivery, that’s ₹870. Is that right?'],
    sum_b: ['a', 'Let me read it back. Two kilos of Mysore pak and half a kilo of murukku, with free delivery. That’s ₹1,460. Is that right?'],
    sum_k: ['a', 'Let me read it back. Half a kilo of kaju katli in a gift box. With ₹50 for delivery, that’s ₹540. Is that right?'],
    sum_ak: ['a', 'Let me read it back. One kilo of Mysore pak, half a kilo of murukku, and half a kilo of kaju katli, with free delivery. That’s ₹1,310. Is that right?'],
    sum_bk: ['a', 'Let me read it back. Two kilos of Mysore pak, half a kilo of murukku, and half a kilo of kaju katli, with free delivery. That’s ₹1,950. Is that right?'],
    right: ['c', 'Yes, that’s right.'],
    right_a: ['a', 'Lovely. What’s the delivery address?'],
    addr: ['c', 'Twelve, Gandhi Street, Peelamedu.'],
    addr_a: ['a', 'Thank you. Your order is placed. I’ll send a payment link to this number on WhatsApp. Anything else?'],
    wait: ['c', 'Wait, I want to change something.'],
    wait_a: ['a', 'Of course. What would you like to change?'],
    bye: ['c', 'No, thank you. Bye.'],
    bye_a: ['a', 'Thank you for calling Demo Sweets. Have a lovely day!'],
  };
  /* lines:end */

  var SAMPLE = ['order', 'gift', 'giftyes', 'done', 'right', 'addr', 'bulk', 'name', 'time', 'bye'];
  var here = document.currentScript && document.currentScript.src || '/assets/js/phone-demo.js';
  var SOUND = new URL('../../phone-agent/assets/call/', here).href;
  var rs = function (n) { return '₹' + n.toLocaleString('en-IN'); };

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  var css = `
.pd{display:grid;grid-template-columns:minmax(0,330px) minmax(0,1fr);gap:22px;align-items:start;width:100%;max-width:640px;margin:0 auto;font-family:var(--z-font);text-align:left}
.pd-phone{background:#10161f;border-radius:30px;padding:10px;box-shadow:0 18px 40px rgba(20,30,50,.18)}
.pd-scr{background:#fff;border-radius:22px;overflow:hidden;display:flex;flex-direction:column;height:520px}
.pd-top{background:var(--z-blue);color:#fff;padding:14px 16px;display:flex;align-items:center;gap:12px}
.pd-top b{display:block;font-weight:500;font-size:16px;line-height:1.25}.pd-top span{font-size:13px;opacity:.92}
.pd-top>div{flex:1;min-width:0}
.pd-wave{display:flex;gap:3px;align-items:center;height:22px}.pd-wave i{width:3px;height:6px;border-radius:2px;background:#fff}
.pd-talk .pd-wave i{animation:pdw .8s ease-in-out infinite alternate}.pd-wave i:nth-child(2){animation-delay:.2s!important}.pd-wave i:nth-child(3){animation-delay:.4s!important}.pd-wave i:nth-child(4){animation-delay:.1s!important}
@keyframes pdw{to{height:20px}}
.pd-log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:9px;background:var(--z-grey);overscroll-behavior:contain}
.pd-m{max-width:88%;padding:9px 12px;border-radius:12px;font-size:14.5px;line-height:1.45;background:#fff;color:var(--z-text);border:1px solid var(--z-line);align-self:flex-start}
.pd-m.c{align-self:flex-end;background:var(--z-blue);border-color:var(--z-blue);color:#fff}
.pd-act{border-top:1px solid var(--z-line);padding:11px 12px;display:grid;gap:7px;background:#fff}
.pd-act p{margin:0;font-size:13px;color:var(--z-muted)}
.pd-o{font:500 14.5px/1.35 var(--z-font);text-align:left;color:var(--z-blue);background:#fff;border:1px solid var(--z-blue);border-radius:6px;padding:9px 12px;min-height:40px;cursor:pointer}
.pd-o:hover{background:var(--z-blue);color:#fff}.pd-o.end{border-color:var(--z-red);color:var(--z-red)}.pd-o.end:hover{background:var(--z-red);color:#fff}
.pd-idle{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:10px;padding:24px;background:var(--z-grey)}
.pd-idle h3{font-size:23px}.pd-idle p{margin:0 0 8px;color:var(--z-muted);font-size:15px;line-height:1.5}
.pd-call{display:inline-flex;align-items:center;justify-content:center;width:100%;min-height:48px;border:0;border-radius:6px;background:#067a3a;color:#fff;font:500 16px/1.2 var(--z-font);cursor:pointer}.pd-call:hover{background:#05642f}
.pd-sm{border:0;background:none;color:inherit;font:500 13px/1 var(--z-font);text-decoration:underline;cursor:pointer;padding:12px 4px;min-height:40px}
.pd-idle .pd-sm{color:var(--z-blue);font-size:15px}
.pd-side{display:grid;gap:14px}
.pd-card{background:#fff;border:1px solid var(--z-line);border-radius:6px;padding:16px 18px;font-size:14.5px}
.pd-card h4{font-size:17px;margin:0 0 2px}.pd-card .st{font-size:13px;color:var(--z-muted);margin:0 0 10px}.pd-card.ok .st{color:#067a3a;font-weight:500}
.pd-row{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-top:1px solid var(--z-line)}.pd-row span:first-child{color:var(--z-muted)}.pd-row span:last-child{text-align:right}.pd-row.t{font-weight:600}.pd-row.t span:first-child{color:var(--z-ink)}
.pd-note{font-size:13px;color:var(--z-muted);margin:0;line-height:1.5}
#p-phoneagent{align-items:start}
.stage.pdstage{align-items:center;padding:26px 20px}
.pdstage .pd{grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:16px}
@media (max-width:1100px) and (min-width:1001px){.pd,.pdstage .pd{grid-template-columns:minmax(0,1fr)}.pd-phone{max-width:330px;width:100%;margin:0 auto}}
@media (max-width:640px){.pd,.pdstage .pd{grid-template-columns:minmax(0,1fr)}.pd-phone{max-width:340px;width:100%;margin:0 auto}}
@media (prefers-reduced-motion:reduce){.pd-talk .pd-wave i{animation:none;height:14px}}`;

  function mount(root) {
    var sound = new Audio(), timer = null, turn = 0, muted = false, auto = null, s, skipNow = null;
    root.className += ' pd';
    root.innerHTML = '<div class="pd-phone"><div class="pd-scr"><div class="pd-top"><div><b>Demo Sweets</b><span></span></div><div class="pd-wave" style="flex:none" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div><div class="pd-log" aria-live="polite" tabindex="0" role="log" aria-label="What is said on the call"></div><div class="pd-act"></div></div></div><div class="pd-side"></div>';
    var scr = root.querySelector('.pd-scr'), top = root.querySelector('.pd-top'), status = top.querySelector('span');
    var log = root.querySelector('.pd-log'), act = root.querySelector('.pd-act'), side = root.querySelector('.pd-side');
    var mute = btn('pd-sm', 'Mute', function () {
      muted = !muted; mute.textContent = muted ? 'Unmute' : 'Mute'; sound.muted = muted;
    });
    top.appendChild(mute);

    function reset() { s = { base: '', kaju: false, used: {}, stage: 'idle', name: '', time: '', bulk: false, address: '', placed: false }; }
    function stop() { turn++; clearTimeout(timer); sound.onended = sound.onerror = null; sound.pause(); skipNow = null; top.classList.remove('pd-talk'); }

    // Says one line: sound if it plays, otherwise the text stays up long enough to read.
    function line(key, then) {
      stop();
      var me = turn, l = LINES[key], over = false;
      log.appendChild(el('div', 'pd-m ' + l[0], l[1])); log.scrollTop = log.scrollHeight;
      status.textContent = l[0] === 'a' ? 'Maya is speaking' : 'You are speaking';
      top.classList.add('pd-talk');
      function next() { if (over || me !== turn) return; over = true; clearTimeout(timer); top.classList.remove('pd-talk'); then(); }
      function read() { if (over || me !== turn) return; clearTimeout(timer); timer = setTimeout(next, 900 + l[1].length * 55); }
      skipNow = function () { sound.pause(); next(); };
      sound.onended = function () { if (over || me !== turn) return; clearTimeout(timer); timer = setTimeout(next, 250); };
      sound.onerror = read;
      sound.src = SOUND + key + '.mp3';
      timer = setTimeout(next, 25000);
      var p = sound.play(); if (p) p.catch(read);
    }

    function items() {
      var r = [];
      if (s.base) { var kg = s.base === 'b' ? 2 : 1; r.push(['Mysore pak, ' + kg + ' kg', 640 * kg], ['Murukku, ½ kg', 180]); }
      if (s.kaju) r.push(['Kaju katli gift box, ½ kg', 490]);
      return r;
    }
    function row(a, b, cls) { var d = el('div', 'pd-row' + (cls ? ' ' + cls : '')); d.appendChild(el('span', '', a)); d.appendChild(el('span', '', b)); return d; }
    function paintSide() {
      side.innerHTML = '';
      var list = items(), o = el('div', 'pd-card' + (s.placed ? ' ok' : ''));
      o.appendChild(el('h4', '', 'Order'));
      o.appendChild(el('p', 'st', s.placed ? 'Placed and sent to the shop' : list.length ? 'Being taken on the call' : 'Fills in as the caller orders'));
      if (list.length) {
        var sum = list.reduce(function (n, x) { return n + x[1]; }, 0), del = sum >= 1000 ? 0 : 50;
        list.forEach(function (x) { o.appendChild(row(x[0], rs(x[1]))); });
        o.appendChild(row('Delivery', del ? rs(del) : 'Free')); o.appendChild(row('Total', rs(sum + del), 't'));
      }
      if (s.address) o.appendChild(row('Address', s.address));
      side.appendChild(o);
      var c = el('div', 'pd-card' + (s.time ? ' ok' : ''));
      c.appendChild(el('h4', '', 'For the sales team'));
      c.appendChild(el('p', 'st', s.time ? 'Call back requested' : s.bulk ? 'Taking the caller’s details' : 'Fills in when a question needs a person'));
      if (s.bulk) { c.appendChild(row('Needs', '300 printed boxes, wedding')); if (s.name) c.appendChild(row('Name', s.name)); if (s.time) { c.appendChild(row('Number', 'The caller’s number')); c.appendChild(row('Call', s.time)); } }
      side.appendChild(c);
      side.appendChild(el('p', 'pd-note', 'A made-up shop with recorded AI voices. On a real line, callers say whatever they like.'));
    }

    function options() {
      if (s.stage === 'gift') return ['giftyes', 'giftno'];
      if (s.stage === 'name') return ['name'];
      if (s.stage === 'time') return ['time'];
      if (s.stage === 'confirm') return ['right', 'wait'];
      if (s.stage === 'address') return ['addr'];
      var o = [];
      if (!s.placed) {
        if (!s.base) o.push('order'); else if (s.base === 'a') o.push('more');
        if (!s.kaju && !s.used.gift) o.push('gift');
        if (items().length) o.push('done');
      }
      ['bulk', 'track', 'real'].forEach(function (k) { if (!s.used[k]) o.push(k); });
      o = o.slice(0, 4);
      o.push('bye');
      return o;
    }
    function ask() {
      status.textContent = 'Your turn';
      if (auto) { var k = auto.shift(); if (k) { act.innerHTML = ''; act.appendChild(skipBtn()); timer = setTimeout(function () { choose(k); }, 350); return; } auto = null; }
      act.innerHTML = '';
      act.appendChild(el('p', '', 'What do you say?'));
      options().forEach(function (k) { act.appendChild(btn('pd-o' + (k === 'bye' ? ' end' : ''), LINES[k][1], function () { choose(k); })); });
      log.scrollTop = log.scrollHeight;
    }
    function skipBtn() {
      var d = el('div'); d.style.cssText = 'display:flex;gap:16px;color:var(--z-blue)';
      d.appendChild(btn('pd-sm', 'Skip this line', function () { if (skipNow) skipNow(); }));
      d.appendChild(btn('pd-sm', 'Hang up', idle));
      return d;
    }
    function talk() { act.innerHTML = ''; act.appendChild(skipBtn()); }

    // What each thing the caller says does to the order or the note, and which line answers it.
    function choose(k) {
      s.used[k] = 1; talk();
      line(k, function () {
        var a = k + '_a';
        s.stage = 'open';
        if (k === 'order') s.base = 'a';
        if (k === 'more') s.base = 'b';
        if (k === 'gift') s.stage = 'gift';
        if (k === 'giftyes') s.kaju = true;
        if (k === 'bulk') { s.bulk = true; s.stage = 'name'; }
        if (k === 'name') { s.name = 'Karthik'; s.stage = 'time'; }
        if (k === 'time') s.time = 'Today, after 5 pm';
        if (k === 'done') { a = 'sum_' + s.base + (s.kaju ? 'k' : ''); s.stage = 'confirm'; }
        if (k === 'right') s.stage = 'address';
        if (k === 'addr') { s.address = '12, Gandhi Street, Peelamedu'; s.placed = true; }
        paintSide();
        line(a, k === 'bye' ? ended : ask);
      });
    }
    // The slip grows during a call. Without this the browser scrolls the page to hold the section below still.
    function hold(on) { document.documentElement.style.overflowAnchor = on ? 'none' : ''; }
    function begin(list) {
      hold(true);
      reset(); auto = list ? list.slice() : null; log.innerHTML = '';
      var i = scr.querySelector('.pd-idle'); if (i) i.remove();
      log.hidden = act.hidden = false; mute.hidden = false;
      s.stage = 'open'; paintSide(); talk(); line('hello', ask);
    }
    function idle() {
      stop(); reset(); auto = null; paintSide();
      var i = scr.querySelector('.pd-idle'); if (i) i.remove();
      log.hidden = act.hidden = true; mute.hidden = true; status.textContent = 'Sample shop';
      var d = el('div', 'pd-idle');
      d.appendChild(el('h3', '', 'Call the demo shop'));
      d.appendChild(el('p', '', 'You choose what to say. Maya answers aloud and takes the order.'));
      d.appendChild(btn('pd-call', 'Start the call', function () { begin(); }));
      d.appendChild(btn('pd-sm', 'Just play me a sample call', function () { begin(SAMPLE); }));
      scr.appendChild(d);
      setTimeout(function () { if (s.stage === 'idle') hold(false); }, 200);
    }
    function ended() {
      stop(); status.textContent = 'Call ended'; act.innerHTML = '';
      act.appendChild(btn('pd-call', 'Call again', function () { begin(); }));
    }
    // One sound at a time on the page.
    document.addEventListener('play', function (e) { if (e.target !== sound && e.target.tagName === 'VIDEO' && s.stage !== 'idle' && !sound.paused) idle(); }, true);
    idle();
  }

  var st = document.createElement('style'); st.textContent = css + '.pd [hidden]{display:none!important}'; document.head.appendChild(st);
  document.querySelectorAll('[data-phone-demo]').forEach(mount);
})();
