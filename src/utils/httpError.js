// Eroare de business cu status HTTP și cod stabil, pe care clientul îl poate interpreta.
export class HttpError extends Error {
  constructor(statusCode, code, message, extra = {}) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }
}

// Forma comună a erorilor: { error: { code, message, ... } }
export const errorBody = (code, message, extra = {}) => ({ error: { code, message, ...extra } });

export const badRequest = (message, details) =>
  new HttpError(400, 'validation_failed', message, details ? { details } : {});

export const notFound = (message) => new HttpError(404, 'not_found', message);

export const conflict = (code, message, extra) => new HttpError(409, code, message, extra);
