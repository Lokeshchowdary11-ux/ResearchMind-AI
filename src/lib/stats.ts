import * as ss from 'simple-statistics';

export interface DescriptiveStats {
  count: number;
  missingCount: number;
  mean: number;
  median: number;
  mode: number[];
  variance: number;
  stdDev: number;
  min: number;
  max: number;
  range: number;
  q1: number;
  q3: number;
  iqr: number;
  skewness: number | null;
  outliersIQR: number[];
  outliersZ: number[];
  ci95: [number, number];
}

// Lanczos approximation for log-gamma function (accurate across positive reals)
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  let x = p[0];
  z -= 1;
  for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

// Regularized incomplete beta function via continued fraction (Lentz's method)
function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-7;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

export function regBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function studentTTwoTailedP(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || df <= 0) return 1;
  const x = df / (df + tAbs * tAbs);
  return Math.max(0, Math.min(1, regBeta(df / 2, 0.5, x)));
}

export function fTestPValue(fStat: number, df1: number, df2: number): number {
  if (!Number.isFinite(fStat) || fStat <= 0 || df1 <= 0 || df2 <= 0) return 1;
  const x = df2 / (df2 + df1 * fStat);
  return Math.max(0, Math.min(1, regBeta(df2 / 2, df1 / 2, x)));
}

// Regularized upper incomplete gamma via series / continued fraction for chi-square p-value
function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n <= 200; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 3e-7) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-7) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

export function chiSquarePValue(chiSq: number, df: number): number {
  if (!Number.isFinite(chiSq) || chiSq < 0 || df <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - gammaP(df / 2, chiSq / 2)));
}

