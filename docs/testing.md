# Plan de testare și rezultate (QA & Coverage)

## Strategie de testare
Proiectul folosește runner-ul nativ Node.js (`node --test`) și raportul integrat de acoperire (`node --test --experimental-test-coverage`).

Comenzi:
- `npm test` — rulează toate testele automate
- `npm run coverage` — rulează testele și afișează raportul de coverage

## Suitele de teste
1. **Auth & Roluri** (`tests/auth.test.js`) — înregistrare, login, JWT, hashing parolă, izolarea rolurilor (`inspector` vs. `admin`).
2. **Contract API & Domain** (`tests/contract.test.js`, `tests/domain.test.js`) — validări de payload, coduri HTTP, tranziții de stare, paginare/ordonare.
3. **Inspecții, Șabloane și Asignări** (`tests/inspections.test.js`, `tests/templates-assignments.test.js`) — CRUD complet, izolarea între inspectori, conflicte concurente.
4. **Sincronizare Offline (OFF)** (`tests/sync.test.js`) — idempotență pe `clientId`, retransmisii simultane, conflicte de versiune.
5. **Integrare Externă Rezilientă (EXT)** (`tests/external-sync.test.js`) — teste deterministe împotriva simulatorului local (`src/services/externalSimulator.js`):
   - sincronizare cu succes (`201`, `status: synced`, `externalRef`)
   - deduplicare pe `idempotencyKey` (`200`, `reused: true`, fără apel suplimentar)
   - mod `flaky` (retry cu backoff exponențial, reușește la a 3-a încercare)
   - mod duplicate (201, duplicate: true)
   - două cereri simultane cu aceeași cheie, fără SQLITE_BUSY
   - inspecție draft refuzată (409 invalid_status)
   - `timeout` (întrerupere cu `AbortController`, `status: failed` după 3 încercări)
   - erori `500` și rate limit `429` (`502`, `status: failed`)
   - permisiuni (inspectorul primește `403` la configurarea simulatorului și `404` pe inspecțiile altui user)

6. Raport central & utilizatori (tests/reports-users.test.js) — totaluri, filtre, acces doar pentru admin

## Rezultate coverage (M2)
- Total teste: **71 pass / 0 fail** (15 suite)
- Line coverage: **95.69%** (prag ≥70%)
- Branch coverage: **92.69%** (prag ≥60%)
- Function coverage: **97.18%**
