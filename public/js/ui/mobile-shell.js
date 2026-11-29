import { createMobilePropertiesManager } from './mobile-properties.js';
import { createMobileCropsManager } from './mobile-crops.js';
import { createMobileFieldsManager } from './mobile-fields.js';

let propertiesManager = null;
let cropsManager = null;
let fieldsManager = null;

const mobileState = {
  activeView: 'home',
  activePropertyId: null,
  operationalData: null,
  loadingOperational: false,
  operationalError: null,
  dailyReportData: null,
  loadingDailyReport: false,
  dailyReportError: null,
  dailyReportRequestSeq: 0,
  sendingEmail: false,
  fieldFilter: 'ALL',
  fieldSearch: '',
  activeFieldId: null,
  fieldErrors: {},
  fieldLoadingIds: new Set(),
  fieldChart: null,
  initialized: false,
  requestSequence: 0,
};

const STATUS_PRESENTATION = Object.freeze({
  ADEQUADO: { label: 'FAVORÁVEL', icon: 'fa-circle-check', tone: 'good' },
  ATENCAO: { label: 'ATENÇÃO', icon: 'fa-triangle-exclamation', tone: 'warn' },
  INADEQUADO: { label: 'INADEQUADO', icon: 'fa-circle-xmark', tone: 'bad' },
});

const TRAFFIC_PRESENTATION = Object.freeze({
  LIBERADO: { label: 'LIBERADO', icon: 'fa-circle-check', tone: 'good' },
  MODERADO: { label: 'ATENÇÃO', icon: 'fa-triangle-exclamation', tone: 'warn' },
  BLOQUEADO: { label: 'RESTRITO', icon: 'fa-ban', tone: 'bad' },
});

const WATER_STATUS_PRESENTATION = Object.freeze({
  NORMAL: { label: 'Normal', icon: 'fa-circle-check', tone: 'normal', priority: 2 },
  ATENCAO: { label: 'Atenção', icon: 'fa-triangle-exclamation', tone: 'attention', priority: 1 },
  CRITICO: { label: 'Crítico', icon: 'fa-circle-exclamation', tone: 'critical', priority: 0 },
});

function getLegacyBridge() {
  return window.ClimaSafra?.legacy || null;
}

function getAppState() {
  return getLegacyBridge()?.getAppState?.() || {
    properties: [],
    fieldsWaterStatus: {},
  };
}

function getActiveProperty() {
  const properties = getAppState().properties || [];
  return properties.find((property) => property.id === mobileState.activePropertyId) || null;
}

function getActivePropertyFields() {
  const property = getActiveProperty();
  return Array.isArray(property?.talhoes) ? property.talhoes : [];
}

function getWaterBalance(fieldId) {
  return getAppState().fieldsWaterStatus?.[fieldId] || null;
}

function getTodayBalance(waterBalance) {
  const records = waterBalance?.balancoHistoricoEPrevisao;
  if (!Array.isArray(records) || records.length === 0) return null;

  // O backend identifica explicitamente o dia atual. O primeiro item futuro é
  // usado apenas como fallback para respostas antigas sem a flag isHoje.
  return records.find((record) => record.isHoje)
    || records.find((record) => !record.isHistorico)
    || records.at(-1)
    || null;
}

function getWaterPresentation(status) {
  return WATER_STATUS_PRESENTATION[status] || {
    label: 'Indisponível',
    icon: 'fa-circle-info',
    tone: 'unknown',
    priority: 3,
  };
}

function clampPercentage(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, numeric));
}

function formatDate(value) {
  if (!value) return '—';
  const [year, month, day] = String(value).slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : String(value);
}

function formatSoilTexture(value) {
  return ({ ARENOSO: 'Arenoso', MEDIO: 'Médio', ARGILOSO: 'Argiloso' })[value]
    || value
    || 'Não informada';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatNumber(value, suffix = '') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }

  return `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${suffix}`;
}

function formatHour(value) {
  if (!value) return '—';
  const match = String(value).match(/T(\d{2}:\d{2})/);
  return match ? match[1] : String(value);
}

