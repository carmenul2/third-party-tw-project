import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Inspection = sequelize.define(
  'Inspection',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    clientId: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true, // previne duplicatele la sincronizarea offline (OFF)
    },
    assignmentId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: 'assignments', key: 'id' },
    },
    inspectorId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'users', key: 'id' },
    },
    templateId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'checklist_templates', key: 'id' },
    },
    status: {
      type: DataTypes.ENUM('draft', 'submitted', 'reviewed', 'rejected'),
      allowNull: false,
      defaultValue: 'draft',
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    version: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1, // pentru detectarea conflictelor la sync
    },
    submittedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    tableName: 'inspections',
    timestamps: true,
  }
);