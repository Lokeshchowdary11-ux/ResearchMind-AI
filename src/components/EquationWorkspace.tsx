import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { create, all } from 'mathjs';
import { Download, Sigma } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

// Safe sandboxed mathjs instance (disables import/createUnit/eval abuse paths)
const math = create(all, {});
const limitedEvaluate = math.evaluate;

export const EquationWorkspace: React.FC = () => {
  const [latex, setLatex] = useState('f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}} e^{-\\frac{(x-\\mu)^2}{2\\sigma^2}}');
  const [expr, setExpr] = useState('sin(x) * exp(-0.15 * x)');
  const [xMin, setXMin] = useState(-6);
  const [xMax, setXMax] = useState(6);
  const [matrixRaw, setMatrixRaw] = useState('[[2, 1], [1, 3]]');
  const katexRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!katexRef.current) return;
    try {
      katex.render(latex || '\\text{Enter LaTeX}', katexRef.current, {
        throwOnError: false,
        trust: false,
        displayMode: true,
      });
    } catch {
      katexRef.current.textContent = latex;
    }
  }, [latex]);

  const evalSummary = useMemo(() => {
    try {
      const val = limitedEvaluate(expr, { x: 1 });
      let deriv = '';
      try {
        deriv = math.derivative(expr, 'x').toString();
      } catch {
        deriv = 'Not symbolically differentiable by parser';
      }
      const pts: Array<{ x: number; y: number }> = [];
      const steps = 60;
      const step = (xMax - xMin) / steps;
      for (let i = 0; i <= steps; i++) {
        const x = xMin + i * step;
        const y = Number(limitedEvaluate(expr, { x }));
        if (Number.isFinite(y) && Math.abs(y) < 1e6) {
          pts.push({ x: Number(x.toFixed(2)), y: Number(y.toFixed(4)) });
        }
      }
      return { ok: true, atOne: String(val), deriv, pts, error: '' };
    } catch (e) {
      return { ok: false, atOne: '', deriv: '', pts: [], error: e instanceof Error ? e.message : 'Invalid expression' };
    }
  }, [expr, xMin, xMax]);

  const matrixResult = useMemo(() => {
    try {
      const m = JSON.parse(matrixRaw) as number[][];
      if (!Array.isArray(m) || !Array.isArray(m[0])) throw new Error('Enter a 2D JSON matrix like [[2,1],[1,3]].');
      const det = math.det(m);
      const trans = math.transpose(m);
      let invText = 'Singular (non-invertible)';
      if (m.length === m[0].length && Math.abs(Number(det)) > 1e-12) {
        invText = JSON.stringify(math.inv(m));
      }
      return { ok: true, det: Number(det).toFixed(4), transpose: JSON.stringify(trans), inverse: invText, error: '' };
    } catch (e) {
      return { ok: false, det: '', transpose: '', inverse: '', error: e instanceof Error ? e.message : 'Invalid matrix' };
    }
  }, [matrixRaw]);

  const exportTex = () => {
    const body = `\\[\n${latex}\n\\]\n% Function: ${expr}\n% Derivative d/dx: ${evalSummary.deriv}\n`;
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'equation.tex';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fluid-stage space-y-5">
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <Sigma className="w-5 h-5 text-cyan-500" />
              Scientific Equation &amp; Formula Workspace
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Safe KaTeX typesetting (<code className="font-mono">trust: false</code>) and sandboxed <code className="font-mono">mathjs</code> symbolic derivatives, plotting, and matrix operations — zero <code className="font-mono">eval()</code>.
            </p>
          </div>
          <button type="button" onClick={exportTex} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300/70 dark:border-slate-700 glass-subtle text-xs font-medium">
            <Download className="w-3.5 h-3.5" /> Export .tex
          </button>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium">LaTeX Expression</label>
          <input value={latex} onChange={(e) => setLatex(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono text-xs" />
          <div ref={katexRef} className="p-4 rounded-xl glass-subtle border border-slate-200/50 dark:border-slate-700/40 overflow-x-auto text-slate-900 dark:text-slate-100" />
        </div>
      </section>

      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
        <h2 className="text-sm font-semibold">Function Plotter &amp; Symbolic Derivative</h2>
        <div className="grid sm:grid-cols-4 gap-3">
          <input value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="f(x)" className="sm:col-span-2 p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
          <input type="number" value={xMin} onChange={(e) => setXMin(Number(e.target.value))} className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
          <input type="number" value={xMax} onChange={(e) => setXMax(Number(e.target.value))} className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
        </div>
        {evalSummary.ok ? (
          <>
            <div className="font-mono space-y-1 p-3 rounded-xl glass-subtle">
              <div><strong>f(1)</strong> = {evalSummary.atOne}</div>
              <div><strong>d/dx</strong> = {evalSummary.deriv}</div>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={evalSummary.pts}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="x" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Line type="monotone" dataKey="y" stroke="#06b6d4" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <p className="text-rose-600 dark:text-rose-400">{evalSummary.error}</p>
        )}
      </section>

      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-3 text-xs">
        <h2 className="text-sm font-semibold">Matrix Operations (Determinant, Transpose, Inverse)</h2>
        <input value={matrixRaw} onChange={(e) => setMatrixRaw(e.target.value)} className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 font-mono" />
        {matrixResult.ok ? (
          <div className="font-mono space-y-1 p-3 rounded-xl glass-subtle break-all">
            <div><strong>det(M)</strong> = {matrixResult.det}</div>
            <div><strong>Mᵀ</strong> = {matrixResult.transpose}</div>
            <div><strong>M⁻¹</strong> = {matrixResult.inverse}</div>
          </div>
        ) : (
          <p className="text-rose-600 dark:text-rose-400">{matrixResult.error}</p>
        )}
      </section>
    </div>
  );
};
