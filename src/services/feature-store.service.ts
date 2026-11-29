import { prisma } from '../config/prisma.js';

export interface TelemetryRecordInput {
  coletadoEm: Date | string;
  temperaturaAr: number;
  umidadeRelativa: number;
  pressaoAtmosferica?: number | null;
  velocidadeVento: number;
  rajadaVento?: number | null;
  direcaoVento?: number | null;
  precipitacaoMm: number;
  radiacaoSolar?: number | null;
  temperaturaSolo?: number | null;
  umidadeSoloVwc?: number | null;
  deltaT?: number | null;
  deficitPressaoVaporVpd?: number | null;
  pontoOrvalho?: number | null;
}

export interface SnapshotRecordInput {
  previsaoPara: Date | string;
  fontePrevisao: string;
  temperaturaPrevista: number;
  umidadePrevista: number;
  precipitacaoPrevistaMm: number;
  velocidadeVentoPrevista: number;
  radiacaoSolarPrevista?: number | null;
}

export interface MetricStats {
  mae: number | null;
  rmse: number | null;
  bias: number | null;
  amostras: number;
}

export interface PairedFeatureRow {
  horaUtc: string;
  quantidadeLeituras: number;
  observado: {
    temperaturaAr: number;
    umidadeRelativa: number;
    pressaoAtmosferica: number | null;
    velocidadeVento: number;
    rajadaVentoMax: number | null;
    precipitacaoMm: number;
    radiacaoSolar: number | null;
    temperaturaSolo: number | null;
    umidadeSoloVwc: number | null;
    deltaT: number | null;
    vpdKpa: number | null;
    pontoOrvalho: number | null;
  };
  features: {
    ventoU: number;
    ventoV: number;
    hourSin: number;
    hourCos: number;
    doySin: number;
    doyCos: number;
    dpDt1h: number | null;
    dpDt3h: number | null;
    chuvaAcumulada1h: number;
    chuvaAcumulada6h: number;
    chuvaAcumulada24h: number;
    gradienteSoloAr: number | null;
    lags: {
      tMenos1h: {
        temperaturaAr: number;
        umidadeRelativa: number;
        pressaoAtmosferica: number | null;
        velocidadeVento: number;
      } | null;
      tMenos3h: {
        temperaturaAr: number;
        umidadeRelativa: number;
        pressaoAtmosferica: number | null;
        velocidadeVento: number;
      } | null;
      tMenos6h: {
        temperaturaAr: number;
        umidadeRelativa: number;
        pressaoAtmosferica: number | null;
        velocidadeVento: number;
      } | null;
    };
  };
  previsaoMacro: {
    fontePrevisao: string;
    temperaturaPrevista: number;
    umidadePrevista: number;
    precipitacaoPrevistaMm: number;
    velocidadeVentoPrevista: number;
    radiacaoSolarPrevista: number | null;
  } | null;
  errosResiduais: {
    temperatura: number;
    umidade: number;
    precipitacao: number;
    vento: number;
  } | null;
}

export interface PairedDatasetResult {
  totalHorasObservadas: number;
  totalHorasPareadas: number;
  metricasAcuracia: {
    temperatura: MetricStats;
    umidade: MetricStats;
    precipitacao: MetricStats;
    vento: MetricStats;
  };
  registros: PairedFeatureRow[];
}

interface HourlyAggregatedBucket {
  horaUtc: string;
  timestampMs: number;
  quantidadeLeituras: number;
  temperaturaAr: number;
  umidadeRelativa: number;
  pressaoAtmosferica: number | null;
  velocidadeVento: number;
  rajadaVentoMax: number | null;
  ventoU: number;
  ventoV: number;
  precipitacaoMm: number;
  radiacaoSolar: number | null;
  temperaturaSolo: number | null;
  umidadeSoloVwc: number | null;
  deltaT: number | null;
  vpdKpa: number | null;
  pontoOrvalho: number | null;
}

const HOUR_MS = 60 * 60 * 1000;

function round(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(val * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function average(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function nullableAverage(values: Array<number | null | undefined>, decimals: number): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  if (valid.length === 0) return null;
  return round(average(valid), decimals);
}

function toUtcHourKey(dateInput: Date | string): { key: string; hourTimestampMs: number } {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const floored = new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      date.getUTCHours(),
      0,
      0,
      0
    )
  );
  return {
    key: floored.toISOString(),
    hourTimestampMs: floored.getTime(),
  };
}

