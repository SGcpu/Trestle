export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GeneratedTxnSpec {
  txnTimestamp: Date;
  type: 'CREDIT' | 'DEBIT';
  mode: 'UPI' | 'NEFT' | 'IMPS' | 'ATM' | 'CARD' | 'ACH' | 'INTEREST' | 'FT' | 'OTHERS';
  amountPaise: bigint;
  narration: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function makeUtr(rng: () => number): string {
  const num = Math.floor(400000000000 + rng() * 599999999999);
  return String(num);
}

function makeRef(rng: () => number, prefix: string): string {
  return `${prefix}${Math.floor(100000 + rng() * 899999)}`;
}

export function dateAtMonthDay(
  anchor: Date,
  monthsAgo: number,
  day: number,
  hour = 10,
  minute = 15,
): Date {
  const d = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - monthsAgo, 1, hour, minute, 0));
  const maxDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, maxDay));
  if (d.getTime() > anchor.getTime()) {
    return new Date(anchor.getTime() - ((day % 7) + 1) * 3600_000);
  }
  return d;
}

export function finalizeBalancedTransactions(
  accountId: string,
  openingBalancePaise: bigint,
  specs: GeneratedTxnSpec[],
  prefix: string,
  rng: () => number,
) {
  const sorted = [...specs].sort((a, b) => a.txnTimestamp.getTime() - b.txnTimestamp.getTime());
  let running = openingBalancePaise;
  const rows = sorted.map((spec, idx) => {
    if (spec.type === 'CREDIT') running += spec.amountPaise;
    else running -= spec.amountPaise;

    const seq = String(idx + 1).padStart(4, '0');
    return {
      id: `${prefix}_txn_${seq}`,
      accountId,
      txnId: `TXN${prefix.toUpperCase()}${seq}`,
      referenceRrn: makeUtr(rng),
      type: spec.type,
      mode: spec.mode,
      amountPaise: spec.amountPaise,
      balanceAfterPaise: running,
      narration: spec.narration,
      valueDate: spec.txnTimestamp.toISOString().slice(0, 10),
      txnTimestamp: spec.txnTimestamp,
    };
  });

  return { rows, closingBalancePaise: running };
}

export function generate12MonthSalariedTxns(anchor: Date, rng: () => number): GeneratedTxnSpec[] {
  const specs: GeneratedTxnSpec[] = [];
  for (let m = 11; m >= 0; m--) {
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 1, 9, 30),
      type: 'CREDIT',
      mode: 'NEFT',
      amountPaise: 14500000n,
      narration: `NEFT CR-HDFC0000001-ACME TECH INDIA PVT LTD-SAL ${pad2(12 - m)}-${makeRef(rng, 'SAL')}`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 2, 11, 0),
      type: 'DEBIT',
      mode: 'IMPS',
      amountPaise: 3200000n,
      narration: `IMPS/P2A/${makeUtr(rng)}/RAMESH LANDLORD/SBIN0000001/MONTHLY RENT`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 5, 8, 15),
      type: 'DEBIT',
      mode: 'ACH',
      amountPaise: 2800000n,
      narration: `ACH D-HDFC HOME LOANS-${makeRef(rng, 'EMI')}`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 10, 10, 45),
      type: 'DEBIT',
      mode: 'ACH',
      amountPaise: 1500000n,
      narration: `ACH D-CAMS UTI NIFTY50 SIP-${makeRef(rng, 'SIP')}`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 18, 14, 20),
      type: 'DEBIT',
      mode: 'UPI',
      amountPaise: BigInt((18 + Math.floor(rng() * 12)) * 10000),
      narration: `UPI/DR/${makeUtr(rng)}/BESCOM/HDFC/bescom@hdfcbank/ELEC BILL`,
    });
    // Weekend Swiggy/Zomato/Zepto spikes
    for (const day of [7, 14, 21, 27]) {
      const merchant = day % 2 === 0 ? 'SWIGGY' : 'ZEPTO';
      const vpa = day % 2 === 0 ? 'swiggy@icici' : 'zepto@ybl';
      specs.push({
        txnTimestamp: dateAtMonthDay(anchor, m, day, 20, 15),
        type: 'DEBIT',
        mode: 'UPI',
        amountPaise: BigInt((450 + Math.floor(rng() * 950)) * 100),
        narration: `UPI/DR/${makeUtr(rng)}/${merchant}/ICICI/${vpa}/FOOD GROCERY`,
      });
    }
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 23, 19, 10),
      type: 'DEBIT',
      mode: 'CARD',
      amountPaise: BigInt((1200 + Math.floor(rng() * 1800)) * 100),
      narration: `POS 4111XXXXXXXX4821 SHELL FUEL STATION BLR`,
    });
    if (m % 3 === 0) {
      specs.push({
        txnTimestamp: dateAtMonthDay(anchor, m, 28, 23, 30),
        type: 'CREDIT',
        mode: 'INTEREST',
        amountPaise: 245000n,
        narration: `INT.PD:QTR-${4 - Math.floor(m / 3)} FY26`,
      });
    }
  }
  return specs;
}

