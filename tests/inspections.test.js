import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fullAnswers, models, startTestApp, uuid } from './helpers.js';

let t;
before(async () => {
  t = await startTestApp();
});
after(() => t.stop());

async function createDraft(client = t.ana, extra = {}) {
  const body = { clientId: uuid(), templateId: t.template.id, answers: fullAnswers(), ...extra };
  const res = await client.post('/inspections', body);
  assert.equal(res.status, 201);
  return res.body.data;
}

describe('Fluxul complet al unei inspecții', () => {
  it('draft → submitted → reviewed, cu starea asignării actualizată', async () => {
    const assignmentId = t.assignments.ana.id;
    const assignmentStatus = async () =>
      (await t.ana.get(`/assignments/${assignmentId}`)).body.data.status;

    const draft = await createDraft(t.ana, { assignmentId, templateId: undefined, answers: [] });
    assert.equal(draft.status, 'draft');
    assert.equal(draft.templateId, t.template.id);
    assert.equal(await assignmentStatus(), 'in_progress');
    const path = `/inspections/${draft.id}`;

    const early = await t.ana.post(`${path}/submit`, { version: 1 });
    assert.equal(early.status, 400);
    assert.deepEqual(early.body.error.details, ['grounded', 'voltage']);

    const edited = await t.ana.patch(path, { version: 1, notes: 'gata', answers: fullAnswers() });
    assert.equal(edited.body.data.version, 2);

    const submitted = await t.ana.post(`${path}/submit`, { version: 2 });
    assert.equal(submitted.body.data.status, 'submitted');
    assert.ok(submitted.body.data.submittedAt);

    const reviewed = await t.admin.post(`${path}/review`, { version: 3 });
    assert.equal(reviewed.body.data.status, 'reviewed');
    assert.equal(await assignmentStatus(), 'done');
  });

  it('draft → submitted → rejected; o inspecție respinsă nu mai poate fi modificată', async () => {
    const { id } = await createDraft();
    await t.ana.post(`/inspections/${id}/submit`, { version: 1 });
    const rejected = await t.admin.post(`/inspections/${id}/reject`, { version: 2 });
    assert.equal(rejected.body.data.status, 'rejected');

    const edit = await t.ana.patch(`/inspections/${id}`, { version: 3, notes: 'x' });
    assert.equal(edit.body.error.code, 'not_editable');
    assert.equal((await t.ana.del(`/inspections/${id}`)).status, 409);
  });

  it('refuză tranzițiile invalide și trimiterea repetată', async () => {
    const { id } = await createDraft();
    const skip = await t.admin.post(`/inspections/${id}/review`, { version: 1 });
    assert.equal(skip.status, 409);
    assert.equal(skip.body.error.code, 'invalid_transition');

    await t.ana.post(`/inspections/${id}/submit`, { version: 1 });
    const again = await t.ana.post(`/inspections/${id}/submit`, { version: 2 });
    assert.equal(again.body.error.code, 'invalid_transition');
  });

  it('separă rolurile: inspectorul nu validează, adminul nu completează', async () => {
    const { id } = await createDraft();
    await t.ana.post(`/inspections/${id}/submit`, { version: 1 });
    assert.equal((await t.ana.post(`/inspections/${id}/review`, { version: 2 })).status, 403);
    assert.equal((await t.ana.post(`/inspections/${id}/reject`, { version: 2 })).status, 403);
    assert.equal((await t.admin.patch(`/inspections/${id}`, { version: 2 })).status, 403);
    assert.equal((await t.admin.post('/inspections', {})).status, 403);
  });
});

describe('Izolarea între inspectori', () => {
  it('inspecția altcuiva răspunde 404 pe toate operațiile și rămâne neatinsă', async () => {
    const { id } = await createDraft(t.ana, { notes: 'privat' });
    const path = `/inspections/${id}`;
    const attempts = [
      t.dan.get(path),
      t.dan.get(`${path}/answers`),
      t.dan.patch(path, { version: 1, notes: 'furat' }),
      t.dan.put(`${path}/answers/remarks`, { version: 1, value: 'furat' }),
      t.dan.del(`${path}/answers/grounded?version=1`),
      t.dan.post(`${path}/submit`, { version: 1 }),
      t.dan.del(path),
    ];
    for (const res of await Promise.all(attempts)) assert.equal(res.status, 404);

    const mine = (await t.ana.get(path)).body.data;
    assert.equal(mine.notes, 'privat');
    assert.equal(mine.version, 1);
  });

  it('lista nu poate fi ocolită prin inspectorId, dar adminul vede tot', async () => {
    const mine = await createDraft(t.dan);
    const list = await t.dan.get(`/inspections?inspectorId=${t.users.ana.id}`);
    assert.deepEqual(list.body.data.map((i) => i.id), [mine.id]);
    const asAdmin = await t.admin.get(`/inspections?inspectorId=${t.users.dan.id}`);
    assert.equal(asAdmin.body.pagination.total, 1);
    assert.equal((await t.admin.get(`/inspections/${mine.id}`)).status, 200);
  });

  it('nu permite inspecții pe asignarea altui inspector', async () => {
    const body = { clientId: uuid(), assignmentId: t.assignments.dan.id };
    assert.equal((await t.ana.post('/inspections', body)).status, 404);
  });
});

