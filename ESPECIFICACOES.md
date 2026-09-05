# 📋 Documento de Especificação do Projeto — Clima Safra

---

## 1. Visão Geral do Sistema

### 1.1 Contexto e Problema
A produtividade agrícola brasileira está intrinsecamente ligada à variabilidade climática. Eventos extremos como veranicos, secas prolongadas, geadas e chuvas excessivas causam perdas financeiras expressivas a produtores e cooperativas. Para mitigar esses riscos, produtores rurais e técnicos agrônomos necessitam de ferramentas precisas que unam dados georreferenciados de propriedades rurais, monitoramento de culturas agrícolas e inteligência climática em tempo real.

### 1.2 Objetivo
O **Clima Safra** é uma plataforma e API modular focada em gestão agroclimática. Ela permite:
- O cadastramento e gestão territorial de propriedades rurais com coordenadas geográficas exatas.
- O acompanhamento fenológico de culturas agrícolas (estádios vegetativos e reprodutivos, como R1, VT).
- A correlação entre previsões meteorológicas e o ciclo biológico de cada talhão/propriedade.
- Alertas preditivos de estresse hídrico e térmico para suporte à tomada de decisão no campo.

### 1.3 Público-Alvo
- **Produtores Rurais**: Visualização rápida de condições climáticas, risco de perda de safra e histórico de manejo.
- **Técnicos Agrícolas / Agrônomos**: Acompanhamento técnico de múltiplas propriedades, recomendações de plantio e pulverização.
- **Cooperativas e Seguradoras**: Análise agregada de risco climático por região.
- **Administradores**: Gestão global da plataforma e parâmetros do sistema.

---

## 2. Arquitetura do Software

O backend foi concebido sob o padrão arquitetural em camadas (**Layered Architecture**), priorizando separação de responsabilidades, manutenibilidade e facilidade de testes.

```text
               ┌───────────────────────────────┐
               │    Cliente (Web / Mobile)     │
               └──────────────┬────────────────┘
                              │ HTTP / REST (JSON)
                              ▼
               ┌───────────────────────────────┐
               │         Express App           │
               ├───────────────────────────────┤
               │ Middlewares (CORS, Auth JWT)  │
               ├───────────────────────────────┤
               │            Routes             │
               ├───────────────────────────────┤
               │   Controllers & Zod Schemas   │
               ├───────────────────────────────┤
               │      Services (Domínio)       │
               ├───────────────────────────────┤
               │       Prisma ORM Client       │
               └──────────────┬────────────────┘
                              ▼
               ┌───────────────────────────────┐
               │ Banco de Dados (SQLite / PG)  │
               └───────────────────────────────┘
```

### 2.1 Camadas do Sistema
1. **Routes (`src/routes/`)**: Mapeamento das URIs RESTful e direcionamento para os respectivos controladores e middlewares.
2. **Middlewares (`src/middlewares/`)**: Interceptação de requisições para autenticação via JWT, autorização por perfil de usuário e validações transversais.
3. **Controllers (`src/controllers/`)**: Recepção dos dados da requisição HTTP, acionamento do validador (Zod) e retorno da resposta formatada com código HTTP adequado.
4. **Schemas (`src/schemas/`)**: Definição declarativa dos contratos de entrada e validações de tipagem e limites de dados.
5. **Services (`src/services/`)**: Implementação das regras de negócio, cálculos agroclimáticos, hashing de credenciais e comunicação com o repositório de dados.
6. **Data Layer / ORM (`prisma/` e `src/config/prisma.ts`)**: Modelagem relacional gerenciada pelo Prisma ORM, garantindo tipagem forte de ponta a ponta (*Type-Safe*).

---

## 3. Pilha Tecnológica (Tech Stack)

