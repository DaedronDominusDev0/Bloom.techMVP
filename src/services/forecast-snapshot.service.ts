import cron, { ScheduledTask } from 'node-cron';
import { prisma } from '../config/prisma.js';
import { WeatherService } from './weather.service.js';

export interface SnapshotSyncSummary {
  estacaoId: string;
  identificador: string;
  snapshotsGravados: number;
  erro?: string;
}

export class ForecastSnapshotService {
  private weatherService: WeatherService;
  private cronTask: ScheduledTask | null = null;

  constructor() {
    this.weatherService = new WeatherService();
  }

  /**
   * Converte o timestamp horário retornado pelo Open-Meteo (ex: "2026-11-14T18:00")
   * considerando o fuso horário America/Sao_Paulo (-03:00) para um objeto Date em UTC.
   */
  private parseOpenMeteoTime(timeStr: string, timezone: string): Date {
    if (/Z$|[+-]\d{2}:\d{2}$/.test(timeStr)) {
      return new Date(timeStr);
    }
    const normalized = timeStr.length === 16 ? `${timeStr}:00` : timeStr;
    const offset = timezone === 'America/Sao_Paulo' ? '-03:00' : 'Z';
    return new Date(`${normalized}${offset}`);
  }

  /**
   * Sincroniza os snapshots futuros da previsão macro (Open-Meteo) para uma estação específica.
   * Apenas horários futuros (> agora) são gravados/atualizados, preservando o histórico passado
   * sem data leakage para treinamento de modelos MOS.
   */
  async syncStationSnapshots(estacaoId: string): Promise<SnapshotSyncSummary> {
    const estacao = await prisma.estacaoMeteorologica.findUnique({
      where: { id: estacaoId },
      select: {
        id: true,
        identificador: true,
        latitude: true,
        longitude: true,
        ativo: true,
      },
    });

    if (!estacao) {
      throw new Error('ESTACAO_NAO_ENCONTRADA');
    }

    const forecast = await this.weatherService.getForecast(
      estacao.latitude,
      estacao.longitude,
      0
    );

    const agora = new Date();
    const limiteFuturo = new Date(agora.getTime() + 168 * 60 * 60 * 1000);
    const geradoEm = new Date();

    const registrosFuturos = forecast.hourly
      .map((h) => ({
        record: h,
        previsaoPara: this.parseOpenMeteoTime(h.time, forecast.timezone),
      }))
      .filter(({ previsaoPara }) => previsaoPara > agora && previsaoPara <= limiteFuturo);

    await Promise.all(
      registrosFuturos.map(({ record, previsaoPara }) =>
        prisma.snapshotPrevisaoMacro.upsert({
          where: {
            estacaoId_previsaoPara_fontePrevisao: {
              estacaoId: estacao.id,
              previsaoPara,
              fontePrevisao: 'OPEN_METEO',
            },
          },
          update: {
            geradoEm,
            temperaturaPrevista: record.temperature2m,
            umidadePrevista: record.relativeHumidity2m,
            precipitacaoPrevistaMm: record.precipitation,
            velocidadeVentoPrevista: record.windSpeed10m,
            radiacaoSolarPrevista: record.shortwaveRadiation ?? null,
          },
          create: {
            estacaoId: estacao.id,
            previsaoPara,
            geradoEm,
            fontePrevisao: 'OPEN_METEO',
            temperaturaPrevista: record.temperature2m,
            umidadePrevista: record.relativeHumidity2m,
            precipitacaoPrevistaMm: record.precipitation,
            velocidadeVentoPrevista: record.windSpeed10m,
            radiacaoSolarPrevista: record.shortwaveRadiation ?? null,
          },
        })
      )
    );

    return {
      estacaoId: estacao.id,
      identificador: estacao.identificador,
      snapshotsGravados: registrosFuturos.length,
    };
  }

  /**
   * Sincroniza snapshots de todas as estações ativas (ou apenas do usuário informado).
   * Falhas individuais em uma estação não interrompem a sincronização das demais.
   */
  async syncAllActiveStations(usuarioId?: string) {
    const estacoes = await prisma.estacaoMeteorologica.findMany({
      where: {
        ativo: true,
        ...(usuarioId ? { propriedade: { usuarioId } } : {}),
      },
      select: { id: true, identificador: true },
    });

    const resultados: SnapshotSyncSummary[] = [];

    for (const estacao of estacoes) {
      try {
        const summary = await this.syncStationSnapshots(estacao.id);
        resultados.push(summary);
      } catch (err: any) {
        console.error(
          `[SnapshotJob] Falha ao sincronizar estação ${estacao.identificador}:`,
          err?.message || err
        );
        resultados.push({
          estacaoId: estacao.id,
          identificador: estacao.identificador,
          snapshotsGravados: 0,
          erro: err?.message || 'Erro desconhecido ao sincronizar snapshots',
        });
      }
    }

    return {
      executadoEm: new Date().toISOString(),
      totalEstacoesProcessadas: estacoes.length,
      resultados,
    };
  }

  /**
   * Inicia o job cron horário (minuto 0 de cada hora) para coleta pareada contínua.
   */
  startHourlySnapshotJob(): ScheduledTask {
    if (this.cronTask) {
      return this.cronTask;
    }

    this.cronTask = cron.schedule(
      '0 * * * *',
      async () => {
        try {
          const res = await this.syncAllActiveStations();
          console.log(
            `[SnapshotJob] Coleta pareada horária concluída: ${res.totalEstacoesProcessadas} estações processadas.`
          );
        } catch (err) {
          console.error('[SnapshotJob] Erro no job horário de snapshots:', err);
        }
      },
      {
        timezone: 'America/Sao_Paulo',
        name: 'climasafra-hourly-forecast-snapshots',
        noOverlap: true,
      }
    );

    console.log('🕒 Job horário de coleta pareada (Open-Meteo Snapshots) agendado [0 * * * *].');
    return this.cronTask;
  }
}