function formatUpdatedAt(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function setFreshness(text, state = 'default') {
  const freshness = document.getElementById('mobileDataFreshness');
  if (!freshness) return;
  freshness.textContent = text;
  freshness.classList.toggle('is-loading', state === 'loading');
  freshness.classList.toggle('is-error', state === 'error');
}

function renderPropertySelector() {
  const selector = document.getElementById('mobilePropertySelector');
  if (!selector) return;

  const properties = getAppState().properties || [];
  selector.innerHTML = properties.length
    ? properties.map((property) => (
      `<option value="${escapeHtml(property.id)}">${escapeHtml(property.nome)}</option>`
    )).join('')
    : '<option value="">Nenhuma propriedade cadastrada</option>';
  selector.disabled = properties.length === 0;
  selector.value = mobileState.activePropertyId || '';
}

function renderDateContext() {
  const element = document.getElementById('mobileTodayLabel');
  if (!element) return;
  element.textContent = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(new Date()).replace('.', '').toUpperCase();
}

function renderMicroclimateStrip(data) {
  const micro = data?.microclimaEstacao;
  const calib = data?.calibracaoHibrida;

  if (data?.fonteCondicaoAtual === 'ESTACAO_LOCAL' && micro) {
    const collectedAt = formatUpdatedAt(micro.coletadoEm);
    const pills = [];

    if (micro.vpdKpa !== null && micro.vpdKpa !== undefined && !Number.isNaN(Number(micro.vpdKpa))) {
      pills.push(`<span class="mobile-station-pill"><strong>VPD</strong> ${Number(micro.vpdKpa).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kPa</span>`);
    }
    if (micro.umidadeSoloVwc !== null && micro.umidadeSoloVwc !== undefined && !Number.isNaN(Number(micro.umidadeSoloVwc))) {
      pills.push(`<span class="mobile-station-pill"><strong>Solo</strong> ${formatNumber(micro.umidadeSoloVwc, '%')}</span>`);
    }
    if (micro.temperaturaSolo !== null && micro.temperaturaSolo !== undefined && !Number.isNaN(Number(micro.temperaturaSolo))) {
      pills.push(`<span class="mobile-station-pill"><strong>T. Solo</strong> ${formatNumber(micro.temperaturaSolo, '°C')}</span>`);
    }
    if (micro.bateriaVolts !== null && micro.bateriaVolts !== undefined && !Number.isNaN(Number(micro.bateriaVolts))) {
      const isLow = Number(micro.bateriaVolts) < 3.4;
      pills.push(`<span class="mobile-station-pill${isLow ? ' is-warn' : ''}">🔋 ${Number(micro.bateriaVolts).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} V</span>`);
    }

    const modeTag = calib?.modo === 'HIBRIDO_MOS_NOWCAST'
      ? '<span class="mobile-station-mode">MOS + Nowcast</span>'
      : calib?.modo === 'NOWCAST_APENAS'
        ? '<span class="mobile-station-mode">Nowcast</span>'
        : '';

    return `
      <div class="mobile-station-strip">
        <div class="mobile-station-header">
          <span>📡 Estação local · ${escapeHtml(micro.nome)}${collectedAt ? ` (${escapeHtml(collectedAt)})` : ''}</span>
          ${modeTag}
        </div>
        ${pills.length ? `<div class="mobile-station-pills">${pills.join('')}</div>` : ''}
      </div>
    `;
  }

  if (calib?.modo && calib.modo !== 'OPEN_METEO_PURO') {
    const stationPrefix = calib.nomeEstacao ? `${escapeHtml(calib.nomeEstacao)} · ` : '';
    return `
      <div class="mobile-station-strip is-calibrated">
        <div class="mobile-station-header">
          <span>📡 ${stationPrefix}Previsão calibrada localmente</span>
          <span class="mobile-station-mode">${escapeHtml(calib.modo.replace(/_/g, ' '))}</span>
        </div>
      </div>
    `;
  }

  return '';
}

function renderSprayCard() {
  const container = document.getElementById('mobileSprayContent');
  if (!container) return;

  if (!getActiveProperty()) {
    container.innerHTML = '<div class="mobile-empty-state">Cadastre uma propriedade para consultar as condições de pulverização.</div>';
    return;
  }

  if (mobileState.loadingOperational) {
    container.innerHTML = '<div class="mobile-loading-state"><i class="fa-solid fa-circle-notch fa-spin"></i> Carregando condições...</div>';
    return;
  }

  if (mobileState.operationalError) {
    container.innerHTML = `
      <div class="mobile-error-state">
        <strong>Não foi possível atualizar as condições operacionais.</strong><br>
        <button type="button" class="mobile-retry-button" data-mobile-retry>
          <i class="fa-solid fa-rotate-right"></i> Tentar novamente
        </button>
      </div>
    `;
    return;
  }

  const data = mobileState.operationalData;
  const current = data?.condicaoAtual ?? data?.janelasPulverizacaoProximas24h?.[0] ?? null;

  if (!current) {
    container.innerHTML = '<div class="mobile-empty-state">Condição operacional indisponível para esta propriedade.</div>';
    return;
  }

  const presentation = STATUS_PRESENTATION[current.status] || {
    label: current.status || 'INDISPONÍVEL',
    icon: 'fa-circle-info',
    tone: 'info',
  };
  const windowData = data?.proximaJanelaFavoravel;
  const favorableWindow = windowData
    ? `${formatHour(windowData.inicio)} – ${formatHour(windowData.fim)} · ${windowData.duracaoHoras}h`
    : 'Nenhuma janela favorável identificada nas próximas 24 h.';
  const updated = formatUpdatedAt(data?.atualizadoEm);

  container.innerHTML = `
    <div class="mobile-card-body">
      <div class="mobile-card-kicker">Pulverização</div>
      <div class="mobile-status mobile-status--${presentation.tone}">
        <i class="fa-solid ${presentation.icon}" aria-hidden="true"></i>
        ${escapeHtml(presentation.label)} AGORA
      </div>
      <div class="mobile-metrics">
        <div class="mobile-metric">
          <span class="mobile-metric-label">ΔT</span>
          <strong class="mobile-metric-value">${formatNumber(current.deltaT, '°C')}</strong>
        </div>
        <div class="mobile-metric">
          <span class="mobile-metric-label">Vento</span>
          <strong class="mobile-metric-value">${formatNumber(current.windSpeed, ' km/h')}</strong>
        </div>
        <div class="mobile-metric">
          <span class="mobile-metric-label">UR</span>
          <strong class="mobile-metric-value">${formatNumber(current.relativeHumidity, '%')}</strong>
        </div>
      </div>
      ${renderMicroclimateStrip(data)}
      <div class="mobile-detail-box">
        <span class="mobile-detail-label">Janela favorável</span>
        <strong class="mobile-detail-value">${escapeHtml(favorableWindow)}</strong>
      </div>
      <p class="mobile-reason">${escapeHtml(current.motivo || 'Sem observação adicional.')}</p>
      ${updated ? `<p class="mobile-field-meta">Atualizado ${escapeHtml(updated)}</p>` : ''}
      <button type="button" class="mobile-card-action" data-mobile-view-target="operations">
        Ver detalhes <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
      </button>
    </div>
  `;
}

function renderTrafficCard() {
  const container = document.getElementById('mobileTrafficContent');
  if (!container) return;

  if (mobileState.loadingOperational) {
    container.innerHTML = '<div class="mobile-loading-state">Avaliando condições de tráfego...</div>';
    return;
  }

  const traffic = mobileState.operationalData?.janelasTrafegoProximos7Dias?.[0] ?? null;
  if (!traffic) {
    container.innerHTML = '<div class="mobile-empty-state">Condição de tráfego indisponível.</div>';
    return;
  }

  const presentation = TRAFFIC_PRESENTATION[traffic.status] || {
    label: traffic.status || 'INDISPONÍVEL',
    icon: 'fa-circle-info',
    tone: 'info',
  };

  container.innerHTML = `
    <div class="mobile-card-body">
      <div class="mobile-card-kicker"><i class="fa-solid fa-tractor" aria-hidden="true"></i> Tráfego de máquinas</div>
      <div class="mobile-status mobile-status--${presentation.tone}">
        <i class="fa-solid ${presentation.icon}" aria-hidden="true"></i>
        ${escapeHtml(presentation.label)}
      </div>
      <p class="mobile-reason">${escapeHtml(traffic.recomendacao || 'Sem recomendação disponível.')}</p>
      <button type="button" class="mobile-card-action" data-mobile-view-target="operations">
        Ver condições <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
      </button>
    </div>
  `;
}

function getFieldWaterSnapshot(fieldId) {
  return getTodayBalance(getWaterBalance(fieldId));
}

function renderWaterStatus(status) {
  const presentation = getWaterPresentation(status);
  return `
    <span class="mobile-status-badge mobile-status-badge--${presentation.tone}">
      <i class="fa-solid ${presentation.icon}" aria-hidden="true"></i>
      ${escapeHtml(presentation.label)}
    </span>
  `;
}

function renderWaterBar(snapshot) {
  const percentage = clampPercentage(snapshot?.porcentagemAguaDisponivel);
  const tone = getWaterPresentation(snapshot?.statusEstresse).tone;
  return `
    <div class="mobile-water-bar" role="img" aria-label="${formatNumber(percentage, '%')} de água disponível">
      <div class="mobile-water-bar-fill is-${tone}" style="width: ${percentage}%"></div>
    </div>
  `;
}

function getFieldCrop(field, waterBalance = null) {
  if (waterBalance?.culturaAssociada) {
    const linkedCrop = Array.isArray(field.culturas)
      ? field.culturas.find((crop) => crop.id === waterBalance.culturaAssociada.culturaId)
        || field.culturas[0]
      : null;
    return {
      ...waterBalance.culturaAssociada,
      culturaId: waterBalance.culturaAssociada.culturaId || linkedCrop?.id,
      talhaoId: field.id,
    };
  }
  const crop = Array.isArray(field.culturas) ? field.culturas[0] : null;
  if (!crop) return null;
  return {
    culturaId: crop.id,
    talhaoId: field.id,
    cultura: crop.tipo,
    estadioCadastrado: crop.estadioAtual,
    dataPlantio: crop.dataPlantio,
    produtividadeEsperada: crop.produtividadeEsperada,
  };
}

function renderFieldCard(field, snapshot) {
  const waterBalance = getWaterBalance(field.id);
  const crop = getFieldCrop(field, waterBalance);
  const presentation = getWaterPresentation(snapshot?.statusEstresse);

  return `
    <article class="mobile-field-card is-${presentation.tone}">
      <div class="mobile-field-card-header">
        <div class="mobile-field-card-title">
          <div class="mobile-field-name">${escapeHtml(field.nome)}</div>
          <div class="mobile-field-meta">
            ${crop ? `${escapeHtml(crop.cultura)}${crop.estadioCadastrado ? ` · ${escapeHtml(crop.estadioCadastrado)}` : ''}` : 'Sem cultura ativa'}
          </div>
        </div>
        <span class="mobile-field-area">${formatNumber(field.areaHectares, ' ha')}</span>
      </div>
      ${renderWaterStatus(snapshot?.statusEstresse)}
      <div class="mobile-water-block">
        <div class="mobile-water-heading">
          <span>Água disponível</span>
          <strong>${formatNumber(snapshot?.porcentagemAguaDisponivel, '%')}</strong>
        </div>
        ${renderWaterBar(snapshot)}
      </div>
      <div class="mobile-field-card-footer">
        <div class="mobile-field-card-facts">
          <strong>ARM ${formatNumber(snapshot?.armazenamento, ' mm')}</strong> / CAD ${formatNumber(snapshot?.capacidadeArmazenamento ?? waterBalance?.cad ?? field.cadPadrao, ' mm')}<br>
          Solo ${escapeHtml(formatSoilTexture(waterBalance?.texturaSolo ?? field.texturaSolo).toLowerCase())}
        </div>
        <button type="button" class="mobile-field-open" data-mobile-field-open="${escapeHtml(field.id)}">
          Ver detalhes <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
        </button>
      </div>
    </article>
  `;
}

function renderFieldLoadingCard(field) {
  return `
    <article class="mobile-field-card mobile-field-skeleton" aria-label="Atualizando balanço hídrico de ${escapeHtml(field.nome)}">
      <div class="mobile-field-name">${escapeHtml(field.nome)}</div>
      <div class="mobile-field-meta">Atualizando balanço hídrico...</div>
      <button type="button" class="mobile-field-open" data-mobile-field-open="${escapeHtml(field.id)}">Ver detalhes <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button>
    </article>
  `;
}

function renderFieldErrorCard(field) {
  const error = mobileState.fieldErrors[field.id];
  return `
    <article class="mobile-field-card is-critical">
      <div class="mobile-field-name">${escapeHtml(field.nome)}</div>
      <div class="mobile-error-state">
        Não foi possível carregar o balanço hídrico.
        ${error?.status ? `<div>Erro ${escapeHtml(error.status)}</div>` : ''}
        <button type="button" class="mobile-inline-action" data-mobile-field-retry="${escapeHtml(field.id)}">
          <i class="fa-solid fa-rotate-right" aria-hidden="true"></i> Tentar novamente
        </button>
        <button type="button" class="mobile-field-open" data-mobile-field-open="${escapeHtml(field.id)}">
          Ver detalhes <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
        </button>
      </div>
    </article>
  `;
}

function getVisibleFields() {
  const query = mobileState.fieldSearch.trim().toLocaleLowerCase('pt-BR');
  return getActivePropertyFields()
    .map((field, index) => ({
      field,
      index,
      snapshot: getFieldWaterSnapshot(field.id),
    }))
    .filter(({ field, snapshot }) => {
      const matchesSearch = !query || String(field.nome || '').toLocaleLowerCase('pt-BR').includes(query);
      const matchesFilter = mobileState.fieldFilter === 'ALL'
        || snapshot?.statusEstresse === mobileState.fieldFilter;
      return matchesSearch && matchesFilter;
    })
    .sort((a, b) => {
      const priorityDifference = getWaterPresentation(a.snapshot?.statusEstresse).priority
        - getWaterPresentation(b.snapshot?.statusEstresse).priority;
      return priorityDifference || a.index - b.index;
    });
}

function destroyFieldChart() {
  if (mobileState.fieldChart) {
    mobileState.fieldChart.destroy();
    mobileState.fieldChart = null;
  }
}

function renderFieldChart(waterBalance) {
  destroyFieldChart();
  const canvas = document.getElementById('mobileFieldWaterChart');
  const records = waterBalance?.balancoHistoricoEPrevisao;
  if (!canvas || !window.Chart || !Array.isArray(records) || records.length === 0) return;

  const isDark = document.documentElement.classList.contains('dark');
  const labels = records.map((record) => formatDate(record.date).slice(0, 5));
  const pointColors = records.map((record) => (
    record.isHoje ? '#f59e0b' : record.isHistorico ? '#059669' : '#38bdf8'
  ));

  mobileState.fieldChart = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'ARM (mm)',
          data: records.map((record) => record.armazenamento),
          borderColor: '#059669',
          backgroundColor: 'rgba(16, 185, 129, 0.12)',
          pointBackgroundColor: pointColors,
          pointRadius: records.map((record) => record.isHoje ? 4 : 2),
          borderWidth: 2,
          tension: 0.3,
          fill: true,
        },
        {
          label: 'CAD (mm)',
          data: records.map((record) => record.capacidadeArmazenamento ?? waterBalance.cad),
          borderColor: isDark ? '#94a3b8' : '#64748b',
          borderDash: [5, 4],
          pointRadius: 0,
          borderWidth: 1.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        legend: {
          labels: { color: isDark ? '#cbd5e1' : '#475569', boxWidth: 12, font: { size: 10 } },
        },
      },
      scales: {
        x: {
          ticks: { color: isDark ? '#94a3b8' : '#64748b', maxTicksLimit: 7, font: { size: 9 } },
          grid: { display: false },
        },
        y: {
          beginAtZero: true,
          ticks: { color: isDark ? '#94a3b8' : '#64748b', font: { size: 9 } },
          grid: { color: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(100, 116, 139, 0.12)' },
        },
      },
    },
  });
}