export function generate12MonthMsmeTxns(anchor: Date, rng: () => number): GeneratedTxnSpec[] {
  const specs: GeneratedTxnSpec[] = [];
  const clientAmts = [9500000n, 13200000n, 7800000n, 16500000n, 11000000n, 14800000n];
  for (let m = 11; m >= 0; m--) {
    const amt = clientAmts[m % clientAmts.length];
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 4, 12, 30),
      type: 'CREDIT',
      mode: 'NEFT',
      amountPaise: amt,
      narration: `NEFT CR-ICIC0000001-CLIENT INV-${120 - m} TDS 194J-${makeRef(rng, 'INV')}`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 11, 15, 0),
      type: 'DEBIT',
      mode: 'CARD',
      amountPaise: 1450000n,
      narration: `POS 4111XXXXXXXX7710 AWS CLOUD INFRA KOCHI`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 16, 11, 20),
      type: 'DEBIT',
      mode: 'IMPS',
      amountPaise: 3000000n,
      narration: `IMPS/P2A/${makeUtr(rng)}/PRIYA NAIR/SBIN0000001/OWNER DRAW`,
    });
    if (m % 3 === 0) {
      specs.push({
        txnTimestamp: dateAtMonthDay(anchor, m, 20, 16, 45),
        type: 'DEBIT',
        mode: 'NEFT',
        amountPaise: 4200000n,
        narration: `NEFT DR-GSTN PMT CHALLAN 280-${makeRef(rng, 'GST')}`,
      });
    }
  }
  return specs;
}

export function generate12MonthHighRiskTxns(anchor: Date, rng: () => number): GeneratedTxnSpec[] {
  const specs: GeneratedTxnSpec[] = [];
  for (let m = 11; m >= 0; m--) {
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 1, 10, 0),
      type: 'CREDIT',
      mode: 'NEFT',
      amountPaise: 7500000n,
      narration: `NEFT CR-UTIB0000001-APEX LOGISTICS-SALARY-${makeRef(rng, 'APX')}`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 5, 9, 0),
      type: 'DEBIT',
      mode: 'ACH',
      amountPaise: 2950000n,
      narration: `ACH D-BAJAJ FINSERV PL-${makeRef(rng, 'BJF')}`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 5, 9, 30),
      type: 'DEBIT',
      mode: 'ACH',
      amountPaise: 1850000n,
      narration: `ACH D-CRED CASH EMI-${makeRef(rng, 'CRD')}`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 14, 2, 10),
      type: 'DEBIT',
      mode: 'UPI',
      amountPaise: 1500000n,
      narration: `UPI/DR/${makeUtr(rng)}/UNKNOWN99/YESB/unknown99@ybl/LATE NIGHT`,
    });
    if (m === 5 || m === 3 || m === 1) {
      specs.push({
        txnTimestamp: dateAtMonthDay(anchor, m, 6, 17, 0),
        type: 'DEBIT',
        mode: 'OTHERS',
        amountPaise: 59000n,
        narration: `ACH RTN CHG-INSUFFICIENT FUNDS-${makeRef(rng, 'RTN')}`,
      });
    }
  }
  return specs;
}

