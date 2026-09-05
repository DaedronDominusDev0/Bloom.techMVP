# 🌱 Clima Safra - API

API backend para a plataforma **Clima Safra**, desenvolvida para auxílio a produtores e técnicos agrícolas no monitoramento de condições climáticas, propriedades rurais e culturas agrícolas.

---

Para detalhes aprofundados sobre arquitetura, modelo conceitual de banco de dados, regras de negócio, requisitos funcionais e roadmap, consulte o [Documento de Especificações](file:///c:/Users/carlo/OneDrive/Documentos/PROJETOS/Clima_Safra/ESPECIFICACOES.md).

---

## 🚀 Tecnologias

- **Node.js** & **TypeScript**
- **Express** - Framework web rápido e minimalista
- **Prisma ORM** - Modelagem e persistência de dados
- **SQLite** (configurável para PostgreSQL)
- **JWT (JSON Web Token)** & **bcryptjs** - Autenticação e segurança
- **Zod** - Validação de esquemas e dados de entrada

---

## 📂 Estrutura do Projeto

```text
├── prisma/
│   ├── schema.prisma       # Modelos do banco de dados (Usuario, PropriedadeRural, CulturaAgricola)
│   └── dev.db              # Banco SQLite local (ignorado pelo git)
├── src/
│   ├── config/             # Configurações globais e cliente Prisma
│   ├── controllers/        # Controladores de requisições HTTP
│   ├── middlewares/        # Middlewares de autenticação e validação
│   ├── routes/             # Definição das rotas da API
│   ├── schemas/            # Schemas de validação Zod
│   ├── services/           # Regras de negócio
│   ├── app.ts              # Configuração da aplicação Express
│   └── server.ts           # Inicialização do servidor HTTP
├── .env.example            # Exemplo de variáveis de ambiente
├── package.json
└── tsconfig.json
```

---

## ⚙️ Como Executar

### 1. Clonar o repositório e instalar dependências

```bash
git clone https://github.com/casaube/clima_safra.git
cd clima_safra
npm install
```

### 2. Configurar variáveis de ambiente

Crie um arquivo `.env` na raiz do projeto baseado no `.env.example`:

```bash
cp .env.example .env
```

### 3. Executar as migrações do Prisma

```bash
npx prisma db push
# ou npx prisma migrate dev
```

### 4. Iniciar o servidor em modo desenvolvimento

```bash
npm run dev
```

O servidor estará rodando em `http://localhost:3333`.

---

## 📡 Principais Rotas

- `GET /health` - Verificação de status da API
- `POST /v1/auth/register` - Registro de novo usuário (produtor/técnico/admin)
- `POST /v1/auth/login` - Autenticação e geração de token JWT
- `GET /v1/properties` - Listagem de propriedades rurais cadastradas
- `POST /v1/properties` - Cadastro de nova propriedade rural
