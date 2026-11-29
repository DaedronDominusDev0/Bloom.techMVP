import {
  apiRequest,
  ApiError,
} from './services/api.service.js';
import { PropertyService } from './services/property.service.js';
import { CropService } from './services/crop.service.js';
import { FieldService } from './services/field.service.js';
import { AgroclimateService } from './services/agroclimate.service.js';
import { AuthService } from './services/auth.service.js';
import { MobileShell } from './ui/mobile-shell.js';

window.ClimaSafra = window.ClimaSafra || {};

window.ClimaSafra.api = Object.freeze({
  request: apiRequest,
  ApiError,
});

window.ClimaSafra.services = Object.freeze({
  auth: AuthService,
  properties: PropertyService,
  crops: CropService,
  fields: FieldService,
  agroclimate: AgroclimateService,
});

window.ClimaSafra.mobile = MobileShell;
MobileShell.init();
