import { prisma } from '../config/prisma.js';

export class PropertyService {
  async create(usuarioId: string, dados: { nome: string; latitude: number; longitude: number; areaHectares: number; cidade: string; estado: string }) {
    return await prisma.propriedadeRural.create({
      data: {
        ...dados,
        usuarioId
      }
    });
  }

  async listByUser(usuarioId: string) {
    return await prisma.propriedadeRural.findMany({
      where: { usuarioId },
      include: { culturas: true }
    });
  }
}