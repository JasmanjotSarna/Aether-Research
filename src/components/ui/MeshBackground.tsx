'use client';

import React, { useEffect, useState } from 'react';
import { prefersReducedMotion } from '@/config/animation';

/**
 * Ambient Liquid Glass mesh background with drifting blurred orbs.
 * In Light Mode: Bright pastel mesh on #F5F7FB with mix-blend-multiply.
 * In Dark Mode: Deep near-black (#0B0B12) with dimmer indigo/violet/teal/magenta at ~35% opacity.
 *
 * Performance Optimized:
 * - Detects weak devices (low CPU cores, low memory, small mobile viewport)
 * - Lightens blur radius and reduces orb count on mobile/low-power
 * - Pauses all ambient animations when tab is hidden or backgrounded
 */
export const MeshBackground: React.FC = () => {
  const [isLowPower, setIsLowPower] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);

  useEffect(() => {
    // Check if low power or mobile device
    const checkLowPower = () => {
      const isSmall = typeof window !== 'undefined' && window.innerWidth < 640;
      const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
      const lowCores = nav?.hardwareConcurrency ? nav.hardwareConcurrency <= 4 : false;
      const lowMem = nav?.deviceMemory ? nav.deviceMemory <= 4 : false;
      setIsLowPower(isSmall || lowCores || lowMem || prefersReducedMotion());
    };

    checkLowPower();

    const handleVisibility = () => {
      setIsTabHidden(document.visibilityState === 'hidden');
    };

    window.addEventListener('resize', checkLowPower, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('resize', checkLowPower);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // If tab is hidden or prefers reduced motion, pause animations
  const animStyle = isTabHidden
    ? { animationPlayState: 'paused' as const }
    : undefined;

  return (
    <div
      className="mesh-background-container pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[var(--bg-base)] transition-colors duration-250 select-none"
      aria-hidden="true"
    >
      {/* Orb 1 (Top Right: Sky Blue in light, Indigo/Blue in dark) */}
      <div
        className={`absolute -top-[10%] -right-[5%] rounded-full animate-drift-slow ${
          isLowPower
            ? 'h-[280px] w-[280px] blur-[50px] opacity-60'
            : 'h-[550px] w-[550px] blur-[125px]'
        }`}
        style={{
          background: 'var(--orb-1)',
          mixBlendMode: 'var(--mesh-mix-blend)' as React.CSSProperties['mixBlendMode'],
          ...animStyle,
        }}
      />

      {/* Orb 2 (Top Left / Center: Lilac in light, Violet in dark) */}
      <div
        className={`absolute top-[15%] -left-[10%] rounded-full animate-drift-reverse ${
          isLowPower
            ? 'h-[300px] w-[300px] blur-[55px] opacity-60'
            : 'h-[600px] w-[600px] blur-[130px]'
        }`}
        style={{
          background: 'var(--orb-2)',
          mixBlendMode: 'var(--mesh-mix-blend)' as React.CSSProperties['mixBlendMode'],
          animationDuration: '38s',
          ...animStyle,
        }}
      />

      {/* Render extra ambient layers only on standard / desktop devices */}
      {!isLowPower && (
        <>
          {/* Orb 3 (Bottom Right: Peach in light, Magenta in dark) */}
          <div
            className="absolute -bottom-[15%] right-[10%] h-[520px] w-[520px] rounded-full blur-[115px] animate-drift-slow"
            style={{
              background: 'var(--orb-3)',
              mixBlendMode: 'var(--mesh-mix-blend)' as React.CSSProperties['mixBlendMode'],
              animationDuration: '32s',
              ...animStyle,
            }}
          />

          {/* Orb 4 (Bottom Left: Mint in light, Teal in dark) */}
          <div
            className="absolute bottom-[5%] -left-[5%] h-[480px] w-[480px] rounded-full blur-[120px] animate-drift-reverse"
            style={{
              background: 'var(--orb-4)',
              mixBlendMode: 'var(--mesh-mix-blend)' as React.CSSProperties['mixBlendMode'],
              animationDuration: '28s',
              ...animStyle,
            }}
          />

          {/* Center Subtle Glow */}
          <div
            className="absolute top-[45%] left-[35%] h-[400px] w-[400px] rounded-full blur-[140px] animate-pulse-subtle"
            style={{
              background: 'var(--orb-5)',
              mixBlendMode: 'var(--mesh-mix-blend)' as React.CSSProperties['mixBlendMode'],
              ...animStyle,
            }}
          />
        </>
      )}
    </div>
  );
};
