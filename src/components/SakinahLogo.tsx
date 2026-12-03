import React from 'react';

interface SakinahMarkProps {
  size?: number;
  className?: string;
}

export const SakinahMark: React.FC<SakinahMarkProps> = ({size = 36, className = ''}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 512 512"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="512" height="512" rx="96" fill="var(--app-surface, #091819)" />
    <g
      stroke="var(--app-text, #E4E2D8)"
      strokeOpacity="0.82"
      strokeWidth="18"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <path d="M256 54 C308 118 358 172 458 256 C358 340 308 394 256 458 C204 394 154 340 54 256 C154 172 204 118 256 54 Z" />
      <path d="M114 114 C194 124 268 124 398 114 C388 194 388 268 398 398 C318 388 244 388 114 398 C124 318 124 244 114 114 Z" />
      <path d="M256 122 L390 256 L256 390 L122 256 Z" />
      <path d="M162 162 L350 162 L350 350 L162 350 Z" />
      <path d="M240 168 L256 184 L272 168" />
      <path d="M240 344 L256 328 L272 344" />
      <path d="M138 256 L156 238 L174 256 L156 274 Z" fill="var(--app-surface, #091819)" />
      <path d="M338 256 L356 238 L374 256 L356 274 Z" fill="var(--app-surface, #091819)" />
    </g>
    <path
      d="M300 172 L256 126 L194 184 C174 206 178 238 214 252 L298 284 C334 298 338 330 318 352 L256 386 L212 340"
      stroke="var(--app-surface, #091819)"
      strokeWidth="34"
      strokeLinecap="butt"
      strokeLinejoin="round"
      fill="none"
    />
    <path
      d="M300 172 L256 126 L194 184 C174 206 178 238 214 252 L298 284 C334 298 338 330 318 352 L256 386 L212 340"
      stroke="var(--app-accent, #D8A842)"
      strokeWidth="20"
      strokeLinecap="butt"
      strokeLinejoin="round"
      fill="none"
    />
  </svg>
);

interface SakinahWordmarkProps {
  showArabic?: boolean;
  showSubtext?: boolean;
  size?: 'sm' | 'md' | 'masthead' | 'lg';
}

export const SakinahWordmark: React.FC<SakinahWordmarkProps> = ({
  showArabic = true,
  showSubtext = true,
  size = 'md',
}) => {
  const iconSize = size === 'lg' ? 54 : size === 'masthead' ? 44 : size === 'sm' ? 32 : 38;
  return (
    <div className="flex items-center gap-3 shrink-0">
      <SakinahMark
        size={iconSize}
        className="shrink-0 shadow-sm ring-1 ring-app-border rounded-[10px]"
      />
      <div className="flex flex-col leading-none">
        {showArabic && (
          <span
            dir="rtl"
            lang="ar"
            className={`font-arabic font-semibold tracking-normal text-app-accent-text ${
              size === 'lg'
                ? 'text-lg mb-1'
                : size === 'masthead'
                  ? 'text-[14px] mb-0.5'
                  : size === 'sm'
                    ? 'text-[11px] mb-0.5'
                    : 'text-xs mb-0.5'
            }`}
          >
            سَكِينَة
          </span>
        )}
        <span
          className={`font-display font-bold tracking-[-0.025em] text-app-text whitespace-nowrap ${
            size === 'lg'
              ? 'text-xl'
              : size === 'masthead'
                ? 'text-[17px]'
                : size === 'sm'
                  ? 'text-sm'
                  : 'text-[15px]'
          }`}
        >
          SAKINAH <span className="font-medium text-app-soft tracking-normal">TECH</span>
        </span>
        {showSubtext && (
          <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-app-soft mt-1 whitespace-nowrap">
            Field Telemetry
          </span>
        )}
      </div>
    </div>
  );
};
