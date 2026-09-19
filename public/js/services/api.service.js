import { API_CONFIG } from '../config/api.config.js';

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

function getToken() {
  return localStorage.getItem('token');
}

export async function apiRequest(
  endpoint,
  {
    method = 'GET',
    body,
    headers = {},
    authenticated = true,
  } = {}
) {
  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, API_CONFIG.timeoutMs);

  try {
    const requestHeaders = {
      Accept: 'application/json',
      ...headers,
    };

    if (body !== undefined) {
      requestHeaders['Content-Type'] = 'application/json';
    }

    if (authenticated) {
      const token = getToken();

      if (token) {
        requestHeaders.Authorization = `Bearer ${token}`;
      }
    }

    const response = await fetch(`${API_CONFIG.baseUrl}${endpoint}`, {
      method,
      headers: requestHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    let data = null;
    const contentType = response.headers.get('content-type') || '';

    if (contentType.includes('application/json')) {
      data = await response.json();
    }

    if (!response.ok) {
      throw new ApiError(
        data?.erro ||
          data?.mensagem ||
          data?.error ||
          `Erro HTTP ${response.status}`,
        response.status,
        data
      );
    }

    return data;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new ApiError(
        'A solicitação demorou mais que o esperado.',
        408
      );
    }

    if (error instanceof ApiError) {
      throw error;
    }

    throw new ApiError(
      'Não foi possível conectar ao Clima Safra.',
      0,
      error
    );
  } finally {
    clearTimeout(timeout);
  }
}
