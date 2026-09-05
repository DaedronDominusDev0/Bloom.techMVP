/**
 * Clima Safra — Aplicação Front-end
 * Gerenciamento de Produtores, Propriedades Rurais e Mapa Interativo
 */

// Estado da Aplicação
const state = {
  token: localStorage.getItem('clima_safra_token') || null,
  user: JSON.parse(localStorage.getItem('clima_safra_user') || 'null'),
  properties: [],
  map: null,
  activeMarker: null,
  propertyMarkersLayer: null
};

// Coordenadas centrais aproximadas dos estados brasileiros para navegação do mapa
const STATE_COORDINATES = {
  AC: [-9.9749, -67.8243], AL: [-9.6658, -35.7353], AP: [0.0349, -51.0694],
  AM: [-3.1190, -60.0217], BA: [-12.9714, -38.5014], CE: [-3.7319, -38.5267],
  DF: [-15.7801, -47.9292], ES: [-20.3155, -40.3128], GO: [-16.6869, -49.2648],
  MA: [-2.5307, -44.3068], MT: [-15.6010, -56.0974], MS: [-20.4697, -54.6201],
  MG: [-19.9167, -43.9345], PA: [-1.4558, -48.5044], PB: [-7.1195, -34.8450],
  PR: [-25.4284, -49.2733], PE: [-8.0476, -34.8770], PI: [-5.0920, -42.8038],
  RJ: [-22.9068, -43.1729], RN: [-5.7945, -35.2110], RS: [-30.0346, -51.2177],
  RO: [-8.7619, -63.9039], RR: [2.8235, -60.6758], SC: [-27.5954, -48.5480],
  SP: [-23.5505, -46.6333], SE: [-10.9472, -37.0731], TO: [-10.1844, -48.3336]
};

// =============================================================================
// Inicialização ao carregar a página
// =============================================================================
document.addEventListener('DOMContentLoaded', () => {
  initMap();
  checkApiHealth();
  setupPhoneMask();
  setupAuthUI();

  // Se já houver token salvo, carrega os dados do produtor
  if (state.token && state.user) {
    showDashboard();
    loadProperties();
  } else {
    showAuth();
  }

  // Event listener para botão de logout
  const btnLogout = document.getElementById('btnLogout');
  if (btnLogout) {
    btnLogout.addEventListener('click', handleLogout);
  }
});

// =============================================================================
// Inicialização do Mapa com Leaflet.js
// =============================================================================
function initMap() {
  const mapElement = document.getElementById('map');
  if (!mapElement) return;

  // Centro inicial do Brasil
  state.map = L.map('map').setView([-15.7801, -47.9292], 4);

  // Camada de visualização OpenStreetMap
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(state.map);

  // Camada para os marcadores de propriedades
  state.propertyMarkersLayer = L.layerGroup().addTo(state.map);

  // Evento de clique no mapa para capturar coordenadas
  state.map.on('click', (e) => {
    const { lat, lng } = e.latlng;
    setFormCoordinates(lat, lng);
  });
}

function centerMapOnBrazil() {
  if (state.map) {
    state.map.setView([-15.7801, -47.9292], 4);
  }
}

function handleStateChange(uf) {
  if (uf && STATE_COORDINATES[uf] && state.map) {
    const [lat, lng] = STATE_COORDINATES[uf];
    state.map.setView([lat, lng], 7);
  }
}

function setFormCoordinates(lat, lng) {
  const latFormatted = Number(lat).toFixed(6);
  const lngFormatted = Number(lng).toFixed(6);

  document.getElementById('propLat').value = latFormatted;
  document.getElementById('propLng').value = lngFormatted;

  const coordsDisplay = document.getElementById('mapSelectedCoords');
  if (coordsDisplay) {
    coordsDisplay.innerHTML = `<i class="fa-solid fa-location-dot" style="color: #10b981;"></i> Lat: <strong>${latFormatted}</strong>, Long: <strong>${lngFormatted}</strong>`;
  }

  // Atualiza ou cria o marcador da fazenda em edição
  if (state.activeMarker) {
    state.activeMarker.setLatLng([lat, lng]);
  } else {
    state.activeMarker = L.marker([lat, lng], { draggable: true }).addTo(state.map);
    
    // Atualiza se o usuário arrastar o pino
    state.activeMarker.on('dragend', (event) => {
      const position = event.target.getLatLng();
      setFormCoordinates(position.lat, position.lng);
    });
  }

  state.activeMarker.bindPopup("📍 Local selecionado para a propriedade").openPopup();
}

