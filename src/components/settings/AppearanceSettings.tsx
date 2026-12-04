import React, { useState } from 'react';
import { 
  Sun, 
  Moon, 
  Laptop, 
  Check, 
  RotateCcw, 
  Sparkles, 
  TrendingUp, 
  Plus, 
  Download,
  Sliders,
  Layers,
  Palette
} from 'lucide-react';
import { 
  useTheme, 
  ThemeMode, 
  ContrastMode, 
  AccentColor, 
  InterfaceDensity 
} from '@/components/ThemeProvider';

export const ACCENT_OPTIONS: { id: AccentColor; name: string; hex: string; bgClass: string; textClass: string; ringClass: string }[] = [
  { id: 'blue', name: 'Blue', hex: '#2563eb', bgClass: 'bg-blue-600', textClass: 'text-blue-600', ringClass: 'ring-blue-500' },
  { id: 'green', name: 'Green', hex: '#16a34a', bgClass: 'bg-green-600', textClass: 'text-green-600', ringClass: 'ring-green-500' },
  { id: 'purple', name: 'Purple', hex: '#9333ea', bgClass: 'bg-purple-600', textClass: 'text-purple-600', ringClass: 'ring-purple-500' },
  { id: 'orange', name: 'Orange', hex: '#ea580c', bgClass: 'bg-orange-600', textClass: 'text-orange-600', ringClass: 'ring-orange-500' },
  { id: 'red', name: 'Red', hex: '#dc2626', bgClass: 'bg-red-600', textClass: 'text-red-600', ringClass: 'ring-red-500' },
  { id: 'pink', name: 'Pink', hex: '#db2777', bgClass: 'bg-pink-600', textClass: 'text-pink-600', ringClass: 'ring-pink-500' },
  { id: 'teal', name: 'Teal', hex: '#0d9488', bgClass: 'bg-teal-600', textClass: 'text-teal-600', ringClass: 'ring-teal-500' },
];

const CONTRAST_OPTIONS: { id: ContrastMode; label: string; desc: string }[] = [
  { id: 'system', label: 'System', desc: 'Adapts to your operating system accessibility contrast setting.' },
  { id: 'medium', label: 'Medium', desc: 'Standard balanced borders, soft dividers, and balanced contrast.' },
  { id: 'increased', label: 'Increased', desc: 'Bolder borders, deeper dividers, and high legibility for bright environments.' },
];

const DENSITY_OPTIONS: { id: InterfaceDensity; label: string; desc: string; iconScale: string }[] = [
  { id: 'comfortable', label: 'Comfortable', desc: 'Relaxed spacing, larger tap targets, and spacious cards.', iconScale: 'gap-3 p-4' },
  { id: 'compact', label: 'Compact', desc: 'Higher information density, reduced padding, and compact rows for multi-market monitoring.', iconScale: 'gap-1.5 p-2.5' },
];

