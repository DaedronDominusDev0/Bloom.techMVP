import { Router } from 'express';
import { FieldController } from '../controllers/field.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const fieldRoutes = Router();
const controller = new FieldController();

fieldRoutes.use(authMiddleware);

// Rotas vinculadas à propriedade
fieldRoutes.post('/propriedade/:propertyId', (req, res) => controller.create(req, res));
fieldRoutes.get('/propriedade/:propertyId', (req, res) => controller.listByProperty(req, res));

// Rotas individuais por ID do talhão
fieldRoutes.get('/:id', (req, res) => controller.getById(req, res));
fieldRoutes.get('/:id/water-balance', (req, res) => controller.getWaterBalance(req, res));
fieldRoutes.patch('/:id', (req, res) => controller.update(req, res));
fieldRoutes.delete('/:id', (req, res) => controller.delete(req, res));

export { fieldRoutes };