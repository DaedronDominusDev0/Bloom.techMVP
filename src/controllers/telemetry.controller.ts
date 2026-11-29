import { Request, Response } from 'express';
import { TelemetryService } from '../services/telemetry.service.js';
import { ForecastSnapshotService } from '../services/forecast-snapshot.service.js';
import { FeatureStoreService } from '../services/feature-store.service.js';
import { HybridWeatherService } from '../services/hybrid-weather.service.js';
import {
  IngestTelemetrySchema,
  QueryTelemetrySchema,
  QueryDatasetSchema,
  PropertyForecastParamSchema,
  QueryHybridForecastSchema,
} from '../schemas/telemetry.schema.js';

const telemetryService = new TelemetryService();
const forecastSnapshotService = new ForecastSnapshotService();
const featureStoreService = new FeatureStoreService();
const hybridWeatherService = new HybridWeatherService();

export class TelemetryController {
  // POST /v1/telemetry/ingest (Autenticado via cabeçalho x-station-key ou Bearer)
  async ingest(req: Request, res: Response) {
    try {
      // 1. Obter a chave da estação do cabeçalho
      const headerKey = req.headers['x-station-key'] as string | undefined;
      const authHeader = req.headers.authorization;
      
      let stationKey = headerKey;
      if (!stationKey && authHeader?.startsWith('Bearer ')) {
        stationKey = authHeader.substring(7);
      }

      if (!stationKey) {
        return res.status(401).json({
          erro: 'Chave de estação não fornecida. Envie o cabeçalho "x-station-key" com a chave da sua estação.',
        });
      }

      // 2. Validar o payload recebido do dispositivo IoT
      const parsedBody = IngestTelemetrySchema.parse(req.body);

      // 3. Processar e persistir
      const resultado = await telemetryService.ingest(stationKey, parsedBody);
      return res.status(201).json(resultado);
    } catch (error: any) {
      if (error.message === 'CHAVE_ESTACAO_INVALIDA' || error.message === 'ESTACAO_NAO_AUTORIZADA') {
        return res.status(401).json({ erro: 'Estação meteorológica não autorizada ou chave inválida' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Telemetria inválida', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao processar ingestão de telemetria' });
    }
  }

  // GET /v1/telemetry/station/:stationId (Autenticado via JWT do produtor/técnico)
  async listByStation(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const stationId = req.params.stationId as string;
      const query = QueryTelemetrySchema.parse(req.query);

      const dados = await telemetryService.listTelemetry(stationId, usuarioId, query);
      return res.status(200).json(dados);
    } catch (error: any) {
      if (error.message === 'ESTACAO_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Estação meteorológica não encontrada ou não pertence às suas propriedades' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Parâmetros de consulta inválidos', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao buscar série temporal de telemetria' });
    }
  }

  // POST /v1/telemetry/snapshots/sync (Sincroniza snapshots futuros do Open-Meteo para estações do usuário)
  async syncSnapshots(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const resultado = await forecastSnapshotService.syncAllActiveStations(usuarioId);
      return res.status(200).json(resultado);
    } catch (error: any) {
      return res.status(500).json({
        erro: 'Erro interno ao sincronizar snapshots de previsão macro',
        detalhe: error.message,
      });
    }
  }

  // GET /v1/telemetry/station/:stationId/dataset (Dataset pareado + Feature Store + MAE/RMSE/Bias)
  async getStationDataset(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const stationId = req.params.stationId as string;
      const { horas } = QueryDatasetSchema.parse(req.query);

      const dataset = await featureStoreService.getStationDataset(stationId, usuarioId, horas);
      return res.status(200).json(dataset);
    } catch (error: any) {
      if (error.message === 'ESTACAO_NAO_ENCONTRADA') {
        return res.status(404).json({
          erro: 'Estação meteorológica não encontrada ou não pertence às suas propriedades',
        });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Parâmetros de consulta inválidos', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao gerar dataset pareado da estação' });
    }
  }

  // GET /v1/telemetry/property/:propertyId/forecast (Previsão híbrida Open-Meteo + MOS + Nowcasting)
  async getHybridForecast(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { propertyId } = PropertyForecastParamSchema.parse(req.params);
      const { pastDays, talhaoId } = QueryHybridForecastSchema.parse(req.query);

      const forecast = await hybridWeatherService.getForecastForProperty(
        propertyId,
        pastDays,
        talhaoId ?? null,
        usuarioId
      );

      return res.status(200).json(forecast);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Parâmetros inválidos', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao calcular previsão meteorológica híbrida' });
    }
  }
}
