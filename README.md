# 🌱 Clima Safra — Plataforma de Inteligência Agroclimática

Plataforma e API integrada para produtores rurais e engenheiros agrônomos, focada em monitoramento climático de precisão, gestão territorial de talhões, balanço hídrico sequencial diário, acompanhamento fenológico por Graus-Dia Acumulados (GDA), janelas operacionais de pulverização e interface **Desktop + Mobile-First** para uso em campo.

> Para detalhes exaustivos sobre arquitetura, cálculos agronômicos, regras de negócio e contratos REST, consulte o [Documento de Especificações (ESPECIFICACOES.md)](./ESPECIFICACOES.md).

---

## 🚀 Tecnologias e Bibliotecas

### Backend (Implementado)
- **Node.js** & **TypeScript** (Strict Mode, ES Modules)
- **Express.js** — Roteamento RESTful e middlewares modulares
- **Prisma ORM** — Modelagem e persistência type-safe
- **PostgreSQL** — Banco relacional configurado em `prisma/schema.prisma`
- **JWT (`jsonwebtoken`)** & **bcryptjs** — Autenticação stateless e segurança multi-tenant
- **Zod** — Validação rigorosa de schemas e contratos de entrada
- **Open-Meteo API** — Telemetria agrometeorológica histórica e de previsão
- **Nodemailer** — Disparo de boletins executivos diários em HTML
- **node-cron** — Agendamento de tarefas periódicas

### Frontend — Desktop & Mobile-First (Implementado)
- **HTML5 Semântico** & **Vanilla JavaScript Modular** (`public/index.html`, `public/js/`)
- **Tailwind CSS** (via CDN) + **CSS Responsivo Modular** (`public/css/mobile-shell.css`, `mobile-fields.css`, `mobile-management.css`) com temas Claro e Noturno
- **Leaflet.js** & **Leaflet.draw** — Gestão espacial e desenho interativo de polígonos GeoJSON
- **Turf.js** — Validação geométrica e cálculo geodésico de área em hectares
- **Chart.js** — Curvas hídricas de 22 dias (ARM vs. CAD) e tendências climáticas
- **Módulo de Impressão Executiva A4** — Padrão preto sólido (`#000000`) de alto contraste e layout sem cortes

### Telemetria IoT & IA Meteorológica (Planejado — Fase 10)
- **Ingestão IoT**: Webhook HTTP/REST autenticado por API Key da estação e suporte futuro a broker **MQTT**
- **Séries Temporais**: Extensão **TimescaleDB** (Hypertables) ou particionamento mensal no PostgreSQL
- **Machine Learning**: Pipeline Python / ONNX com **XGBoost / LightGBM** para *Nowcasting* (0–6h) e *AI Downscaling / MOS* (1–14 dias)

---

## 📂 Estrutura do Projeto

```text
├── prisma/
│   └── schema.prisma                # Modelos PostgreSQL: Usuario, PropriedadeRural, Talhao, CulturaAgricola
├── public/
│   ├── css/
│   │   ├── mobile-fields.css        # Estilos da aba de talhões e balanço hídrico mobile
│   │   ├── mobile-management.css    # Estilos de gestão de propriedades e culturas mobile
│   │   └── mobile-shell.css         # Shell mobile, abas de operações, alertas e tema escuro
│   ├── js/
│   │   ├── bootstrap.js             # Inicialização da camada mobile e sincronização com estado global
│   │   ├── config/
│   │   │   └── api.config.js        # Configuração base de endpoints da API
│   │   ├── services/
│   │   │   ├── agroclimate.service.js # Balanço hídrico, fenologia, janelas operacionais e boletim diário
│   │   │   ├── api.service.js       # Cliente HTTP autenticado com JWT
│   │   │   ├── auth.service.js      # Autenticação e sessão no cliente
│   │   │   ├── crop.service.js      # CRUD de culturas agrícolas
│   │   │   ├── field.service.js     # CRUD de talhões
│   │   │   └── property.service.js  # CRUD de propriedades rurais
│   │   └── ui/
│   │       ├── mobile-crops.js      # UI mobile de culturas, estádios e vínculo com talhão
│   │       ├── mobile-fields.js     # UI mobile de talhões, mapa/GeoJSON e status hídrico
│   │       ├── mobile-properties.js # UI mobile de propriedades rurais
│   │       └── mobile-shell.js      # Navegação mobile, Operações 24h/7d, Alertas e envio de boletim
│   └── index.html                   # Frontend SPA principal (Desktop + container Mobile-First)
├── src/
│   ├── config/                      # Configurações globais e cliente Prisma (prisma.ts)
│   ├── controllers/                 # Controladores HTTP (auth, property, field, crop)
│   ├── middlewares/                 # Autenticação JWT (auth.middleware.ts)
│   ├── routes/                      # Rotas REST (/v1/auth, /v1/properties, /v1/fields, /v1/crops)
│   ├── schemas/                     # Schemas de validação Zod
│   ├── services/                    # Weather, WaterBalance, Phenology, OperationalWindow, DailyReport, Email
│   ├── app.ts                       # Configuração da aplicação Express e arquivos estáticos
│   └── server.ts                    # Inicialização do servidor HTTP
├── ESPECIFICACOES.md                # Documentação técnica e especificação completa do sistema
├── .env.example                     # Exemplo de variáveis de ambiente
├── package.json
└── tsconfig.json
```

