import { z } from 'zod';

export const RegisterSchema = z.object({
  nome: z.string().min(3, "Nome deve ter ao menos 3 caracteres"),
  email: z.string().email("E-mail inválido"),
  senha: z.string().min(6, "Senha deve ter no mínimo 6 caracteres"),
  telefone: z.string().optional(),
  tipo: z.enum(["PRODUTOR", "TECNICO", "ADMIN"]).default("PRODUTOR")
});

export const LoginSchema = z.object({
  email: z.string().email("E-mail inválido"),
  senha: z.string().min(1, "A senha é obrigatória")
});