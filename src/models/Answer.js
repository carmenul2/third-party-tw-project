import { DataTypes } from 'sequelize';
import { sequelize } from '../config/database.js';

export const Answer = sequelize.define(
  'Answer',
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
    itemKey: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    value: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    photoPath: {
      type: DataTypes.STRING,
      allowNull: true,
    },
  },
  {
    tableName: 'answers',
    timestamps: true,
    indexes: [
      {
        unique: true,
        fields: ['inspectionId', 'itemKey'],
      },
    ],
  }
);