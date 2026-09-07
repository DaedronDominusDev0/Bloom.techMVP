# 🌱 Clima Safra — Plataforma de Inteligência Agroclimática

Plataforma e API integrada para produtores e engenheiros agrônomos, focada em monitoramento climático de precisão, gestão territorial de talhões, balanço hídrico sequencial diário, acompanhamento fenológico por Graus-Dia Acumulados (GDA) e janelas operacionais de pulverização.

---

Para detalhes exaustivos sobre a arquitetura do sistema, cálculos agronômicos, regras de negócio, contratos de API e roadmap de evolução, consulte o [Documento de Especificações (ESPECIFICACOES.md)](./ESPECIFICACOES.md).

---

## 🚀 Tecnologias e Bibliotecas

### Backend
- **Node.js** & **TypeScript** (Strict Mode)
- **Express.js** — Roteamento RESTful e middlewares modulares
- **Prisma ORM** — Modelagem e persistência type-safe
- **SQLite** (ambiente local) / **PostgreSQL** (produção)
- **JWT (JSON Web Token)** & **bcryptjs** — Autenticação e segurança multi-tenant
- **Zod** — Validação rigorosa de schemas e dados de entrada
- **Open-Meteo API** — Telemetria agrometeorológica histórica e de previsão
- **Nodemailer** — Disparo de boletins executivos diários em HTML

### Frontend (SPA Integrada)
- **HTML5 Semântico** & **Vanilla JavaScript**
- **Tailwind CSS** (via CDN) + **CSS Customizado** com temas Claro e Noturno
- **Leaflet.js** & **Leaflet.draw** — Gestão espacial e desenho interativo de polígonos
- **Turf.js** — Validação geométrica e cálculo geodésico de área em hectares
- **Chart.js** — Curvas hídricas de 22 dias (ARM vs CAD) e tendências climáticas
- **Módulo de Impressão Executiva A4** — Padrão preto sólido (`#000000`) de alto contraste e layout sem cortes

---

## 📂 Estrutura do Projeto

```text
├── prisma/
│   ├── schema.prisma       # Modelos: Usuario, PropriedadeRural, Talhao, CulturaAgricola
│   └── dev.db              # Banco SQLite local
├── public/
│   └── index.html          # Frontend SPA servido na raiz (http://localhost:3333)
├── src/
│   ├── config/             # Configurações globais e cliente Prisma
│   ├── controllers/        # Controladores HTTP (Auth, Property, Field, Crop)
│   ├── middlewares/        # Autenticação JWT e logging HTTP
│   ├── routes/             # Definição das rotas REST (/v1/auth, /v1/properties, /v1/fields, /v1/crops)
│   ├── schemas/            # Schemas de validação Zod
│   ├── services/           # Regras de negócio (Weather, WaterBalance, Phenology, OperationalWindow, DailyReport, Email)
│   ├── app.ts              # Configuração da aplicação Express e arquivos estáticos
│   └── server.ts           # Inicialização do servidor HTTP
├── ESPECIFICACOES.md       # Documentação técnica e especificação completa do sistema
├── .env.example            # Exemplo de variáveis de ambiente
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

Crie o arquivo `.env` na raiz do projeto com as credenciais necessárias:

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

O sistema estará acessível em **`http://localhost:3333`**.

---

## 📡 Principais Endpoints da API

### Autenticação
- `POST /v1/auth/register` — Cadastro de usuário
- `POST /v1/auth/login` — Autenticação e emissão de token JWT

### Propriedades Rurais
- `GET /v1/properties` — Listar propriedades do usuário
- `POST /v1/properties` — Cadastrar nova propriedade rural
- `GET /v1/properties/:id` — Detalhes da propriedade
- `GET /v1/properties/:id/operational-windows` — Janelas de pulverização (24h) e tráfego de maquinário
- `GET /v1/properties/:id/daily-report` — Boletim agroclimático diário consolidado
- `POST /v1/properties/:id/send-daily-report-email` — Disparo do boletim executivo por e-mail

### Talhões & Gestão Territorial
- `POST /v1/fields/propriedade/:propertyId` — Cadastro de talhão com textura de solo, CAD e GeoJSON
- `GET /v1/fields/propriedade/:propertyId` — Listar talhões da fazenda
- `GET /v1/fields/:id/water-balance` — Balanço Hídrico Sequencial de 22 dias (15 passados + 7 futuros)

### Culturas & Fenologia
- `POST /v1/crops/propriedade/:propertyId` — Cadastro de cultura agrícola vinculada à propriedade e talhão
- `GET /v1/crops/propriedade/:propertyId` — Listar culturas da fazenda
- `GET /v1/crops/:id/phenology` — Acompanhamento fenológico por GDA, ciclo e estimativa de colheita

---

## 🔑 Credenciais de Teste
- **E-mail**: `carlos@fazenda.com.br` *(ou `carlos.produtor@fazenda.com`)*
- **Senha**: `123456`
