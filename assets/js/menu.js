/* Mobile menu: a round menu button that opens a full-screen panel with the header's links.
   Built from the page's own .nav links, so every page that loads this file gets the same menu. */
(function () {
  var header = document.querySelector('header.nav');
  var links = header && header.querySelectorAll('nav a');
  if (!links || !links.length) return;

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mm-btn';
  btn.setAttribute('aria-label', 'Open menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'mm-panel');
  btn.innerHTML = '<span></span><span></span><span></span>';
  (header.querySelector('.right') || header.querySelector('.wrap')).appendChild(btn);

  var panel = document.createElement('div');
  panel.id = 'mm-panel';
  panel.className = 'mm-panel';
  panel.hidden = true;
  var nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Menu');
  links.forEach(function (a) { var c = a.cloneNode(true); c.removeAttribute('aria-current'); nav.appendChild(c); });
  panel.appendChild(nav);

  var cta = header.querySelector('.right .btn');
  if (cta) {
    var c = document.createElement('a');
    c.className = 'mm-cta';
    c.href = cta.getAttribute('href');
    c.textContent = cta.textContent;
    panel.appendChild(c);
  }
  document.body.appendChild(panel);

  function set(open) {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.body.classList.toggle('mm-open', open);
  }
  btn.addEventListener('click', function () { set(panel.hidden); });
  panel.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { set(false); btn.focus(); } });
  window.matchMedia('(min-width: 1001px)').addEventListener('change', function (m) { if (m.matches) set(false); });
})();
