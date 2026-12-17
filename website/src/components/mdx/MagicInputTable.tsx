'use client';

import React, { useState, useMemo } from 'react';
import { Search } from 'lucide-react';

interface MagicInputRow {
  category: 'PAN' | 'Bank' | 'UPI' | 'BBPS' | 'Auth / OTP';
  input: string;
  endpoint: string;
  outcome: string;
}

const MAGIC_ROWS: MagicInputRow[] = [
  { category: 'PAN', input: '...0000[A-Z] (e.g. ABCDE0000F)', endpoint: 'POST /api/v2/verify/pan', outcome: 'INVALID_OR_DEACTIVATED' },
  { category: 'PAN', input: 'ABCDE9999F', endpoint: 'POST /api/v2/verify/pan', outcome: 'VALID · "VIKRAMADITYA SHARMA" (low nameMatchScore)' },
  { category: 'Bank', input: 'Account ending 0000', endpoint: 'POST /api/v2/verify/bank-account', outcome: 'ACCOUNT_CLOSED' },
  { category: 'Bank', input: 'Account ending 9999', endpoint: 'POST /api/v2/verify/bank-account', outcome: '504 BENE_BANK_TIMEOUT' },
  { category: 'Bank', input: 'Reverse Penny Drop', endpoint: 'POST /api/v2/verify/reverse-penny-drop', outcome: '₹1.00 VERIFIED → auto REFUNDED after 1.5s' },
  { category: 'UPI', input: 'invalid@* (e.g. invalid@openupi)', endpoint: 'POST /api/v2/verify/vpa', outcome: 'INVALID_VPA' },
  { category: 'UPI', input: 'merchant@openupi', endpoint: 'POST /api/v2/verify/vpa', outcome: 'VALID (isMerchant: true)' },
  { category: 'UPI', input: 'MockPay Failure Codes', endpoint: 'POST /api/v2/sim/upi/pay', outcome: 'U30 (Debit Fail) · ZM (Wrong PIN) · BT (Timeout) · Z6 · TPV_ERROR' },
  { category: 'BBPS', input: 'Consumer ending 000', endpoint: 'POST /api/v2/bbps/bills/fetch', outcome: '404 NO_OUTSTANDING_BILL' },
  { category: 'BBPS', input: 'Consumer ending 999', endpoint: 'POST /api/v2/bbps/bills/fetch', outcome: '503 BILLER_UNAVAILABLE' },
  { category: 'BBPS', input: 'Consumer ending 888', endpoint: 'POST /api/v2/bbps/bills/pay', outcome: '422 BBPS_PAYMENT_FAILED' },
  { category: 'Auth / OTP', input: '123456', endpoint: '/consent/:id · /sim/digilocker/:id · /sim/esign/:id', outcome: 'Valid Sandbox OTP across all hosted flows' },
];

const CATEGORIES = ['All', 'PAN', 'Bank', 'UPI', 'BBPS', 'Auth / OTP'] as const;

export function MagicInputTable() {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<string>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MAGIC_ROWS.filter((row) => {
      if (cat !== 'All' && row.category !== cat) return false;
      if (!q) return true;
      return (
        row.input.toLowerCase().includes(q) ||
        row.endpoint.toLowerCase().includes(q) ||
        row.outcome.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q)
      );
    });
  }, [query, cat]);

  return (
    <div className="my-5 rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-surface)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--trestle-border)] p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--trestle-text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter magic inputs (e.g. U30, 9999, ABCDE9999F)..."
            className="w-full rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-bg)] py-1.5 pl-8 pr-3 font-mono text-xs text-[var(--trestle-text)] focus:outline-none focus:border-emerald-500"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`rounded-md px-2 py-1 font-mono text-[11px] cursor-pointer transition-colors ${
                cat === c
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'text-[var(--trestle-text-secondary)] hover:text-[var(--trestle-text)]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--trestle-border)] bg-[var(--trestle-elevated)]/40 font-mono text-[11px] text-[var(--trestle-text-muted)]">
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Magic Input</th>
              <th className="px-3 py-2">Endpoint / Surface</th>
              <th className="px-3 py-2">Deterministic Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--trestle-border)]">
            {filtered.map((row, idx) => (
              <tr key={idx}>
                <td className="px-3 py-2.5 font-mono text-[11px] text-emerald-400">{row.category}</td>
                <td className="px-3 py-2.5 font-mono text-[var(--trestle-text)]">{row.input}</td>
                <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--trestle-text-secondary)]">{row.endpoint}</td>
                <td className="px-3 py-2.5 text-[var(--trestle-text-secondary)]">{row.outcome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
