'use client';

import React, { useRef, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mode } from '@/lib/contract';
import { MODES } from '@/lib/constants';
import { ArrowUp, Square, Loader2, Clock, ChevronDown } from 'lucide-react';
import { SPRING_BOUNCY, SPRING_SMOOTH } from '@/config/animation';

interface ComposerProps {
  value: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  isStreaming?: boolean;
  isRunning?: boolean;
  isWaitingForAnswer?: boolean;
  statusHint?: string;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export const Composer: React.FC<ComposerProps> = ({
  value,
  onChange,
  onSubmit,
  onStop,
  isStreaming = false,
  isRunning = false,
  isWaitingForAnswer = false,
  statusHint,
  mode,
  onModeChange,
  disabled = false,
  placeholder = 'What would you like to investigate today?',
  className = '',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);

  // Auto-grow textarea up to 180px
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
    }
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (value.trim()) {
        onSubmit();
      }
    }
  };

  const isExecuting = isStreaming && isRunning;
  const hasInput = Boolean(value.trim());
  const currentModeObj = MODES.find((m) => m.id === mode) || MODES[1]!;

  return (
    <motion.div
      layout
      transition={SPRING_SMOOTH}
      className={`relative w-full rounded-[20px] sm:rounded-[24px] glass-thick border border-[var(--glass-border)] shadow-glass-thick transition-all duration-300 focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/40 focus-within:shadow-[0_0_24px_rgba(10,132,255,0.22)] ${className}`}
    >
      <div className="p-2.5 sm:p-4 flex flex-col gap-2">
        {/* Dynamic Status Pill (Thinking / Waiting for your answer) */}
        {(statusHint || isWaitingForAnswer || isExecuting) && (
          <div className="flex items-center gap-2 pb-0.5">
            {isWaitingForAnswer ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-[#FF9F0A]/10 text-[#FF9F0A] border border-[#FF9F0A]/20">
                <Clock size={11} />
                <span>Waiting for your answer</span>
              </span>
            ) : isExecuting ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-[#0A84FF]/10 text-[#0A84FF] border border-[#0A84FF]/20">
                <Loader2 size={11} className="animate-spin" />
                <span>{statusHint || 'Thinking...'}</span>
              </span>
            ) : statusHint ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                <span>{statusHint}</span>
              </span>
            ) : null}
          </div>
        )}

        {/* Textarea is ALWAYS interactive - 16px minimum font on mobile */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          rows={1}
          className="w-full bg-transparent resize-none border-0 outline-none ring-0 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 text-base sm:text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] leading-relaxed max-h-[140px] sm:max-h-[180px] overflow-y-auto appearance-none shadow-none"
        />

        {/* Bottom Toolbar: Mode Pill Selector & Action Buttons */}
        <div className="flex items-center justify-between pt-1.5 border-t border-[var(--border-subtle)] gap-2 flex-wrap">
          {/* Mode Selector Segmented Pills for Tablets/Desktop */}
          <div className="hidden xs:flex items-center gap-1 bg-[var(--code-bg)] p-0.5 sm:p-1 rounded-full border border-[var(--border-subtle)] relative">
            {MODES.map((m) => {
              const isSelected = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onModeChange(m.id as Mode)}
                  className={`relative z-10 px-2.5 sm:px-3 py-1 rounded-full text-xs font-semibold transition-colors duration-200 select-none touch-target ${
                    isSelected
                      ? 'text-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                  title={`${m.name}: ${m.description} (${m.duration})`}
                >
                  {isSelected && (
                    <motion.div
                      layoutId="active-composer-mode"
                      transition={{ ...SPRING_SMOOTH, duration: 0.25 }}
                      className="absolute inset-0 bg-[var(--bg-surface)] rounded-full border border-[var(--glass-border)] shadow-xs -z-10"
                    />
                  )}
                  <span>{m.name}</span>
                </button>
              );
            })}
          </div>

          {/* Collapsed Mode Dropdown for narrow phones (<360px) */}
          <div className="relative xs:hidden">
            <button
              type="button"
              onClick={() => setIsModeMenuOpen((prev) => !prev)}
              className="touch-target px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--bg-surface)] text-[var(--accent-primary)] border border-[var(--glass-border)] flex items-center gap-1 shadow-xs"
              aria-label="Select mode"
            >
              <span>{currentModeObj.name}</span>
              <ChevronDown size={12} />
            </button>

            {isModeMenuOpen && (
              <div className="absolute bottom-full left-0 mb-1 w-32 p-1 rounded-[14px] glass-thick border border-[var(--glass-border)] shadow-xl z-50 flex flex-col gap-1">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onModeChange(m.id as Mode);
                      setIsModeMenuOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-[8px] text-xs font-semibold ${
                      mode === m.id
                        ? 'bg-[var(--accent-primary)] text-white'
                        : 'text-[var(--text-primary)] hover:bg-white/10'
                    }`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Action Buttons: Stop button and/or Send button (Minimum 44x44px Touch Targets) */}
          <div className="flex items-center gap-2">
            {isExecuting && onStop && (
              <motion.button
                key="stop-btn"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.8, opacity: 0 }}
                transition={SPRING_BOUNCY}
                type="button"
                onClick={onStop}
                className="touch-target flex items-center justify-center rounded-full bg-[#FF453A] text-white shadow-md hover:opacity-90 active:scale-95"
                title="Stop current research run"
                aria-label="Stop generation"
              >
                <Square size={13} fill="currentColor" />
              </motion.button>
            )}

            <motion.button
              key="send-btn"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={SPRING_BOUNCY}
              type="button"
              onClick={onSubmit}
              disabled={!hasInput || disabled}
              className={`touch-target flex items-center justify-center rounded-full text-white shadow-apple-btn transition-all duration-200 active:scale-95 glass-sheen ${
                hasInput
                  ? 'bg-gradient-to-r from-[#0A84FF] to-[#5E5CE6] hover:opacity-95 cursor-pointer'
                  : 'bg-[var(--border-subtle)] opacity-40 cursor-not-allowed'
              }`}
              title={
                isExecuting
                  ? 'Send feedback & redirect research (Enter)'
                  : 'Send message / Submit inquiry (Enter)'
              }
              aria-label="Send message"
            >
              <ArrowUp size={18} strokeWidth={2.8} />
            </motion.button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};
