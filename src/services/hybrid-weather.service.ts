import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '../config/prisma.js';
import {
  WeatherService,
  ProcessedWeatherData,
  HourlyWeatherRecord,
  DailyWeatherRecord,
} from './weather.service.js';
import { ThermodynamicsService } from './thermodynamics.service.js';
import {
  FeatureStoreService,
  TelemetryRecordInput,
  SnapshotRecordInput,
  PairedFeatureRow,
} from './feature-store.service.js';

export interface VariableHarmonicWeights {
  intercept: number;
  hourSinWeight: number;
  hourCosWeight: number;
}

export interface MosModelCoefficients {
  version: string;
  trainedAt: string;
  estacaoId?: string | null;
  amostrasTreinamento?: number;
  origemDataset?: string;
  temperatura: VariableHarmonicWeights;
  umidade: VariableHarmonicWeights;
  vento: VariableHarmonicWeights;
  precipitacao: {
    fatorEscalaUmido: number;
  };
}

export interface HybridCalibrationMeta {
  modo: 'HIBRIDO_MOS_NOWCAST' | 'NOWCAST_APENAS' | 'MOS_APENAS' | 'OPEN_METEO_PURO';
  estacaoId: string | null;
  nomeEstacao: string | null;
  amostrasPareadasMos: number;
  fatorConfiancaMos: number;
  viesMedioAplicado: {
    temperaturaC: number;
    umidadePct: number;
    ventoKmh: number;
  };
  nowcastingAtivo: boolean;
  dpDt1h: number | null;
  dpDt3h: number | null;
  alertaNowcasting: string | null;
  diasHistoricosObservados: number;
  origemModeloMos: 'ARTEFATO_EXTERNO' | 'CALIBRACAO_ONLINE' | 'NENHUM';
}

export interface HybridWeatherData extends ProcessedWeatherData {
  calibracao: HybridCalibrationMeta;
}

export interface ApplyHybridCalibrationOptions {
  estacaoId?: string | null;
  nomeEstacao?: string | null;
  leituras: TelemetryRecordInput[];
  snapshots: SnapshotRecordInput[];
  externalMosModel?: MosModelCoefficients | null;
  referenceNow?: Date;
}

export interface OnlineMosFitResult {
  sampleCount: number;
  confidence: number;
  coefficients: MosModelCoefficients;
}

const DEFAULT_TIMEZONE = 'America/Sao_Paulo';
const NOWCAST_MAX_AGE_MS = 90 * 60 * 1000;
const NOWCAST_FUTURE_TOLERANCE_MS = 15 * 60 * 1000;
const MIN_ONLINE_SAMPLES = 3;
const MIN_HARMONIC_SAMPLES = 6;
const SHRINKAGE_PRIOR_K = 12;
const HARMONIC_RIDGE_LAMBDA = 2.0;

const ZERO_WEIGHTS: VariableHarmonicWeights = {
  intercept: 0,
  hourSinWeight: 0,
  hourCosWeight: 0,
};

