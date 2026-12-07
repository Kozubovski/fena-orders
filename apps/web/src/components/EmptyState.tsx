import type { ReactNode } from 'react';

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <svg viewBox="0 0 120 90" aria-hidden="true" focusable="false" className="empty-art">
        <g fill="#fff" stroke="currentColor" strokeWidth="3" strokeLinejoin="round">
          <path d="M22 26h12l10 36h44l8-26H40" fill="none" strokeLinecap="round" />
          <circle cx="50" cy="72" r="5" />
          <circle cx="82" cy="72" r="5" />
        </g>
      </svg>
      <h2>{title}</h2>
      {children}
    </div>
  );
}
