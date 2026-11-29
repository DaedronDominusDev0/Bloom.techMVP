import { Request, Response } from 'express';
import { FieldService } from '../services/field.service.js';
import {
    CreateFieldSchema,
    UpdateFieldSchema,
    FieldIdParamSchema,
    PropertyFieldParamsSchema,
} from '../schemas/field.schema.js';
import { WaterBalanceService } from '../services/water-balance.service.js';

const fieldService = new FieldService();
const waterBalanceService = new WaterBalanceService();

export class FieldController {
    // POST /v1/properties/:propertyId/fields
    async create(req: Request<{ propertyId: string }>, res: Response) {
        try {
            const usuarioId = (req as any).user.id as string;
            const { propertyId } = PropertyFieldParamsSchema.parse(req.params);
            const parsedBody = CreateFieldSchema.parse(req.body);

            const novoTalhao = await fieldService.create(propertyId as string, usuarioId, parsedBody);
            return res.status(201).json(novoTalhao);
        } catch (error: any) {
            if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
                return res.status(404).json({ erro: 'Propriedade não encontrada' });
            }
            if (error.errors) {
                return res.status(400).json({ erro: 'Dados inválidos', detalhes: error.errors });
            }
            return res.status(500).json({ erro: 'Erro interno ao cadastrar talhão' });
        }
    }

    // GET /v1/properties/:propertyId/fields
    async listByProperty(req: Request<{ propertyId: string }>, res: Response) {
        try {
            const usuarioId = (req as any).user.id as string;
            const { propertyId } = PropertyFieldParamsSchema.parse(req.params);

            const talhoes = await fieldService.listByProperty(propertyId as string, usuarioId);
            return res.status(200).json(talhoes);
        } catch (error: any) {
            if (error.message === 'PROPRIEDADE_NAO_ENCONTRADA') {
                return res.status(404).json({ erro: 'Propriedade não encontrada' });
            }
            return res.status(500).json({ erro: 'Erro interno ao listar talhões' });
        }
    }

    // GET /v1/fields/:id
    async getById(req: Request<{ id: string }>, res: Response) {
        try {
            const usuarioId = (req as any).user.id as string;
            const { id } = FieldIdParamSchema.parse(req.params);

            const talhao = await fieldService.findById(id as string, usuarioId);
            return res.status(200).json(talhao);
        } catch (error: any) {
            if (error.message === 'TALHAO_NAO_ENCONTRADO') {
                return res.status(404).json({ erro: 'Talhão não encontrado' });
            }
            return res.status(500).json({ erro: 'Erro interno ao buscar talhão' });
        }
    }

    // GET /v1/fields/:id/water-balance
    async getWaterBalance(req: Request<{ id: string }>, res: Response) {
        try {
            const usuarioId = (req as any).user.id as string;
            const { id } = FieldIdParamSchema.parse(req.params);

            const relatorio = await waterBalanceService.calculateForField(id as string, usuarioId);
            return res.status(200).json(relatorio);
        } catch (error: any) {
            if (error.message === 'TALHAO_NAO_ENCONTRADO') {
                return res.status(404).json({ erro: 'Talhão não encontrado' });
            }
            if (error.errors) {
                return res.status(400).json({ erro: 'ID inválido (deve ser UUID)', detalhes: error.errors });
            }
            return res.status(500).json({ erro: 'Erro ao calcular balanço hídrico do talhão' });
        }
    }

    // PATCH /v1/fields/:id
    async update(req: Request<{ id: string }>, res: Response) {
        try {
            const usuarioId = (req as any).user.id as string;
            const { id } = FieldIdParamSchema.parse(req.params);
            const parsedBody = UpdateFieldSchema.parse(req.body);

            const talhaoAtualizado = await fieldService.update(id as string, usuarioId, parsedBody);
            return res.status(200).json(talhaoAtualizado);
        } catch (error: any) {
            if (error.message === 'TALHAO_NAO_ENCONTRADO') {
                return res.status(404).json({ erro: 'Talhão não encontrado' });
            }
            if (error.errors) {
                return res.status(400).json({ erro: 'Dados inválidos', detalhes: error.errors });
            }
            return res.status(500).json({ erro: 'Erro interno ao atualizar talhão' });
        }
    }

    // DELETE /v1/fields/:id
    async delete(req: Request<{ id: string }>, res: Response) {
        try {
            const usuarioId = (req as any).user.id as string;
            const { id } = FieldIdParamSchema.parse(req.params);

            const resultado = await fieldService.delete(id as string, usuarioId);
            return res.status(200).json(resultado);
        } catch (error: any) {
            if (error.message === 'TALHAO_NAO_ENCONTRADO') {
                return res.status(404).json({ erro: 'Talhão não encontrado' });
            }
            return res.status(500).json({ erro: 'Erro interno ao remover talhão' });
        }
    }
}