import assert from 'node:assert/strict';
import { HybridWeatherService } from '../src/services/hybrid-weather.service.js';
import { ProcessedWeatherData } from '../src/services/weather.service.js';
import { TelemetryRecordInput, SnapshotRecordInput } from '../src/services/feature-store.service.js';

const hybridService = new HybridWeatherService();

console.log('--- Testando HybridWeatherService ---');

// Referência fixa: 2026-11-14T15:00:00-03:00 (18:00 UTC)
const referenceNow = new Date('2026-11-14T18:00:00.000Z');

function createMockRawWeather(): ProcessedWeatherData {
  const hourly = [];
  // Cria horas de 12:00 até 23:00 (horário de São Paulo) no dia 2026-11-14
  for (let hour = 12; hour <= 23; hour++) {
    const hStr = String(hour).padStart(2, '0');
    hourly.push({
      time: `2026-11-14T${hStr}:00`,
      temperature2m: 25.0,
      relativeHumidity2m: 60.0,
      dewPoint2m: 16.7,
      windSpeed10m: 8.0,
      precipitation: 0.0,
      shortwaveRadiation: 450,
    });
  }

  return {
    latitude: -23.5,
    longitude: -47.4,
    timezone: 'America/Sao_Paulo',
    hourly,
    daily: [
      {
        date: '2026-11-13', // Ontem (passado)
        temperatureMax: 27.0,
        temperatureMin: 16.0,
        precipitationSum: 1.5,
        et0FaoEvapotranspiration: 3.8,
      },
      {
        date: '2026-11-14', // Hoje (futuro/atual)
        temperatureMax: 29.0,
        temperatureMin: 18.0,
        precipitationSum: 4.0,
        et0FaoEvapotranspiration: 4.5,
      },
      {
        date: '2026-11-15', // Amanhã (futuro)
        temperatureMax: 30.0,
        temperatureMin: 19.0,
        precipitationSum: 2.0,
        et0FaoEvapotranspiration: 5.0,
      },
    ],
  };
}

// =============================================================================
// 1. Teste Fallback OPEN_METEO_PURO (sem leituras nem snapshots)
// =============================================================================
{
  const raw = createMockRawWeather();
  const result = hybridService.applyHybridCalibration(raw, {
    estacaoId: null,
    nomeEstacao: null,
    leituras: [],
    snapshots: [],
    referenceNow,
  });

  assert.equal(result.calibracao.modo, 'OPEN_METEO_PURO', 'Sem dados locais, modo deve ser OPEN_METEO_PURO');
  assert.equal(result.calibracao.amostrasPareadasMos, 0);
  assert.equal(result.calibracao.fatorConfiancaMos, 0);
  assert.equal(result.calibracao.nowcastingAtivo, false);
  assert.equal(result.calibracao.diasHistoricosObservados, 0);
  assert.equal(result.calibracao.origemModeloMos, 'NENHUM');
  assert.equal(result.hourly[3].temperature2m, 25.0, 'Previsão bruta não deve ser alterada no fallback puro');
  console.log('1. Fallback OPEN_METEO_PURO validado.');
}

