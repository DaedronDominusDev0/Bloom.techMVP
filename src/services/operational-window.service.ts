import { HourlyWeatherRecord, DailyWeatherRecord } from './weather.service.js';
import { HybridWeatherService, HybridCalibrationMeta } from './hybrid-weather.service.js';
import { ThermodynamicsService } from './thermodynamics.service.js';
import { prisma } from '../config/prisma.js';

export type SprayStatus = 'ADEQUADO' | 'ATENCAO' | 'INADEQUADO';
export type TrafficStatus = 'LIBERADO' | 'MODERADO' | 'BLOQUEADO';

export interface MicroclimaEstacaoSnapshot {
    estacaoId: string;
    nome: string;
    coletadoEm: string;
    deltaT: number;
    vpdKpa: number | null;
    umidadeSoloVwc: number | null;
    temperaturaSolo: number | null;
    bateriaVolts: number | null;
}

export interface HourlySprayRecommendation {
    time: string;
    status: SprayStatus;
    deltaT: number;
    temperature: number;
    relativeHumidity: number;
    windSpeed: number;
    precipitation: number;
    motivo: string;
}

export interface DailyTrafficRecommendation {
    date: string;
    status: TrafficStatus;
    precipitationSum: number;
    recomendacao: string;
}

export interface SprayWindow {
    inicio: string;
    fim: string;
    duracaoHoras: number;
}

export interface OperationalWindowsReport {
    propriedadeId: string;
    nomePropriedade: string;
    coordenadas: {
        latitude: number;
        longitude: number;
    };
    atualizadoEm: string;
    fonteCondicaoAtual?: 'ESTACAO_LOCAL' | 'OPEN_METEO';
    microclimaEstacao?: MicroclimaEstacaoSnapshot | null;
    calibracaoHibrida?: HybridCalibrationMeta;
    condicaoAtual: HourlySprayRecommendation | null;
    proximaJanelaFavoravel: SprayWindow | null;
    janelasPulverizacaoProximas24h: HourlySprayRecommendation[];
    janelasTrafegoProximos7Dias: DailyTrafficRecommendation[];
}

export class OperationalWindowService {
    private hybridWeatherService: HybridWeatherService;
    private thermodynamicsService: ThermodynamicsService;

    constructor() {
        this.hybridWeatherService = new HybridWeatherService();
        this.thermodynamicsService = new ThermodynamicsService();
    }

    private calculateDeltaT(temp: number, dewPoint: number): number {
        const delta = (temp - dewPoint) * 0.66;
        return parseFloat(Math.max(0, delta).toFixed(1));
    }

    private getCurrentHourKey(timezone: string): string {
        const parts = new Intl.DateTimeFormat('en-CA', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            hourCycle: 'h23',
            timeZone: timezone,
        }).formatToParts(new Date());

        const values = Object.fromEntries(
            parts.map((part) => [part.type, part.value])
        );

