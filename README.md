# Inspecții de teren offline — Backend API

Aplicație web pentru gestionarea inspecțiilor de teren cu conectivitate instabilă (Tema 7, Tehnologii Web 2026–2027), cu pachetele arhitecturale **OFF** (funcționare offline și sincronizare) și **EXT** (integrare externă rezilientă).

## Studenți
- Ulmeanu Andreea-Carmen
- Vîrdol Maria-Letiția
- Vlad Ruxandra-Maria

Grupa: 1089
Seria: F

## Tehnologii utilizate

- **JavaScript** (ES Modules, fără TypeScript)
- **Node.js LTS** & **Express**
- **Sequelize** & **SQLite**
- **JWT** (`jsonwebtoken`) & **bcryptjs** pentru autentificare și autorizare pe roluri
- **node:test** (`node --test`) pentru teste automate și raport de coverage

## Structura proiectului

```text
├── .env.example
├── .gitignore
├── package.json
├── docs/
│   ├── adr/
│   │   ├── 001-off-sincronizare.md
│   │   └── 002-ext-integrare-rezilienta.md
│   ├── packages/
│   │   ├── ext.md
│   │   └── off.md
│   ├── ai-usage.md
│   ├── architecture.md
│   ├── capacity.md
│   ├── requirements.md
│   └── testing.md
├── src/
│   ├── config/
│   │   └── database.js
│   ├── controllers/
│   │   ├── assignment.controller.js
│   │   ├── auth.controller.js
│   │   ├── externalSync.controller.js
│   │   ├── inspection.controller.js
│   │   ├── report.controller.js
│   │   ├── template.controller.js
│   │   └── user.controller.js
│   ├── db/
│   │   ├── seed.js
│   │   └── transaction.js
│   ├── domain/
│   │   ├── checklist.js
│   │   └── inspectionWorkflow.js
│   ├── middleware/
│   │   ├── auth.js
│   │   ├── errorHandler.js
│   │   └── requireJson.js
│   ├── models/
│   │   ├── Answer.js
│   │   ├── Assignment.js
│   │   ├── ChecklistTemplate.js
│   │   ├── ExternalSyncLog.js
│   │   ├── Inspection.js
│   │   ├── User.js
│   │   └── index.js
│   ├── routes/
│   │   ├── assignment.routes.js
│   │   ├── auth.routes.js
│   │   ├── externalSync.routes.js
│   │   ├── inspection.routes.js
│   │   ├── report.routes.js
│   │   ├── template.routes.js
│   │   └── user.routes.js
│   ├── services/
│   │   ├── externalSimulator.js
│   │   ├── externalSync.service.js
│   │   └── inspection.service.js
│   ├── utils/
│   │   ├── httpError.js
│   │   └── request.js
│   ├── app.js
│   └── server.js
└── tests/
    ├── auth.test.js
    ├── contract.test.js
    ├── domain.test.js
    ├── external-sync.test.js
    ├── helpers.js
    ├── inspections.test.js
    ├── reports-users.test.js
    ├── sync.test.js
    └── templates-assignments.test.js
```

## Instalare și configurare locală

1. Clonează repository-ul și instalează dependențele:
   ```bash
   npm install
   ```

2. Creează fișierul `.env` din modelul `.env.example` și completează un `JWT_SECRET` local:
   ```bash
   cp .env.example .env
   ```
   *(Pe Windows, poți copia fișierul direct din VS Code sau cu `copy .env.example .env`.)*

3. Inițializează baza de date și datele de test (seed):
   ```bash
   npm run seed
   ```
   Scriptul creează 3 utilizatori, 2 șabloane de checklist, 10 asignări și 32 de inspecții sintetice cu răspunsuri.

### Conturi demo (din seed)

| Rol | Email | Parolă |
| --- | --- | --- |
| `admin` | `admin@demo.ro` | `Admin123!` |
| `inspector` | `inspector1@demo.ro` | `Inspector123!` |
| `inspector` | `inspector2@demo.ro` | `Inspector123!` |

## Rulare

- **Mod dezvoltare** (repornire automată la salvare):
  ```bash
  npm run dev
  ```
- **Mod standard / producție locală**:
  ```bash
  npm start
  ```

Serverul pornește implicit pe `http://localhost:3000`. Verificare rapidă: `GET http://localhost:3000/api/health`.

## Testare și coverage

- **Rulare teste automate**:
  ```bash
  npm test
  ```
- **Rulare teste cu raport de coverage**:
  ```bash
  npm run coverage
  ```

Toate testele folosesc o bază de date SQLite în memorie (:memory:), deci nu modifică data/database.sqlite.

## Endpoint-uri implementate (M2 — Auth & bază)

