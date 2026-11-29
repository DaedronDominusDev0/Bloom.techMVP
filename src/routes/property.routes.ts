import { Router } from 'express';
import { PropertyController } from '../controllers/property.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const propertyRoutes = Router();
const controller = new PropertyController();

// Exige token de login para todas as rotas abaixo
propertyRoutes.use(authMiddleware);

// Rotas de coleção
propertyRoutes.post('/', (req, res) => controller.create(req, res));
propertyRoutes.get('/', (req, res) => controller.list(req, res));

// Rotas individuais por ID
propertyRoutes.get('/:id', (req, res) => controller.getById(req, res));
// Rota da Janela Operacional Agroclimática
propertyRoutes.get('/:id/operational-windows', (req, res) => controller.getOperationalWindows(req, res));
// Rota do Relatório Agroclimático Diário Consolidado
propertyRoutes.get('/:id/daily-report', (req, res) => controller.getDailyReport(req, res));
propertyRoutes.post('/:id/send-daily-report-email', (req, res) => controller.sendDailyReportEmail(req, res));
propertyRoutes.post('/:id/daily-report/email', (req, res) => controller.sendDailyReportEmail(req, res));
propertyRoutes.patch('/:id', (req, res) => controller.update(req, res));
propertyRoutes.put('/:id', (req, res) => controller.update(req, res)); // aceita tanto PATCH quanto PUT
propertyRoutes.delete('/:id', (req, res) => controller.delete(req, res));

export { propertyRoutes };