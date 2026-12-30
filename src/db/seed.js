import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import {
  sequelize,
  User,
  ChecklistTemplate,
  Assignment,
  Inspection,
  Answer,
} from '../models/index.js';

async function runSeed() {
  const storagePath = process.env.DATABASE_STORAGE || './data/database.sqlite';
  fs.mkdirSync(path.dirname(storagePath), { recursive: true });

  await sequelize.sync({ force: true });
  console.log('Baza de date a fost sincronizată.');

  // 1. Useri (parole hash-uite)
  const adminPasswordHash = await bcrypt.hash('Admin123!', 10);
  const inspectorPasswordHash = await bcrypt.hash('Inspector123!', 10);

  const admin = await User.create({
    email: 'admin@demo.ro',
    passwordHash: adminPasswordHash,
    fullName: 'Admin Sistem',
    role: 'admin',
  });

  const inspector1 = await User.create({
    email: 'inspector1@demo.ro',
    passwordHash: inspectorPasswordHash,
    fullName: 'Ion Popescu',
    role: 'inspector',
  });

  const inspector2 = await User.create({
    email: 'inspector2@demo.ro',
    passwordHash: inspectorPasswordHash,
    fullName: 'Maria Ionescu',
    role: 'inspector',
  });

  const inspectors = [inspector1, inspector2];

  // 2. Șabloane de checklist
  const template1 = await ChecklistTemplate.create({
    title: 'Inspecție siguranță electrică',
    description: 'Verificări de bază pentru tablouri și instalații electrice.',
    items: [
      { key: 'panel_grounded', label: 'Tabloul este împământat corect?', type: 'boolean', required: true },
      { key: 'cables_intact', label: 'Cablurile nu prezintă izolație deteriorată?', type: 'boolean', required: true },
      { key: 'observations', label: 'Observații generale', type: 'text', required: false },
    ],
    createdBy: admin.id,
  });

  const template2 = await ChecklistTemplate.create({
    title: 'Inspecție prevenire incendii (PSI)',
    description: 'Verificarea stingătoarelor, hidranților și căilor de evacuare.',
    items: [
      { key: 'extinguisher_valid', label: 'Stingătoarele sunt în termen?', type: 'boolean', required: true },
      { key: 'exit_clear', label: 'Căile de evacuare sunt libere?', type: 'boolean', required: true },
      { key: 'observations', label: 'Observații generale', type: 'text', required: false },
    ],
    createdBy: admin.id,
  });

  const templates = [template1, template2];

  // 3. Asignări (10)
  const assignments = [];
  for (let i = 1; i <= 10; i++) {
    const inspector = inspectors[i % inspectors.length];
    const template = templates[i % templates.length];
    const assignment = await Assignment.create({
      title: `Asignare teren #${i}`,
      location: `Depozit Zona ${i}`,
      dueDate: new Date(Date.now() + i * 24 * 60 * 60 * 1000),
      status: i <= 4 ? 'done' : i <= 7 ? 'in_progress' : 'pending',
      templateId: template.id,
      inspectorId: inspector.id,
    });
    assignments.push(assignment);
  }

  // 4. Inspecții (32 — peste minimul de 30) + răspunsuri
  const statuses = ['draft', 'submitted', 'reviewed', 'rejected'];
  for (let i = 1; i <= 32; i++) {
    const assignment = assignments[i % assignments.length];
    const inspector = inspectors.find((u) => u.id === assignment.inspectorId);
    const status = statuses[Math.floor((i - 1) / 2) % statuses.length];
    const template = templates.find((t) => t.id === assignment.templateId);

    const inspection = await Inspection.create({
      clientId: crypto.randomUUID(),
      assignmentId: assignment.id,
      inspectorId: inspector.id,
      templateId: template.id,
      status,
      notes: `Notă sintetică pentru inspecția #${i}.`,
      version: 1,
      submittedAt: status === 'draft' ? null : new Date(Date.now() - i * 3600 * 1000),
    });

    const answersToCreate = template.items.map((item) => ({
      inspectionId: inspection.id,
      itemKey: item.key,
      value: item.type === 'boolean' ? (i % 5 === 0 ? 'false' : 'true') : `Răspuns test #${i}`,
      photoPath: null,
    }));

    await Answer.bulkCreate(answersToCreate);
  }

  console.log('Seed complet: 3 useri, 2 șabloane, 10 asignări, 32 inspecții.');
  await sequelize.close();
}

runSeed().catch((err) => {
  console.error('Eroare la rularea seed-ului:', err);
  process.exit(1);
});