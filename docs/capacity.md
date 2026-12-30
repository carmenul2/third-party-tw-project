# Profil de sarcină și estimare de capacitate

## Ipoteze de lucru
- Minimum **30 inspecții seed** în baza de date (conform cerinței temei).
- Scenariu de teren: **10–25 inspectori concurenți**, fiecare lucrând offline minimum 10 minute, cu reîncărcare de pagină înainte de reconectare.
- Payload mediu al unei inspecții sincronizate: ~2–5 KB JSON (fără atașamente mari; limita `express.json` este setată la `1mb` pentru loturi de sincronizare).

## Tipuri de operații
- **Citiri uzuale (REST):** listare și detalii pentru șabloane, asignări, inspecții și log-uri de sincronizare externă (`GET`).
- **Scrieri online individuale:** creare/editare inspecție și răspunsuri, schimbări de stare (`POST`, `PATCH`, `PUT`, `DELETE`).
- **Sincronizare offline în lot (OFF):** `POST /api/inspections/sync` (1–50 inspecții/cerere, fiecare în propria tranzacție `IMMEDIATE`).
- **Sincronizare externă rezilientă (EXT):** `POST /api/external/inspections/:inspectionId/sync` (doar pentru inspecții `submitted` / `reviewed`, cu timeout, retry/backoff și deduplicare pe `idempotencyKey`).

## Obiective de latență și erori (ținte M2/M3)
| Tip operație | Latență țintă p95 | Latență maximă / timeout | Rată țintă erori `5xx` |
| --- | --- | --- | --- |
| Citiri uzuale (`GET`) | ≤ 100 ms | 1 000 ms | < 0.5% |
| Scrieri online individuale | ≤ 200 ms | 2 000 ms | < 0.5% |
| Sincronizare offline în lot (OFF, 10–50 inspecții) | ≤ 500 ms | 3 000 ms | < 1% |
| Sincronizare externă reușită (EXT, 1 încercare) | ≤ 200 ms | 150 ms / apel extern | < 1% (excluzând erori simulate) |
| Sincronizare externă cu retry (EXT, max. 3 încercări) | ≤ 650 ms | ~600 ms total | `502` controlat după epuizare |

## Estimare pentru pachetul EXT
- Timeout per apel extern: **150 ms**
- Număr maxim de încercări: **3**
- Backoff exponențial: `15 ms` → `30 ms` (sau `retryAfterMs` în caz de `429`)
- Timp maxim pentru o sincronizare externă eșuată prin timeout: `~550–600 ms` (inclusiv backoff și scriere serializată în SQLite prin `withWriteTransaction`)
- Idempotență: garantată prin constrângerea `UNIQUE` pe `ExternalSyncLog.idempotencyKey`

## Recomandări la scalare
- Trecerea de la SQLite la PostgreSQL pentru scrieri concurente ridicate.
- Introducerea unei cozi asincrone (ex. worker separat) pentru retry-urile externe, astfel încât request-urile HTTP ale inspectorilor să nu fie blocate în timpul backoff-ului.
- Configurarea limitelor de rate limiting la nivel de gateway/API.