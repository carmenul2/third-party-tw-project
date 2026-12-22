import { Sequelize } from 'sequelize';
import dotenv from 'dotenv';

dotenv.config();

const isTest = process.env.NODE_ENV === 'test';

export const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: isTest
    ? ':memory:'
    : (process.env.DATABASE_STORAGE || './data/database.sqlite'),
  logging: false,
});