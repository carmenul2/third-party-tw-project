import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { ITEMS, models, startTestApp, uuid } from './helpers.js';

let t;
before(async () => {
  t = await startTestApp();
});
after(() => t.stop());

const authHeader = (user) => ({
  Authorization: `Bearer ${jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET)}`,
});

describe('Contractul API', () => {
  it('crearea întoarce 201, Location și { data }', async () => {
    const template = await t.admin.post('/templates', { title: 'PSI', items: ITEMS });
    const assignment = await t.admin.post('/assignments', {
      title: 'Vizită',
      location: 'Hala',
      templateId: t.template.id,
      inspectorId: t.users.ana.id,
    });
    const inspection = await t.ana.post('/inspections', {
      clientId: uuid(),
      templateId: t.template.id,
    });
    for (const [name, res] of Object.entries({ template, assignment, inspection })) {
      assert.equal(res.status, 201);
      assert.deepEqual(Object.keys(res.body), ['data']);
      assert.equal(res.location, `/api/${name}s/${res.body.data.id}`);
    }
  });

  it('fără application/json răspunde 415', async () => {
    const res = await fetch(`${t.base}/inspections`, {
      method: 'POST',
      headers: authHeader(t.users.ana),
      body: '{}',
    });
    assert.equal(res.status, 415);
    assert.equal((await res.json()).error.code, 'json_required');
  });

  it('JSON stricat și rută necunoscută au aceeași formă de eroare', async () => {
    const broken = await fetch(`${t.base}/inspections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"title":',
    });
    assert.equal(broken.status, 400);
    assert.equal((await broken.json()).error.code, 'invalid_json');
    assert.equal((await t.ana.get('/altceva')).body.error.code, 'not_found');
  });

  it('respinge câmpuri necunoscute, corpuri care nu sunt obiecte și modificări goale', async () => {
    const path = `/templates/${t.template.id}`;
    const attempts = [
      t.admin.post('/templates', { title: 'X', items: ITEMS, createdBy: 1 }),
      t.admin.post('/templates', []),
      t.admin.patch(path, {}),
      t.admin.patch(`/assignments/${t.assignments.ana.id}`, {}),
      t.ana.post('/inspections', { clientId: uuid(), templateId: 1, status: 'reviewed' }),
    ];
    for (const res of await Promise.all(attempts)) {
      assert.equal(res.status, 400);
      assert.equal(res.body.error.code, 'validation_failed');
    }
  });

  it('o eroare neașteptată răspunde 500 fără detalii interne', async (context) => {
    context.mock.method(console, 'error', () => {});
    context.mock.method(models.Inspection, 'findAndCountAll', async () => {
      throw new Error('parola bazei de date');
    });
    const res = await t.ana.get('/inspections');
    assert.equal(res.status, 500);
    assert.deepEqual(res.body, {
      error: { code: 'internal_error', message: 'Eroare internă de server.' },
    });
  });
});
