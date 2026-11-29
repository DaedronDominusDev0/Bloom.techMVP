import { prisma } from '../config/prisma.js';
import { CreateFieldInput, UpdateFieldInput, CAD_PADRAO_TEXTURA } from '../schemas/field.schema.js';

export class FieldService {
    // 1. Criar talhão vinculado a uma propriedade do usuário logado
    async create(propertyId: string, usuarioId: string, dados: CreateFieldInput) {
        const propriedade = await prisma.propriedadeRural.findFirst({
            where: { id: propertyId, usuarioId },
        });

        if (!propriedade) {
            throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
        }

        // Se o usuário não definir a CAD explicitamente, usa o padrão agronômico da textura
        const cadCalculada = dados.cadPadrao ?? CAD_PADRAO_TEXTURA[dados.texturaSolo ?? 'MEDIO'];

        return await prisma.talhao.create({
            data: {
                ...dados,
                cadPadrao: cadCalculada,
                propriedadeId: propertyId,
            },
        });
    }

    // 2. Listar todos os talhões de uma propriedade
    async listByProperty(propertyId: string, usuarioId: string) {
        const propriedade = await prisma.propriedadeRural.findFirst({
            where: { id: propertyId, usuarioId },
        });

        if (!propriedade) {
            throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
        }

        return await prisma.talhao.findMany({
            where: { propriedadeId: propertyId },
            include: { culturas: true },
            orderBy: { nome: 'asc' },
        });
    }

    // 3. Buscar talhão por ID garantindo que a fazenda pertence ao usuário
    async findById(id: string, usuarioId: string) {
        const talhao = await prisma.talhao.findFirst({
            where: {
                id,
                propriedade: { usuarioId },
            },
            include: {
                culturas: true,
                propriedade: true,
            },
        });

        if (!talhao) {
            throw new Error('TALHAO_NAO_ENCONTRADO');
        }

        return talhao;
    }

    // 4. Atualizar dados do talhão
    async update(id: string, usuarioId: string, dados: UpdateFieldInput) {
        const talhaoExistente = await this.findById(id, usuarioId);

        let novaCad = dados.cadPadrao;
        if (!novaCad && dados.texturaSolo && dados.texturaSolo !== talhaoExistente.texturaSolo) {
            novaCad = CAD_PADRAO_TEXTURA[dados.texturaSolo];
        }

        return await prisma.talhao.update({
            where: { id },
            data: {
                ...dados,
                ...(novaCad ? { cadPadrao: novaCad } : {}),
            },
        });
    }

    // 5. Remover talhão
    async delete(id: string, usuarioId: string) {
        await this.findById(id, usuarioId);

        await prisma.talhao.delete({
            where: { id },
        });

        return { message: 'Talhão removido com sucesso' };
    }
}