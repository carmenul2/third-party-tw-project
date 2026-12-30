# Pachetul EXT — contract și demonstrație

Motivarea deciziilor: [ADR 002](../adr/002-ext-integrare-rezilienta.md).

## `POST /api/external/inspections/:inspectionId/sync`

Necesită autentificare. Un inspector poate sincroniza doar inspecțiile proprii (`404` pentru inspecția altcuiva); `admin` poate sincroniza orice inspecție.

```json
{
  "idempotencyKey": "ext-key-exemplu-1"
}
```

- `idempotencyKey` este opțional (implicit `insp-<id>-v<version>`).
- Răspunsuri:
  - `201` — sincronizare reușită (`log.status: "synced"`, `reused: false`, `externalRef` generat).
  - `200` — cheie deja sincronizată (`reused: true`, `duplicate: true`), fără un nou apel la simulator.
  - `502` — eșec după epuizarea încercărilor (`log.status: "failed"`, `attempts: 3`, `lastError` salvat).
  - `409` — `idempotency_conflict` dacă cheia aparține altei inspecții.
  - `409` — `invalid_status` dacă inspecția nu este submitted sau reviewed.

## Controlul simulatorului (doar `admin`)

- `GET /api/external/simulator` — returnează `mode`, `delayMs`, `failuresRemaining`, `calls`, `storedCount`.
- `POST /api/external/simulator/configure` — body `{ mode, delayMs?, failCount? }`, unde `mode` este unul dintre `ok`, `timeout`, `error`, `rate_limit`, `duplicate`, `flaky`.
- `POST /api/external/simulator/reset` — resetează starea și cheile stocate în memorie.

## Verificările cerute de temă

| Verificare | Stare |
| --- | --- |
| Timeout (`150 ms`), erori `500`, rate limit `429`, mod `flaky` (retry/backoff) | Automatizat, `tests/external-sync.test.js` |
| Deduplicare / efecte idempotente pe `idempotencyKey` | Automatizat, `tests/external-sync.test.js` |
| Permisiuni (`403` inspector la configurare simulator, `404` inspecția altcuiva) | Automatizat, `tests/external-sync.test.js` |

Rulare: `node --test tests/external-sync.test.js`.