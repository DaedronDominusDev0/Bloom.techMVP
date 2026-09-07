import { z } from 'zod';

// Validação para criação de propriedade
export const CreatePropertySchema = z.object({
  nome: z.string().min(3, 'O nome da propriedade deve ter no mínimo 3 caracteres'),
  latitude: z.number().min(-90).max(90, 'Latitude deve estar entre -90 e 90'),
  longitude: z.number().min(-180).max(180, 'Longitude deve estar entre -180 e 180'),
  areaHectares: z.number().positive('A área deve ser maior que zero'),
  cidade: z.string().min(2, 'Informe o nome da cidade'),
  estado: z.string().length(2, 'O estado deve ter exatamente 2 letras (ex: GO, MT, BA)'),
});

// Validação para atualização: todos os campos passam a ser opcionais
export const UpdatePropertySchema = CreatePropertySchema.partial();

// Validação dos parâmetros de rota que recebem :id
export const PropertyIdParamSchema = z.object({
  id: z.string().uuid('Identificador de propriedade inválido (deve ser UUID)'),
});

// Tipos TypeScript inferidos a partir dos esquemas
export type CreatePropertyInput = z.infer<typeof CreatePropertySchema>;
export type UpdatePropertyInput = z.infer<typeof UpdatePropertySchema>;
export type PropertyIdParam = z.infer<typeof PropertyIdParamSchema>;