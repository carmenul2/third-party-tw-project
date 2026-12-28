import { isDeepStrictEqual } from 'node:util';
import { Op } from 'sequelize';
import { Assignment, ChecklistTemplate, Inspection } from '../models/index.js';
import { withWriteTransaction } from '../db/transaction.js';
import { normalizeTemplateItems } from '../domain/checklist.js';
import { conflict, notFound } from '../utils/httpError.js';
import {
  assertHasChanges,
  optionalText,
  paginated,
  parseId,
  parseListQuery,
  parseSearch,
  readBody,
  requireText,
} from '../utils/request.js';

const FIELDS = ['title', 'description', 'items'];

async function findTemplate(id, transaction) {
  const template = await ChecklistTemplate.findByPk(id, { transaction });
  if (!template) throw notFound('Șablonul nu a fost găsit.');
  return template;
}

export async function list(req, res) {
  const options = parseListQuery(req.query, {
    sortable: ['id', 'title', 'createdAt', 'updatedAt'],
    defaultSort: 'createdAt',
  });
  const q = parseSearch(req.query.q);
  const where = q ? { title: { [Op.substring]: q } } : {};
  const { limit, offset, order } = options;
  const result = await ChecklistTemplate.findAndCountAll({ where, limit, offset, order });
  res.json(paginated(result, options, (template) => template));
}

export async function getOne(req, res) {
  res.json({ data: await findTemplate(parseId(req.params.id)) });
}

export async function create(req, res) {
  const { title, description, items } = readBody(req.body, FIELDS);
  const template = await ChecklistTemplate.create({
    title: requireText(title, 'title'),
    description: optionalText(description, 'description'),
    items: normalizeTemplateItems(items),
    createdBy: req.user.id,
  });
  res.status(201).location(`/api/templates/${template.id}`).json({ data: template });
}

export async function update(req, res) {
  const id = parseId(req.params.id);
  const { title, description, items } = readBody(req.body, FIELDS);
  const changes = {};
  if (title !== undefined) changes.title = requireText(title, 'title');
  if (description !== undefined) changes.description = optionalText(description, 'description');
  if (items !== undefined) changes.items = normalizeTemplateItems(items);
  assertHasChanges(changes);

  const template = await withWriteTransaction(async (transaction) => {
    const current = await findTemplate(id, transaction);
    // Itemii unui șablon folosit sunt blocați: altfel răspunsurile existente (și draft-urile
    // aflate offline pe telefoane) ar ajunge să se refere la întrebări care nu mai există.
    if (changes.items && !isDeepStrictEqual(changes.items, current.items)) {
      const used = await Inspection.count({ where: { templateId: id }, transaction });
      if (used > 0) {
        throw conflict('in_use', 'Itemii nu pot fi modificați: șablonul are deja inspecții.');
      }
    }
    return current.update(changes, { transaction });
  });
  res.json({ data: template });
}

export async function remove(req, res) {
  const id = parseId(req.params.id);
  await withWriteTransaction(async (transaction) => {
    const template = await findTemplate(id, transaction);
    // În DB, cheia externă este ON DELETE CASCADE: fără această verificare,
    // ștergerea șablonului ar șterge și asignările și inspecțiile lui.
    const where = { templateId: id };
    const used =
      (await Assignment.count({ where, transaction })) +
      (await Inspection.count({ where, transaction }));
    if (used > 0) {
      throw conflict('in_use', 'Șablonul are asignări sau inspecții și nu poate fi șters.');
    }
    await template.destroy({ transaction });
  });
  res.status(204).end();
}
