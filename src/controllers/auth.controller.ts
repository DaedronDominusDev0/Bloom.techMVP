import { Request, Response } from 'express';
import { AuthService } from '../services/auth.service.js';
import { RegisterSchema, LoginSchema } from '../schemas/auth.schema.js';

const authService = new AuthService();

export class AuthController {
  async register(req: Request, res: Response): Promise<void> {
    try {
      const parsedBody = RegisterSchema.parse(req.body);
      const usuario = await authService.register(parsedBody);
      res.status(201).json(usuario);
    } catch (err: any) {
      res.status(400).json({ erro: err.message });
    }
  }

  async login(req: Request, res: Response): Promise<void> {
    try {
      const parsedBody = LoginSchema.parse(req.body);
      const resultado = await authService.login(parsedBody);
      res.status(200).json(resultado);
    } catch (err: any) {
      res.status(401).json({ erro: err.message });
    }
  }
}