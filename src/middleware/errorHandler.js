export function errorHandler(err, req, res, next) {
  if (err.name === 'SequelizeUniqueConstraintError') {
    return res.status(409).json({
      error: 'Resursa există deja (constrângere de unicitate încălcată).',
    });
  }

  if (err.name === 'SequelizeValidationError') {
    return res.status(400).json({
      error: 'Date invalide.',
      details: err.errors.map((e) => e.message),
    });
  }

  console.error(err);
  return res.status(err.statusCode || 500).json({
    error: err.statusCode ? err.message : 'Eroare internă de server.',
  });
}