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
    <rect width="512" height="512" rx="96" fill="#091819" />
    <g
      stroke="#E4E2D8"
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
      <path d="M138 256 L156 238 L174 256 L156 274 Z" fill="#091819" />
      <path d="M338 256 L356 238 L374 256 L356 274 Z" fill="#091819" />
    </g>
    <path
      d="M300 172 L256 126 L194 184 C174 206 178 238 214 252 L298 284 C334 298 338 330 318 352 L256 386 L212 340"
      stroke="#091819"
      strokeWidth="34"
      strokeLinecap="butt"
      strokeLinejoin="round"
      fill="none"
    />
    <path
      d="M300 172 L256 126 L194 184 C174 206 178 238 214 252 L298 284 C334 298 338 330 318 352 L256 386 L212 340"
      stroke="#D8A842"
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
  size?: 'sm' | 'md' | 'lg';
}

export const SakinahWordmark: React.FC<SakinahWordmarkProps> = ({
  showArabic = true,
  showSubtext = true,
  size = 'md',
}) => {
  const iconSize = size === 'lg' ? 56 : size === 'sm' ? 32 : 40;
  return (
    <div className="flex items-center gap-3">
      <SakinahMark size={iconSize} className="shrink-0 shadow-sm ring-1 ring-[#E4E2D8]/15 rounded-xl" />
      <div className="flex flex-col leading-none">
        {showArabic && (
          <span
            dir="rtl"
            lang="ar"
            className={`font-arabic font-semibold tracking-normal text-[#D8A842] ${
              size === 'lg' ? 'text-xl mb-1' : size === 'sm' ? 'text-xs mb-0.5' : 'text-sm mb-0.5'
            }`}
          >
            سَكِينَة
          </span>
        )}
        <span
          className={`font-bold tracking-tight text-[#091819] dark:text-[#ECEAE2] ${
            size === 'lg' ? 'text-xl' : size === 'sm' ? 'text-sm' : 'text-base'
          }`}
        >
          SAKINAH <span className="font-medium text-[#526568] dark:text-[#9EB0B3]">OPS</span>
        </span>
        {showSubtext && (
          <span className="text-[11px] text-[#64787B] dark:text-[#8BA0A3] mt-0.5">
            Sakinah Systems
          </span>
        )}
      </div>
    </div>
  );
};
