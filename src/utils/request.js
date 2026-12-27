import { badRequest } from './httpError.js';

const MAX_PAGE_SIZE = 100;

// Întoarce corpul cererii doar dacă este obiect și conține numai câmpurile permise.
export function readBody(body, allowed) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Corpul cererii trebuie să fie un obiect JSON.');
  }
  const unknown = Object.keys(body).filter((field) => !allowed.includes(field));
  if (unknown.length > 0) throw badRequest(`Câmpuri necunoscute: ${unknown.join(', ')}.`);
  return body;
}

export function assertHasChanges(changes) {
  if (Object.keys(changes).length === 0) throw badRequest('Trimite cel puțin un câmp de modificat.');
}

export function parseId(raw, name = 'id') {
  const text = String(raw);
  if (!/^[1-9]\d{0,14}$/.test(text)) {
    throw badRequest(`Parametrul ${name} trebuie să fie un număr întreg pozitiv.`);
  }
  return Number(text);
}

export function parseOptionalId(raw, name) {
  return raw === undefined || raw === null || raw === '' ? null : parseId(raw, name);
}

export function parseEnum(raw, allowed, name) {
  if (raw === undefined || raw === '') return undefined;
  if (!allowed.includes(raw)) {
    throw badRequest(`Parametrul ${name} trebuie să fie unul dintre: ${allowed.join(', ')}.`);
  }
  return raw;
}

export function parseSearch(raw) {
  if (raw === undefined || raw === '') return undefined;
  if (typeof raw !== 'string') throw badRequest('Parametrul q trebuie să fie text.');
  return raw.trim();
}

// Sortarea acceptă doar coloanele din lista albă a fiecărei colecții.
// id este criteriul secundar: fără el, rândurile egale pot sări de pe o pagină pe alta.
export function parseListQuery(query, { sortable, defaultSort }) {
  const page = query.page === undefined ? 1 : parseId(query.page, 'page');
  const pageSize = query.pageSize === undefined ? 20 : parseId(query.pageSize, 'pageSize');
  if (pageSize > MAX_PAGE_SIZE) {
    throw badRequest(`Parametrul pageSize poate fi cel mult ${MAX_PAGE_SIZE}.`);
  }
  const sort = parseEnum(query.sort, sortable, 'sort') ?? defaultSort;
  const direction = (parseEnum(query.order, ['asc', 'desc'], 'order') ?? 'desc').toUpperCase();

  return {
    page,
    pageSize,
    limit: pageSize,
    offset: (page - 1) * pageSize,
    order: sort === 'id' ? [['id', direction]] : [[sort, direction], ['id', direction]],
  };
}

export function paginated({ rows, count }, { page, pageSize }, serialize) {
  return {
    data: rows.map(serialize),
    pagination: { page, pageSize, total: count, totalPages: Math.ceil(count / pageSize) },
  };
}

export function requireText(value, name, max = 255) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw badRequest(`Câmpul ${name} este obligatoriu și trebuie să fie text.`);
  }
  if (value.trim().length > max) {
    throw badRequest(`Câmpul ${name} poate avea cel mult ${max} de caractere.`);
  }
  return value.trim();
}

export function optionalText(value, name, max = 5000) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw badRequest(`Câmpul ${name} trebuie să fie text.`);
  if (value.length > max) {
    throw badRequest(`Câmpul ${name} poate avea cel mult ${max} de caractere.`);
  }
  return value;
}

export function optionalDate(value, name) {
  if (value === undefined || value === null) return null;
  const date = typeof value === 'string' ? new Date(value) : new Date(NaN);
  if (Number.isNaN(date.getTime())) throw badRequest(`Câmpul ${name} nu este o dată validă.`);
  return date;
}
