// SAMPLE ONLY — NOT real prices / AQI. Made-up demo values with a fixed date.
// Everything derived from this file must be labelled SAMPLE when surfaced
// (spoken reply, README, API results via `isSample: true`).

export const SAMPLE_SOURCE_LABEL = 'SAMPLE data (demo only)';

// Prices in Rs per quintal.
export const SAMPLE_MANDI_ROWS = Object.freeze([
  { crop: 'wheat', cropHindi: 'gehun', mandi: 'Meerut', state: 'Uttar Pradesh', minPrice: 2350, maxPrice: 2550, modalPrice: 2450, date: '2026-12-01', isSample: true },
  { crop: 'tomato', cropHindi: 'tamatar', mandi: 'Meerut', state: 'Uttar Pradesh', minPrice: 1800, maxPrice: 2600, modalPrice: 2200, date: '2026-12-01', isSample: true },
  { crop: 'onion', cropHindi: 'pyaaz', mandi: 'Delhi', state: 'Delhi', minPrice: 1400, maxPrice: 2000, modalPrice: 1700, date: '2026-12-01', isSample: true },
  { crop: 'potato', cropHindi: 'aalu', mandi: 'Agra', state: 'Uttar Pradesh', minPrice: 900, maxPrice: 1300, modalPrice: 1100, date: '2026-12-01', isSample: true },
].map(Object.freeze));

export const SAMPLE_AQI_ROWS = Object.freeze([
  { city: 'Meerut', aqi: 168, category: 'Moderate', pollutant: 'PM2.5', timestamp: '2026-12-01T09:00:00+05:30', isSample: true },
  { city: 'Delhi', aqi: 245, category: 'Poor', pollutant: 'PM2.5', timestamp: '2026-12-01T09:00:00+05:30', isSample: true },
  { city: 'Mumbai', aqi: 92, category: 'Satisfactory', pollutant: 'PM10', timestamp: '2026-12-01T09:00:00+05:30', isSample: true },
  { city: 'Bengaluru', aqi: 58, category: 'Satisfactory', pollutant: 'PM10', timestamp: '2026-12-01T09:00:00+05:30', isSample: true },
].map(Object.freeze));
