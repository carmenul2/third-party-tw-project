import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, models, startTestApp, uuid } from './helpers.js';

let t;
before(async () => {
  t = await startTestApp();
});
after(() => t.stop());

const templateBody = () => ({ title: 'PSI', items: ITEMS });
const assignmentBody = (extra) => ({
  title: 'Vizită',
  location: 'Hala 3',
  dueDate: '2027-01-15',
  templateId: t.template.id,
  inspectorId: t.users.ana.id,
  ...extra,
});

describe('Șabloane', () => {
  it('cere autentificare', async () => {
    assert.equal((await t.anonymous.get('/templates')).status, 401);
  });

  it('inspectorul citește, dar nu poate crea, modifica sau șterge', async () => {
    const path = `/templates/${t.template.id}`;
    assert.equal((await t.ana.get('/templates?q=Elec')).body.pagination.total, 1);
    assert.equal((await t.ana.get(path)).body.data.items.length, 3);
    assert.equal((await t.ana.post('/templates', templateBody())).status, 403);
    assert.equal((await t.ana.patch(path, { title: 'X' })).status, 403);
    assert.equal((await t.ana.del(path)).status, 403);
  });

  it('adminul creează, modifică și șterge un șablon nefolosit', async () => {
    const created = await t.admin.post('/templates', templateBody());
    assert.equal(created.status, 201);
    const path = `/templates/${created.body.data.id}`;

    const updated = await t.admin.patch(path, { title: 'PSI 2', items: [ITEMS[0]] });
    assert.equal(updated.body.data.title, 'PSI 2');
    assert.equal(updated.body.data.items.length, 1);

    assert.equal((await t.admin.del(path)).status, 204);
    assert.equal((await t.admin.get(path)).status, 404);
  });

  it('respinge date invalide cu 400', async () => {
    assert.equal((await t.admin.post('/templates', { items: ITEMS })).status, 400);
    assert.equal((await t.admin.post('/templates', { title: 'X', items: [] })).status, 400);
    assert.equal((await t.admin.get('/templates/abc')).status, 400);
  });

  it('un șablon folosit nu poate fi șters, iar itemii lui sunt blocați', async () => {
    const path = `/templates/${t.template.id}`;
    const body = { clientId: uuid(), templateId: t.template.id };
    await t.ana.post('/inspections', body);

    assert.equal((await t.admin.patch(path, { items: [ITEMS[0]] })).status, 409);
    assert.equal((await t.admin.patch(path, { title: 'Redenumit', items: ITEMS })).status, 200);
    assert.equal((await t.admin.del(path)).body.error.code, 'in_use');
    assert.equal(await models.Inspection.count({ where: { clientId: body.clientId } }), 1);
  });
});

describe('Asignări', () => {
  it('fiecare inspector vede doar asignările lui, chiar dacă cere altele', async () => {
    const own = await t.ana.get(`/assignments?inspectorId=${t.users.dan.id}`);
    assert.deepEqual(own.body.data.map((a) => a.id), [t.assignments.ana.id]);
    assert.equal((await t.ana.get(`/assignments/${t.assignments.dan.id}`)).status, 404);
    assert.equal((await t.ana.get(`/assignments/${t.assignments.ana.id}`)).status, 200);
    assert.equal((await t.admin.get('/assignments')).body.pagination.total, 2);
  });

  it('doar adminul gestionează asignări', async () => {
    assert.equal((await t.ana.post('/assignments', assignmentBody())).status, 403);

    const created = await t.admin.post('/assignments', assignmentBody());
    assert.equal(created.status, 201);
    assert.equal(created.body.data.status, 'pending');
    const path = `/assignments/${created.body.data.id}`;

    const changes = {
      title: 'Nou',
      location: 'Hala 4',
      dueDate: null,
      status: 'done',
      inspectorId: t.users.dan.id,
    };
    const updated = await t.admin.patch(path, changes);
    assert.equal(updated.body.data.inspectorId, t.users.dan.id);
    const found = await t.admin.get(`/assignments?status=done&q=Hala&templateId=${t.template.id}`);
    assert.equal(found.body.pagination.total, 1);

    assert.equal((await t.admin.del(path)).status, 204);
  });

  it('respinge referințe și date invalide', async () => {
    for (const extra of [
      { templateId: 9999 },
      { inspectorId: 9999 },
      { inspectorId: t.users.admin.id },
      { dueDate: 'mâine' },
      { title: '' },
    ]) {
      const res = await t.admin.post('/assignments', assignmentBody(extra));
      assert.equal(res.status, 400, JSON.stringify(extra));
    }
    const path = `/assignments/${t.assignments.ana.id}`;
    assert.equal((await t.admin.patch(path, { status: 'gata' })).status, 400);
  });

  it('o asignare cu inspecții nu poate fi ștearsă sau mutată la alt inspector', async () => {
    const id = t.assignments.dan.id;
    await t.dan.post('/inspections', { clientId: uuid(), assignmentId: id });
    assert.equal((await t.admin.del(`/assignments/${id}`)).status, 409);
    const moved = await t.admin.patch(`/assignments/${id}`, { inspectorId: t.users.ana.id });
    assert.equal(moved.body.error.code, 'in_use');
  });
});
