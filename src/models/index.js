import { sequelize } from '../config/database.js';
import { User } from './User.js';
import { ChecklistTemplate } from './ChecklistTemplate.js';
import { Assignment } from './Assignment.js';
import { Inspection } from './Inspection.js';
import { Answer } from './Answer.js';
import { ExternalSyncLog } from './ExternalSyncLog.js';

// User -> ChecklistTemplate
User.hasMany(ChecklistTemplate, { foreignKey: 'createdBy', as: 'templates' });
ChecklistTemplate.belongsTo(User, { foreignKey: 'createdBy', as: 'creator' });

// User -> Assignment
User.hasMany(Assignment, { foreignKey: 'inspectorId', as: 'assignments' });
Assignment.belongsTo(User, { foreignKey: 'inspectorId', as: 'inspector' });

// ChecklistTemplate -> Assignment
ChecklistTemplate.hasMany(Assignment, { foreignKey: 'templateId', as: 'assignments' });
Assignment.belongsTo(ChecklistTemplate, { foreignKey: 'templateId', as: 'template' });

// Assignment -> Inspection
Assignment.hasMany(Inspection, { foreignKey: 'assignmentId', as: 'inspections' });
Inspection.belongsTo(Assignment, { foreignKey: 'assignmentId', as: 'assignment' });

// User -> Inspection
User.hasMany(Inspection, { foreignKey: 'inspectorId', as: 'inspections' });
Inspection.belongsTo(User, { foreignKey: 'inspectorId', as: 'inspector' });

// ChecklistTemplate -> Inspection
ChecklistTemplate.hasMany(Inspection, { foreignKey: 'templateId', as: 'inspections' });
Inspection.belongsTo(ChecklistTemplate, { foreignKey: 'templateId', as: 'template' });

// Inspection -> Answer
Inspection.hasMany(Answer, { foreignKey: 'inspectionId', as: 'answers', onDelete: 'CASCADE' });
Answer.belongsTo(Inspection, { foreignKey: 'inspectionId', as: 'inspection' });

// Inspection -> ExternalSyncLog
Inspection.hasMany(ExternalSyncLog, { foreignKey: 'inspectionId', as: 'syncLogs', onDelete: 'CASCADE' });
ExternalSyncLog.belongsTo(Inspection, { foreignKey: 'inspectionId', as: 'inspection' });

export {
  sequelize,
  User,
  ChecklistTemplate,
  Assignment,
  Inspection,
  Answer,
  ExternalSyncLog,
};