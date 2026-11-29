import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma.js';

export class AuthService {
  async register(dados: { nome: string; email: string; senha: string; telefone?: string; tipo: string }) {
    const usuarioExistente = await prisma.usuario.findUnique({
      where: { email: dados.email }
    });

    if (usuarioExistente) {
      throw new Error("E-mail já cadastrado");
    }

    const senhaHash = await bcrypt.hash(dados.senha, 10);

    const novoUsuario = await prisma.usuario.create({
      data: {
        nome: dados.nome,
        email: dados.email,
        senhaHash,
        telefone: dados.telefone,
        tipo: dados.tipo
      },
      select: {
        id: true,
        nome: true,
        email: true,
        tipo: true,
        criadoEm: true
      }
    });

    return novoUsuario;
  }

  async login(credenciais: { email: string; senha: string }) {
    const usuario = await prisma.usuario.findUnique({
      where: { email: credenciais.email }
    });

    if (!usuario) {
      throw new Error("Credenciais inválidas");
    }

    const senhaCorreta = await bcrypt.compare(credenciais.senha, usuario.senhaHash);

    if (!senhaCorreta) {
      throw new Error("Credenciais inválidas");
    }

    const secret = process.env.JWT_SECRET || 'fallback_secret';
    const token = jwt.sign({ sub: usuario.id, email: usuario.email }, secret, { expiresIn: '7d' });

    return {
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        tipo: usuario.tipo
      },
      token
    };
  }
}