'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion, useScroll, useSpring, AnimatePresence } from 'framer-motion';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { QuickThemeToggle, ThemeSegmentedControl } from '@/components/ui/ThemeToggle';
import { ArrowRight, Menu, X } from 'lucide-react';
import { SPRING_SMOOTH, SIGNATURE_EASE } from '@/config/animation';

export const Navbar: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 30,
    restDelta: 0.001,
  });

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 30);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close mobile menu on Esc key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    if (mobileMenuOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  const navLinks = [
    { href: '#features', label: 'Features' },
    { href: '#how-it-works', label: 'How it works' },
    { href: '#pipeline', label: 'Pipeline' },
    { href: '#use-cases', label: 'Use Cases' },
    { href: '#faq', label: 'FAQ' },
  ];

  return (
    <>
      <motion.header
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ ...SPRING_SMOOTH, delay: 0.2 }}
        className="sticky top-2 sm:top-4 z-40 w-full max-w-5xl mx-auto px-3 sm:px-4 transition-all duration-300"
      >
        <nav
          className={`relative flex items-center justify-between px-3 sm:px-5 rounded-full glass-thick border border-[var(--glass-border)] shadow-glass-thick lensing-edge transition-all duration-300 ${
            isScrolled ? 'py-2 sm:py-2.5 backdrop-blur-3xl shadow-xl' : 'py-2.5 sm:py-3.5 backdrop-blur-xl'
          }`}
          aria-label="Main Navigation"
        >
          {/* Scroll Progress Bar across Top Rim of Navbar */}
          <motion.div
            style={{ scaleX }}
            className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[var(--accent-primary)] via-[#5E5CE6] to-[#30D158] origin-left z-20 pointer-events-none opacity-90"
          />

          {/* Logo */}
          <div className="flex-shrink-0">
            <BrandLogo size="md" />
          </div>

          {/* Desktop Nav Links */}
          <div className="hidden md:flex items-center gap-7 text-xs font-semibold text-[var(--text-secondary)]">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="hover:text-[var(--text-primary)] hover:scale-105 transition-all duration-200"
              >
                {link.label}
              </a>
            ))}
          </div>

          {/* Right Controls: Desktop Quick Theme & CTA / Mobile Hamburger */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden xs:flex items-center">
              <QuickThemeToggle />
            </div>

            <Link
              href="/app"
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-gradient-to-r from-[#0A84FF] to-[#5E5CE6] text-white shadow-apple-btn hover:opacity-95 transition-all active:scale-95 glass-sheen"
            >
              <span>Open Aether</span>
              <ArrowRight size={13} />
            </Link>

            {/* Mobile Glass Menu Button (Minimum 44x44px Touch Target) */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden touch-target rounded-full p-2.5 text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 glass-thin border border-[var(--glass-border)] transition-colors"
              aria-label="Open menu"
              aria-expanded={mobileMenuOpen}
            >
              <Menu size={20} />
            </button>
          </div>
        </nav>
      </motion.header>

      {/* Full-Screen Glass Sheet on Mobile */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            key="mobile-nav-sheet"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.25, ease: SIGNATURE_EASE }}
            className="fixed inset-0 z-50 flex flex-col justify-between bg-[var(--bg-base)]/95 backdrop-blur-2xl px-6 pt-safe pb-safe md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation Menu"
          >
            {/* Sheet Header */}
            <div className="flex items-center justify-between py-4 border-b border-[var(--border-subtle)]">
              <BrandLogo size="md" />

              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="touch-target p-2.5 rounded-full text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 glass-thin border border-[var(--glass-border)]"
                aria-label="Close menu"
              >
                <X size={20} />
              </button>
            </div>

            {/* Nav Links Stack */}
            <div className="flex-1 flex flex-col justify-center gap-3 py-6">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-4 py-3 rounded-[16px] text-lg font-bold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/60 glass-thin border border-transparent hover:border-[var(--glass-border)] transition-all flex items-center justify-between"
                >
                  <span>{link.label}</span>
                  <ArrowRight size={16} className="text-[var(--text-tertiary)]" />
                </a>
              ))}
            </div>

            {/* Bottom Controls: Theme Toggle & Launch CTA */}
            <div className="space-y-4 pt-4 border-t border-[var(--border-subtle)] pb-4">
              <div className="flex items-center justify-between px-2">
                <span className="text-xs font-bold text-[var(--text-secondary)]">Appearance</span>
                <ThemeSegmentedControl />
              </div>

              <Link
                href="/app"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-full text-sm font-bold bg-gradient-to-r from-[#0A84FF] to-[#5E5CE6] text-white shadow-apple-btn transition-all active:scale-95 glass-sheen touch-target"
              >
                <span>Launch Workspace</span>
                <ArrowRight size={16} />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
