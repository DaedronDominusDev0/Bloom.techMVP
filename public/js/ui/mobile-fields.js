function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const SOIL_OPTIONS = Object.freeze([
  { value: 'ARENOSO', label: 'Arenoso', help: 'Menor retenção de água' },
  { value: 'MEDIO', label: 'Médio', help: 'Retenção intermediária' },
  { value: 'ARGILOSO', label: 'Argiloso', help: 'Maior retenção de água' },
]);

export function createMobileFieldsManager({
  getAppState,
  getServices,
  getActiveProperty,
  onFieldsChanged,
  openProperties,
  showToast,
}) {
  const state = {
    initialized: false,
    busy: false,
  };

  function getOverlay() {
    return document.getElementById('mobileManagementOverlay');
  }

  function getDialog() {
    return document.getElementById('mobileManagementDialog');
  }

  function getField(fieldId) {
    return getActiveProperty()?.talhoes?.find((field) => field.id === fieldId) || null;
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
    requestAnimationFrame(() => dialog.querySelector('input, button')?.focus());
  }

  function soilOptions(selected) {
    return SOIL_OPTIONS.map((option) => `
      <label class="mobile-soil-option">
        <input type="radio" name="texturaSolo" value="${option.value}" ${selected === option.value ? 'checked' : ''} required>
        <span><strong>${option.label}</strong><small>${option.help}</small></span>
      </label>
    `).join('');
  }

  function fieldForm(field = null) {
    const editing = Boolean(field);
    const currentTexture = field?.texturaSolo || 'MEDIO';
    return `
      <div class="mobile-dialog-head">
        <div><p class="mobile-eyebrow">${editing ? 'Editar' : 'Cadastro'}</p><h2>${editing ? 'Editar talhão' : 'Novo talhão'}</h2></div>
        <button type="button" class="mobile-dialog-close" data-mobile-field-dialog-close aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form class="mobile-form" data-mobile-field-form data-field-id="${escapeHtml(field?.id || '')}" data-original-name="${escapeHtml(field?.nome || '')}" data-original-area="${escapeHtml(field?.areaHectares ?? '')}" data-original-texture="${escapeHtml(currentTexture)}" data-original-cad="${escapeHtml(field?.cadPadrao ?? '')}">
        <label class="mobile-form-field"><span>Nome ou código</span><input name="nome" required minlength="2" value="${escapeHtml(field?.nome || '')}" autocomplete="off"></label>
        <label class="mobile-form-field"><span>Área do talhão (ha)</span><input name="areaHectares" type="number" inputmode="decimal" min="0.01" step="0.01" required value="${escapeHtml(field?.areaHectares ?? '')}"></label>
        <fieldset class="mobile-form-fieldset">
          <legend>Textura do solo</legend>
          <div class="mobile-soil-options">${soilOptions(currentTexture)}</div>
        </fieldset>
        <fieldset class="mobile-form-fieldset mobile-cad-options">
          <legend>Capacidade de água disponível (CAD)</legend>
          ${editing ? `
            <label class="mobile-choice-row"><input type="radio" name="cadMode" value="KEEP" checked><span>Manter CAD atual <strong>${escapeHtml(field.cadPadrao)} mm</strong></span></label>
            <label class="mobile-choice-row"><input type="radio" name="cadMode" value="AUTO" data-mobile-cad-auto><span>Usar padrão da nova textura<small data-mobile-cad-auto-help>Disponível ao alterar a textura.</small></span></label>
          ` : '<label class="mobile-choice-row"><input type="radio" name="cadMode" value="AUTO" checked><span>Usar CAD automático conforme textura<small>O backend definirá o valor.</small></span></label>'}
          <label class="mobile-choice-row"><input type="radio" name="cadMode" value="CUSTOM"><span>Definir CAD manualmente</span></label>
          <label class="mobile-form-field mobile-custom-cad" data-mobile-custom-cad hidden><span>CAD (mm)</span><input name="cadPadrao" type="number" inputmode="decimal" min="0.01" step="0.01" value="${escapeHtml(field?.cadPadrao ?? '')}"></label>
          <p class="mobile-form-help">CAD representa a capacidade de água disponível do solo utilizada pelo balanço hídrico.</p>
        </fieldset>
        <p class="mobile-management-note"><i class="fa-solid fa-map"></i> A geometria é opcional e não será alterada por este formulário.</p>
        <p class="mobile-form-error" data-mobile-form-error hidden></p>
        <div class="mobile-form-actions"><button type="button" class="mobile-secondary-button" data-mobile-field-dialog-close>Cancelar</button><button type="submit" class="mobile-primary-button">${editing ? 'Salvar alterações' : 'Cadastrar talhão'}</button></div>
      </form>
    `;
  }

  function updateCadControls(form) {
    const mode = form.elements.cadMode?.value;
    const custom = form.querySelector('[data-mobile-custom-cad]');
    if (custom) custom.hidden = mode !== 'CUSTOM';

    const automatic = form.querySelector('[data-mobile-cad-auto]');
    if (!automatic) return;
    const selectedTexture = form.elements.texturaSolo?.value;
    const sameTexture = selectedTexture === form.dataset.originalTexture;
    automatic.disabled = sameTexture;
    if (sameTexture && automatic.checked) {
      form.querySelector('[name="cadMode"][value="KEEP"]').checked = true;
      if (custom) custom.hidden = true;
    }
  }

  function openCreate() {
    if (!getActiveProperty()) {
      showToast('Cadastre uma propriedade antes de criar um talhão.', 'info');
      openProperties();
      return;
    }
    openDialog(fieldForm());
  }

  function openEdit(fieldId) {
    const field = getField(fieldId);
    if (!field) return;
    openDialog(fieldForm(field));
    updateCadControls(getDialog().querySelector('[data-mobile-field-form]'));
  }

  function openDelete(fieldId) {
    const field = getField(fieldId);
    if (!field) return;
    openDialog(`
      <div class="mobile-dialog-head"><div><p class="mobile-eyebrow">Confirmação</p><h2>Excluir ${escapeHtml(field.nome)}?</h2></div><button type="button" class="mobile-dialog-close" data-mobile-field-dialog-close aria-label="Fechar"><i class="fa-solid fa-xmark"></i></button></div>
      <p class="mobile-dialog-copy">Os dados relacionados seguirão as regras atuais do backend. Culturas associadas podem permanecer sem vínculo com o talhão.</p>
      <p class="mobile-dialog-copy"><strong>Esta ação não pode ser desfeita.</strong></p>
      <p class="mobile-form-error" data-mobile-form-error hidden></p>
      <div class="mobile-form-actions"><button type="button" class="mobile-secondary-button" data-mobile-field-dialog-close>Cancelar</button><button type="button" class="mobile-danger-button" data-mobile-field-delete-confirm="${escapeHtml(field.id)}">Excluir talhão</button></div>
    `);
  }

  async function syncFields(propertyId) {
    const fields = await getServices().fields.listByProperty(propertyId);
    const property = getAppState().properties?.find((item) => item.id === propertyId);
    if (property) property.talhoes = Array.isArray(fields) ? fields : [];
    return property?.talhoes || [];
  }

  async function submitForm(form) {
    if (state.busy) return;
    const property = getActiveProperty();
    if (!property) return;
    const data = new FormData(form);
    const fieldId = form.dataset.fieldId;
    const nome = String(data.get('nome') || '').trim();
    const areaHectares = Number(data.get('areaHectares'));
    const texturaSolo = String(data.get('texturaSolo') || '');
    const payload = fieldId ? {} : { nome, areaHectares, texturaSolo };
    const cadMode = String(data.get('cadMode') || 'AUTO');
    const cadValue = Number(data.get('cadPadrao'));
    const error = form.querySelector('[data-mobile-form-error]');
    const submit = form.querySelector('[type="submit"]');

    if (nome.length < 2 || !(areaHectares > 0) || !SOIL_OPTIONS.some((option) => option.value === texturaSolo)) {
      error.textContent = 'Revise o nome, a área e a textura do solo.';
      error.hidden = false;
      return;
    }
    if (cadMode === 'CUSTOM' && !(cadValue > 0)) {
      error.textContent = 'Informe um CAD personalizado maior que zero.';
      error.hidden = false;
      return;
    }
    if (fieldId) {
      if (nome !== form.dataset.originalName) payload.nome = nome;
      if (areaHectares !== Number(form.dataset.originalArea)) payload.areaHectares = areaHectares;
      if (texturaSolo !== form.dataset.originalTexture) payload.texturaSolo = texturaSolo;
      if (cadMode === 'CUSTOM' && cadValue !== Number(form.dataset.originalCad)) payload.cadPadrao = cadValue;
      if (cadMode === 'KEEP' && texturaSolo !== form.dataset.originalTexture) {
        payload.cadPadrao = Number(form.dataset.originalCad);
      }
    } else if (cadMode === 'CUSTOM') {
      payload.cadPadrao = cadValue;
    }

    state.busy = true;
    submit.disabled = true;
    submit.textContent = fieldId ? 'Atualizando...' : 'Cadastrando...';
    error.hidden = true;
    try {
      if (fieldId) await getServices().fields.update(fieldId, payload);
      else await getServices().fields.create(property.id, payload);
      if (fieldId) delete getAppState().fieldsWaterStatus[fieldId];
      await syncFields(property.id);
      state.busy = false;
      closeDialog();
      await onFieldsChanged({ fieldId: fieldId || null, refreshWater: Boolean(fieldId) });
      showToast(fieldId ? 'Talhão atualizado com sucesso.' : 'Talhão cadastrado com sucesso.', 'success');
    } catch (requestError) {
      state.busy = false;
      submit.disabled = false;
      submit.textContent = fieldId ? 'Salvar alterações' : 'Cadastrar talhão';
      error.textContent = requestError.message || 'Não foi possível salvar o talhão.';
      error.hidden = false;
    }
  }

  async function remove(fieldId) {
    if (state.busy) return;
    const property = getActiveProperty();
    if (!property || !getField(fieldId)) return;
    const button = getDialog()?.querySelector('[data-mobile-field-delete-confirm]');
    const error = getDialog()?.querySelector('[data-mobile-form-error]');
    state.busy = true;
    if (button) { button.disabled = true; button.textContent = 'Excluindo...'; }
    try {
      await getServices().fields.remove(fieldId);
      delete getAppState().fieldsWaterStatus[fieldId];
      await syncFields(property.id);
      state.busy = false;
      closeDialog();
      await onFieldsChanged({ fieldId, deleted: true });
      showToast('Talhão removido com sucesso.', 'success');
    } catch (requestError) {
      state.busy = false;
      if (button) { button.disabled = false; button.textContent = 'Excluir talhão'; }
      if (error) { error.textContent = requestError.message || 'Não foi possível excluir o talhão.'; error.hidden = false; }
    }
  }

  function init() {
    if (state.initialized) return;
    state.initialized = true;
    document.addEventListener('click', (event) => {
      if (event.target.closest('[data-mobile-field-create]')) openCreate();
      const edit = event.target.closest('[data-mobile-field-edit]');
      if (edit) openEdit(edit.dataset.mobileFieldEdit);
      const deleting = event.target.closest('[data-mobile-field-delete]');
      if (deleting) openDelete(deleting.dataset.mobileFieldDelete);
      const confirm = event.target.closest('[data-mobile-field-delete-confirm]');
      if (confirm) remove(confirm.dataset.mobileFieldDeleteConfirm);
      if (event.target.closest('[data-mobile-field-dialog-close]')) closeDialog();
    });
    document.addEventListener('change', (event) => {
      const form = event.target.closest('[data-mobile-field-form]');
      if (form && ['cadMode', 'texturaSolo'].includes(event.target.name)) updateCadControls(form);
    });
    document.addEventListener('submit', (event) => {
      const form = event.target.closest('[data-mobile-field-form]');
      if (!form) return;
      event.preventDefault();
      submitForm(form);
    });
  }

  return Object.freeze({ init, openCreate, openEdit, openDelete, closeDialog });
}
