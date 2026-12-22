# Inspecții de teren offline — Backend API

Aplicație web pentru gestionarea inspecțiilor de teren cu conectivitate instabilă (Tema 7, Tehnologii Web 2026–2027), cu pachetele arhitecturale **OFF** (funcționare offline și sincronizare) și **EXT** (integrare externă rezilientă).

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
│   └── architecture.md
├── src/
│   ├── config/
│   │   └── database.js
│   ├── controllers/
│   │   └── auth.controller.js
│   ├── db/
│   │   └── seed.js
│   ├── middleware/
│   │   ├── auth.js
│   │   └── errorHandler.js
│   ├── models/
│   │   ├── Answer.js
│   │   ├── Assignment.js
│   │   ├── ChecklistTemplate.js
│   │   ├── ExternalSyncLog.js
│   │   ├── Inspection.js
│   │   ├── User.js
│   │   └── index.js
│   ├── routes/
│   │   └── auth.routes.js
│   ├── app.js
│   └── server.js
└── tests/
    └── auth.test.js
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

Testele folosesc o bază de date SQLite în memorie (`:memory:`), deci nu modifică `data/database.sqlite`.

## Endpoint-uri implementate (M2 — Auth & bază)

| Metodă | Rută | Acces | Descriere |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Verifică starea serverului |
| `POST` | `/api/auth/register` | Public | Înregistrează un utilizator nou (rol implicit `inspector`) |
| `POST` | `/api/auth/login` | Public | Autentificare și emitere token JWT |
| `GET` | `/api/auth/me` | Autentificat | Returnează profilul utilizatorului curent (fără `passwordHash`) |
| `GET` | `/api/auth/admin-check` | Doar `admin` | Verificare autorizare pe rol privilegiat |

## Securitate de bază

- Parolele sunt stocate exclusiv hash-uite cu `bcryptjs` (`passwordHash` nu este expus în răspunsurile API).
- Secretele (`JWT_SECRET`) și baza de date locală nu sunt incluse în Git (vezi `.gitignore`).
- CORS este configurat prin variabila `CORS_ORIGIN`.
- Erorile de validare și constrângerile de unicitate sunt mapate centralizat în `src/middleware/errorHandler.js` (`400`, `409`, `500`).