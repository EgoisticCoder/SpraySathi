import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAFFIC_LIGHT, evaluateSprayWindow } from '../lib/weather-advisory.js';

test('rain probability >= 35% triggers RED DO NOT SPRAY wash-off warning', () => {
  const res = evaluateSprayWindow({
    rainProbPercent: 40,
    rainMm: 0.4,
    windSpeedKmh: 8,
    beeToxic: false,
    localHour: 9,
    lang: 'en'
  });

  assert.equal(res.light, TRAFFIC_LIGHT.RED);
  assert.equal(res.status, 'DO NOT SPRAY');
  assert.equal(res.reasonCode, 'rain_washoff_risk');
  assert.match(res.spokenAdvisory, /40%/);
});

test('wind speed >= 15 km/h triggers RED DO NOT SPRAY drift hazard warning', () => {
  const res = evaluateSprayWindow({
    rainProbPercent: 10,
    rainMm: 0,
    windSpeedKmh: 18,
    beeToxic: false,
    localHour: 10,
    lang: 'hinglish'
  });

  assert.equal(res.light, TRAFFIC_LIGHT.RED);
  assert.equal(res.status, 'DO NOT SPRAY');
  assert.equal(res.reasonCode, 'wind_drift_hazard');
  assert.match(res.spokenAdvisory, /18 km\/h/);
});

test('bee-toxic chemical during 8 AM - 6 PM triggers AMBER WAIT FOR EVENING warning', () => {
  const morning = evaluateSprayWindow({
    rainProbPercent: 5,
    windSpeedKmh: 6,
    beeToxic: true,
    localHour: 11,
    lang: 'en'
  });

  assert.equal(morning.light, TRAFFIC_LIGHT.AMBER);
  assert.equal(morning.status, 'WAIT FOR EVENING');
  assert.equal(morning.reasonCode, 'bee_pollinator_protection');
  assert.match(morning.spokenAdvisory, /honeybee|6 PM/i);

  // Same bee-toxic chemical in the evening (after 6 PM) under calm weather -> SPRAY NOW
  const evening = evaluateSprayWindow({
    rainProbPercent: 5,
    windSpeedKmh: 6,
    beeToxic: true,
    localHour: 19,
    lang: 'en'
  });

  assert.equal(evening.light, TRAFFIC_LIGHT.GREEN);
  assert.equal(evening.status, 'SPRAY NOW');
});

test('calm clear window returns GREEN SPRAY NOW with localized speech', () => {
  const res = evaluateSprayWindow({
    rainProbPercent: 10,
    rainMm: 0,
    windSpeedKmh: 6,
    beeToxic: false,
    localHour: 8,
    lang: 'hi'
  });

  assert.equal(res.light, TRAFFIC_LIGHT.GREEN);
  assert.equal(res.status, 'SPRAY NOW');
  assert.equal(res.reasonCode, 'clear_window');
  assert.match(res.spokenAdvisory, /छिड़काव/);
});
