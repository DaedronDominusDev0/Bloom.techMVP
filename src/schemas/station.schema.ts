import { z } from 'zod';

export const CreateStationSchema = z.object({
  identificador: z
    .string()
    .min(3, 'Identificador deve ter ao menos 3 caracteres')
    .max(50, 'Identificador deve ter no máximo 50 caracteres')
    .regex(/^[A-Za-z0-9_-]+$/, 'Identificador deve conter apenas letras, números, hífens ou underlines'),
  nome: z.string().min(3, 'Nome deve ter ao menos 3 caracteres').max(100),
  modelo: z.string().min(2, 'Modelo do hardware é obrigatório').max(50),
  propriedadeId: z.string().uuid('Identificador de propriedade inválido'),
  talhaoId: z.string().uuid('Identificador de talhão inválido').optional().nullable(),
  latitude: z.number().min(-90).max(90, 'Latitude deve estar entre -90 e 90'),
  longitude: z.number().min(-180).max(180, 'Longitude deve estar entre -180 e 180'),
  altitude: z.number().optional().nullable(),
});

export const UpdateStationSchema = z.object({
  nome: z.string().min(3).max(100).optional(),
  modelo: z.string().min(2).max(50).optional(),
  talhaoId: z.string().uuid().optional().nullable(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  altitude: z.number().optional().nullable(),
  ativo: z.boolean().optional(),
});

export const StationIdParamSchema = z.object({
  id: z.string().uuid('ID de estação inválido'),
});

export type CreateStationInput = z.infer<typeof CreateStationSchema>;
export type UpdateStationInput = z.infer<typeof UpdateStationSchema>;
