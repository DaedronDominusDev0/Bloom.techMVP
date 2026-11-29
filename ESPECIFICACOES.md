# 📋 Documento de Especificação do Projeto — Clima Safra

---

## 1. Visão Geral do Sistema

### 1.1 Contexto e Problema
A produtividade agrícola brasileira está intrinsecamente ligada à variabilidade climática. Eventos extremos como veranicos, secas prolongadas, geadas e chuvas excessivas causam perdas financeiras expressivas a produtores e cooperativas. Para mitigar esses riscos, produtores rurais e técnicos agrônomos necessitam de ferramentas precisas que unam dados georreferenciados de propriedades rurais, delimitação territorial de talhões, monitoramento fenológico de culturas e inteligência climática em tempo real.

### 1.2 Objetivo
O **Clima Safra** é uma plataforma e API integrada focada em inteligência agroclimática e gestão territorial de precisão. Ela permite:
- O cadastramento e gestão territorial de fazendas e **talhões delimitados via mapa interativo ou importação de arquivos GeoJSON**.
- O acompanhamento fenológico de culturas agrícolas baseado em **Graus-Dia Acumulados (GDA)** com previsão de dias restantes para cada marco e colheita estimada.
- O cálculo do **Balanço Hídrico Sequencial diário (Thornthwaite-Mather)** abrangendo 22 dias (15 dias históricos observados + 7 dias de previsão).
- O diagnóstico horário das **Janelas Operacionais de Pulverização (24h)** e status de tráfego de colheitadeiras/tratores.
- A geração e envio de **Boletins Agroclimáticos Diários Consolidados** por e-mail e com motor de impressão otimizado para papel/PDF em alto contraste.

### 1.3 Público-Alvo
- **Produtores Rurais**: Visualização rápida de condições climáticas, status hídrico de talhões, janelas de pulverização e previsão de colheita.
- **Técnicos Agrícolas / Agrônomos**: Acompanhamento técnico com KPIs de GDA, curvas de retenção de água no solo (ARM vs CAD), recomendações de irrigação suplementar e boletins executivos.
- **Cooperativas e Seguradoras**: Análise de risco climático regional e acompanhamento do ciclo de safra.
- **Administradores**: Gestão global da plataforma e parâmetros agronômicos.

---

## 2. Arquitetura do Software

O sistema adota uma arquitetura modular em camadas (**Layered Architecture**) no backend com TypeScript/Express/Prisma e uma Single-Page Application (SPA) responsiva no frontend com suporte a temas Claro/Noturno e visualização geoespacial com Leaflet.js e gráficos Chart.js.

```text
               ┌─────────────────────────────────────────────────────────┐
               │              Frontend (Index.html / SPA)                │
               │  • Leaflet.js & Leaflet.draw (Mapas e Polígonos GeoJSON)│
               │  • Turf.js (Cálculo Geodésico de Áreas em Hectares)    │
               │  • Chart.js (Dinâmica Hídrica 22d e Gráficos Semanais)  │
               │  • Tailwind CSS & FontAwesome (Tema Claro / Noturno)    │
               │  • Módulo de Impressão Executiva A4 (Padrão Preto)      │
               └────────────────────────────┬────────────────────────────┘
                                            │ HTTP / REST (JSON) + JWT
                                            ▼
               ┌─────────────────────────────────────────────────────────┐
               │                   Express Application                   │
               ├─────────────────────────────────────────────────────────┤
               │ Middlewares (CORS, Auth JWT, Logger HTTP, Error Handler)│
               ├─────────────────────────────────────────────────────────┤
               │                         Routes                          │
               │   • /v1/auth        • /v1/properties                    │
               │   • /v1/crops       • /v1/fields                        │
               ├─────────────────────────────────────────────────────────┤
               │                Controllers & Zod Schemas                │
               ├─────────────────────────────────────────────────────────┤
               │               Serviços Especializados                   │
               │   • WeatherService            • PhenologyService        │
               │   • WaterBalanceService       • OperationalWindowService│
               │   • DailyReportService        • EmailService            │
               │   • PropertyService           • FieldService            │
               │   • CropService               • AuthService             │
               ├─────────────────────────────────────────────────────────┤
               │                    Prisma ORM Client                    │
               └────────────────────────────┬────────────────────────────┘
                                            │ SQL Type-Safe
                                            ▼
               ┌─────────────────────────────────────────────────────────┐
               │               Banco de Dados (SQLite / PG)              │
               │   • usuarios                  • propriedades_rurais     │
               │   • talhoes                   • culturas_agricolas      │
               └─────────────────────────────────────────────────────────┘
```

