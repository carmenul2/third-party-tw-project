import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fullAnswers, models, startTestApp, uuid } from './helpers.js';

let t;
before(async () => {
  t = await startTestApp();
  const other = await models.ChecklistTemplate.create({
    title: 'PSI',
    items: t.template.items,
    createdBy: t.users.admin.id,
  });
  const create = async (client, templateId) => {
    const body = { clientId: uuid(), templateId, answers: fullAnswers() };
    return (await client.post('/inspections', body)).body.data.id;
  };
  // Ana: un draft și o inspecție verificată; Dan: una trimisă, pe alt șablon.
  await create(t.ana, t.template.id);
  const reviewed = await create(t.ana, t.template.id);
  await t.ana.post(`/inspections/${reviewed}/submit`, { version: 1 });
  await t.admin.post(`/inspections/${reviewed}/review`, { version: 2 });
  const submitted = await create(t.dan, other.id);
  await t.dan.post(`/inspections/${submitted}/submit`, { version: 1 });
});
after(() => t.stop());

const report = async (query = '') => (await t.admin.get(`/reports/inspections${query}`)).body.data;

describe('Raport central', () => {
  it('totalizează pe stare, inspector și șablon', async () => {
    const data = await report();
    assert.equal(data.total, 3);
    assert.deepEqual(data.byStatus, { draft: 1, submitted: 1, reviewed: 1, rejected: 0 });
    assert.deepEqual(data.byInspector, [
      {
        id: t.users.ana.id,
        total: 2,
        byStatus: { draft: 1, submitted: 0, reviewed: 1, rejected: 0 },
        fullName: 'ana',
      },
      {
        id: t.users.dan.id,
        total: 1,
        byStatus: { draft: 0, submitted: 1, reviewed: 0, rejected: 0 },
        fullName: 'dan',
      },
    ]);
    assert.deepEqual(data.byTemplate.map((x) => [x.title, x.total]), [['Electric', 2], ['PSI', 1]]);
  });

  it('filtrează după inspector, șablon și perioadă', async () => {
    const today = new Date().toISOString().slice(0, 10);
    assert.equal((await report(`?inspectorId=${t.users.dan.id}`)).total, 1);
    assert.equal((await report(`?templateId=${t.template.id}`)).total, 2);
    assert.equal((await report(`?from=${today}&to=${today}`)).total, 3);
    const old = await report('?to=2020-01-01');
    assert.equal(old.total, 0);
    assert.deepEqual(old.byInspector, []);
  });

  it('respinge filtre invalide și accesul fără rol de admin', async () => {
    for (const query of ['?from=ieri', '?inspectorId=abc', '?from=2027-01-01&to=2026-01-01']) {
      assert.equal((await t.admin.get(`/reports/inspections${query}`)).status, 400, query);
    }
    assert.equal((await t.ana.get('/reports/inspections')).status, 403);
    assert.equal((await t.anonymous.get('/reports/inspections')).status, 401);
  });
});

describe('Lista de utilizatori', () => {
  it('adminul vede inspectorii, fără passwordHash', async () => {
    const res = await t.admin.get('/users?role=inspector&sort=fullName&order=asc');
    assert.deepEqual(res.body.data.map((u) => u.fullName), ['ana', 'dan']);
    assert.deepEqual(Object.keys(res.body.data[0]), ['id', 'email', 'fullName', 'role']);
    assert.equal((await t.admin.get('/users?q=dan')).body.pagination.total, 1);
  });

  it('inspectorul nu are acces, iar rolul necunoscut este respins', async () => {
    assert.equal((await t.ana.get('/users')).status, 403);
    assert.equal((await t.admin.get('/users?role=sef')).status, 400);
  });
});
