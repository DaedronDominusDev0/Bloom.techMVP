import { z } from 'zod';

export const TexturaSoloEnum = z.enum(['ARENOSO', 'MEDIO', 'ARGILOSO']);

// CAD típica agronômica estimada por textura do solo:
// Arenoso: ~30-40 mm/m | Médio: ~50-70 mm/m | Argiloso: ~80-100 mm/m
export const CAD_PADRAO_TEXTURA: Record<z.infer<typeof TexturaSoloEnum>, number> = {
    ARENOSO: 35.0,
    MEDIO: 60.0,
    ARGILOSO: 90.0,
};

export const CreateFieldSchema = z.object({
    nome: z.string().min(2, 'O nome ou código do talhão deve ter pelo menos 2 caracteres'),
    areaHectares: z.number().positive('A área do talhão deve ser maior que zero'),
    texturaSolo: TexturaSoloEnum.default('MEDIO'),
    cadPadrao: z.number().positive().optional(),
    geometriaJson: z.string().optional(), // Aceita a string de representação GeoJSON
});

export const UpdateFieldSchema = CreateFieldSchema.partial();

export const FieldIdParamSchema = z.object({
    id: z.string().uuid('ID do talhão inválido'),
});

export const PropertyFieldParamsSchema = z.object({
    propertyId: z.string().uuid('ID da propriedade inválido'),
});

export type CreateFieldInput = z.infer<typeof CreateFieldSchema>;
export type UpdateFieldInput = z.infer<typeof UpdateFieldSchema>;