---

## ⚙️ Como Executar

### 1. Instalar dependências

```bash
npm install
```

### 2. Configurar variáveis de ambiente

Crie o arquivo `.env` na raiz do projeto com base no `.env.example` (ajuste `DATABASE_URL` para sua instância PostgreSQL e defina `JWT_SECRET`):

```bash
cp .env.example .env
```

### 3. Sincronizar o banco de dados

```bash
npx prisma db push
```

### 4. Iniciar o servidor em desenvolvimento

```bash
npm run dev
```

Outros scripts disponíveis:
- `npx tsc --noEmit` — Checagem estática de tipos TypeScript
- `npm run build` — Compilação para `dist/`
- `npm start` — Execução em produção (`node dist/server.js`)

O sistema estará acessível em **`http://localhost:3333`**.

---

## 📡 Principais Endpoints da API

### Autenticação (`/v1/auth`)
- `POST /v1/auth/register` — Cadastro de usuário
- `POST /v1/auth/login` — Autenticação e emissão de token JWT

### Propriedades Rurais (`/v1/properties`)
- `GET /v1/properties` — Listar propriedades do usuário
- `POST /v1/properties` — Cadastrar nova propriedade rural
- `GET /v1/properties/:id` — Detalhes da propriedade
- `GET /v1/properties/:id/operational-windows` — Janelas de pulverização (24h) e tráfego de maquinário (7 dias)
- `GET /v1/properties/:id/daily-report` — Boletim agroclimático diário consolidado
- `POST /v1/properties/:id/send-daily-report-email` — Disparo do boletim executivo por e-mail

### Talhões & Gestão Territorial (`/v1/fields`)
- `POST /v1/fields/propriedade/:propertyId` — Cadastro de talhão com textura de solo, CAD e GeoJSON
- `GET /v1/fields/propriedade/:propertyId` — Listar talhões da fazenda
- `GET /v1/fields/:id/water-balance` — Balanço Hídrico Sequencial de 22 dias (15 passados + 7 futuros)

### Culturas & Fenologia (`/v1/crops`)
- `POST /v1/crops/propriedade/:propertyId` — Cadastro de cultura agrícola vinculada à propriedade e opcionalmente a um talhão (`talhaoId`)
- `GET /v1/crops/propriedade/:propertyId` — Listar culturas da fazenda (com talhão vinculado)
- `GET /v1/crops/:id/phenology` — Acompanhamento fenológico por GDA, ciclo e estimativa de colheita

### Mini-Estações IoT & Telemetria *(Planejado — Fase 10)*
- `POST /v1/stations` — Cadastro e provisionamento de mini-estação meteorológica vinculada à propriedade/talhão
- `GET /v1/stations/propriedade/:propertyId` — Listagem e status de conectividade/bateria das estações
- `POST /v1/telemetry/ingest` — Ingestão autenticada de pacotes de telemetria (15 min + eventos críticos)
- `GET /v1/stations/:id/readings` — Série temporal de leituras reais e grandezas derivadas

---

