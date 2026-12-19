// Shared by the price overlays and the daily indicator panes.
export function ema(closes, n) {
  const k = 2 / (n + 1);
  const out = [];
  let prev = null;
  closes.forEach((c, i) => {
    prev = prev == null ? c : c * k + prev * (1 - k);
    out.push(i < n - 1 ? null : prev);
  });
  return out;
}

/* 布林带:中轨 SMA(n),上下轨 ±k×标准差。返回 {up, lo, width} 与 closes 对齐(前 n-1 为 null) */
export function bollinger(closes, n = 20, k = 2) {
  const up = [], lo = [], width = [];
  for (let i = 0; i < closes.length; i++) {
    if (i < n - 1) { up.push(null); lo.push(null); width.push(null); continue; }
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += closes[j];
    const m = s / n;
    let v = 0;
    for (let j = i - n + 1; j <= i; j++) v += (closes[j] - m) ** 2;
    const sd = Math.sqrt(v / n);
    up.push(m + k * sd); lo.push(m - k * sd);
    width.push(m > 0 ? 2 * k * sd / m : null);
  }
  return { up, lo, width };
}

/* Wilder 平滑(RMA):首个非空值起累积 n 个做 SMA 播种,之后 (prev*(n-1)+v)/n。保留前导 null */
function rma(vals, n) {
  const out = new Array(vals.length).fill(null);
  let prev = null, sum = 0, cnt = 0;
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (v == null) continue;
    if (prev == null) { sum += v; if (++cnt === n) { prev = sum / n; out[i] = prev; } }
    else { prev = (prev * (n - 1) + v) / n; out[i] = prev; }
  }
  return out;
}

/* True Range 序列(与 bars 对齐,首根为 null)。bars: [t,o,h,l,c,v] */
function trueRanges(bars) {
  const tr = bars.length ? [null] : [];
  for (let i = 1; i < bars.length; i++) {
    const h = bars[i][2], l = bars[i][3], pc = bars[i - 1][4];
    tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  return tr;
}

/* ATR(n):真实波幅的 Wilder 平滑,价格单位、无方向。做止损距离/仓位/实现波动 */
export function atr(bars, n = 14) { return rma(trueRanges(bars), n); }

/* DMI/ADX(n):+DI/−DI=方向动量,ADX=趋势强度(0–100,非方向)。ADX>25 趋势/<20 震荡 */
export function dmiAdx(bars, n = 14) {
  const len = bars.length, pdm = [null], mdm = [null], tr = trueRanges(bars);
  for (let i = 1; i < len; i++) {
    const up = bars[i][2] - bars[i - 1][2];   // high − prevHigh
    const dn = bars[i - 1][3] - bars[i][3];   // prevLow − low
    pdm.push(up > dn && up > 0 ? up : 0);
    mdm.push(dn > up && dn > 0 ? dn : 0);
  }
  const sP = rma(pdm, n), sM = rma(mdm, n), sT = rma(tr, n);
  const pdi = [], mdi = [], dx = [];
  for (let i = 0; i < len; i++) {
    if (sT[i] == null || !sT[i]) { pdi.push(null); mdi.push(null); dx.push(null); continue; }
    const p = 100 * sP[i] / sT[i], m = 100 * sM[i] / sT[i], s = p + m;
    pdi.push(p); mdi.push(m); dx.push(s ? 100 * Math.abs(p - m) / s : 0);
  }
  return { pdi, mdi, adx: rma(dx, n), atr: sT };
}
