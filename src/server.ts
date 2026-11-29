import app from './app.js';
import dotenv from 'dotenv';
import { ForecastSnapshotService } from './services/forecast-snapshot.service.js';

dotenv.config();

const PORT = process.env.PORT || 3333;
const forecastSnapshotService = new ForecastSnapshotService();

app.listen(PORT, () => {
  console.log(`⚡ ClimaSafra rodando em: http://localhost:${PORT}`);
  forecastSnapshotService.startHourlySnapshotJob();
});