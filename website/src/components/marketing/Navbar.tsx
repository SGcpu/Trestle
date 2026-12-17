'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Sun, Moon, Github, ArrowRight, Menu, X } from 'lucide-react';
import { useSearchContext } from 'fumadocs-ui/contexts/search';
import { TrestleMark } from '../brand/TrestleMark';

export function Navbar() {
  const { setOpenSearch } = useSearchContext();
  const [isDark, setIsDark] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains('dark'));
  }, []);

  function toggleTheme() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('theme', next ? 'dark' : 'light');
  }

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[var(--trestle-border)] bg-[var(--trestle-bg)]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-4 sm:px-6">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2.5 group">
          <TrestleMark size={24} className="transition-transform duration-200 group-hover:scale-105" />
          <span className="font-display text-base font-bold tracking-tight text-[var(--trestle-text)]">
            trestle
          </span>
          <span className="hidden sm:inline-flex items-center rounded border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--trestle-text-secondary)]">
            v1.0
          </span>
        </Link>

        {/* Centered Nav */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--trestle-text-secondary)]">
          <Link href="/#features" className="hover:text-[var(--trestle-text)] transition-colors">
            Features
          </Link>
          <Link href="/#personas" className="hover:text-[var(--trestle-text)] transition-colors">
            Personas
          </Link>
          <Link href="/#cryptography" className="hover:text-[var(--trestle-text)] transition-colors">
            Cryptography
          </Link>
          <Link href="/docs" className="hover:text-[var(--trestle-text)] transition-colors">
            Docs
          </Link>
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setOpenSearch(true)}
            className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-2.5 py-1.5 text-xs text-[var(--trestle-text-secondary)] hover:border-[var(--trestle-border-strong)] hover:text-[var(--trestle-text)] transition-colors cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Search Docs</span>
            <kbd className="rounded border border-[var(--trestle-border)] bg-[var(--trestle-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--trestle-text-muted)]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-surface)] text-[var(--trestle-text-secondary)] hover:border-[var(--trestle-border-strong)] hover:text-[var(--trestle-text)] transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <a
            href="https://github.com/SGcpu/Trestle"
            target="_blank"
            rel="noreferrer"
            aria-label="Trestle on GitHub"
            className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-surface)] text-[var(--trestle-text-secondary)] hover:border-[var(--trestle-border-strong)] hover:text-[var(--trestle-text)] transition-colors"
          >
            <Github className="h-3.5 w-3.5" />
          </a>

          <Link
            href="/docs"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[var(--trestle-text)] px-3 py-1.5 text-xs font-semibold text-[var(--trestle-bg)] hover:opacity-90 transition-opacity"
          >
            Read Docs <ArrowRight className="h-3.5 w-3.5" />
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle mobile menu"
            className="inline-flex md:hidden h-8 w-8 items-center justify-center rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-surface)] text-[var(--trestle-text)] cursor-pointer"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[var(--trestle-border)] bg-[var(--trestle-bg)] px-4 py-3 space-y-2">
          <div className="flex flex-col gap-2 text-sm text-[var(--trestle-text-secondary)]">
            <Link href="/#features" onClick={() => setMobileOpen(false)} className="py-1">
              Features
            </Link>
            <Link href="/#personas" onClick={() => setMobileOpen(false)} className="py-1">
              Personas
            </Link>
            <Link href="/#cryptography" onClick={() => setMobileOpen(false)} className="py-1">
              Cryptography
            </Link>
            <Link href="/docs" onClick={() => setMobileOpen(false)} className="py-1 font-medium text-[var(--trestle-text)]">
              Documentation
            </Link>
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-[var(--trestle-border)]">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setOpenSearch(true);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-3 py-2 text-xs text-[var(--trestle-text-secondary)]"
            >
              <Search className="h-3.5 w-3.5" /> Search Docs
            </button>
            <Link
              href="/docs/quickstart"
              onClick={() => setMobileOpen(false)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--trestle-text)] px-3 py-2 text-xs font-semibold text-[var(--trestle-bg)]"
            >
              Quickstart <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