        return `${values.year}-${values.month}-${values.day}T${values.hour}:00`;
    }

    private findNextFavorableWindow(
        recommendations: HourlySprayRecommendation[]
    ): SprayWindow | null {
        const startIndex = recommendations.findIndex(
            (recommendation) => recommendation.status === 'ADEQUADO'
        );

        if (startIndex === -1) {
            return null;
        }

        let endIndex = startIndex;

        while (
            endIndex + 1 < recommendations.length &&
            recommendations[endIndex + 1].status === 'ADEQUADO'
        ) {
            endIndex += 1;
        }

        return {
            inicio: recommendations[startIndex].time,
            fim: recommendations[endIndex].time,
            duracaoHoras: endIndex - startIndex + 1,
        };
    }

    private evaluateHourlySpray(
        record: HourlyWeatherRecord,
        overrideDeltaT?: number | null
    ): HourlySprayRecommendation {
        const deltaT =
            overrideDeltaT !== undefined && overrideDeltaT !== null
                ? parseFloat(overrideDeltaT.toFixed(1))
                : this.calculateDeltaT(record.temperature2m, record.dewPoint2m);
        const wind = record.windSpeed10m;
        const temp = record.temperature2m;
        const humidity = record.relativeHumidity2m;
        const rain = record.precipitation;

        let status: SprayStatus = 'ADEQUADO';
        const motivos: string[] = [];

        if (rain > 0.1) {
            status = 'INADEQUADO';
            motivos.push(`Chuva detectada (${rain} mm)`);
        }

        if (wind > 14) {
            status = 'INADEQUADO';
            motivos.push(`Vento forte (${wind} km/h) - Alto risco de deriva`);
        } else if (wind < 3) {
            status = 'INADEQUADO';
            motivos.push(`Vento muito calmo (${wind} km/h) - Risco de inversão térmica`);
        } else if (wind > 10) {
            if (status !== 'INADEQUADO') status = 'ATENCAO';
            motivos.push(`Vento moderado (${wind} km/h)`);
        }

        if (temp >= 32) {
            status = 'INADEQUADO';
            motivos.push(`Temperatura crítica (${temp} °C)`);
        } else if (temp >= 30) {
            if (status !== 'INADEQUADO') status = 'ATENCAO';
            motivos.push(`Temperatura elevada (${temp} °C)`);
        }

        if (humidity < 50) {
            status = 'INADEQUADO';
            motivos.push(`Umidade muito baixa (${humidity}%) - Risco de rápida evaporação da gota`);
        } else if (humidity < 55) {
            if (status !== 'INADEQUADO') status = 'ATENCAO';
            motivos.push(`Umidade no limite inferior (${humidity}%)`);
        }

        if (deltaT > 10 || deltaT < 1.5) {
            status = 'INADEQUADO';
            motivos.push(`Delta T crítico (${deltaT} °C) fora da faixa segura (2 a 8 °C)`);
        } else if (deltaT > 8) {
            if (status !== 'INADEQUADO') status = 'ATENCAO';
            motivos.push(`Delta T elevado (${deltaT} °C) - Exige gotas mais grossas`);
        }

        return {
            time: record.time,
            status,
            deltaT,
            temperature: temp,
            relativeHumidity: humidity,
            windSpeed: wind,
            precipitation: rain,
            motivo: motivos.length > 0 ? motivos.join(' | ') : 'Condições ideais para aplicação',
        };
    }

    private evaluateDailyTraffic(
        daily: DailyWeatherRecord,
        index: number,
        allDaily: DailyWeatherRecord[],
        localSoilMoistureVwc?: number | null
    ): DailyTrafficRecommendation {
        const rainToday = daily.precipitationSum;
        const rainYesterday = index > 0 ? allDaily[index - 1].precipitationSum : 0;

        let status: TrafficStatus = 'LIBERADO';
        let recomendacao = 'Solo firme, condições propícias para tráfego de maquinário e colheita.';

        if (rainToday > 15 || rainYesterday > 25) {
            status = 'BLOQUEADO';
            recomendacao = `Solo saturado por precipitação (${rainToday} mm hoje / ${rainYesterday} mm ontem). Alto risco de atolamento e compactação do solo.`;
        } else if (rainToday > 5 || rainYesterday > 10) {
            status = 'MODERADO';
            recomendacao = `Umidade moderada no solo (${rainToday} mm previstos). Avaliar áreas de baixada antes da entrada de maquinário pesado.`;
        }

        if (index === 0 && localSoilMoistureVwc !== null && localSoilMoistureVwc !== undefined) {
            if (localSoilMoistureVwc >= 38) {
                status = 'BLOQUEADO';
                recomendacao = `Solo saturado medido na estação (${localSoilMoistureVwc.toFixed(1)}% VWC >= 38%). Alto risco de atolamento e compactação.`;
            } else if (localSoilMoistureVwc >= 30 && status !== 'BLOQUEADO') {
                status = 'MODERADO';
                recomendacao = `Umidade elevada no solo medida na estação (${localSoilMoistureVwc.toFixed(1)}% VWC). Avaliar áreas de baixada antes da entrada de maquinário pesado.`;
            }
        }

        return {
            date: daily.date,
            status,
            precipitationSum: rainToday,
            recomendacao,
        };
    }

    async getOperationalWindows(propriedadeId: string, usuarioId: string): Promise<OperationalWindowsReport> {
        const propriedade = await prisma.propriedadeRural.findFirst({
            where: { id: propriedadeId, usuarioId },
        });

        if (!propriedade) {
            throw new Error('PROPRIEDADE_NAO_ENCONTRADA');
        }

        const cutoff60Min = new Date(Date.now() - 60 * 60 * 1000);

        const [weather, estacaoAtiva] = await Promise.all([
            this.hybridWeatherService.getForecastForProperty(propriedade.id),
            prisma.estacaoMeteorologica.findFirst({
                where: {
                    propriedadeId: propriedade.id,
                    ativo: true,
                },
                orderBy: { ultimoContato: 'desc' },
                include: {
                    leituras: {
                        where: { coletadoEm: { gte: cutoff60Min } },
                        orderBy: { coletadoEm: 'desc' },
                        take: 1,
                    },
                },
            }),
        ]);

        const currentHourKey = this.getCurrentHourKey(weather.timezone);

        // Tipagem explícita adicionada para h, d e idx
        const next24Hours = weather.hourly
            .filter((h: HourlyWeatherRecord) => h.time >= currentHourKey)
            .slice(0, 24)
            .map((h: HourlyWeatherRecord) => this.evaluateHourlySpray(h));

        let condicaoAtual = next24Hours[0] ?? null;
        let fonteCondicaoAtual: 'ESTACAO_LOCAL' | 'OPEN_METEO' = 'OPEN_METEO';
        let microclimaEstacao: MicroclimaEstacaoSnapshot | null = null;

        // Fusão transparente com estação local única da propriedade (se houver leitura recente nos últimos 60 min)
        if (estacaoAtiva && estacaoAtiva.leituras.length > 0) {
            const leitura = estacaoAtiva.leituras[0];
            const dewPoint =
                leitura.pontoOrvalho ??
                this.thermodynamicsService.calculateDewPoint(
                    leitura.temperaturaAr,
                    leitura.umidadeRelativa
                );
            const localDeltaT =
                leitura.deltaT ??
                this.thermodynamicsService.calculateDeltaT(
                    leitura.temperaturaAr,
                    leitura.umidadeRelativa
                );

            const localRecord: HourlyWeatherRecord = {
                time: leitura.coletadoEm.toISOString(),
                temperature2m: leitura.temperaturaAr,
                relativeHumidity2m: leitura.umidadeRelativa,
                dewPoint2m: dewPoint,
                windSpeed10m: leitura.velocidadeVento,
                precipitation: leitura.precipitacaoMm,
            };

            condicaoAtual = this.evaluateHourlySpray(localRecord, localDeltaT);
            fonteCondicaoAtual = 'ESTACAO_LOCAL';
            microclimaEstacao = {
                estacaoId: estacaoAtiva.id,
                nome: estacaoAtiva.nome,
                coletadoEm: leitura.coletadoEm.toISOString(),
                deltaT: condicaoAtual.deltaT,
                vpdKpa: leitura.deficitPressaoVaporVpd ?? null,
                umidadeSoloVwc: leitura.umidadeSoloVwc ?? null,
                temperaturaSolo: leitura.temperaturaSolo ?? null,
                bateriaVolts: estacaoAtiva.bateriaVolts ?? null,
            };
        }

        const proximaJanelaFavoravel = this.findNextFavorableWindow(next24Hours);
        const localSoilMoisture = microclimaEstacao?.umidadeSoloVwc ?? null;

        const next7DaysTraffic = weather.daily.map((d: DailyWeatherRecord, idx: number) =>
            this.evaluateDailyTraffic(d, idx, weather.daily, localSoilMoisture)
        );

        return {
            propriedadeId: propriedade.id,
            nomePropriedade: propriedade.nome,
            coordenadas: {
                latitude: propriedade.latitude,
                longitude: propriedade.longitude,
            },
            atualizadoEm: new Date().toISOString(),
            fonteCondicaoAtual,
            microclimaEstacao,
            calibracaoHibrida: weather.calibracao,
            condicaoAtual,
            proximaJanelaFavoravel,
            janelasPulverizacaoProximas24h: next24Hours,
            janelasTrafegoProximos7Dias: next7DaysTraffic,
        };
    }
}
