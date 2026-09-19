import {
  apiRequest,
  ApiError,
} from './services/api.service.js';

window.ClimaSafra = window.ClimaSafra || {};

window.ClimaSafra.api = Object.freeze({
  request: apiRequest,
  ApiError,
});
