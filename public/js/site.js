(function () {
  var b = document.querySelector('[data-menu]'), n = document.getElementById('mainnav');
  if (b && n) b.addEventListener('click', function () { var o = n.classList.toggle('open'); b.setAttribute('aria-expanded', o ? 'true' : 'false'); });
  document.querySelectorAll('[data-copy]').forEach(function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var u = el.getAttribute('data-copy');
      (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { el.textContent = el.getAttribute('data-done'); }).catch(function () { window.prompt('', u); });
    });
  });
  // remember the visitor's language choice
  document.querySelectorAll('a.langbtn').forEach(function (a) {
    a.addEventListener('click', function () { document.cookie = 'hm_lang=' + a.getAttribute('hreflang') + ';path=/;max-age=31536000;samesite=lax'; });
  });
})();

// live news ticker: refresh the headlines every minute without reloading the page
(function () {
  var bar = document.querySelector('.brk[data-ticker]');
  if (!bar) return;
  var track = bar.querySelector('.tk'), url = bar.getAttribute('data-ticker');
  function sigOf(items) { return items.map(function (i) { return i.url + '|' + i.title; }).join('\n'); }
  var cur = sigOf([].slice.call(track.querySelectorAll('a')).map(function (a) { return { url: a.getAttribute('href'), title: a.textContent }; }));
  function render(items) {
    items = items.filter(function (i) { return i && typeof i.title === 'string' && typeof i.url === 'string' && i.url.charAt(0) === '/'; });
    var s = sigOf(items);
    if (s === cur) return;
    cur = s;
    if (!items.length) { bar.hidden = true; return; }
    while (track.firstChild) track.removeChild(track.firstChild);
    var chars = 0;
    items.forEach(function (it, i) {
      if (i) { var sep = document.createElement('i'); sep.className = 'sep'; sep.setAttribute('aria-hidden', 'true'); track.appendChild(sep); }
      var a = document.createElement('a'); a.href = it.url; a.textContent = it.title; track.appendChild(a);
      chars += it.title.length;
    });
    track.style.setProperty('--dur', Math.max(20, Math.round(chars * 0.3)) + 's');
    bar.hidden = false;
  }
  function poll() {
    if (document.hidden) return;
    fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (Array.isArray(j)) render(j); }).catch(function () { /* keep the current headlines */ });
  }
  setInterval(poll, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
})();
