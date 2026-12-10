/* Every page: the out-of-date notice and the jump box (nyc-council-mcp #112). */
(function () {
  'use strict';
  var STALE_DAYS = 3;
  var html = document.documentElement;
  var root = html.getAttribute('data-root') || './';

  // Out-of-date notice (already shown when Legistar was down at build time): the archive's last commit is more than STALE_DAYS old, counted in the reader's browser,
  // so a page served days after a failed build still says so.
  var iso = html.getAttribute('data-archive-date');
  if (iso) {
    var t = Date.parse(iso);
    var days = Math.floor((Date.now() - t) / 86400000);
    if (!isNaN(t) && days > STALE_DAYS) {
      // The notice's words are written at build time (staleNotice in site/lib/render.mjs); this only shows it.
      var box = document.querySelector('.stale');
      if (box) box.hidden = false;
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
})();
