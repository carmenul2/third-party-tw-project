# ADR 001 — Sincronizare offline (pachetul OFF)

**Stare:** acceptat pentru backend (M2). Partea de client este propunere pentru M3.

## Problemă

Inspectorii lucrează fără rețea. Când revin online pot apărea trei situații: aceeași inspecție trimisă de două ori, un răspuns al serverului pierdut pe drum, o inspecție modificată între timp de pe alt dispozitiv.

## Alternative

### Identificarea inspecțiilor create offline

| Variantă | Avantaje | Dezavantaje |
| --- | --- | --- |
| ID generat de server | simplu | o retransmisie nu poate fi recunoscută |
| **UUID generat de client (`clientId`)** — ales | există înainte de prima conexiune; `UNIQUE` în DB blochează duplicatele | necesită validare și verificarea proprietarului |
| Cheie de idempotență per cerere | acoperă orice operație | tabel suplimentar și politică de expirare |

### Conflicte

| Variantă | Avantaje | Dezavantaje |
| --- | --- | --- |
| Ultima scriere câștigă | cel mai simplu | pierde date fără să anunțe |
| Comparare după `updatedAt` | fără câmp suplimentar | precizie limitată; tentant de comparat cu ceasul telefonului |
| **Versiune numerică, decide utilizatorul** — ales | nu pierde nimic; ușor de testat | inspectorul trebuie să aleagă |
| Combinare per câmp | mai puține întreruperi | reguli complexe (extensie opțională în temă) |

### Stocare în browser (M3)

| Variantă | Avantaje | Dezavantaje |
| --- | --- | --- |
| `localStorage` | API simplu | sincron, doar text, aprox. 5 MB |
| **IndexedDB** — propus | asincron, obiecte, tranzacții, rezistă la reîncărcare | API mai greoi |

Pentru reîncărcarea paginii fără rețea este nevoie și de un **service worker** care ține în cache fișierele aplicației; IndexedDB păstrează doar datele. Trimiterea pornește la evenimentul `online` și la deschiderea aplicației. Background Sync nu este disponibil în toate browserele, deci nu ne putem baza doar pe el.

## Decizie

Un singur endpoint, `POST /api/inspections/sync`, primește conținutul complet al inspecțiilor modificate, fiecare cu `clientId` și `baseVersion`. Fiecare inspecție este procesată în propria tranzacție, astfel:

1. `clientId` necunoscut → se creează (`created`).
2. Conținut identic cu cel de pe server → `duplicate`, indiferent de `baseVersion`.
3. Conținut diferit, inspecție deja trimisă → `conflict` (`not_editable`).
4. Conținut diferit, `baseVersion` veche → `conflict` (`version_conflict`), cu varianta serverului în `error.current`.
5. Altfel → `updated`.

Pasul 2 este înaintea verificării versiunii intenționat. Dacă răspunsul la o editare se pierde, clientul retrimite cu versiunea veche. O simplă comparare de versiuni ar raporta un conflict al inspectorului cu el însuși.

SQLite are un singur scriitor. Tranzacțiile de scriere sunt puse la rând în proces și deschise cu `IMMEDIATE`. Constrângerea `UNIQUE` rămâne garanția finală.

## Verificare

- `tests/sync.test.js`: retransmisie, 20 de retransmisii simultane, răspuns pierdut, conflict și rezolvare, lot parțial invalid.
- Control: cu pasul 2 dezactivat pică 4 teste; cu verificarea versiunii dezactivată pică 3.
- Probă manuală pe bază SQLite pe disc, cu două procese server: 40 de retransmisii simultane → 1 `created`, 39 `duplicate`.

## Limite

- Dacă răspunsul la *creare* se pierde și inspectorul editează înainte de retrimitere, primește un conflict, deși nu a intervenit altcineva. Nu se pierd date.
- Un draft șters de pe un dispozitiv este recreat dacă alt dispozitiv îl trimite cu `baseVersion: 0`.
- Coada de scriere este per proces. Între procese ne bazăm pe lock-ul SQLite; un volum mare de scrieri ar cere alt SGBD.
