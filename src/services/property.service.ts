import { prisma } from '../config/prisma.js';
import { CreatePropertyInput, UpdatePropertyInput } from '../schemas/property.schema.js';

export class PropertyService {
  // 1. Criar propriedade vinculada ao usuário logado
  async create(data: CreatePropertyInput, usuarioId: string) {
    return await prisma.propriedadeRural.create({
      data: {
        ...data,
        usuarioId,
      },
    });
  }

  // 2. Listar todas as propriedades do usuário logado
  async findAllByUser(usuarioId: string) {
    return await prisma.propriedadeRural.findMany({
      where: { usuarioId },
      include: {
        culturas: true,
        talhoes: { include: { culturas: true } },
      },
    });
  }

  // 3. Buscar uma fazenda garantindo que pertence ao usuário logado
  async findById(id: string, usuarioId: string) {
    const property = await prisma.propriedadeRural.findFirst({
      where: {
        id,
        usuarioId, // RN03: só encontra se o ID pertencer a esse usuário
      },
      include: {
        culturas: true,
        talhoes: { include: { culturas: true } },
      },
    });

    if (!property) {
      throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
    }

    return property;
  }

  // 4. Atualizar os dados da fazenda com verificação de posse
  async update(id: string, usuarioId: string, dados: UpdatePropertyInput) {
    // Garante que o registro existe e pertence ao usuário antes de alterar
    await this.findById(id, usuarioId);

    return await prisma.propriedadeRural.update({
      where: { id },
      data: dados,
    });
  }

  // 5. Remover a fazenda (e culturas em cascata) garantindo permissão
  async delete(id: string, usuarioId: string) {
    // Garante que o registro existe e pertence ao usuário antes de deletar
    await this.findById(id, usuarioId);

    await prisma.propriedadeRural.delete({
      where: { id },
    });

    return { message: 'Propriedade removida com sucesso' };
  }
}