| Metodă | Rută | Acces | Descriere |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Verifică starea serverului |
| `POST` | `/api/auth/register` | Public | Înregistrează un utilizator nou (rol implicit `inspector`) |
| `POST` | `/api/auth/login` | Public | Autentificare și emitere token JWT |
| `GET` | `/api/auth/me` | Autentificat | Returnează profilul utilizatorului curent (fără `passwordHash`) |
| `GET` | `/api/auth/admin-check` | Doar `admin` | Verificare autorizare pe rol privilegiat |

## Endpoint-uri implementate (M2 — Inspecții & OFF)

Toate cer autentificare. Un inspector vede doar asignările și inspecțiile proprii.

| Metodă | Rută | Acces | Descriere |
| --- | --- | --- | --- |
| `GET` | `/api/templates`, `/api/templates/:id` | Autentificat | Listă (`q`, sortare, paginare) și detalii |
| `POST` / `PATCH` / `DELETE` | `/api/templates`, `/api/templates/:id` | Doar `admin` | Gestionare șabloane |
| `GET` | `/api/assignments`, `/api/assignments/:id` | Autentificat | Listă (`status`, `templateId`, `inspectorId`, `q`) și detalii |
| `POST` / `PATCH` / `DELETE` | `/api/assignments`, `/api/assignments/:id` | Doar `admin` | Gestionare asignări |
| `GET` | `/api/inspections`, `/api/inspections/:id` | Autentificat | Listă (`status`, `assignmentId`, `templateId`, `inspectorId`, `q`) și detalii cu răspunsuri |
| `POST` | `/api/inspections` | Doar `inspector` | Creare draft, idempotentă pe `clientId` |
| `PATCH` / `DELETE` | `/api/inspections/:id` | Doar `inspector` | Editare (cu `version`) și ștergere draft |
| `GET` | `/api/inspections/:id/answers` | Autentificat | Răspunsurile inspecției |
| `PUT` / `DELETE` | `/api/inspections/:id/answers/:itemKey` | Doar `inspector` | Un singur răspuns (`version` în body, respectiv `?version=`) |
| `POST` | `/api/inspections/:id/submit` | Doar `inspector` | `draft` → `submitted` |
| `POST` | `/api/inspections/:id/review`, `/api/inspections/:id/reject` | Doar `admin` | `submitted` → `reviewed` / `rejected` |
| `POST` | `/api/inspections/sync` | Doar `inspector` | Sincronizare offline în lot — vezi [docs/packages/off.md](docs/packages/off.md) |

## Endpoint-uri implementate (M2 — Raport central & utilizatori)

| Metodă | Rută | Acces | Descriere |
| --- | --- | --- | --- |
| `GET` | `/api/reports/inspections` | Doar `admin` | Totaluri pe stare, inspector și șablon; filtre `from`, `to` (data creării pe server, UTC), `inspectorId`, `templateId` |
| `GET` | `/api/users` | Doar `admin` | Listă utilizatori (`role`, `q`, sortare, paginare), pentru alegerea inspectorului la o asignare |

## Endpoint-uri implementate (M2 — Integrare externă EXT)

Toate cer autentificare. Un inspector poate sincroniza și citi log-urile doar pentru inspecțiile proprii.

| Metodă | Rută | Acces | Descriere |
| --- | --- | --- | --- |
| `POST` | `/api/external/inspections/:inspectionId/sync` | Autentificat | Sincronizare externă rezilientă (timeout, retry/backoff, deduplicare pe `idempotencyKey`) — vezi [docs/packages/ext.md](docs/packages/ext.md) |
| `GET` | `/api/external/inspections/:inspectionId/logs` | Autentificat | Istoricul încercărilor de sincronizare externă pentru o inspecție |
| `GET` | `/api/external/simulator` | Doar `admin` | Starea curentă a simulatorului extern |
| `POST` | `/api/external/simulator/configure` | Doar `admin` | Configurează modul simulatorului (`ok`, `timeout`, `error`, `rate_limit`, `duplicate`, `flaky`) |
| `POST` | `/api/external/simulator/reset` | Doar `admin` | Resetează starea simulatorului extern |

Parametri comuni pentru liste: `page`, `pageSize` (max. 100), `sort`, `order=asc|desc`. Regulile și fluxurile sunt descrise în [docs/requirements.md](docs/requirements.md).

## Securitate de bază

- Parolele sunt stocate exclusiv hash-uite cu `bcryptjs` (`passwordHash` nu este expus în răspunsurile API).
- Secretele (`JWT_SECRET`) și baza de date locală nu sunt incluse în Git (vezi `.gitignore`).
- CORS este configurat prin variabila `CORS_ORIGIN`.
- Erorile de validare și constrângerile de unicitate sunt mapate centralizat în `src/middleware/errorHandler.js` (`400`, `409`, `500`).