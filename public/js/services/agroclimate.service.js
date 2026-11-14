import { apiRequest } from './api.service.js';

export const AgroclimateService = Object.freeze({
  getOperationalWindows(propertyId) {
    return apiRequest(`/properties/${propertyId}/operational-windows`);
  },

  getWaterBalance(fieldId) {
    return apiRequest(`/fields/${fieldId}/water-balance`);
  },

  getPhenology(cropId) {
    return apiRequest(`/crops/${cropId}/phenology`);
  },

  getDailyReport(propertyId) {
    return apiRequest(`/properties/${propertyId}/daily-report`);
  },

  sendDailyReportEmail(propertyId, payload = {}) {
    return apiRequest(`/properties/${propertyId}/send-daily-report-email`, {
      method: 'POST',
      body: payload,
    });
  },
});
