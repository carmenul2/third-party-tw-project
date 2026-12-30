import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes.js';
import templateRoutes from './routes/template.routes.js';
import assignmentRoutes from './routes/assignment.routes.js';
import inspectionRoutes from './routes/inspection.routes.js';
import reportRoutes from './routes/report.routes.js';
import userRoutes from './routes/user.routes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { errorBody } from './utils/httpError.js';
import externalSyncRoutes from './routes/externalSync.routes.js';

const app = express();

app.use(
  cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' })); // un lot de sincronizare depășește limita implicită de 100kb

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/templates', templateRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/inspections', inspectionRoutes);
app.use('/api/external', externalSyncRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/users', userRoutes);

app.use((req, res) => {
  res.status(404).json(errorBody('not_found', 'Ruta nu a fost găsită.'));
});

app.use(errorHandler);

export default app;