// =============================================================================
// 2. Teste MOS_APENAS com viés sistemático (+2.0°C temperatura, -6% umidade)
//    Sem leitura recente nos últimos 90 min (nowcasting inativo)
// =============================================================================
{
  const raw = createMockRawWeather();
  const leituras: TelemetryRecordInput[] = [];
  const snapshots: SnapshotRecordInput[] = [];

  // 12 horas pareadas começando no dia anterior (encerrando há ~9h antes de referenceNow -> fora da janela de 90 min)
  for (let i = 0; i < 12; i++) {
    const dt = new Date(referenceNow.getTime() - (20 - i) * 60 * 60 * 1000);
    const macroTemp = 22.0;
    const macroHum = 68.0;
    const macroWind = 7.0;

    leituras.push({
      coletadoEm: dt,
      temperaturaAr: macroTemp + 2.0, // Viés +2.0 °C
      umidadeRelativa: macroHum - 6.0, // Viés -6.0 %
      pressaoAtmosferica: 1014.0,
      velocidadeVento: macroWind + 1.0,
      direcaoVento: 90,
      precipitacaoMm: 0.0,
    });

    snapshots.push({
      previsaoPara: dt,
      fontePrevisao: 'OPEN_METEO',
      temperaturaPrevista: macroTemp,
      umidadePrevista: macroHum,
      velocidadeVentoPrevista: macroWind,
      precipitacaoPrevistaMm: 0.0,
    });
  }

  const result = hybridService.applyHybridCalibration(raw, {
    estacaoId: 'estacao-01',
    nomeEstacao: 'Estação Talhão Sede',
    leituras,
    snapshots,
    referenceNow,
  });

  assert.equal(result.calibracao.modo, 'MOS_APENAS', 'Com 12 pares antigos (>90 min), modo deve ser MOS_APENAS');
  assert.equal(result.calibracao.amostrasPareadasMos, 12);
  assert.equal(result.calibracao.fatorConfiancaMos, 0.5, 'Shrinkage Bayesiano 12 / (12 + 12) = 0.5');
  assert.equal(result.calibracao.origemModeloMos, 'CALIBRACAO_ONLINE');
  assert.equal(result.calibracao.nowcastingAtivo, false);

  // Como erro residual bruto era +2.0 °C e confiança = 0.5 -> ajuste médio = +1.0 °C
  assert.ok(
    Math.abs(result.calibracao.viesMedioAplicado.temperaturaC - 1.0) <= 0.1,
    `Viés de temperatura aplicado (~1.0°C) obtido: ${result.calibracao.viesMedioAplicado.temperaturaC}`
  );
  assert.ok(
    Math.abs(result.calibracao.viesMedioAplicado.umidadePct - -3.0) <= 0.2,
    `Viés de umidade aplicado (~-3.0%) obtido: ${result.calibracao.viesMedioAplicado.umidadePct}`
  );

  // Verificar hora futura (index 3 -> 15:00 local >= currentHourKey) foi corrigida e hora passada (index 0 -> 12:00) ficou intacta
  assert.equal(result.hourly[0].temperature2m, 25.0, 'Hora passada não deve sofrer alteração MOS');
  assert.ok(result.hourly[3].temperature2m > 25.0, 'Hora futura deve receber correção positiva de +1.0°C');
  assert.ok(result.hourly[3].relativeHumidity2m < 60.0, 'Hora futura deve receber redução de umidade MOS');
  assert.ok(result.daily[1].temperatureMax > 29.0, 'Temperatura máxima futura diária deve ser calibrada');
  assert.equal(result.calibracao.diasHistoricosObservados, 1, 'Ontem (2026-11-13) possui >= 4 leituras e deve substituir histórico');
  assert.equal(result.daily[0].temperatureMax, 24.0, 'Tmax de ontem deve refletir campo observado (24.0°C)');

  console.log('2. Calibração MOS_APENAS e histórico observado validados:', result.calibracao.viesMedioAplicado);
}

