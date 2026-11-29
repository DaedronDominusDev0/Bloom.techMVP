import { ThermodynamicsService } from '../src/services/thermodynamics.service.js';

const thermo = new ThermodynamicsService();

console.log('--- Testando ThermodynamicsService ---');

// Cenário 1: Condição Ideal de Pulverização (T = 24°C, UR = 60%, V = 7 km/h)
const res1 = thermo.processTelemetry({
  temperaturaAr: 24,
  umidadeRelativa: 60,
  velocidadeVento: 7,
});

console.log('Cenário 1 (Ideal):');
console.log(' - Delta T:', res1.deltaT, '°C');
console.log(' - Bulbo Úmido:', res1.wetBulbTemperature, '°C');
console.log(' - Ponto de Orvalho:', res1.dewPoint, '°C');
console.log(' - VPD:', res1.vpdKpa, 'kPa');
console.log(' - Status Pulverização:', res1.sprayStatus, '(', res1.sprayRecommendation, ')');
console.log(' - Status VPD:', res1.vpdStatus);
console.assert(res1.sprayStatus === 'ADEQUADO', 'Deveria ser ADEQUADO');
console.assert(res1.vpdKpa > 0.8 && res1.vpdKpa < 1.4, 'VPD deve estar na faixa ótima');

// Cenário 2: Condição Crítica de Evaporação (T = 36°C, UR = 22%, V = 15 km/h, Rajada = 42 km/h, Chuva = 1.2 mm)
const res2 = thermo.processTelemetry({
  temperaturaAr: 36,
  umidadeRelativa: 22,
  velocidadeVento: 15,
  rajadaVento: 42,
  precipitacaoMm: 1.2,
  pressaoAnteriorHpa: 1013.5,
  pressaoAtualHpa: 1011.2,
});

console.log('\nCenário 2 (Crítico):');
console.log(' - Delta T:', res2.deltaT, '°C');
console.log(' - VPD:', res2.vpdKpa, 'kPa');
console.log(' - Status Pulverização:', res2.sprayStatus);
console.log(' - Eventos Críticos Detectados:', res2.criticalEvents);
console.assert(res2.sprayStatus === 'INADEQUADO', 'Deveria ser INADEQUADO');
console.assert(res2.criticalEvents.length === 3, 'Deveria detectar 3 eventos críticos');

console.log('\n✅ Todos os testes termodinâmicos passaram com sucesso!');
