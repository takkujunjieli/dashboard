import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dailyIndicators} from '../assets/daily-indicators.mjs';

const bars = Array.from({length: 70}, (_, i) => [i, 100, 111, 89, i%2 ? 110 : 90, 200, 100]);
const dates = bars.map((_, i) => new Date(Date.UTC(2026, 0, i+1)).toISOString().slice(0, 10));
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x} vs ${y}`);

test('rolling windows preserve the candle grid and exclude future observations', () => {
  const rows = dailyIndicators(bars, dates);
  assert.deepEqual(rows.map(r => r.time), dates);
  assert.deepEqual(dailyIndicators(bars.slice(0,64), dates.slice(0,64)), rows.slice(0,64));
  for (const key of ['overnight','kurtosis','ac','vr']) {
    assert.equal(rows[62][key],null);
    assert.ok(Number.isFinite(rows[63][key]));
  }
  // Intraday needs only today's open and close. Overnight also needs the prior close.
  assert.equal(rows[61].intraday, null);
  assert.ok(Number.isFinite(rows[62].intraday));
  near(rows[63].ac, -1);
  near(rows[63].vr, (60/59) / (64/63) / 5);
  near(rows[63].overnight + rows[63].intraday, 1e4 * Math.log(110/90) / 63);
  near(rows[63].kurtosis, -2 * 63 / 61);
});

test('relative turnover excludes today and Amihud uses VWAP and simple returns', () => {
  const changed = structuredClone(bars);
  changed[20][5] *= 2;
  const rows = dailyIndicators(changed, dates);
  assert.equal(rows[19].relative,null);
  assert.equal(rows[19].amihud,null);
  near(rows[20].relative, 2);
  near(rows[21].relative, 20/21);
  near(rows[20].amihud, (10 * 20/90 + 9.5 * 20/110) / 20 * 1e10 / 20000);
  changed[20][5] = 0;
  const bad = dailyIndicators(changed, dates);
  assert.equal(bad[20].relative,null);
  assert.equal(bad[21].amihud,null);
  assert.equal(bad[40].relative,null);
  near(bad[41].relative,1);
});

test('ownership is available only from observation day, preserving ratios above one', () => {
  const rows = dailyIndicators(bars, dates, {[dates[4]]:1.07, [dates[2]]:0.6, [dates[1]]:null});
  assert.equal(rows[1].ownership,null);
  assert.equal(rows[2].ownership,60);
  assert.equal(rows[3].observed,dates[2]);
  assert.equal(rows[4].ownership,107);
  assert.equal(rows.at(-1).observed,dates[4]);
});

test('flat returns do not produce spurious ratios', () => {
  const row = dailyIndicators(bars.map(()=>bars[0]), dates).at(-1);
  for (const key of ['ac','vr','kurtosis']) assert.equal(row[key],null);
  assert.equal(row.amihud,0);
});
