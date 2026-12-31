# NYS Design System 1.24.0, hosted here

Copies of three files from the New York State Design System (https://github.com/ITS-HCD/nysds), so the site's pages do not depend on a CDN (`code/nysds.py`).

- `nysds.js` from npm `@nysds/components@1.24.0` (`dist/nysds.js`), sha384-t2zaMcCruTLvzciB3nf0YLNHsLohIE1rtK8zLGgCvcdDE08VnSWROrVD3mkwAtWX. The web components: every page but the map.
- `nysds-full.min.css` from npm `@nysds/styles@1.24.0` (`dist/nysds-full.min.css`), sha384-VjNJK6IWtX2bFS5o7yTfMHay0LtaAf4U9iJaAlaw0opxCqGhcygWT1bCyLSXDGOj. Tokens, typography and element styles: the POPS pages (v6 layout, `code/pops_page_layout.py`).
- `nysds.min.css` from npm `@nysds/styles@1.24.0` (`dist/nysds.min.css`), sha384-CKHQUlO2Qrp9OxHPgGYTsBxWjhe+m4CRICyOtTm5KaveJKrk1dv/6U1mq+81V1z+. Tokens only: map v2, How it works, Analysis and the amenity pages.

Unchanged. License: `LICENSE.md` (public domain in the U.S., CC0 worldwide; the npm packages say MIT). The first two copied 2026-12-02, `nysds.min.css` 2026-12-03.
To update: `npm pack` the new versions, check every sha384 hash, copy into a new version folder with a new `nysds.json` (sha256 of each file, and npm's integrity for each package), change `VERSION` in `code/nysds.py` (and `NYSDS_VERSION` in `design/templates/build_templates.py`), rebuild every page.
