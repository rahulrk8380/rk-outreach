import React from 'react';

export default function BrandLogo({
  size = 'md',
  darkText = false,
  showTagline = false,
  compact = false,
}) {
  const dims =
    size === 'lg'
      ? 'w-12 h-12 rounded-2xl'
      : size === 'sm'
        ? 'w-8 h-8 rounded-lg'
        : 'w-10 h-10 rounded-xl';

  const titleClass =
    size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <div
        className={`${dims} relative shrink-0 flex items-center justify-center bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 shadow-lg shadow-indigo-600/25 ring-1 ring-white/20`}
      >
        <svg
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={size === 'lg' ? 'w-7 h-7' : size === 'sm' ? 'w-4.5 h-4.5' : 'w-5.5 h-5.5'}
          aria-hidden="true"
        >
          <path
            d="M7 26V10H14.2C17.4 10 19.3 11.7 19.3 14.4C19.3 16.5 18 18 15.9 18.6L19.8 26H16.1L12.6 19.1H10.3V26H7ZM10.3 16.3H13.8C15.2 16.3 16 15.6 16 14.5C16 13.4 15.2 12.8 13.8 12.8H10.3V16.3Z"
            fill="white"
          />
          <path
            d="M21.2 10H24.4V16.6L29.6 10H33.5L27.7 17.3L33.8 26H29.8L25.4 19.6L24.4 20.8V26H21.2V10Z"
            fill="url(#rk-accent)"
          />
          <defs>
            <linearGradient id="rk-accent" x1="21" y1="10" x2="34" y2="26" gradientUnits="userSpaceOnUse">
              <stop stopColor="#E0E7FF" />
              <stop offset="1" stopColor="#A5F3FC" />
            </linearGradient>
          </defs>
        </svg>
      </div>
      {!compact && (
        <div className="leading-none">
          <div className={`flex items-baseline gap-1.5 font-extrabold tracking-tight ${titleClass}`}>
            <span className={darkText ? 'text-white' : 'text-slate-900 dark:text-white'}>RK</span>
            <span className="bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 dark:from-blue-400 dark:via-indigo-400 dark:to-violet-400 bg-clip-text text-transparent font-bold tracking-wider text-[0.78em] uppercase">
              OUTREACH
            </span>
          </div>
          {showTagline ? (
            <p
              className={`text-[11px] font-medium mt-1 ${
                darkText ? 'text-indigo-200/90' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Smarter Connections. Better Opportunities.
            </p>
          ) : (
            <p
              className={`text-[11px] font-medium mt-0.5 ${
                darkText ? 'text-indigo-300/90' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              AI-Powered Outreach
            </p>
          )}
        </div>
      )}
    </div>
  );
}
