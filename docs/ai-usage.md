# Utilizarea instrumentelor AI

## 1. Rezumat al instrumentelor utilizate

- **Asistent AI:** folosit pentru structurarea inițială a proiectului (Node.js/Express + Sequelize/SQLite), definirea schemei relaționale, redactarea scheletului pentru autentificare/autorizare, scriptul de seed, testele automate cu `node:test` și documentația de bază (`README.md`, `docs/architecture.md`).
- **Principiu de lucru:** codul generat a fost inspectat, adaptat la mediul local, rulat independent și verificat prin teste automate și raport de coverage.

---

## 2. Cazuri tehnice semnificative

### Persoana 1 — Configurare dependențe SQLite, bază de date, Auth & roluri

- **Cerință:** Inițializarea scheletului backend (ES Modules, fără TypeScript), configurarea Sequelize cu SQLite, scriptul de seed cu minimum 30 de inspecții, autentificarea JWT cu parole hash-uite și autorizarea pe roluri (`inspector` vs. `admin`), plus teste automate.
- **Intervenția AI:** A propus structura de foldere, `package.json`, conexiunea Sequelize (`:memory:` în testare), modelele relaționale cu constrângerile necesare pentru `OFF` (`clientId` unic, `version`) și `EXT` (`external_sync_logs`), middleware-ul de autentificare/autorizare, controller-ul și rutele de auth, `src/db/seed.js` și `tests/auth.test.js`.
- **Inspecție:** La rularea `npm install`, `package.json` a trebuit verificat și actualizat cu `"type": "module"` și scripturile `dev`, `start`, `seed`, `test`, `coverage`. De asemenea, au fost separate fișierele `.env` (local, ignorat de Git) și `.env.example` (generic, urcat pe Git).
- **Defect / limitare întâlnită:** La instalarea dependențelor, npm a blocat scriptul de instalare al pachetului nativ `sqlite3@6.0.1` (`install scripts blocked because they are not covered by allowScripts`), ceea ce ar fi împiedicat funcționarea conexiunii SQLite.
- **Remediere:** A fost aprobat explicit pachetul și reconstruit binarul nativ prin comenzile:
  ```bash
  npm install-scripts approve sqlite3
  npm rebuild sqlite3
  ```
  De asemenea, ruta `http://localhost:3000/` returna `404` (`Ruta nu a fost găsită.`), comportament confirmat corect după verificarea endpoint-ului dedicat `GET /api/health`.
- **Rezultat:**
  - `npm run seed` a creat reproductibil 3 utilizatori, 2 șabloane, 10 asignări și 32 de inspecții.
  - `npm test` a trecut 10/10 teste (register, duplicat `409`, validare `400`, login valid/invalid `401`, `/api/auth/me`, blocare `403` pentru inspector pe ruta de admin).
  - `npm run coverage` a raportat **95.12% line coverage** și **71.74% branch coverage** (peste pragurile propuse de 70% / 60%).

---

### Persoana 2 — Core Inspecții & pregătirea pachetului `OFF`

- **Cerință:** *(de completat de Persoana 2)*
- **Intervenția AI:** *(de completat)*
- **Inspecție:** *(de completat)*
- **Defect / limitare întâlnită:** *(de completat)*
- **Remediere:** *(de completat)*
- **Rezultat:** *(de completat)*

---

### Persoana 3 — Simulator & integrare rezilientă `EXT` / QA

- **Cerință:** *(de completat de Persoana 3)*
- **Intervenția AI:** *(de completat)*
- **Inspecție:** *(de completat)*
- **Defect / limitare întâlnită:** *(de completat)*
- **Remediere:** *(de completat)*
- **Rezultat:** *(de completat)*