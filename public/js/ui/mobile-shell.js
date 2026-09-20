const mobileState = {
  activeView: 'home',
  activePropertyId: null,
  operationalData: null,
  loadingOperational: false,
  operationalError: null,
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
  const waterData = getAppState().fieldsWaterStatus?.[fieldId];
  const records = waterData?.balancoHistoricoEPrevisao;
  if (!Array.isArray(records) || records.length === 0) return null;
  return records.find((record) => !record.isHistorico) || records[0] || null;
}

function renderFieldCard(field, snapshot) {
  const crop = Array.isArray(field.culturas) ? field.culturas[0] : null;
  const status = snapshot.statusEstresse;
  const isCritical = status === 'CRITICO';
  const icon = isCritical ? 'fa-circle-exclamation' : 'fa-triangle-exclamation';
  const label = isCritical ? 'CRÍTICO' : 'ATENÇÃO';

  return `
    <article class="mobile-field-card${isCritical ? ' is-critical' : ''}">
      <div class="mobile-field-name">${escapeHtml(field.nome)}</div>
      ${crop ? `<div class="mobile-field-meta">${escapeHtml(crop.tipo)}${crop.estadioAtual ? ` · ${escapeHtml(crop.estadioAtual)}` : ''}</div>` : ''}
      <div class="mobile-status mobile-status--${isCritical ? 'bad' : 'warn'}">
        <i class="fa-solid ${icon}" aria-hidden="true"></i>
        ${label}${snapshot.porcentagemAguaDisponivel !== undefined ? ` · Água disponível ${formatNumber(snapshot.porcentagemAguaDisponivel, '%')}` : ''}
      </div>
      <div class="mobile-field-meta">
        ${snapshot.armazenamento !== undefined ? `ARM ${formatNumber(snapshot.armazenamento, ' mm')}` : ''}
        ${snapshot.armazenamento !== undefined && snapshot.capacidadeArmazenamento !== undefined ? ' / ' : ''}
        ${snapshot.capacidadeArmazenamento !== undefined ? `CAD ${formatNumber(snapshot.capacidadeArmazenamento, ' mm')}` : ''}
      </div>
    </article>
  `;
}

function renderFields() {
  const property = getActiveProperty();
  const fields = Array.isArray(property?.talhoes) ? property.talhoes : [];
  const attention = fields
    .map((field) => ({ field, snapshot: getFieldWaterSnapshot(field.id) }))
    .filter(({ snapshot }) => snapshot && ['CRITICO', 'ATENCAO'].includes(snapshot.statusEstresse))
    .sort((a, b) => (a.snapshot.statusEstresse === 'CRITICO' ? -1 : 1) - (b.snapshot.statusEstresse === 'CRITICO' ? -1 : 1));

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

  const allFieldsContainer = document.getElementById('mobileFieldsList');
  if (allFieldsContainer) {
    allFieldsContainer.innerHTML = fields.length
      ? fields.map((field) => {
        const crop = Array.isArray(field.culturas) ? field.culturas[0] : null;
        const snapshot = getFieldWaterSnapshot(field.id);
        return `
          <article class="mobile-field-card${snapshot?.statusEstresse === 'CRITICO' ? ' is-critical' : ''}">
            <div class="mobile-field-name">${escapeHtml(field.nome)}</div>
            <div class="mobile-field-meta">
              ${escapeHtml(crop?.tipo || 'Sem cultura associada')}${crop?.estadioAtual ? ` · ${escapeHtml(crop.estadioAtual)}` : ''}
              ${field.areaHectares !== undefined ? ` · ${formatNumber(field.areaHectares, ' ha')}` : ''}
            </div>
            ${snapshot ? `<div class="mobile-field-meta">Água disponível: ${formatNumber(snapshot.porcentagemAguaDisponivel, '%')} · ${escapeHtml(snapshot.statusEstresse)}</div>` : ''}
          </article>
        `;
      }).join('')
      : '<div class="mobile-empty-state">Nenhum talhão cadastrado nesta propriedade.</div>';
  }
}

