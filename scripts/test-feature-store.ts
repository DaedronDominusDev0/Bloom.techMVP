import assert from 'node:assert/strict';
import {
  FeatureStoreService,
  TelemetryRecordInput,
  SnapshotRecordInput,
} from '../src/services/feature-store.service.js';

const featureStore = new FeatureStoreService();

console.log('--- Testando FeatureStoreService ---');

// 1. Teste de decomposição de vetores de vento (u, v)
const windNorth = featureStore.decomposeWindVector(10, 0); // Vento de Norte (0°) -> sopra para o Sul (v = -10)
assert.equal(windNorth.u, 0, 'u para vento 0° deve ser 0');
assert.equal(windNorth.v, -10, 'v para vento 0° (10 km/h) deve ser -10');

const windEast = featureStore.decomposeWindVector(12, 90); // Vento de Leste (90°) -> sopra para Oeste (u = -12)
assert.equal(windEast.u, -12, 'u para vento 90° (12 km/h) deve ser -12');
assert.equal(windEast.v, 0, 'v para vento 90° deve ser 0');

const windWrap = featureStore.decomposeWindVector(10, 360); // 360° equivale a 0° (sem descontinuidade)
assert.equal(windWrap.u, 0, 'u para vento 360° deve ser 0');
assert.equal(windWrap.v, -10, 'v para vento 360° deve ser -10');

const windNull = featureStore.decomposeWindVector(10, null);
assert.deepEqual(windNull, { u: 0, v: 0 }, 'Direção nula deve retornar { u: 0, v: 0 }');

// 2. Teste de codificação cíclica temporal
const timeCheck = featureStore.encodeCyclicalTime(new Date('2026-06-15T06:00:00.000Z'));
assert.equal(timeCheck.hourSin, 1, 'sin(2π * 6 / 24) deve ser 1');
assert.equal(timeCheck.hourCos, 0, 'cos(2π * 6 / 24) deve ser 0');

// 3. Teste de agregação horária, lags (t-1h, t-3h), dP/dt, acumulados e pareamento + MAE/RMSE/Bias
// Simulando leituras de 15 minutos nas horas 10h, 11h, 12h e 13h UTC
const leituras: TelemetryRecordInput[] = [
  // 10:00 UTC (t-3h em relação às 13:00)
  {
    coletadoEm: '2026-11-14T10:15:00.000Z',
    temperaturaAr: 20.0,
    umidadeRelativa: 80.0,
    pressaoAtmosferica: 1015.0,
    velocidadeVento: 6.0,
    direcaoVento: 90,
    precipitacaoMm: 0.0,
    temperaturaSolo: 22.0,
    deltaT: 2.5,
  },
  // 11:00 UTC
  {
    coletadoEm: '2026-11-14T11:00:00.000Z',
    temperaturaAr: 22.0,
    umidadeRelativa: 72.0,
    pressaoAtmosferica: 1014.5,
    velocidadeVento: 8.0,
    direcaoVento: 90,
    precipitacaoMm: 0.4,
    temperaturaSolo: 23.0,
    deltaT: 3.4,
  },
  // 12:00 UTC (t-1h em relação às 13:00) — duas leituras na mesma hora para testar agregação
  {
    coletadoEm: '2026-11-14T12:15:00.000Z',
    temperaturaAr: 24.0,
    umidadeRelativa: 64.0,
    pressaoAtmosferica: 1014.0,
    velocidadeVento: 10.0,
    rajadaVento: 15.0,
    direcaoVento: 0,
    precipitacaoMm: 1.0,
    temperaturaSolo: 24.5,
    deltaT: 4.5,
  },
  {
    coletadoEm: '2026-11-14T12:45:00.000Z',
    temperaturaAr: 26.0,
    umidadeRelativa: 60.0,
    pressaoAtmosferica: 1013.0,
    velocidadeVento: 12.0,
    rajadaVento: 22.0,
    direcaoVento: 0,
    precipitacaoMm: 1.5,
    temperaturaSolo: 25.5,
    deltaT: 5.5,
  },
  // 13:00 UTC (hora atual t)
  {
    coletadoEm: '2026-11-14T13:30:00.000Z',
    temperaturaAr: 28.0,
    umidadeRelativa: 50.0,
    pressaoAtmosferica: 1011.5,
    velocidadeVento: 14.0,
    rajadaVento: 28.0,
    direcaoVento: 180,
    precipitacaoMm: 2.0,
    temperaturaSolo: 26.0,
    deltaT: 7.0,
  },
];

