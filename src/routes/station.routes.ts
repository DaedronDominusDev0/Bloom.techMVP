import { Router } from 'express';
import { StationController } from '../controllers/station.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const stationRoutes = Router();
const controller = new StationController();

// Todas as rotas de gerenciamento de estação exigem autenticação do produtor/técnico
stationRoutes.use(authMiddleware);

// Criação de estação
stationRoutes.post('/', (req, res) => controller.create(req, res));

// Listagem de estações de uma propriedade
stationRoutes.get('/property/:propertyId', (req, res) => controller.listByProperty(req, res));

// Consulta individual
stationRoutes.get('/:id', (req, res) => controller.findById(req, res));

// Atualização de metadados / status
stationRoutes.put('/:id', (req, res) => controller.update(req, res));
stationRoutes.patch('/:id', (req, res) => controller.update(req, res));

// Exclusão
stationRoutes.delete('/:id', (req, res) => controller.delete(req, res));

// Regeneração de chave
stationRoutes.post('/:id/regenerate-key', (req, res) => controller.regenerateApiKey(req, res));

export { stationRoutes };