function computeMetricStats(errors: number[]): MetricStats {
  if (errors.length === 0) {
    return { mae: null, rmse: null, bias: null, amostras: 0 };
  }
  const n = errors.length;
  const bias = errors.reduce((acc, e) => acc + e, 0) / n;
  const mae = errors.reduce((acc, e) => acc + Math.abs(e), 0) / n;
  const rmse = Math.sqrt(errors.reduce((acc, e) => acc + e * e, 0) / n);
  return {
    mae: round(mae, 3),
    rmse: round(rmse, 3),
    bias: round(bias, 3),
    amostras: n,
  };
}

export class FeatureStoreService {
  /**
   * Decompõe velocidade (km/h) e direção azimutal (°) nos vetores cartesianos (u, v),
   * evitando descontinuidade matemática em 0° / 360°.
   */
  decomposeWindVector(speedKmh: number, directionDeg?: number | null): { u: number; v: number } {
    if (
      directionDeg === null ||
      directionDeg === undefined ||
      Number.isNaN(directionDeg) ||
      Number.isNaN(speedKmh)
    ) {
      return { u: 0, v: 0 };
    }
    const rad = directionDeg * (Math.PI / 180);
    const u = -speedKmh * Math.sin(rad);
    const v = -speedKmh * Math.cos(rad);
    return {
      u: round(u, 3),
      v: round(v, 3),
    };
  }

  /**
   * Codificação trigonométrica cíclica para hora do dia (UTC) e dia do ano (DOY).
   */
  encodeCyclicalTime(date: Date): {
    hourSin: number;
    hourCos: number;
    doySin: number;
    doyCos: number;
  } {
    const hour = date.getUTCHours();
    const startOfYearMs = Date.UTC(date.getUTCFullYear(), 0, 0);
    const currentDayMs = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const doy = Math.floor((currentDayMs - startOfYearMs) / (24 * HOUR_MS));

    return {
      hourSin: round(Math.sin((2 * Math.PI * hour) / 24), 4),
      hourCos: round(Math.cos((2 * Math.PI * hour) / 24), 4),
      doySin: round(Math.sin((2 * Math.PI * doy) / 365.25), 4),
      doyCos: round(Math.cos((2 * Math.PI * doy) / 365.25), 4),
    };
  }

  /**
   * Função pura que agrega leituras sub-horárias (ex: 15 min) em base horária,
   * calcula features temporais (lags, dP/dt, acumulados, vetores u/v) e pareia
   * com snapshots de previsão macro para análise de erro e treinamento MOS.
   */
  buildPairedDatasetFromRecords(
    leituras: TelemetryRecordInput[],
    snapshots: SnapshotRecordInput[]
  ): PairedDatasetResult {
    // 1. Agrupar leituras por hora UTC
    const grouped = new Map<string, { timestampMs: number; items: TelemetryRecordInput[] }>();

    for (const leitura of leituras) {
      const { key, hourTimestampMs } = toUtcHourKey(leitura.coletadoEm);
      let entry = grouped.get(key);
      if (!entry) {
        entry = { timestampMs: hourTimestampMs, items: [] };
        grouped.set(key, entry);
      }
      entry.items.push(leitura);
    }

    // 2. Calcular agregações horárias
    const bucketMap = new Map<string, HourlyAggregatedBucket>();
    const buckets: HourlyAggregatedBucket[] = [];

    for (const [horaUtc, { timestampMs, items }] of grouped.entries()) {
      const windVectors = items.map((r) =>
        this.decomposeWindVector(r.velocidadeVento, r.direcaoVento)
      );
      const rajadas = items
        .map((r) => r.rajadaVento)
        .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));

