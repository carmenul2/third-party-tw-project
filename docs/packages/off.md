# Pachetul OFF — contract și demonstrație

Motivarea deciziilor: [ADR 001](../adr/001-off-sincronizare.md).

## `POST /api/inspections/sync`

Rol `inspector`, între 1 și 50 de inspecții per cerere.

```json
{
  "items": [
    {
      "clientId": "0b0f6f0e-3c0e-4c0b-9d43-0d3b5d0f7a11",
      "baseVersion": 0,
      "assignmentId": 2,
      "notes": "Completat fără semnal",
      "answers": [{ "itemKey": "panel_grounded", "value": true, "photoPath": null }],
      "submit": false
    }
  ]
}
```

- `baseVersion`: `0` pentru o inspecție creată offline, altfel `version` primit ultima dată de la server.
- `answers`: lista completă, nu doar modificările.
- `submit`: `true` dacă inspectorul a apăsat „Trimite” cât era offline.

Răspunsul este `200` cu `{ "data": [...] }`, un rezultat pentru fiecare inspecție, în aceeași ordine. Reușita conține `{ clientId, result, inspection }`, iar eșecul `{ clientId, result, error: { code, message, current? } }`.

| `result` | Ce face clientul |
| --- | --- |
| `created`, `updated`, `duplicate` | Salvează `inspection.version` și marchează inspecția ca sincronizată |
| `conflict` + `version_conflict` | Arată varianta locală și `error.current`. „Păstrează varianta mea” = retrimite cu `baseVersion = error.current.version`; „Păstrează serverul” = înlocuiește local cu `error.current` |
| `conflict` + `not_editable` | Inspecția e deja trimisă sau verificată: arată `error.current`, varianta locală nu mai poate fi aplicată |
| `invalid` | Păstrează local și arată `error.message`; retrimiterea fără corectare va eșua la fel |
| `error` | Păstrează local și reîncearcă mai târziu |

Dacă cererea întreagă eșuează (fără rețea, `5xx`), clientul retrimite același lot. Este sigur.

## Verificările cerute de temă

| Verificare | Stare |
| --- | --- |
| Retransmisii duplicate | Automatizat, `tests/sync.test.js` |
| Conflict | Automatizat, `tests/sync.test.js` |
| Mod avion, reîncărcare de pagină, minimum 10 minute offline, revenire online | M3, în interfață + test E2E |

Rulare: `node --test tests/sync.test.js`
