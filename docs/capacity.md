# Profil de sarcină și estimare de capacitate

## Ipoteze de lucru
- Minimum **30 inspecții seed** în baza de date (conform cerinței temei).
- Scenariu de teren: **10–25 inspectori concurenți**, fiecare lucrând offline minimum 10 minute, cu reîncărcare de pagină înainte de reconectare.
- Payload mediu al unei inspecții sincronizate: ~2–5 KB JSON (fără atașamente mari; limita `express.json` este setată la `1mb` pentru loturi de sincronizare).

## Estimare pentru pachetul EXT
- Timeout per apel extern: **150 ms**
- Număr maxim de încercări: **3**
- Backoff exponențial: `15 ms` → `30 ms` (sau `retryAfterMs` în caz de `429`)
- Timp maxim pentru o sincronizare externă eșuată prin timeout: `~550–600 ms` (inclusiv backoff și scriere în SQLite)
- Idempotență: garantată prin constrângerea `UNIQUE` pe `ExternalSyncLog.idempotencyKey`

## Recomandări la scalare
- Trecerea de la SQLite la PostgreSQL pentru scrieri concurente ridicate.
- Introducerea unei cozi asincrone (ex. worker separat) pentru retry-urile externe, astfel încât request-urile HTTP ale inspectorilor să nu fie blocate în timpul backoff-ului.
- Configurarea limitelor de rate limiting la nivel de gateway/API.