function renderFieldDetailHero(field, crop = null, statusMarkup = '') {
  return `
    <div class="mobile-detail-hero">
      <div class="mobile-detail-title-row">
        <div>
          <p class="mobile-eyebrow">Diagnóstico do talhão</p>
          <h2 class="mobile-view-title">${escapeHtml(field.nome)}</h2>
          <p class="mobile-view-copy">
            ${crop ? `${escapeHtml(crop.cultura)}${crop.estadioCadastrado ? ` · ${escapeHtml(crop.estadioCadastrado)}` : ''}` : 'Sem cultura ativa'}
            · ${formatNumber(field.areaHectares, ' ha')}
          </p>
        </div>
        <details class="mobile-field-actions-menu">
          <summary aria-label="Gerenciar ${escapeHtml(field.nome)}"><i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i></summary>
          <div>
            <button type="button" data-mobile-field-edit="${escapeHtml(field.id)}" aria-label="Editar talhão ${escapeHtml(field.nome)}" title="Editar talhão"><i class="fa-solid fa-pen"></i> <span>Editar talhão</span></button>
            <button type="button" class="is-danger" data-mobile-field-delete="${escapeHtml(field.id)}" aria-label="Excluir talhão ${escapeHtml(field.nome)}" title="Excluir talhão"><i class="fa-solid fa-trash"></i> <span>Excluir talhão</span></button>
          </div>
        </details>
      </div>
      ${statusMarkup ? `<div class="mobile-detail-status">${statusMarkup}</div>` : ''}
    </div>
  `;
}

