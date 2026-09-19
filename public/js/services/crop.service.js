import { apiRequest } from './api.service.js';

export const CropService = Object.freeze({
  listByProperty(propertyId) {
    return apiRequest(`/crops/propriedade/${propertyId}`);
  },

  getById(id) {
    return apiRequest(`/crops/${id}`);
  },

  create(propertyId, payload) {
    return apiRequest(`/crops/propriedade/${propertyId}`, {
      method: 'POST',
      body: payload,
    });
  },

  update(id, payload) {
    return apiRequest(`/crops/${id}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  remove(id) {
    return apiRequest(`/crops/${id}`, {
      method: 'DELETE',
    });
  },
});
