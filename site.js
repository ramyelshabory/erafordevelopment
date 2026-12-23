(function () {
  var bar = document.querySelector('.topbar'), nav = document.querySelector('.topnav');
  if (!bar || !nav) return;
  var b = document.createElement('button');
  b.type = 'button'; b.className = 'menu-btn'; b.textContent = 'القائمة';
  nav.id = 'topnav';
  b.setAttribute('aria-controls', 'topnav'); b.setAttribute('aria-expanded', 'false');
  function set(o) { bar.classList.toggle('open', o); b.setAttribute('aria-expanded', String(o)); b.textContent = o ? 'إغلاق' : 'القائمة'; }
  b.addEventListener('click', function () { set(!bar.classList.contains('open')); });
  nav.addEventListener('click', function (e) { if (e.target.tagName === 'A') set(false); });
  bar.insertBefore(b, nav); bar.classList.add('js');
})();
