import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

interface TokenPayload {
  sub: string;
  email: string;
}

export function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    console.warn(`[AuthMiddleware] Acesso negado: cabeçalho Authorization ausente na rota [${req.method}] ${req.originalUrl}`);
    res.status(401).json({ mensagem: "Token de autenticação não fornecido" });
    return;
  }

  const [, token] = authHeader.split(' ');

  try {
    const secret = process.env.JWT_SECRET || 'fallback_secret';
    const decoded = jwt.verify(token, secret) as TokenPayload;

    (req as any).usuarioId = decoded.sub;
    (req as any).user = { id: decoded.sub, email: decoded.email };

    return next();
  } catch (err: any) {
    console.warn(`[AuthMiddleware] Falha na validação do token JWT na rota [${req.method}] ${req.originalUrl}:`, err.message);
    res.status(401).json({ mensagem: "Token inválido ou expirado" });
    return;
  }
}