## 🌦️ Mini-Estações IoT & Modelo Próprio de Meteorologia (IA Hiperlocal)

Para superar a limitação de grade espacial dos modelos globais (9 km a 25 km no GFS/ECMWF) e construir um **ativo proprietário de previsão hiperlocal por fazenda e talhão**, o projeto contempla a integração de mini-estações agrometeorológicas em campo associadas a um pipeline próprio de Machine Learning.

### 1. Variáveis Coletadas e Derivadas

| Origem | Variáveis | Finalidade Agronômica e Preditiva |
| :--- | :--- | :--- |
| **Sensores Atmosféricos** | Temperatura do ar ($T$), Umidade Relativa ($UR$), Pressão Atmosférica ($P$) | Dinâmica térmica, variação barométrica ($\Delta P/\Delta t$) para chuva iminente e conforto fenológico |
| **Vento e Precipitação** | Velocidade média do vento, Velocidade da rajada, Direção do vento ($^\circ$), Volume (mm) e Intensidade de chuva (mm/h) | Controle de deriva em pulverização, recarga real de água no solo e gatilhos de tempestade |
| **Radiação e Solo** | Radiação solar ($R_s$ em $\text{W/m}^2$), Umidade do solo e Temperatura do solo ($T_{\text{solo}}$) | Inferência de cobertura de nuvens, taxa real de evapotranspiração e condição de semeadura/trafegabilidade |
| **Variáveis Derivadas (Motor Termodinâmico)** | **$\Delta T$ (Delta T)**, **VPD (Déficit de Pressão de Vapor)**, **Ponto de Orvalho ($T_{\text{dew}}$)**, **Sensação Térmica** e **Graus-Dia Acumulados (GDA)** | Liberação segura de calda de pulverização ($\Delta T$ entre $2^\circ\text{C}$ e $8^\circ\text{C}$), estresse estomático (VPD), alerta de geada/molhamento foliar e avanço fenológico real |

### 2. Estratégia de Periodicidade (Duas Camadas + Event-Driven)

A coleta foi desenhada para equilibrar **autonomia energética (painel solar 5W–10W + bateria)**, **baixo tráfego de dados móveis (< 10 MB/mês por estação)** e **alta resolução para IA e operação agrícola**:

```mermaid
flowchart TD
    S["Amostragem no Hardware (a cada 2s–10s)\n• Anemômetro captura rajada máxima\n• Pluviômetro conta pulsos contínuos"] --> A{"Evento Crítico Detectado?\n• Início de chuva ≥ 0,2 mm\n• Rajada > 35 km/h\n• Queda ΔP > 1,5 hPa/10 min"}
    A -- Não --> T["Agregação & Envio Padrão\na cada 15 minutos (96 leituras/dia)"]
    A -- Sim --> E["Disparo Imediato Event-Driven\nPacote de alerta em tempo real para o backend"]
```

- **Amostragem no Hardware (2s a 10s)**: leitura contínua nos pinos do microcontrolador para não perder picos instantâneos de rajada de vento nem pulsos individuais de chuva.
- **Envio Agregado Padrão (15 minutos)**: padrão WMO/INMET (96 pacotes/dia; ~35.000 registros/ano por estação). Fornece granularidade suficiente para interromper pulverizações a tempo e permite agregação horária exata para pareamento com modelos globais.
- **Modo Event-Driven**: acordar e transmitir imediatamente fora da janela de 15 minutos ao detectar início de chuva ($\ge 0{,}2\text{ mm}$), rajada acima de $35\text{ km/h}$ ou queda barométrica brusca ($\Delta P > 1{,}5\text{ hPa}$ em $10\text{ min}$).

### 3. Arquitetura do Modelo Próprio de IA

Em vez de simular circulação atmosférica global do zero, a plataforma combina duas estratégias complementares com **XGBoost / LightGBM**:

1. **Nowcasting (Curto Prazo: 0 a 6 horas)**
   - **Objetivo**: Prever início de chuva, rajadas críticas, saída da janela ideal de $\Delta T$/VPD e queda de temperatura nas próximas horas usando séries de 15 minutos da própria estação.