// =============================================================================
// 3. Teste HIBRIDO_MOS_NOWCAST com leitura recente (30 min atrás),
//    queda barométrica brusca (dP/dt_1h = -2.2 hPa) e umidade de 82%
// =============================================================================
{
  const raw = createMockRawWeather();
  const leituras: TelemetryRecordInput[] = [];
  const snapshots: SnapshotRecordInput[] = [];

  // Pares MOS anteriores (+1.5°C)
  for (let i = 0; i < 6; i++) {
    const dt = new Date(referenceNow.getTime() - (12 - i) * 60 * 60 * 1000);
    leituras.push({
      coletadoEm: dt,
      temperaturaAr: 23.5,
      umidadeRelativa: 72.0,
      pressaoAtmosferica: 1015.0,
      velocidadeVento: 7.0,
      direcaoVento: 180,
      precipitacaoMm: 0.0,
    });
    snapshots.push({
      previsaoPara: dt,
      fontePrevisao: 'OPEN_METEO',
      temperaturaPrevista: 22.0,
      umidadePrevista: 74.0,
      velocidadeVentoPrevista: 7.0,
      precipitacaoPrevistaMm: 0.0,
    });
  }

  // Série recente de queda barométrica rápida para nowcasting:
  // t-1h (17:00 UTC) = 1014.0 hPa
  leituras.push({
    coletadoEm: new Date(referenceNow.getTime() - 60 * 60 * 1000),
    temperaturaAr: 27.5,
    umidadeRelativa: 75.0,
    pressaoAtmosferica: 1014.0,
    velocidadeVento: 9.0,
    direcaoVento: 180,
    precipitacaoMm: 0.0,
  });

  // Leitura mais recente há 30 min (17:30 UTC) -> bucket 17:00? Espera! Precisamos de buckets UTC distintos para dP/dt_1h!
  // 17:30 UTC cai no bucket 17:00 UTC. Então colocamos t-1h em 16:30 UTC (bucket 16:00 UTC) e a mais recente em 17:30 UTC (bucket 17:00 UTC)!
  leituras[leituras.length - 1].coletadoEm = new Date(referenceNow.getTime() - 90 * 60 * 1000); // 16:30 UTC

  // Leitura mais recente: 17:30 UTC (30 min atrás em relação a 18:00 UTC)
  leituras.push({
    coletadoEm: new Date(referenceNow.getTime() - 30 * 60 * 1000),
    temperaturaAr: 28.0,
    umidadeRelativa: 82.0,
    pressaoAtmosferica: 1011.8, // dP/dt_1h = 1011.8 - 1014.0 = -2.2 hPa <= -1.5 hPa
    velocidadeVento: 11.0,
    direcaoVento: 180,
    precipitacaoMm: 0.4,
  });

  const result = hybridService.applyHybridCalibration(raw, {
    estacaoId: 'estacao-02',
    nomeEstacao: 'Estação Pivô Sul',
    leituras,
    snapshots,
    referenceNow,
  });

  assert.equal(result.calibracao.modo, 'HIBRIDO_MOS_NOWCAST');
  assert.equal(result.calibracao.nowcastingAtivo, true);
  assert.equal(result.calibracao.dpDt1h, -2.2, 'dpDt1h deve ser -2.2 hPa');
  assert.equal(
    result.calibracao.alertaNowcasting,
    'FRENTE_INSTAVEL_QUEDA_BAROMETRICA',
    'Queda barométrica <= -1.5 hPa com umidade 82% deve ativar alerta de frente instável'
  );

  // Índices em raw.hourly: index 3 é 15:00 local (= currentHourKey 2026-11-14T15:00)
  const h0 = result.hourly[3]; // 15:00 local (h=0)
  const h1 = result.hourly[4]; // 16:00 local (h=1)
  const h2 = result.hourly[5]; // 17:00 local (h=2)
  const h6 = result.hourly[9]; // 21:00 local (h=6 -> apenas MOS, sem anomalia de nowcasting)

  // h0 temperatura deve convergir para 28.0°C medido pela estação
  assert.equal(h0.temperature2m, 28.0, 'Em h=0, nowcasting deve ancorar na temperatura medida (28.0°C)');
  // Decaimento exponencial w(h) = exp(-h/3): h0 > h1 > h2 > h6
  assert.ok(h0.temperature2m > h1.temperature2m, 'h0 deve ser maior que h1 pelo decaimento exponencial');
  assert.ok(h1.temperature2m > h2.temperature2m, 'h1 deve ser maior que h2 pelo decaimento exponencial');
  assert.ok(h2.temperature2m > h6.temperature2m, 'h2 (com nowcasting) deve ser maior que h6 (apenas MOS)');

  // Incremento convectivo de curto prazo (h=0..2) em precipitação e vento
  assert.ok(h0.precipitation > 1.5, `Chuva em h=0 deve receber incremento convectivo (obtido: ${h0.precipitation})`);
  assert.ok(h1.precipitation > 0.5, `Chuva em h=1 deve receber incremento convectivo (obtido: ${h1.precipitation})`);
  assert.ok(h2.precipitation > 0.3, `Chuva em h=2 deve receber incremento convectivo (obtido: ${h2.precipitation})`);
  assert.equal(h6.precipitation, 0, 'Em h=6 não deve haver incremento convectivo de nowcasting');
  assert.ok(h0.windSpeed10m >= 14.5, `Vento em h=0 deve refletir anomalia + rajada convectiva (obtido: ${h0.windSpeed10m})`);

  console.log('3. Modo HIBRIDO_MOS_NOWCAST e alerta barométrico validados:', {
    dpDt1h: result.calibracao.dpDt1h,
    alerta: result.calibracao.alertaNowcasting,
    h0Temp: h0.temperature2m,
    h0Rain: h0.precipitation,
  });
}

// =============================================================================
// 4. Teste com artefato MOS externo carregado explicitamente (ARTEFATO_EXTERNO)
// =============================================================================
{
  const raw = createMockRawWeather();
  const result = hybridService.applyHybridCalibration(raw, {
    estacaoId: 'estacao-ext',
    nomeEstacao: 'Estação Externa',
    leituras: [],
    snapshots: [],
    externalMosModel: {
      version: 'v1.0.0',
      trainedAt: '2026-11-14T00:00:00Z',
      amostrasTreinamento: 48,
      temperatura: { intercept: -1.5, hourSinWeight: 0, hourCosWeight: 0 },
      umidade: { intercept: 5.0, hourSinWeight: 0, hourCosWeight: 0 },
      vento: { intercept: 0, hourSinWeight: 0, hourCosWeight: 0 },
      precipitacao: { fatorEscalaUmido: 1.0 },
    },
    referenceNow,
  });

  assert.equal(result.calibracao.modo, 'MOS_APENAS');
  assert.equal(result.calibracao.origemModeloMos, 'ARTEFATO_EXTERNO');
  assert.equal(result.calibracao.fatorConfiancaMos, 0.8, '48 / (48 + 12) = 0.8');
  assert.equal(result.hourly[3].temperature2m, 23.5, 'Artefato externo (-1.5°C) deve ajustar 25.0 -> 23.5°C');
  assert.equal(result.hourly[3].relativeHumidity2m, 65.0, 'Artefato externo (+5%) deve ajustar 60 -> 65%');
  console.log('4. Artefato externo MOS validado.');
}

console.log('\n✅ Todos os testes do HybridWeatherService passaram com sucesso!');
