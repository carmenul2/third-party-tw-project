# ADR 002 — Integrare externă rezilientă (pachetul EXT)

**Stare:** acceptat pentru backend (M2).

## Problemă

Aplicația trebuie să sincronizeze inspecțiile către un serviciu extern de raportare/arhivare care poate fi nesigur. În practică apar patru situații: răspunsuri întârziate (timeout), erori temporare (`500`/`503`), limitări de rată (`429`) și răspunsuri duplicate la retransmitere.

## Alternative

### Simularea serviciului extern

| Variantă | Avantaje | Dezavantaje |
| --- | --- | --- |
| Serviciu real terț (cloud) | comportament real de rețea | dependență externă, imposibil de testat determinist, costuri sau chei API |
| Mock-uri simple în teste | rapid de scris | nu poate fi demonstrat live din API și nu simulează fluxul complet HTTP |
| **Simulator local determinist (`externalSimulator.js`)** — ales | zero dependențe externe, moduri configurabile (`ok`, `timeout`, `error`, `rate_limit`, `duplicate`, `flaky`), testare 100% reproductibilă | rulează în același proces cu backend-ul |

### Reziliență și deduplicare

| Variantă | Avantaje | Dezavantaje |
| --- | --- | --- |
| Apel direct HTTP sincron (fără retry/log) | cel mai simplu | orice eroare sau timeout pierde sincronizarea; risc de duplicate la retry manual |
| Coadă de mesaje externă (RabbitMQ / Redis) | decuplare completă, scalabilitate ridicată | infrastructură suplimentară și complexitate mare pentru proiectul local |
| **Integrare sincronă rezilientă + `ExternalSyncLog` în DB** — ales | idempotență garantată (`idempotencyKey` unic), timeout + retry/backoff limitat, audit complet (`attempts`, `status`, `lastError`, `externalRef`) | ține cererea HTTP deschisă pe durata retry-urilor (limitat la ~600 ms) |

### Politica de retry și timeout

| Variantă | Avantaje | Dezavantaje |
| --- | --- | --- |
| Retry nelimitat | insistă până reușește | blochează serverul și amplifică problemele la căderi prelungite |
| **Timeout 150 ms, max 3 încercări, backoff exponențial** — ales | răspuns rapid, respectă `retryAfterMs` la `429`, previne blocarea procesului | o inspecție picată temporar poate necesita reîncercare manuală ulterioară |

## Decizie

Integrarea externă este expusă prin rutele `/api/external/*` și persistă fiecare încercare în tabelul `external_sync_logs` (`ExternalSyncLog`). Fluxul funcționează astfel:

1. Se verifică existența inspecției și izolarea între inspectori (un inspector nu poate sincroniza sau citi log-urile inspecției altui utilizator → `404`).
2. Se caută sau se creează înregistrarea în `ExternalSyncLog` folosind `idempotencyKey` (implicit `insp-<id>-v<version>`).
3. Dacă `status === 'synced'` și există `externalRef`, se returnează direct rezultatul (`200`, `reused: true`) fără un nou apel către simulator.
4. Altfel, se apelează `externalSimulator.submitInspection` cu `AbortController` (timeout `150 ms`) și până la `3` încercări, cu backoff exponențial (`15 ms` → `30 ms`) sau `retryAfterMs` pentru `429`.
5. La succes, log-ul trece în `synced` și salvează `externalRef` (`201`). După epuizarea încercărilor, trece în `failed` și salvează `lastError` (`502`).

Controlul simulatorului (`/api/external/simulator/*`) este restricționat strict la rolul `admin` (`403` pentru inspectori).

## Verificare

- `tests/external-sync.test.js` (9 teste deterministe):
  - sincronizare reușită (`201`, `externalRef`, `attempts: 1`);
  - deduplicare pe `idempotencyKey` (`200`, `reused: true`, un singur apel la simulator);
  - mod `flaky` cu 2 eșecuri urmate de succes la a 3-a încercare;
  - mod duplicate (201, duplicate: true);
   - două cereri simultane cu aceeași cheie, fără SQLITE_BUSY;
   - inspecție draft refuzată (409 invalid_status);
  - `timeout` după 3 încercări (`502`, `status: 'failed'`);
  - erori `500` și `rate_limit` `429` tratate coerent ca `failed`;
  - permisiuni (`403` la configurarea simulatorului de către inspector, `404` pe inspecția altui user).
- `npm run coverage`: **71 pass / 0 fail**, line coverage **95.69%** (prag ≥70%), branch coverage **92.69%** (prag ≥60%).

## Limite

- Simulatorul păstrează cheile primite în memorie (`Map`); la restartul serverului, starea internă a simulatorului se resetează, deși istoricul rămâne în `ExternalSyncLog` (SQLite).
- Retry-urile rulează sincron în cererea HTTP. Pentru volume mari în producție ar fi necesară o coadă asincronă cu worker separat.
