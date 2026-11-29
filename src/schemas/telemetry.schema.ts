import { z } from 'zod';

export const IngestTelemetrySchema = z.object({
  coletadoEm: z.coerce.date().optional(),
  tipoEnvio: z.enum(['PERIODICO_15M', 'EVENTO_CRITICO']).default('PERIODICO_15M'),

  // Sensores Atmosféricos
  temperaturaAr: z.number().min(-40).max(65, 'Temperatura fora dos limites físicos (-40°C a 65°C)'),
  umidadeRelativa: z.number().min(0).max(100, 'Umidade relativa deve estar entre 0% e 100%'),
  pressaoAtmosferica: z.number().min(800).max(1100, 'Pressão barométrica fora de escala (hPa)').optional().nullable(),
  velocidadeVento: z.number().min(0).max(250, 'Velocidade do vento inválida (km/h)'),
  rajadaVento: z.number().min(0).max(300, 'Rajada de vento inválida (km/h)').optional().nullable(),
  direcaoVento: z.number().min(0).max(360, 'Direção do vento deve estar entre 0° e 360°').optional().nullable(),
  precipitacaoMm: z.number().min(0, 'Precipitação não pode ser negativa').default(0.0),
  intensidadeChuvaMmH: z.number().min(0).optional().nullable(),
  radiacaoSolar: z.number().min(0).max(2000, 'Radiação solar fora de limites terrestres (W/m²)').optional().nullable(),

  // Sensores de Solo
  temperaturaSolo: z.number().min(-20).max(60).optional().nullable(),
  umidadeSoloVwc: z.number().min(0).max(100).optional().nullable(),

  // Telemetria de Hardware
  bateriaVolts: z.number().min(0).max(30).optional().nullable(),
  tensaoPainelSolar: z.number().min(0).max(40).optional().nullable(),
  nivelSinalRssi: z.number().int().optional().nullable(),
});

export const QueryTelemetrySchema = z.object({
  limite: z.coerce.number().int().min(1).max(500).default(96), // 96 = 24h em leituras de 15min
  inicio: z.coerce.date().optional(),
  fim: z.coerce.date().optional(),
});

export const QueryDatasetSchema = z.object({
  horas: z.coerce.number().int().min(1).max(1440).default(168), // padrão: últimos 7 dias (168h)
});

export const PropertyForecastParamSchema = z.object({
  propertyId: z.string().uuid('ID de propriedade inválido (deve ser UUID)'),
});

export const QueryHybridForecastSchema = z.object({
  pastDays: z.coerce.number().int().min(0).max(30).default(0),
  talhaoId: z.string().uuid('ID de talhão inválido').optional(),
});

export type IngestTelemetryInput = z.infer<typeof IngestTelemetrySchema>;
export type QueryTelemetryInput = z.infer<typeof QueryTelemetrySchema>;
export type QueryDatasetInput = z.infer<typeof QueryDatasetSchema>;
export type QueryHybridForecastInput = z.infer<typeof QueryHybridForecastSchema>;
