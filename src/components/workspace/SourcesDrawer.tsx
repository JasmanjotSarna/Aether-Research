'use client';

import React, { useRef, useState } from 'react';
import { Source } from '@/lib/contract';
import { X, ExternalLink, ShieldCheck, Globe, GraduationCap, BookOpen, FileText } from 'lucide-react';

interface SourcesDrawerProps {
  sources: Source[];
  isOpen: boolean;
  onClose: () => void;
  highlightedSourceId?: string | null;
}

export const SourcesDrawer: React.FC<SourcesDrawerProps> = ({
  sources,
  isOpen,
  onClose,
  highlightedSourceId,
}) => {
  const touchStartY = useRef<number | null>(null);
  const [sheetTranslateY, setSheetTranslateY] = useState(0);

  if (!isOpen) return null;

  const getSourceIcon = (kind?: string) => {
    switch (kind) {
      case 'academic':
        return <GraduationCap size={13} className="text-[#5E5CE6]" />;
      case 'encyclopedia':
        return <BookOpen size={13} className="text-[#32ADE6]" />;
      case 'docs':
        return <FileText size={13} className="text-[#30D158]" />;
      default:
        return <Globe size={13} className="text-[#0A84FF]" />;
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const deltaY = e.touches[0].clientY - touchStartY.current;
    if (deltaY > 0) {
      setSheetTranslateY(deltaY);
    }
  };

  const handleTouchEnd = () => {
    if (sheetTranslateY > 80) {
      onClose();
    }
    setSheetTranslateY(0);
    touchStartY.current = null;
  };

  return (
    <>
      {/* Mobile/Tablet Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs lg:hidden"
        onClick={onClose}
      />

      {/* Drawer: Right Side Panel on Desktop (lg:), Bottom Sheet on Mobile & Tablet */}
      <aside
        style={{
          transform: sheetTranslateY > 0 ? `translateY(${sheetTranslateY}px)` : undefined,
          transition: sheetTranslateY === 0 ? 'transform 0.25s ease-out' : 'none',
        }}
        className={`fixed z-50 glass-thick flex flex-col
          lg:top-0 lg:right-0 lg:h-screen lg:w-[380px] lg:border-l lg:border-[var(--glass-border)] lg:shadow-glass-thick lg:rounded-none
          bottom-0 inset-x-0 max-h-[85vh] rounded-t-[28px] border-t border-[var(--glass-border)] shadow-2xl pb-safe`}
        role="dialog"
        aria-label="Verified Sources Panel"
      >
        {/* Mobile/Tablet Drag to Dismiss Handle */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="lg:hidden w-full pt-3 pb-1 flex justify-center cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <div className="w-12 h-1.5 rounded-full bg-[var(--text-tertiary)]/50" />
        </div>

        {/* Drawer Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/40">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm tracking-tight text-[var(--text-primary)]">
              Verified Sources
            </span>
            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[var(--bg-surface)] text-[#0A84FF] border border-[var(--glass-border)]">
              {sources.length}
            </span>
          </div>

          <button
            onClick={onClose}
            className="touch-target p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            title="Close Sources Drawer"
            aria-label="Close sources panel"
          >
            <X size={18} />
          </button>
        </div>

        {/* Sources List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 overscroll-contain">
          {sources.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--text-secondary)]">
              No sources discovered yet. Sources will appear here live during research.
            </div>
          ) : (
            sources.map((src) => {
              const isHighlighted = highlightedSourceId === src.id;

              return (
                <div
                  key={src.id}
                  id={`source-card-${src.id}`}
                  className={`p-3.5 rounded-[16px] transition-all duration-200 border ${
                    isHighlighted
                      ? 'bg-[var(--bg-surface)] shadow-md border-[#0A84FF] ring-2 ring-[#0A84FF]/25 scale-[1.01]'
                      : 'bg-[var(--bg-surface)]/60 hover:bg-[var(--bg-surface)]/90 border-[var(--glass-border)] shadow-xs'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-primary)] min-w-0">
                      <span className="px-1.5 py-0.5 rounded-md bg-[#0A84FF]/10 text-[#0A84FF] shrink-0">
                        [{src.id}]
                      </span>
                      {getSourceIcon(src.kind)}
                      <span className="truncate max-w-[140px]">{src.domain}</span>
                    </span>

                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#30D158] bg-[#30D158]/10 px-2 py-0.5 rounded-full shrink-0">
                      <ShieldCheck size={12} />
                      <span>{src.credibility}%</span>
                    </span>
                  </div>

                  <h4 className="text-xs font-bold text-[var(--text-primary)] leading-snug mb-1.5 break-words">
                    {src.title}
                  </h4>

                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed mb-2 bg-[var(--code-bg)] p-2 rounded-[8px] border border-[var(--code-border)] break-words">
                    &ldquo;{src.snippet}&rdquo;
                  </p>

                  {src.credibilityReason && (
                    <div className="text-[10px] text-[var(--text-tertiary)] mb-2 italic break-words">
                      Audit: {src.credibilityReason}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)] text-[10px] flex-wrap gap-1">
                    <span className="text-[var(--text-tertiary)]">
                      {src.publishedAt ? `Published ${src.publishedAt}` : 'Verified Academic Source'}
                    </span>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#0A84FF] hover:underline"
                    >
                      <span>Read Original</span>
                      <ExternalLink size={10} />
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </>
  );
};
