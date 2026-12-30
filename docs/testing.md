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
   - `timeout` (întrerupere cu `AbortController`, `status: failed` după 3 încercări)
   - erori `500` și rate limit `429` (`502`, `status: failed`)
   - permisiuni (inspectorul primește `403` la configurarea simulatorului și `404` pe inspecțiile altui user)

## Rezultate coverage (M2)
- Total teste: **66 pass / 0 fail** (13 suite)
- Line coverage: **95.44%** (prag ≥70%)
- Branch coverage: **92.38%** (prag ≥60%)
- Function coverage: **96.99%**
