import {
  apiRequest,
  ApiError,
} from './services/api.service.js';
import { PropertyService } from './services/property.service.js';
import { CropService } from './services/crop.service.js';
import { FieldService } from './services/field.service.js';

window.ClimaSafra = window.ClimaSafra || {};

window.ClimaSafra.api = Object.freeze({
  request: apiRequest,
  ApiError,
});

window.ClimaSafra.services = Object.freeze({
  properties: PropertyService,
  crops: CropService,
  fields: FieldService,
});
