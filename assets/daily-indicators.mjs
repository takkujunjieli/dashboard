import {bollinger, dmiAdx, ema} from './technical-indicators.mjs';

// One output per candle, including warm-up bars. All windows end at the candle.
const positive = v => Number.isFinite(v) && v > 0;
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
const centered = a => {
  const m = mean(a);
  return a.map(x => x - m);
};
const squares = a => a.reduce((s, x) => s + x * x, 0);
const variance = a => squares(centered(a)) / (a.length - 1);

function autocorrelation(r) {
  const x = centered(r.slice(0, -1)), y = centered(r.slice(1));
  const norm = Math.sqrt(squares(x) * squares(y));
  return norm > 0 ? x.reduce((s, v, i) => s + v * y[i], 0) / norm : null;
}

function excessKurtosis(r) {
  const x = centered(r), n = x.length, m2 = squares(x);
  if (!m2) return null;
  const g2 = n * x.reduce((s, v) => s + v ** 4, 0) / m2 ** 2 - 3;
  return (n - 1) * ((n + 1) * g2 + 6) / ((n - 2) * (n - 3));
}

function varianceRatio(r, q) {
  const one = variance(r);
  if (!one) return null;
  const sums = r.slice(q - 1).map((_, i) => r.slice(i, i + q).reduce((s, v) => s + v, 0));
  return variance(sums) / (q * one);
}

function windowOf(values, size) {
  const tail = values.slice(-size);
  return tail.length === size && tail.every(Number.isFinite) ? tail : null;
}

export function ownershipHistory(history) {
  return Object.entries(history || {}).filter(([date, v]) =>
    /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(v) && v >= 0)
    .sort(([a], [b]) => a.localeCompare(b));
}

// Compare the current width with an independent trailing window. Ties get half weight.
function widthPercentile(width, i, period = 63) {
  const current = width[i];
  if (i < period || !Number.isFinite(current)) return null;
  let rank = 0;
  for (let j = i - period; j < i; j++) {
    if (!Number.isFinite(width[j])) return null;
    if (width[j] < current) rank++;
    else if (width[j] === current) rank += 0.5;
  }
  return 100 * rank / period;
}

export function dailyIndicators(bars, dates, history) {
  const observations = ownershipHistory(history);
  const closes = bars.map(bar => bar[4]);
  const ema21 = ema(closes, 21);
  const {atr, adx} = dmiAdx(bars, 14);
  const {width} = bollinger(closes, 20, 2);
  const volumes = [], illiquidity = [], returns = [], overnight = [], intraday = [];
  let next = 0, ownership = null, observed = null;
  return bars.map((bar, i) => {
    const time = dates[i];
    while (next < observations.length && observations[next][0] <= time) {
      [observed, ownership] = observations[next++];
    }
    const [, open, , , close, volume, vwap] = bar, prev = bars[i - 1]?.[4];
    const valid = positive(prev) && positive(close);
    const baseline = windowOf(volumes, 20);
    // Float cancels if stable across the baseline. Exclude today from its own mean.
    const relative = baseline && positive(volume) ? volume / mean(baseline) : null;
    volumes.push(positive(volume) ? volume : null);
    returns.push(valid ? Math.log(close / prev) : null);
    overnight.push(positive(open) && positive(prev) ? 1e4 * Math.log(open / prev) : null);
    intraday.push(positive(open) && positive(close) ? 1e4 * Math.log(close / open) : null);
    illiquidity.push(valid && positive(volume)
      ? 1e10 * Math.abs(close / prev - 1) / ((positive(vwap) ? vwap : close) * volume) : null);
    const r = windowOf(returns, 63), on = windowOf(overnight, 63), day = windowOf(intraday, 63);
    const ill = windowOf(illiquidity, 20);
    return {
      atrPct: positive(close) && Number.isFinite(atr[i]) ? 100 * atr[i] / close : null,
      ema21Distance: positive(atr[i]) && positive(close) && Number.isFinite(ema21[i])
        ? (close - ema21[i]) / atr[i] : null,
      adxSlope: Number.isFinite(adx[i]) && Number.isFinite(adx[i - 5]) ? adx[i] - adx[i - 5] : null,
      bbWidthPercentile: widthPercentile(width, i),
      time, observed, ownership: ownership == null ? null : ownership * 100, relative,
      ac: r && autocorrelation(r), overnight: on && mean(on), intraday: day && mean(day),
      amihud: ill && mean(ill), kurtosis: r && excessKurtosis(r), vr: r && varianceRatio(r, 5),
    };
  });
}