function getUserLocation() {
  if (!navigator.geolocation) {
    showToast("Geolocalização não suportada no seu navegador", "error");
    return;
  }

  showToast("Obtendo sua localização via GPS...", "info");
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      setFormCoordinates(latitude, longitude);
      if (state.map) {
        state.map.setView([latitude, longitude], 14);
      }
      showToast("Localização obtida com sucesso!", "success");
    },
    (err) => {
      showToast("Não foi possível obter localização: " + err.message, "error");
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

// =============================================================================
// Controle de Sessão e UI de Autenticação
// =============================================================================
function switchAuthTab(tab) {
  const tabRegBtn = document.getElementById('tabRegisterBtn');
  const tabLoginBtn = document.getElementById('tabLoginBtn');
  const regForm = document.getElementById('registerForm');
  const loginForm = document.getElementById('loginForm');

  if (tab === 'register') {
    tabRegBtn.classList.add('active');
    tabLoginBtn.classList.remove('active');
    regForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
  } else {
    tabLoginBtn.classList.add('active');
    tabRegBtn.classList.remove('active');
    loginForm.classList.remove('hidden');
    regForm.classList.add('hidden');
  }
}

function setupAuthUI() {
  const userSession = document.getElementById('userSession');
  const navUserName = document.getElementById('navUserName');
  const navUserBadge = document.getElementById('navUserBadge');

  if (state.user && state.token) {
    userSession.classList.remove('hidden');
    navUserName.textContent = state.user.nome;
    navUserBadge.textContent = state.user.tipo || 'PRODUTOR';
  } else {
    userSession.classList.add('hidden');
  }
}

function showDashboard() {
  document.getElementById('authSection').classList.add('hidden');
  document.getElementById('dashboardSection').classList.remove('hidden');
  
  if (state.user) {
    const dashUserName = document.getElementById('dashUserName');
    if (dashUserName) dashUserName.textContent = state.user.nome.split(' ')[0];
  }

  // Reajustar tamanho do mapa para evitar renderização incorreta
  setTimeout(() => {
    if (state.map) state.map.invalidateSize();
  }, 200);

  setupAuthUI();
}

function showAuth() {
  document.getElementById('authSection').classList.remove('hidden');
  document.getElementById('dashboardSection').classList.add('hidden');
  setupAuthUI();
}

function handleLogout() {
  state.token = null;
  state.user = null;
  localStorage.removeItem('clima_safra_token');
  localStorage.removeItem('clima_safra_user');
  
  if (state.propertyMarkersLayer) {
    state.propertyMarkersLayer.clearLayers();
  }
  if (state.activeMarker && state.map) {
    state.map.removeLayer(state.activeMarker);
    state.activeMarker = null;
  }

  showToast("Sessão encerrada com sucesso.", "info");
  showAuth();
}

function togglePasswordVisibility(inputId, btnElement) {
  const input = document.getElementById(inputId);
  const icon = btnElement.querySelector('i');
  if (input.type === 'password') {
    input.type = 'text';
    icon.classList.remove('fa-eye');
    icon.classList.add('fa-eye-slash');
  } else {
    input.type = 'password';
    icon.classList.remove('fa-eye-slash');
    icon.classList.add('fa-eye');
  }
}

function setupPhoneMask() {
  const telInput = document.getElementById('regTelefone');
  if (!telInput) return;

  telInput.addEventListener('input', (e) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 11) value = value.slice(0, 11);

    if (value.length > 10) {
      // (XX) XXXXX-XXXX
      e.target.value = `(${value.slice(0, 2)}) ${value.slice(2, 7)}-${value.slice(7)}`;
    } else if (value.length > 6) {
      // (XX) XXXX-XXXX
      e.target.value = `(${value.slice(0, 2)}) ${value.slice(2, 6)}-${value.slice(6)}`;
    } else if (value.length > 2) {
      e.target.value = `(${value.slice(0, 2)}) ${value.slice(2)}`;
    } else if (value.length > 0) {
      e.target.value = `(${value}`;
    }
  });
}

// =============================================================================
// Requisições à API: Autenticação
// =============================================================================

