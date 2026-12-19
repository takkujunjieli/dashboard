import {dailyIndicators, ownershipHistory} from './daily-indicators.mjs';

const trendSpecs = [
  {key: 'atrPct', label: 'ATR%', title: 'ATR% · 14D', color: '#61d7c7', unit: '%',
    note: 'ATR(14) ÷ 当日收盘价，以百分比显示。数值越大，近期相对波幅越大。'},
  {key: 'ema21Distance', label: 'EMA21 Distance', title: 'EMA21 Distance · ATR(14)', color: '#b5a2ff',
    signed: true, unit: ' ATR', base: 0, note: '（收盘价 − EMA21）÷ ATR(14)。正值在均线上方，负值在均线下方。'},
  {key: 'adxSlope', label: 'ADX Slope', title: 'ADX Slope · 5D', color: '#f7ba62',
    signed: true, unit: ' 点', base: 0, note: 'ADX(14) 减去 5 个交易日前的值。正值表示趋势增强，负值表示趋势减弱，涨跌方向需结合 DMI 判断。'},
  {key: 'bbWidthPercentile', label: 'BB Width Percentile', title: 'BB Width Percentile · 63D', color: '#73bcff',
    digits: 1, unit: '%', levels: [20, 80], note: '带宽 =（上轨 − 下轨）÷ 中轨，参数为 BB(20, 2)。与此前 63 个交易日比较，虚线标记第 20 和 80 分位，越低表示波动越收窄。'},
];

const specs = [
  {key: 'relative', label: '相对换手', title: 'Relative Turnover · 20D', color: '#62b6ff',
    base: 1, unit: '×', histogram: true, note: '散户活跃度代理 · 当日成交股数 ÷ 前 20 日均量，假设流通股本稳定。包含机构交易，无法识别散户占比。'},
  {key: 'ac', label: '收益自相关', title: 'Return Autocorrelation · 63D', color: '#a99bff',
    base: 0, digits: 3, note: '63 个日对数收益的 1 阶相关系数。正值偏延续，负值偏反转。'},
  {key: 'overnight', label: '隔夜 / 日内', title: 'Overnight / Intraday · 63D', color: '#f7ba62',
    base: 0, unit: ' bp', note: '隔夜为今开相对昨收，日内为今收相对今开。显示日均对数收益，差值为隔夜减日内，单位为基点。'},
  {key: 'amihud', label: '非流动性', title: 'Amihud · 20D', color: '#56d6bf',
    digits: 4, note: '绝对日收益率 ÷ 估算成交额的 20 日均值，单位为基点 / 百万美元。成交额用 VWAP × 成交股数，缺 VWAP 时用收盘价。'},
  {key: 'kurtosis', label: '超额峰度', title: 'Excess Kurtosis · 63D', color: '#f78fb3',
    base: 0, note: '63 日对数收益的偏差修正超额峰度，正态分布参照值为 0。对少数极端波动敏感。'},
  {key: 'vr', label: '方差比', title: 'Variance Ratio · 5D / 63D', color: '#64cddd',
    base: 1, digits: 3, note: '63 日内重叠的 5 日对数收益样本方差 ÷ 5 倍单日样本方差。大于 1 偏延续，小于 1 偏反转。'},
  {key: 'ownership', label: '机构持仓', title: 'Institutional Ownership', color: '#e2bd78',
    unit: '%', note: 'Yahoo Finance 机构持股占比。按美东采集日向后沿用，首条记录前留空。超过 100% 的源数据原样保留。'},
];
const dayColor = '#61c5fa';
function format(spec, v) {
  if (!Number.isFinite(v)) return '—';
  const text = v.toFixed(spec.digits ?? 2);
  const sign = spec.signed && Number(text) > 0 ? '+' : '';
  return sign + (Number(text) === 0 ? text.replace('-', '') : text) + (spec.unit || '');
}