| Componente | Tecnologia | Finalidade |
| :--- | :--- | :--- |
| **Runtime** | Node.js (ES Modules) | Ambiente de execução assíncrono de alto desempenho |
| **Linguagem** | TypeScript | Tipagem estática, segurança em tempo de compilação e produtividade |
| **Framework Web** | Express.js | Roteamento e orquestração de requisições HTTP |
| **ORM / Banco** | Prisma ORM | Modelagem, migrações e consultas type-safe ao banco de dados |
| **Bancos Suportados** | SQLite (dev) / PostgreSQL (prod) | Persistência relacional de dados transacionais e geográficos |
| **Validação** | Zod | Validação robusta de esquemas e payload em tempo de execução |
| **Criptografia** | bcryptjs | Hashing unidirecional seguro com salt para senhas de usuários |
| **Autenticação** | JSON Web Tokens (jsonwebtoken) | Sessões stateless via Bearer Tokens com expiração |
| **Execução em Dev** | tsx | Transpilação instantânea e recarregamento a quente (watch mode) |

---

## 4. Modelo de Dados e Banco de Dados

### 4.1 Diagrama Entidade-Relacionamento (Conceitual)

```text
 ┌──────────────────────┐        1:N        ┌──────────────────────┐
 │       USUARIOS       │───────────────────│  PROPRIEDADES_RURAIS │
 ├──────────────────────┤                   ├──────────────────────┤
 │ id (UUID) [PK]       │                   │ id (UUID) [PK]       │
 │ nome                 │                   │ nome                 │
 │ email (UNIQUE)       │                   │ latitude             │
 │ senhaHash            │                   │ longitude            │
 │ telefone             │                   │ areaHectares         │
 │ tipo (PRODUTOR...)   │                   │ cidade               │
 │ criadoEm             │                   │ estado (UF)          │
 └──────────────────────┘                   │ usuarioId [FK]       │
                                            │ criadoEm             │
                                            └──────────┬───────────┘
                                                       │ 1:N
                                                       ▼
                                            ┌──────────────────────┐
                                            │  CULTURAS_AGRICOLAS  │
                                            ├──────────────────────┤
                                            │ id (UUID) [PK]       │
                                            │ propriedadeId [FK]   │
                                            │ tipo (SOJA, MILHO)   │
                                            │ estadioAtual         │
                                            │ produtividadeEsperada│
                                            │ dataPlantio          │
                                            │ atualizadoEm         │
                                            └──────────────────────┘
```

### 4.2 Dicionário de Dados

#### Tabela: `usuarios`
| Campo | Tipo | Nulo | Descrição / Regra |
| :--- | :--- | :--- | :--- |
| `id` | String (UUID) | Não | Chave primária gerada automaticamente |
| `nome` | String | Não | Nome completo do usuário (min: 3 caracteres) |
| `email` | String | Não | E-mail único utilizado para autenticação |
| `senhaHash` | String | Não | Hash bcrypt com fator de custo 10 |
| `telefone` | String | Sim | Telefone / WhatsApp para notificações |
| `tipo` | String | Não | Perfil: `PRODUTOR`, `TECNICO` ou `ADMIN` |
| `criadoEm` | DateTime | Não | Data e hora de criação do registro |

#### Tabela: `propriedades_rurais`
| Campo | Tipo | Nulo | Descrição / Regra |
| :--- | :--- | :--- | :--- |
| `id` | String (UUID) | Não | Identificador único da propriedade |
| `nome` | String | Não | Nome fantasia da fazenda / sítio |
| `latitude` | Float | Não | Coordenada geográfica (-90.0 a 90.0) |
| `longitude` | Float | Não | Coordenada geográfica (-180.0 a 180.0) |
| `areaHectares` | Float | Não | Área total cultivável em hectares (> 0) |
| `cidade` | String | Não | Município onde se localiza a propriedade |
| `estado` | String | Não | Sigla da Unidade Federativa (exatamente 2 letras) |
| `usuarioId` | String (UUID) | Não | Chave estrangeira referenciando `usuarios(id)` |
| `criadoEm` | DateTime | Não | Data de cadastro |

