/**
 * Clima Safra — Serviço de Cálculo Termodinâmico e Micrometeorológico
 * 
 * Fornece algoritmos micrometeorológicos de alta precisão para sensores de estações IoT:
 * - Delta T (ΔT) psicrométrico (evaporação de gota / janela de pulverização)
 * - VPD (Déficit de Pressão de Vapor foliar)
 * - Ponto de Orvalho (Equação de Magnus-Tetens)
 * - Sensação Térmica combinada (Heat Index NOAA + Wind Chill NWS)
 * - Detecção de Eventos Críticos em tempo real (chuva súbita, rajada, queda barométrica)
 */

export interface ThermodynamicsResult {
  deltaT: number;                  // °C
  wetBulbTemperature: number;      // °C (Temperatura de bulbo úmido)
  dewPoint: number;                // °C (Ponto de orvalho)
  vpdKpa: number;                  // kPa (Déficit de Pressão de Vapor)
  apparentTemperature: number;     // °C (Sensação térmica)
  sprayStatus: 'ADEQUADO' | 'ATENCAO' | 'INADEQUADO';
  sprayRecommendation: string;
  vpdStatus: 'BAIXO' | 'IDEAL' | 'MODERADO' | 'ESTRESSE_HIDRICO';
  vpdRecommendation: string;
  criticalEvents: string[];
}

export class ThermodynamicsService {
  /**
   * Calcula a Temperatura de Bulbo Úmido (Tw) usando a equação empírica de Stull (2011).
   * Válida para UR entre 1% e 99% e Temperaturas entre -20°C e 50°C.
   */
  calculateWetBulb(temperature: number, relativeHumidity: number): number {
    const T = temperature;
    const RH = Math.min(100, Math.max(0, relativeHumidity));

    const tw =
      T * Math.atan(0.151977 * Math.pow(RH + 8.313659, 0.5)) +
      Math.atan(T + RH) -
      Math.atan(RH - 1.676331) +
      0.00391838 * Math.pow(RH, 1.5) * Math.atan(0.023101 * RH) -
      4.686035;

    return parseFloat(tw.toFixed(2));
  }

  /**
   * Calcula o Delta T (ΔT = T_ar - T_wet_bulb).
   * Métrica primária para prever taxas de evaporação e deriva na aplicação de defensivos.
   */
  calculateDeltaT(temperature: number, relativeHumidity: number): number {
    const wetBulb = this.calculateWetBulb(temperature, relativeHumidity);
    const deltaT = Math.max(0, temperature - wetBulb);
    return parseFloat(deltaT.toFixed(2));
  }

  /**
   * Calcula o Ponto de Orvalho (Td) pela equação de Magnus-Tetens (aprovada pela OMM).
   */
  calculateDewPoint(temperature: number, relativeHumidity: number): number {
    const a = 17.27;
    const b = 237.7;
    const RH = Math.min(100, Math.max(0.1, relativeHumidity));

    const alpha = (a * temperature) / (b + temperature) + Math.log(RH / 100);
    const dewPoint = (b * alpha) / (a - alpha);

    return parseFloat(dewPoint.toFixed(2));
  }

  /**
   * Calcula o Déficit de Pressão de Vapor (VPD) em kPa.
   * Diferença entre a pressão de saturação de vapor (es) e a pressão parcial real (ea).
   */
  calculateVpd(temperature: number, relativeHumidity: number): number {
    const RH = Math.min(100, Math.max(0, relativeHumidity));
    
    // Pressão de saturação de vapor de Tetens (kPa)
    const es = 0.61078 * Math.exp((17.27 * temperature) / (temperature + 237.3));
    // Pressão parcial de vapor real (kPa)
    const ea = es * (RH / 100);
    
    const vpd = Math.max(0, es - ea);
    return parseFloat(vpd.toFixed(3));
  }

  /**
   * Calcula a Sensação Térmica (Temperatura Aparente) considerando Heat Index ou Wind Chill.
   */
  calculateApparentTemperature(
    temperature: number,
    relativeHumidity: number,
    windSpeedKmh: number
  ): number {
    const T = temperature;
    const RH = relativeHumidity;
    const V = windSpeedKmh;

    // Se temperatura alta (>= 27°C) e umidade relevante, aplica Heat Index simplificado (NOAA)
    if (T >= 27 && RH >= 40) {
      // Fórmula de Rothfusz simplificada para Celsius
      const T_F = T * 1.8 + 32;
      const hi_F =
        -42.379 +
        2.04901523 * T_F +
        10.14333127 * RH -
        0.22475541 * T_F * RH -
        0.00683783 * T_F * T_F -
        0.05481717 * RH * RH +
        0.00122874 * T_F * T_F * RH +
        0.00085282 * T_F * RH * RH -
        0.00000199 * T_F * T_F * RH * RH;
      
      const hi_C = (hi_F - 32) / 1.8;
      return parseFloat(hi_C.toFixed(1));
    }

    // Se temperatura baixa (<= 10°C) e vento significativo (> 4.8 km/h), aplica Wind Chill (NWS)
    if (T <= 10 && V > 4.8) {
      const wc =
        13.12 +
        0.6215 * T -
        11.37 * Math.pow(V, 0.16) +
        0.3965 * T * Math.pow(V, 0.16);
      return parseFloat(wc.toFixed(1));
    }

    return parseFloat(T.toFixed(1));
  }

