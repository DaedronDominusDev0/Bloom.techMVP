import { prisma } from '../config/prisma.js';
import { CreateCropInput, UpdateCropInput } from '../schemas/crop.schema.js';
import { HybridWeatherService } from './hybrid-weather.service.js';
import { PhenologyService, CROP_THERMAL_PROFILES } from './phenology.service.js';

export class CropService {
  // 1. Cadastrar cultura vinculada a uma propriedade do usuário
  async create(propriedadeId: string, usuarioId: string, dados: CreateCropInput) {
    // Valida se a propriedade existe e pertence ao usuário logado
    const propriedade = await prisma.propriedadeRural.findFirst({
      where: { id: propriedadeId, usuarioId },
    });

    if (!propriedade) {
      throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
    }

    if (dados.talhaoId) {
      const talhao = await prisma.talhao.findFirst({
        where: { id: dados.talhaoId, propriedadeId },
      });
      if (!talhao) {
        throw new Error('TALHAO_NAO_ENCONTRADO');
      }
    }

    return await prisma.culturaAgricola.create({
      data: {
        ...dados,
        propriedadeId,
      },
    });
  }

  // 2. Listar todas as culturas de uma propriedade específica
  async listByProperty(propriedadeId: string, usuarioId: string) {
    // Garante que o usuário é dono da fazenda antes de listar
    const propriedade = await prisma.propriedadeRural.findFirst({
      where: { id: propriedadeId, usuarioId },
    });

    if (!propriedade) {
      throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
    }

    return await prisma.culturaAgricola.findMany({
      where: { propriedadeId },
      include: { talhao: true },
      orderBy: { dataPlantio: 'desc' },
    });
  }

  // 3. Buscar uma cultura específica garantindo que pertence ao usuário
  async findById(id: string, usuarioId: string) {
    const crop = await prisma.culturaAgricola.findFirst({
      where: {
        id,
        propriedade: { usuarioId }, // Filtra através da relação da propriedade
      },
      include: { propriedade: true },
    });

    if (!crop) {
      throw new Error('CULTURA_NAO_ENCONTRADA');
    }

    return crop;
  }

  // 4. Atualizar estádio fenológico, produtividade ou plantio
  async update(id: string, usuarioId: string, dados: UpdateCropInput) {
    const crop = await this.findById(id, usuarioId);

    if (dados.talhaoId) {
      const talhao = await prisma.talhao.findFirst({
        where: { id: dados.talhaoId, propriedadeId: crop.propriedadeId },
      });
      if (!talhao) {
        throw new Error('TALHAO_NAO_ENCONTRADO');
      }
    }

    return await prisma.culturaAgricola.update({
      where: { id },
      data: dados,
    });
  }

  // 5. Remover o talhão/cultura
  async delete(id: string, usuarioId: string) {
    await this.findById(id, usuarioId);

    await prisma.culturaAgricola.delete({
      where: { id },
    });

    return { message: 'Cultura agrícola removida com sucesso' };
  }

  // 6. Relatório Fenológico detalhado com GDA e previsão de marcos
  async getPhenologyReport(cropId: string, usuarioId: string) {
    const crop = await this.findById(cropId, usuarioId);
    const hybridWeatherService = new HybridWeatherService();
    const phenologyService = new PhenologyService();

    // Busca clima híbrido (Ground Truth observado nos últimos 15 dias + previsão MOS para 7 dias)
    const weather = await hybridWeatherService.getForecastForProperty(
      crop.propriedadeId,
      15,
      crop.talhaoId
    );

    const perfil = CROP_THERMAL_PROFILES[crop.tipo.toUpperCase()] || CROP_THERMAL_PROFILES.SOJA;
    const tBase = perfil.temperaturaBase;

    let somaGda = 0;
    for (const day of weather.daily) {
      somaGda += phenologyService.calculateDailyGDA(day.temperatureMax, day.temperatureMin, tBase);
    }
    const gdaDiarioMedio = weather.daily.length > 0
      ? parseFloat((somaGda / weather.daily.length).toFixed(1))
      : 13.5;

    const hoje = new Date();
    const dataPlantio = new Date(crop.dataPlantio);
    const diffTime = Math.max(0, hoje.getTime() - dataPlantio.getTime());
    const diasAposPlantio = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    let gdaAcumulado = parseFloat((diasAposPlantio * gdaDiarioMedio).toFixed(1));

    const reqEstadio = perfil.estadios.find((e) => e.estadio.toUpperCase() === crop.estadioAtual.toUpperCase());
    if (reqEstadio && gdaAcumulado < reqEstadio.gdaNecessario) {
      gdaAcumulado = reqEstadio.gdaNecessario + 10;
    }

    const analise = phenologyService.estimateStageByGDA(crop.tipo, gdaAcumulado, gdaDiarioMedio);

    return {
      cultura: {
        id: crop.id,
        tipo: crop.tipo,
        estadioAtual: crop.estadioAtual,
        dataPlantio: crop.dataPlantio,
        produtividadeEsperada: crop.produtividadeEsperada,
        propriedadeNome: crop.propriedade.nome,
        propriedadeId: crop.propriedadeId,
        diasAposPlantio,
      },
      analise,
      calibracaoHibrida: weather.calibracao,
      previsaoGdaDiaria: weather.daily.map((d) => ({
        date: d.date,
        tempMax: d.temperatureMax,
        tempMin: d.temperatureMin,
        precipitacao: d.precipitationSum,
        eto: d.et0FaoEvapotranspiration,
        gdaDiario: phenologyService.calculateDailyGDA(d.temperatureMax, d.temperatureMin, tBase),
      })),
    };
  }
}