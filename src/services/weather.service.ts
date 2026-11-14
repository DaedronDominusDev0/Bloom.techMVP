export interface HourlyWeatherRecord {
    time: string;
    temperature2m: number;
    relativeHumidity2m: number;
    dewPoint2m: number;
    windSpeed10m: number;
    precipitation: number;
    shortwaveRadiation?: number | null;
}

export interface DailyWeatherRecord {
    date: string;
    temperatureMax: number;
    temperatureMin: number;
    precipitationSum: number;
    et0FaoEvapotranspiration: number;
}

export interface ProcessedWeatherData {
    latitude: number;
    longitude: number;
    timezone: string;
    hourly: HourlyWeatherRecord[];
    daily: DailyWeatherRecord[];
}

export class WeatherService {
    private readonly baseUrl = 'https://api.open-meteo.com/v1/forecast';

    /**
     * Busca dados meteorológicos horários e diários para as coordenadas fornecidas.
     * Retorna os próximos 7 dias de previsão e opcionalmente dias históricos anteriores (ex: pastDays = 15).
     */
    async getForecast(latitude: number, longitude: number, pastDays: number = 0): Promise<ProcessedWeatherData> {
        const params = new URLSearchParams({
            latitude: latitude.toString(),
            longitude: longitude.toString(),
            hourly: 'temperature_2m,relative_humidity_2m,dew_point_2m,wind_speed_10m,precipitation,shortwave_radiation',
            daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration',
            timezone: 'America/Sao_Paulo',
            forecast_days: '7',
        });

        if (pastDays > 0) {
            params.append('past_days', pastDays.toString());
        }

        const url = `${this.baseUrl}?${params.toString()}`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(`FALHA_AO_CONSULTAR_CLIMA: Status ${response.status}`);
        }

        const rawData = await response.json();

        return this.formatWeatherData(rawData, latitude, longitude);
    }

    /**
     * Reorganiza os arrays paralelos da API em listas de objetos legíveis
     */
    private formatWeatherData(
        raw: any,
        latitude: number,
        longitude: number
    ): ProcessedWeatherData {
        const hourly: HourlyWeatherRecord[] = [];
        const hourlyTimes: string[] = raw.hourly?.time || [];

        for (let i = 0; i < hourlyTimes.length; i++) {
            hourly.push({
                time: hourlyTimes[i],
                temperature2m: raw.hourly.temperature_2m[i],
                relativeHumidity2m: raw.hourly.relative_humidity_2m[i],
                dewPoint2m: raw.hourly.dew_point_2m[i],
                windSpeed10m: raw.hourly.wind_speed_10m[i],
                precipitation: raw.hourly.precipitation[i],
                shortwaveRadiation: raw.hourly.shortwave_radiation ? raw.hourly.shortwave_radiation[i] : null,
            });
        }

        const daily: DailyWeatherRecord[] = [];
        const dailyTimes: string[] = raw.daily?.time || [];

        for (let i = 0; i < dailyTimes.length; i++) {
            daily.push({
                date: dailyTimes[i],
                temperatureMax: raw.daily.temperature_2m_max[i],
                temperatureMin: raw.daily.temperature_2m_min[i],
                precipitationSum: raw.daily.precipitation_sum[i],
                et0FaoEvapotranspiration: raw.daily.et0_fao_evapotranspiration[i],
            });
        }

        return {
            latitude,
            longitude,
            timezone: raw.timezone || 'America/Sao_Paulo',
            hourly,
            daily,
        };
    }
}