export function generate12MonthGigTxns(anchor: Date, rng: () => number): GeneratedTxnSpec[] {
  const specs: GeneratedTxnSpec[] = [];
  for (let m = 11; m >= 0; m--) {
    for (const day of [3, 10, 17, 24]) {
      specs.push({
        txnTimestamp: dateAtMonthDay(anchor, m, day, 18, 0),
        type: 'CREDIT',
        mode: 'IMPS',
        amountPaise: BigInt((4200 + Math.floor(rng() * 1800)) * 100),
        narration: `IMPS/P2A/${makeUtr(rng)}/SWIGGY PARTNER PAYOUT/ICIC0000001/WKLY`,
      });
    }
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 12, 13, 0),
      type: 'DEBIT',
      mode: 'UPI',
      amountPaise: 200000n,
      narration: `UPI/DR/${makeUtr(rng)}/SBI RD INSTALLMENT/SBI/rd@sbi/RD`,
    });
    for (const day of [6, 15, 22]) {
      specs.push({
        txnTimestamp: dateAtMonthDay(anchor, m, day, 15, 30),
        type: 'DEBIT',
        mode: 'UPI',
        amountPaise: BigInt((250 + Math.floor(rng() * 350)) * 100),
        narration: `UPI/DR/${makeUtr(rng)}/PETROL PUMP/SBI/hpcl@sbi/FUEL`,
      });
    }
  }
  return specs;
}

export function generate12MonthMuleTxns(anchor: Date, rng: () => number): GeneratedTxnSpec[] {
  const specs: GeneratedTxnSpec[] = [];
  // Months 11..4: near dormant (small interest only)
  for (let m = 11; m >= 4; m--) {
    if (m % 3 === 0) {
      specs.push({
        txnTimestamp: dateAtMonthDay(anchor, m, 28, 23, 0),
        type: 'CREDIT',
        mode: 'INTEREST',
        amountPaise: 1200n,
        narration: `INT.PD:DORMANT QTR-${4 - Math.floor(m / 3)}`,
      });
    }
  }
  // Months 3..0: rapid pass-through credit & split-debit bursts across 6 new VPAs
  const muleVpas = ['mule1@ybl', 'mule2@okicici', 'mule3@paytm', 'mule4@yesbank', 'mule5@axl', 'mule6@ibl'];
  for (let m = 3; m >= 0; m--) {
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 15, 22, 10),
      type: 'CREDIT',
      mode: 'IMPS',
      amountPaise: 12000000n,
      narration: `IMPS/P2A/${makeUtr(rng)}/SHELL ENTITY CR/YESB0000001/PASS THROUGH`,
    });
    for (let i = 0; i < 6; i++) {
      specs.push({
        txnTimestamp: dateAtMonthDay(anchor, m, 15, 22, 12 + i * 2),
        type: 'DEBIT',
        mode: 'UPI',
        amountPaise: 1980000n,
        narration: `UPI/DR/${makeUtr(rng)}/NEW VPA ${i + 1}/YESB/${muleVpas[i]}/SPLIT XFER`,
      });
    }
  }
  return specs;
}

export function generate12MonthRetireeTxns(anchor: Date, rng: () => number): GeneratedTxnSpec[] {
  const specs: GeneratedTxnSpec[] = [];
  for (let m = 11; m >= 0; m--) {
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 1, 9, 0),
      type: 'CREDIT',
      mode: 'NEFT',
      amountPaise: 4800000n,
      narration: `NEFT CR-SBIN0000001-CPAO CENTRAL PENSION-${makeRef(rng, 'PEN')}`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 8, 11, 30),
      type: 'DEBIT',
      mode: 'UPI',
      amountPaise: 450000n,
      narration: `UPI/DR/${makeUtr(rng)}/APOLLO PHARMACY/SBI/apollo@sbi/MEDICINES`,
    });
    specs.push({
      txnTimestamp: dateAtMonthDay(anchor, m, 18, 10, 0),
      type: 'DEBIT',
      mode: 'UPI',
      amountPaise: 220000n,
      narration: `UPI/DR/${makeUtr(rng)}/MSEDCL/SBI/msedcl@sbi/ELECTRICITY`,
    });
  }
  return specs;
}
