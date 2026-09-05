import express from 'express';
import cors from 'cors';
import { authRoutes } from './routes/auth.routes.js';
import { propertyRoutes } from './routes/property.routes.js';

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ClimaSafra API Online', timestamp: new Date() });
});

app.use('/v1/auth', authRoutes);
app.use('/v1/properties', propertyRoutes);

export default app;