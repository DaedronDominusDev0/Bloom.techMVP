import { Router } from 'express';
import { CropController } from '../controllers/crop.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const cropRoutes = Router();
const controller = new CropController();

// Exige token de autenticação para todos os endpoints de culturas
cropRoutes.use(authMiddleware);

// 1. Cadastrar cultura vinculada a uma propriedade: POST /v1/crops/propriedade/:propertyId
cropRoutes.post('/propriedade/:propertyId', (req, res) => controller.create(req, res));

// 2. Listar todas as culturas de uma propriedade: GET /v1/crops/propriedade/:propertyId
cropRoutes.get('/propriedade/:propertyId', (req, res) => controller.listByProperty(req, res));

// 3. Buscar uma cultura específica: GET /v1/crops/:id
cropRoutes.get('/:id', (req, res) => controller.getById(req, res));

// 3.1 Relatório fenológico e previsão GDA: GET /v1/crops/:id/phenology
cropRoutes.get('/:id/phenology', (req, res) => controller.getPhenology(req, res));

// 4. Atualizar cultura: PATCH /v1/crops/:id ou PUT /v1/crops/:id
cropRoutes.patch('/:id', (req, res) => controller.update(req, res));
cropRoutes.put('/:id', (req, res) => controller.update(req, res));

// 5. Deletar cultura: DELETE /v1/crops/:id
cropRoutes.delete('/:id', (req, res) => controller.delete(req, res));

export { cropRoutes };