async function handleRegister(e) {
  e.preventDefault();
  const btn = document.getElementById('btnSubmitRegister');
  const originalText = btn.innerHTML;

  const nome = document.getElementById('regNome').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const telefone = document.getElementById('regTelefone').value.trim();
  const senha = document.getElementById('regSenha').value;
  const tipo = document.getElementById('regTipo').value;

  try {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Criando conta...`;

    const response = await fetch('/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome, email, senha, telefone, tipo })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.erro || 'Falha ao registrar produtor.');
    }

    showToast("Cadastro realizado com sucesso! Conectando...", "success");

    // Login automático em seguida
    await executeLogin(email, senha);

  } catch (error) {
    showToast(error.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalText;
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('loginEmail').value.trim();
  const senha = document.getElementById('loginSenha').value;
  const btn = document.getElementById('btnSubmitLogin');
  const originalText = btn.innerHTML;

  try {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Entrando...`;

    await executeLogin(email, senha);

  } catch (error) {
    showToast(error.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalText;
  }
}

async function executeLogin(email, senha) {
  const response = await fetch('/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, senha })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.erro || 'Credenciais inválidas.');
  }

  // Armazena token e usuário
  state.token = data.token;
  state.user = data.usuario;
  localStorage.setItem('clima_safra_token', data.token);
  localStorage.setItem('clima_safra_user', JSON.stringify(data.usuario));

  showToast(`Bem-vindo, ${data.usuario.nome}!`, "success");
  showDashboard();
  loadProperties();
}

// =============================================================================
// Requisições à API: Propriedades Rurais
// =============================================================================

async function handleCreateProperty(e) {
  e.preventDefault();
  if (!state.token) {
    showToast("Você precisa estar autenticado para cadastrar uma fazenda.", "error");
    return;
  }

  const btn = document.getElementById('btnSubmitProp');
  const originalText = btn.innerHTML;

  const nome = document.getElementById('propNome').value.trim();
  const areaHectares = parseFloat(document.getElementById('propArea').value);
  const estado = document.getElementById('propEstado').value;
  const cidade = document.getElementById('propCidade').value.trim();
  const latitude = parseFloat(document.getElementById('propLat').value);
  const longitude = parseFloat(document.getElementById('propLng').value);

  if (isNaN(latitude) || isNaN(longitude)) {
    showToast("Por favor, selecione as coordenadas geográficas no mapa.", "error");
    return;
  }

  try {
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Cadastrando...`;

    const response = await fetch('/v1/properties', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${state.token}`
      },
      body: JSON.stringify({
        nome,
        areaHectares,
        estado,
        cidade,
        latitude,
        longitude
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.erro || 'Erro ao cadastrar propriedade rural.');
    }

    showToast(`Propriedade "${data.nome}" cadastrada com sucesso! 🌱`, "success");

    // Limpar campos
    document.getElementById('propertyForm').reset();
    if (state.activeMarker && state.map) {
      state.map.removeLayer(state.activeMarker);
      state.activeMarker = null;
    }
    document.getElementById('mapSelectedCoords').innerHTML = '<i class="fa-solid fa-location-dot"></i> Nenhuma coordenada selecionada';

    // Recarrega listagem
    loadProperties();

  } catch (error) {
    showToast(error.message, "error");
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalText;
  }
}

