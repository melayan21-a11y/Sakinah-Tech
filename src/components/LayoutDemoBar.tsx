import React from 'react';
import {Check, Columns2, X} from 'lucide-react';
import {useOps} from '../context/OpsContext';
import {DESIGN_LAYOUTS, type DesignLayoutMode} from '../types/ops';

const LayoutWireframe: React.FC<{mode: DesignLayoutMode; active: boolean}> = ({mode, active}) => {
  const stroke = active ? 'var(--app-accent)' : 'currentColor';
  if (mode === 'editorial') {
    return (
      <svg viewBox="0 0 40 26" className="w-9 h-6 shrink-0" fill="none" aria-hidden="true">
        <line x1="2" y1="5" x2="18" y2="5" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        <line x1="2" y1="10" x2="38" y2="10" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" />
        <line x1="2" y1="15" x2="34" y2="15" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="2" y1="20" x2="28" y2="20" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (mode === 'workbench') {
    return (
      <svg viewBox="0 0 40 26" className="w-9 h-6 shrink-0" fill="none" aria-hidden="true">
        <rect x="2" y="3" width="13" height="20" rx="1.5" stroke={stroke} strokeWidth="1.4" />
        <line x1="5" y1="8" x2="12" y2="8" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
        <line x1="5" y1="13" x2="11" y2="13" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="19" y1="6" x2="37" y2="6" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="19" y1="12" x2="35" y2="12" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="19" y1="17" x2="31" y2="17" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (mode === 'swiss') {
    return (
      <svg viewBox="0 0 40 26" className="w-9 h-6 shrink-0" fill="none" aria-hidden="true">
        <rect x="2" y="3" width="10" height="7" rx="1.5" stroke={stroke} strokeWidth="1.4" />
        <rect x="15" y="3" width="10" height="7" rx="1.5" stroke={stroke} strokeWidth="1.4" />
        <rect x="28" y="3" width="10" height="7" rx="1.5" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
        <line x1="2" y1="14" x2="38" y2="14" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" />
        <line x1="2" y1="19" x2="10" y2="19" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="15" y1="19" x2="36" y2="19" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 26" className="w-9 h-6 shrink-0" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="16" height="9" rx="2" stroke={stroke} strokeWidth="1.3" />
      <rect x="22" y="3" width="16" height="9" rx="2" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.3" />
      <rect x="2" y="15" width="16" height="9" rx="2" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.3" />
      <rect x="22" y="15" width="16" height="9" rx="2" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.3" />
    </svg>
  );
};

export const LayoutDemoBar: React.FC = () => {
  const {designLayout, setDesignLayout, showLayoutCompare, setShowLayoutCompare} = useOps();

  if (!showLayoutCompare) return null;

  const activeOption = DESIGN_LAYOUTS.find((l) => l.id === designLayout) || DESIGN_LAYOUTS[0];

  return (
    <section
      aria-label="Design layout comparison"
      className="mb-5 pb-4 border-b border-app-border"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Columns2 className="w-4 h-4 text-app-accent-text shrink-0" />
          <p className="text-xs sm:text-[13px] font-semibold text-app-text truncate">
            Layout Comparison Demo
          </p>
          <span className="hidden sm:inline text-xs text-app-soft truncate">
            — {activeOption.description}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowLayoutCompare(false)}
          className="min-h-[32px] px-2.5 rounded-md text-xs font-semibold text-app-soft hover:text-app-text hover:bg-app-surface-2/60 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
        >
          <Check className="w-3.5 h-3.5 text-app-accent-text" />
          <span>Keep Choice</span>
          <X className="w-3 h-3 ml-0.5 opacity-70" />
        </button>
      </div>

      <div className="flex lg:grid lg:grid-cols-4 gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 lg:mx-0 lg:px-0 pb-0.5 lg:pb-0">
        {DESIGN_LAYOUTS.map((opt) => {
          const active = designLayout === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => setDesignLayout(opt.id)}
              className={`min-w-[205px] lg:min-w-0 text-left px-3 py-2.5 rounded-lg border transition-all flex items-center gap-2.5 shrink-0 ${
                active
                  ? 'border-app-accent bg-app-surface text-app-text shadow-sm'
                  : 'border-app-border/70 bg-transparent text-app-muted hover:border-app-soft/70 hover:bg-app-surface/40'
              }`}
            >
              <LayoutWireframe mode={opt.id} active={active} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold tracking-tight truncate flex items-center gap-1.5">
                  <span>{opt.name}</span>
                </p>
                <p className="text-[11px] text-app-soft truncate mt-0.5">{opt.tagline}</p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
