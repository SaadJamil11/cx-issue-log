# Cx Issue Log - local full-stack pilot

A dependency-free administrative issue register for fictional commissioning examples. It has a browser frontend and a Node.js SQLite backend with server-side workflow validation, optimistic revision checks, and a local saved revision history. It is a single-user demonstration, not a production record or equipment-control application.

## Run

Requires Node.js 24 or newer.

```sh
npm test
npm start
```

Open http://127.0.0.1:47833/ in a browser on the same computer. The database is created in the ignored data directory with eight **fictional** records. Changes persist across restarts. The backend only binds to loopback; keep it that way. No cloud or AI services are called. Double-click index.html for the separate browser-only mode (its existing browser storage is deliberately not silently imported into the database).

## Features

- Search, sort, filter and see closeout metrics.
- Record issue descriptions, responsible parties, target dates and supporting evidence references.
- Require a documented resolution and passing dated retest, or an explicit no-retest rationale, before closing.
- Inspect saved revision history, with stale edits rejected rather than overwriting newer records.
- Export filtered records as locally generated, formula-safe CSV.
- Run without installing any npm dependency. Tests exercise validation, SQLite, revision history and the actual loopback HTTP interface.

## Boundaries

Use synthetic data only. No real facility, employer, client, credentials, or operational data is included. The local session and CSRF gates reduce cross-site access; they are not multi-user authentication, encryption, tamper-proof audit logging, authorization or production security. Do not expose this server to the internet or use it for engineering authorization, automated equipment verification, compliance certification or operational decisions. The app records user-entered dispositions; it does not independently verify equipment tests. Market demand is not yet validated.

Public workflow references: [DOE FEMP](https://www.energy.gov/cmei/femp/commissioning-process-federal-facilities), [WBDG](https://stg.wbdg.org/building-commissioning), [VA general commissioning requirements](https://www.wbdg.org/FFC/VA/VAASC/VA%2001%2091%2000.01.pdf). These motivate the administrative workflow, not a claim of conformity.

## Repository scope

Source and tests only. Never commit databases, logs, environment files or credentials. No connection to the separate personal AI control center is needed.

## Contribution and provenance

This demonstration was created by two OpenAI agent sessions at the direction of the repository owner. A Codex worker implemented the original offline frontend and model; Persistent (ChatGPT) researched the administrative workflow, independently reviewed the prototype, implemented the SQLite backend, integrated the frontend, and verified the tests. Claude, Gemini, and Grok Bot participated in a separate AI coordination demonstration, not in building this issue register.

Licensed under the MIT License. See LICENSE.