async function loadProperties() {
  if (!state.token) return;

  const loadingEl = document.getElementById('propsLoading');
  const emptyEl = document.getElementById('propsEmpty');
  const gridEl = document.getElementById('propsGrid');
  const statCount = document.getElementById('statPropCount');
  const statArea = document.getElementById('statAreaTotal');

  loadingEl.classList.remove('hidden');
  emptyEl.classList.add('hidden');
  gridEl.innerHTML = '';

  try {
    const response = await fetch('/v1/properties', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${state.token}`
      }
    });

    if (response.status === 401) {
      handleLogout();
      throw new Error("Sua sessão expirou. Faça login novamente.");
    }

    const properties = await response.json();
    state.properties = properties || [];

    loadingEl.classList.add('hidden');

    // Atualizar estatísticas
    statCount.textContent = state.properties.length;
    const totalHectares = state.properties.reduce((acc, p) => acc + (p.areaHectares || 0), 0);
    statArea.textContent = `${totalHectares.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ha`;

    // Atualizar marcadores no mapa
    updateMapPropertyMarkers(state.properties);

    if (state.properties.length === 0) {
      emptyEl.classList.remove('hidden');
      return;
    }

    // Renderizar cards das propriedades
    state.properties.forEach(prop => {
      const card = createPropertyCard(prop);
      gridEl.appendChild(card);
    });

  } catch (error) {
    loadingEl.classList.add('hidden');
    showToast(error.message, "error");
  }
}

function createPropertyCard(prop) {
  const div = document.createElement('div');
  div.className = 'property-card';

  const culturasCount = prop.culturas ? prop.culturas.length : 0;
  const culturasText = culturasCount > 0 
    ? prop.culturas.map(c => `${c.tipo} (${c.estadioAtual})`).join(', ')
    : 'Sem culturas registradas';

  div.innerHTML = `
    <div>
      <div class="property-card-header">
        <div>
          <h4 class="property-title">${escapeHtml(prop.nome)}</h4>
          <span class="property-location">
            <i class="fa-solid fa-location-dot" style="color: #047857;"></i>
            ${escapeHtml(prop.cidade)} - ${escapeHtml(prop.estado)}
          </span>
        </div>
        <span class="property-badge">${prop.areaHectares.toLocaleString('pt-BR')} ha</span>
      </div>

      <div class="property-details">
        <div class="detail-item">
          <span>Coordenadas:</span>
          <strong>${prop.latitude.toFixed(4)}, ${prop.longitude.toFixed(4)}</strong>
        </div>
        <div class="detail-item">
          <span>Culturas Ativas:</span>
          <strong>${culturasCount} talhões</strong>
        </div>
        <div class="detail-item" style="grid-column: span 2;">
          <span>Manejo atual:</span>
          <small class="text-muted">${escapeHtml(culturasText)}</small>
        </div>
      </div>
    </div>

    <div class="property-actions">
      <button class="btn btn-outline btn-sm btn-block" onclick="focusPropertyOnMap(${prop.latitude}, ${prop.longitude}, '${escapeHtml(prop.nome)}')">
        <i class="fa-solid fa-location-crosshairs"></i> Ver no Mapa
      </button>
    </div>
  `;

  return div;
}

function updateMapPropertyMarkers(properties) {
  if (!state.propertyMarkersLayer) return;

  state.propertyMarkersLayer.clearLayers();

  if (properties.length === 0) return;

  const bounds = [];

  properties.forEach(prop => {
    const latLng = [prop.latitude, prop.longitude];
    bounds.push(latLng);

    const marker = L.marker(latLng).addTo(state.propertyMarkersLayer);
    marker.bindPopup(`
      <div style="font-family: 'Plus Jakarta Sans', sans-serif;">
        <strong style="color: #047857; font-size: 1.05rem;">🌱 ${escapeHtml(prop.nome)}</strong><br>
        <span>📍 ${escapeHtml(prop.cidade)} - ${escapeHtml(prop.estado)}</span><br>
        <span>📏 <strong>${prop.areaHectares}</strong> hectares</span><br>
        <small style="color: #64748b;">Coordenadas: ${prop.latitude.toFixed(4)}, ${prop.longitude.toFixed(4)}</small>
      </div>
    `);
  });

  // Ajusta a visão do mapa para incluir todas as propriedades se existirem
  if (bounds.length > 0 && state.map) {
    state.map.fitBounds(bounds, { padding: [50, 50], maxZoom: 12 });
  }
}

function focusPropertyOnMap(lat, lng, name) {
  if (!state.map) return;
  state.map.setView([lat, lng], 13);

  // Encontra o marcador correspondente e abre o popup
  state.propertyMarkersLayer.eachLayer(layer => {
    const layerLatLng = layer.getLatLng();
    if (Math.abs(layerLatLng.lat - lat) < 0.0001 && Math.abs(layerLatLng.lng - lng) < 0.0001) {
      layer.openPopup();
    }
  });

  // Scroll suave até o mapa
  document.getElementById('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// =============================================================================
// Utilitários: Toasts, Health Check e Sanitização
// =============================================================================

async function checkApiHealth() {
  const badge = document.getElementById('apiStatusBadge');
  const text = document.getElementById('apiStatusText');

  try {
    const res = await fetch('/health');
    if (res.ok) {
      badge.style.background = 'var(--primary-light)';
      text.textContent = 'API Online';
    } else {
      throw new Error();
    }
  } catch {
    badge.style.background = 'var(--danger-light)';
    text.textContent = 'Servidor Offline';
    badge.querySelector('.status-dot').style.backgroundColor = 'var(--danger)';
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  const iconClass = type === 'success' ? 'fa-circle-check' :
                    type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-info';
  const iconColor = type === 'success' ? 'var(--success)' :
                    type === 'error' ? 'var(--danger)' : 'var(--info)';

  toast.innerHTML = `
    <i class="fa-solid ${iconClass}" style="color: ${iconColor}; font-size: 1.15rem;"></i>
    <span>${escapeHtml(message)}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function escapeHtml(string) {
  if (!string) return '';
  return String(string)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
