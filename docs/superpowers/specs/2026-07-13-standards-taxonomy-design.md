# standards-taxonomy — Design Spec

**Date:** 2026-07-13
**Status:** Approved for planning
**Inspired by:** [withmarbleapp/os-taxonomy](https://github.com/withmarbleapp/os-taxonomy)

## Purpose

An open, machine-readable taxonomy of US K-12 learning standards — NGSS (science) and Common Core (math + ELA) — published as a public GitHub repo with clean JSON data, JSON Schemas, validation tooling, and a self-contained browsable explorer (published both as a Claude artifact and via GitHub Pages).

## Decisions made during brainstorming

| Decision | Choice |
|---|---|
| Core dataset | Standards taxonomy (the standards themselves), not a micro-topic learning graph |
| Scope | Full K-12: NGSS science, CCSS Math, CCSS ELA |
| Data source | Official machine-readable feeds (Common Standards Project API / 1EdTech CASE), transformed by committed scripts |
| Artifact | Interactive explorer — published as a Claude artifact AND committed to the repo as a GitHub Pages site |
| Repo home | User's personal GitHub account, public, named `standards-taxonomy` |
| Extensibility | Structure must accept future frameworks (state standards, ISTE, C3, …) purely additively |

## Repo structure

```
standards-taxonomy/
├── README.md                        # overview, stats, data dictionary, usage examples
├── LICENSE.md                       # MIT (code) + CC BY 4.0 (original structure); see Licensing
├── NOTICE.md                        # required CCSS / NGSS attributions
├── data/
│   ├── manifest.json                # version, per-file counts, checksums, source provenance
│   ├── frameworks.json              # framework registry: id, name, publisher, hierarchy level
│   │                                #   definitions, pointers to standards + extension files
│   ├── standards/
│   │   ├── ngss.json                # one file per framework — additive growth, clean diffs
│   │   ├── ccss-math.json
│   │   └── ccss-ela.json
│   ├── extensions/
│   │   ├── ngss-dimensions.json     # framework-specific sidecar data (SEPs, DCIs, CCCs)
│   │   └── ccss-ela-anchors.json    # ELA College & Career Readiness anchor standards + links
│   └── crosswalks.json              # framework-pair-agnostic alignment edges
├── schema/                          # one JSON Schema per data file shape
│   ├── manifest.schema.json
│   ├── frameworks.schema.json
│   ├── standards.schema.json        # shared by all data/standards/*.json
│   ├── ngss-dimensions.schema.json
│   └── crosswalks.schema.json
├── scripts/
│   ├── fetch.mjs                    # pull raw CASE/API data → raw/ (git-ignored)
│   ├── transform.mjs                # raw → data/*.json
│   └── validate.mjs                 # schema + referential integrity + count checks
├── docs/
│   ├── index.html                   # self-contained explorer (GitHub Pages root)
│   └── superpowers/specs/           # this spec
├── media/                           # explorer screenshot for README
└── raw/                             # git-ignored fetched source data
```

## Data model

### Core standard record (`schema/standards.schema.json`, deliberately minimal)

Every standard is one record keyed by its official code:

- `id` — official code, namespaced by convention (`MS-LS2-1`, `CCSS.MATH.6.SP.B.5`, `CCSS.ELA-LITERACY.RI.8.1`)
- `framework` — FK into `frameworks.json`
- `grade` — grade or grade band (e.g. `"6"`, `"6-8"`, `"K"`, `"9-12"`)
- `subject` — science | math | ela
- `level` — which hierarchy level this record sits at (defined per-framework in `frameworks.json`)
- `path` — ordered ancestor IDs from root to parent
- `parent` — parent ID or null
- `children` — child IDs
- `statement` — full official text
- `notes` — official clarification statements / assessment boundaries where published (nullable)

**Invariant:** anything framework-specific beyond these fields lives in `data/extensions/`, never in the core record. This is what keeps growth purely additive.

### Framework registry (`frameworks.json`)

Each entry: `id`, `name`, `publisher`, `subject`, `hierarchyLevels` (ordered level names, e.g. NGSS: `discipline → topic → performance-expectation`; CCSS Math: `grade → domain → cluster → standard`; CCSS ELA: `strand → grade → standard`), `standardsFile`, `extensionFiles`, `source` (URL + retrieval date), `license` note.

### NGSS dimensions extension (`extensions/ngss-dimensions.json`)

The three NGSS dimensions as first-class records — Science & Engineering Practices, Disciplinary Core Ideas, Crosscutting Concepts — each with `id`, `type`, `name`, `description`, plus a `links` array mapping each performance expectation ID to its constituent dimension IDs.

### CCSS ELA anchors extension (`extensions/ccss-ela-anchors.json`)

The 32 College & Career Readiness anchor standards (`CCSS.ELA-LITERACY.CCRA.*`) with a `links` array mapping each grade-specific ELA standard to its anchor. Kept as an extension because anchors sit outside the strand→grade hierarchy.

### Crosswalks (`crosswalks.json`)

Edges: `{ from, to, type, source }` where `from`/`to` are standard IDs in any framework, `type` describes the connection (e.g. `ngss-ccss-connection`), and `source` cites the official publication (NGSS Appendix L/M connection boxes). **No invented mappings** — every edge carries a citation to an official source.

## Data pipeline

1. `scripts/fetch.mjs` — pulls raw data from the Common Standards Project API / 1EdTech CASE feeds into `raw/` (git-ignored). Fallback if unavailable/incomplete: CASE JSON from 1EdTech/state registries — same pipeline shape, different fetcher.
2. `scripts/transform.mjs` — converts raw source into `data/` files conforming to `schema/`.
3. `scripts/validate.mjs` — checks: every file validates against its schema; every `parent`/`children`/`path`/crosswalk/extension ID resolves; parent/child links are symmetric; hierarchy is acyclic; per-grade and per-framework counts match `manifest.json` expectations.

Node.js, no runtime dependencies beyond Node built-ins (matching os-taxonomy's approach). The pipeline is committed so the dataset is reproducible and updatable.

## Explorer (`docs/index.html`)

One self-contained HTML file, no external network dependencies, data inlined at build time:

- Filter by framework, grade, subject, domain/discipline
- Full-text search over statements and IDs
- Click a standard → full statement, hierarchy breadcrumb, children, NGSS dimensions (where applicable), crosswalk connections
- Theme-aware (light/dark)

Published two ways from the same file: (a) Claude artifact, (b) GitHub Pages serving `docs/`.

## Licensing

The standards text cannot be relicensed:

- **CCSS** — © NGA Center / CCSSO, used under their public license (attribution required)
- **NGSS** — © WestEd on behalf of the lead states, free use with attribution

Therefore: repo **code** (scripts, explorer) under **MIT**; our **original structure/organization** under **CC BY 4.0**; `NOTICE.md` reproduces the required attributions verbatim; README states all of this plainly.

## Validation & success criteria

- `node scripts/validate.mjs` passes clean
- Spot-check of ~20 randomly sampled standards matches official sites exactly (text and code)
- Counts match published totals (NGSS ≈ 208 PEs; CCSS Math ≈ 385 standards; CCSS ELA ≈ 600+)
- Explorer loads with every standard reachable via filter and search
- Repo public on GitHub with Pages live; Claude artifact published

## Publishing

- `gh repo create standards-taxonomy --public` under the user's personal account
- GitHub Pages enabled from `docs/` on `main`
- Artifact published from the built explorer HTML

## Out of scope (v1)

- Micro-topic decomposition or prerequisite graphs (Marble-style)
- State standards, ISTE, C3, or any framework beyond the three above (structure supports them additively later)
- Any non-official / inferred crosswalk mappings
- A backend or API — this is static data + static explorer
