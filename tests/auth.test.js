import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';

// Setăm mediul de test înainte să importăm aplicația și baza de date
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-doar-pentru-teste';

const { default: app } = await import('../src/app.js');
const { sequelize, User } = await import('../src/models/index.js');

let server;
let baseUrl;
let inspectorToken;
let adminToken;

before(async () => {
  await sequelize.sync({ force: true });

  // Creăm un user admin de test direct în DB
  const adminHash = await bcrypt.hash('Admin123!', 10);
  await User.create({
    email: 'admin.test@demo.ro',
    passwordHash: adminHash,
    fullName: 'Admin Test',
    role: 'admin',
  });

  // Pornim serverul pe un port liber ales automat (0)
  server = app.listen(0);
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await sequelize.close();
});

describe('Auth & Roluri', () => {
  it('GET /api/health răspunde cu 200 și status ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.status, 'ok');
  });

  it('POST /api/auth/register creează un inspector și nu expune passwordHash', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nou@demo.ro',
        password: 'Password123!',
        fullName: 'Inspector Nou',
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 201);
    assert.ok(body.token);
    assert.equal(body.user.email, 'nou@demo.ro');
    assert.equal(body.user.role, 'inspector');
    assert.equal(body.user.passwordHash, undefined);
  });

  it('POST /api/auth/register refuză email duplicat cu 409', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nou@demo.ro',
        password: 'Password123!',
        fullName: 'Duplicat',
      }),
    });
    assert.equal(res.status, 409);
  });

  it('POST /api/auth/register refuză date lipsă sau parolă scurtă cu 400', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'scurt@demo.ro',
        password: '123',
        fullName: 'Parola Scurta',
      }),
    });
    assert.equal(res.status, 400);
  });

  it('POST /api/auth/login cu date corecte întoarce 200 și token', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nou@demo.ro',
        password: 'Password123!',
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.ok(body.token);
    assert.equal(body.user.passwordHash, undefined);
    inspectorToken = body.token;
  });

  it('POST /api/auth/login cu parolă greșită întoarce 401', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nou@demo.ro',
        password: 'parola-gresita',
      }),
    });
    assert.equal(res.status, 401);
  });

  it('GET /api/auth/me fără token întoarce 401', async () => {
    const res = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(res.status, 401);
  });

  it('GET /api/auth/me cu token valid întoarce datele userului', async () => {
    const res = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${inspectorToken}` },
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.user.email, 'nou@demo.ro');
    assert.equal(body.user.role, 'inspector');
  });

  it('GET /api/auth/admin-check blochează inspectorul cu 403', async () => {
    const res = await fetch(`${baseUrl}/api/auth/admin-check`, {
      headers: { Authorization: `Bearer ${inspectorToken}` },
    });
    assert.equal(res.status, 403);
  });
  
  it('POST /api/auth/login refuză parola trimisă ca număr cu 400', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'nou@demo.ro',
        password: 123456,
      }),
    });
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.error.code, 'validation_failed');
  });

  it('GET /api/auth/admin-check permite accesul pentru admin (200)', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin.test@demo.ro',
        password: 'Admin123!',
      }),
    });
    const loginBody = await loginRes.json();
    adminToken = loginBody.token;

    const res = await fetch(`${baseUrl}/api/auth/admin-check`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 200);
  });
});