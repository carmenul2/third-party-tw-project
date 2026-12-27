import { HttpError, conflict } from '../utils/httpError.js';

export const INSPECTION_STATUSES = ['draft', 'submitted', 'reviewed', 'rejected'];

// Singurul loc în care sunt definite tranzițiile. reviewed și rejected sunt stări finale.
const TRANSITIONS = {
  submit: { from: 'draft', to: 'submitted', role: 'inspector' },
  review: { from: 'submitted', to: 'reviewed', role: 'admin' },
  reject: { from: 'submitted', to: 'rejected', role: 'admin' },
};

export function nextStatus(action, currentStatus, role) {
  const transition = TRANSITIONS[action];
  if (!transition) throw new Error(`Acțiune necunoscută: ${action}`);

  if (transition.role !== role) {
    throw new HttpError(403, 'forbidden', 'Nu ai permisiunea necesară pentru această operație.');
  }
  if (transition.from !== currentStatus) {
    throw conflict(
      'invalid_transition',
      `Tranziție invalidă: „${action}” nu este permisă din starea „${currentStatus}”.`,
      { currentStatus }
    );
  }
  return transition.to;
}

export const isEditable = (status) => status === 'draft';
