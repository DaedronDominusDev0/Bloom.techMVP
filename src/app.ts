import express from 'express';
import cors from 'cors';
import { authRoutes } from './routes/auth.routes.js';
import { propertyRoutes } from './routes/property.routes.js';
import { cropRoutes } from './routes/crop.routes.js';
import { fieldRoutes } from './routes/field.routes.js';
import { stationRoutes } from './routes/station.routes.js';
import { telemetryRoutes } from './routes/telemetry.routes.js';

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static('public'));
app.use('/v1/fields', fieldRoutes);

// Middleware de log para rastreamento de requisições HTTP
app.use((req, res, next) => {
  const inicio = Date.now();
  res.on('finish', () => {
    const duracao = Date.now() - inicio;
    console.log(`[HTTP] ${req.method} ${req.originalUrl} - Status: ${res.statusCode} (${duracao}ms)`);
  });
  next();
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ClimaSafra API Online', timestamp: new Date() });
});

app.use('/v1/auth', authRoutes);
app.use('/v1/properties', propertyRoutes);
app.use('/v1/crops', cropRoutes);
app.use('/v1/stations', stationRoutes);
app.use('/v1/telemetry', telemetryRoutes);

// Middleware global de tratamento e log de erros não capturados
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(`[Erro Não Tratado] [${req.method}] ${req.originalUrl}:`, err);
  res.status(500).json({ erro: 'Erro interno no servidor', detalhe: err.message });
});

export default app;