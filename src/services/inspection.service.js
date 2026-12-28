import {
  Answer,
  Assignment,
  ChecklistTemplate,
  Inspection,
} from '../models/index.js';
import { withWriteTransaction } from '../db/transaction.js';
import {
  missingRequiredKeys,
  normalizeAnswer,
  normalizeAnswers,
  sameContent,
} from '../domain/checklist.js';
import { isEditable, nextStatus } from '../domain/inspectionWorkflow.js';
import { HttpError, badRequest, conflict, errorBody, notFound } from '../utils/httpError.js';
import { optionalText, parseOptionalId, readBody } from '../utils/request.js';

export const CREATE_FIELDS = ['clientId', 'assignmentId', 'templateId', 'notes', 'answers'];
const SYNC_FIELDS = [...CREATE_FIELDS, 'baseVersion', 'submit'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function serializeInspection(inspection) {
  const { id, clientId, assignmentId, inspectorId, templateId, status, notes, version } =
    inspection;
  const result = {
    id,
    clientId,
    assignmentId,
    inspectorId,
    templateId,
    status,
    notes,
    version,
    submittedAt: inspection.submittedAt,
    createdAt: inspection.createdAt,
    updatedAt: inspection.updatedAt,
  };
  if (inspection.answers) {
    result.answers = inspection.answers.map(({ itemKey, value, photoPath }) => ({
      itemKey,
      value,
      photoPath,
    }));
  }
  return result;
}

// ---------- Citire și verificări ----------

const loadFull = (where, transaction) =>
  Inspection.findOne({
    where,
    include: ['answers', 'template'],
    order: [['answers', 'id', 'ASC']],
    transaction,
  });

// Pentru inspecția altui inspector răspundem 404, nu 403, ca să nu confirmăm că există.
export async function getVisibleInspection(user, id, transaction) {
  const inspection = await loadFull({ id }, transaction);
  if (!inspection || (user.role !== 'admin' && inspection.inspectorId !== user.id)) {
    throw notFound('Inspecția nu a fost găsită.');
  }
  return inspection;
}

function parseClientId(clientId) {
  if (typeof clientId !== 'string' || !UUID.test(clientId)) {
    throw badRequest('Câmpul clientId este obligatoriu și trebuie să fie un UUID.');
  }
  return clientId.toLowerCase();
}

function parseVersion(version) {
  if (!Number.isInteger(version) || version < 1) {
    throw badRequest('Câmpul version este obligatoriu (versiunea pe care ai citit-o ultima dată).');
  }
  return version;
}

function assertVersion(inspection, version) {
  if (inspection.version !== version) {
    throw conflict('version_conflict', 'Inspecția a fost modificată între timp.', {
      current: serializeInspection(inspection),
    });
  }
}

function assertEditable(inspection) {
  if (!isEditable(inspection.status)) {
    throw conflict(
      'not_editable',
      `Doar inspecțiile „draft” pot fi modificate (stare curentă: „${inspection.status}”).`,
      { current: serializeInspection(inspection) }
    );
  }
}

// Asignarea și șablonul se aleg la creare și nu se mai schimbă.
function assertSameTarget(inspection, body) {
  for (const field of ['assignmentId', 'templateId']) {
    if (body[field] !== undefined && body[field] !== inspection[field]) {
      throw badRequest(`Câmpul ${field} nu poate fi schimbat după creare.`);
    }
  }
}

// ---------- Scriere ----------

async function replaceAnswers(inspectionId, answers, transaction) {
  await Answer.destroy({ where: { inspectionId }, transaction });
  await Answer.bulkCreate(
    answers.map((answer) => ({ ...answer, inspectionId })),
    { transaction }
  );
}

// Actualizare condiționată de versiune: baza de date refuză scrierea dacă rândul s-a schimbat.
async function writeWithVersion(inspection, changes, transaction) {
  const [affected] = await Inspection.update(
    { ...changes, version: inspection.version + 1 },
    { where: { id: inspection.id, version: inspection.version }, transaction }
  );
  if (affected !== 1) {
    throw conflict('version_conflict', 'Inspecția a fost modificată între timp.');
  }
  return loadFull({ id: inspection.id }, transaction);
}

async function resolveTarget(user, body, transaction) {
  const assignmentId = parseOptionalId(body.assignmentId, 'assignmentId');
  let templateId = parseOptionalId(body.templateId, 'templateId');
  let assignment = null;

  if (assignmentId !== null) {
    assignment = await Assignment.findOne({
      where: { id: assignmentId, inspectorId: user.id },
      transaction,
    });
    if (!assignment) throw notFound('Asignarea nu a fost găsită.');
    if (templateId !== null && templateId !== assignment.templateId) {
      throw badRequest('Șablonul nu corespunde asignării.');
    }
    templateId = assignment.templateId;
  }
  if (templateId === null) throw badRequest('Trimite assignmentId sau templateId.');

  const template = await ChecklistTemplate.findByPk(templateId, { transaction });
  if (!template) throw notFound('Șablonul nu a fost găsit.');
  return { assignment, template };
}

async function insertInspection(user, clientId, body, transaction) {
  const { assignment, template } = await resolveTarget(user, body, transaction);
  const notes = optionalText(body.notes, 'notes');
  const answers = normalizeAnswers(template.items, body.answers);

  const created = await Inspection.create(
    {
      clientId,
      assignmentId: assignment?.id ?? null,
      inspectorId: user.id,
      templateId: template.id,
      notes,
    },
    { transaction }
  );
  await replaceAnswers(created.id, answers, transaction);
  if (assignment?.status === 'pending') {
    await assignment.update({ status: 'in_progress' }, { transaction });
  }
  return loadFull({ id: created.id }, transaction);
}

async function overwriteDraft(inspection, content, transaction) {
  await replaceAnswers(inspection.id, content.answers, transaction);
  return writeWithVersion(inspection, { notes: content.notes }, transaction);
}

async function applyTransition(user, action, inspection, transaction) {
  const status = nextStatus(action, inspection.status, user.role);
  const changes = { status };

  if (action === 'submit') {
    const missing = missingRequiredKeys(inspection.template.items, inspection.answers);
    if (missing.length > 0) {
      throw new HttpError(
        400,
        'missing_required_answers',
        'Completează toate răspunsurile obligatorii înainte de trimitere.',
        { details: missing }
      );
    }
    changes.submittedAt = new Date();
  }
  if (action === 'review' && inspection.assignmentId !== null) {
    await Assignment.update(
      { status: 'done' },
      { where: { id: inspection.assignmentId }, transaction }
    );
  }
  return writeWithVersion(inspection, changes, transaction);
}

async function findOwnByClientId(user, clientId, transaction) {
  const existing = await loadFull({ clientId }, transaction);
  if (existing && existing.inspectorId !== user.id) {
    throw conflict('client_id_taken', 'Acest clientId este deja folosit. Generează altul.');
  }
  return existing;
}

function parseContent(inspection, body) {
  return {
    notes: body.notes === undefined ? inspection.notes : optionalText(body.notes, 'notes'),
    answers:
      body.answers === undefined
        ? inspection.answers.map(({ itemKey, value, photoPath }) => ({ itemKey, value, photoPath }))
        : normalizeAnswers(inspection.template.items, body.answers),
  };
}

// ---------- Operații online ----------

export function createInspection(user, body) {
  const clientId = parseClientId(body.clientId);
  return withWriteTransaction(async (transaction) => {
    const existing = await findOwnByClientId(user, clientId, transaction);
    if (existing) return { created: false, inspection: existing };
    return {
      created: true,
      inspection: await insertInspection(user, clientId, body, transaction),
    };
  });
}

export function updateInspection(user, id, body) {
  const version = parseVersion(body.version);
  return withWriteTransaction(async (transaction) => {
    const inspection = await getVisibleInspection(user, id, transaction);
    assertEditable(inspection);
    assertVersion(inspection, version);
    assertSameTarget(inspection, body);
    return overwriteDraft(inspection, parseContent(inspection, body), transaction);
  });
}

export function deleteInspection(user, id) {
  return withWriteTransaction(async (transaction) => {
    const inspection = await getVisibleInspection(user, id, transaction);
    assertEditable(inspection);
    await inspection.destroy({ transaction });
  });
}

export function transitionInspection(user, id, action, body) {
  const version = parseVersion(body.version);
  return withWriteTransaction(async (transaction) => {
    const inspection = await getVisibleInspection(user, id, transaction);
    // Starea se verifică prima: „deja trimisă” e un mesaj mai util decât „versiune veche”.
    nextStatus(action, inspection.status, user.role);
    assertVersion(inspection, version);
    return applyTransition(user, action, inspection, transaction);
  });
}

function changeAnswers(user, id, rawVersion, change) {
  const version = parseVersion(rawVersion);
  return withWriteTransaction(async (transaction) => {
    const inspection = await getVisibleInspection(user, id, transaction);
    assertEditable(inspection);
    assertVersion(inspection, version);
    await change(inspection, transaction);
    return writeWithVersion(inspection, {}, transaction);
  });
}

export function saveAnswer(user, id, itemKey, body) {
  return changeAnswers(user, id, body.version, async (inspection, transaction) => {
    const { value, photoPath } = body;
    const answer = normalizeAnswer(inspection.template.items, { itemKey, value, photoPath });
    const existing = inspection.answers.find((a) => a.itemKey === itemKey);
    if (existing) await existing.update(answer, { transaction });
    else await Answer.create({ ...answer, inspectionId: id }, { transaction });
  });
}

export function deleteAnswer(user, id, itemKey, version) {
  return changeAnswers(user, id, version, async (inspection, transaction) => {
    const existing = inspection.answers.find((a) => a.itemKey === itemKey);
    if (!existing) throw notFound('Răspunsul nu a fost găsit.');
    await existing.destroy({ transaction });
  });
}

// ---------- Sincronizare offline (OFF) ----------

function parseSyncItem(item) {
  const clientId = parseClientId(readBody(item, SYNC_FIELDS).clientId);
  if (!Number.isInteger(item.baseVersion) || item.baseVersion < 0) {
    throw badRequest('Câmpul baseVersion este obligatoriu (0 pentru o inspecție creată offline).');
  }
  if (item.submit !== undefined && typeof item.submit !== 'boolean') {
    throw badRequest('Câmpul submit trebuie să fie true sau false.');
  }
  // La sincronizare clientul trimite tot conținutul: un câmp omis ar face
  // imposibil de deosebit o retransmisie de o modificare.
  if (!Array.isArray(item.answers)) {
    throw badRequest('Câmpul answers este obligatoriu la sincronizare.');
  }
  return { ...item, clientId, notes: item.notes ?? null, submit: item.submit ?? false };
}

async function applySyncItem(user, item, transaction) {
  const existing = await findOwnByClientId(user, item.clientId, transaction);

  if (!existing) {
    if (item.baseVersion > 0) {
      throw notFound('Inspecția nu mai există pe server.');
    }
    let inspection = await insertInspection(user, item.clientId, item, transaction);
    if (item.submit) {
      inspection = await applyTransition(user, 'submit', inspection, transaction);
    }
    return { result: 'created', inspection };
  }

  assertSameTarget(existing, item);
  const content = parseContent(existing, item);

  // Conținut identic => retransmisie, chiar dacă baseVersion e veche: răspunsul precedent
  // s-a pierdut pe drum. Nu e conflict, fiindcă nu există nimic de suprascris.
  if (sameContent(existing, content)) {
    if (item.submit && isEditable(existing.status)) {
      return {
        result: 'updated',
        inspection: await applyTransition(user, 'submit', existing, transaction),
      };
    }
    return { result: 'duplicate', inspection: existing };
  }

  assertEditable(existing);
  assertVersion(existing, item.baseVersion);

  let inspection = await overwriteDraft(existing, content, transaction);
  if (item.submit) {
    inspection = await applyTransition(user, 'submit', inspection, transaction);
  }
  return { result: 'updated', inspection };
}

const CONFLICT_CODES = ['version_conflict', 'not_editable'];

// Fiecare inspecție are tranzacția ei: una invalidă nu le blochează pe celelalte.
async function syncOne(user, rawItem) {
  const clientId = rawItem?.clientId ?? null;
  try {
    const item = parseSyncItem(rawItem);
    const { result, inspection } = await withWriteTransaction((transaction) =>
      applySyncItem(user, item, transaction)
    );
    return { clientId, result, inspection: serializeInspection(inspection) };
  } catch (err) {
    if (err instanceof HttpError) {
      const result = CONFLICT_CODES.includes(err.code) ? 'conflict' : 'invalid';
      return { clientId, result, ...errorBody(err.code, err.message, err.extra) };
    }
    console.error(err);
    return {
      clientId,
      result: 'error',
      ...errorBody('internal_error', 'Eroare temporară. Reîncearcă sincronizarea.'),
    };
  }
}

export async function syncInspections(user, items) {
  const results = [];
  for (const item of items) {
    results.push(await syncOne(user, item));
  }
  return results;
}

