import { Op, col, fn } from 'sequelize';
import { ChecklistTemplate, Inspection, User } from '../models/index.js';
import { INSPECTION_STATUSES } from '../domain/inspectionWorkflow.js';
import { badRequest } from '../utils/httpError.js';
import { optionalDate, parseOptionalId } from '../utils/request.js';

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// „to=2026-12-31” include toată ziua (UTC), nu doar miezul nopții.
function parsePeriod({ from, to }) {
  const start = optionalDate(from, 'from');
  const end = optionalDate(DAY_ONLY.test(to) ? `${to}T23:59:59.999Z` : to, 'to');
  if (start && end && start > end) throw badRequest('Parametrul from trebuie să fie înainte de to.');
  return { ...(start && { [Op.gte]: start }), ...(end && { [Op.lte]: end }) };
}

const emptyStatuses = () => Object.fromEntries(INSPECTION_STATUSES.map((status) => [status, 0]));

function addCount(groups, id, status, count) {
  const group = groups.get(id) ?? { id, total: 0, byStatus: emptyStatuses() };
  group.total += count;
  group.byStatus[status] += count;
  groups.set(id, group);
}

async function withNames(groups, Model, nameField) {
  const rows = await Model.findAll({
    where: { id: [...groups.keys()] },
    attributes: ['id', nameField],
  });
  const names = new Map(rows.map((row) => [row.id, row[nameField]]));
  return [...groups.values()]
    .map((group) => ({ ...group, [nameField]: names.get(group.id) }))
    .sort((a, b) => b.total - a.total || a.id - b.id);
}

// Numărarea se face în baza de date; aici ajunge cel mult un rând
// pentru fiecare combinație inspector + șablon + stare.
export async function inspectionsReport(req, res) {
  const where = {};
  for (const field of ['inspectorId', 'templateId']) {
    const id = parseOptionalId(req.query[field], field);
    if (id !== null) where[field] = id;
  }
  const period = parsePeriod(req.query);
  if (Object.getOwnPropertySymbols(period).length > 0) where.createdAt = period;

  const rows = await Inspection.findAll({
    where,
    attributes: ['inspectorId', 'templateId', 'status', [fn('COUNT', col('id')), 'count']],
    group: ['inspectorId', 'templateId', 'status'],
    raw: true,
  });

  const byStatus = emptyStatuses();
  const inspectors = new Map();
  const templates = new Map();
  let total = 0;
  for (const { inspectorId, templateId, status, count } of rows) {
    total += count;
    byStatus[status] += count;
    addCount(inspectors, inspectorId, status, count);
    addCount(templates, templateId, status, count);
  }

  res.json({
    data: {
      total,
      byStatus,
      byInspector: await withNames(inspectors, User, 'fullName'),
      byTemplate: await withNames(templates, ChecklistTemplate, 'title'),
    },
  });
}
