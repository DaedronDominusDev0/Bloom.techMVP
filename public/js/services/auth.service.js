import { apiRequest } from './api.service.js';

export const AuthService = Object.freeze({
  login(payload) {
    return apiRequest('/auth/login', {
      method: 'POST',
      authenticated: false,
      body: payload,
    });
  },

  register(payload) {
    return apiRequest('/auth/register', {
      method: 'POST',
      authenticated: false,
      body: payload,
    });
  },
});
