function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatNumber(value, suffix = '') {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return `${numeric.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${suffix}`;
}

function formatDate(value) {
  if (!value) return '—';
  const [year, month, day] = String(value).slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : String(value);
}

function clampPercentage(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.min(100, numeric)) : 0;
}

export function createMobileCropsManager({
  getAppState,
  getServices,
  getActiveProperty,
  navigate,
  openFieldDetail,
  reloadProperties,
  refreshField,
  showToast,
}) {
  const state = {
    initialized: false,
    busy: false,
    returnFieldId: null,
    showingPhenology: false,
    phenologyCache: new Map(),
  };

  function getOverlay() {
    return document.getElementById('mobileManagementOverlay');
  }

  function getDialog() {
    return document.getElementById('mobileManagementDialog');
  }

  function closeDialog() {
    if (state.busy) return;
    const overlay = getOverlay();
    if (overlay) overlay.hidden = true;
    const dialog = getDialog();
    if (dialog) dialog.innerHTML = '';
  }

  function openDialog(content) {
    const overlay = getOverlay();
    const dialog = getDialog();
    if (!overlay || !dialog) return;
    dialog.innerHTML = content;
    overlay.hidden = false;
    requestAnimationFrame(() => dialog.querySelector('input, select, button')?.focus());
  }

  function getFields() {
    const property = getActiveProperty();
    return Array.isArray(property?.talhoes) ? property.talhoes : [];
  }

  function getFieldName(talhaoId) {
    if (!talhaoId) return null;
    return getFields().find((field) => field.id === talhaoId)?.nome || null;
  }

  function fieldSelectOptions(selectedId = '') {
    const fields = getFields();
    return [
      `<option value=""${selectedId ? '' : ' selected'}>Sem talhão específico (toda a propriedade)</option>`,
      ...fields.map((field) => (
        `<option value="${escapeHtml(field.id)}"${field.id === selectedId ? ' selected' : ''}>${escapeHtml(field.nome)} (${formatNumber(field.areaHectares, ' ha')})</option>`
      )),
    ].join('');
  }

  function getPropertyCrops() {
    const property = getActiveProperty();
    const crops = new Map();
    (property?.culturas || []).forEach((crop) => crops.set(crop.id, crop));
    (property?.talhoes || []).forEach((field) => {
      (field.culturas || []).forEach((crop) => crops.set(crop.id, { ...crop, talhaoId: crop.talhaoId || field.id }));
    });
    return [...crops.values()];
  }

  function findCrop(cropId) {
    return getPropertyCrops().find((crop) => crop.id === cropId) || null;
  }

  function findLinkedFieldId(crop) {
    if (crop?.talhaoId) return crop.talhaoId;
    const property = getActiveProperty();
    return property?.talhoes?.find((field) => field.culturas?.some((item) => item.id === crop?.id))?.id || null;
  }

  function render({ force = false } = {}) {
    if (state.showingPhenology && !force) return;
    const container = document.getElementById('mobileCropsContent');
    if (!container) return;
    const property = getActiveProperty();
    const crops = getPropertyCrops();
    container.innerHTML = `
      <button type="button" class="mobile-management-back" data-mobile-crops-back><i class="fa-solid fa-arrow-left"></i> Talhões</button>
      <p class="mobile-eyebrow">${escapeHtml(property?.nome || 'Propriedade ativa')}</p>
      <h2 class="mobile-view-title">Culturas da propriedade</h2>
      <p class="mobile-view-copy">${crops.length} ${crops.length === 1 ? 'cultura cadastrada' : 'culturas cadastradas'}</p>
      <button type="button" class="mobile-primary-action" data-mobile-crop-create><i class="fa-solid fa-plus"></i> Nova cultura</button>
      <div class="mobile-management-list">
        ${crops.length ? crops.map((crop) => {
          const fieldId = findLinkedFieldId(crop);
          const fieldName = getFieldName(fieldId);
          return `
            <article class="mobile-crop-card">
              <div class="mobile-management-card-head">
                <div>
                  <h3>${escapeHtml(crop.tipo)}</h3>
                  <p>Estádio cadastrado: <strong>${escapeHtml(crop.estadioAtual)}</strong></p>
                  <p>${fieldName ? `Talhão: <strong>${escapeHtml(fieldName)}</strong>` : 'Sem talhão específico'}</p>
                </div>
                <span class="mobile-crop-date">Plantio ${formatDate(crop.dataPlantio)}</span>
              </div>
              <div class="mobile-management-card-actions">
                <button type="button" class="mobile-inline-action" data-mobile-crop-phenology="${escapeHtml(crop.id)}"><i class="fa-solid fa-chart-line"></i> Ver fenologia</button>
                <button type="button" class="mobile-inline-action" data-mobile-crop-stage="${escapeHtml(crop.id)}"><i class="fa-solid fa-pen"></i> Atualizar estádio</button>
                <details class="mobile-more-actions"><summary aria-label="Mais ações para ${escapeHtml(crop.tipo)}"><i class="fa-solid fa-ellipsis"></i></summary><button type="button" class="mobile-danger-action" data-mobile-crop-delete="${escapeHtml(crop.id)}" aria-label="Excluir cultura ${escapeHtml(crop.tipo)}">Excluir cultura</button></details>
              </div>
            </article>
          `;
        }).join('') : '<div class="mobile-empty-state"><strong>Nenhuma cultura cadastrada nesta propriedade.</strong><br>Use o cadastro para iniciar um ciclo de acompanhamento.</div>'}
      </div>
    `;
  }

  function cropForm(defaultFieldId = null) {
    const selectedFieldId = defaultFieldId || state.returnFieldId || '';
    return `
      <div class="mobile-dialog-head"><div><p class="mobile-eyebrow">Cadastro</p><h2>Nova cultura</h2></div><button type="button" class="mobile-dialog-close" data-mobile-crop-dialog-close aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button></div>
      <form class="mobile-form" data-mobile-crop-form>
        <label class="mobile-form-field"><span>Cultura</span><input name="tipo" required minlength="2" placeholder="SOJA ou MILHO" autocapitalize="characters"></label>
        <label class="mobile-form-field"><span>Estádio atual</span><input name="estadioAtual" required placeholder="R1" autocapitalize="characters"></label>
        <label class="mobile-form-field"><span>Produtividade esperada</span><input name="produtividadeEsperada" type="number" inputmode="decimal" min="0.01" step="0.01" required></label>
        <label class="mobile-form-field"><span>Data de plantio</span><input name="dataPlantio" type="date" required></label>
        <label class="mobile-form-field"><span>Talhão vinculado (opcional)</span><select name="talhaoId">${fieldSelectOptions(selectedFieldId)}</select></label>
        <p class="mobile-form-error" data-mobile-form-error hidden></p>
        <div class="mobile-form-actions"><button type="button" class="mobile-secondary-button" data-mobile-crop-dialog-close>Cancelar</button><button type="submit" class="mobile-primary-button">Salvar cultura</button></div>
      </form>
    `;
  }

  function stageForm(crop) {
    const currentFieldId = findLinkedFieldId(crop) || '';
    return `
      <div class="mobile-dialog-head"><div><p class="mobile-eyebrow">${escapeHtml(crop.tipo)}</p><h2>Atualizar estádio</h2></div><button type="button" class="mobile-dialog-close" data-mobile-crop-dialog-close aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button></div>
      <form class="mobile-form" data-mobile-crop-stage-form data-crop-id="${escapeHtml(crop.id)}">
        <div class="mobile-current-value">Atual: <strong>${escapeHtml(crop.estadioAtual)}</strong></div>
        <label class="mobile-form-field"><span>Novo estádio</span><input name="estadioAtual" required value="${escapeHtml(crop.estadioAtual)}" autocapitalize="characters"></label>
        <label class="mobile-form-field"><span>Talhão vinculado (opcional)</span><select name="talhaoId">${fieldSelectOptions(currentFieldId)}</select></label>
        <p class="mobile-form-error" data-mobile-form-error hidden></p>
        <div class="mobile-form-actions"><button type="button" class="mobile-secondary-button" data-mobile-crop-dialog-close>Cancelar</button><button type="submit" class="mobile-primary-button">Atualizar</button></div>
      </form>
    `;
  }

  function openDelete(crop) {
    openDialog(`
      <div class="mobile-dialog-head"><div><p class="mobile-eyebrow">Confirmação</p><h2>Excluir cultura ${escapeHtml(crop.tipo)}?</h2></div><button type="button" class="mobile-dialog-close" data-mobile-crop-dialog-close aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button></div>
      <p class="mobile-dialog-copy">A cultura será removida deste ciclo de acompanhamento.</p>
      <p class="mobile-form-error" data-mobile-form-error hidden></p>
      <div class="mobile-form-actions"><button type="button" class="mobile-secondary-button" data-mobile-crop-dialog-close>Cancelar</button><button type="button" class="mobile-danger-button" data-mobile-crop-delete-confirm="${escapeHtml(crop.id)}">Excluir cultura</button></div>
    `);
  }

  async function syncAfterMutation(crop, message, nextFieldId = null) {
    const affectedIds = [...new Set([findLinkedFieldId(crop), nextFieldId].filter(Boolean))];
    affectedIds.forEach((id) => { delete getAppState().fieldsWaterStatus[id]; });
    await reloadProperties();
    await Promise.allSettled(affectedIds.map((id) => refreshField(id)));
    render();
    showToast(message, 'success');
  }

  async function submitCreate(form) {
    if (state.busy) return;
    const property = getActiveProperty();
    if (!property) return;
    const data = new FormData(form);
    const talhaoId = String(data.get('talhaoId') || '').trim();
    const payload = {
      tipo: String(data.get('tipo') || '').trim().toUpperCase(),
      estadioAtual: String(data.get('estadioAtual') || '').trim().toUpperCase(),
      produtividadeEsperada: Number(data.get('produtividadeEsperada')),
      dataPlantio: String(data.get('dataPlantio') || ''),
    };
    if (talhaoId) payload.talhaoId = talhaoId;
    const error = form.querySelector('[data-mobile-form-error]');
    const submit = form.querySelector('[type="submit"]');
    if (!payload.tipo || !payload.estadioAtual || !(payload.produtividadeEsperada > 0) || !payload.dataPlantio) {
      error.textContent = 'Preencha todos os campos com valores válidos.'; error.hidden = false; return;
    }
    state.busy = true; submit.disabled = true; submit.textContent = 'Salvando...'; error.hidden = true;
    try {
      await getServices().crops.create(property.id, payload);
      if (talhaoId) delete getAppState().fieldsWaterStatus[talhaoId];
      await reloadProperties();
      if (talhaoId) await refreshField(talhaoId);
      state.busy = false; closeDialog(); render(); showToast('Cultura cadastrada com sucesso.', 'success');
    } catch (requestError) {
      state.busy = false; submit.disabled = false; submit.textContent = 'Salvar cultura'; error.textContent = requestError.message || 'Não foi possível cadastrar a cultura.'; error.hidden = false;
    }
  }

  async function submitStage(form) {
    if (state.busy) return;
    const crop = findCrop(form.dataset.cropId);
    if (!crop) return;
    const formData = new FormData(form);
    const estadioAtual = String(formData.get('estadioAtual') || '').trim().toUpperCase();
    const rawTalhaoId = String(formData.get('talhaoId') || '').trim();
    const talhaoId = rawTalhaoId || null;
    const error = form.querySelector('[data-mobile-form-error]');
    const submit = form.querySelector('[type="submit"]');
    if (!estadioAtual) { error.textContent = 'Informe o novo estádio.'; error.hidden = false; return; }
    state.busy = true; submit.disabled = true; submit.textContent = 'Atualizando...'; error.hidden = true;
    try {
      await getServices().crops.update(crop.id, { estadioAtual, talhaoId });
      state.phenologyCache.delete(crop.id);
      await syncAfterMutation(crop, 'Estádio atualizado com sucesso.', talhaoId);
      state.busy = false; closeDialog();
    } catch (requestError) {
      state.busy = false; submit.disabled = false; submit.textContent = 'Atualizar'; error.textContent = requestError.message || 'Não foi possível atualizar o estádio.'; error.hidden = false;
    }
  }

  async function remove(cropId) {
    if (state.busy) return;
    const crop = findCrop(cropId);
    if (!crop) return;
    const button = getDialog()?.querySelector('[data-mobile-crop-delete-confirm]');
    const error = getDialog()?.querySelector('[data-mobile-form-error]');
    state.busy = true;
    if (button) { button.disabled = true; button.textContent = 'Excluindo...'; }
    try {
      await getServices().crops.remove(crop.id);
      state.phenologyCache.delete(crop.id);
      await syncAfterMutation(crop, 'Cultura removida com sucesso.');
      state.busy = false; closeDialog();
    } catch (requestError) {
      state.busy = false;
      if (button) { button.disabled = false; button.textContent = 'Excluir cultura'; }
      if (error) { error.textContent = requestError.message || 'Não foi possível excluir a cultura.'; error.hidden = false; }
    }
  }

  function renderPhenology(report) {
    const container = document.getElementById('mobileCropsContent');
    if (!container) return;
    const crop = report.cultura || {};
    const analysis = report.analise || {};
    const progress = clampPercentage(analysis.progressoCicloPercentual);
    const stages = Array.isArray(analysis.estadiosCiclo) ? analysis.estadiosCiclo : [];
    state.showingPhenology = true;
    container.innerHTML = `
      <button type="button" class="mobile-management-back" data-mobile-phenology-back><i class="fa-solid fa-arrow-left"></i> ${state.returnFieldId ? 'Talhão' : 'Culturas'}</button>
      <p class="mobile-eyebrow">Fenologia</p>
      <h2 class="mobile-view-title">${escapeHtml(crop.tipo || 'Cultura')}</h2>
      <p class="mobile-view-copy">Acompanhamento térmico calculado pelo backend.</p>
      <section class="mobile-section-card">
        <div class="mobile-detail-row"><span>Estádio cadastrado</span><strong>${escapeHtml(crop.estadioAtual || '—')}</strong></div>
        <div class="mobile-detail-row"><span>Estádio estimado por GDA</span><strong>${escapeHtml(analysis.estadioAtual || '—')}${analysis.descricaoEstadioAtual ? ` · ${escapeHtml(analysis.descricaoEstadioAtual)}` : ''}</strong></div>
        <div class="mobile-detail-row"><span>GDA acumulado</span><strong>${formatNumber(analysis.gdaAcumulado)}</strong></div>
        <div class="mobile-detail-row"><span>Próximo estádio</span><strong>${escapeHtml(analysis.proximoEstadio || '—')}</strong></div>
        ${analysis.diasRestantesParaProximo !== undefined ? `<div class="mobile-detail-row"><span>Estimativa</span><strong>${analysis.diasRestantesParaProximo} dias</strong></div>` : ''}
        ${analysis.dataEstimadaColheita ? `<div class="mobile-detail-row"><span>Colheita estimada</span><strong>${formatDate(analysis.dataEstimadaColheita)}</strong></div>` : ''}
      </section>
      <section class="mobile-section-card">
        <div class="mobile-detail-heading"><span>Progresso do ciclo</span><strong>${formatNumber(progress, '%')}</strong></div>
        <div class="mobile-phenology-progress" role="img" aria-label="${formatNumber(progress, '%')} do ciclo"><div style="width:${progress}%"></div></div>
        ${analysis.estaEmFaseCritica ? '<p class="mobile-critical-phase"><i class="fa-solid fa-triangle-exclamation"></i> Fase sensível ao estresse hídrico</p>' : ''}
      </section>
      ${stages.length ? `<section class="mobile-section-card"><div class="mobile-detail-heading"><span>Estádios do ciclo</span></div><ol class="mobile-stage-timeline">${stages.map((stage) => {
        const icon = stage.status === 'CONCLUIDO' ? 'fa-check' : stage.status === 'ATUAL' ? 'fa-circle' : 'fa-circle-dot';
        return `<li class="is-${String(stage.status).toLowerCase()}"><i class="fa-solid ${icon}"></i><div><strong>${escapeHtml(stage.estadio)}</strong>${stage.descricao ? `<span>${escapeHtml(stage.descricao)}</span>` : ''}</div></li>`;
      }).join('')}</ol></section>` : ''}
    `;
  }

  async function openPhenology(cropId, fieldId = null) {
    const container = document.getElementById('mobileCropsContent');
    state.returnFieldId = fieldId || findLinkedFieldId(findCrop(cropId));
    state.showingPhenology = true;
    navigate('crops');
    if (state.phenologyCache.has(cropId)) { renderPhenology(state.phenologyCache.get(cropId)); return; }
    if (container) container.innerHTML = '<div class="mobile-loading-state"><i class="fa-solid fa-circle-notch fa-spin"></i> Carregando fenologia...</div>';
    try {
      const report = await getServices().agroclimate.getPhenology(cropId);
      state.phenologyCache.set(cropId, report);
      renderPhenology(report);
    } catch (error) {
      if (container) container.innerHTML = `<button type="button" class="mobile-management-back" data-mobile-phenology-back><i class="fa-solid fa-arrow-left"></i> Voltar</button><div class="mobile-error-state">${escapeHtml(error.message || 'Não foi possível carregar a fenologia.')}</div>`;
    }
  }

  function open({ fieldId = null } = {}) {
    state.returnFieldId = fieldId;
    state.showingPhenology = false;
    render({ force: true });
    navigate('crops');
  }

  function backFromPhenology() {
    state.showingPhenology = false;
    if (state.returnFieldId) openFieldDetail(state.returnFieldId);
    else { render({ force: true }); navigate('crops'); }
  }

  function init() {
    if (state.initialized) return;
    state.initialized = true;
    document.addEventListener('click', (event) => {
      const openCrops = event.target.closest('[data-mobile-open-crops]');
      if (openCrops) open({ fieldId: openCrops.dataset.mobileFieldId || null });
      if (event.target.closest('[data-mobile-crops-back]')) navigate('fields');
      if (event.target.closest('[data-mobile-crop-create]')) openDialog(cropForm());
      const stage = event.target.closest('[data-mobile-crop-stage]');
      if (stage) { const crop = findCrop(stage.dataset.mobileCropStage); if (crop) openDialog(stageForm(crop)); }
      const deleting = event.target.closest('[data-mobile-crop-delete]');
      if (deleting) { const crop = findCrop(deleting.dataset.mobileCropDelete); if (crop) openDelete(crop); }
      const confirm = event.target.closest('[data-mobile-crop-delete-confirm]');
      if (confirm) remove(confirm.dataset.mobileCropDeleteConfirm);
      const phenology = event.target.closest('[data-mobile-crop-phenology]');
      if (phenology) openPhenology(phenology.dataset.mobileCropPhenology, phenology.dataset.mobileFieldId || null);
      if (event.target.closest('[data-mobile-phenology-back]')) backFromPhenology();
      if (event.target.closest('[data-mobile-crop-dialog-close]')) closeDialog();
    });
    document.addEventListener('submit', (event) => {
      const createForm = event.target.closest('[data-mobile-crop-form]');
      const stageFormElement = event.target.closest('[data-mobile-crop-stage-form]');
      if (!createForm && !stageFormElement) return;
      event.preventDefault();
      if (createForm) submitCreate(createForm);
      if (stageFormElement) submitStage(stageFormElement);
    });
    render();
  }

  return Object.freeze({ init, open, render, openPhenology, closeDialog });
}
