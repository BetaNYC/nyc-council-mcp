/* Every page: the out-of-date notice and the jump box (nyc-council-mcp #112). */
(function () {
  'use strict';
  var STALE_DAYS = 3;
  var html = document.documentElement;
  var root = html.getAttribute('data-root') || './';

  // Out-of-date notice: the archive's last commit is more than STALE_DAYS old, counted in the reader's browser,
  // so a page served days after a failed build still says so.
  var iso = html.getAttribute('data-archive-date');
  if (iso) {
    var t = Date.parse(iso);
    var days = Math.floor((Date.now() - t) / 86400000);
    if (!isNaN(t) && days > STALE_DAYS) {
      var box = document.querySelector('.stale');
      var age = document.querySelector('.stale-age');
      if (box && age) {
        age.textContent = days + ' days ago, on ' + new Date(t).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric' });
        box.hidden = false;
      }
    }
  }

  // NYSDS 1.24.0 bug (ITS-HCD/nysds#2117): an accordion item's button has aria-controls="<id>-content", but the
  // panel it controls has no id. Give the panel that id so the reference resolves (the POPS map's fixPanels()).
  if (window.customElements) {
    customElements.whenDefined('nys-accordionitem').then(function () {
      document.querySelectorAll('nys-accordionitem').forEach(function (it) {
        it.updateComplete.then(function () {
          var c = it.shadowRoot && it.shadowRoot.querySelector('.nys-accordionitem__content');
          if (c && !c.id) c.id = it.id + '-content';
        });
      });
    });
  }

  // Jump box: "Int 1234-2024" → that bill's page. Same key as jumpKey() in site/lib/render.mjs.
  function key(s) {
    var t = String(s || '').toLowerCase().replace(/[\s.]+/g, '');
    var m = /^([a-z]*)0*(\d+)-(\d{4})([a-z]?)$/.exec(t);
    return m ? m[1] + m[2] + '-' + m[3] + m[4] : t;
  }
  var jumpMap = null;
  function load() {
    if (!jumpMap) jumpMap = fetch(root + 'bills.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    return jumpMap;
  }
  document.querySelectorAll('form[data-jump]').forEach(function (form) {
    var input = form.querySelector('nys-textinput');
    var msg = form.querySelector('.jump-msg');
    function go(e) {
      if (e) e.preventDefault();
      var raw = (input && input.value || '').trim();
      if (!raw) { msg.textContent = 'Type a file number, for example Int 1234-2024.'; return; }
      var k = key(raw);
      load().then(function (map) {
        var hit = map[k] || (/^\d/.test(k) && (map['int' + k] || map['res' + k] || map['lu' + k]));
        if (hit) { location.href = root + hit; return; }
        msg.textContent = 'No bill ' + raw + ' in this copy. Try the search below, or check Legistar.';
      }).catch(function () { msg.textContent = 'Could not load the list of bills. Try again.'; });
    }
    form.addEventListener('submit', go);
    var btn = form.querySelector('nys-button');
    if (btn) btn.addEventListener('nys-click', go);
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(e); });
  });
})();