export function parseNumberList(raw: string): { values: number[]; missingCount: number } {
  const tokens = raw
    .split(/[\s,;|\t\n]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  const values: number[] = [];
  let missingCount = 0;
  for (const t of tokens) {
    if (['na', 'n/a', 'null', 'nan', '-', 'missing'].includes(t.toLowerCase())) {
      missingCount++;
      continue;
    }
    const n = Number(t);
    if (Number.isFinite(n)) values.push(n);
    else missingCount++;
  }
  return { values, missingCount };
}

export function computeDescriptiveStats(values: number[], missingCount = 0): DescriptiveStats | null {
  if (values.length < 2) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mean = ss.mean(sorted);
  const median = ss.medianSorted(sorted);
  const modeRaw = ss.mode(sorted);
  const counts = new Map<number, number>();
  for (const v of sorted) counts.set(v, (counts.get(v) ?? 0) + 1);
  const maxFreq = Math.max(...counts.values());
  const mode = maxFreq > 1 ? [...counts.entries()].filter(([, c]) => c === maxFreq).map(([v]) => v) : [modeRaw];
  const variance = ss.sampleVariance(sorted);
  const stdDev = Math.sqrt(variance);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const q1 = ss.quantileSorted(sorted, 0.25);
  const q3 = ss.quantileSorted(sorted, 0.75);
  const iqr = q3 - q1;
  const skewness = sorted.length >= 3 && stdDev > 0 ? ss.sampleSkewness(sorted) : null;
  const outliersIQR = sorted.filter((v) => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr);
  const outliersZ = stdDev > 0 ? sorted.filter((v) => Math.abs((v - mean) / stdDev) > 3) : [];
  const se = stdDev / Math.sqrt(sorted.length);
  const tCrit = sorted.length > 30 ? 1.96 : 2.045;
  return {
    count: sorted.length,
    missingCount,
    mean,
    median,
    mode,
    variance,
    stdDev,
    min,
    max,
    range: max - min,
    q1,
    q3,
    iqr,
    skewness,
    outliersIQR,
    outliersZ,
    ci95: [mean - tCrit * se, mean + tCrit * se],
  };
}

export function welchTTest(a: number[], b: number[]) {
  if (a.length < 2 || b.length < 2) return null;
  const ma = ss.mean(a);
  const mb = ss.mean(b);
  const va = ss.sampleVariance(a);
  const vb = ss.sampleVariance(b);
  const na = a.length;
  const nb = b.length;
  const se2 = va / na + vb / nb;
  if (se2 === 0) return { tStat: 0, df: na + nb - 2, pValue: 1, meanDiff: ma - mb, cohensD: 0 };
  const tStat = (ma - mb) / Math.sqrt(se2);
  const df = (se2 * se2) / ((va / na) ** 2 / (na - 1) + (vb / nb) ** 2 / (nb - 1));
  const pValue = studentTTwoTailedP(Math.abs(tStat), df);
  const pooledSd = Math.sqrt(((na - 1) * va + (nb - 1) * vb) / (na + nb - 2));
  const cohensD = pooledSd > 0 ? (ma - mb) / pooledSd : 0;
  return { tStat, df, pValue, meanDiff: ma - mb, cohensD };
}

export function oneSampleTTest(a: number[], mu0: number) {
  if (a.length < 2) return null;
  const m = ss.mean(a);
  const sd = Math.sqrt(ss.sampleVariance(a));
  if (sd === 0) return { tStat: 0, df: a.length - 1, pValue: m === mu0 ? 1 : 0, meanDiff: m - mu0, cohensD: 0 };
  const se = sd / Math.sqrt(a.length);
  const tStat = (m - mu0) / se;
  const df = a.length - 1;
  return { tStat, df, pValue: studentTTwoTailedP(Math.abs(tStat), df), meanDiff: m - mu0, cohensD: (m - mu0) / sd };
}

export function correlationAndRegression(x: number[], y: number[]) {
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const xs = x.slice(0, n);
  const ys = y.slice(0, n);
  const pearsonR = ss.sampleCorrelation(xs, ys);
  const spearmanR = ss.sampleRankCorrelation(xs, ys);
  const pairs = xs.map((xi, i) => [xi, ys[i]] as [number, number]);
  const line = ss.linearRegression(pairs);
  const fn = ss.linearRegressionLine(line);
  const r2 = ss.rSquared(pairs, fn);
  const df = n - 2;
  const tStat = Math.abs(pearsonR) >= 1 ? Infinity : (pearsonR * Math.sqrt(df)) / Math.sqrt(1 - pearsonR * pearsonR);
  const pValue = Number.isFinite(tStat) ? studentTTwoTailedP(Math.abs(tStat), df) : 0;
  return { n, pearsonR, spearmanR, slope: line.m, intercept: line.b, r2, pValue };
}

export function oneWayAnova(groups: number[][]) {
  const valid = groups.filter((g) => g.length >= 2);
  if (valid.length < 2) return null;
  const all = valid.flat();
  const grandMean = ss.mean(all);
  const k = valid.length;
  const nTotal = all.length;
  const ssBetween = valid.reduce((acc, g) => acc + g.length * (ss.mean(g) - grandMean) ** 2, 0);
  const ssWithin = valid.reduce((acc, g) => {
    const gm = ss.mean(g);
    return acc + g.reduce((s, v) => s + (v - gm) ** 2, 0);
  }, 0);
  const dfBetween = k - 1;
  const dfWithin = nTotal - k;
  const msBetween = ssBetween / dfBetween;
  const msWithin = ssWithin / dfWithin;
  const fStat = msWithin > 0 ? msBetween / msWithin : 0;
  const pValue = fTestPValue(fStat, dfBetween, dfWithin);
  const etaSq = ssBetween + ssWithin > 0 ? ssBetween / (ssBetween + ssWithin) : 0;
  return { k, nTotal, dfBetween, dfWithin, ssBetween, ssWithin, msBetween, msWithin, fStat, pValue, etaSq };
}

export function chiSquareGoodnessOfFit(observed: number[], expected?: number[]) {
  if (observed.length < 2) return null;
  const total = observed.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  const exp = expected && expected.length === observed.length ? expected : observed.map(() => total / observed.length);
  const chiSq = observed.reduce((acc, o, i) => (exp[i] > 0 ? acc + ((o - exp[i]) ** 2) / exp[i] : acc), 0);
  const df = observed.length - 1;
  return { chiSq, df, pValue: chiSquarePValue(chiSq, df), expected: exp };
}

export function estimateSampleSize(effectSize: number, alpha = 0.05, power = 0.8): number {
  const zAlpha = alpha <= 0.01 ? 2.576 : alpha <= 0.05 ? 1.96 : 1.645;
  const zBeta = power >= 0.9 ? 1.282 : power >= 0.8 ? 0.842 : 0.524;
  const d = Math.max(0.05, Math.abs(effectSize));
  return Math.ceil((2 * (zAlpha + zBeta) ** 2) / (d * d));
}
