import { Op } from 'sequelize';
import { Inspection } from '../models/index.js';
import { INSPECTION_STATUSES } from '../domain/inspectionWorkflow.js';
import * as service from '../services/inspection.service.js';
import { badRequest } from '../utils/httpError.js';
import {
  paginated,
  parseEnum,
  parseId,
  parseListQuery,
  parseOptionalId,
  parseSearch,
  readBody,
} from '../utils/request.js';

const MAX_SYNC_ITEMS = 50;

const send = (res, inspection, status = 200) =>
  res.status(status).json({ data: service.serializeInspection(inspection) });

export async function list(req, res) {
  const options = parseListQuery(req.query, {
    sortable: ['id', 'createdAt', 'updatedAt', 'submittedAt', 'status'],
    defaultSort: 'updatedAt',
  });
  const where = {};
  const status = parseEnum(req.query.status, INSPECTION_STATUSES, 'status');
  if (status) where.status = status;
  for (const field of ['assignmentId', 'templateId', 'inspectorId']) {
    const id = parseOptionalId(req.query[field], field);
    if (id !== null) where[field] = id;
  }
  const q = parseSearch(req.query.q);
  if (q) where.notes = { [Op.substring]: q };

  // Suprascrie orice inspectorId din query: un inspector vede doar inspecțiile lui.
  if (req.user.role !== 'admin') where.inspectorId = req.user.id;

  const { limit, offset, order } = options;
  const result = await Inspection.findAndCountAll({ where, limit, offset, order });
  res.json(paginated(result, options, service.serializeInspection));
}

export async function getOne(req, res) {
  send(res, await service.getVisibleInspection(req.user, parseId(req.params.id)));
}

export async function create(req, res) {
  const body = readBody(req.body, service.CREATE_FIELDS);
  const { created, inspection } = await service.createInspection(req.user, body);
  if (created) res.location(`/api/inspections/${inspection.id}`);
  send(res, inspection, created ? 201 : 200);
}

export async function update(req, res) {
  const body = readBody(req.body, ['version', 'notes', 'answers', 'assignmentId', 'templateId']);
  send(res, await service.updateInspection(req.user, parseId(req.params.id), body));
}

export async function remove(req, res) {
  await service.deleteInspection(req.user, parseId(req.params.id));
  res.status(204).end();
}

export const transition = (action) => async (req, res) => {
  const id = parseId(req.params.id);
  send(res, await service.transitionInspection(req.user, id, action, readBody(req.body, ['version'])));
};

export async function listAnswers(req, res) {
  const inspection = await service.getVisibleInspection(req.user, parseId(req.params.id));
  const { version, answers } = service.serializeInspection(inspection);
  res.json({ data: { version, answers } });
}

export async function saveAnswer(req, res) {
  const { id, itemKey } = req.params;
  const body = readBody(req.body, ['version', 'value', 'photoPath']);
  send(res, await service.saveAnswer(req.user, parseId(id), itemKey, body));
}

export async function removeAnswer(req, res) {
  const { id, itemKey } = req.params;
  const version = Number(req.query.version);
  send(res, await service.deleteAnswer(req.user, parseId(id), itemKey, version));
}

export async function sync(req, res) {
  const { items } = readBody(req.body, ['items']);
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_SYNC_ITEMS) {
    throw badRequest(`Câmpul items trebuie să conțină între 1 și ${MAX_SYNC_ITEMS} de inspecții.`);
  }
  res.json({ data: await service.syncInspections(req.user, items) });
}
