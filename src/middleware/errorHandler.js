import { HttpError, errorBody } from '../utils/httpError.js';

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof HttpError) {
    return res.status(err.statusCode).json(errorBody(err.code, err.message, err.extra));
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json(errorBody('invalid_json', 'Corpul cererii nu este JSON valid.'));
  }

  if (err.name === 'SequelizeUniqueConstraintError') {
    return res
      .status(409)
      .json(errorBody('already_exists', 'Resursa există deja (constrângere de unicitate încălcată).'));
  }

  if (err.name === 'SequelizeValidationError') {
    return res.status(400).json(
      errorBody('validation_failed', 'Date invalide.', {
        details: err.errors.map((e) => e.message),
      })
    );
  }

  if (err.type === 'entity.too.large') {
    return res.status(413).json(errorBody('payload_too_large', 'Corpul cererii este prea mare.'));
  }

  // Detaliile rămân în jurnalul serverului; clientul primește doar un mesaj general.
  console.error(err);
  return res.status(500).json(errorBody('internal_error', 'Eroare internă de server.'));
}
