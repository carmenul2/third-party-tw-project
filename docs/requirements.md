# Cerințe — Inspecții de teren offline

## 1. Actori

| Actor | Ce poate face |
| --- | --- |
| **Inspector** | Vede asignările proprii și șabloanele; creează, completează, șterge (cât timp sunt draft) și trimite inspecțiile proprii; sincronizează ce a lucrat offline |
| **Admin** | Gestionează șabloane și asignări; vede toate inspecțiile; validează sau respinge inspecțiile trimise. Nu completează inspecții |

## 2. Fluxuri și criterii de acceptare

### F1 — Pregătirea unei inspecții (admin)
1. Adminul creează un șablon cu itemi (`boolean`, `text`, `number`; obligatorii sau nu).
2. Creează o asignare: locație, termen, șablon, inspector.

**Acceptare:** asignarea apare doar în lista inspectorului ales; un inspector care încearcă aceleași operații primește `403`; un șablon sau un inspector inexistent dă `400`.

### F2 — Completare și trimitere (inspector)
1. Inspectorul pornește o inspecție dintr-o asignare sau direct dintr-un șablon.
2. Salvează răspunsuri; inspecția rămâne `draft`.
3. O trimite; inspecția devine `submitted`.

**Acceptare:** trimiterea fără toate răspunsurile obligatorii dă `400` cu lista celor lipsă; după trimitere inspecția nu mai poate fi modificată; asignarea trece din `pending` în `in_progress`.

### F3 — Lucru offline și sincronizare (inspector)
1. Fără rețea, inspectorul creează sau editează inspecții salvate local.
2. La revenirea rețelei, aplicația trimite tot lotul către `POST /api/inspections/sync`.
3. Pentru un conflict, inspectorul alege între varianta lui și cea de pe server.

**Acceptare:** retrimiterea lotului nu creează duplicate; un conflict nu suprascrie nimic fără decizia inspectorului; o inspecție invalidă nu le blochează pe celelalte.

### F4 — Verificare (admin)
1. Adminul filtrează inspecțiile `submitted`.
2. Le marchează `reviewed` sau `rejected`.

**Acceptare:** doar inspecțiile `submitted` pot fi verificate; la `reviewed`, asignarea devine `done`.

### F5 — Raport central (admin)
1. Adminul cere raportul, opțional pentru o perioadă, un inspector sau un șablon.
2. Primește totalurile pe stare, pe inspector și pe șablon.

**Acceptare:** totalurile corespund filtrelor; stările fără inspecții apar cu `0`; un inspector primește `403`.

## 3. Stările unei inspecții

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> submitted: submit (inspectorul care o deține)
    submitted --> reviewed: review (admin)
    submitted --> rejected: reject (admin)
    reviewed --> [*]
    rejected --> [*]
```

Orice altă tranziție dă `409 invalid_transition`. După o respingere, inspectorul creează o inspecție nouă pe aceeași asignare, iar cea respinsă rămâne ca istoric.

## 4. Invariante

| # | Regulă | Unde este protejată | Test |
| --- | --- | --- | --- |
| I1 | Aceeași inspecție retrimisă nu produce duplicate | `UNIQUE(clientId)` în DB + `applySyncItem` | `sync.test.js` |
| I2 | O modificare făcută pe o versiune veche nu suprascrie una mai nouă | `UPDATE ... WHERE version = ?` în tranzacție | `inspections.test.js`, `sync.test.js` |
| I3 | Un inspector nu vede și nu modifică inspecțiile altuia | `getVisibleInspection`, filtrul din listă | `inspections.test.js` |
| I4 | Doar tranzițiile din tabelul de stări sunt posibile, doar pentru rolul potrivit | `inspectionWorkflow.js` | `domain.test.js`, `inspections.test.js` |
| I5 | Un singur răspuns per item | `UNIQUE(inspectionId, itemKey)` în DB + validare | `domain.test.js` |
| I6 | Șabloanele și asignările folosite nu pot fi șterse; itemii unui șablon folosit nu se mai schimbă | controllere, în tranzacție | `templates-assignments.test.js` |

## 5. Decizii de API

- Resursa altui inspector răspunde `404`, nu `403`: un `403` ar confirma că există.
- Succesul are forma `{ data }`; crearea întoarce `201` și antetul `Location`, ștergerea `204` fără corp.
- `PATCH` modifică doar câmpurile trimise; câmpurile necunoscute sunt refuzate cu `400`.
- Listele au forma `{ data, pagination: { page, pageSize, total, totalPages } }`, cu parametrii `page`, `pageSize` (max. 100), `sort`, `order`, `q` și filtre.
- Erorile au forma `{ error: { code, message, details?, current? } }`. Interfața se bazează pe `code`, nu pe text.
- Fără `Content-Type: application/json` răspunsul este `415 json_required`.
- Orice modificare a unei inspecții trimite `version`-ul citit ultima dată.
- Valorile răspunsurilor sunt păstrate și întoarse ca text (`"true"`, `"230"`).

## 6. În afara scopului (deocamdată)

- Încărcarea efectivă a fotografiilor: `photoPath` păstrează doar o cale demonstrativă.
- Motivul respingerii: ar cere o coloană nouă în `inspections`.
