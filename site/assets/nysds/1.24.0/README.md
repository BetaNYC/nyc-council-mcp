# NYS Design System 1.24.0, hosted here

Copies of three files from the New York State Design System (https://github.com/ITS-HCD/nysds), so the site's pages do not depend on a CDN.

- `nysds.js` from npm `@nysds/components@1.24.0` (`dist/nysds.js`): the web components.
- `nysds-full.min.css` from npm `@nysds/styles@1.24.0` (`dist/nysds-full.min.css`): tokens, typography and element styles.
- `nysds.min.css` from npm `@nysds/styles@1.24.0` (`dist/nysds.min.css`): tokens only. No page here loads it.

Unchanged. License: `LICENSE.md` (public domain in the U.S., CC0 worldwide; the npm packages say MIT). `nysds.json` has each file's sha256 and npm's integrity for both packages; `npm test` in `site/` checks the files against it.
To update: `npm pack` the new versions, check them against npm's integrity, copy the files into a new version folder with a new `nysds.json`, and change `NYSDS_VERSION` in `site/lib/render.mjs`.
