import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/app.js';
import { User, Inspection, ExternalSyncLog } from '../src/models/index.js';
import { externalSimulator } from '../src/services/externalSimulator.js';

let server;
let baseUrl;
let adminToken;
let inspector1Token;
let inspector2Token;
let inspector1InspectionId;

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => null);
  return { status: res.status, body: data };
}

async function login(email, password) {
  const res = await api('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  return res.body?.data?.token ?? res.body?.token;
}

describe('Integrare externă rezilientă (EXT)', () => {
  before(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-ext';

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;

    adminToken = await login('admin@demo.ro', 'Admin123!');
    inspector1Token = await login('inspector1@demo.ro', 'Inspector123!');

    // Căutăm o inspecție existentă a lui inspector1
    const insp1 = await User.findOne({ where: { email: 'inspector1@demo.ro' } });
    const insp = await Inspection.findOne({ where: { inspectorId: insp1.id } });
    assert.ok(insp, 'Trebuie să existe cel puțin o inspecție seed pentru inspector1');
    inspector1InspectionId = insp.id;

    // Căutăm un alt inspector din baza de date (sau creăm unul nou direct)
    const email2 = `inspector2-ext-${Date.now()}@demo.ro`;
    const regRes = await api('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Inspector Test 2',
        fullName: 'Inspector Test 2',
        email: email2,
        password: 'Password123!',
      },
    });
    inspector2Token = await login(email2, 'Password123!');
    if (!inspector2Token) {
      // Fallback: verificăm dacă există deja un al doilea inspector în seed
      console.log('Register response:', regRes.status, regRes.body);
    }
    
  });

  beforeEach(async () => {
    externalSimulator.reset();
    await ExternalSyncLog.destroy({ where: {} });
  });

  after(async () => {
    server.close();
  });

  it('sincronizează o inspecție cu succes (201, externalRef, status synced)', async () => {
    const res = await api(`/api/external/inspections/${inspector1InspectionId}/sync`, {
      method: 'POST',
      token: inspector1Token,
      body: { idempotencyKey: 'ext-key-success-1' },
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.log.status, 'synced');
    assert.equal(res.body.data.log.attempts, 1);
    assert.ok(res.body.data.log.externalRef.startsWith('EXT-'));
    assert.equal(res.body.data.reused, false);
    assert.equal(externalSimulator.getState().calls, 1);
  });

  it('deduplică retransmisia cu aceeași idempotencyKey fără să apeleze simulatorul', async () => {
    const key = 'ext-key-dup-1';
    const first = await api(`/api/external/inspections/${inspector1InspectionId}/sync`, {
      method: 'POST',
      token: inspector1Token,
      body: { idempotencyKey: key },
    });
    const second = await api(`/api/external/inspections/${inspector1InspectionId}/sync`, {
      method: 'POST',
      token: inspector1Token,
      body: { idempotencyKey: key },
    });

    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal(second.body.data.reused, true);
    assert.equal(second.body.data.duplicate, true);
    assert.equal(second.body.data.log.externalRef, first.body.data.log.externalRef);
    assert.equal(externalSimulator.getState().calls, 1);
  });

  it('face retry/backoff în modul flaky și reușește la a 3-a încercare', async () => {
    await api('/api/external/simulator/configure', {
      method: 'POST',
      token: adminToken,
      body: { mode: 'flaky', failCount: 2 },
    });

    const res = await api(`/api/external/inspections/${inspector1InspectionId}/sync`, {
      method: 'POST',
      token: inspector1Token,
      body: { idempotencyKey: 'ext-key-flaky-1' },
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.log.status, 'synced');
    assert.equal(res.body.data.log.attempts, 3);
    assert.equal(res.body.data.log.lastError, null);
  });

  it('gestionează timeout-ul și marchează status failed după 3 încercări', async () => {
    await api('/api/external/simulator/configure', {
      method: 'POST',
      token: adminToken,
      body: { mode: 'timeout', delayMs: 400 },
    });

    const res = await api(`/api/external/inspections/${inspector1InspectionId}/sync`, {
      method: 'POST',
      token: inspector1Token,
      body: { idempotencyKey: 'ext-key-timeout-1' },
    });

    assert.equal(res.status, 502);
    assert.equal(res.body.data.log.status, 'failed');
    assert.equal(res.body.data.log.attempts, 3);
    assert.match(res.body.data.log.lastError, /timed out/i);
  });

  it('gestionează erorile 500 și rate limit 429 ca failed după retry', async () => {
    await api('/api/external/simulator/configure', {
      method: 'POST',
      token: adminToken,
      body: { mode: 'error' },
    });

    const errRes = await api(`/api/external/inspections/${inspector1InspectionId}/sync`, {
      method: 'POST',
      token: inspector1Token,
      body: { idempotencyKey: 'ext-key-err-500' },
    });
    assert.equal(errRes.status, 502);
    assert.equal(errRes.body.data.log.status, 'failed');
    assert.equal(errRes.body.data.log.attempts, 3);

    await api('/api/external/simulator/configure', {
      method: 'POST',
      token: adminToken,
      body: { mode: 'rate_limit' },
    });

    const rlRes = await api(`/api/external/inspections/${inspector1InspectionId}/sync`, {
      method: 'POST',
      token: inspector1Token,
      body: { idempotencyKey: 'ext-key-rl-429' },
    });
    assert.equal(rlRes.status, 502);
    assert.equal(rlRes.body.data.log.status, 'failed');
    assert.match(rlRes.body.data.log.lastError, /Rate limit/i);
  });

  it('respectă permisiunile: inspectorul nu poate controla simulatorul și nu vede inspecția altuia', async () => {
    const cfgRes = await api('/api/external/simulator/configure', {
      method: 'POST',
      token: inspector1Token,
      body: { mode: 'error' },
    });
    assert.equal(cfgRes.status, 403);

    const syncOther = await api(`/api/external/inspections/${inspector1InspectionId}/sync`, {
      method: 'POST',
      token: inspector2Token,
      body: { idempotencyKey: 'ext-key-other' },
    });
    assert.equal(syncOther.status, 404);
  });
});
