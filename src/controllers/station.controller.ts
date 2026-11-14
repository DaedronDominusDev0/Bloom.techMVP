import { Request, Response } from 'express';
import { StationService } from '../services/station.service.js';
import {
  CreateStationSchema,
  UpdateStationSchema,
  StationIdParamSchema,
} from '../schemas/station.schema.js';

const stationService = new StationService();

export class StationController {
  // POST /v1/stations
  async create(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const parsedBody = CreateStationSchema.parse(req.body);

      const resultado = await stationService.create(usuarioId, parsedBody);
      return res.status(201).json(resultado);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada ou não pertence ao usuário' });
      }
      if (error.message === 'TALHAO_NAO_ENCONTRADO') {
        return res.status(404).json({ erro: 'Talhão não encontrado nesta propriedade' });
      }
      if (error.message === 'IDENTIFICADOR_JA_CADASTRADO') {
        return res.status(409).json({ erro: 'Já existe uma estação com este identificador' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Dados inválidos', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao provisionar estação meteorológica' });
    }
  }

  // GET /v1/stations/property/:propertyId
  async listByProperty(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const propertyId = req.params.propertyId as string;

      const estacoes = await stationService.listByProperty(propertyId, usuarioId);
      return res.status(200).json(estacoes);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada ou não pertence ao usuário' });
      }
      return res.status(500).json({ erro: 'Erro interno ao listar estações meteorológicas' });
    }
  }

  // GET /v1/stations/:id
  async findById(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = StationIdParamSchema.parse(req.params);

      const estacao = await stationService.findById(id, usuarioId);
      return res.status(200).json(estacao);
    } catch (error: any) {
      if (error.message === 'ESTACAO_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Estação meteorológica não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao buscar estação meteorológica' });
    }
  }

  // PUT /v1/stations/:id
  async update(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = StationIdParamSchema.parse(req.params);
      const parsedBody = UpdateStationSchema.parse(req.body);

      const atualizado = await stationService.update(id, usuarioId, parsedBody);
      return res.status(200).json(atualizado);
    } catch (error: any) {
      if (error.message === 'ESTACAO_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Estação meteorológica não encontrada' });
      }
      if (error.message === 'TALHAO_NAO_ENCONTRADO') {
        return res.status(404).json({ erro: 'Talhão não encontrado nesta propriedade' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Dados inválidos', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao atualizar estação meteorológica' });
    }
  }

  // DELETE /v1/stations/:id
  async delete(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = StationIdParamSchema.parse(req.params);

      await stationService.delete(id, usuarioId);
      return res.status(200).json({ mensagem: 'Estação meteorológica excluída com sucesso' });
    } catch (error: any) {
      if (error.message === 'ESTACAO_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Estação meteorológica não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao excluir estação meteorológica' });
    }
  }

  // POST /v1/stations/:id/regenerate-key
  async regenerateApiKey(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = StationIdParamSchema.parse(req.params);

      const resultado = await stationService.regenerateApiKey(id, usuarioId);
      return res.status(200).json(resultado);
    } catch (error: any) {
      if (error.message === 'ESTACAO_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Estação meteorológica não encontrada' });
      }
      return res.status(500).json({ erro: 'Erro ao regenerar chave da estação' });
    }
  }
}
