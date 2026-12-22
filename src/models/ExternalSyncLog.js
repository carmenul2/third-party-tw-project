import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const ExternalSyncLog = sequelize.define(
  'ExternalSyncLog',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    inspectionId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: 'inspections', key: 'id' },
      onDelete: 'CASCADE',
    },
    idempotencyKey: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true, // deduplicare pentru pachetul EXT
    },
    status: {
      type: DataTypes.ENUM('pending', 'synced', 'failed'),
      allowNull: false,
      defaultValue: 'pending',
    },
    attempts: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    lastError: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    externalRef: {
      type: DataTypes.STRING,
      allowNull: true,
    },
  },
  {
    tableName: 'external_sync_logs',
    timestamps: true,
  }
);