import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-doar-pentru-teste';

const { default: app } = await import('../src/app.js');
export const models = await import('../src/models/index.js');
const { sequelize, User, ChecklistTemplate, Assignment } = models;

export const ITEMS = [
  { key: 'grounded', label: 'Împământare corectă?', type: 'boolean', required: true },
  { key: 'voltage', label: 'Tensiune măsurată (V)', type: 'number', required: true },
  { key: 'remarks', label: 'Observații', type: 'text', required: false },
];

export const fullAnswers = () => [
  { itemKey: 'grounded', value: true },
  { itemKey: 'voltage', value: 230 },
];

export const uuid = () => crypto.randomUUID();

// Pornește aplicația pe un port liber, cu o bază în memorie: un admin, doi inspectori,
// un șablon și câte o asignare pentru fiecare inspector.
export async function startTestApp() {
  await sequelize.sync({ force: true });

  const addUser = (name, role) =>
    User.create({ email: `${name}@test.ro`, passwordHash: 'x', fullName: name, role });
  const users = {
    admin: await addUser('admin', 'admin'),
    ana: await addUser('ana', 'inspector'),
    dan: await addUser('dan', 'inspector'),
  };
  const template = await ChecklistTemplate.create({
    title: 'Electric',
    items: ITEMS,
    createdBy: users.admin.id,
  });
  const addAssignment = (user) =>
    Assignment.create({
      title: `Teren ${user.fullName}`,
      location: 'Depozit',
      templateId: template.id,
      inspectorId: user.id,
    });
  const assignments = { ana: await addAssignment(users.ana), dan: await addAssignment(users.dan) };

  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;

  const clientFor = (user) => {
    const headers = { 'Content-Type': 'application/json' };
    if (user) {
      const token = jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET);
      headers.Authorization = `Bearer ${token}`;
    }
    const call = async (method, path, body) => {
      const res = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
      const text = await res.text();
      return { status: res.status, location: res.headers.get('location'), body: text ? JSON.parse(text) : null };
    };
    return {
      get: (path) => call('GET', path),
      post: (path, body = {}) => call('POST', path, body),
      put: (path, body = {}) => call('PUT', path, body),
      patch: (path, body = {}) => call('PATCH', path, body),
      del: (path) => call('DELETE', path),
    };
  };

  return {
    users,
    template,
    assignments,
    base,
    admin: clientFor(users.admin),
    ana: clientFor(users.ana),
    dan: clientFor(users.dan),
    anonymous: clientFor(null),
    async stop() {
      await new Promise((resolve) => server.close(resolve));
      await sequelize.close();
    },
  };
}
