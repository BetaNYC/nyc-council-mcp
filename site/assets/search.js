/* Search with Pagefind's JavaScript API (https://pagefind.app/docs/api/), drawn with NYSDS inputs (nyc-council-mcp #112).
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

  if (q) { q.addEventListener('nys-input', search); q.addEventListener('nys-change', search); }
  if (kind) kind.addEventListener('nys-change', search);
  if (type) type.addEventListener('nys-change', search);
  if (more) more.addEventListener('nys-click', function () { showMore(); });
})();
