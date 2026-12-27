import { Op } from 'sequelize';
import { Assignment, ChecklistTemplate, Inspection, User } from '../models/index.js';
import { withWriteTransaction } from '../db/transaction.js';
import { badRequest, conflict, notFound } from '../utils/httpError.js';
import {
  assertHasChanges,
  optionalDate,
  paginated,
  parseEnum,
  parseId,
  parseListQuery,
  parseOptionalId,
  parseSearch,
  readBody,
  requireText,
} from '../utils/request.js';

const STATUSES = ['pending', 'in_progress', 'done'];
const FIELDS = ['title', 'location', 'dueDate', 'templateId', 'inspectorId'];

const include = [
  { association: 'template', attributes: ['id', 'title'] },
  { association: 'inspector', attributes: ['id', 'fullName'] },
];

// Un inspector primește 404 pentru asignarea altcuiva, ca și cum nu ar exista.
async function findVisible(user, id, options = {}) {
  const where = user.role === 'admin' ? { id } : { id, inspectorId: user.id };
  const assignment = await Assignment.findOne({ where, ...options });
  if (!assignment) throw notFound('Asignarea nu a fost găsită.');
  return assignment;
}

async function assertReferences({ templateId, inspectorId }, transaction) {
  if (templateId && !(await ChecklistTemplate.findByPk(templateId, { transaction }))) {
    throw badRequest('Șablonul indicat nu există.');
  }
  if (
    inspectorId &&
    !(await User.findOne({ where: { id: inspectorId, role: 'inspector' }, transaction }))
  ) {
    throw badRequest('Inspectorul indicat nu există.');
  }
}

export async function list(req, res) {
  const options = parseListQuery(req.query, {
    sortable: ['id', 'title', 'dueDate', 'status', 'createdAt'],
    defaultSort: 'createdAt',
  });
  const where = {};
  const status = parseEnum(req.query.status, STATUSES, 'status');
  if (status) where.status = status;
  for (const field of ['templateId', 'inspectorId']) {
    const id = parseOptionalId(req.query[field], field);
    if (id !== null) where[field] = id;
  }
  const q = parseSearch(req.query.q);
  if (q) {
    where[Op.or] = [{ title: { [Op.substring]: q } }, { location: { [Op.substring]: q } }];
  }
  if (req.user.role !== 'admin') where.inspectorId = req.user.id;

  const { limit, offset, order } = options;
  const result = await Assignment.findAndCountAll({ where, include, limit, offset, order });
  res.json(paginated(result, options, (assignment) => assignment));
}

export async function getOne(req, res) {
  const assignment = await findVisible(req.user, parseId(req.params.id), { include });
  res.json({ data: assignment });
}

export async function create(req, res) {
  const body = readBody(req.body, FIELDS);
  const values = {
    title: requireText(body.title, 'title'),
    location: requireText(body.location, 'location'),
    dueDate: optionalDate(body.dueDate, 'dueDate'),
    templateId: parseId(body.templateId, 'templateId'),
    inspectorId: parseId(body.inspectorId, 'inspectorId'),
  };
  const assignment = await withWriteTransaction(async (transaction) => {
    await assertReferences(values, transaction);
    return Assignment.create(values, { transaction });
  });
  res.status(201).location(`/api/assignments/${assignment.id}`).json({ data: assignment });
}

export async function update(req, res) {
  const id = parseId(req.params.id);
  const body = readBody(req.body, [...FIELDS, 'status']);
  const changes = {};
  if (body.title !== undefined) changes.title = requireText(body.title, 'title');
  if (body.location !== undefined) changes.location = requireText(body.location, 'location');
  if (body.dueDate !== undefined) changes.dueDate = optionalDate(body.dueDate, 'dueDate');
  if (body.status !== undefined) {
    changes.status = parseEnum(body.status, STATUSES, 'status');
    if (!changes.status) throw badRequest('Câmpul status nu poate fi gol.');
  }
  if (body.templateId !== undefined) changes.templateId = parseId(body.templateId, 'templateId');
  if (body.inspectorId !== undefined) {
    changes.inspectorId = parseId(body.inspectorId, 'inspectorId');
  }
  assertHasChanges(changes);

  const assignment = await withWriteTransaction(async (transaction) => {
    const current = await findVisible(req.user, id, { transaction });
    await assertReferences(changes, transaction);
    const retargeted = ['templateId', 'inspectorId'].some(
      (field) => changes[field] !== undefined && changes[field] !== current[field]
    );
    if (retargeted && (await Inspection.count({ where: { assignmentId: id }, transaction })) > 0) {
      throw conflict(
        'in_use',
        'Inspectorul și șablonul nu pot fi schimbate: asignarea are deja inspecții.'
      );
    }
    return current.update(changes, { transaction });
  });
  res.json({ data: assignment });
}

export async function remove(req, res) {
  const id = parseId(req.params.id);
  await withWriteTransaction(async (transaction) => {
    const assignment = await findVisible(req.user, id, { transaction });
    if ((await Inspection.count({ where: { assignmentId: id }, transaction })) > 0) {
      throw conflict('in_use', 'Asignarea are inspecții și nu poate fi ștearsă.');
    }
    await assignment.destroy({ transaction });
  });
  res.status(204).end();
}
