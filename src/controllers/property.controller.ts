import { Request, Response } from 'express';
import { PropertyService } from '../services/property.service.js';
import {
  CreatePropertySchema,
  UpdatePropertySchema,
  PropertyIdParamSchema,
} from '../schemas/property.schema.js';
import { OperationalWindowService } from '../services/operational-window.service.js';
import { DailyReportService } from '../services/daily-report.service.js';

const propertyService = new PropertyService();
const operationalWindowService = new OperationalWindowService();
const dailyReportService = new DailyReportService();

export class PropertyController {
  // POST /v1/properties
  async create(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id;
      const parsedBody = CreatePropertySchema.parse(req.body);

      const novaPropriedade = await propertyService.create(parsedBody, usuarioId);
      return res.status(201).json(novaPropriedade);
    } catch (error: any) {
      if (error.errors) {
        return res.status(400).json({ erro: 'Dados inválidos', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao criar propriedade' });
    }
  }

  // GET /v1/properties
  async list(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id;
      const propriedades = await propertyService.findAllByUser(usuarioId);
      return res.status(200).json(propriedades);
    } catch (error: any) {
      return res.status(500).json({ erro: 'Erro interno ao buscar propriedades' });
    }
  }

  // GET /v1/properties/:id
  async getById(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id;
      const { id } = PropertyIdParamSchema.parse(req.params);

      const propriedade = await propertyService.findById(id as string, usuarioId);
      return res.status(200).json(propriedade);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido (deve ser UUID)', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao buscar propriedade' });
    }
  }

  // GET /v1/properties/:id/operational-windows
  async getOperationalWindows(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = PropertyIdParamSchema.parse(req.params);

      const report = await operationalWindowService.getOperationalWindows(id as string, usuarioId);
      return res.status(200).json(report);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido (deve ser UUID)', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro ao calcular janelas operacionais agroclimáticas' });
    }
  }

  // GET /v1/properties/:id/daily-report
  async getDailyReport(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = PropertyIdParamSchema.parse(req.params);

      const report = await dailyReportService.getDailyReport(id as string, usuarioId);
      return res.status(200).json(report);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido (deve ser UUID)', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro ao gerar relatório diário da propriedade' });
    }
  }

  // POST /v1/properties/:id/send-daily-report-email
  async sendDailyReportEmail(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id as string;
      const { id } = PropertyIdParamSchema.parse(req.params);
      const { emailDestinatario, destinatario } = req.body || {};

      const resultado = await dailyReportService.sendReportEmail(
        id as string,
        usuarioId,
        emailDestinatario || destinatario
      );

      return res.status(200).json(resultado);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada' });
      }
      if (error.message === 'EMAIL_USUARIO_NAO_ENCONTRADO') {
        return res.status(400).json({ erro: 'E-mail do usuário não localizado para envio' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido (deve ser UUID)', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro ao disparar e-mail do relatório diário', detalhe: error.message });
    }
  }

  // PATCH /v1/properties/:id
  async update(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id;
      const { id } = PropertyIdParamSchema.parse(req.params);
      const parsedBody = UpdatePropertySchema.parse(req.body);

      const propriedadeAtualizada = await propertyService.update(
        id as string,
        usuarioId,
        parsedBody
      );
      return res.status(200).json(propriedadeAtualizada);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'Dados inválidos', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao atualizar propriedade' });
    }
  }

  // DELETE /v1/properties/:id
  async delete(req: Request, res: Response) {
    try {
      const usuarioId = (req as any).user.id;
      const { id } = PropertyIdParamSchema.parse(req.params);

      const resultado = await propertyService.delete(id as string, usuarioId);
      return res.status(200).json(resultado);
    } catch (error: any) {
      if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
        return res.status(404).json({ erro: 'Propriedade não encontrada' });
      }
      if (error.errors) {
        return res.status(400).json({ erro: 'ID inválido (deve ser UUID)', detalhes: error.errors });
      }
      return res.status(500).json({ erro: 'Erro interno ao remover propriedade' });
    }
  }
}