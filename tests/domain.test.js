import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nextStatus } from '../src/domain/inspectionWorkflow.js';
import {
  missingRequiredKeys,
  normalizeAnswers,
  normalizeTemplateItems,
  sameContent,
} from '../src/domain/checklist.js';
import { parseListQuery } from '../src/utils/request.js';

const ITEMS = [
  { key: 'ok', label: 'Ok?', type: 'boolean', required: true },
  { key: 'volt', label: 'Volt', type: 'number', required: false },
  { key: 'text', label: 'Text', type: 'text', required: true },
];
const invalid = { statusCode: 400 };

describe('Fluxul de stări', () => {
  const allowed = {
    'submit/draft/inspector': 'submitted',
    'review/submitted/admin': 'reviewed',
    'reject/submitted/admin': 'rejected',
  };

  it('permite exact cele trei tranziții definite și nimic altceva', () => {
    for (const action of ['submit', 'review', 'reject']) {
      for (const status of ['draft', 'submitted', 'reviewed', 'rejected']) {
        for (const role of ['inspector', 'admin']) {
          const expected = allowed[`${action}/${status}/${role}`];
          if (expected) assert.equal(nextStatus(action, status, role), expected);
          else assert.throws(() => nextStatus(action, status, role), /permis/);
        }
      }
    }
  });

  it('respinge o acțiune necunoscută', () => {
    assert.throws(() => nextStatus('publish', 'draft', 'admin'), /necunoscută/);
  });
});

describe('Șabloane și răspunsuri', () => {
  it('respinge itemi invalizi', () => {
    const item = { key: 'a', label: 'A', type: 'text' };
    const cases = [
      undefined,
      [],
      [null],
      [{ ...item, key: 'cu spații' }],
      [{ ...item, type: 'date' }],
      [{ ...item, label: ' ' }],
      [{ ...item, required: 'da' }],
      [item, item],
    ];
    for (const items of cases) assert.throws(() => normalizeTemplateItems(items), invalid);
    assert.equal(normalizeTemplateItems([item])[0].required, false);
  });

  it('aduce valorile la forma text din baza de date', () => {
    const answers = normalizeAnswers(ITEMS, [
      { itemKey: 'ok', value: false },
      { itemKey: 'volt', value: '230.0' },
      { itemKey: 'text', value: '' },
    ]);
    assert.deepEqual(answers.map((a) => a.value), ['false', '230', null]);
  });

  it('respinge chei necunoscute, duplicate și tipuri greșite', () => {
    const cases = [
      'text',
      [{ itemKey: 'altceva', value: 1 }],
      [{ itemKey: 'ok', value: 'poate' }],
      [{ itemKey: 'volt', value: 'mult' }],
      [{ itemKey: 'volt', value: true }],
      [{ itemKey: 'text', value: 5 }],
      [{ itemKey: 'text', value: 'x'.repeat(5001) }],
      [{ itemKey: 'ok', value: true }, { itemKey: 'ok', value: false }],
    ];
    for (const answers of cases) assert.throws(() => normalizeAnswers(ITEMS, answers), invalid);
  });

  it('găsește răspunsurile obligatorii lipsă; „false” este un răspuns', () => {
    const answers = normalizeAnswers(ITEMS, [
      { itemKey: 'ok', value: false },
      { itemKey: 'text', value: '   ' },
    ]);
    assert.deepEqual(missingRequiredKeys(ITEMS, answers), ['text']);
  });

  it('compară conținutul fără să țină cont de ordine sau de răspunsuri goale', () => {
    const a = { itemKey: 'a', value: '1', photoPath: null };
    const b = { itemKey: 'b', value: '2', photoPath: null };
    const empty = { itemKey: 'c', value: null, photoPath: null };
    assert.ok(sameContent({ notes: null, answers: [a, b] }, { notes: '', answers: [b, a, empty] }));
    assert.ok(!sameContent({ notes: 'x', answers: [a] }, { notes: 'y', answers: [a] }));
    assert.ok(!sameContent({ notes: null, answers: [a] }, { notes: null, answers: [b] }));
  });
});

describe('Paginare și ordonare', () => {
  const config = { sortable: ['id', 'title'], defaultSort: 'title' };

  it('calculează offset-ul și adaugă id drept criteriu secundar', () => {
    const options = parseListQuery({ page: '3', pageSize: '10', order: 'asc' }, config);
    assert.equal(options.offset, 20);
    assert.deepEqual(options.order, [['title', 'ASC'], ['id', 'ASC']]);
  });

  it('respinge valori în afara limitelor sau a listei albe', () => {
    for (const query of [
      { page: '0' },
      { pageSize: '101' },
      { sort: 'passwordHash' },
      { order: 'random' },
    ]) {
      assert.throws(() => parseListQuery(query, config), invalid);
    }
  });
});
