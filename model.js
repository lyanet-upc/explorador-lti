(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LTI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const DEFAULTS = Object.freeze({ order: 2, k: 1, tau: 1, wn: 1, xi: 0.3 });
  const DEFAULT_RANGES = Object.freeze({ k: [-10, 10], tau: [-1, 5], wn: [0.1, 15], xi: [-3, 5] });
  const TAU_MIN = 1e-4;
  function validate(p) {
    for (const key of ['order', 'k', 'tau', 'wn', 'xi']) {
      if (!Number.isFinite(p[key])) throw new Error('Introduïu valors numèrics finits.');
    }
    if (![1, 2].includes(p.order)) throw new Error('Seleccioneu primer o segon ordre.');
    if (Math.abs(p.k) > 1e6) throw new Error('El guany admès és |k| ≤ 10⁶.');
    if (Math.abs(p.tau) < TAU_MIN || Math.abs(p.tau) > 1e4) throw new Error('Cal 0,0001 ≤ |τ| ≤ 10000 s. τ = 0 no és primer ordre.');
    if (p.wn < 1e-4 || p.wn > 1e3) throw new Error('Cal 0,0001 ≤ ωₙ ≤ 1000 rad/s.');
    if (Math.abs(p.xi) > 100) throw new Error('Cal |ξ| ≤ 100.');
    return p;
  }
  function poles(wn, xi) {
    if (Math.abs(xi) < 1) {
      const im = wn * Math.sqrt(1 - xi * xi);
      return [{ re: -wn * xi, im }, { re: -wn * xi, im: -im }];
    }
    if (Math.abs(xi) === 1) return [{ re: -xi * wn, im: 0 }, { re: -xi * wn, im: 0 }];
    const fast = -xi - Math.sign(xi) * Math.sqrt(xi * xi - 1);
    return [fast * wn, wn / fast].sort((a, b) => b - a).map(re => ({ re, im: 0 }));
  }
  function model(p) {
    validate(p);
    const first = p.order === 1;
    const d = {
      poles: first ? [{ re: -1 / p.tau, im: 0 }] : poles(p.wn, p.xi),
      zeros: [], stable: first ? p.tau > 0 : p.xi > 0,
      regime: '', kind: 'stable', dominance: null, approximate: false, approxPole: null, tauDominant: null, settling: null, oscillation: null,
      numerator: first ? p.k : p.k * p.wn * p.wn,
      denominator: first ? [p.tau, 1] : [1, 2 * p.xi * p.wn, p.wn * p.wn]
    };
    if (first) d.regime = d.stable ? 'Primer ordre estable' : 'Primer ordre inestable';
    else if (p.xi < 0) d.regime = 'Segon ordre inestable';
    else if (p.xi === 0) { d.regime = 'No amortit · No estable BIBO'; d.kind = 'neutral'; }
    else if (p.xi < 1) d.regime = 'Subamortit estable';
    else if (p.xi === 1) d.regime = 'Críticament amortit estable';
    else d.regime = 'Sobreamortit estable';
    if (!d.stable && d.kind !== 'neutral') d.kind = 'unstable';
    if (p.k === 0) {
      d.poles = []; d.stable = true; d.regime = 'Guany nul · G(s) = 0'; d.kind = 'zero';
      return d;
    }
    if (d.stable) d.tauDominant = -1 / Math.max(...d.poles.map(v => v.re));
    if (!first && d.poles.every(v => v.im === 0 && v.re < 0)) {
      d.dominance = Math.abs(d.poles[1].re / d.poles[0].re);
      d.approximate = d.dominance > 5;
      if (d.approximate) d.approxPole = d.poles[0].re;
    }
    if (!first && p.xi > 0 && p.xi < 1) {
      const beta = Math.sqrt((1 - p.xi) * (1 + p.xi));
      const omegaD = p.wn * beta;
      d.oscillation = {omegaD, period: 2 * Math.PI / omegaD,
        peakTime: Math.PI / omegaD, overshootRatio: Math.exp(-Math.PI * p.xi / beta)};
    }
    d.settling = settling(p,d);
    return d;
  }
  // Sobrepic de l'esglaó respecte de |A·k|, també per a guanys negatius.
  function stepPeak(p, amplitude = 1, d = model(p)) {
    if (!Number.isFinite(amplitude)) throw new Error('L’amplitud ha de ser finita.');
    if (!d.oscillation || amplitude === 0) return null;
    const o = d.oscillation, final = amplitude * p.k;
    return {time: o.peakTime, value: final * (1 + o.overshootRatio), final,
      excess: Math.abs(final) * o.overshootRatio, percent: 100 * o.overshootRatio};
  }
  function settling(p,d) {
    if(!d.stable || p.k===0) return null;
    const tolerance=.02;
    let time;
    if(p.order===1) time=-Math.log(tolerance)*p.tau;
    else if(p.xi<1) {
      const beta=Math.sqrt(1-p.xi*p.xi);
      // L'ultim extrem estrictament fora de la banda precedeix l'ultim creuament.
      // Treballem amb la fase local per evitar trigonometria d'arguments enormes.
      const raw=-beta*Math.log(tolerance)/(Math.PI*p.xi);
      const n=Math.max(0,Math.ceil(raw-1e-12)-1);
      const peak=n*Math.PI/beta, amplitude=Math.exp(-p.xi*peak);
      let a=0,b=(Math.PI-Math.atan2(beta,p.xi))/beta;
      for(let j=0;j<65;j++) {
        const x=(a+b)/2,v=beta*x;
        const sinc=Math.abs(v)<1e-4?1-v*v/6+v**4/120:Math.sin(v)/v;
        const error=amplitude*Math.exp(-p.xi*x)*(Math.cos(v)+p.xi*x*sinc);
        if(error>tolerance)a=x;else b=x;
      }
      time=(peak+(a+b)/2)/p.wn;
    }else{
      const unit={...p,k:1};
      let a=0,b=8*d.tauDominant;
      for(let j=0;j<65;j++){
        const t=(a+b)/2;
        if(1-response(unit,t,d)>tolerance)a=t;else b=t;
      }
      time=(a+b)/2;
    }
    const band=p.order===1?[.98*p.k,p.k].sort((a,b)=>a-b):[p.k-tolerance*Math.abs(p.k),p.k+tolerance*Math.abs(p.k)];
    return {time,band,tolerance,oneSided:p.order===1};
  }
  function response(p, t, d) {
    if (t < 0 || !Number.isFinite(t)) throw new Error('El temps ha de ser finit i no negatiu.');
    if (p.k === 0 || t === 0) return 0;
    if (p.order === 1) return -p.k * Math.expm1(-t / p.tau);
    const u = p.wn * t;
    if (Math.abs(p.xi) < 1) {
      const v = Math.sqrt(1 - p.xi * p.xi) * u;
      const sinc = Math.abs(v) < 1e-4 ? 1 - v * v / 6 + v ** 4 / 120 : Math.sin(v) / v;
      const q = p.xi * u;
      return p.k * (-Math.expm1(-q) + Math.exp(-q) * (2 * Math.sin(v / 2) ** 2 - q * sinc));
    }
    if (Math.abs(p.xi) === 1) {
      const v = -p.xi * u;
      return p.k * (-Math.expm1(v) + v * Math.exp(v));
    }
    const ps = (d || model(p)).poles;
    const a = ps[0].re, b = ps[1].re;
    return p.k * (b * Math.expm1(a * t) - a * Math.expm1(b * t)) / (a - b);
  }
  function horizon(p, d, options) {
    const notes = [];
    let end = options.end || 20;
    if (p.order === 2 && options.auto) {
      if (p.k === 0) end = options.end || 20;
      else if (d.stable) {
        end = 6 * d.tauDominant;
        if (p.xi < 1 && end > 40 * 2 * Math.PI / p.wn) {
          end = 40 * 2 * Math.PI / p.wn;
          notes.push('Horitzó limitat a 40 períodes naturals per distingir les oscil·lacions.');
        }
      } else if (p.xi === 0) end = 6 * 2 * Math.PI / p.wn;
      else end = Math.min(end, 8 / Math.max(...d.poles.map(v => v.re)));
    }
    let evaluationEnd = end;
    if (p.k !== 0 && !d.stable && p.xi !== 0 || p.order === 1 && p.tau < 0 && p.k !== 0) {
      const rate = Math.max(...d.poles.map(v => v.re));
      if (rate > 0 && end * rate > 80) {
        evaluationEnd = 80 / rate;
        notes.push('La corba es calcula fins a 80 constants de creixement per evitar desbordaments; l’eix temporal es conserva.');
      }
    }
    return { end, evaluationEnd, notes };
  }
  function series(p, options = {}) {
    const d = model(p), h = horizon(p, d, options);
    const normalized = p.order === 1 && d.stable && p.k !== 0 && !!options.normalized;
    const percent = p.order === 1 && d.stable && p.k !== 0 && !!options.percent;
    const t = [], exact = [], approx = [];
    const n = options.samples || 1000;
    const times = Array.from({length: n + 1}, (_, i) => i * h.evaluationEnd / n);
    // Resolució del transitori ràpid sense modificar la finestra física fixa.
    if (d.stable && d.tauDominant) {
      const localEnd = Math.min(h.evaluationEnd, 10 * d.tauDominant);
      for (let i = 0; i <= 160; i++) times.push(localEnd * Math.pow(10, -5 + 5 * i / 160));
    }
    if (d.oscillation && d.oscillation.peakTime <= h.evaluationEnd) times.push(d.oscillation.peakTime);
    for (const time of [...new Set(times)].sort((a,b) => a-b)) {
      t.push(normalized ? time / p.tau : time);
      const y = response(p, time, d);
      exact.push(percent ? 100 * y / p.k : y);
      if (d.approximate) approx.push(-p.k * Math.expm1(d.approxPole * time));
    }
    return { model: d, t, exact, approx, end: normalized ? h.end / p.tau : h.end,
      physicalEnd: h.end, notes: h.notes, normalized, percent };
  }
  function envelope(order, ranges = DEFAULT_RANGES) {
    let re = [0], im = [0];
    if (order === 1) {
      const [a, b] = ranges.tau;
      if (a <= -TAU_MIN) re.push(-1 / a, -1 / Math.min(b, -TAU_MIN));
      if (b >= TAU_MIN) re.push(-1 / b, -1 / Math.max(a, TAU_MIN));
    } else {
      const [a, b] = ranges.xi;
      const critical = [a, b, ...[-1, 0, 1].filter(x => x >= a && x <= b)];
      for (const wn of ranges.wn) for (const xi of critical) {
        for (const v of poles(wn, xi)) { re.push(v.re); im.push(v.im); }
      }
    }
    const min = Math.min(...re), max = Math.max(...re), span = Math.max(1, max - min);
    const imag = Math.max(1, 1.08 * Math.max(...im.map(Math.abs)));
    return { x: [min - 0.06 * span, max + 0.06 * span], y: [-imag, imag] };
  }
  function trajectories(p, ranges = DEFAULT_RANGES) {
    const locus = [[], []], radial = [[], []];
    if (p.order === 1) {
      const [a, b] = ranges.tau;
      for (let branch = 0; branch < 2; branch++) {
        const low = branch === 0 ? Math.max(TAU_MIN, -Math.min(b, -TAU_MIN)) : Math.max(a, TAU_MIN);
        const high = branch === 0 ? -a : b;
        if (high < low || high < TAU_MIN) continue;
        for (let i = 0; i <= 160; i++) {
          const tau = Math.exp(Math.log(low) + i / 160 * Math.log(high / low)) * (branch === 0 ? -1 : 1);
          locus[branch].push({ re: -1 / tau, im: 0 });
        }
      }
    } else {
      const xis = Array.from({ length: 301 }, (_, i) => ranges.xi[0] + i / 300 * (ranges.xi[1] - ranges.xi[0]));
      xis.push(...[-1, 0, 1].filter(v => v >= ranges.xi[0] && v <= ranges.xi[1])); xis.sort((a, b) => a - b);
      for (const xi of xis) poles(p.wn, xi).forEach((v, j) => locus[j].push(v));
      for (let i = 0; i <= 80; i++) poles(ranges.wn[0] + i / 80 * (ranges.wn[1] - ranges.wn[0]), p.xi).forEach((v, j) => radial[j].push(v));
    }
    return { locus, radial };
  }
  function tauMarks(end, tau, normalized, pixels) {
    const base = normalized ? 1 : tau;
    const positions = [base, 2 * base, 3 * base].filter(v => v <= end);
    const spacing = 64 * end / Math.max(1, pixels);
    let selected = positions.filter(v => v >= spacing);
    if (positions.length > 1 && base < spacing) selected = positions.at(-1) >= spacing ? [positions.at(-1)] : [];
    const lines = positions.length && positions.at(-1) < 8 * end / pixels ? [] : positions;
    return { lines, labels: selected.map(v => ({ at: v, n: Math.round(v / base) })) };
  }
  function niceTicks(min, max, count = 5) {
    if (!(max > min)) return [min];
    const target = (max - min) / count, power = 10 ** Math.floor(Math.log10(target));
    const step = [1, 2, 2.5, 5, 10].map(v => v * power).find(v => v >= target);
    const out = [];
    for (let j = Math.ceil(min / step); j <= Math.floor(max / step); j++) out.push(j === 0 ? 0 : j * step);
    return out;
  }
  return { DEFAULTS, DEFAULT_RANGES, TAU_MIN, validate, poles, model, stepPeak, response, horizon, series, envelope, trajectories, tauMarks, niceTicks };
});
