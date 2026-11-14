import { z } from 'zod';

// Validação para cadastrar uma nova cultura/safra
export const CreateCropSchema = z.object({
  tipo: z.string().min(2, 'O tipo da cultura deve ter no mínimo 2 caracteres (ex: SOJA, MILHO)'),
  estadioAtual: z.string().min(1, 'Informe o estádio fenológico atual (ex: VE, V4, R1)'),
  produtividadeEsperada: z.number().positive('A produtividade esperada deve ser maior que zero'),
  dataPlantio: z.coerce.date({
    errorMap: () => ({ message: 'Data de plantio inválida' }),
  }),
  talhaoId: z.string().uuid('Identificador de talhão inválido (deve ser UUID)').nullable().optional(),
});

// Validação para atualização: todos os campos são opcionais
export const UpdateCropSchema = CreateCropSchema.partial();

// Validação de rota que recebe apenas o ID da cultura (:id)
export const CropIdParamSchema = z.object({
  id: z.string().uuid('Identificador de cultura inválido (deve ser UUID)'),
});

// Validação de rota aninhada que recebe o ID da propriedade e o ID da cultura
export const PropertyCropParamsSchema = z.object({
  propertyId: z.string().uuid('Identificador de propriedade inválido (deve ser UUID)'),
  cropId: z.string().uuid('Identificador de cultura inválido (deve ser UUID)').optional(),
});

// Tipos TypeScript inferidos a partir dos esquemas
export type CreateCropInput = z.infer<typeof CreateCropSchema>;
export type UpdateCropInput = z.infer<typeof UpdateCropSchema>;
export type CropIdParam = z.infer<typeof CropIdParamSchema>;
export type PropertyCropParams = z.infer<typeof PropertyCropParamsSchema>;