function renderOperationsSummary() {
  const container = document.getElementById('mobileOperationsSummary');
  if (!container) return;
  const current = mobileState.operationalData?.condicaoAtual
    ?? mobileState.operationalData?.janelasPulverizacaoProximas24h?.[0]
    ?? null;
  const traffic = mobileState.operationalData?.janelasTrafegoProximos7Dias?.[0] ?? null;

  container.innerHTML = `
    <article class="mobile-card"><div class="mobile-card-body">
      <div class="mobile-card-kicker">Pulverização</div>
      <p class="mobile-view-copy">${current ? escapeHtml(current.motivo) : 'Condição operacional ainda não carregada.'}</p>
    </div></article>
    <article class="mobile-card"><div class="mobile-card-body">
      <div class="mobile-card-kicker">Tráfego de máquinas</div>
      <p class="mobile-view-copy">${traffic ? escapeHtml(traffic.recomendacao) : 'Condição de tráfego ainda não carregada.'}</p>
    </div></article>
  `;
}

function renderAlerts() {
  const container = document.getElementById('mobileAlertsList');
  if (!container) return;
  const property = getActiveProperty();
  const fields = Array.isArray(property?.talhoes) ? property.talhoes : [];
  const alerts = fields
    .map((field) => ({ field, snapshot: getFieldWaterSnapshot(field.id) }))
    .filter(({ snapshot }) => snapshot && ['CRITICO', 'ATENCAO'].includes(snapshot.statusEstresse));

  container.innerHTML = alerts.length
    ? alerts.map(({ field, snapshot }) => renderFieldCard(field, snapshot)).join('')
    : '<div class="mobile-empty-state">Nenhum alerta carregado.</div>';
}

function renderAll() {
  renderPropertySelector();
  renderDateContext();
  renderSprayCard();
  renderTrafficCard();
  renderFields();
  renderOperationsSummary();
  renderAlerts();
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
  const validViews = ['home', 'fields', 'operations', 'alerts'];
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
}

function setActiveProperty(propertyId) {
  const properties = getAppState().properties || [];
  const selected = properties.find((property) => property.id === propertyId);
  mobileState.activePropertyId = selected?.id || properties[0]?.id || null;
  mobileState.operationalData = null;
  mobileState.operationalError = null;
  getLegacyBridge()?.setActivePropertyId?.(mobileState.activePropertyId);
  renderAll();
  return loadOperationalData();
}

function refresh({ reloadOperational = false } = {}) {
  const appState = getAppState();
  const properties = appState.properties || [];
  const requestedId = appState.activePropertyId || mobileState.activePropertyId;
  const selected = properties.find((property) => property.id === requestedId);
  const nextId = selected?.id || properties[0]?.id || null;
  const propertyChanged = nextId !== mobileState.activePropertyId;

  mobileState.activePropertyId = nextId;
  getLegacyBridge()?.setActivePropertyId?.(nextId);
  renderAll();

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

  document.getElementById('mobilePropertySelector')?.addEventListener('change', (event) => {
    setActiveProperty(event.target.value);
  });

  document.getElementById('mobileThemeToggle')?.addEventListener('click', () => {
    getLegacyBridge()?.toggleTheme?.();
  });

  document.getElementById('mobileRegisterRainBtn')?.addEventListener('click', () => {
    getLegacyBridge()?.showToast?.('Registro de pluviometria será habilitado em breve.', 'info');
  });

  shell.addEventListener('click', (event) => {
    const navButton = event.target.closest('[data-mobile-view]');
    if (navButton) setMobileView(navButton.dataset.mobileView);

    const viewTarget = event.target.closest('[data-mobile-view-target]');
    if (viewTarget) setMobileView(viewTarget.dataset.mobileViewTarget);

    if (event.target.closest('[data-mobile-retry]')) loadOperationalData();
  });

  setMobileView('home');
  renderAll();
}

export const MobileShell = Object.freeze({
  init,
  refresh,
  setView: setMobileView,
  setActiveProperty,
});
