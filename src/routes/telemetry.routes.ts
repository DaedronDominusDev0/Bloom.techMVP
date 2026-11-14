import { Router } from 'express';
import { TelemetryController } from '../controllers/telemetry.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const telemetryRoutes = Router();
const controller = new TelemetryController();

// 1. Rota de ingestão IoT (aberta, autenticada internamente pela x-station-key da estação)
telemetryRoutes.post('/ingest', (req, res) => controller.ingest(req, res));

// 2. Rota de consulta do histórico / série temporal (protegida por JWT do produtor/técnico)
telemetryRoutes.get('/station/:stationId', authMiddleware, (req, res) => controller.listByStation(req, res));

export { telemetryRoutes };
