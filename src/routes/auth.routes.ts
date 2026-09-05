import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller.js';

export const authRoutes = Router();
const controller = new AuthController();

authRoutes.post('/register', (req, res) => controller.register(req, res));
authRoutes.post('/login', (req, res) => controller.login(req, res));