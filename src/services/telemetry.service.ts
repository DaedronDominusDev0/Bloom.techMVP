import { prisma } from '../config/prisma.js';
import { StationService } from './station.service.js';
import { ThermodynamicsService } from './thermodynamics.service.js';
import { IngestTelemetryInput, QueryTelemetryInput } from '../schemas/telemetry.schema.js';

export class TelemetryService {
  private stationService: StationService;
  private thermodynamicsService: ThermodynamicsService;

  constructor() {
    this.stationService = new StationService();
    this.thermodynamicsService = new ThermodynamicsService();
  }

  /**
   * 1. Ingestão de telemetria recebida de mini-estações IoT em campo
   */
  async ingest(apiKey: string, payload: IngestTelemetryInput) {
    // 1.1 Autenticar dispositivo por sua chave única
    const estacao = await this.stationService.authenticateByApiKey(apiKey);

    // 1.2 Buscar a leitura anterior para cálculo de gradiente barométrico (ΔP)
    const ultimaLeitura = await prisma.leituraMeteorologica.findFirst({
      where: { estacaoId: estacao.id },
      orderBy: { coletadoEm: 'desc' },
      select: { pressaoAtmosferica: true, coletadoEm: true },
    });

    // 1.3 Processar cálculos micrometeorológicos e termodinâmicos
    const termo = this.thermodynamicsService.processTelemetry({
      temperaturaAr: payload.temperaturaAr,
      umidadeRelativa: payload.umidadeRelativa,
      velocidadeVento: payload.velocidadeVento,
      rajadaVento: payload.rajadaVento,
      precipitacaoMm: payload.precipitacaoMm,
      pressaoAnteriorHpa: ultimaLeitura?.pressaoAtmosferica,
      pressaoAtualHpa: payload.pressaoAtmosferica,
    });

    // 1.4 Calcular fração de Graus-Dia Acumulados (GDA) deste intervalo de 15min (base 10°C)
    // 96 intervalos de 15min equivalem a 24 horas (1 dia)
    const baseTemp = 10.0;
    const gdaFracao = Math.max(0, (payload.temperaturaAr - baseTemp) / 96.0);

    // 1.5 Determinar tipo de envio (promover para EVENTO_CRITICO se condições severas foram detectadas)
    let tipoEnvioFinal = payload.tipoEnvio || 'PERIODICO_15M';
    if (termo.criticalEvents.length > 0) {
      tipoEnvioFinal = 'EVENTO_CRITICO';
    }

    const timestampColeta = payload.coletadoEm ? new Date(payload.coletadoEm) : new Date();

    // 1.6 Persistir leitura na série temporal
    const novaLeitura = await prisma.leituraMeteorologica.create({
      data: {
        estacaoId: estacao.id,
        coletadoEm: timestampColeta,
        tipoEnvio: tipoEnvioFinal,
        temperaturaAr: payload.temperaturaAr,
        umidadeRelativa: payload.umidadeRelativa,
        pressaoAtmosferica: payload.pressaoAtmosferica,
        velocidadeVento: payload.velocidadeVento,
        rajadaVento: payload.rajadaVento,
        direcaoVento: payload.direcaoVento,
        precipitacaoMm: payload.precipitacaoMm,
        intensidadeChuvaMmH: payload.intensidadeChuvaMmH,
        radiacaoSolar: payload.radiacaoSolar,
        temperaturaSolo: payload.temperaturaSolo,
        umidadeSoloVwc: payload.umidadeSoloVwc,
        deltaT: termo.deltaT,
        deficitPressaoVaporVpd: termo.vpdKpa,
        pontoOrvalho: termo.dewPoint,
        sensacaoTermica: termo.apparentTemperature,
        gdaAcumuladoIntervalo: parseFloat(gdaFracao.toFixed(4)),
      },
    });

    // 1.7 Atualizar telemetria de saúde da estação
    await prisma.estacaoMeteorologica.update({
      where: { id: estacao.id },
      data: {
        bateriaVolts: payload.bateriaVolts,
        tensaoPainelSolar: payload.tensaoPainelSolar,
        nivelSinalRssi: payload.nivelSinalRssi,
        ultimoContato: new Date(),
      },
    });

    return {
      status: 'RECEBIDO_COM_SUCESSO',
      estacao: {
        id: estacao.id,
        identificador: estacao.identificador,
        nome: estacao.nome,
      },
      leituraId: novaLeitura.id,
      coletadoEm: novaLeitura.coletadoEm,
      tipoEnvio: tipoEnvioFinal,
      diagnosticoAgroclimatico: {
        deltaT: termo.deltaT,
        pulverizacao: {
          status: termo.sprayStatus,
          recomendacao: termo.sprayRecommendation,
        },
        estresseHidricoVpd: {
          vpdKpa: termo.vpdKpa,
          status: termo.vpdStatus,
          recomendacao: termo.vpdRecommendation,
        },
        pontoOrvalho: termo.dewPoint,
        sensacaoTermica: termo.apparentTemperature,
        eventosCriticos: termo.criticalEvents,
      },
    };
  }

  /**
   * 2. Consultar série temporal de leituras para gráficos e dashboards
   */
  async listTelemetry(estacaoId: string, usuarioId: string, query: QueryTelemetryInput) {
    // Validar se a estação pertence a uma propriedade do usuário autenticado
    const estacao = await prisma.estacaoMeteorologica.findFirst({
      where: {
        id: estacaoId,
        propriedade: { usuarioId },
      },
      include: {
        propriedade: { select: { id: true, nome: true } },
        talhao: { select: { id: true, nome: true } },
      },
    });

    if (!estacao) {
      throw new Error('ESTACAO_NAO_ENCONTRADA');
    }

    const where: any = { estacaoId };

    if (query.inicio || query.fim) {
      where.coletadoEm = {};
      if (query.inicio) where.coletadoEm.gte = query.inicio;
      if (query.fim) where.coletadoEm.lte = query.fim;
    }

    const leituras = await prisma.leituraMeteorologica.findMany({
      where,
      orderBy: { coletadoEm: 'desc' },
      take: query.limite || 96,
    });

    return {
      estacao: {
        id: estacao.id,
        identificador: estacao.identificador,
        nome: estacao.nome,
        propriedade: estacao.propriedade,
        talhao: estacao.talhao,
        ultimoContato: estacao.ultimoContato,
        bateriaVolts: estacao.bateriaVolts,
        nivelSinalRssi: estacao.nivelSinalRssi,
      },
      totalLeituras: leituras.length,
      leituras,
    };
  }
}
