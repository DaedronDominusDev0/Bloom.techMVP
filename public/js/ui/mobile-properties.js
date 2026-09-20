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

export function createMobilePropertiesManager({
  getAppState,
  getServices,
  navigate,
  setActiveProperty,
  reloadProperties,
  showToast,
}) {
  const state = {
    initialized: false,
    busy: false,
  };

  function getProperties() {
    return getAppState().properties || [];
  }

  function getActivePropertyId() {
    return getAppState().activePropertyId || null;
  }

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

  function render() {
    const container = document.getElementById('mobilePropertiesContent');
    if (!container) return;
    const properties = getProperties();
    const activeId = getActivePropertyId();
    const totalArea = properties.reduce((total, property) => total + (Number(property.areaHectares) || 0), 0);

    container.innerHTML = `
      <button type="button" class="mobile-management-back" data-mobile-properties-back>
        <i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Início
      </button>
      <p class="mobile-eyebrow">Gestão da conta</p>
      <h2 class="mobile-view-title">Suas propriedades</h2>
      <p class="mobile-view-copy">${properties.length} ${properties.length === 1 ? 'propriedade' : 'propriedades'} · ${formatNumber(totalArea, ' ha')}</p>
      <button type="button" class="mobile-primary-action" data-mobile-property-create>
        <i class="fa-solid fa-plus" aria-hidden="true"></i> Nova propriedade
      </button>
      <div class="mobile-management-list">
        ${properties.length ? properties.map((property) => {
          const isActive = property.id === activeId;
          const fieldsCount = Array.isArray(property.talhoes) ? property.talhoes.length : 0;
          return `
            <article class="mobile-property-card${isActive ? ' mobile-property-active' : ''}">
              <div class="mobile-management-card-head">
                <div>
                  <h3>${escapeHtml(property.nome)}</h3>
                  <p>${escapeHtml(property.cidade)} · ${escapeHtml(property.estado)}</p>
                </div>
                ${isActive ? '<span class="mobile-active-label"><i class="fa-solid fa-circle-check"></i> Propriedade ativa</span>' : ''}
              </div>
              <div class="mobile-management-facts">
                <span><strong>${formatNumber(property.areaHectares, ' ha')}</strong> de área</span>
                <span><strong>${fieldsCount}</strong> ${fieldsCount === 1 ? 'talhão' : 'talhões'}</span>
              </div>
              <div class="mobile-management-card-actions">
                ${isActive ? '' : `<button type="button" class="mobile-inline-action" data-mobile-property-use="${escapeHtml(property.id)}">Usar propriedade <i class="fa-solid fa-arrow-right"></i></button>`}
                <button type="button" class="mobile-inline-action" data-mobile-property-edit="${escapeHtml(property.id)}"><i class="fa-solid fa-pen"></i> Editar</button>
                <details class="mobile-more-actions">
                  <summary aria-label="Mais ações para ${escapeHtml(property.nome)}"><i class="fa-solid fa-ellipsis"></i></summary>
                  <button type="button" class="mobile-danger-action" data-mobile-property-delete="${escapeHtml(property.id)}" aria-label="Excluir propriedade ${escapeHtml(property.nome)}">Excluir propriedade</button>
                </details>
              </div>
            </article>
          `;
        }).join('') : `
          <div class="mobile-empty-state">
            <div class="mobile-field-empty-icon"><i class="fa-solid fa-seedling" aria-hidden="true"></i></div>
            <strong>Nenhuma propriedade cadastrada</strong><br>
            Cadastre sua primeira propriedade para começar o monitoramento.<br>
            <button type="button" class="mobile-inline-action" data-mobile-property-create><i class="fa-solid fa-plus"></i> Nova propriedade</button>
          </div>
        `}
      </div>
    `;
  }

  function propertyForm(property = null) {
    const editing = Boolean(property);
    return `
      <div class="mobile-dialog-head">
        <div><p class="mobile-eyebrow">${editing ? 'Editar' : 'Cadastro'}</p><h2>${editing ? 'Editar propriedade' : 'Nova propriedade'}</h2></div>
        <button type="button" class="mobile-dialog-close" data-mobile-dialog-close aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form class="mobile-form" data-mobile-property-form data-property-id="${escapeHtml(property?.id || '')}">
        <label class="mobile-form-field"><span>Nome</span><input name="nome" required minlength="3" value="${escapeHtml(property?.nome || '')}"></label>
        <label class="mobile-form-field"><span>Área (ha)</span><input name="areaHectares" type="number" inputmode="decimal" min="0.01" step="0.01" required value="${escapeHtml(property?.areaHectares ?? '')}"></label>
        <div class="mobile-form-grid">
          <label class="mobile-form-field"><span>Cidade</span><input name="cidade" required minlength="2" value="${escapeHtml(property?.cidade || '')}"></label>
          <label class="mobile-form-field mobile-form-field--uf"><span>UF</span><input name="estado" maxlength="2" minlength="2" required autocapitalize="characters" value="${escapeHtml(property?.estado || '')}"></label>
        </div>
        <label class="mobile-form-field"><span>Latitude</span><input name="latitude" type="number" inputmode="decimal" min="-90" max="90" step="any" required value="${escapeHtml(property?.latitude ?? '')}"></label>
        <label class="mobile-form-field"><span>Longitude</span><input name="longitude" type="number" inputmode="decimal" min="-180" max="180" step="any" required value="${escapeHtml(property?.longitude ?? '')}"></label>
        <p class="mobile-form-error" data-mobile-form-error hidden></p>
        <div class="mobile-form-actions"><button type="button" class="mobile-secondary-button" data-mobile-dialog-close>Cancelar</button><button type="submit" class="mobile-primary-button">${editing ? 'Salvar alterações' : 'Salvar propriedade'}</button></div>
      </form>
    `;
  }

  function openCreate() {
    openDialog(propertyForm());
  }

  function openEdit(propertyId) {
    const property = getProperties().find((item) => item.id === propertyId);
    if (property) openDialog(propertyForm(property));
  }

  function openDelete(propertyId) {
    const property = getProperties().find((item) => item.id === propertyId);
    if (!property) return;
    openDialog(`
      <div class="mobile-dialog-head"><div><p class="mobile-eyebrow">Confirmação</p><h2>Excluir ${escapeHtml(property.nome)}?</h2></div><button type="button" class="mobile-dialog-close" data-mobile-dialog-close aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button></div>
      <p class="mobile-dialog-copy">Esta ação também pode remover dados relacionados conforme as regras atuais do backend.</p>
      <p class="mobile-form-error" data-mobile-form-error hidden></p>
      <div class="mobile-form-actions"><button type="button" class="mobile-secondary-button" data-mobile-dialog-close>Cancelar</button><button type="button" class="mobile-danger-button" data-mobile-property-delete-confirm="${escapeHtml(property.id)}">Excluir propriedade</button></div>
    `);
  }

  async function submitForm(form) {
    if (state.busy) return;
    const data = new FormData(form);
    const propertyId = form.dataset.propertyId;
    const payload = {
      nome: String(data.get('nome') || '').trim(),
      areaHectares: Number(data.get('areaHectares')),
      cidade: String(data.get('cidade') || '').trim(),
      estado: String(data.get('estado') || '').trim().toUpperCase(),
      latitude: Number(data.get('latitude')),
      longitude: Number(data.get('longitude')),
    };
    const error = form.querySelector('[data-mobile-form-error]');
    const submit = form.querySelector('[type="submit"]');

    if (!payload.nome || !payload.cidade || payload.estado.length !== 2 || !Number.isFinite(payload.latitude) || !Number.isFinite(payload.longitude) || !(payload.areaHectares > 0)) {
      error.textContent = 'Revise os campos obrigatórios e os valores numéricos.';
      error.hidden = false;
      return;
    }

    state.busy = true;
    submit.disabled = true;
    submit.textContent = propertyId ? 'Atualizando...' : 'Salvando...';
    error.hidden = true;
    try {
      const service = getServices().properties;
      if (propertyId) await service.update(propertyId, payload);
      else await service.create(payload);
      await reloadProperties();
      state.busy = false;
      closeDialog();
      render();
      showToast(propertyId ? 'Propriedade atualizada com sucesso.' : 'Propriedade cadastrada com sucesso.', 'success');
    } catch (requestError) {
      state.busy = false;
      submit.disabled = false;
      submit.textContent = propertyId ? 'Salvar alterações' : 'Salvar propriedade';
      error.textContent = requestError.message || 'Não foi possível salvar a propriedade.';
      error.hidden = false;
    }
  }

  async function remove(propertyId) {
    if (state.busy) return;
    const button = getDialog()?.querySelector('[data-mobile-property-delete-confirm]');
    const error = getDialog()?.querySelector('[data-mobile-form-error]');
    state.busy = true;
    if (button) { button.disabled = true; button.textContent = 'Excluindo...'; }
    try {
      await getServices().properties.remove(propertyId);
      await reloadProperties();
      state.busy = false;
      closeDialog();
      render();
      showToast('Propriedade removida com sucesso.', 'success');
    } catch (requestError) {
      state.busy = false;
      if (button) { button.disabled = false; button.textContent = 'Excluir propriedade'; }
      if (error) { error.textContent = requestError.message || 'Não foi possível excluir a propriedade.'; error.hidden = false; }
    }
  }

  function open() {
    render();
    navigate('properties');
  }

  function init() {
    if (state.initialized) return;
    state.initialized = true;
    document.addEventListener('click', async (event) => {
      if (event.target.closest('[data-mobile-open-properties]')) open();
      if (event.target.closest('[data-mobile-properties-back]')) navigate('home');
      if (event.target.closest('[data-mobile-property-create]')) openCreate();
      const edit = event.target.closest('[data-mobile-property-edit]');
      if (edit) openEdit(edit.dataset.mobilePropertyEdit);
      const use = event.target.closest('[data-mobile-property-use]');
      if (use) { await setActiveProperty(use.dataset.mobilePropertyUse); navigate('home'); showToast('Propriedade ativa atualizada.', 'success'); }
      const deleting = event.target.closest('[data-mobile-property-delete]');
      if (deleting) openDelete(deleting.dataset.mobilePropertyDelete);
      const confirm = event.target.closest('[data-mobile-property-delete-confirm]');
      if (confirm) remove(confirm.dataset.mobilePropertyDeleteConfirm);
      if (event.target.closest('[data-mobile-dialog-close]')) closeDialog();
    });
    document.addEventListener('submit', (event) => {
      const form = event.target.closest('[data-mobile-property-form]');
      if (!form) return;
      event.preventDefault();
      submitForm(form);
    });
    render();
  }

  return Object.freeze({ init, open, render, closeDialog });
}