  /**
   * Avalia a adequação da pulverização baseada em ΔT, vento e umidade.
   */
  diagnoseSpraySuitability(
    deltaT: number,
    windSpeedKmh: number,
    relativeHumidity: number
  ): { status: 'ADEQUADO' | 'ATENCAO' | 'INADEQUADO'; motivo: string } {
    if (windSpeedKmh > 12) {
      return {
        status: 'INADEQUADO',
        motivo: `Vento excessivo (${windSpeedKmh.toFixed(1)} km/h > 12 km/h). Risco severo de deriva.`
      };
    }

    if (windSpeedKmh < 3) {
      return {
        status: 'ATENCAO',
        motivo: `Vento muito calmo (${windSpeedKmh.toFixed(1)} km/h < 3 km/h). Risco de inversão térmica.`
      };
    }

    if (deltaT > 10) {
      return {
        status: 'INADEQUADO',
        motivo: `ΔT muito elevado (${deltaT.toFixed(1)}°C > 10°C). Evaporação precoce e dessecação de gotas.`
      };
    }

    if (deltaT < 2) {
      return {
        status: 'INADEQUADO',
        motivo: `ΔT muito baixo (${deltaT.toFixed(1)}°C < 2°C). Alta umidade impede evaporação; risco de escorrimento.`
      };
    }

    if (deltaT >= 8 && deltaT <= 10) {
      return {
        status: 'ATENCAO',
        motivo: `ΔT marginal (${deltaT.toFixed(1)}°C). Recomendado uso de adjuvantes e pontas com indução de ar.`
      };
    }

    return {
      status: 'ADEQUADO',
      motivo: `Condição ideal: ΔT de ${deltaT.toFixed(1)}°C com vento de ${windSpeedKmh.toFixed(1)} km/h.`
    };
  }

  /**
   * Diagnóstico fisiológico do Déficit de Pressão de Vapor (VPD).
   */
  diagnoseVpd(vpdKpa: number): {
    status: 'BAIXO' | 'IDEAL' | 'MODERADO' | 'ESTRESSE_HIDRICO';
    recomendacao: string;
  } {
    if (vpdKpa < 0.4) {
      return {
        status: 'BAIXO',
        recomendacao: 'Transpiração estagnada; ar saturado favorece proliferação de esporos fúngicos.'
      };
    }
    if (vpdKpa <= 1.2) {
      return {
        status: 'IDEAL',
        recomendacao: 'Faixa ótima para trocas gasosas, atividade estomática e fotossíntese eficiente.'
      };
    }
    if (vpdKpa <= 1.6) {
      return {
        status: 'MODERADO',
        recomendacao: 'Transpiração acelerada. A planta consome água rapidamente para manter resfriamento.'
      };
    }
    return {
      status: 'ESTRESSE_HIDRICO',
      recomendacao: 'Ar excessivamente seco. Risco de fechamento estomático defensivo e paralisação vegetativa.'
    };
  }

  /**
   * Processamento unificado de uma leitura de telemetria recebida em campo.
   */
  processTelemetry(params: {
    temperaturaAr: number;
    umidadeRelativa: number;
    velocidadeVento: number;
    rajadaVento?: number | null;
    precipitacaoMm?: number | null;
    pressaoAnteriorHpa?: number | null;
    pressaoAtualHpa?: number | null;
  }): ThermodynamicsResult {
    const {
      temperaturaAr,
      umidadeRelativa,
      velocidadeVento,
      rajadaVento,
      precipitacaoMm = 0,
      pressaoAnteriorHpa,
      pressaoAtualHpa
    } = params;

    const deltaT = this.calculateDeltaT(temperaturaAr, umidadeRelativa);
    const wetBulb = this.calculateWetBulb(temperaturaAr, umidadeRelativa);
    const dewPoint = this.calculateDewPoint(temperaturaAr, umidadeRelativa);
    const vpdKpa = this.calculateVpd(temperaturaAr, umidadeRelativa);
    const apparentTemp = this.calculateApparentTemperature(
      temperaturaAr,
      umidadeRelativa,
      velocidadeVento
    );

    const spray = this.diagnoseSpraySuitability(deltaT, velocidadeVento, umidadeRelativa);
    const vpd = this.diagnoseVpd(vpdKpa);

    // Detecção de Eventos Críticos
    const criticalEvents: string[] = [];

    if (precipitacaoMm && precipitacaoMm >= 0.2) {
      criticalEvents.push(`CHUVAS_INICIADAS: Registro de ${precipitacaoMm.toFixed(1)} mm no intervalo.`);
    }

    if (rajadaVento && rajadaVento >= 35) {
      criticalEvents.push(`RAJADA_SEVERA: Rajada de vento atingiu ${rajadaVento.toFixed(1)} km/h.`);
    }

    if (
      pressaoAnteriorHpa &&
      pressaoAtualHpa &&
      pressaoAnteriorHpa - pressaoAtualHpa >= 1.5
    ) {
      criticalEvents.push(
        `QUEDA_BAROMETRICA: Queda de ${(pressaoAnteriorHpa - pressaoAtualHpa).toFixed(1)} hPa. Possível frente instável.`
      );
    }

    return {
      deltaT,
      wetBulbTemperature: wetBulb,
      dewPoint,
      vpdKpa,
      apparentTemperature: apparentTemp,
      sprayStatus: spray.status,
      sprayRecommendation: spray.motivo,
      vpdStatus: vpd.status,
      vpdRecommendation: vpd.recomendacao,
      criticalEvents
    };
  }
}
