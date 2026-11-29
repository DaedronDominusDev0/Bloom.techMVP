import { apiRequest } from './api.service.js';

export const FieldService = Object.freeze({
  listByProperty(propertyId) {
    return apiRequest(`/fields/propriedade/${propertyId}`);
  },

  getById(id) {
    return apiRequest(`/fields/${id}`);
  },

  create(propertyId, payload) {
    return apiRequest(`/fields/propriedade/${propertyId}`, {
      method: 'POST',
      body: payload,
    });
  },

  update(id, payload) {
    return apiRequest(`/fields/${id}`, {
      method: 'PATCH',
      body: payload,
    });
  },

  remove(id) {
    return apiRequest(`/fields/${id}`, {
      method: 'DELETE',
    });
  },
});
