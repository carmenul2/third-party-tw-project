import { HttpError } from '../utils/httpError.js';

const METHODS_WITH_BODY = ['POST', 'PUT', 'PATCH'];

export function requireJson(req, res, next) {
  if (METHODS_WITH_BODY.includes(req.method) && !req.is('application/json')) {
    throw new HttpError(415, 'json_required', 'Trimite datele cu Content-Type: application/json.');
  }
  next();
}