      const bucket: HourlyAggregatedBucket = {
        horaUtc,
        timestampMs,
        quantidadeLeituras: items.length,
        temperaturaAr: round(average(items.map((r) => r.temperaturaAr)), 2),
        umidadeRelativa: round(average(items.map((r) => r.umidadeRelativa)), 2),
        pressaoAtmosferica: nullableAverage(items.map((r) => r.pressaoAtmosferica), 2),
        velocidadeVento: round(average(items.map((r) => r.velocidadeVento)), 2),
        rajadaVentoMax: rajadas.length > 0 ? round(Math.max(...rajadas), 2) : null,
        ventoU: round(average(windVectors.map((w) => w.u)), 3),
        ventoV: round(average(windVectors.map((w) => w.v)), 3),
        precipitacaoMm: round(
          items.reduce((acc, r) => acc + (r.precipitacaoMm || 0), 0),
          2
        ),
        radiacaoSolar: nullableAverage(items.map((r) => r.radiacaoSolar), 2),
        temperaturaSolo: nullableAverage(items.map((r) => r.temperaturaSolo), 2),
        umidadeSoloVwc: nullableAverage(items.map((r) => r.umidadeSoloVwc), 2),
        deltaT: nullableAverage(items.map((r) => r.deltaT), 2),
        vpdKpa: nullableAverage(items.map((r) => r.deficitPressaoVaporVpd), 3),
        pontoOrvalho: nullableAverage(items.map((r) => r.pontoOrvalho), 2),
      };

