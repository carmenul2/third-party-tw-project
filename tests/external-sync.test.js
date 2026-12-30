import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fullAnswers, models, startTestApp, uuid } from './helpers.js';
import { externalSimulator } from '../src/services/externalSimulator.js';

let t;
let inspectionId;

describe('Integrare externă rezilientă (EXT)', () => {
  before(async () => {
    t = await startTestApp();

    const created = await t.ana.post('/inspections', {
      clientId: uuid(),
      assignmentId: t.assignments.ana.id,
      answers: fullAnswers(),
    });
    assert.equal(created.status, 201);
    inspectionId = created.body.data.id;
  });

  beforeEach(async () => {
    externalSimulator.reset();
    await models.ExternalSyncLog.destroy({ where: {} });
  });

  after(() => t.stop());

  it('sincronizează o inspecție cu succes (201, externalRef, status synced)', async () => {
    const res = await t.ana.post(`/external/inspections/${inspectionId}/sync`, {
      idempotencyKey: 'ext-key-success-1',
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
    const first = await t.ana.post(`/external/inspections/${inspectionId}/sync`, {
      idempotencyKey: key,
    });
    const second = await t.ana.post(`/external/inspections/${inspectionId}/sync`, {
      idempotencyKey: key,
    });

    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal(second.body.data.reused, true);
    assert.equal(second.body.data.duplicate, true);
    assert.equal(second.body.data.log.externalRef, first.body.data.log.externalRef);
    assert.equal(externalSimulator.getState().calls, 1);
  });

  it('face retry/backoff în modul flaky și reușește la a 3-a încercare', async () => {
    await t.admin.post('/external/simulator/configure', {
      mode: 'flaky',
      failCount: 2,
    });

    const res = await t.ana.post(`/external/inspections/${inspectionId}/sync`, {
      idempotencyKey: 'ext-key-flaky-1',
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.log.status, 'synced');
    assert.equal(res.body.data.log.attempts, 3);
    assert.equal(res.body.data.log.lastError, null);
  });

  it('gestionează timeout-ul și marchează status failed după 3 încercări', async () => {
    await t.admin.post('/external/simulator/configure', {
      mode: 'timeout',
      delayMs: 400,
    });

    const res = await t.ana.post(`/external/inspections/${inspectionId}/sync`, {
      idempotencyKey: 'ext-key-timeout-1',
    });

    assert.equal(res.status, 502);
    assert.equal(res.body.data.log.status, 'failed');
    assert.equal(res.body.data.log.attempts, 3);
    assert.match(res.body.data.log.lastError, /timed out/i);
  });

  it('gestionează erorile 500 și rate limit 429 ca failed după retry', async () => {
    await t.admin.post('/external/simulator/configure', { mode: 'error' });

    const errRes = await t.ana.post(`/external/inspections/${inspectionId}/sync`, {
      idempotencyKey: 'ext-key-err-500',
    });
    assert.equal(errRes.status, 502);
    assert.equal(errRes.body.data.log.status, 'failed');
    assert.equal(errRes.body.data.log.attempts, 3);

    await t.admin.post('/external/simulator/configure', { mode: 'rate_limit' });

    const rlRes = await t.ana.post(`/external/inspections/${inspectionId}/sync`, {
      idempotencyKey: 'ext-key-rl-429',
    });
    assert.equal(rlRes.status, 502);
    assert.equal(rlRes.body.data.log.status, 'failed');
    assert.match(rlRes.body.data.log.lastError, /Rate limit/i);
  });

  it('respectă permisiunile: inspectorul nu poate controla simulatorul și nu vede inspecția altuia', async () => {
    const cfgRes = await t.ana.post('/external/simulator/configure', {
      mode: 'error',
    });
    assert.equal(cfgRes.status, 403);

    const syncOther = await t.dan.post(`/external/inspections/${inspectionId}/sync`, {
      idempotencyKey: 'ext-key-other',
    });
    assert.equal(syncOther.status, 404);
  });
});