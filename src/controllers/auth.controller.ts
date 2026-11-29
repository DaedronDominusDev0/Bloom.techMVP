import { Request, Response } from 'express';
import { AuthService } from '../services/auth.service.js';
import { RegisterSchema, LoginSchema } from '../schemas/auth.schema.js';

const authService = new AuthService();

export class AuthController {
  async register(req: Request, res: Response): Promise<void> {
    console.log('[AuthController.register] Nova tentativa de cadastro:', { email: req.body?.email, nome: req.body?.nome });
    try {
      const parsedBody = RegisterSchema.parse(req.body);
      const usuario = await authService.register(parsedBody);
      console.log('[AuthController.register] Usuário cadastrado com sucesso:', { id: usuario.id, email: usuario.email });
      res.status(201).json(usuario);
    } catch (err: any) {
      console.error('[AuthController.register] Erro ao cadastrar usuário:', err.message || err);
      res.status(400).json({ erro: err.message });
    }
  }

  async login(req: Request, res: Response): Promise<void> {
    console.log('[AuthController.login] Tentativa de login:', { email: req.body?.email });
    try {
      const parsedBody = LoginSchema.parse(req.body);
      const resultado = await authService.login(parsedBody);
      console.log('[AuthController.login] Login efetuado com sucesso:', { id: resultado.usuario.id, email: resultado.usuario.email });
      res.status(200).json(resultado);
    } catch (err: any) {
      console.warn('[AuthController.login] Falha no login para o e-mail:', req.body?.email, '-', err.message || err);
      res.status(401).json({ erro: err.message });
    }
  }
}