import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { generateShinyBundleFiles } from '../shared/shinyGenerator';
import type { StrategyConfig } from '../shared/types';
import { fmtCad } from '../lib/format';

interface RsConnectViewProps {
  config: StrategyConfig;
  onDownloadZip: () => void;
  downloading: boolean;
}

export function RsConnectView({
  config,
  onDownloadZip,
  downloading,
}: RsConnectViewProps) {
  const files = useMemo(() => generateShinyBundleFiles(config), [config]);
  const [activePath, setActivePath] = useState<string>('app.R');
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.path === activePath) ?? files[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Deployment Hero Strip */}
      <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            R Shiny Application Ready for RStudio Connect (Posit Connect)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Includes complete <code className="font-mono text-slate-900 dark:text-slate-100">app.R</code>, modular <code className="font-mono text-slate-900 dark:text-slate-100">R/</code> scripts, <code className="font-mono text-slate-900 dark:text-slate-100">manifest.json</code>, <code className="font-mono text-slate-900 dark:text-slate-100">deploy.R</code>, <code className="font-mono text-slate-900 dark:text-slate-100">.rscignore</code>, and <code className="font-mono text-slate-900 dark:text-slate-100">Dockerfile</code>—automatically seeded with your active watchlist ({config.tickers.length} TSX tickers), {fmtCad(config.capitalCad, 0)} CAD capital, {config.riskPerTradePct}% risk, and {config.atrStopMult}× ATR stop rules.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          disabled={downloading}
          className="px-4 py-2.5 text-sm font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
        >
          <Download className="w-4 h-4" />
          {downloading ? 'Preparing ZIP…' : 'Download Shiny Bundle (.zip)'}
        </button>
      </div>

      {/* 3 Deployment Paths */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Option 1 · Direct Publish</div>
          <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            rsconnect::deployApp()
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Set <code className="font-mono">CONNECT_SERVER</code> and <code className="font-mono">CONNECT_API_KEY</code> in <code className="font-mono">~/.Renviron</code>, unzip the bundle, and run <code className="font-mono">source(&quot;deploy.R&quot;)</code> from RStudio.
          </p>
        </div>

        <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Option 2 · Git-Backed</div>
          <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Import via manifest.json
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Push the extracted folder to GitHub or GitLab. Inside Posit Connect click <strong>Publish → Import from Git</strong> and select the branch containing <code className="font-mono">manifest.json</code>.
          </p>
        </div>

        <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Option 3 · Container</div>
          <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Rocker Shiny Docker Image
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Build and run anywhere with <code className="font-mono">docker build -t mapledesk-tsx .</code> and expose port <code className="font-mono">3838</code> for isolated institutional hosting.
          </p>
        </div>
      </div>

      {/* File Browser & Syntax Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        {/* Sidebar file list */}
        <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Bundle Files ({files.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {files.map((f) => {
              const isActive = f.path === activeFile.path;
              return (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => {
                    setActivePath(f.path);
                    setCopied(false);
                  }}
                  className={`w-full text-left px-4 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-75" />
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-medium truncate">{f.path}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {f.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Code Content Pane */}
        <div className="lg:col-span-9 flex flex-col min-w-0">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeFile.path}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline truncate">
                · {activeFile.description}
              </span>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy File'}
            </button>
          </div>

          <pre className="p-4 text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50/70 dark:bg-[#0B1016] overflow-x-auto max-h-[540px] overflow-y-auto">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
