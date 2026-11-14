import { Router } from 'express';
import { TelemetryController } from '../controllers/telemetry.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const telemetryRoutes = Router();
const controller = new TelemetryController();

// 1. Rota de ingestão IoT (aberta, autenticada internamente pela x-station-key da estação)
telemetryRoutes.post('/ingest', (req, res) => controller.ingest(req, res));

// 2. Rota de consulta do histórico / série temporal (protegida por JWT do produtor/técnico)
telemetryRoutes.get('/station/:stationId', authMiddleware, (req, res) => controller.listByStation(req, res));

// 3. Sincronização manual de snapshots futuros do Open-Meteo (protegida por JWT)
telemetryRoutes.post('/snapshots/sync', authMiddleware, (req, res) => controller.syncSnapshots(req, res));

// 4. Consulta do dataset pareado (Feature Store + Métricas MAE/RMSE/Bias)
telemetryRoutes.get('/station/:stationId/dataset', authMiddleware, (req, res) => controller.getStationDataset(req, res));

// 5. Consulta da previsão meteorológica híbrida (MOS + Nowcasting + Ground Truth) da propriedade
telemetryRoutes.get('/property/:propertyId/forecast', authMiddleware, (req, res) => controller.getHybridForecast(req, res));

export { telemetryRoutes };
