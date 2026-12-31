# AGENTS.md

Rules for any AI assistant or person working in this repository. Read `CONTEXT.md` first for the words we use, and "Testing and CI" in `README.md` for the checks.

## The website (`site/`)

- Every page is built on the New York State Design System (NYSDS) and passes the axe accessibility check. Fix every violation; there is no allow list.
- NYSDS is hosted in `site/assets/nysds/`. Never edit those files and never load NYSDS from a CDN.
- BetaNYC is not a State agency. Never use the State header, footer or logo (`nys-unavheader`, `nys-unavfooter`, `nys-globalheader`, `nys-globalfooter`) or an agency theme.
- Before a pull request that touches `site/`: `npm run build`, then `cd site && npm test && npm run test:a11y`.
