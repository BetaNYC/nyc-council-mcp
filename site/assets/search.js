/* One search box (nyc-council-mcp #112). A file number ("Int 1234-2024", "res 56-2024", "1234-2024") goes straight
   to that bill's page when this copy has it (bills.json); anything else is searched with Pagefind's JavaScript API (https://pagefind.app/docs/api/), drawn with NYSDS inputs (nyc-council-mcp #112).
   The words searched for stay in the browser: they are never put in the address or sent to the counter. */
(function () {
  'use strict';
  var box = document.querySelector('[data-search]');
  if (!box) return;
  var root = document.documentElement.getAttribute('data-root') || './';
  var base = new URL(root, location.href).pathname;
  var q = document.getElementById('q');
  var kind = document.getElementById('f-kind');
  var type = document.getElementById('f-type');
  var status = box.querySelector('.search-status');
  var list = box.querySelector('.results');
  var more = box.querySelector('.more');
  var go = box.querySelector('.go');
  var PAGE = 10;
  var pf = null, results = [], shown = 0, run = 0;

  function engine() {
    if (!pf) {
      pf = import(base + 'pagefind/pagefind.js').then(function (m) {
        return Promise.resolve(m.options({ baseUrl: base })).then(function () { return m; });
      });
    }
    return pf;
  }

  function filters() {
    var f = {};
    if (kind && kind.value && kind.value !== 'all') f.kind = kind.value;
    if (type && type.value && type.value !== 'all') f.type = type.value;
    return f;
  }

  function showMore() {
    var slice = results.slice(shown, shown + PAGE);
    shown += slice.length;
    more.hidden = shown >= results.length;
    var mine = run;
    return Promise.all(slice.map(function (r) { return r.data(); })).then(function (data) {
      if (mine !== run) return;
      data.forEach(function (d) {
        var li = document.createElement('li');
        var a = document.createElement('a');
        a.className = 'r-title';
        a.href = d.url;
        a.textContent = (d.meta && d.meta.title) || d.url;
        var p = document.createElement('p');
        p.className = 'r-ex';
        p.innerHTML = d.excerpt; // Pagefind escapes the page text and adds only <mark>
        li.appendChild(a);
        li.appendChild(p);
        list.appendChild(li);
      });
    });
  }

  function search() {
    var term = (q && q.value || '').trim();
    var mine = ++run;
    list.innerHTML = '';
    results = []; shown = 0; more.hidden = true;
    if (!term) { status.textContent = ''; return; }
    status.textContent = 'Searching…';
    engine().then(function (m) { return m.debouncedSearch(term, { filters: filters() }, 250); }).then(function (s) {
      if (!s || mine !== run) return;
      results = s.results;
      status.textContent = results.length
        ? results.length.toLocaleString('en-US') + (results.length === 1 ? ' result' : ' results') + ' for “' + term + '”.'
        : 'Nothing found for “' + term + '” in this copy.';
      return showMore();
    }).catch(function () {
      if (mine === run) status.textContent = 'Search could not load. Browse bills by year or meetings instead.';
    });
  }

  // A file number → its key, the same as jumpKey() in site/lib/render.mjs. null when it is not one.
  function fileKey(s) {
    var t = String(s || '').toLowerCase().replace(/[\s.]+/g, '');
    var m = /^([a-z]*)0*(\d+)-(\d{4})([a-z]?)$/.exec(t);
    return m ? m[1] + m[2] + '-' + m[3] + m[4] : null;
  }
  var billMap = null;
  function bills() {
    if (!billMap) billMap = fetch(root + 'bills.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    return billMap;
  }

  // Search button or Enter: a file number this copy has → its page; otherwise search now.
  // Enter can arrive as both a keydown and the form's own submit, so one press is handled once.
  var pending = null;
  function submit(e) {
    if (e) e.preventDefault();
    if (pending) return;
    pending = setTimeout(function () { pending = null; }, 0);
    var term = (q && q.value || '').trim();
    var k = fileKey(term);
    if (!k) { search(); return; }
    bills().then(function (map) {
      var hit = map[k] || (/^\d/.test(k) && (map['int' + k] || map['res' + k] || map['lu' + k]));
      if (hit) { location.href = root + hit; return; }
      search();
    }).catch(function () { search(); });
  }

  box.addEventListener('submit', submit);
  if (go) go.addEventListener('nys-click', submit);
  if (q) {
    q.addEventListener('nys-input', search);
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(e); });
  }
  if (kind) kind.addEventListener('nys-change', search);
  if (type) type.addEventListener('nys-change', search);
  if (more) more.addEventListener('nys-click', function () { showMore(); });
})();