// Snapshots macro para 12:00 UTC e 13:00 UTC
const snapshots: SnapshotRecordInput[] = [
  {
    previsaoPara: '2026-11-14T12:00:00.000Z',
    fontePrevisao: 'OPEN_METEO',
    temperaturaPrevista: 23.0, // Real média às 12h = 25.0 -> erro = +2.0
    umidadePrevista: 65.0, // Real média às 12h = 62.0 -> erro = -3.0
    precipitacaoPrevistaMm: 1.5, // Real soma às 12h = 2.5 -> erro = +1.0
    velocidadeVentoPrevista: 9.0, // Real média às 12h = 11.0 -> erro = +2.0
    radiacaoSolarPrevista: 600,
  },
  {
    previsaoPara: '2026-11-14T13:00:00.000Z',
    fontePrevisao: 'OPEN_METEO',
    temperaturaPrevista: 27.0, // Real às 13h = 28.0 -> erro = +1.0
    umidadePrevista: 51.0, // Real às 13h = 50.0 -> erro = -1.0
    precipitacaoPrevistaMm: 0.0, // Real às 13h = 2.0 -> erro = +2.0
    velocidadeVentoPrevista: 14.0, // Real às 13h = 14.0 -> erro = 0.0
    radiacaoSolarPrevista: 750,
  },
];

const dataset = featureStore.buildPairedDatasetFromRecords(leituras, snapshots);

assert.equal(dataset.totalHorasObservadas, 4, 'Deve agregar em 4 horas distintas (10h, 11h, 12h, 13h)');
assert.equal(dataset.totalHorasPareadas, 2, 'Deve parear exatamente 2 horas (12h e 13h)');

const hora12 = dataset.registros[2];
assert.equal(hora12.horaUtc, '2026-11-14T12:00:00.000Z');
assert.equal(hora12.quantidadeLeituras, 2);
assert.equal(hora12.observado.temperaturaAr, 25.0, 'Temperatura média às 12h deve ser 25.0');
assert.equal(hora12.observado.pressaoAtmosferica, 1013.5, 'Pressão média às 12h deve ser 1013.5');
assert.equal(hora12.observado.rajadaVentoMax, 22.0, 'Rajada máxima às 12h deve ser 22.0');
assert.equal(hora12.observado.precipitacaoMm, 2.5, 'Precipitação somada às 12h deve ser 2.5 mm');

const hora13 = dataset.registros[3];
assert.equal(hora13.horaUtc, '2026-11-14T13:00:00.000Z');
assert.equal(hora13.features.dpDt1h, -2.0, 'dP/dt 1h (1011.5 - 1013.5) deve ser -2.0 hPa');
assert.equal(hora13.features.dpDt3h, -3.5, 'dP/dt 3h (1011.5 - 1015.0) deve ser -3.5 hPa');
assert.equal(hora13.features.chuvaAcumulada1h, 2.0, 'Chuva 1h às 13h deve ser 2.0 mm');
assert.equal(hora13.features.chuvaAcumulada6h, 4.9, 'Chuva acumulada 6h deve somar 0.0 + 0.4 + 2.5 + 2.0 = 4.9 mm');
assert.equal(hora13.features.gradienteSoloAr, -2.0, 'Gradiente solo-ar (26.0 - 28.0) deve ser -2.0 °C');
assert.equal(hora13.features.ventoU, 0, 'u para vento 180° deve ser 0');
assert.equal(hora13.features.ventoV, 14, 'v para vento 180° (14 km/h) deve ser +14');
assert.ok(hora13.features.lags.tMenos1h !== null, 'Lag t-1h deve existir');
assert.ok(hora13.features.lags.tMenos3h !== null, 'Lag t-3h deve existir');
assert.equal(hora13.features.lags.tMenos6h, null, 'Lag t-6h deve ser null');

// Validar métricas consolidadas (erros de temperatura: +2.0 e +1.0 -> Bias = 1.5, MAE = 1.5, RMSE = sqrt(2.5) ≈ 1.581)
assert.equal(dataset.metricasAcuracia.temperatura.amostras, 2);
assert.equal(dataset.metricasAcuracia.temperatura.bias, 1.5);
assert.equal(dataset.metricasAcuracia.temperatura.mae, 1.5);
assert.equal(dataset.metricasAcuracia.temperatura.rmse, 1.581);

// Erros de umidade: -3.0 e -1.0 -> Bias = -2.0, MAE = 2.0, RMSE = sqrt(5) ≈ 2.236
assert.equal(dataset.metricasAcuracia.umidade.bias, -2.0);
assert.equal(dataset.metricasAcuracia.umidade.mae, 2.0);
assert.equal(dataset.metricasAcuracia.umidade.rmse, 2.236);

console.log('Métricas de Acurácia Calculadas:', JSON.stringify(dataset.metricasAcuracia, null, 2));
console.log('\n✅ Todos os testes do FeatureStoreService passaram com sucesso!');