### 2.1 Camadas do Sistema
1. **Routes (`src/routes/`)**: Mapeamento das rotas RESTful protegidas por autenticação e organizadas por recurso (`auth`, `properties`, `crops`, `fields`).
2. **Middlewares (`src/middlewares/`)**: Autenticação via JWT (`authMiddleware`), interceptação de erros e logging estruturado de requisições.
3. **Controllers (`src/controllers/`)**: Recepção dos parâmetros HTTP, validação com schemas Zod e retorno com códigos HTTP padronizados.
4. **Schemas (`src/schemas/`)**: Contratos tipados e regras de validação em tempo de execução via Zod.
5. **Services (`src/services/`)**: Regras de negócio, cálculos agrometeorológicos (GDA, Thornthwaite-Mather, Delta T), integrações externas (Open-Meteo, Nodemailer) e operações de banco via Prisma.
6. **Data Layer (`prisma/schema.prisma` e `src/config/prisma.ts`)**: Modelagem relacional e tipagem segura de ponta a ponta.

---

## 3. Pilha Tecnológica (Tech Stack)

### Backend
| Componente | Tecnologia | Finalidade |
| :--- | :--- | :--- |
| **Runtime** | Node.js (ES Modules) | Ambiente assíncrono de alto desempenho |
| **Linguagem** | TypeScript (Modo Strict) | Tipagem estática e segurança em tempo de compilação |
| **Framework Web** | Express.js | Roteamento REST e middlewares |
| **ORM / Banco** | Prisma ORM | Modelagem, migrações e consultas type-safe |
| **Bancos Suportados** | SQLite (dev) / PostgreSQL (prod) | Persistência de propriedades, talhões, culturas e usuários |
| **Validação** | Zod | Validação rigorosa de esquemas e dados de entrada |
| **Criptografia** | bcryptjs | Hashing unidirecional de senhas (salt 10) |
| **Autenticação** | JSON Web Tokens (jsonwebtoken) | Sessões stateless via Bearer Token |
| **Agrometeorologia** | Open-Meteo API | Telemetria meteorológica diária e horária com histórico e previsão |
| **Disparo de E-mails**| Nodemailer | Envio de relatórios diários em HTML responsivo diagramado |