function renderFieldDetail(field) {
  const content = document.getElementById('mobileFieldDetailContent');
  if (!content) return;

  if (mobileState.fieldLoadingIds.has(field.id) && !getWaterBalance(field.id)) {
    content.innerHTML = `${renderFieldDetailHero(field, getFieldCrop(field))}<div class="mobile-loading-state"><i class="fa-solid fa-circle-notch fa-spin"></i> Carregando dados do talhão...</div>`;
    destroyFieldChart();
    return;
  }

  if (mobileState.fieldErrors[field.id] && !getWaterBalance(field.id)) {
    content.innerHTML = `${renderFieldDetailHero(field, getFieldCrop(field))}${renderFieldErrorCard(field)}`;
    destroyFieldChart();
    return;
  }

  const waterBalance = getWaterBalance(field.id);
  const today = getTodayBalance(waterBalance);
  if (!waterBalance || !today) {
    content.innerHTML = `${renderFieldDetailHero(field, getFieldCrop(field))}<div class="mobile-loading-state">Carregando dados do talhão...</div>`;
    destroyFieldChart();
    return;
  }

  const crop = getFieldCrop(field, waterBalance);
  const cropId = crop?.culturaId || crop?.id || null;
  const phenology = crop?.analiseFenologica || null;
  const summary = waterBalance.resumo || {};
  const status = getWaterPresentation(today.statusEstresse);
  const phenologyRows = phenology ? [
    ['Estádio estimado', phenology.estadioAtual],
    ['Descrição', phenology.descricaoEstadioAtual],
    ['GDA acumulado', phenology.gdaAcumulado !== undefined ? formatNumber(phenology.gdaAcumulado) : null],
    ['GDA diário médio', (phenology.gdaDiarioMedio ?? crop.gdaDiarioMedio) !== undefined ? formatNumber(phenology.gdaDiarioMedio ?? crop.gdaDiarioMedio) : null],
    ['Progresso do ciclo', phenology.progressoCicloPercentual !== undefined ? formatNumber(phenology.progressoCicloPercentual, '%') : null],
    ['Próximo estádio', phenology.proximoEstadio],
    ['GDA para próximo estádio', phenology.gdaRestanteParaProximo !== undefined ? formatNumber(phenology.gdaRestanteParaProximo) : null],
    ['Dias estimados', phenology.diasRestantesParaProximo !== undefined ? `${phenology.diasRestantesParaProximo} dias` : null],
    ['Colheita estimada', phenology.dataEstimadaColheita ? formatDate(phenology.dataEstimadaColheita) : null],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '') : [];

  content.innerHTML = `
    ${renderFieldDetailHero(field, crop, renderWaterStatus(today.statusEstresse))}

    <section class="mobile-section-card">
      <div class="mobile-detail-heading"><span>Água no solo</span><i class="fa-solid fa-droplet" aria-hidden="true"></i></div>
      <div class="mobile-water-total">${formatNumber(today.armazenamento, ' mm')}</div>
      <div class="mobile-water-caption">de ${formatNumber(today.capacidadeArmazenamento ?? waterBalance.cad, ' mm')} de CAD · ${formatNumber(today.porcentagemAguaDisponivel, '%')} disponível</div>
      ${renderWaterBar(today)}
      <div class="mobile-metric-grid">
        <div class="mobile-detail-metric"><span>Déficit do dia</span><strong>${formatNumber(today.deficitHidrico, ' mm')}</strong></div>
        <div class="mobile-detail-metric"><span>Excedente do dia</span><strong>${formatNumber(today.excedenteHidrico, ' mm')}</strong></div>
      </div>
    </section>

    <section class="mobile-section-card">
      <div class="mobile-detail-heading"><span>Período analisado</span><i class="fa-solid fa-calendar-days" aria-hidden="true"></i></div>
      <div class="mobile-period-grid">
        <div class="mobile-detail-metric"><span>Déficit acumulado</span><strong>${formatNumber(summary.deficitTotalPeriodo, ' mm')}</strong></div>
        <div class="mobile-detail-metric"><span>Excedente acumulado</span><strong>${formatNumber(summary.excedenteTotalPeriodo, ' mm')}</strong></div>
      </div>
      ${summary.riscoSecaImediato ? '<div class="mobile-status-badge mobile-status-badge--critical"><i class="fa-solid fa-triangle-exclamation"></i> Risco de seca imediato</div>' : ''}
    </section>

    <section class="mobile-section-card">
      <div class="mobile-detail-heading"><span>Solo</span><i class="fa-solid fa-layer-group" aria-hidden="true"></i></div>
      <div class="mobile-detail-row"><span>Textura</span><strong>${escapeHtml(formatSoilTexture(waterBalance.texturaSolo ?? field.texturaSolo))}</strong></div>
      <div class="mobile-detail-row"><span>CAD</span><strong>${formatNumber(waterBalance.cad ?? field.cadPadrao, ' mm')}</strong></div>
    </section>

    <section class="mobile-section-card">
      <div class="mobile-detail-heading"><span>Cultura</span><i class="fa-solid fa-seedling" aria-hidden="true"></i></div>
      ${crop ? `
        <div class="mobile-detail-row"><span>Cultura</span><strong>${escapeHtml(crop.cultura)}</strong></div>
        ${crop.estadioCadastrado ? `<div class="mobile-detail-row"><span>Estádio cadastrado</span><strong>${escapeHtml(crop.estadioCadastrado)}</strong></div>` : ''}
        ${crop.dataPlantio ? `<div class="mobile-detail-row"><span>Plantio</span><strong>${formatDate(crop.dataPlantio)}</strong></div>` : ''}
        ${crop.diasAposPlantio !== undefined ? `<div class="mobile-detail-row"><span>Dias após plantio</span><strong>${crop.diasAposPlantio}</strong></div>` : ''}
        ${crop.produtividadeEsperada !== null && crop.produtividadeEsperada !== undefined ? `<div class="mobile-detail-row"><span>Produtividade esperada</span><strong>${formatNumber(crop.produtividadeEsperada)}</strong></div>` : ''}
        ${cropId ? `
          <div class="mobile-management-card-actions mobile-field-crop-actions">
            <button type="button" class="mobile-inline-action" data-mobile-crop-phenology="${escapeHtml(cropId)}" data-mobile-field-id="${escapeHtml(field.id)}"><i class="fa-solid fa-chart-line"></i> Ver fenologia</button>
            <button type="button" class="mobile-inline-action" data-mobile-crop-stage="${escapeHtml(cropId)}"><i class="fa-solid fa-pen"></i> Atualizar estádio</button>
            <button type="button" class="mobile-danger-action" data-mobile-crop-delete="${escapeHtml(cropId)}"><i class="fa-solid fa-trash"></i> Excluir</button>
          </div>
        ` : ''}
      ` : `<p class="mobile-view-copy">Nenhuma cultura ativa vinculada a este talhão.</p><button type="button" class="mobile-inline-action" data-mobile-open-crops data-mobile-field-id="${escapeHtml(field.id)}"><i class="fa-solid fa-wheat-awn"></i> Gerenciar culturas da propriedade</button>`}
    </section>

    ${phenologyRows.length ? `
      <section class="mobile-section-card">
        <div class="mobile-detail-heading"><span>Fenologia</span><i class="fa-solid fa-chart-line" aria-hidden="true"></i></div>
        ${phenologyRows.map(([label, value]) => `<div class="mobile-detail-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join('')}
      </section>
    ` : ''}

    <section class="mobile-section-card">
      <div class="mobile-detail-heading"><span>Tendência hídrica</span><i class="fa-solid fa-chart-area" aria-hidden="true"></i></div>
      <p class="mobile-chart-legend">Histórico <span aria-hidden="true">●</span> · Hoje <span aria-hidden="true">●</span> · Previsão <span aria-hidden="true">●</span></p>
      <div class="mobile-chart-wrap"><canvas id="mobileFieldWaterChart" aria-label="Histórico e previsão do armazenamento de água"></canvas></div>
    </section>
  `;

  requestAnimationFrame(() => renderFieldChart(waterBalance));
}

function renderFields() {
  const property = getActiveProperty();
  const fields = getActivePropertyFields();
  const attention = fields
    .map((field) => ({ field, snapshot: getFieldWaterSnapshot(field.id) }))
    .filter(({ snapshot }) => snapshot && ['CRITICO', 'ATENCAO'].includes(snapshot.statusEstresse))
    .sort((a, b) => getWaterPresentation(a.snapshot.statusEstresse).priority - getWaterPresentation(b.snapshot.statusEstresse).priority);

  const attentionContainer = document.getElementById('mobileAttentionFields');
  if (attentionContainer) {
    if (attention.length) {
      attentionContainer.innerHTML = attention.map(({ field, snapshot }) => renderFieldCard(field, snapshot)).join('');
    } else {
      const hasWaterData = fields.some((field) => getFieldWaterSnapshot(field.id));
      attentionContainer.innerHTML = hasWaterData || fields.length === 0
        ? '<div class="mobile-empty-state"><i class="fa-solid fa-circle-check"></i> Nenhum talhão com alerta hídrico imediato.</div>'
        : '<div class="mobile-empty-state">Dados hídricos dos talhões ainda não foram carregados.</div>';
    }
  }

  const overview = document.getElementById('mobileFieldsOverview');
  const detail = document.getElementById('mobileFieldDetail');
  const activeField = fields.find((field) => field.id === mobileState.activeFieldId) || null;
  if (overview) overview.hidden = Boolean(activeField);
  if (detail) detail.hidden = !activeField;
  if (activeField) {
    renderFieldDetail(activeField);
    return;
  }

  destroyFieldChart();
  const propertyName = document.getElementById('mobileFieldsPropertyName');
  if (propertyName) propertyName.textContent = property?.nome || 'Nenhuma propriedade selecionada';
  const createButton = document.getElementById('mobileCreateFieldBtn');
  if (createButton) {
    createButton.disabled = !property;
    createButton.title = property ? 'Cadastrar novo talhão' : 'Cadastre uma propriedade antes de criar um talhão';
  }
  const search = document.getElementById('mobileFieldSearch');
  if (search && search.value !== mobileState.fieldSearch) search.value = mobileState.fieldSearch;
  document.querySelectorAll('[data-mobile-field-filter]').forEach((button) => {
    const active = button.dataset.mobileFieldFilter === mobileState.fieldFilter;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  const allFieldsContainer = document.getElementById('mobileFieldsList');
  if (!allFieldsContainer) return;

  if (fields.length === 0) {
    document.getElementById('mobileFieldsSummary').textContent = '0 talhões · 0 ha';
    allFieldsContainer.innerHTML = `
      <div class="mobile-empty-state">
        <div class="mobile-field-empty-icon"><i class="fa-solid fa-seedling" aria-hidden="true"></i></div>
        <strong>${property ? 'Nenhum talhão cadastrado' : 'Cadastre uma propriedade primeiro'}</strong><br>
        ${property ? 'Divida sua propriedade em talhões para acompanhar cultura e água no solo.' : 'É necessário ter uma propriedade ativa antes de criar um talhão.'}<br>
        ${property
          ? '<button type="button" class="mobile-inline-action" data-mobile-field-create><i class="fa-solid fa-plus"></i> Cadastrar primeiro talhão</button>'
          : '<button type="button" class="mobile-inline-action" data-mobile-open-properties><i class="fa-solid fa-building-wheat"></i> Gerenciar propriedades</button>'}
      </div>
    `;
    return;
  }

  const visibleFields = getVisibleFields();
  const visibleArea = visibleFields.reduce((total, { field }) => total + (Number(field.areaHectares) || 0), 0);
  document.getElementById('mobileFieldsSummary').textContent = `${visibleFields.length} ${visibleFields.length === 1 ? 'talhão' : 'talhões'} · ${formatNumber(visibleArea, ' ha')}`;

  allFieldsContainer.innerHTML = visibleFields.length
    ? visibleFields.map(({ field, snapshot }) => {
      if (mobileState.fieldErrors[field.id] && !getWaterBalance(field.id)) return renderFieldErrorCard(field);
      if (!snapshot) return renderFieldLoadingCard(field);
      return renderFieldCard(field, snapshot);
    }).join('')
    : '<div class="mobile-empty-state">Nenhum talhão corresponde à busca e ao filtro selecionados.</div>';
}

async function loadFieldWaterBalance(fieldId, { force = false } = {}) {
  const appState = getAppState();
  if (!force && appState.fieldsWaterStatus?.[fieldId]) return appState.fieldsWaterStatus[fieldId];
  if (mobileState.fieldLoadingIds.has(fieldId)) return null;

  if (force) delete appState.fieldsWaterStatus[fieldId];
  delete mobileState.fieldErrors[fieldId];
  mobileState.fieldLoadingIds.add(fieldId);
  renderFields();

  try {
    const service = window.ClimaSafra?.services?.agroclimate;
    if (!service) throw new Error('Serviço agroclimático indisponível.');
    const waterBalance = await service.getWaterBalance(fieldId);
    appState.fieldsWaterStatus[fieldId] = waterBalance;
    return waterBalance;
  } catch (error) {
    mobileState.fieldErrors[fieldId] = error;
    return null;
  } finally {
    mobileState.fieldLoadingIds.delete(fieldId);
    renderFields();
    renderAlerts();
  }
}

function loadActiveFieldsWaterData() {
  const fieldsToLoad = getActivePropertyFields().filter((field) => (
    !getWaterBalance(field.id)
    && !mobileState.fieldLoadingIds.has(field.id)
    && !mobileState.fieldErrors[field.id]
  ));
  return Promise.allSettled(fieldsToLoad.map((field) => loadFieldWaterBalance(field.id)));
}

function openFieldDetail(fieldId) {
  const field = getActivePropertyFields().find((item) => item.id === fieldId);
  if (!field) return;
  mobileState.activeFieldId = fieldId;
  setMobileView('fields');
  renderFields();
  if (!getWaterBalance(fieldId)) loadFieldWaterBalance(fieldId);
}

function closeFieldDetail() {
  mobileState.activeFieldId = null;
  destroyFieldChart();
  renderFields();
}

function renderOperationsSummary() {
  const container = document.getElementById('mobileOperationsSummary');
  if (!container) return;

  if (!getActiveProperty()) {
    container.innerHTML = '<div class="mobile-empty-state">Cadastre ou selecione uma propriedade para consultar as operações em campo.</div>';
    return;
  }

  if (mobileState.loadingOperational) {
    container.innerHTML = '<div class="mobile-loading-state"><i class="fa-solid fa-circle-notch fa-spin"></i> Carregando janelas operacionais...</div>';
    return;
  }

  if (mobileState.operationalError) {
    container.innerHTML = `
      <div class="mobile-error-state">
        <strong>Não foi possível carregar os dados operacionais.</strong><br>
        <button type="button" class="mobile-retry-button" data-mobile-retry>
          <i class="fa-solid fa-rotate-right" aria-hidden="true"></i> Tentar novamente
        </button>
      </div>
    `;
    return;
  }

  const data = mobileState.operationalData;
  if (!data) {
    container.innerHTML = '<div class="mobile-empty-state">Condições operacionais ainda não carregadas.</div>';
    return;
  }

  const current = data.condicaoAtual ?? data.janelasPulverizacaoProximas24h?.[0] ?? null;
  const hourlyWindows = Array.isArray(data.janelasPulverizacaoProximas24h) ? data.janelasPulverizacaoProximas24h : [];
  const trafficDays = Array.isArray(data.janelasTrafegoProximos7Dias) ? data.janelasTrafegoProximos7Dias : [];
  const windowData = data.proximaJanelaFavoravel;
  const favorableWindow = windowData
    ? `${formatHour(windowData.inicio)} – ${formatHour(windowData.fim)} · ${windowData.duracaoHoras}h`
    : 'Nenhuma janela favorável nas próximas 24h.';

  const currentPresentation = current
    ? (STATUS_PRESENTATION[current.status] || { label: current.status || 'INDISPONÍVEL', icon: 'fa-circle-info', tone: 'info' })
    : null;

  container.innerHTML = `
    <article class="mobile-card">
      <div class="mobile-card-body">
        <div class="mobile-card-kicker"><i class="fa-solid fa-spray-can" aria-hidden="true"></i> Pulverização agora</div>
        ${current && currentPresentation ? `
          <div class="mobile-status mobile-status--${currentPresentation.tone}">
            <i class="fa-solid ${currentPresentation.icon}" aria-hidden="true"></i>
            ${escapeHtml(currentPresentation.label)}
          </div>
          <div class="mobile-metrics mobile-metrics--ops">
            <div class="mobile-metric"><span class="mobile-metric-label">ΔT</span><strong class="mobile-metric-value">${formatNumber(current.deltaT, '°C')}</strong></div>
            <div class="mobile-metric"><span class="mobile-metric-label">Vento</span><strong class="mobile-metric-value">${formatNumber(current.windSpeed, ' km/h')}</strong></div>
            <div class="mobile-metric"><span class="mobile-metric-label">UR</span><strong class="mobile-metric-value">${formatNumber(current.relativeHumidity, '%')}</strong></div>
            <div class="mobile-metric"><span class="mobile-metric-label">Temp</span><strong class="mobile-metric-value">${formatNumber(current.temperature, '°C')}</strong></div>
            <div class="mobile-metric"><span class="mobile-metric-label">Chuva</span><strong class="mobile-metric-value">${formatNumber(current.precipitation, ' mm')}</strong></div>
          </div>
          ${renderMicroclimateStrip(data)}
          <div class="mobile-detail-box">
            <span class="mobile-detail-label">Próxima janela favorável</span>
            <strong class="mobile-detail-value">${escapeHtml(favorableWindow)}</strong>
          </div>
          <p class="mobile-ops-note">${escapeHtml(current.motivo || 'Condições avaliadas com base nos parâmetros horários.')}</p>
        ` : '<p class="mobile-view-copy">Diagnóstico horário indisponível.</p>'}
      </div>
    </article>

    <article class="mobile-card">
      <div class="mobile-card-body">
        <div class="mobile-card-kicker"><i class="fa-solid fa-clock" aria-hidden="true"></i> Linha do tempo horária (24h)</div>
        ${hourlyWindows.length ? `
          <div class="mobile-hourly-list">
            ${hourlyWindows.map((item) => {
              const pres = STATUS_PRESENTATION[item.status] || { label: item.status || '—', icon: 'fa-circle-info', tone: 'info' };
              return `
                <div class="mobile-hourly-row">
                  <div class="mobile-hourly-top">
                    <span class="mobile-hourly-time">${escapeHtml(formatHour(item.time))}</span>
                    <span class="mobile-status mobile-status--${pres.tone} mobile-status--compact">
                      <i class="fa-solid ${pres.icon}" aria-hidden="true"></i>
                      ${escapeHtml(pres.label)}
                    </span>
                    <span class="mobile-hourly-metrics">ΔT ${formatNumber(item.deltaT, '°C')} · ${formatNumber(item.windSpeed, ' km/h')} · ${formatNumber(item.relativeHumidity, '%')}</span>
                  </div>
                  <p class="mobile-hourly-reason">${escapeHtml(item.motivo || '')}</p>
                </div>
              `;
            }).join('')}
          </div>
        ` : '<p class="mobile-view-copy">Sem previsão horária disponível.</p>'}
      </div>
    </article>

    <article class="mobile-card">
      <div class="mobile-card-body">
        <div class="mobile-card-kicker"><i class="fa-solid fa-tractor" aria-hidden="true"></i> Tráfego de máquinas (7 dias)</div>
        ${trafficDays.length ? `
          <div class="mobile-traffic-list">
            ${trafficDays.map((day) => {
              const pres = TRAFFIC_PRESENTATION[day.status] || { label: day.status || '—', icon: 'fa-circle-info', tone: 'info' };
              return `
                <div class="mobile-traffic-row">
                  <div class="mobile-traffic-top">
                    <strong class="mobile-traffic-date">${escapeHtml(formatDate(day.date))}</strong>
                    <span class="mobile-status mobile-status--${pres.tone} mobile-status--compact">
                      <i class="fa-solid ${pres.icon}" aria-hidden="true"></i>
                      ${escapeHtml(pres.label)}
                    </span>
                    <span class="mobile-traffic-rain"><i class="fa-solid fa-cloud-rain" aria-hidden="true"></i> ${formatNumber(day.precipitationSum, ' mm')}</span>
                  </div>
                  <p class="mobile-traffic-reason">${escapeHtml(day.recomendacao || '')}</p>
                </div>
              `;
            }).join('')}
          </div>
        ` : '<p class="mobile-view-copy">Sem previsão de tráfego disponível.</p>'}
      </div>
    </article>
  `;
}

function closeReportEmailDialog() {
  if (mobileState.sendingEmail) return;
  const overlay = document.getElementById('mobileManagementOverlay');
  const dialog = document.getElementById('mobileManagementDialog');
  if (overlay) overlay.hidden = true;
  if (dialog) dialog.innerHTML = '';
}

function openSendReportEmailDialog(propertyId) {
  const overlay = document.getElementById('mobileManagementOverlay');
  const dialog = document.getElementById('mobileManagementDialog');
  if (!overlay || !dialog) return;

  let defaultEmail = '';
  try {
    defaultEmail = JSON.parse(localStorage.getItem('user') || '{}').email || '';
  } catch (_error) {
    defaultEmail = '';
  }

  dialog.innerHTML = `
    <div class="mobile-dialog-head">
      <div>
        <p class="mobile-eyebrow">Boletim diário</p>
        <h2>Enviar boletim por e-mail</h2>
      </div>
      <button type="button" class="mobile-dialog-close" data-mobile-report-email-close aria-label="Fechar">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
    <p class="mobile-dialog-copy">O boletim agroclimático consolidado de hoje será enviado com alertas, previsão semanal e balanço hídrico dos talhões.</p>
    <form class="mobile-form" data-mobile-report-email-form data-property-id="${escapeHtml(propertyId)}">
      <label class="mobile-form-field">
        <span>E-mail de destino</span>
        <input name="emailDestinatario" type="email" required value="${escapeHtml(defaultEmail)}" placeholder="exemplo@fazenda.com.br" autocomplete="email">
      </label>
      <p class="mobile-form-error" data-mobile-form-error hidden></p>
      <div class="mobile-form-actions">
        <button type="button" class="mobile-secondary-button" data-mobile-report-email-close>Cancelar</button>
        <button type="submit" class="mobile-primary-button"><i class="fa-solid fa-paper-plane"></i> Enviar</button>
      </div>
    </form>
  `;
  overlay.hidden = false;
  requestAnimationFrame(() => dialog.querySelector('input, button')?.focus());
}

async function submitSendReportEmail(form) {
  if (mobileState.sendingEmail) return;
  const propertyId = form.dataset.propertyId;
  const email = String(new FormData(form).get('emailDestinatario') || '').trim();
  const errorEl = form.querySelector('[data-mobile-form-error]');
  const submitBtn = form.querySelector('[type="submit"]');

  if (!propertyId || !email) {
    if (errorEl) {
      errorEl.textContent = 'Informe um e-mail válido.';
      errorEl.hidden = false;
    }
    return;
  }

  mobileState.sendingEmail = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Enviando...';
  }
  if (errorEl) errorEl.hidden = true;

  try {
    const service = window.ClimaSafra?.services?.agroclimate;
    if (!service) throw new Error('Serviço agroclimático indisponível.');
    await service.sendDailyReportEmail(propertyId, { emailDestinatario: email });
    mobileState.sendingEmail = false;
    closeReportEmailDialog();
    getLegacyBridge()?.showToast?.(`Boletim enviado com sucesso para ${email}!`, 'success');
  } catch (error) {
    mobileState.sendingEmail = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Enviar';
    }
    if (errorEl) {
      errorEl.textContent = error.message || 'Falha ao enviar o boletim por e-mail.';
      errorEl.hidden = false;
    }
  }
}

async function loadDailyReportData({ force = false } = {}) {
  const propertyId = mobileState.activePropertyId;
  if (!propertyId) {
    mobileState.dailyReportData = null;
    mobileState.dailyReportError = null;
    renderAlerts();
    return;
  }

  if (!force && mobileState.dailyReportData?.propriedade?.id === propertyId) {
    return;
  }

  const requestSequence = ++mobileState.dailyReportRequestSeq;
  mobileState.loadingDailyReport = true;
  mobileState.dailyReportError = null;
  renderAlerts();

  try {
    const service = window.ClimaSafra?.services?.agroclimate;
    if (!service) throw new Error('Serviço agroclimático indisponível.');
    const report = await service.getDailyReport(propertyId);
    if (requestSequence !== mobileState.dailyReportRequestSeq) return;
    mobileState.dailyReportData = report;
  } catch (error) {
    if (requestSequence !== mobileState.dailyReportRequestSeq) return;
    mobileState.dailyReportData = null;
    mobileState.dailyReportError = error;
  } finally {
    if (requestSequence === mobileState.dailyReportRequestSeq) {
      mobileState.loadingDailyReport = false;
      renderAlerts();
    }
  }
}

function renderAlerts() {
  const container = document.getElementById('mobileAlertsList');
  if (!container) return;
  const property = getActiveProperty();

  if (!property) {
    container.innerHTML = '<div class="mobile-empty-state">Cadastre uma propriedade para acompanhar o boletim diário e os alertas.</div>';
    return;
  }

  const report = mobileState.dailyReportData?.propriedade?.id === property.id ? mobileState.dailyReportData : null;
  const resumo = report?.resumoHoje || null;
  const reportAlerts = Array.isArray(report?.alertas) ? report.alertas : [];

  let reportSectionHtml = '';
  if (mobileState.loadingDailyReport && !report) {
    reportSectionHtml = '<div class="mobile-loading-state"><i class="fa-solid fa-circle-notch fa-spin"></i> Carregando boletim agroclimático...</div>';
  } else if (mobileState.dailyReportError && !report) {
    reportSectionHtml = `
      <div class="mobile-error-state">
        <strong>Não foi possível carregar o boletim agroclimático.</strong><br>
        <button type="button" class="mobile-retry-button" data-mobile-report-retry>
          <i class="fa-solid fa-rotate-right" aria-hidden="true"></i> Tentar novamente
        </button>
      </div>
    `;
  } else if (resumo) {
    const saldo = Number(resumo.saldoHidricoMm ?? (resumo.chuvaPrevistaMm - resumo.etoMm));
    const saldoFormatted = `${saldo > 0 ? '+' : ''}${formatNumber(saldo, ' mm')}`;
    reportSectionHtml = `
      <article class="mobile-card">
        <div class="mobile-card-body">
          <div class="mobile-card-kicker"><i class="fa-solid fa-sun" aria-hidden="true"></i> Boletim agroclimático de hoje</div>
          <div class="mobile-metrics mobile-metrics--report">
            <div class="mobile-metric">
              <span class="mobile-metric-label">Mín / Máx</span>
              <strong class="mobile-metric-value">${formatNumber(resumo.tempMin, '°')} / ${formatNumber(resumo.tempMax, '°C')}</strong>
            </div>
            <div class="mobile-metric">
              <span class="mobile-metric-label">Chuva</span>
              <strong class="mobile-metric-value">${formatNumber(resumo.chuvaPrevistaMm, ' mm')}</strong>
            </div>
            <div class="mobile-metric">
              <span class="mobile-metric-label">ET₀</span>
              <strong class="mobile-metric-value">${formatNumber(resumo.etoMm, ' mm')}</strong>
            </div>
            <div class="mobile-metric">
              <span class="mobile-metric-label">Saldo (P - ET₀)</span>
              <strong class="mobile-metric-value">${escapeHtml(saldoFormatted)}</strong>
            </div>
          </div>
          <div class="mobile-report-actions">
            <button type="button" class="mobile-primary-button" data-mobile-send-report-email="${escapeHtml(property.id)}">
              <i class="fa-solid fa-envelope" aria-hidden="true"></i> Enviar por e-mail
            </button>
            <button type="button" class="mobile-secondary-button" data-mobile-open-full-report="${escapeHtml(property.id)}">
              <i class="fa-solid fa-file-invoice" aria-hidden="true"></i> Boletim completo
            </button>
          </div>
        </div>
      </article>
    `;
  }

  let meteorologicalAlertsHtml = '';
  if (report) {
    if (reportAlerts.length > 0) {
      meteorologicalAlertsHtml = `
        <div class="mobile-alerts-group">
          <h3 class="mobile-section-title">Alertas meteorológicos e operacionais</h3>
          <div class="mobile-stack">
            ${reportAlerts.map((alert) => {
              const sev = String(alert.severidade || 'MEDIA').toUpperCase();
              const tone = sev === 'ALTA' ? 'bad' : sev === 'BAIXA' ? 'info' : 'warn';
              const typeLabel = String(alert.tipo || 'ALERTA').replace(/_/g, ' ');
              return `
                <article class="mobile-alert-banner is-${tone}">
                  <div class="mobile-alert-banner-head">
                    <span class="mobile-status mobile-status--${tone} mobile-status--compact">${escapeHtml(sev)}</span>
                    <strong>${escapeHtml(typeLabel)}</strong>
                  </div>
                  <p>${escapeHtml(alert.mensagem || '')}</p>
                </article>
              `;
            }).join('')}
          </div>
        </div>
      `;
    } else {
      meteorologicalAlertsHtml = `
        <div class="mobile-alerts-group">
          <h3 class="mobile-section-title">Alertas meteorológicos e operacionais</h3>
          <div class="mobile-empty-state"><i class="fa-solid fa-circle-check"></i> Condições estáveis: nenhum alerta meteorológico crítico para hoje.</div>
        </div>
      `;
    }
  }

  const fields = Array.isArray(property.talhoes) ? property.talhoes : [];
  const fieldAlerts = fields
    .map((field) => ({ field, snapshot: getFieldWaterSnapshot(field.id) }))
    .filter(({ snapshot }) => snapshot && ['CRITICO', 'ATENCAO'].includes(snapshot.statusEstresse))
    .sort((a, b) => getWaterPresentation(a.snapshot.statusEstresse).priority - getWaterPresentation(b.snapshot.statusEstresse).priority);

  const fieldsAlertHtml = `
    <div class="mobile-alerts-group">
      <h3 class="mobile-section-title">Talhões sob atenção ou estresse crítico</h3>
      ${fieldAlerts.length
        ? `<div class="mobile-field-list">${fieldAlerts.map(({ field, snapshot }) => renderFieldCard(field, snapshot)).join('')}</div>`
        : '<div class="mobile-empty-state">Nenhum talhão sob estresse hídrico no momento.</div>'}
    </div>
  `;

  container.innerHTML = `${reportSectionHtml}${meteorologicalAlertsHtml}${fieldsAlertHtml}`;
}

function renderAll() {
  renderPropertySelector();
  renderDateContext();
  renderSprayCard();
  renderTrafficCard();
  renderFields();
  renderOperationsSummary();
  renderAlerts();
  propertiesManager?.render();
  cropsManager?.render();
}

async function handleFieldsChanged({ fieldId = null, deleted = false, refreshWater = false } = {}) {
  if (deleted && mobileState.activeFieldId === fieldId) {
    mobileState.activeFieldId = null;
    destroyFieldChart();
  }
  delete mobileState.fieldErrors[fieldId];
  renderAll();
  propertiesManager?.render();
  cropsManager?.render();
  if (refreshWater && fieldId && getActivePropertyFields().some((field) => field.id === fieldId)) {
    await loadFieldWaterBalance(fieldId, { force: true });
  } else if (mobileState.activeView === 'fields') {
    await loadActiveFieldsWaterData();
  }
}

async function loadOperationalData() {
  const propertyId = mobileState.activePropertyId;
  if (!propertyId) {
    mobileState.operationalData = null;
    mobileState.operationalError = null;
    setFreshness('Sem propriedade');
    renderAll();
    return;
  }

  const requestSequence = ++mobileState.requestSequence;
  mobileState.loadingOperational = true;
  mobileState.operationalError = null;
  setFreshness('Atualizando...', 'loading');
  renderSprayCard();
  renderTrafficCard();

  try {
    const service = window.ClimaSafra?.services?.agroclimate;
    if (!service) throw new Error('Serviço agroclimático indisponível.');
    const data = await service.getOperationalWindows(propertyId);
    if (requestSequence !== mobileState.requestSequence) return;
    mobileState.operationalData = data;
    const updated = formatUpdatedAt(data?.atualizadoEm);
    setFreshness(updated ? `Atualizado ${updated}` : 'Atualizado');
  } catch (error) {
    if (requestSequence !== mobileState.requestSequence) return;
    mobileState.operationalData = null;
    mobileState.operationalError = error;
    setFreshness('Erro ao atualizar', 'error');
  } finally {
    if (requestSequence === mobileState.requestSequence) {
      mobileState.loadingOperational = false;
      renderAll();
    }
  }
}

function setMobileView(viewName) {
  const validViews = ['home', 'fields', 'operations', 'alerts', 'properties', 'crops'];
  const nextView = validViews.includes(viewName) ? viewName : 'home';
  mobileState.activeView = nextView;

  document.querySelectorAll('[data-mobile-view-panel]').forEach((view) => {
    view.classList.toggle('active', view.dataset.mobileViewPanel === nextView);
  });
  document.querySelectorAll('[data-mobile-view]').forEach((button) => {
    const active = button.dataset.mobileView === nextView;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });

  document.querySelector('.mobile-main')?.scrollTo({ top: 0, behavior: 'smooth' });
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (nextView === 'fields') {
    renderFields();
    loadActiveFieldsWaterData();
  }

  if (nextView === 'operations') {
    renderOperationsSummary();
    if (!mobileState.operationalData && !mobileState.loadingOperational && mobileState.activePropertyId) {
      loadOperationalData();
    }
  }

  if (nextView === 'alerts') {
    renderAlerts();
    loadActiveFieldsWaterData();
    if (!mobileState.dailyReportData && !mobileState.loadingDailyReport) {
      loadDailyReportData();
    }
  }
}

function setActiveProperty(propertyId) {
  const properties = getAppState().properties || [];
  const selected = properties.find((property) => property.id === propertyId);
  mobileState.activePropertyId = selected?.id || properties[0]?.id || null;
  mobileState.operationalData = null;
  mobileState.operationalError = null;
  mobileState.dailyReportData = null;
  mobileState.dailyReportError = null;
  mobileState.activeFieldId = null;
  mobileState.fieldFilter = 'ALL';
  mobileState.fieldSearch = '';
  destroyFieldChart();
  getLegacyBridge()?.setActivePropertyId?.(mobileState.activePropertyId);
  renderAll();
  const operationalPromise = loadOperationalData();
  if (mobileState.activeView === 'fields') loadActiveFieldsWaterData();
  if (mobileState.activeView === 'alerts') {
    loadActiveFieldsWaterData();
    loadDailyReportData();
  }
  return operationalPromise;
}

function refresh({ reloadOperational = false } = {}) {
  const appState = getAppState();
  const properties = appState.properties || [];
  const requestedId = appState.activePropertyId || mobileState.activePropertyId;
  const selected = properties.find((property) => property.id === requestedId);
  const nextId = selected?.id || properties[0]?.id || null;
  const propertyChanged = nextId !== mobileState.activePropertyId;

  mobileState.activePropertyId = nextId;
  if (propertyChanged) {
    mobileState.dailyReportData = null;
    mobileState.dailyReportError = null;
    mobileState.activeFieldId = null;
    mobileState.fieldFilter = 'ALL';
    mobileState.fieldSearch = '';
    destroyFieldChart();
  }
  getLegacyBridge()?.setActivePropertyId?.(nextId);
  renderAll();

  if (mobileState.activeView === 'fields') loadActiveFieldsWaterData();
  if (mobileState.activeView === 'alerts') {
    loadActiveFieldsWaterData();
    if (propertyChanged || reloadOperational || (!mobileState.dailyReportData && !mobileState.loadingDailyReport)) {
      loadDailyReportData();
    }
  }

  if (propertyChanged || reloadOperational || (!mobileState.operationalData && !mobileState.loadingOperational)) {
    return loadOperationalData();
  }

  return Promise.resolve();
}

function init() {
  if (mobileState.initialized) return;
  const shell = document.getElementById('mobileAppShell');
  if (!shell) return;

  mobileState.initialized = true;

  propertiesManager = createMobilePropertiesManager({
    getAppState,
    getServices: () => window.ClimaSafra?.services || {},
    navigate: setMobileView,
    setActiveProperty,
    reloadProperties: () => getLegacyBridge()?.reloadProperties?.(),
    showToast: (...args) => getLegacyBridge()?.showToast?.(...args),
  });
  cropsManager = createMobileCropsManager({
    getAppState,
    getServices: () => window.ClimaSafra?.services || {},
    getActiveProperty,
    navigate: setMobileView,
    openFieldDetail,
    reloadProperties: () => getLegacyBridge()?.reloadProperties?.(),
    refreshField: (fieldId) => loadFieldWaterBalance(fieldId, { force: true }),
    showToast: (...args) => getLegacyBridge()?.showToast?.(...args),
  });
  fieldsManager = createMobileFieldsManager({
    getAppState,
    getServices: () => window.ClimaSafra?.services || {},
    getActiveProperty,
    onFieldsChanged: handleFieldsChanged,
    openProperties: () => propertiesManager?.open(),
    showToast: (...args) => getLegacyBridge()?.showToast?.(...args),
  });
  propertiesManager.init();
  cropsManager.init();
  fieldsManager.init();

  document.getElementById('mobilePropertySelector')?.addEventListener('change', (event) => {
    setActiveProperty(event.target.value);
  });

  const menuToggle = document.getElementById('mobileMenuToggle');
  const headerMenu = document.getElementById('mobileHeaderMenu');
  const closeHeaderMenu = () => {
    if (headerMenu) headerMenu.hidden = true;
    menuToggle?.setAttribute('aria-expanded', 'false');
  };

  menuToggle?.addEventListener('click', (event) => {
    event.stopPropagation();
    const willOpen = Boolean(headerMenu?.hidden);
    if (headerMenu) headerMenu.hidden = !willOpen;
    menuToggle.setAttribute('aria-expanded', String(willOpen));
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('#mobileHeaderMenu') && !event.target.closest('#mobileMenuToggle')) {
      closeHeaderMenu();
    }
  });

  document.getElementById('mobileFieldSearch')?.addEventListener('input', (event) => {
    mobileState.fieldSearch = event.target.value;
    renderFields();
  });

  shell.addEventListener('click', (event) => {
    if (event.target.closest('[data-mobile-toggle-theme]')) {
      getLegacyBridge()?.toggleTheme?.();
      closeHeaderMenu();
      requestAnimationFrame(() => renderFields());
    }

    if (event.target.closest('[data-mobile-logout]')) {
      closeHeaderMenu();
      getLegacyBridge()?.logout?.();
      return;
    }

    if (event.target.closest('[data-mobile-open-properties]')) closeHeaderMenu();

    const navButton = event.target.closest('[data-mobile-view]');
    if (navButton) setMobileView(navButton.dataset.mobileView);

    const viewTarget = event.target.closest('[data-mobile-view-target]');
    if (viewTarget) setMobileView(viewTarget.dataset.mobileViewTarget);

    if (event.target.closest('[data-mobile-retry]')) loadOperationalData();

    const filter = event.target.closest('[data-mobile-field-filter]');
    if (filter) {
      mobileState.fieldFilter = filter.dataset.mobileFieldFilter;
      renderFields();
    }

    const fieldOpen = event.target.closest('[data-mobile-field-open]');
    if (fieldOpen) openFieldDetail(fieldOpen.dataset.mobileFieldOpen);

    if (event.target.closest('[data-mobile-field-back]')) closeFieldDetail();

    const fieldRetry = event.target.closest('[data-mobile-field-retry]');
    if (fieldRetry) loadFieldWaterBalance(fieldRetry.dataset.mobileFieldRetry, { force: true });

    if (event.target.closest('[data-mobile-report-retry]')) loadDailyReportData({ force: true });

    const sendEmailBtn = event.target.closest('[data-mobile-send-report-email]');
    if (sendEmailBtn) openSendReportEmailDialog(sendEmailBtn.dataset.mobileSendReportEmail);

    const openReportBtn = event.target.closest('[data-mobile-open-full-report]');
    if (openReportBtn) window.abrirModalRelatorioDiario?.(openReportBtn.dataset.mobileOpenFullReport);

    if (event.target.closest('[data-mobile-report-email-close]')) closeReportEmailDialog();
  });

  shell.addEventListener('submit', (event) => {
    const reportEmailForm = event.target.closest('[data-mobile-report-email-form]');
    if (!reportEmailForm) return;
    event.preventDefault();
    submitSendReportEmail(reportEmailForm);
  });

  setMobileView('home');
  renderAll();
}

export const MobileShell = Object.freeze({
  init,
  refresh,
  setView: setMobileView,
  setActiveProperty,
  openFieldDetail,
});