describe('Editare și răspunsuri', () => {
  it('modificările concurente: prima câștigă, a doua primește 409 și versiunea curentă', async () => {
    const { id } = await createDraft();
    const responses = await Promise.all(
      ['A', 'B'].map((notes) => t.ana.patch(`/inspections/${id}`, { version: 1, notes }))
    );
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    const winner = responses.find((r) => r.status === 200).body.data;
    const loser = responses.find((r) => r.status === 409).body.error;
    assert.equal(loser.code, 'version_conflict');
    assert.equal(loser.current.version, 2);
    assert.equal(loser.current.notes, winner.notes);
  });

  it('salvează, modifică și șterge răspunsuri individuale', async () => {
    const { id } = await createDraft();
    const path = `/inspections/${id}/answers`;
    await t.ana.put(`${path}/remarks`, { version: 1, value: 'fisură', photoPath: 'demo/1.jpg' });
    await t.ana.put(`${path}/voltage`, { version: 2, value: 228 });
    const removed = await t.ana.del(`${path}/grounded?version=3`);
    assert.equal(removed.status, 200);

    const { version, answers } = (await t.ana.get(path)).body.data;
    assert.equal(version, 4);
    assert.deepEqual(answers, [
      { itemKey: 'voltage', value: '228', photoPath: null },
      { itemKey: 'remarks', value: 'fisură', photoPath: 'demo/1.jpg' },
    ]);
    assert.equal((await t.ana.del(`${path}/grounded?version=4`)).status, 404);
    assert.equal((await t.ana.put(`${path}/remarks`, { version: 1, value: 'x' })).status, 409);
  });

  it('șterge un draft împreună cu răspunsurile lui', async () => {
    const { id } = await createDraft();
    assert.equal((await t.ana.del(`/inspections/${id}`)).status, 204);
    assert.equal(await models.Answer.count({ where: { inspectionId: id } }), 0);
  });

  it('respinge intrări invalide cu 400, fără să scrie nimic', async () => {
    const count = await models.Inspection.count();
    const templateId = t.template.id;
    for (const body of [
      { templateId },
      { clientId: 'nu-e-uuid', templateId },
      { clientId: uuid() },
      { clientId: uuid(), templateId, answers: [{ itemKey: 'x', value: 1 }] },
      { clientId: uuid(), templateId: 7, assignmentId: t.assignments.ana.id },
    ]) {
      assert.equal((await t.ana.post('/inspections', body)).status, 400, JSON.stringify(body));
    }
    const unknown = { clientId: uuid(), templateId: 999 };
    assert.equal((await t.ana.post('/inspections', unknown)).status, 404);
    assert.equal(await models.Inspection.count(), count);

    const { id } = await createDraft();
    assert.equal((await t.ana.patch(`/inspections/${id}`, { notes: 'fără versiune' })).status, 400);
    assert.equal((await t.ana.patch(`/inspections/${id}`, { version: 1, templateId: 9 })).status, 400);
  });
});

describe('Filtrare, ordonare, paginare', () => {
  it('parcurge toate paginile fără dubluri, și combină filtrele', async () => {
    for (let i = 0; i < 7; i++) await createDraft(t.dan, { notes: `lot-${i % 2}` });

    const seen = [];
    for (let page = 1; page <= 3; page++) {
      const res = await t.dan.get(`/inspections?q=lot&sort=status&order=asc&page=${page}&pageSize=3`);
      assert.deepEqual(res.body.pagination, { page, pageSize: 3, total: 7, totalPages: 3 });
      seen.push(...res.body.data.map((i) => i.id));
    }
    assert.equal(new Set(seen).size, 7);
    assert.deepEqual(seen, seen.toSorted((a, b) => a - b));

    const filtered = await t.dan.get('/inspections?status=draft&q=lot-1');
    assert.equal(filtered.body.pagination.total, 3);
    assert.equal((await t.dan.get('/inspections?status=altceva')).status, 400);
    assert.equal((await t.dan.get('/inspections?sort=password')).status, 400);
  });
});
