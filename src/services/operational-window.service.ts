import { WeatherService, HourlyWeatherRecord, DailyWeatherRecord } from './weather.service.js';
import { prisma } from '../config/prisma.js';

export type SprayStatus = 'ADEQUADO' | 'ATENCAO' | 'INADEQUADO';
export type TrafficStatus = 'LIBERADO' | 'MODERADO' | 'BLOQUEADO';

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

export interface OperationalWindowsReport {
    propriedadeId: string;
    nomePropriedade: string;
    coordenadas: {
        latitude: number;
        longitude: number;
    };
    janelasPulverizacaoProximas24h: HourlySprayRecommendation[];
    janelasTrafegoProximos7Dias: DailyTrafficRecommendation[];
}

export class OperationalWindowService {
    private weatherService: WeatherService;

    constructor() {
        this.weatherService = new WeatherService();
    }

    private calculateDeltaT(temp: number, dewPoint: number): number {
        const delta = (temp - dewPoint) * 0.66;
        return parseFloat(Math.max(0, delta).toFixed(1));
    }

    private evaluateHourlySpray(record: HourlyWeatherRecord): HourlySprayRecommendation {
        const deltaT = this.calculateDeltaT(record.temperature2m, record.dewPoint2m);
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
        allDaily: DailyWeatherRecord[]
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

        const weather = await this.weatherService.getForecast(propriedade.latitude, propriedade.longitude);

        // Tipagem explícita adicionada para h, d e idx
        const next24Hours = weather.hourly
            .slice(0, 24)
            .map((h: HourlyWeatherRecord) => this.evaluateHourlySpray(h));

        const next7DaysTraffic = weather.daily.map((d: DailyWeatherRecord, idx: number) =>
            this.evaluateDailyTraffic(d, idx, weather.daily)
        );

        return {
            propriedadeId: propriedade.id,
            nomePropriedade: propriedade.nome,
            coordenadas: {
                latitude: propriedade.latitude,
                longitude: propriedade.longitude,
            },
            janelasPulverizacaoProximas24h: next24Hours,
            janelasTrafegoProximos7Dias: next7DaysTraffic,
        };
    }
}