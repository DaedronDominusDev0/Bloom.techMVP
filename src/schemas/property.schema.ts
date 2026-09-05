import { z } from 'zod';

export const CreatePropertySchema = z.object({
  nome: z.string().min(2, "Nome da fazenda é obrigatório"),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  areaHectares: z.number().positive("Área deve ser positiva"),
  cidade: z.string().min(2),
  estado: z.string().length(2, "UF deve conter exatamente 2 letras")
});