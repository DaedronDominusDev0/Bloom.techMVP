import { Request, Response } from 'express';
import { CropService } from '../services/crop.service.js';
import {
  CreateCropSchema,
  UpdateCropSchema,
  CropIdParamSchema,
  PropertyCropParamsSchema,
} from '../schemas/crop.schema.js';

const cropService = new CropService();

export class CropController {
  // POST /v1/properties/:propertyId/crops
  async create(req: Request<{ propertyId: string }>, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { propertyId } = PropertyCropParamsSchema.parse(req.params);
      const parsedBody = CreateCropSchema.parse(req.body);

      const novaCultura = await cropService.create(
        propertyId as string,
        usuarioId,
        parsedBody
      );

      return res.status(201).json(novaCultura);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada ou não pertence ao usuário' });
      }
      if (error.message === 'TALHAO_NAO_ENCONTRADO') {
        return res.status(404).json({ erro: 'Talhão não encontrado nesta propriedade' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Dados inválidos', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao cadastrar cultura agrícola' });
    }
  }

  // GET /v1/properties/:propertyId/crops
  async listByProperty(req: Request<{ propertyId: string }>, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { propertyId } = PropertyCropParamsSchema.parse(req.params);

      const culturas = await cropService.listByProperty(propertyId as string, usuarioId);
      return res.status(200).json(culturas);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Parâmetro inválido', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao listar culturas' });
    }
  }

  // GET /v1/crops/:id
  async getById(req: Request<{ id: string }>, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = CropIdParamSchema.parse(req.params);

      const cultura = await cropService.findById(id as string, usuarioId);
      return res.status(200).json(cultura);
    } catch (error: any) {
      if (error.message === 'CULTURA_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Cultura agrícola não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido (deve ser UUID)', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao buscar cultura' });
    }
  }

  // PATCH /v1/crops/:id
  async update(req: Request<{ id: string }>, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = CropIdParamSchema.parse(req.params);
      const parsedBody = UpdateCropSchema.parse(req.body);

      const culturaAtualizada = await cropService.update(
        id as string,
        usuarioId,
        parsedBody
      );

      return res.status(200).json(culturaAtualizada);
    } catch (error: any) {
      if (error.message === 'CULTURA_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Cultura agrícola não encontrada' });
      }
      if (error.message === 'TALHAO_NAO_ENCONTRADO') {
        return res.status(404).json({ erro: 'Talhão não encontrado nesta propriedade' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Dados inválidos', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao atualizar cultura' });
    }
  }

  // DELETE /v1/crops/:id
  async delete(req: Request<{ id: string }>, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = CropIdParamSchema.parse(req.params);

      const resultado = await cropService.delete(id as string, usuarioId);
      return res.status(200).json(resultado);
    } catch (error: any) {
      if (error.message === 'CULTURA_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Cultura agrícola não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido (deve ser UUID)', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao remover cultura' });
    }
  }

  // GET /v1/crops/:id/phenology
  async getPhenology(req: Request<{ id: string }>, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = CropIdParamSchema.parse(req.params);

      const relatorio = await cropService.getPhenologyReport(id as string, usuarioId);
      return res.status(200).json(relatorio);
    } catch (error: any) {
      if (error.message === 'CULTURA_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Cultura agrícola não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido (deve ser UUID)', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro ao calcular fenologia da cultura' });
    }
  }
}