export const AppearanceSettings: React.FC = () => {
  const { 
    theme, 
    resolvedTheme, 
    contrast, 
    accent, 
    density, 
    setTheme, 
    setContrast, 
    setAccent, 
    setDensity, 
    resetAppearance 
  } = useTheme();

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleReset = () => {
    resetAppearance();
    showToast('Appearance restored to default (System theme, Blue accent, Comfortable density)');
  };

  const activeAccentObj = ACCENT_OPTIONS.find(a => a.id === accent) || ACCENT_OPTIONS[0];

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Header */}
      <div className="border-b border-slate-200/80 dark:border-white/[0.08] pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Palette className="w-5 h-5 text-[var(--accent)]" />
            Appearance & Interface
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Customize theme modes, contrast, accent accents, and viewport density inspired by modern minimalism.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="self-start sm:self-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] border border-slate-200/70 dark:border-white/[0.08] rounded-xl transition-all cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset to Defaults</span>
        </button>
      </div>

      {toastMessage && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 rounded-xl text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 1. THEME MODE CARDS */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span>Color Theme</span>
            <span className="text-xs font-normal text-slate-400 dark:text-slate-500">
              Active: <strong className="capitalize text-slate-700 dark:text-slate-300">{theme}</strong> (Resolved: {resolvedTheme})
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Light Theme Card */}
          <button
            type="button"
            onClick={() => {
              setTheme('light');
              showToast('Light theme applied');
            }}
            className={`group text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer relative ${
              theme === 'light'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                : 'border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.15] bg-white dark:bg-slate-900/50'
            }`}
          >
            {theme === 'light' && (
              <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center shadow-xs">
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
            )}

            {/* Miniature Light UI Mockup (#F5F7FA canvas + #FFFFFF cards) */}
            <div className="h-28 rounded-xl border border-[#D8DEE8] bg-[#F5F7FA] p-2 flex gap-2 overflow-hidden shadow-xs">
              {/* Mini sidebar */}
              <div className="w-12 bg-[#FFFFFF] rounded-lg border border-[#D8DEE8] p-1.5 flex flex-col gap-1 shrink-0">
                <div className="w-4 h-4 rounded-md bg-[var(--accent)]" />
                <div className="w-full h-1.5 rounded-full bg-[#E2E8F0] mt-1" />
                <div className="w-full h-1.5 rounded-full bg-[#E2E8F0]" />
                <div className="w-3/4 h-1.5 rounded-full bg-[#E2E8F0]" />
              </div>

              {/* Mini content */}
              <div className="flex-1 flex flex-col gap-1.5">
                <div className="h-4 bg-[#FFFFFF] rounded-md border border-[#D8DEE8] flex items-center px-1.5 justify-between">
                  <div className="w-10 h-1.5 rounded bg-[#CBD5E1]" />
                  <div className="w-3 h-3 rounded-full bg-emerald-500" />
                </div>
                <div className="flex-1 bg-[#FFFFFF] rounded-md border border-[#D8DEE8] p-1.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-[8px] font-bold text-[#172033]">$48,250</span>
                    <span className="text-[7px] text-emerald-600 font-semibold">+14.2%</span>
                  </div>
                  <div className="w-full h-1.5 rounded bg-[var(--accent)]" />
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <Sun className="w-4 h-4 text-amber-500" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">Light</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Clean white and soft neutral surfaces.</p>
              </div>
            </div>
          </button>

          {/* Dark Theme Card (Deep charcoal #212121) */}
          <button
            type="button"
            onClick={() => {
              setTheme('dark');
              showToast('Dark theme applied');
            }}
            className={`group text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer relative ${
              theme === 'dark'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                : 'border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.15] bg-white dark:bg-slate-900/50'
            }`}
          >
            {theme === 'dark' && (
              <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center shadow-xs">
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
            )}

            {/* Miniature ChatGPT Dark UI Mockup (Charcoal #212121, surfaces #2b2b2b, #333333) */}
            <div className="h-28 rounded-xl border border-[#414141] bg-[#212121] p-2 flex gap-2 overflow-hidden shadow-xs">
              {/* Mini sidebar */}
              <div className="w-12 bg-[#2b2b2b] rounded-lg border border-[#414141] p-1.5 flex flex-col gap-1 shrink-0">
                <div className="w-4 h-4 rounded-md bg-[var(--accent)]" />
                <div className="w-full h-1.5 rounded-full bg-[#414141] mt-1" />
                <div className="w-full h-1.5 rounded-full bg-[#414141]" />
                <div className="w-3/4 h-1.5 rounded-full bg-[#414141]" />
              </div>

              {/* Mini content */}
              <div className="flex-1 flex flex-col gap-1.5">
                <div className="h-4 bg-[#2b2b2b] rounded-md border border-[#414141] flex items-center px-1.5 justify-between">
                  <div className="w-10 h-1.5 rounded bg-[#666666]" />
                  <div className="w-3 h-3 rounded-full bg-emerald-400" />
                </div>
                <div className="flex-1 bg-[#333333] rounded-md border border-[#414141] p-1.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-[8px] font-bold text-[#f5f5f5]">$48,250</span>
                    <span className="text-[7px] text-emerald-400 font-semibold">+14.2%</span>
                  </div>
                  <div className="w-full h-1.5 rounded bg-[var(--accent)]" />
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <Moon className="w-4 h-4 text-[var(--accent)]" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">Dark</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Deep charcoal and subdued surfaces.</p>
              </div>
            </div>
          </button>

          {/* System Theme Card */}
          <button
            type="button"
            onClick={() => {
              setTheme('system');
              showToast('System theme enabled (adapting to OS preference)');
            }}
            className={`group text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer relative ${
              theme === 'system'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm'
                : 'border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.15] bg-white dark:bg-slate-900/50'
            }`}
          >
            {theme === 'system' && (
              <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center shadow-xs">
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
            )}

            {/* Split Half-Light Half-Dark Mockup */}
            <div className="h-28 rounded-xl border border-slate-300 dark:border-white/[0.15] overflow-hidden flex relative shadow-xs">
              {/* Left half - Light */}
              <div className="w-1/2 bg-[#ffffff] p-2 border-r border-slate-300 flex flex-col justify-between">
                <div className="w-4 h-4 rounded-md bg-[var(--accent)]" />
                <div className="space-y-1">
                  <div className="w-full h-1.5 rounded bg-[#e5e7eb]" />
                  <div className="w-3/4 h-1.5 rounded bg-emerald-500" />
                </div>
              </div>

              {/* Right half - Dark */}
              <div className="w-1/2 bg-[#212121] p-2 flex flex-col justify-between">
                <div className="w-4 h-4 rounded-md bg-[var(--accent)] self-end" />
                <div className="space-y-1">
                  <div className="w-full h-1.5 rounded bg-[#414141]" />
                  <div className="w-3/4 h-1.5 rounded bg-emerald-400" />
                </div>
              </div>

              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <span className="px-1.5 py-0.5 rounded-md bg-slate-900/80 text-white text-[9px] font-mono backdrop-blur-xs">
                  Auto OS
                </span>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <Laptop className="w-4 h-4 text-[var(--accent)]" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">System</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Syncs automatically with device settings.</p>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* 2. ACCENT COLOR SELECTOR */}
      <div className="space-y-3 pt-2">
        <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <span>Accent Color</span>
          <span className="text-xs font-normal text-slate-400 dark:text-slate-500">
            Selected: <strong className="capitalize text-slate-700 dark:text-slate-300">{activeAccentObj.name}</strong>
          </span>
        </label>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {ACCENT_OPTIONS.map((item) => {
            const isSelected = accent === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setAccent(item.id);
                  showToast(`${item.name} accent selected`);
                }}
                className={`p-3 rounded-2xl border-2 text-left transition-all cursor-pointer flex flex-col gap-2 ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-xs'
                    : 'border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.15] bg-white dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div 
                    className={`w-7 h-7 rounded-xl ${item.bgClass} flex items-center justify-center text-white shadow-xs`}
                  >
                    {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">{item.hex}</span>
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{item.name}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. CONTRAST PREFERENCE */}
      <div className="space-y-3 pt-2">
        <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[var(--accent)]" />
          <span>Contrast Adjustment</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {CONTRAST_OPTIONS.map((item) => {
            const isSelected = contrast === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setContrast(item.id);
                  showToast(`Contrast set to ${item.label}`);
                }}
                className={`p-3.5 rounded-2xl border-2 text-left transition-all cursor-pointer relative ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-xs'
                    : 'border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.15] bg-white dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{item.label}</span>
                  {isSelected && (
                    <span className="w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{item.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. INTERFACE DENSITY */}
      <div className="space-y-3 pt-2">
        <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Layers className="w-4 h-4 text-[var(--accent)]" />
          <span>Interface Density</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {DENSITY_OPTIONS.map((item) => {
            const isSelected = density === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setDensity(item.id);
                  showToast(`Interface density set to ${item.label}`);
                }}
                className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer relative ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-xs'
                    : 'border-slate-200/80 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.15] bg-white dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${isSelected ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-slate-400'}`}>
                      {isSelected && <span className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </div>
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{item.label}</span>
                  </div>
                  {isSelected && (
                    <span className="text-[10px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] px-2 py-0.5 rounded-full border border-[var(--accent-border)]">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">{item.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. LIVE INTERACTIVE PREVIEW CARD */}
      <div className="space-y-3 pt-4 border-t border-slate-200/80 dark:border-white/[0.08]">
        <div className="flex items-center justify-between">
          <label className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span>Live Interactive Preview</span>
          </label>
          <span className="text-xs text-slate-400 font-mono">Real-time simulation</span>
        </div>

        <div className={`rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#2b2b2b] shadow-md transition-all ${density === 'compact' ? 'p-4' : 'p-6'}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/60 dark:border-white/[0.08]">
            <div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-400 font-mono">
                Trading Account P&L
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                  $48,250.00
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/50 tabular-nums">
                  <TrendingUp className="w-3 h-3" />
                  +14.2% (+$6,120.00)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold shadow-xs cursor-pointer transition-all bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Trade</span>
              </button>
              <button
                type="button"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-[#333333] hover:bg-slate-200 dark:hover:bg-[#414141] border border-slate-200/80 dark:border-[#414141] transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
            </div>
          </div>

          {/* Sample Trade Row with Tabular Numbers */}
          <div className="mt-4 pt-1">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#212121] border border-slate-200/60 dark:border-[#414141]">
              <div className="flex items-center gap-3">
                <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold font-mono border border-[var(--accent-border)]">
                  EUR/USD
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  London Breakout Long
                </span>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.2 rounded">
                  +2.8R • WIN
                </span>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <span>Entry: <strong className="text-slate-900 dark:text-slate-100">1.08520</strong></span>
                <span>Exit: <strong className="text-slate-900 dark:text-slate-100">1.09240</strong></span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">+$1,440.00</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