#### Tabela: `culturas_agricolas`
| Campo | Tipo | Nulo | Descrição / Regra |
| :--- | :--- | :--- | :--- |
| `id` | String (UUID) | Não | Identificador único da cultura / talhão |
| `propriedadeId`| String (UUID) | Não | FK referenciando `propriedades_rurais(id)` |
| `tipo` | String | Não | Espécie cultivada (ex: `SOJA`, `MILHO`) |
| `estadioAtual` | String | Não | Estádio fenológico atual (ex: `VE`, `V4`, `R1`, `R5`) |
| `produtividadeEsperada` | Float | Não | Meta estimada em sacas/hectare |
| `dataPlantio` | DateTime | Não | Data de semeadura |
| `atualizadoEm` | DateTime | Não | Timestamp da última atualização de manejo |

---

## 5. Especificação das APIs (Endpoints REST)

### 5.1 Rotas Públicas

#### `GET /health`
Verifica se a API e seus serviços estão operacionais.
- **Resposta 200 OK**:
  ```json
  {
    "status": "ClimaSafra API Online",
    "timestamp": "2026-09-05T16:50:00.000Z"
  }
  ```

#### `POST /v1/auth/register`
Cadastra um novo usuário na plataforma.
- **Corpo da Requisição**:
  ```json
  {
    "nome": "Carlos Silva",
    "email": "produtor@fazenda.com.br",
    "senha": "senhaSegura123",
    "telefone": "+5511999998888",
    "tipo": "PRODUTOR"
  }
  ```
- **Respostas**:
  - `201 Created`: Retorna dados do usuário (exceto senhaHash).
  - `400 Bad Request`: E-mail já cadastrado ou validação Zod falhou.

#### `POST /v1/auth/login`
Autentica o usuário e retorna o token de acesso.
- **Corpo da Requisição**:
  ```json
  {
    "email": "produtor@fazenda.com.br",
    "senha": "senhaSegura123"
  }
  ```
- **Respostas**:
  - `200 OK`:
    ```json
    {
      "usuario": {
        "id": "c1f7b884-8840-42ec-a0f1-90a880948bf8",
        "nome": "Carlos Silva",
        "email": "produtor@fazenda.com.br",
        "tipo": "PRODUTOR"
      },
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
    }
    ```
  - `401 Unauthorized`: Credenciais incorretas.

---

### 5.2 Rotas Protegidas (Exigem Header `Authorization: Bearer <token>`)

#### `GET /v1/properties`
Lista todas as propriedades rurais pertencentes ao usuário autenticado, incluindo suas respectivas culturas.
- **Resposta 200 OK**:
  ```json
  [
    {
      "id": "e305e9ce-5309-4ce4-ba91-36f9479b1fc2",
      "nome": "Fazenda Boa Esperança",
      "latitude": -12.9714,
      "longitude": -45.5422,
      "areaHectares": 1250.5,
      "cidade": "Luís Eduardo Magalhães",
      "estado": "BA",
      "usuarioId": "c1f7b884-8840-42ec-a0f1-90a880948bf8",
      "criadoEm": "2026-09-05T12:00:00.000Z",
      "culturas": [
        {
          "id": "93acff24-2c99-4d69-8be7-59bca40277fa",
          "tipo": "SOJA",
          "estadioAtual": "R1",
          "produtividadeEsperada": 65.0,
          "dataPlantio": "2026-10-15T00:00:00.000Z"
        }
      ]
    }
  ]
  ```

#### `POST /v1/properties`
Cadastra uma nova propriedade rural vinculada ao usuário logado.
- **Corpo da Requisição**:
  ```json
  {
    "nome": "Fazenda Santa Maria",
    "latitude": -16.3285,
    "longitude": -48.9534,
    "areaHectares": 850,
    "cidade": "Anápolis",
    "estado": "GO"
  }
  ```
- **Respostas**:
  - `201 Created`: Objeto da propriedade recém-criada.
  - `400 Bad Request`: Validação Zod inválida (coordenadas fora do range, UF com tamanho incorreto, área negativa).
  - `401 Unauthorized`: Token ausente, inválido ou expirado.

