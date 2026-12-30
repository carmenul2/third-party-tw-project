import { Op } from 'sequelize';
import { User } from '../models/index.js';
import { paginated, parseEnum, parseListQuery, parseSearch } from '../utils/request.js';

export async function list(req, res) {
  const options = parseListQuery(req.query, {
    sortable: ['id', 'fullName', 'email', 'createdAt'],
    defaultSort: 'fullName',
  });
  const where = {};
  const role = parseEnum(req.query.role, ['inspector', 'admin'], 'role');
  if (role) where.role = role;
  const q = parseSearch(req.query.q);
  if (q) where[Op.or] = [{ fullName: { [Op.substring]: q } }, { email: { [Op.substring]: q } }];

  const { limit, offset, order } = options;
  const result = await User.findAndCountAll({
    where,
    // Lista explicită garantează că passwordHash nu ajunge în răspuns.
    attributes: ['id', 'email', 'fullName', 'role'],
    limit,
    offset,
    order,
  });
  res.json(paginated(result, options, (user) => user));
}
