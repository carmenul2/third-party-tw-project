import { Transaction } from 'sequelize';
import { sequelize } from '../config/database.js';

let queue = Promise.resolve();

// SQLite permite un singur scriitor. Tranzacțiile de scriere ale procesului sunt puse la rând,
// ca două retransmisii simultane să nu eșueze cu SQLITE_BUSY. IMMEDIATE ia lock-ul de scriere
// înainte de prima citire, deci versiunea verificată rămâne valabilă până la commit.
export function withWriteTransaction(work) {
  const run = queue.then(() =>
    sequelize.transaction({ type: Transaction.TYPES.IMMEDIATE }, work)
  );
  queue = run.catch(() => {});
  return run;
}
