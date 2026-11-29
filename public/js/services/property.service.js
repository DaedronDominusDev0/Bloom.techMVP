import { apiRequest } from './api.service.js';

export const PropertyService = Object.freeze({
  list() {
    return apiRequest('/properties');
  },

  getById(id) {
    return apiRequest(`/properties/${id}`);
  },

  create(payload) {
    return apiRequest('/properties', {
      method: 'POST',
      body: payload,
    });
  },

  update(id, payload) {
    return apiRequest(`/properties/${id}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  remove(id) {
    return apiRequest(`/properties/${id}`, {
      method: 'DELETE',
    });
  },
});
