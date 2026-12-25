import React, { useMemo, useState } from 'react';
import { Calculator, Upload } from 'lucide-react';
import Papa from 'papaparse';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  chiSquareGoodnessOfFit,
  computeDescriptiveStats,
  correlationAndRegression,
  estimateSampleSize,
  oneSampleTTest,
  oneWayAnova,
  parseNumberList,
  welchTTest,
} from '../lib/stats';

type StatsTab = 'descriptive' | 'ttest' | 'corr' | 'anova' | 'chisq' | 'samplesize';

export const StatsLab: React.FC = () => {
  const [tab, setTab] = useState<StatsTab>('descriptive');
  const [colA, setColA] = useState('12.4, 15.1, 14.8, 16.2, 13.9, 15.5, 19.8, 14.2, 15.0, 14.7, NA, 15.3');
  const [colB, setColB] = useState('10.2, 11.8, 12.1, 13.0, 11.5, 12.4, 14.1, 11.2, 12.0, 11.9, 12.3');
  const [colC, setColC] = useState('16.0, 17.2, 16.8, 18.1, 17.4, 16.9, 17.7, 18.0');
  const [mu0, setMu0] = useState('14');
  const [obsInput, setObsInput] = useState('42, 38, 25, 15');
  const [expInput, setExpInput] = useState('30, 30, 30, 30');
  const [effectD, setEffectD] = useState('0.5');
  const [alpha, setAlpha] = useState('0.05');
  const [power, setPower] = useState('0.8');

  const parsedA = useMemo(() => parseNumberList(colA), [colA]);
  const parsedB = useMemo(() => parseNumberList(colB), [colB]);
  const parsedC = useMemo(() => parseNumberList(colC), [colC]);

  const desc = useMemo(() => computeDescriptiveStats(parsedA.values, parsedA.missingCount), [parsedA]);
  const histData = useMemo(() => {
    if (!desc || parsedA.values.length < 3) return [];
    const bins = 6;
    const width = Math.max(1e-6, (desc.max - desc.min) / bins);
    const out = Array.from({ length: bins }, (_, i) => ({
      range: `${(desc.min + i * width).toFixed(1)}–${(desc.min + (i + 1) * width).toFixed(1)}`,
      count: 0,
    }));
    for (const v of parsedA.values) {
      const idx = Math.min(bins - 1, Math.floor((v - desc.min) / width));
      out[idx].count++;
    }
    return out;
  }, [desc, parsedA.values]);

  const welch = useMemo(() => welchTTest(parsedA.values, parsedB.values), [parsedA.values, parsedB.values]);
  const oneSamp = useMemo(() => oneSampleTTest(parsedA.values, Number(mu0) || 0), [parsedA.values, mu0]);
  const corr = useMemo(() => correlationAndRegression(parsedA.values, parsedB.values), [parsedA.values, parsedB.values]);
  const scatterData = useMemo(() => {
    const n = Math.min(parsedA.values.length, parsedB.values.length);
    return Array.from({ length: n }, (_, i) => ({ x: parsedA.values[i], y: parsedB.values[i] }));
  }, [parsedA.values, parsedB.values]);
  const anova = useMemo(() => oneWayAnova([parsedA.values, parsedB.values, parsedC.values]), [parsedA.values, parsedB.values, parsedC.values]);
  const chiSq = useMemo(() => {
    const o = parseNumberList(obsInput).values;
    const e = parseNumberList(expInput).values;
    return chiSquareGoodnessOfFit(o, e.length === o.length ? e : undefined);
  }, [obsInput, expInput]);
  const sampleN = useMemo(
    () => estimateSampleSize(Number(effectD) || 0.5, Number(alpha) || 0.05, Number(power) || 0.8),
    [effectD, alpha, power]
  );

  const handleCsv = (file: File | undefined) => {
    if (!file) return;
    Papa.parse(file, {
      complete: (res) => {
        const rows = res.data as string[][];
        if (rows.length < 2) return;
        const header = rows[0] ?? [];
        const numericCols: string[][] = header.map(() => []);
        for (let r = 1; r < rows.length; r++) {
          header.forEach((_, cIdx) => {
            const val = rows[r]?.[cIdx];
            if (val !== undefined && val !== '') numericCols[cIdx].push(val);
          });
        }
        if (numericCols[0]) setColA(numericCols[0].slice(0, 200).join(', '));
        if (numericCols[1]) setColB(numericCols[1].slice(0, 200).join(', '));
        if (numericCols[2]) setColC(numericCols[2].slice(0, 200).join(', '));
      },
    });
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <Calculator className="w-5 h-5 text-cyan-500" />
              Statistical Analysis Laboratory
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              100% deterministic numerical computation via <code className="font-mono">simple-statistics</code> and regularized Beta/Gamma p-values — zero LLM estimation.
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300/70 dark:border-slate-700 glass-subtle text-xs font-medium cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Import CSV Columns
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { handleCsv(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ['descriptive', 'Descriptive & Outliers'],
              ['ttest', 'T-Tests (Welch & 1-Sample)'],
              ['corr', 'Correlation & Regression'],
              ['anova', 'One-Way ANOVA'],
              ['chisq', 'Chi-Square GoF'],
              ['samplesize', 'Sample Size Estimator'],
            ] as Array<[StatsTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 rounded-lg border font-medium ${
                tab === id
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                  : 'border-slate-300/60 dark:border-slate-700/60 text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab !== 'chisq' && tab !== 'samplesize' && (
          <div className="grid md:grid-cols-3 gap-3 text-xs">
            <div className="space-y-1">
              <label className="font-medium text-slate-700 dark:text-slate-300">Group A / Variable X ({parsedA.values.length} valid, {parsedA.missingCount} missing)</label>
              <textarea rows={2} value={colA} onChange={(e) => setColA(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 font-mono text-[11px]" />
            </div>
            {(tab === 'ttest' || tab === 'corr' || tab === 'anova') && (
              <div className="space-y-1">
                <label className="font-medium text-slate-700 dark:text-slate-300">Group B / Variable Y ({parsedB.values.length} valid, {parsedB.missingCount} missing)</label>
                <textarea rows={2} value={colB} onChange={(e) => setColB(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 font-mono text-[11px]" />
              </div>
            )}
            {tab === 'anova' && (
              <div className="space-y-1">
                <label className="font-medium text-slate-700 dark:text-slate-300">Group C ({parsedC.values.length} valid)</label>
                <textarea rows={2} value={colC} onChange={(e) => setColC(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 font-mono text-[11px]" />
              </div>
            )}
          </div>
        )}
      </section>

      {tab === 'descriptive' && desc && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
            {[
              ['Mean', desc.mean.toFixed(4)],
              ['Median', desc.median.toFixed(4)],
              ['Mode', desc.mode.map((m) => m.toFixed(2)).join(', ')],
              ['Std Dev (s)', desc.stdDev.toFixed(4)],
              ['Variance (s²)', desc.variance.toFixed(4)],
              ['Min / Max', `${desc.min.toFixed(2)} / ${desc.max.toFixed(2)}`],
              ['Q1 / Q3', `${desc.q1.toFixed(2)} / ${desc.q3.toFixed(2)}`],
              ['IQR', desc.iqr.toFixed(4)],
              ['Skewness', desc.skewness !== null ? desc.skewness.toFixed(4) : 'N/A'],
              ['95% CI (Mean)', `[${desc.ci95[0].toFixed(2)}, ${desc.ci95[1].toFixed(2)}]`],
            ].map(([label, val]) => (
              <div key={label} className="p-3 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40">
                <div className="text-slate-500 dark:text-slate-400">{label}</div>
                <div className="font-mono text-sm font-semibold mt-0.5 text-slate-900 dark:text-slate-100">{val}</div>
              </div>
            ))}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <strong>Outliers (1.5×IQR rule):</strong> {desc.outliersIQR.length ? desc.outliersIQR.join(', ') : 'None detected'} · <strong>Outliers (|z| &gt; 3):</strong> {desc.outliersZ.length ? desc.outliersZ.join(', ') : 'None detected'} · <strong>Missing/non-numeric skipped:</strong> {desc.missingCount}
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={histData}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="range" fontSize={11} />
                <YAxis fontSize={11} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#06b6d4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {tab === 'ttest' && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
          <div className="grid md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-2">
              <h2 className="text-sm font-semibold">Two-Sample Welch T-Test (A vs B)</h2>
              {welch ? (
                <div className="font-mono space-y-1">
                  <div>t = {welch.tStat.toFixed(4)}</div>
                  <div>df (Welch-Satterthwaite) = {welch.df.toFixed(2)}</div>
                  <div>p (two-tailed) = {welch.pValue < 0.0001 ? '< 0.0001' : welch.pValue.toFixed(4)}</div>
                  <div>Mean Diff = {welch.meanDiff.toFixed(4)}</div>
                  <div>Cohen&apos;s d = {welch.cohensD.toFixed(4)}</div>
                </div>
              ) : <p className="text-slate-500">Provide at least 2 numeric values in both groups.</p>}
              <p className="text-slate-500 pt-1">Assumption: independent samples, approximately normal distributions or adequate sample size (does not assume equal variances).</p>
            </div>
            <div className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">One-Sample T-Test (A vs μ₀)</h2>
                <input type="number" step="0.1" value={mu0} onChange={(e) => setMu0(e.target.value)} className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
              </div>
              {oneSamp ? (
                <div className="font-mono space-y-1">
                  <div>t = {oneSamp.tStat.toFixed(4)}</div>
                  <div>df = {oneSamp.df}</div>
                  <div>p (two-tailed) = {oneSamp.pValue < 0.0001 ? '< 0.0001' : oneSamp.pValue.toFixed(4)}</div>
                  <div>Mean Diff = {oneSamp.meanDiff.toFixed(4)}</div>
                  <div>Cohen&apos;s d = {oneSamp.cohensD.toFixed(4)}</div>
                </div>
              ) : <p className="text-slate-500">Provide at least 2 numeric values in Group A.</p>}
            </div>
          </div>
        </section>
      )}

      {tab === 'corr' && corr && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            {[
              ['Paired n', String(corr.n)],
              ['Pearson r', corr.pearsonR.toFixed(4)],
              ['Spearman ρ', corr.spearmanR.toFixed(4)],
              ['R²', corr.r2.toFixed(4)],
              ['OLS Slope (m)', corr.slope.toFixed(4)],
              ['p-value (r)', corr.pValue < 0.0001 ? '< 0.0001' : corr.pValue.toFixed(4)],
            ].map(([k, v]) => (
              <div key={k} className="p-3 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40">
                <div className="text-slate-500">{k}</div>
                <div className="font-mono text-sm font-semibold mt-0.5">{v}</div>
              </div>
            ))}
          </div>
          <div className="text-xs font-mono text-slate-700 dark:text-slate-300">
            Linear Model: ŷ = {corr.slope.toFixed(4)}x + {corr.intercept.toFixed(4)} (correlation does not imply causation)
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis type="number" dataKey="x" name="X" fontSize={11} />
                <YAxis type="number" dataKey="y" name="Y" fontSize={11} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                <Scatter name="Observations" data={scatterData} fill="#8b5cf6" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {tab === 'anova' && anova && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-3 text-xs">
          <h2 className="text-sm font-semibold">One-Way ANOVA (Groups A, B, C)</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
            <div className="p-3 rounded-xl glass-subtle"><div>F({anova.dfBetween}, {anova.dfWithin})</div><div className="text-sm font-semibold">{anova.fStat.toFixed(4)}</div></div>
            <div className="p-3 rounded-xl glass-subtle"><div>p-value</div><div className="text-sm font-semibold">{anova.pValue < 0.0001 ? '< 0.0001' : anova.pValue.toFixed(4)}</div></div>
            <div className="p-3 rounded-xl glass-subtle"><div>Eta² (Effect Size)</div><div className="text-sm font-semibold">{anova.etaSq.toFixed(4)}</div></div>
            <div className="p-3 rounded-xl glass-subtle"><div>Total N / Groups</div><div className="text-sm font-semibold">{anova.nTotal} / {anova.k}</div></div>
          </div>
          <p className="text-slate-500">SS Between: {anova.ssBetween.toFixed(3)} · SS Within: {anova.ssWithin.toFixed(3)} · MS Between: {anova.msBetween.toFixed(3)} · MS Within: {anova.msWithin.toFixed(3)}. Assumptions: independence, normality within groups, homoscedasticity.</p>
        </section>
      )}

      {tab === 'chisq' && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-medium">Observed Counts</label>
              <input value={obsInput} onChange={(e) => setObsInput(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
            </div>
            <div className="space-y-1">
              <label className="font-medium">Expected Counts (leave mismatched for uniform)</label>
              <input value={expInput} onChange={(e) => setExpInput(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
            </div>
          </div>
          {chiSq && (
            <div className="font-mono space-y-1 p-4 rounded-xl glass-subtle">
              <div>χ² = {chiSq.chiSq.toFixed(4)}</div>
              <div>df = {chiSq.df}</div>
              <div>p-value = {chiSq.pValue < 0.0001 ? '< 0.0001' : chiSq.pValue.toFixed(4)}</div>
            </div>
          )}
        </section>
      )}

      {tab === 'samplesize' && (
        <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
          <h2 className="text-sm font-semibold">Two-Group Sample Size Estimator (Normal Approximation)</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="space-y-1"><span>Target Effect Size (Cohen&apos;s d)</span><input type="number" step="0.05" min="0.05" value={effectD} onChange={(e) => setEffectD(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" /></label>
            <label className="space-y-1"><span>Significance Level (α)</span><select value={alpha} onChange={(e) => setAlpha(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono"><option value="0.01">0.01</option><option value="0.05">0.05</option><option value="0.10">0.10</option></select></label>
            <label className="space-y-1"><span>Statistical Power (1−β)</span><select value={power} onChange={(e) => setPower(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono"><option value="0.7">0.70</option><option value="0.8">0.80</option><option value="0.9">0.90</option></select></label>
          </div>
          <div className="p-4 rounded-xl glass-subtle text-sm font-mono">
            Estimated minimum per group: <strong className="text-cyan-600 dark:text-cyan-400">{sampleN}</strong> (Total N ≈ {sampleN * 2})
          </div>
        </section>
      )}
    </div>
  );
};
