import { Router } from 'express';
import { PropertyController } from '../controllers/property.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

export const propertyRoutes = Router();
const controller = new PropertyController();

propertyRoutes.use(authMiddleware);

propertyRoutes.post('/', (req, res) => controller.create(req, res));
propertyRoutes.get('/', (req, res) => controller.list(req, res));                                                                                                           