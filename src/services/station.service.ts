import crypto from 'crypto';
import { prisma } from '../config/prisma.js';
import { CreateStationInput, UpdateStationInput } from '../schemas/station.schema.js';

export class StationService {
  /**
   * Gera um hash SHA-256 determinístico da chave para busca indexada O(1).
   */
  private hashApiKey(plainKey: string): string {
    return crypto.createHash('sha256').update(plainKey).digest('hex');
  }

  /**
   * 1. Provisionar nova estação meteorológica em uma propriedade
   */
  async create(usuarioId: string, dados: CreateStationInput) {
    // 1.1 Verificar propriedade
    const propriedade = await prisma.propriedadeRural.findFirst({
      where: { id: dados.propriedadeId, usuarioId },
    });
    if (!propriedade) {
      throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
    }

    // 1.2 Verificar talhão (se fornecido)
    if (dados.talhaoId) {
      const talhao = await prisma.talhao.findFirst({
        where: { id: dados.talhaoId, propriedadeId: dados.propriedadeId },
      });
      if (!talhao) {
        throw new Error('TALHAO_NAO_ENCONTRADO');
      }
    }

    // 1.3 Verificar se já existe estação com o mesmo identificador
    const existente = await prisma.estacaoMeteorologica.findUnique({
      where: { identificador: dados.identificador },
    });
    if (existente) {
      throw new Error('IDENTIFICADOR_JA_CADASTRADO');
    }

    // 1.4 Gerar chave de alta entropia (256 bits)
    const randomSecret = crypto.randomBytes(32).toString('hex');
    const plainApiKey = `csk_live_${dados.identificador}_${randomSecret}`;
    const apiKeyHash = this.hashApiKey(plainApiKey);

    const estacao = await prisma.estacaoMeteorologica.create({
      data: {
        identificador: dados.identificador,
        nome: dados.nome,
        modelo: dados.modelo,
        apiKeyHash,
        latitude: dados.latitude,
        longitude: dados.longitude,
        altitude: dados.altitude ?? null,
        propriedadeId: dados.propriedadeId,
        talhaoId: dados.talhaoId ?? null,
      },
      include: {
        talhao: {
          select: { id: true, nome: true },
        },
      },
    });

    return {
      estacao,
      apiKey: plainApiKey,
      aviso: 'Guarde esta chave com segurança no firmware do seu dispositivo. Ela não poderá ser visualizada novamente.',
    };
  }

  /**
   * 2. Listar estações de uma propriedade
   */
  async listByProperty(propriedadeId: string, usuarioId: string) {
    const propriedade = await prisma.propriedadeRural.findFirst({
      where: { id: propriedadeId, usuarioId },
    });
    if (!propriedade) {
      throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
    }

    return await prisma.estacaoMeteorologica.findMany({
      where: { propriedadeId },
      include: {
        talhao: {
          select: { id: true, nome: true },
        },
        _count: {
          select: { leituras: true },
        },
      },
      orderBy: { criadoEm: 'desc' },
    });
  }

  /**
   * 3. Buscar detalhes de uma estação com última leitura
   */
  async findById(id: string, usuarioId: string) {
    const estacao = await prisma.estacaoMeteorologica.findFirst({
      where: {
        id,
        propriedade: { usuarioId },
      },
      include: {
        propriedade: {
          select: { id: true, nome: true, cidade: true, estado: true },
        },
        talhao: {
          select: { id: true, nome: true, cadPadrao: true },
        },
        leituras: {
          take: 1,
          orderBy: { coletadoEm: 'desc' },
        },
      },
    });

    if (!estacao) {
      throw new Error('ESTACAO_NAO_ENCONTRADA');
    }

    return estacao;
  }

  /**
   * 4. Atualizar metadados ou status da estação
   */
  async update(id: string, usuarioId: string, dados: UpdateStationInput) {
    const estacao = await this.findById(id, usuarioId);

    if (dados.talhaoId) {
      const talhao = await prisma.talhao.findFirst({
        where: { id: dados.talhaoId, propriedadeId: estacao.propriedadeId },
      });
      if (!talhao) {
        throw new Error('TALHAO_NAO_ENCONTRADO');
      }
    }

    return await prisma.estacaoMeteorologica.update({
      where: { id },
      data: {
        nome: dados.nome,
        modelo: dados.modelo,
        talhaoId: dados.talhaoId,
        latitude: dados.latitude,
        longitude: dados.longitude,
        altitude: dados.altitude,
        ativo: dados.ativo,
      },
    });
  }

  /**
   * 5. Excluir estação meteorológica
   */
  async delete(id: string, usuarioId: string) {
    await this.findById(id, usuarioId);
    return await prisma.estacaoMeteorologica.delete({
      where: { id },
    });
  }

  /**
   * 6. Regenerar chave de API da estação
   */
  async regenerateApiKey(id: string, usuarioId: string) {
    const estacao = await this.findById(id, usuarioId);

    const randomSecret = crypto.randomBytes(32).toString('hex');
    const plainApiKey = `csk_live_${estacao.identificador}_${randomSecret}`;
    const apiKeyHash = this.hashApiKey(plainApiKey);

    await prisma.estacaoMeteorologica.update({
      where: { id },
      data: { apiKeyHash },
    });

    return {
      id: estacao.id,
      identificador: estacao.identificador,
      apiKey: plainApiKey,
      aviso: 'Nova chave gerada. Atualize o firmware do seu dispositivo com esta credencial.',
    };
  }

  /**
   * 7. Autenticar estação IoT pelo cabeçalho `x-station-key`
   */
  async authenticateByApiKey(plainKey: string) {
    if (!plainKey || !plainKey.startsWith('csk_live_')) {
      throw new Error('CHAVE_ESTACAO_INVALIDA');
    }

    const apiKeyHash = this.hashApiKey(plainKey);

    const estacao = await prisma.estacaoMeteorologica.findFirst({
      where: {
        apiKeyHash,
        ativo: true,
      },
    });

    if (!estacao) {
      throw new Error('ESTACAO_NAO_AUTORIZADA');
    }

    return estacao;
  }
}