      bucketMap.set(horaUtc, bucket);
      buckets.push(bucket);
    }

    // Ordenação cronológica crescente
    buckets.sort((a, b) => a.timestampMs - b.timestampMs);

    // 3. Indexar snapshots por hora UTC
    const snapshotMap = new Map<string, SnapshotRecordInput>();
    for (const snap of snapshots) {
      const { key } = toUtcHourKey(snap.previsaoPara);
      if (!snapshotMap.has(key)) {
        snapshotMap.set(key, snap);
      }
    }

    // 4. Construir vetor de features e erros residuais por hora
    const tempErrors: number[] = [];
    const humErrors: number[] = [];
    const rainErrors: number[] = [];
    const windErrors: number[] = [];
    let pairedCount = 0;

    const getLagBucket = (baseMs: number, lagHours: number): HourlyAggregatedBucket | undefined => {
      const targetKey = new Date(baseMs - lagHours * HOUR_MS).toISOString();
      return bucketMap.get(targetKey);
    };

    const sumRainWindow = (baseMs: number, windowHours: number): number => {
      let total = 0;
      for (let h = 0; h < windowHours; h++) {
        const key = new Date(baseMs - h * HOUR_MS).toISOString();
        const b = bucketMap.get(key);
        if (b) {
          total += b.precipitacaoMm;
        }
      }
      return round(total, 2);
    };

    const formatLagSummary = (b?: HourlyAggregatedBucket) =>
      b
        ? {
            temperaturaAr: b.temperaturaAr,
            umidadeRelativa: b.umidadeRelativa,
            pressaoAtmosferica: b.pressaoAtmosferica,
            velocidadeVento: b.velocidadeVento,
          }
        : null;

    const registros: PairedFeatureRow[] = buckets.map((bucket) => {
      const lag1 = getLagBucket(bucket.timestampMs, 1);
      const lag3 = getLagBucket(bucket.timestampMs, 3);
      const lag6 = getLagBucket(bucket.timestampMs, 6);

      const dpDt1h =
        bucket.pressaoAtmosferica !== null && lag1 && lag1.pressaoAtmosferica !== null
          ? round(bucket.pressaoAtmosferica - lag1.pressaoAtmosferica, 2)
          : null;

      const dpDt3h =
        bucket.pressaoAtmosferica !== null && lag3 && lag3.pressaoAtmosferica !== null
          ? round(bucket.pressaoAtmosferica - lag3.pressaoAtmosferica, 2)
          : null;

      const cyclical = this.encodeCyclicalTime(new Date(bucket.timestampMs));
      const snap = snapshotMap.get(bucket.horaUtc) || null;

      let errosResiduais: PairedFeatureRow['errosResiduais'] = null;
      if (snap) {
        pairedCount += 1;
        const errTemp = round(bucket.temperaturaAr - snap.temperaturaPrevista, 3);
        const errHum = round(bucket.umidadeRelativa - snap.umidadePrevista, 3);
        const errRain = round(bucket.precipitacaoMm - snap.precipitacaoPrevistaMm, 3);
        const errWind = round(bucket.velocidadeVento - snap.velocidadeVentoPrevista, 3);

        tempErrors.push(errTemp);
        humErrors.push(errHum);
        rainErrors.push(errRain);
        windErrors.push(errWind);

        errosResiduais = {
          temperatura: errTemp,
          umidade: errHum,
          precipitacao: errRain,
          vento: errWind,
        };
      }

      return {
        horaUtc: bucket.horaUtc,
        quantidadeLeituras: bucket.quantidadeLeituras,
        observado: {
          temperaturaAr: bucket.temperaturaAr,
          umidadeRelativa: bucket.umidadeRelativa,
          pressaoAtmosferica: bucket.pressaoAtmosferica,
          velocidadeVento: bucket.velocidadeVento,
          rajadaVentoMax: bucket.rajadaVentoMax,
          precipitacaoMm: bucket.precipitacaoMm,
          radiacaoSolar: bucket.radiacaoSolar,
          temperaturaSolo: bucket.temperaturaSolo,
          umidadeSoloVwc: bucket.umidadeSoloVwc,
          deltaT: bucket.deltaT,
          vpdKpa: bucket.vpdKpa,
          pontoOrvalho: bucket.pontoOrvalho,
        },
        features: {
          ventoU: bucket.ventoU,
          ventoV: bucket.ventoV,
          ...cyclical,
          dpDt1h,
          dpDt3h,
          chuvaAcumulada1h: bucket.precipitacaoMm,
          chuvaAcumulada6h: sumRainWindow(bucket.timestampMs, 6),
          chuvaAcumulada24h: sumRainWindow(bucket.timestampMs, 24),
          gradienteSoloAr:
            bucket.temperaturaSolo !== null
              ? round(bucket.temperaturaSolo - bucket.temperaturaAr, 2)
              : null,
          lags: {
            tMenos1h: formatLagSummary(lag1),
            tMenos3h: formatLagSummary(lag3),
            tMenos6h: formatLagSummary(lag6),
          },
        },
        previsaoMacro: snap
          ? {
              fontePrevisao: snap.fontePrevisao,
              temperaturaPrevista: snap.temperaturaPrevista,
              umidadePrevista: snap.umidadePrevista,
              precipitacaoPrevistaMm: snap.precipitacaoPrevistaMm,
              velocidadeVentoPrevista: snap.velocidadeVentoPrevista,
              radiacaoSolarPrevista: snap.radiacaoSolarPrevista ?? null,
            }
          : null,
        errosResiduais,
      };
    });

    return {
      totalHorasObservadas: buckets.length,
      totalHorasPareadas: pairedCount,
      metricasAcuracia: {
        temperatura: computeMetricStats(tempErrors),
        umidade: computeMetricStats(humErrors),
        precipitacao: computeMetricStats(rainErrors),
        vento: computeMetricStats(windErrors),
      },
      registros,
    };
  }

  /**
   * Consulta leituras e snapshots de uma estação pertencente ao usuário
   * e gera o dataset pareado com métricas de acurácia para o período solicitado.
   */
  async getStationDataset(estacaoId: string, usuarioId: string, horas: number = 168) {
    const estacao = await prisma.estacaoMeteorologica.findFirst({
      where: {
        id: estacaoId,
        propriedade: { usuarioId },
      },
      select: {
        id: true,
        identificador: true,
        nome: true,
        latitude: true,
        longitude: true,
        altitude: true,
        propriedadeId: true,
      },
    });

    if (!estacao) {
      throw new Error('ESTACAO_NAO_ENCONTRADA');
    }

    const horasValidas = Math.min(Math.max(1, Math.floor(horas)), 24 * 60); // até 60 dias
    const janelaInicio = new Date(Date.now() - (horasValidas + 24) * HOUR_MS);

    const [leituras, snapshots] = await Promise.all([
      prisma.leituraMeteorologica.findMany({
        where: {
          estacaoId: estacao.id,
          coletadoEm: { gte: janelaInicio },
        },
        orderBy: { coletadoEm: 'asc' },
      }),
      prisma.snapshotPrevisaoMacro.findMany({
        where: {
          estacaoId: estacao.id,
          previsaoPara: { gte: janelaInicio },
        },
        orderBy: { previsaoPara: 'asc' },
      }),
    ]);

    const dataset = this.buildPairedDatasetFromRecords(leituras, snapshots);

    return {
      estacao,
      periodoHoras: horasValidas,
      ...dataset,
    };
  }
}
