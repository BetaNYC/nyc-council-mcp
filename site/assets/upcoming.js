/* Meetings coming up: hide days that have passed since the build, by the New York calendar (nyc-council-mcp #112).
   Without JavaScript the page shows the build's list, which starts on the build day. */
(function () {
  'use strict';
  var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  function g(t) { for (var i = 0; i < p.length; i++) if (p[i].type === t) return p[i].value; return ''; }
  var today = g('year') + '-' + g('month') + '-' + g('day');
  var left = 0, all = document.querySelectorAll('[data-day]');
  all.forEach(function (el) {
    if (el.getAttribute('data-day') < today) el.hidden = true;
    else if (el.matches('section.day')) left++;
  });
  var none = document.querySelector('.none-left');
  if (none && document.querySelector('section.day') && left === 0) none.hidden = false;
})();
