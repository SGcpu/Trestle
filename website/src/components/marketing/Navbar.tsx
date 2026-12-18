'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Sun, Moon, Github, Star, ArrowRight, Menu, X } from 'lucide-react';
import { useSearchContext } from 'fumadocs-ui/contexts/search';
import { TrestleMark } from '../brand/TrestleMark';

const NAV_LINKS = [
  { label: 'Rails', href: '/#rails' },
  { label: 'Personas', href: '/#personas' },
  { label: 'Crypto', href: '/#cryptography' },
  { label: 'Docs', href: '/docs' },
];

const MOBILE_DOC_GUIDES = [
  { label: '60s Quickstart', href: '/docs/quickstart' },
  { label: 'Account Aggregator (ReBIT)', href: '/docs/rails/account-aggregator' },
  { label: 'UPI QR & AutoPay', href: '/docs/rails/upi-payments' },
  { label: 'Magic Test Inputs', href: '/docs/engineering/magic-inputs' },
];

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
    <header className="sticky top-0 z-50 w-full">
      {/* Desktop 3-Zone Floating Bar (>= 1024px) */}
      <div className="hidden lg:block">
        <div className="mx-auto flex h-[72px] max-w-[1240px] items-center justify-between px-6">
          {/* Left Zone: Brand */}
          <Link href="/" className="group flex items-center gap-3">
            <TrestleMark
              size={24}
              className="transition-transform duration-300 group-hover:scale-105"
            />
            <span className="h-5 w-px bg-white/20" aria-hidden="true" />
            <span className="font-display text-base font-bold tracking-tight text-white">
              trestle
            </span>
          </Link>

          {/* Center Zone: Floating Frosted Pill */}
          <nav
            aria-label="Primary"
            className="flex items-center gap-1 rounded-full border border-white/10 bg-[#0F0F12]/75 px-2 py-1.5 backdrop-blur-md shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
          >
            {NAV_LINKS.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="rounded-full px-4 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Right Zone: Search + GitHub + Read Docs */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setOpenSearch(true)}
              className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#0F0F12]/80 px-3 py-1.5 text-xs text-zinc-300 backdrop-blur-md transition-colors hover:border-white/25 hover:text-white cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-zinc-400" />
              <span>Search</span>
              <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                ⌘K
              </kbd>
            </button>

            <a
              href="https://github.com/SGcpu/Trestle"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/25 hover:text-emerald-200"
            >
              <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
              <span>Star on GitHub</span>
            </a>

            <Link
              href="/docs"
              className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition-colors hover:bg-emerald-400"
            >
              <span>Read Docs</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Mobile Slim 56px Frosted Top Bar (< 1024px) */}
      <div className="lg:hidden border-b border-white/10 bg-black/85 backdrop-blur-xl">
        <div className="flex h-[56px] items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <TrestleMark size={22} />
            <span className="h-4 w-px bg-white/20" aria-hidden="true" />
            <span className="font-display text-base font-bold tracking-tight text-white">
              trestle
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOpenSearch(true)}
              aria-label="Search documentation"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-zinc-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>

            <Link
              href="/docs"
              className="inline-flex h-9 items-center rounded-full bg-white px-3.5 text-xs font-semibold text-black"
            >
              Docs
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white cursor-pointer"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Clean Full-Width Frosted Dark Drawer */}
        {mobileOpen && (
          <div className="border-t border-white/10 bg-[#050507]/95 backdrop-blur-2xl px-4 pb-6 pt-3">
            <div className="space-y-1">
              <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                Explore
              </p>
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[48px] items-center justify-between rounded-xl px-3 text-sm font-medium text-zinc-200 hover:bg-white/[0.06] hover:text-white"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="h-4 w-4 text-zinc-500" />
                </Link>
              ))}
            </div>

            <div className="mt-4 border-t border-white/10 pt-4 space-y-1">
              <p className="px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                Top Docs Guides
              </p>
              {MOBILE_DOC_GUIDES.map((guide) => (
                <Link
                  key={guide.href}
                  href={guide.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[48px] items-center justify-between rounded-xl px-3 text-sm text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                >
                  <span>{guide.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-emerald-400" />
                </Link>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={toggleTheme}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3 text-xs font-medium text-zinc-200 cursor-pointer"
              >
                {isDark ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
                <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
              </button>

              <a
                href="https://github.com/SGcpu/Trestle"
                target="_blank"
                rel="noreferrer"
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-300"
              >
                <Star className="h-4 w-4 fill-amber-300 text-amber-300" />
                <span>Star on GitHub</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
