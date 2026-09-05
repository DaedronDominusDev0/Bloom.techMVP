import { Request, Response } from 'express';
import { PropertyService } from '../services/property.service.js';
import { CreatePropertySchema } from '../schemas/property.schema.js';

const propertyService = new PropertyService();

export class PropertyController {
  async create(req: Request, res: Response): Promise<void> {
    try {
      const usuarioId = (req as any).usuarioId;
      const parsedBody = CreatePropertySchema.parse(req.body);
      const propriedade = await propertyService.create(usuarioId, parsedBody);
      res.status(201).json(propriedade);
    } catch (err: any) {
      res.status(400).json({ erro: err.message });
    }
  }

  async list(req: Request, res: Response): Promise<void> {
    try {
      const usuarioId = (req as any).usuarioId;
      const propriedades = await propertyService.listByUser(usuarioId);
      res.status(200).json(propriedades);
    } catch (err: any) {
      res.status(500).json({ erro: err.message });
    }
  }
}