2. **AI Downscaling / MOS — *Model Output Statistics* (Médio Prazo: 1 a 14 dias)**
   - **Objetivo**: Usar a previsão bruta global/regional (Open-Meteo / ECMWF / GFS) como base e treinar um modelo que aprende o **viés sistemático local** de cada microclima (relevo, altitude, corpos d'água e cobertura vegetal).

#### Definição de Features ($X$) e Labels ($y$)

- **Labels ($y$ no horizonte $t + h$, ex.: $+1\text{h}, +3\text{h}, +6\text{h}, +24\text{h}$)**:
  - Precipitação real ocorrida (mm e classificação binária de chuva);
  - Velocidade média e rajada máxima de vento;
  - Temperatura do ar, Ponto de Orvalho, $\Delta T$ e VPD futuros;
  - Umidade do solo futura no talhão.
- **Features ($X$ no instante $t$)**:
  - **Lags e Dinâmica Barométrica**: $P_t, P_{t-1\text{h}}, P_{t-3\text{h}}$ e gradiente $dP/dt$; taxas de variação de temperatura e umidade.
  - **Vetores de Vento**: decomposição trigonométrica $u = -V \cdot \sin(\theta)$ e $v = -V \cdot \cos(\theta)$ (evita descontinuidade em $0^\circ/360^\circ$).
  - **Energia e Solo**: radiação solar medida vs. máxima teórica para o horário (proxy de nebulosidade), gradiente térmico solo-ar ($T_{\text{solo}} - T_{\text{ar}}$) e chuva acumulada em 1h, 6h, 24h e 7d.
  - **Sazonalidade Cíclica e Geografia**: $\sin/\cos$ da hora do dia e do dia do ano, latitude, longitude e altitude.
  - **Previsão Macro Pareada**: previsão do Open-Meteo gravada para o mesmo instante $t + h$ (para modelos MOS).

### 4. Extensão Proposta no Banco de Dados (`prisma/schema.prisma`)

Para suportar séries temporais e o pareamento entre previsão macro e medição real (*ground truth*), serão adicionados três modelos principais:

- **`EstacaoMeteorologica` (`estacoes_meteorologicas`)**: cadastro de hardware (`identificador`, `modelo`, `apiKeyHash`, coordenadas, altitude, vínculo com `PropriedadeRural` e opcionalmente `Talhao`, status/último contato).
- **`LeituraMeteorologica` (`leituras_meteorologicas`)**: série temporal indexada por `(estacaoId, coletadoEm)` armazenando medições brutas, flag `tipoEnvio` (`PERIODICO_15M` | `EVENTO_CRITICO`) e cálculos termodinâmicos ($\Delta T$, VPD, ponto de orvalho, sensação térmica).
- **`SnapshotPrevisaoMacro` (`snapshots_previsao_macro`)**: registros horários com o que o Open-Meteo previu para a coordenada da estação, permitindo calcular MAE/RMSE e treinar modelos MOS sem *data leakage*.

---

## 🗺️ Roadmap e Plano de Implementação

### Fases Concluídas ✅
- [x] **Fase 1**: Autenticação segura JWT e gestão de propriedades rurais com geolocalização.
- [x] **Fase 2**: Integração meteorológica via Open-Meteo (histórico e previsão).
- [x] **Fase 3**: Modelagem do Balanço Hídrico Sequencial Thornthwaite-Mather (22 dias) e CAD por textura de solo.
- [x] **Fase 4**: Modelagem fenológica por Graus-Dia Acumulados (GDA) para Soja e Milho.
- [x] **Fase 5**: Janelas Operacionais de Pulverização (24h com $\Delta T$) e tráfego de maquinário agrícola (7 dias).
- [x] **Fase 6**: Delimitação territorial com Leaflet.js, desenho de talhões, importação GeoJSON e status hídrico no mapa.
- [x] **Fase 7**: Painel técnico com stepper fenológico, previsão de colheita por GDA e gráficos Chart.js.
- [x] **Fase 8**: Boletim Diário Consolidado por e-mail HTML e impressão executiva A4 em alto contraste.
- [x] **Fase 9**: Interface **Mobile-First** completa em campo (gestão de propriedades, talhões, culturas com vínculo de `talhaoId`, aba Operações 24h/7d e aba Alertas + Relatório Diário).

---

### Fase 10 — Plano de Implementação: Mini-Estações IoT & IA Meteorológica Própria 🚀

#### Etapa 10.1 — Banco de Dados & Séries Temporais ✅
- [x] Adicionar os models `EstacaoMeteorologica`, `LeituraMeteorologica` e `SnapshotPrevisaoMacro` em `prisma/schema.prisma`.
- [x] Aplicar índices compostos `(estacaoId, coletadoEm)` e preparar estrutura para séries temporais e particionamento no PostgreSQL.

#### Etapa 10.2 — API de Ingestão IoT & Motor Termodinâmico ✅
- [x] Criar rotas e controladores de provisionamento (`/v1/stations`) e ingestão (`POST /v1/telemetry/ingest`) autenticada por chave da estação (`x-station-key`).
- [x] Implementar o `ThermodynamicsService` para validar pacotes e calcular automaticamente $\Delta T$ (Stull 2011), VPD, Ponto de Orvalho e Sensação Térmica a cada leitura recebida.
- [x] Tratar pacotes `EVENTO_CRITICO` (chuva $\ge 0{,}2\text{ mm}$, rajada $> 35\text{ km/h}$, queda barométrica) com diagnóstico agroclimático instantâneo.

#### Etapa 10.3 — Coleta Pareada (*Ground Truth vs. Forecast*) & *Feature Store* ✅
- [x] Configurar job horário via `node-cron` (`ForecastSnapshotService`) salvando snapshots futuros do Open-Meteo (incluindo radiação solar) na tabela `snapshots_previsao_macro` para cada estação ativa.
- [x] Construir pipeline (`FeatureStoreService`) de agregação de leituras de 15 min para base horária, geração automática de *features* (lags $t-1\text{h}, t-3\text{h}, t-6\text{h}$, $dP/dt$, vetores de vento $u,v$, acumulados de chuva e gradiente solo-ar) e métricas de erro (MAE, RMSE, Bias).
- [x] Integrar modelo de **estação única transparente** para pequenos produtores (0 ou 1 estação por propriedade) diretamente em `OperationalWindowService` com fallback automático para o Open-Meteo.

#### Etapa 10.4 — Treinamento & Serviço de Inferência (*Nowcasting* + *MOS*) ✅
- [x] Criar script de treinamento em Python (`scripts/ml/train_mos_model.py`, compatível com XGBoost/LightGBM e solver Ridge harmônico nativo em Python) exportando artefatos JSON versionados (`models/mos_model_v1.json`).
- [x] Criar `HybridWeatherService` integrando histórico observado em campo, calibração MOS e *nowcasting* barométrico (0–6h) ao `OperationalWindowService`, `WaterBalanceService`, `CropService` e `DailyReportService` (além da rota `GET /v1/telemetry/property/:propertyId/forecast`) com *fallback* seguro para o Open-Meteo.

#### Etapa 10.5 — Indicador Enxuto de Estação Única (Desktop & Mobile) ✅
- [x] Exibir badge/indicador opcional de microclima real no painel da propriedade quando houver uma estação ativa vinculada (umidade do solo, VPD, $\Delta T$ medido e bateria), sem telas complexas de gerenciamento de frota (`public/index.html`, `public/js/ui/mobile-shell.js` e `public/css/mobile-shell.css`).

---

### Fases Futuras (Fases 11 a 13) 🔭
- [ ] **Fase 11: Mensageria Ativa WhatsApp**: Integração com Evolution API / Twilio para envio matinal do boletim agroclimático e alertas instantâneos de gatilhos *Event-Driven* (geada, chuva súbita, rajada) diretamente no WhatsApp do produtor.
- [ ] **Fase 12: Sensoriamento Remoto por Satélite**: Integração com imagens multiespectrais Sentinel-2 para cálculo de índices de vegetação (NDVI e NDRE) cruzados com a umidade real medida no solo pelas estações.
- [ ] **Fase 13: Gestão Financeira da Safra**: Módulo de custos operacionais por talhão, registro de defensivos aplicados e estimativa de margem/faturamento por produtividade.

---

## 🔑 Credenciais de Teste
- **E-mail**: `carlos@fazenda.com.br` *(ou `carlos.produtor@fazenda.com`)*
- **Senha**: `123456`