function round(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(val * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function createZeroMosCoefficients(): MosModelCoefficients {
  return {
    version: 'online-v1',
    trainedAt: new Date().toISOString(),
    temperatura: { ...ZERO_WEIGHTS },
    umidade: { ...ZERO_WEIGHTS },
    vento: { ...ZERO_WEIGHTS },
    precipitacao: { fatorEscalaUmido: 1 },
  };
}

function createPureOpenMeteoMeta(): HybridCalibrationMeta {
  return {
    modo: 'OPEN_METEO_PURO',
    estacaoId: null,
    nomeEstacao: null,
    amostrasPareadasMos: 0,
    fatorConfiancaMos: 0,
    viesMedioAplicado: {
      temperaturaC: 0,
      umidadePct: 0,
      ventoKmh: 0,
    },
    nowcastingAtivo: false,
    dpDt1h: null,
    dpDt3h: null,
    alertaNowcasting: null,
    diasHistoricosObservados: 0,
    origemModeloMos: 'NENHUM',
  };
}

/**
 * Ajusta pesos (intercepto + harmônicos diurnos sin/cos) por Ridge centrado
 * com shrinkage bayesiano e limite físico na magnitude das correções.
 */
function fitVariableHarmonicRidge(
  sins: number[],
  coss: number[],
  targets: number[],
  confidence: number,
  maxAbsBias: number
): VariableHarmonicWeights {
  const n = targets.length;
  if (n === 0 || confidence <= 0) {
    return { ...ZERO_WEIGHTS };
  }

  const meanY = targets.reduce((acc, v) => acc + v, 0) / n;

  if (n < MIN_HARMONIC_SAMPLES) {
    return {
      intercept: round(clamp(confidence * meanY, -maxAbsBias, maxAbsBias), 4),
      hourSinWeight: 0,
      hourCosWeight: 0,
    };
  }

  const meanSin = sins.reduce((acc, v) => acc + v, 0) / n;
  const meanCos = coss.reduce((acc, v) => acc + v, 0) / n;

  // Regressão 2x2 regularizada nos desvios centrados evita colinearidade e preserva o intercepto
  let s11 = HARMONIC_RIDGE_LAMBDA;
  let s12 = 0;
  let s22 = HARMONIC_RIDGE_LAMBDA;
  let b1 = 0;
  let b2 = 0;

  for (let i = 0; i < n; i++) {
    const z1 = sins[i] - meanSin;
    const z2 = coss[i] - meanCos;
    const r = targets[i] - meanY;
    s11 += z1 * z1;
    s12 += z1 * z2;
    s22 += z2 * z2;
    b1 += z1 * r;
    b2 += z2 * r;
  }

  const det = s11 * s22 - s12 * s12;
  let betaSin = 0;
  let betaCos = 0;
  if (Math.abs(det) > 1e-9) {
    betaSin = (b1 * s22 - b2 * s12) / det;
    betaCos = (s11 * b2 - s12 * b1) / det;
  }

  const rawIntercept = meanY - betaSin * meanSin - betaCos * meanCos;

  return {
    intercept: round(clamp(confidence * rawIntercept, -maxAbsBias, maxAbsBias), 4),
    hourSinWeight: round(clamp(confidence * betaSin, -maxAbsBias / 2, maxAbsBias / 2), 4),
    hourCosWeight: round(clamp(confidence * betaCos, -maxAbsBias / 2, maxAbsBias / 2), 4),
  };
}

function evaluateHarmonicCorrection(
  weights: VariableHarmonicWeights,
  hourSin: number,
  hourCos: number,
  maxAbs: number
): number {
  const raw =
    weights.intercept +
    weights.hourSinWeight * hourSin +
    weights.hourCosWeight * hourCos;
  return clamp(raw, -maxAbs, maxAbs);
}

export class HybridWeatherService {
  private weatherService: WeatherService;
  private thermodynamicsService: ThermodynamicsService;
  private featureStoreService: FeatureStoreService;

  constructor() {
    this.weatherService = new WeatherService();
    this.thermodynamicsService = new ThermodynamicsService();
    this.featureStoreService = new FeatureStoreService();
  }

  private parseForecastHourTime(timeStr: string, timezone: string): Date {
    if (/Z$|[+-]\d{2}:\d{2}$/.test(timeStr)) {
      return new Date(timeStr);
    }
    const normalized = timeStr.length === 16 ? `${timeStr}:00` : timeStr;
    const offset = timezone === DEFAULT_TIMEZONE ? '-03:00' : 'Z';
    return new Date(`${normalized}${offset}`);
  }

  private formatTimezoneKeys(date: Date, timezone: string): { dateKey: string; hourKey: string } {
    const safeTz = timezone || DEFAULT_TIMEZONE;
    let formatter: Intl.DateTimeFormat;
    try {
      formatter = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23',
        timeZone: safeTz,
      });
    } catch {
      formatter = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23',
        timeZone: DEFAULT_TIMEZONE,
      });
    }

    const parts = formatter.formatToParts(date);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const dateKey = `${values.year}-${values.month}-${values.day}`;
    const hourKey = `${dateKey}T${values.hour}:00`;
    return { dateKey, hourKey };
  }

  /**
   * Tenta carregar um artefato JSON treinado em Python (models/mos_<estacaoId>.json ou models/mos_model_v1.json).
   * Ignora artefatos sintéticos de demonstração para não contaminar propriedades reais.
   */
  loadExternalMosArtifact(estacaoId?: string | null): MosModelCoefficients | null {
    const modelsDir = path.resolve(process.cwd(), 'models');
    const candidates: string[] = [];

    if (estacaoId) {
      candidates.push(path.join(modelsDir, `mos_${estacaoId}.json`));
    }
    candidates.push(path.join(modelsDir, 'mos_model_v1.json'));

    for (const filePath of candidates) {
      if (!fs.existsSync(filePath)) {
        continue;
      }

      try {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as MosModelCoefficients;

        if (!parsed || !parsed.temperatura || !parsed.umidade || !parsed.vento || !parsed.precipitacao) {
          continue;
        }

        // Não aplica artefato puramente sintético em estações reais a menos que o estacaoId coincida explicitamente
        if (parsed.origemDataset === 'SYNTHETIC_DEMO' && parsed.estacaoId !== estacaoId) {
          continue;
        }

        return parsed;
      } catch {
        continue;
      }
    }

    return null;
  }

  /**
   * Ajusta online os coeficientes MOS comparando medições reais vs. snapshots macro pareados,
   * com regularização bayesiana α = n / (n + 12) e limites físicos de segurança.
   */
  fitOnlineMosModel(pairedRows: PairedFeatureRow[]): OnlineMosFitResult {
    const validRows = pairedRows.filter(
      (row) => row.errosResiduais !== null && row.previsaoMacro !== null
    );
    const sampleCount = validRows.length;

    if (sampleCount < MIN_ONLINE_SAMPLES) {
      return {
        sampleCount,
        confidence: 0,
        coefficients: createZeroMosCoefficients(),
      };
    }

    const confidence = round(Math.min(1, sampleCount / (sampleCount + SHRINKAGE_PRIOR_K)), 4);

    const sins = validRows.map((r) => r.features.hourSin);
    const coss = validRows.map((r) => r.features.hourCos);

    const tempWeights = fitVariableHarmonicRidge(
      sins,
      coss,
      validRows.map((r) => r.errosResiduais!.temperatura),
      confidence,
      6.0
    );
    const humWeights = fitVariableHarmonicRidge(
      sins,
      coss,
      validRows.map((r) => r.errosResiduais!.umidade),
      confidence,
      25.0
    );
    const windWeights = fitVariableHarmonicRidge(
      sins,
      coss,
      validRows.map((r) => r.errosResiduais!.vento),
      confidence,
      15.0
    );

    // Fator multiplicativo de chuva baseado em horas com previsão ou registro significativo de chuva
    let sumObsRain = 0;
    let sumMacroRain = 0;
    for (const row of validRows) {
      if (row.previsaoMacro!.precipitacaoPrevistaMm >= 0.1 || row.observado.precipitacaoMm >= 0.1) {
        sumObsRain += row.observado.precipitacaoMm;
        sumMacroRain += row.previsaoMacro!.precipitacaoPrevistaMm;
      }
    }

    let fatorEscalaUmido = 1.0;
    if (sumMacroRain > 0.5) {
      const rawRatio = (sumObsRain + 1) / (sumMacroRain + 1);
      fatorEscalaUmido = round(clamp(1 + confidence * (rawRatio - 1), 0.5, 2.0), 3);
    }

    return {
      sampleCount,
      confidence,
      coefficients: {
        version: 'online-v1',
        trainedAt: new Date().toISOString(),
        amostrasTreinamento: sampleCount,
        origemDataset: 'CALIBRACAO_ONLINE',
        temperatura: tempWeights,
        umidade: humWeights,
        vento: windWeights,
        precipitacao: { fatorEscalaUmido },
      },
    };
  }

  /**
   * Método puro que combina Open-Meteo com as três camadas locais:
   * 1) Histórico diário observado (Ground Truth em dias passados)
   * 2) MOS harmônico diurno (Médio prazo 1–14 dias)
   * 3) Nowcasting exponencial e detecção barométrica (Curto prazo 0–6h)
   */
  applyHybridCalibration(
    rawWeather: ProcessedWeatherData,
    options: ApplyHybridCalibrationOptions
  ): HybridWeatherData {
    const now = options.referenceNow ?? new Date();
    const timezone = rawWeather.timezone || DEFAULT_TIMEZONE;
    const { dateKey: todayKey, hourKey: currentHourKey } = this.formatTimezoneKeys(now, timezone);

    const hourly: HourlyWeatherRecord[] = rawWeather.hourly.map((h) => ({ ...h }));
    const daily: DailyWeatherRecord[] = rawWeather.daily.map((d) => ({ ...d }));

    const dataset = this.featureStoreService.buildPairedDatasetFromRecords(
      options.leituras,
      options.snapshots
    );
    const amostrasPareadasMos = dataset.totalHorasPareadas;

    // -------------------------------------------------------------------------
    // CAMADA 1: Escolha e ajuste do modelo MOS
    // -------------------------------------------------------------------------
    let mosModel: MosModelCoefficients | null = null;
    let fatorConfiancaMos = 0;
    let origemModeloMos: HybridCalibrationMeta['origemModeloMos'] = 'NENHUM';

    if (options.externalMosModel) {
      mosModel = options.externalMosModel;
      origemModeloMos = 'ARTEFATO_EXTERNO';
      const artifactSamples = options.externalMosModel.amostrasTreinamento ?? amostrasPareadasMos;
      fatorConfiancaMos =
        artifactSamples > 0
          ? round(Math.min(1, artifactSamples / (artifactSamples + SHRINKAGE_PRIOR_K)), 3)
          : 1.0;
    } else {
      const onlineFit = this.fitOnlineMosModel(dataset.registros);
      if (onlineFit.confidence > 0) {
        mosModel = onlineFit.coefficients;
        origemModeloMos = 'CALIBRACAO_ONLINE';
        fatorConfiancaMos = round(onlineFit.confidence, 3);
      }
    }

    let sumAppliedTempBias = 0;
    let sumAppliedHumBias = 0;
    let sumAppliedWindBias = 0;
    let calibratedHourCount = 0;

    if (mosModel) {
      const rainScale = clamp(mosModel.precipitacao.fatorEscalaUmido, 0.5, 2.0);

      for (const h of hourly) {
        if (h.time < currentHourKey) {
          continue;
        }

        const utcDate = this.parseForecastHourTime(h.time, timezone);
        const { hourSin, hourCos } = this.featureStoreService.encodeCyclicalTime(utcDate);

        const dTemp = evaluateHarmonicCorrection(mosModel.temperatura, hourSin, hourCos, 6.0);
        const dHum = evaluateHarmonicCorrection(mosModel.umidade, hourSin, hourCos, 25.0);
        const dWind = evaluateHarmonicCorrection(mosModel.vento, hourSin, hourCos, 15.0);

        h.temperature2m = round(h.temperature2m + dTemp, 1);
        h.relativeHumidity2m = round(clamp(h.relativeHumidity2m + dHum, 5, 100), 1);
        h.windSpeed10m = round(Math.max(0, h.windSpeed10m + dWind), 1);
        h.precipitation = round(Math.max(0, h.precipitation * rainScale), 2);
        h.dewPoint2m = this.thermodynamicsService.calculateDewPoint(
          h.temperature2m,
          h.relativeHumidity2m
        );

        sumAppliedTempBias += dTemp;
        sumAppliedHumBias += dHum;
        sumAppliedWindBias += dWind;
        calibratedHourCount += 1;
      }

      const dailyTempBias = clamp(mosModel.temperatura.intercept, -6.0, 6.0);
      const et0TempFactor = 1 + clamp(dailyTempBias * 0.03, -0.25, 0.25);

      for (const d of daily) {
        if (d.date < todayKey) {
          continue;
        }
        d.temperatureMax = round(d.temperatureMax + dailyTempBias, 1);
        d.temperatureMin = round(d.temperatureMin + dailyTempBias, 1);
        d.precipitationSum = round(Math.max(0, d.precipitationSum * rainScale), 1);
        d.et0FaoEvapotranspiration = round(
          Math.max(0, d.et0FaoEvapotranspiration * et0TempFactor),
          2
        );
      }
    }

    const viesMedioAplicado =
      calibratedHourCount > 0
        ? {
            temperaturaC: round(sumAppliedTempBias / calibratedHourCount, 2),
            umidadePct: round(sumAppliedHumBias / calibratedHourCount, 2),
            ventoKmh: round(sumAppliedWindBias / calibratedHourCount, 2),
          }
        : mosModel
          ? {
              temperaturaC: round(clamp(mosModel.temperatura.intercept, -6, 6), 2),
              umidadePct: round(clamp(mosModel.umidade.intercept, -25, 25), 2),
              ventoKmh: round(clamp(mosModel.vento.intercept, -15, 15), 2),
            }
          : { temperaturaC: 0, umidadePct: 0, ventoKmh: 0 };

    // -------------------------------------------------------------------------
    // CAMADA 2: Substituição de histórico diário observado (Ground Truth em dias passados)
    // -------------------------------------------------------------------------
    const readingsByLocalDay = new Map<string, TelemetryRecordInput[]>();
    for (const leitura of options.leituras) {
      const dt =
        leitura.coletadoEm instanceof Date ? leitura.coletadoEm : new Date(leitura.coletadoEm);
      const { dateKey } = this.formatTimezoneKeys(dt, timezone);
      const bucket = readingsByLocalDay.get(dateKey);
      if (bucket) {
        bucket.push(leitura);
      } else {
        readingsByLocalDay.set(dateKey, [leitura]);
      }
    }

    let diasHistoricosObservados = 0;
    for (const d of daily) {
      if (d.date >= todayKey) {
        continue;
      }
      const dayReadings = readingsByLocalDay.get(d.date);
      if (dayReadings && dayReadings.length >= 4) {
        const temps = dayReadings.map((r) => r.temperaturaAr);
        const totalRain = dayReadings.reduce((acc, r) => acc + (r.precipitacaoMm || 0), 0);

        d.temperatureMax = round(Math.max(...temps), 1);
        d.temperatureMin = round(Math.min(...temps), 1);
        d.precipitationSum = round(totalRain, 1);
        diasHistoricosObservados += 1;
      }
    }

    // -------------------------------------------------------------------------
    // CAMADA 3: Nowcasting (0 a 6 horas) por leitura recente + gradiente barométrico
    // -------------------------------------------------------------------------
    let latestLeitura: TelemetryRecordInput | null = null;
    let latestMs = -Infinity;
    for (const leitura of options.leituras) {
      const ms =
        leitura.coletadoEm instanceof Date
          ? leitura.coletadoEm.getTime()
          : new Date(leitura.coletadoEm).getTime();
      if (ms > latestMs) {
        latestMs = ms;
        latestLeitura = leitura;
      }
    }

    const lastBucket =
      dataset.registros.length > 0 ? dataset.registros[dataset.registros.length - 1] : null;
    const dpDt1h = lastBucket?.features.dpDt1h ?? null;
    const dpDt3h = lastBucket?.features.dpDt3h ?? null;

    let nowcastingAtivo = false;
    let alertaNowcasting: string | null = null;

    const ageMs = latestLeitura ? now.getTime() - latestMs : Infinity;
    const isRecent =
      latestLeitura !== null && ageMs <= NOWCAST_MAX_AGE_MS && ageMs >= -NOWCAST_FUTURE_TOLERANCE_MS;

    if (isRecent && latestLeitura) {
      nowcastingAtivo = true;

      const quedaBarometricaForte =
        (dpDt1h !== null && dpDt1h <= -1.5) || (dpDt3h !== null && dpDt3h <= -3.0);
      const frenteInstavel = quedaBarometricaForte && latestLeitura.umidadeRelativa >= 70;

      if (frenteInstavel) {
        alertaNowcasting = 'FRENTE_INSTAVEL_QUEDA_BAROMETRICA';
      }

      const startIdx = hourly.findIndex((h) => h.time >= currentHourKey);
      if (startIdx !== -1) {
        const baseHour = hourly[startIdx];
        const anomTemp = latestLeitura.temperaturaAr - baseHour.temperature2m;
        const anomHum = latestLeitura.umidadeRelativa - baseHour.relativeHumidity2m;
        const anomWind = latestLeitura.velocidadeVento - baseHour.windSpeed10m;

        for (let hOffset = 0; hOffset < 6 && startIdx + hOffset < hourly.length; hOffset++) {
          const rec = hourly[startIdx + hOffset];
          const weight = Math.exp(-hOffset / 3);

          rec.temperature2m = round(rec.temperature2m + weight * anomTemp, 1);
          rec.relativeHumidity2m = round(clamp(rec.relativeHumidity2m + weight * anomHum, 5, 100), 1);
          rec.windSpeed10m = round(Math.max(0, rec.windSpeed10m + weight * anomWind), 1);

          if (hOffset === 0 && latestLeitura.precipitacaoMm > 0) {
            rec.precipitation = round(Math.max(rec.precipitation, latestLeitura.precipitacaoMm), 2);
          }

          if (frenteInstavel && hOffset <= 2) {
            const convectiveWeight = Math.exp(-hOffset / 2);
            rec.precipitation = round(rec.precipitation + 1.8 * convectiveWeight, 2);
            rec.windSpeed10m = round(rec.windSpeed10m + 4.0 * convectiveWeight, 1);
          }

          rec.dewPoint2m = this.thermodynamicsService.calculateDewPoint(
            rec.temperature2m,
            rec.relativeHumidity2m
          );
        }
      }
    }

    const mosAtivo = fatorConfiancaMos > 0;
    let modo: HybridCalibrationMeta['modo'] = 'OPEN_METEO_PURO';
    if (mosAtivo && nowcastingAtivo) {
      modo = 'HIBRIDO_MOS_NOWCAST';
    } else if (nowcastingAtivo) {
      modo = 'NOWCAST_APENAS';
    } else if (mosAtivo) {
      modo = 'MOS_APENAS';
    }

    return {
      ...rawWeather,
      hourly,
      daily,
      calibracao: {
        modo,
        estacaoId: options.estacaoId ?? null,
        nomeEstacao: options.nomeEstacao ?? null,
        amostrasPareadasMos,
        fatorConfiancaMos,
        viesMedioAplicado,
        nowcastingAtivo,
        dpDt1h,
        dpDt3h,
        alertaNowcasting,
        diasHistoricosObservados,
        origemModeloMos,
      },
    };
  }

  /**
   * Obtém a previsão híbrida para uma propriedade (com priorização opcional por talhão)
   * garantindo fallback seguro para o Open-Meteo puro em caso de ausência de estação ou erro.
   */
  async getForecastForProperty(
    propriedadeId: string,
    pastDays: number = 0,
    talhaoId?: string | null,
    usuarioId?: string
  ): Promise<HybridWeatherData> {
    const propriedade = await prisma.propriedadeRural.findFirst({
      where: {
        id: propriedadeId,
        ...(usuarioId ? { usuarioId } : {}),
      },
      select: {
        id: true,
        latitude: true,
        longitude: true,
      },
    });

    if (!propriedade) {
      throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
    }

    const rawWeather = await this.weatherService.getForecast(
      propriedade.latitude,
      propriedade.longitude,
      pastDays
    );

    try {
      const estacoes = await prisma.estacaoMeteorologica.findMany({
        where: {
          propriedadeId: propriedade.id,
          ativo: true,
        },
        orderBy: { ultimoContato: 'desc' },
        select: {
          id: true,
          nome: true,
          talhaoId: true,
        },
      });

      const estacaoAtiva =
        (talhaoId ? estacoes.find((e) => e.talhaoId === talhaoId) : undefined) ??
        estacoes[0] ??
        null;

      if (!estacaoAtiva) {
        return {
          ...rawWeather,
          calibracao: createPureOpenMeteoMeta(),
        };
      }

      const historyDays = Math.max(14, pastDays + 2);
      const janelaInicio = new Date(Date.now() - historyDays * 24 * 60 * 60 * 1000);

      const [leituras, snapshots] = await Promise.all([
        prisma.leituraMeteorologica.findMany({
          where: {
            estacaoId: estacaoAtiva.id,
            coletadoEm: { gte: janelaInicio },
          },
          orderBy: { coletadoEm: 'asc' },
        }),
        prisma.snapshotPrevisaoMacro.findMany({
          where: {
            estacaoId: estacaoAtiva.id,
            previsaoPara: { gte: janelaInicio },
          },
          orderBy: { previsaoPara: 'asc' },
        }),
      ]);

      const externalArtifact = this.loadExternalMosArtifact(estacaoAtiva.id);

      return this.applyHybridCalibration(rawWeather, {
        estacaoId: estacaoAtiva.id,
        nomeEstacao: estacaoAtiva.nome,
        leituras,
        snapshots,
        externalMosModel: externalArtifact,
      });
    } catch (error) {
      console.warn(
        `[HybridWeatherService] Fallback para OPEN_METEO_PURO na propriedade ${propriedadeId}:`,
        error
      );
      return {
        ...rawWeather,
        calibracao: createPureOpenMeteoMeta(),
      };
    }
  }
}
