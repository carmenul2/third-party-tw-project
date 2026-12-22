# Arhitectura aplicației — Inspecții de teren offline

## 1. Prezentare generală

Aplicația este un API REST HTTP/JSON construit în Node.js (ES Modules) + Express, cu persistență relațională prin Sequelize și SQLite. Arhitectura este separată pe straturi:

- **Routes (`src/routes/`)** — definesc endpoint-urile și atașează middleware-urile de autentificare/autorizare.
- **Middleware (`src/middleware/`)** — verifică token-ul JWT (`authenticate`), rolurile (`authorize`) și gestionează uniform erorile (`errorHandler`).
- **Controllers (`src/controllers/`)** — validează intrările, aplică regulile de business și returnează răspunsurile JSON.
- **Models (`src/models/`)** — definesc schema relațională, constrângerile de integritate și asocierile Sequelize.
- **Database / Seed (`src/config/database.js`, `src/db/seed.js`)** — gestionează conexiunea SQLite (fișier local în dezvoltare, `:memory:` în teste) și popularea cu date sintetice.

## 2. Roluri și securitate

- **`inspector`** — poate accesa doar fluxurile și inspecțiile proprii.
- **`admin`** — gestionează șabloanele, asignările și revizuirea inspecțiilor.
- Autentificarea folosește JWT semnat cu `JWT_SECRET` (transmis în header-ul `Authorization: Bearer <token>`).
- Înregistrarea publică atribuie forțat rolul `inspector`; parolele sunt hash-uite cu `bcryptjs`.
- Interogările folosesc API-ul parametrizat Sequelize.

## 3. Schema bazei de date (SQLite + Sequelize)

| Tabel | Coloane principale și constrângeri | Scop |
| --- | --- | --- |
| `users` | `id` (PK), `email` (UNIQUE, NOT NULL), `passwordHash` (NOT NULL), `fullName` (NOT NULL), `role` (`'inspector'`, `'admin'`), `createdAt`, `updatedAt` | Conturi utilizatori și roluri |
| `checklist_templates` | `id` (PK), `title` (NOT NULL), `description`, `items` (JSON, NOT NULL), `createdBy` (FK → `users.id`), `createdAt`, `updatedAt` | Șabloane de formulare create de admin |
| `assignments` | `id` (PK), `title` (NOT NULL), `location` (NOT NULL), `dueDate`, `status` (`'pending'`, `'in_progress'`, `'done'`), `templateId` (FK → `checklist_templates.id`), `inspectorId` (FK → `users.id`), `createdAt`, `updatedAt` | Asignări atribuite inspectorilor |
| `inspections` | `id` (PK), `clientId` (STRING, **UNIQUE**, NOT NULL), `assignmentId` (FK → `assignments.id`, NULL), `inspectorId` (FK → `users.id`, NOT NULL), `templateId` (FK → `checklist_templates.id`, NOT NULL), `status` (`'draft'`, `'submitted'`, `'reviewed'`, `'rejected'`), `notes`, `version` (INTEGER, DEFAULT 1), `submittedAt`, `createdAt`, `updatedAt` | Inspecțiile efectuate în teren |
| `answers` | `id` (PK), `inspectionId` (FK → `inspections.id`, ON DELETE CASCADE), `itemKey` (STRING, NOT NULL), `value` (TEXT), `photoPath` (STRING, NULL), **UNIQUE(`inspectionId`, `itemKey`)** | Răspunsurile individuale la fiecare item din checklist |
| `external_sync_logs` | `id` (PK), `inspectionId` (FK → `inspections.id`, ON DELETE CASCADE), `idempotencyKey` (STRING, **UNIQUE**, NOT NULL), `status` (`'pending'`, `'synced'`, `'failed'`), `attempts` (INTEGER, DEFAULT 0), `lastError`, `externalRef`, `createdAt`, `updatedAt` | Jurnalizarea și deduplicarea sincronizărilor externe (`EXT`) |

### Relații principale

- `User` 1:N `ChecklistTemplate` (`createdBy`)
- `User` 1:N `Assignment` (`inspectorId`)
- `ChecklistTemplate` 1:N `Assignment` (`templateId`)
- `Assignment` 1:N `Inspection` (`assignmentId`)
- `User` 1:N `Inspection` (`inspectorId`)
- `ChecklistTemplate` 1:N `Inspection` (`templateId`)
- `Inspection` 1:N `Answer` (`inspectionId`, `ON DELETE CASCADE`)
- `Inspection` 1:N `ExternalSyncLog` (`inspectionId`, `ON DELETE CASCADE`)

## 4. Pregătirea arhitecturii pentru pachetele obligatorii

### Pachetul `OFF` — Funcționare offline și sincronizare
- **Idempotență la nivel de bază de date:** câmpul `inspections.clientId` are constrângere `UNIQUE`. Retransmiterea aceleiași inspecții după reconectare nu creează duplicate.
- **Detecția conflictelor:** câmpul `inspections.version` (control optimist) permite compararea versiunii trimise de client cu cea din DB înainte de suprascriere.
- **Unicitate pe răspunsuri:** indexul unic `(`inspectionId`, `itemKey`)` previne dublarea răspunsurilor la aceeași întrebare.

### Pachetul `EXT` — Integrare externă rezilientă
- Tabelul `external_sync_logs` asigură deduplicare prin `idempotencyKey` unic, urmărirea numărului de încercări (`attempts`), starea operației (`pending` / `synced` / `failed`), ultima eroare și referința externă (`externalRef`).
- Integrarea cu simulatorul extern va folosi timeout explicit, retry/backoff limitat și actualizarea atomică a stării în acest tabel.

## 5. Mediu și date inițiale

- Scriptul `src/db/seed.js` populează reproductibil baza de date cu 3 utilizatori, 2 șabloane, 10 asignări și 32 de inspecții (peste minimul de 30 cerut de specificația temei).
- În testare (`NODE_ENV=test`), conexiunea comută automat pe SQLite `:memory:` pentru izolare și rulare rapidă.