---

## 6. Regras de Negócio (RN)

1. **RN01 - Unicidade de Identidade**: Não é permitido o cadastro de dois usuários com o mesmo endereço de e-mail.
2. **RN02 - Segurança de Credenciais**: Senhas devem conter no mínimo 6 caracteres e nunca serem salvas em texto puro, sendo obrigatório o uso de hash bcrypt com salt 10.
3. **RN03 - Isolamento de Dados por Usuário**: Um usuário do tipo `PRODUTOR` só pode visualizar e modificar propriedades e culturas vinculadas ao seu próprio `usuarioId`.
4. **RN04 - Validação Geográfica**: As coordenadas de latitude devem estar entre `-90.0` e `90.0`, e longitude entre `-180.0` e `180.0`. A área cultivável deve ser estritamente positiva.
5. **RN05 - Integridade Referencial em Cascata**: A exclusão de uma propriedade rural deve remover em cascata todas as culturas agrícolas vinculadas a ela (`onDelete: Cascade`).

---

## 7. Requisitos Não-Funcionais (RNF)

- **RNF01 - Segurança**: Toda rota protegida exige autenticação via JWT com chave configurada em variável de ambiente (`JWT_SECRET`).
- **RNF02 - Desempenho**: Tempo médio de resposta dos endpoints de consulta inferior a 150ms sob carga nominal.
- **RNF03 - Portabilidade de Banco**: O esquema Prisma deve manter compatibilidade entre SQLite para prototipação ágil e PostgreSQL para ambientes produtivos com dados espaciais (PostGIS).
- **RNF04 - Tratamento de Erros Padronizado**: Respostas de falha de validação ou regras de negócio devem sempre retornar JSON contendo a mensagem de erro apropriada e o respectivo status HTTP (400, 401, 403, 404, 500).

---

## 8. Roteiro de Evolução e Próximas Fases (Roadmap)

### Fase 2: Módulo Agroclimático
- [ ] Integração com APIs meteorológicas abertas (ex: Open-Meteo, INMET, CPTEC) utilizando a latitude/longitude de cada propriedade.
- [ ] Criação do endpoint `GET /v1/properties/:id/weather` retornando previsão diária e horária:
  - Temperatura máxima, mínima e média
  - Precipitação acumulada (mm) e probabilidade de chuva
  - Umidade relativa do ar e velocidade do vento
  - Radiação solar e evapotranspiração de referência (ETo)

### Fase 3: Monitoramento de Culturas e Alertas
- [ ] Rotas de CRUD para `CulturaAgricola` (`/v1/properties/:id/crops`).
- [ ] Motor de cálculo de **Graus-Dia Acumulados (GDA)** para prever transição de estádios fenológicos.
- [ ] Serviço de alertas automáticos (Webhooks, E-mail e WhatsApp via Twilio/Evolution API) para avisar sobre geada iminente, veranico ou janelas ideais de pulverização.

### Fase 4: Inteligência e Sensoriamento Remoto
- [ ] Integração de índices de vegetação (NDVI, NDRE) obtidos via imagens do satélite Sentinel-2.
- [ ] Relatórios automatizados em PDF com balanço hídrico climatológico.

---

## 9. Instruções de Implantação e Manutenção

### Variáveis de Ambiente Necessárias
```env
PORT=3333
JWT_SECRET=sua_chave_secreta_jwt_deve_ser_complexa
DATABASE_URL="file:./dev.db" # ou postgresql://usuario:senha@host:5432/climasafra
```

### Comandos de Manutenção do Banco
```bash
# Atualizar esquema no banco sem criar arquivos de migração (Dev)
npx prisma db push

# Gerar cliente tipado do Prisma após mudanças no schema.prisma
npx prisma generate

# Abrir painel visual do banco de dados (Prisma Studio)
npx prisma studio
```