export function createDailyPanes({root, storage, LWC, theme, hover, sync}) {
  let rows = [], latest = null, panes = [], failed = false;
  let selected = ['atrPct', 'relative'];
  try {
    const saved = JSON.parse(storage.getItem('wbDailyIndicators'));
    if (Array.isArray(saved)) selected = saved;
  } catch { /* Keep the default when the saved preference is malformed. */ }
  const menu = root.querySelector('.daily-menu'), stack = root.querySelector('.daily-stack');
  const date = root.querySelector('time');
  const controls = [...trendSpecs, ...specs].map(spec => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = spec.note;
    button.dataset.indicator = spec.key;
    button.innerHTML = `<span>${spec.label}</span><b></b>`;
    button.style.setProperty('--series', spec.color);
    button.onclick = () => {
      selected = selected.includes(spec.key) ? selected.filter(k => k !== spec.key) : [...selected, spec.key];
      storage.setItem('wbDailyIndicators', JSON.stringify(selected));
      rebuild();
    };
    menu.querySelector(trendSpecs.includes(spec) ? '.daily-trend' : '.daily-other').append(button);
    return {button, value: button.querySelector('b'), spec};
  });

  function read(index) {
    const row = index == null ? rows.at(-1) : rows[index];
    date.textContent = row?.time || '暂无日线';
    for (const {spec, value} of controls) {
      if (spec.key === 'ownership' && index == null && latest) {
        value.textContent = `${format(spec, latest[1] * 100)} · ${latest[0]}${failed ? ' · 旧值' : ''}${latest[1] > 1 ? ' ⚠' : ''}`;
      } else if (spec.key === 'overnight') {
        value.textContent = [row?.overnight, row?.intraday].map(v => format(spec, v)).join(' / ');
      } else value.textContent = format(spec, row?.[spec.key]);
    }
    for (const {spec, legend} of panes) {
      const v = row?.[spec.key];
      if (spec.key === 'overnight') {
        const diff = Number.isFinite(v) && Number.isFinite(row.intraday) ? v - row.intraday : null;
        legend.innerHTML = `<span style="color:${spec.color}">隔夜 ${format(spec, v)}</span>　<span style="color:${dayColor}">日内 ${format(spec, row?.intraday)}</span>　差 ${format(spec, diff)}`;
      } else if (spec.key === 'ownership') {
        legend.textContent = row?.observed ? `${format(spec, v)} · 采集于 ${row.observed}` :
          latest && index == null ? `最近采集 ${latest[0]} · ${format(spec, latest[1] * 100)}` : '该日暂无快照';
      } else legend.textContent = format(spec, v);
    }
  }

  function mount(spec) {
    const section = document.createElement('div');
    section.className = 'daily-pane';
    section.style.setProperty('--series', spec.color);
    section.innerHTML = `<div class="daily-caption"><strong>${spec.title}</strong><span></span></div>
      <div class="daily-plot"></div><div class="daily-note">${spec.note}</div>`;
    stack.append(section);
    const plot = section.querySelector('.daily-plot');
    const pane = {spec, section, legend: section.querySelector('.daily-caption span')};
    if (!rows.some(row => Number.isFinite(row[spec.key]))) {
      plot.classList.add('daily-empty');
      plot.textContent = spec.key === 'ownership'
        ? latest ? '首个快照晚于最后一根日线，等待后续交易日。' : '暂无机构持仓数据'
        : '有效日线不足或窗口内数据无变化';
      return pane;
    }
    const chart = LWC.createChart(plot, {...theme, handleScroll: false, handleScale: false,
      rightPriceScale: {...theme.rightPriceScale, scaleMargins: {top: .13, bottom: .12}},
      timeScale: {...theme.timeScale, timeVisible: false},
      crosshair: {...theme.crosshair, horzLine: {visible: false, labelVisible: false}},
    });
    const precision = spec.digits ?? 2;
    const options = {priceLineVisible: false, lastValueVisible: false, color: spec.color,
      priceFormat: {type: 'price', precision, minMove: 10 ** -precision}};
    if (spec.key === 'bbWidthPercentile') {
      options.autoscaleInfoProvider = () => ({priceRange: {minValue: 0, maxValue: 100}});
    }
    const line = spec.histogram ? chart.addHistogramSeries(options) :
      chart.addLineSeries({...options, lineWidth: 2, lineType: spec.key === 'ownership' ? LWC.LineType.WithSteps : LWC.LineType.Simple});
    const points = key => rows.map(row => {
      const value = row[key], time = row.time;
      if (!Number.isFinite(value)) return {time};
      return spec.histogram && value < 1 ? {time, value, color: '#44668d'} : {time, value};
    });
    line.setData(points(spec.key));
    if (spec.key === 'overnight') {
      chart.addLineSeries({...options, color: dayColor, lineWidth: 2}).setData(points('intraday'));
    }
    for (const price of spec.levels ?? (spec.base == null ? [] : [spec.base])) {
      line.createPriceLine({price, lineWidth: 1, color: '#8999ad99',
        lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: false});
    }
    chart.subscribeCrosshairMove(event => hover(chart, event));
    return {...pane, chart, line};
  }

  function rebuild(reset = false) {
    if (reset) {
      panes.forEach(p => p.chart?.remove());
      stack.replaceChildren();
      panes = [];
    }
    if (root.hidden) return;
    const visible = [];
    for (const {button, spec} of controls) {
      const on = selected.includes(spec.key);
      button.setAttribute('aria-pressed', String(on));
      const current = panes.find(p => p.spec === spec);
      if (on) {
        const pane = current || mount(spec);
        const next = stack.children[visible.length];
        if (next !== pane.section) stack.insertBefore(pane.section, next || null);
        visible.push(pane);
      } else if (current) {
        current.chart?.remove();
        current.section.remove();
      }
    }
    panes = visible;
    read(null);
    requestAnimationFrame(sync);
  }

  return {
    render(bars, dates, history, error) {
      root.hidden = !bars;
      rows = bars ? dailyIndicators(bars, dates, history) : [];
      latest = ownershipHistory(history).at(-1);
      failed = error;
      rebuild(true);
    },
    align(range) {
      for (const p of panes) p.chart?.timeScale().setVisibleLogicalRange(range);
    },
    crosshair(source, index) {
      const row = rows[index];
      read(index);
      for (const p of panes) {
        if (!p.chart || p.chart === source) continue;
        const v = row?.[p.spec.key];
        if (Number.isFinite(v)) p.chart.setCrosshairPosition(v, row.time, p.line);
        else p.chart.clearCrosshairPosition();
      }
    },
  };
}
