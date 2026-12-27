import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fullAnswers, models, startTestApp, uuid } from './helpers.js';

let t;
before(async () => {
  t = await startTestApp();
});
after(() => t.stop());

const offline = (extra = {}) => ({
  clientId: uuid(),
  baseVersion: 0,
  templateId: t.template.id,
  notes: 'completat offline',
  answers: fullAnswers(),
  ...extra,
});

async function sync(items, client = t.ana) {
  const res = await client.post('/inspections/sync', { items });
  assert.equal(res.status, 200);
  return res.body.data;
}

const countOf = (clientId) => models.Inspection.count({ where: { clientId } });

describe('Sincronizare offline (OFF)', () => {
  it('creează și trimite o inspecție completată offline', async () => {
    const item = offline({ submit: true });
    const [created] = await sync([item]);
    assert.equal(created.result, 'created');
    assert.equal(created.clientId, item.clientId);
    assert.equal(created.inspection.status, 'submitted');
  });

  it('retransmisia aceleiași inspecții nu creează duplicate și nu schimbă versiunea', async () => {
    const item = offline({ submit: true });
    const [first] = await sync([item]);
    const [second] = await sync([item]);
    assert.equal(second.result, 'duplicate');
    assert.deepEqual(second.inspection, first.inspection);
    assert.equal(await countOf(item.clientId), 1);
  });

  it('20 de retransmisii simultane produc o singură inspecție', async () => {
    const item = offline();
    const all = await Promise.all(Array.from({ length: 20 }, () => sync([item])));
    const results = all.map(([r]) => r.result).sort();
    assert.deepEqual(results, ['created', ...Array(19).fill('duplicate')]);
    assert.equal(await countOf(item.clientId), 1);
    const { inspection } = all[0][0];
    const answers = await models.Answer.count({ where: { inspectionId: inspection.id } });
    assert.equal(answers, 2);
  });

  it('și POST /inspections este idempotent pe clientId', async () => {
    const { clientId, templateId } = offline();
    const first = await t.ana.post('/inspections', { clientId, templateId });
    const second = await t.ana.post('/inspections', { clientId, templateId });
    assert.deepEqual([first.status, second.status], [201, 200]);
    assert.equal(second.body.data.id, first.body.data.id);
  });

  it('o editare al cărei răspuns s-a pierdut nu devine conflict la retransmisie', async () => {
    const item = offline();
    await sync([item]);
    const edit = { ...item, baseVersion: 1, notes: 'editat' };
    assert.equal((await sync([edit]))[0].result, 'updated');

    const [retry] = await sync([edit]); // clientul încă are baseVersion 1, serverul este la 2
    assert.equal(retry.result, 'duplicate');
    assert.equal(retry.inspection.version, 2);
  });

  it('un draft deja sincronizat poate fi trimis chiar dacă primul răspuns s-a pierdut', async () => {
    const item = offline();
    await sync([item]);
    const [sent] = await sync([{ ...item, submit: true }]);
    assert.equal(sent.result, 'updated');
    assert.equal(sent.inspection.status, 'submitted');
  });

  it('conflict: serverul nu suprascrie, întoarce versiunea lui, iar clientul poate reaplica', async () => {
    const item = offline();
    const [{ inspection }] = await sync([item]);
    await t.ana.patch(`/inspections/${inspection.id}`, { version: 1, notes: 'de pe laptop' });

    const mine = { ...item, baseVersion: 1, notes: 'de pe telefon' };
    const [clash] = await sync([mine]);
    assert.equal(clash.result, 'conflict');
    assert.equal(clash.error.code, 'version_conflict');
    assert.equal(clash.error.current.notes, 'de pe laptop');

    // „Păstrează varianta mea”: retrimite peste versiunea pe care tocmai a văzut-o.
    const [resolved] = await sync([{ ...mine, baseVersion: clash.error.current.version }]);
    assert.equal(resolved.result, 'updated');
    assert.equal(resolved.inspection.notes, 'de pe telefon');
  });

  it('o inspecție deja trimisă nu mai poate fi modificată de pe un dispozitiv offline', async () => {
    const item = offline({ submit: true });
    await sync([item]);
    const [late] = await sync([{ ...item, baseVersion: 2, notes: 'târziu' }]);
    assert.equal(late.result, 'conflict');
    assert.equal(late.error.code, 'not_editable');
    assert.equal(late.error.current.notes, 'completat offline');
  });

  it('un element invalid nu le blochează pe celelalte și nu lasă date parțiale', async () => {
    const incomplete = offline({ submit: true, answers: [] });
    const foreign = offline({ templateId: undefined, assignmentId: t.assignments.dan.id });
    const ok = offline();
    const results = await sync([
      incomplete,
      foreign,
      offline({ baseVersion: 3 }),
      offline({ baseVersion: undefined }),
      offline({ submit: 'da' }),
      offline({ answers: undefined }),
      null,
      ok,
    ]);
    assert.deepEqual(results.map((r) => r.result), [...Array(7).fill('invalid'), 'created']);
    assert.equal(results[0].error.code, 'missing_required_answers');
    assert.equal(await countOf(incomplete.clientId), 0);
    assert.equal(await countOf(foreign.clientId), 0);
  });

  it('clientId-ul altui inspector este refuzat fără să expună inspecția', async () => {
    const item = offline({ notes: 'secret' });
    await sync([item]);
    const [res] = await sync([item], t.dan);
    assert.equal(res.error.code, 'client_id_taken');
    assert.ok(!JSON.stringify(res).includes('secret'));
  });

  it('limitează lotul și cere rolul de inspector', async () => {
    const post = (client, items) => client.post('/inspections/sync', { items });
    assert.equal((await post(t.ana, [])).status, 400);
    assert.equal((await post(t.ana, Array(51).fill(offline()))).status, 400);
    assert.equal((await post(t.admin, [offline()])).status, 403);
    assert.equal((await post(t.anonymous, [offline()])).status, 401);
  });
});