### Frontend
| Componente | Tecnologia | Finalidade |
| :--- | :--- | :--- |
| **Estrutura** | HTML5 Semântico / SPA | Estrutura modular e acessível em [Index.html](file:///c:/Users/carlo/OneDrive/Documentos/PROJETOS/Clima_Safra/Index.html) |
| **Estilização** | Tailwind CSS (CDN) + Vanilla CSS | Design responsivo, tema noturno/claro e motor `@media print` |
| **Mapas & Geometria**| Leaflet.js + Leaflet.draw | Visualização geoespacial, desenho de vértices e visualização de polígonos |
| **Cálculo Espacial** | Turf.js (@turf/turf) | Validação de GeoJSON e cálculo de área geodésica em hectares |
| **Gráficos** | Chart.js | Curvas de balanço hídrico de 22 dias, gráficos de previsão e barras de chuva |
| **Ícones e Tipografia**| FontAwesome 6 + Google Fonts | Famílias tipográficas *Inter* e *Plus Jakarta Sans* |

---

## 4. Modelo de Dados e Banco de Dados

### 4.1 Diagrama Entidade-Relacionamento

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
                        ┌──────────────────────────────┴──────────────────────────────┐
                        │ 1:N                                                         │ 1:N
                        ▼                                                             ▼
             ┌──────────────────────┐                  N:1                 ┌──────────────────────┐
             │       TALHOES        │◀─────────────────────────────────────│  CULTURAS_AGRICOLAS  │
             ├──────────────────────┤                                      ├──────────────────────┤
             │ id (UUID) [PK]       │                                      │ id (UUID) [PK]       │
             │ nome                 │                                      │ propriedadeId [FK]   │
             │ areaHectares         │                                      │ talhaoId [FK, NULL]  │
             │ texturaSolo          │                                      │ tipo (SOJA, MILHO)   │
             │ cadPadrao (mm)       │                                      │ estadioAtual         │
             │ geometriaJson        │                                      │ produtividadeEsperada│
             │ propriedadeId [FK]   │                                      │ dataPlantio          │
             │ criadoEm             │                                      │ atualizadoEm         │
             │ atualizadoEm         │                                      └──────────────────────┘
             └──────────────────────┘
```

### 4.2 Dicionário de Dados

#### Tabela: `usuarios`
| Campo | Tipo | Nulo | Descrição / Regra |
| :--- | :--- | :--- | :--- |
| `id` | String (UUID) | Não | Chave primária gerada automaticamente |
| `nome` | String | Não | Nome completo do produtor ou técnico |
| `email` | String | Não | E-mail único utilizado para autenticação |
| `senhaHash` | String | Não | Hash bcrypt com fator de custo 10 |
| `telefone` | String | Sim | Telefone / WhatsApp para contato e alertas |
| `tipo` | String | Não | Perfil: `PRODUTOR`, `TECNICO` ou `ADMIN` |
| `criadoEm` | DateTime | Não | Data e hora de criação do usuário |

#### Tabela: `propriedades_rurais`
| Campo | Tipo | Nulo | Descrição / Regra |
| :--- | :--- | :--- | :--- |
| `id` | String (UUID) | Não | Identificador único da propriedade rural |
| `nome` | String | Não | Nome da fazenda / sítio |
| `latitude` | Float | Não | Coordenada geográfica da sede (-90.0 a 90.0) |
| `longitude` | Float | Não | Coordenada geográfica da sede (-180.0 a 180.0) |
| `areaHectares` | Float | Não | Área total da propriedade em hectares (> 0) |
| `cidade` | String | Não | Município da propriedade |
| `estado` | String | Não | UF com exatamente 2 letras maiúsculas |
| `usuarioId` | String (UUID) | Não | FK referenciando `usuarios(id)` com `onDelete: Cascade` |
| `criadoEm` | DateTime | Não | Data de cadastro |

#### Tabela: `talhoes`
| Campo | Tipo | Nulo | Descrição / Regra |
| :--- | :--- | :--- | :--- |
| `id` | String (UUID) | Não | Identificador único do talhão |
| `nome` | String | Não | Nome / identificação (ex: "Talhão 01 - Pivô Central") |
| `areaHectares` | Float | Não | Área calculada ou informada do talhão em hectares |
| `texturaSolo` | String | Não | Tipo de solo: `ARENOSO`, `MEDIO` ou `ARGILOSO` |
| `cadPadrao` | Float | Não | Capacidade de Água Disponível em mm (padrão: 60.0 mm) |
| `geometriaJson`| String | Sim | GeoJSON com o polígono georreferenciado (`Polygon` / `MultiPolygon`) |
| `propriedadeId`| String (UUID) | Não | FK referenciando `propriedades_rurais(id)` com `onDelete: Cascade` |
| `criadoEm` | DateTime | Não | Data de criação |
| `atualizadoEm` | DateTime | Não | Timestamp da última modificação |

#### Tabela: `culturas_agricolas`
| Campo | Tipo | Nulo | Descrição / Regra |
| :--- | :--- | :--- | :--- |
| `id` | String (UUID) | Não | Identificador único da cultura agrícola |
| `propriedadeId`| String (UUID) | Não | FK referenciando `propriedades_rurais(id)` com `onDelete: Cascade` |
| `talhaoId` | String (UUID) | Sim | FK referenciando `talhoes(id)` com `onDelete: SetNull` |
| `tipo` | String | Não | Espécie vegetal cultivada (`SOJA`, `MILHO`) |
| `estadioAtual` | String | Não | Estádio fenológico cadastrado (ex: `VE`, `V4`, `R1`, `R5`) |
| `produtividadeEsperada` | Float | Não | Produtividade estimada em sc/ha |
| `dataPlantio` | DateTime | Não | Data de semeadura/plantio da lavoura |
| `atualizadoEm` | DateTime | Não | Data da última atualização de manejo |

---

## 5. Especificação das APIs (Endpoints REST)

### 5.1 Autenticação (`/v1/auth`)

#### `POST /v1/auth/register`
Cadastra um novo usuário no sistema.
- **Body**: `{ "nome", "email", "senha", "telefone"?, "tipo" }`
- **Retorno 201**: Dados do usuário criado (sem o hash da senha).

#### `POST /v1/auth/login`
Autentica o usuário via e-mail e senha.
- **Body**: `{ "email", "senha" }`
- **Retorno 200**: `{ "usuario": { ... }, "token": "JWT_TOKEN" }`

---

### 5.2 Propriedades Rurais (`/v1/properties`) — Protegidas por Bearer Token

#### `GET /v1/properties`
Lista todas as fazendas do usuário logado, incluindo arrays aninhados de `talhoes` e `culturas`.

#### `POST /v1/properties`
Cadastra uma nova propriedade rural vinculada ao usuário logado.
- **Body**: `{ "nome", "latitude", "longitude", "areaHectares", "cidade", "estado" }`

#### `GET /v1/properties/:id`
Retorna dados detalhados de uma propriedade específica com seus talhões e culturas.

#### `PATCH /v1/properties/:id` ou `PUT /v1/properties/:id`
Atualiza dados cadastrais da propriedade.

#### `DELETE /v1/properties/:id`
Remove a fazenda e exclui em cascata seus talhões e culturas.

#### `GET /v1/properties/:id/operational-windows`
Calcula as janelas operacionais horárias das **próximas 24 horas**:
- Avaliação para pulverização: `ADEQUADO` (verde), `ATENCAO` (amarelo), `INADEQUADO` (vermelho) baseado em Delta T, vento, temperatura, umidade e chuva.
- Status de tráfego de maquinário pesado (tratores e colheitadeiras) baseado no acúmulo de chuvas recentes.

#### `GET /v1/properties/:id/daily-report`
Gera o **Boletim Agroclimático Diário Consolidado**:
- Alertas imediatos (risco de geada, chuva excessiva, estresse hídrico em talhões).
- Resumo do dia: temperaturas mín/máx, chuva prevista, $ET_0$ e saldo hídrico ($P - ET_0$).
- Janelas de pulverização das próximas 12h com diagnósticos técnicos.
- Previsão semanal de 7 dias com temperatura e precipitação.
- Balanço hídrico individualizado de todos os talhões.

#### `POST /v1/properties/:id/send-daily-report-email` *(ou alias `/daily-report/email`)*
Dispara o boletim agroclimático consolidado formatado em HTML para o e-mail informado (ou para o e-mail do usuário autenticado caso o campo seja omitido).
- **Body**: `{ "destinatario"?: "email@fazenda.com.br" }`

---

### 5.3 Gestão Territorial & Talhões (`/v1/fields`) — Protegidas por Bearer Token

#### `POST /v1/fields/propriedade/:propertyId`
Cadastra um novo talhão com tipo de solo, CAD e polígono georreferenciado opcional.
- **Body**: `{ "nome", "areaHectares", "texturaSolo", "cadPadrao", "geometriaJson"? }`

#### `GET /v1/fields/propriedade/:propertyId`
Lista todos os talhões pertencentes a uma fazenda.

#### `GET /v1/fields/:id`
Busca dados de um talhão específico.

#### `GET /v1/fields/:id/water-balance`
Calcula o **Balanço Hídrico Sequencial (Thornthwaite-Mather) de 22 dias**:
- Contempla **15 dias históricos observados + 7 dias de previsão meteorológica**.
- Retorna curva de armazenamento diário ($ARM$ em mm), chuva, $ET_0$, déficit hídrico, excedente e status cromático (`NORMAL`, `ATENCAO`, `CRITICO`).
- Retorna dados da cultura associada com análise fenológica detalhada por GDA.

#### `PATCH /v1/fields/:id` ou `PUT /v1/fields/:id`
Atualiza dados do talhão (nome, área, solo, CAD ou geometria GeoJSON).

#### `DELETE /v1/fields/:id`
Remove o talhão.

---

### 5.4 Culturas & Fenologia (`/v1/crops`) — Protegidas por Bearer Token

#### `POST /v1/crops/propriedade/:propertyId`
Cadastra uma nova cultura agrícola vinculada a uma fazenda e opcionalmente a um talhão.
- **Body**: `{ "tipo", "estadioAtual", "produtividadeEsperada", "dataPlantio", "talhaoId"? }`

#### `GET /v1/crops/propriedade/:propertyId`
Lista as culturas em campo da propriedade.

#### `GET /v1/crops/:id`
Obtém uma cultura específica.

#### `GET /v1/crops/:id/phenology`
Relatório fenológico completo por acúmulo térmico:
- Cálculo dos **Graus-Dia Acumulados (GDA)** desde a data de plantio.
- Porcentagem de progresso do ciclo biológico.
- Previsão de **dias restantes para o próximo estádio** e **dias restantes para a colheita**.
- **Data estimada de colheita** no calendário.
- Identificação de **fase crítica de déficit hídrico** (ex: floração R1 na soja).
- Relação completa de todos os estádios do ciclo com status (`CONCLUIDO`, `ATUAL`, `FUTURO`).

#### `PATCH /v1/crops/:id` ou `PUT /v1/crops/:id`
Atualiza estádio fenológico, produtividade esperada ou talhão associado.

#### `DELETE /v1/crops/:id`
Remove o registro da cultura.

---

## 6. Regras de Negócio e Cálculos Agroclimáticos

### RN01 — Unicidade de Identidade
Não é permitido o cadastro de dois usuários com o mesmo e-mail.

### RN02 — Segurança de Credenciais
Senhas com no mínimo 6 caracteres, armazenadas com hash `bcrypt` (fator 10).

### RN03 — Isolamento Multi-Tenant por Usuário
Usuários só visualizam, editam ou excluem propriedades, talhões e culturas que pertençam ao seu próprio `usuarioId`.

### RN04 — Balanço Hídrico Sequencial (Thornthwaite-Mather)
O armazenamento de água no solo ($ARM_i$) no dia $i$ é calculado recursivamente:
- $Saldo_i = P_i - ET_{0,i}$ (Precipitação menos Evapotranspiração).
- Se $Saldo_i \ge 0$: $ARM_i = \min(CAD, ARM_{i-1} + Saldo_i)$. O excedente ($EXC_i$) ocorre quando $ARM_{i-1} + Saldo_i > CAD$.
- Se $Saldo_i < 0$: O solo perde água por secamento exponencial: $ARM_i = ARM_{i-1} \cdot e^{\frac{Saldo_i}{CAD}}$. O déficit hídrico ($DEF_i$) é calculado como $ET_{0,i} - (ARM_{i-1} - ARM_i + P_i)$.
- **Classificação Cromática do Talhão**:
  - 🟢 **Verde / Normal**: $ARM > 55\% \times CAD$
  - 🟡 **Amarelo / Atenção**: $35\% \times CAD \le ARM \le 55\% \times CAD$
  - 🔴 **Vermelho / Crítico**: $ARM < 35\% \times CAD$ (Risco imediato de estresse hídrico severo).

### RN05 — Modelagem Fenológica e Graus-Dia Acumulados (GDA)
- O acúmulo térmico diário é dado por:
  $$GDA = \max\left(0, \frac{T_{max} + T_{min}}{2} - T_b\right)$$
- **Perfis Térmicos Calibrados**:
  - **Soja ($T_b = 10.0^\circ C$, Ciclo: 1.350 GDA)**:
    - `VE` (70 GDA, Emergência)
    - `V4` (350 GDA, 4º nó vegetativo)
    - `R1` (650 GDA, Início da Floração — **Fase Crítica**)
    - `R5` (950 GDA, Enchimento de Grãos — **Fase Crítica**)
    - `R7` (1.250 GDA, Maturação Fisiológica)
    - `R8 / Colheita` (1.350 GDA)
  - **Milho ($T_b = 10.0^\circ C$, Ciclo: 1.450 GDA)**:
    - `VE` (80 GDA, Emergência)
    - `V6` (400 GDA, 6 folhas)
    - `VT` (750 GDA, Pendoamento — **Fase Crítica**)
    - `R1` (850 GDA, Polinização — **Fase Crítica**)
    - `R3` (1.050 GDA, Grão leitoso — **Fase Crítica**)
    - `R6 / Colheita` (1.450 GDA)
- **Dias Restantes**: Calculados dividindo o GDA faltante pela taxa média regional ($\sim 13.5^\circ C\cdot\text{dia/dia}$).

### RN06 — Janelas Operacionais de Pulverização (Delta T)
- Avaliação horária da qualidade de pulverização:
  - **Ideal / Adequado (🟢)**: $\Delta T$ entre $2^\circ C$ e $8^\circ C$, vento entre $3$ e $10\text{ km/h}$, umidade relativa entre $50\%$ e $80\%$ e sem chuva.
  - **Atenção (🟡)**: $\Delta T$ entre $8^\circ C$ e $10^\circ C$ (risco moderado de evaporação de gotas) ou vento entre $10$ e $15\text{ km/h}$ (deriva moderada).
  - **Inadequado (🔴)**: Chuva presente, vento $> 15\text{ km/h}$ (deriva grave), vento $< 3\text{ km/h}$ (inversão térmica) ou $\Delta T > 10^\circ C$ (evaporação instantânea da calda).

### RN07 — Delimitação Territorial e Cálculo Geodésico
- A geometria do talhão deve ser armazenada em formato GeoJSON padrão (`Polygon` ou `MultiPolygon`).
- A área do talhão é calculada diretamente da malha de coordenadas geodésicas utilizando o algoritmo de esferoide do `Turf.js` ($\text{Área em ha} = \frac{\text{turf.area(geom)}}{10.000}$).

### RN08 — Relatório Impresso de Alta Legibilidade
- Na impressão (`window.print()`), todas as fontes, números, cabeçalhos de tabela e eixos de gráficos são renderizados estritamente em **preto sólido (`#000000`)**, garantindo máximo contraste e legibilidade no papel ou exportação para PDF.
- Todos os blocos estruturais contam com regras de `break-inside: avoid` para impedir que gráficos ou tabelas sejam partidos ao meio na transição de página.

---

## 7. Requisitos Não-Funcionais (RNF)

- **RNF01 - Segurança**: Sessões stateless com assinatura HMAC SHA-256 via JWT (`JWT_SECRET`).
- **RNF02 - Desempenho**: Tempo de resposta médio inferior a 200ms para consultas agroclimáticas em cache.
- **RNF03 - Portabilidade de Banco**: Compatível nativamente com SQLite para desenvolvimento local ágil e PostgreSQL para produção corporativa.
- **RNF04 - Responsividade e Acessibilidade**: Interface web totalmente adaptável a telas móveis, tablets e monitores ultrawide, com alternância de tema Claro e Noturno sem efeito FOUC.
- **RNF05 - Impressão Fiel A4**: Motor de impressão CSS com paginação desobstruída (sem scrollbars ou cortes) e diagramação executiva.

---

## 8. Roteiro de Evolução e Roadmap

### Fases Concluídas ✅
- [x] **Fase 1**: Autenticação segura JWT e gestão de propriedades rurais com geolocalização.
- [x] **Fase 2**: Integração meteorológica em tempo real via Open-Meteo com suporte a histórico e previsão.
- [x] **Fase 3**: Modelagem do Balanço Hídrico Sequencial Thornthwaite-Mather de 22 dias e CAD por tipo de solo.
- [x] **Fase 4**: Modelagem fenológica e cálculo térmico com Graus-Dia Acumulados (GDA) para Soja e Milho.
- [x] **Fase 5**: Interface interativa de Janelas Operacionais de Pulverização (24h) e tráfego de maquinário agrícola.
- [x] **Fase 6**: Delimitação territorial com Leaflet.js, modo desenho de talhões, importação GeoJSON e coloração por status hídrico.
- [x] **Fase 7**: Painel técnico com stepper fenológico visual, previsão de colheita por GDA e gráfico temporal hídrico Chart.js (22 dias).
- [x] **Fase 8**: Boletim Diário Consolidado com disparo executivo por e-mail e layout de impressão otimizado em preto de alto contraste.
- [x] **Fase 9**: Interface **Mobile-First** completa em campo (cadastro/edição de propriedades, talhões e culturas vinculadas a talhões via `talhaoId`, aba Operações 24h/7d e aba Alertas + Relatório Diário).
- [x] **Fase 10: Mini-Estações Meteorológicas IoT & Modelo Próprio de Previsão por IA**:
  - **Sensores e Grandezas**: Coleta em campo de temperatura do ar, umidade relativa, pressão atmosférica, velocidade média e rajada de vento, direção do vento, volume/intensidade de chuva, radiação solar, temperatura e umidade do solo; cálculo automático de $\Delta T$, VPD (Déficit de Pressão de Vapor), Ponto de Orvalho, Sensação Térmica e GDA real.
  - **Periodicidade de Coleta**: Amostragem contínua no hardware a cada 2–10 segundos, agregação e envio padrão a cada **15 minutos** (96 leituras/dia), acrescida de disparos imediatos **Event-Driven** para início de chuva ($\ge 0{,}2\text{ mm}$), rajada de vento $> 35\text{ km/h}$ ou queda barométrica brusca ($\Delta P > 1{,}5\text{ hPa}/10\text{ min}$).
  - **Modelo de Dados (`prisma/schema.prisma`)**: Novas tabelas `estacoes_meteorologicas`, `leituras_meteorologicas` (séries temporais preparadas para TimescaleDB/particionamento) e `snapshots_previsao_macro` (pareamento *ground truth vs. forecast*).
  - **Premissa de Produto (Pequenos Produtores)**: Operação simplificada com **0 ou 1 estação por propriedade**. Quando houver uma estação ativa com leitura recente (últimos 60 min), os dados medidos em campo ($\Delta T$, VPD, vento, chuva, umidade do solo) substituem automaticamente a condição atual estimada em `/v1/properties/:id/operational-windows` (`fonteCondicaoAtual: "ESTACAO_LOCAL"`), mantendo *fallback* transparente para o Open-Meteo sem exigir interface complexa de múltiplas estações.
  - **Endpoints Implementados**: `/v1/stations` (provisionamento e status de hardware), `POST /v1/telemetry/ingest` (ingestão autenticada por chave da estação), `POST /v1/telemetry/snapshots/sync` (coleta pareada Open-Meteo), `GET /v1/telemetry/station/:stationId/dataset` (Feature Store com lags e métricas MAE/RMSE/Bias) e `GET /v1/telemetry/property/:propertyId/forecast` (previsão híbrida Open-Meteo + MOS + Nowcasting).
  - **Pipeline de ML Hiperlocal**: Modelos **Nowcasting (0–6h)** baseados nos lags da estação ($dP/dt$, vetores $u,v$ de vento, gradiente térmico) e modelos **AI Downscaling / MOS (1–14 dias)** com XGBoost/LightGBM e regressão harmônica regularizada para correção de viés local sobre previsões globais (Open-Meteo/ECMWF/GFS).
  - **Etapas de Entrega**:
    - [x] **10.1**: Schema Prisma (`EstacaoMeteorologica`, `LeituraMeteorologica`, `SnapshotPrevisaoMacro`) com índices de série temporal.
    - [x] **10.2**: API de Ingestão IoT (`/v1/stations`, `POST /v1/telemetry/ingest` com `x-station-key`) & Motor Termodinâmico ($\Delta T$ de Stull, VPD, Ponto de Orvalho, Sensação Térmica e Detecção de Eventos Críticos).
    - [x] **10.3**: Coleta Pareada & Feature Store (`ForecastSnapshotService` horário em `SnapshotPrevisaoMacro`, `FeatureStoreService` com lags $t-1\text{h}, t-3\text{h}, t-6\text{h}$, vetores $u,v$, métricas MAE/RMSE/Bias e fusão transparente na propriedade).
    - [x] **10.4**: Treinamento & Serviço Híbrido de Inferência (*Nowcasting* + *MOS*): `HybridWeatherService` integrando histórico diário observado em campo, calibração MOS bayesiana/harmônica e *nowcasting* barométrico ao `OperationalWindowService`, `WaterBalanceService`, `CropService` e `DailyReportService`, além do pipeline Python `scripts/ml/train_mos_model.py` com artefatos JSON versionados (`models/mos_model_v1.json`) e fallback seguro para Open-Meteo.
    - [x] **10.5**: Indicador Enxuto de Estação Única no Painel da Propriedade (exibição opcional de microclima em tempo real — $\Delta T$ medido, VPD, umidade/temperatura do solo e bateria — nos cards Desktop e Mobile quando houver estação ativa).

### Próximas Fases 🚀
- [ ] **Fase 11: Mensageria WhatsApp**: Integração com Evolution API / Twilio para envio matinal do resumo agroclimático e alertas instantâneos (geada, estresse hídrico e gatilhos *Event-Driven* das estações) diretamente no WhatsApp do produtor.
- [ ] **Fase 12: Sensoriamento Remoto por Satélite**: Integração com imagens multiespectrais do satélite Sentinel-2 para cálculo de índices de vegetação (NDVI e NDRE) por talhão cruzados com dados reais de solo.
- [ ] **Fase 13: Gestão Financeira da Safra**: Módulo de custos por talhão, defensivos aplicados e estimativa de faturamento por produtividade atingida.

---

## 9. Instruções de Implantação e Manutenção

### Variáveis de Ambiente Necessárias (`.env`)
```env
PORT=3333
JWT_SECRET=sua_chave_secreta_jwt_deve_ser_complexa
DATABASE_URL="file:./dev.db" # ou postgresql://usuario:senha@host:5432/climasafra

# Configuração de E-mail (Opcional - caso ausente, usa conta Ethereal para testes)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=seu_email@dominio.com
SMTP_PASS=sua_senha_de_app
SMTP_FROM="ClimaSafra <notificacoes@climasafra.com.br>"
```

### Comandos de Manutenção do Sistema
```bash
# Instalar dependências
npm install

# Atualizar esquema no banco sem criar arquivos de migração (Ambiente Dev)
npx prisma db push

# Gerar cliente tipado do Prisma após alterações no schema.prisma
npx prisma generate

# Executar servidor de desenvolvimento (recarga automática)
npm run dev

# Checagem estática rigorosa de tipos TypeScript
npx tsc --noEmit

# Abrir painel visual do banco de dados (Prisma Studio)
npx prisma studio
```

### Credenciais de Demonstração e Teste
- **E-mail**: `carlos@fazenda.com.br` *(ou `carlos.produtor@fazenda.com`)*
- **Senha Padrão**: `123456`
- **Ambiente**: Acesse [http://localhost:3333](http://localhost:3333) no navegador.
