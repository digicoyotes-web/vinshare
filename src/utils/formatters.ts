import type { CostSheetLineItem } from '../types/erp';

export function formatInrCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1e7) {
    return `${sign}₹ ${(abs / 1e7).toFixed(2)} Cr`;
  }
  if (abs >= 1e5) {
    return `${sign}₹ ${(abs / 1e5).toFixed(2)} L`;
  }
  return `${sign}₹ ${Math.round(abs).toLocaleString('en-IN')}`;
}

export function formatInrFull(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}₹ ${Math.round(Math.abs(amount)).toLocaleString('en-IN')}`;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function formatDateDdMmmYyyy(iso: string): string {
  if (!iso) return '—';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const year = Number(match[1]);
    const monthIdx = Number(match[2]) - 1;
    const day = String(Number(match[3])).padStart(2, '0');
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${day}-${MONTHS_SHORT[monthIdx]}-${year}`;
    }
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, '0');
  return `${day}-${MONTHS_SHORT[d.getMonth()]}-${d.getFullYear()}`;
}

export function formatDateShort(iso: string): string {
  return formatDateDdMmmYyyy(iso);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function getIndianFinancialYearKey(isoDate: string): 'fy26' | 'fy25' | 'other' {
  if (!isoDate) return 'other';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let year: number;
  let month: number;
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
  } else {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return 'other';
    year = d.getFullYear();
    month = d.getMonth() + 1;
  }
  const fyStartYear = month >= 4 ? year : year - 1;
  if (fyStartYear === 2026) return 'fy26';
  if (fyStartYear === 2025) return 'fy25';
  return 'other';
}

export function computeNiceAxisTicks(rawMaxInr: number): {
  unit: 'Cr' | 'L';
  divisor: number;
  maxValue: number;
  ticks: number[];
} {
  const safeMax = Math.max(rawMaxInr, 1);
  const useCrore = safeMax >= 1e7;
  const divisor = useCrore ? 1e7 : 1e5;
  const maxScaled = safeMax / divisor;

  // Choose clean round step intervals (e.g., 0.5 / 1.0 Cr or 5 / 10 / 20 / 25 L)
  const candidateSteps = useCrore
    ? [0.25, 0.5, 1, 2, 2.5, 5, 10]
    : [2, 5, 10, 15, 20, 25, 50];

  let chosenStep = candidateSteps[candidateSteps.length - 1];
  for (const step of candidateSteps) {
    const count = Math.ceil(maxScaled / step);
    if (count >= 3 && count <= 5) {
      chosenStep = step;
      break;
    }
  }
  const stepCount = Math.max(3, Math.ceil(maxScaled / chosenStep));
  const niceMaxScaled = Number((stepCount * chosenStep).toFixed(4));
  const ticks: number[] = [];
  for (let i = stepCount; i >= 0; i -= 1) {
    ticks.push(Number((i * chosenStep).toFixed(4)));
  }

  return {
    unit: useCrore ? 'Cr' : 'L',
    divisor,
    maxValue: niceMaxScaled * divisor,
    ticks,
  };
}

export function calculateCostSheetFinancials(
  lineItems: CostSheetLineItem[],
  pricingMode: 'margin' | 'markup',
  serviceChargePct: number,
  discountPct: number,
  _contractMonths: number = 12
) {
  let directCost = 0;
  let overheadCost = 0;

  for (const item of lineItems) {
    const base = item.quantity * item.unitRate;
    const statutory = base * ((item.statutoryPct || 0) / 100);
    const lineTotal = base + statutory;
    if (item.category === 'Overheads') {
      overheadCost += lineTotal;
    } else {
      directCost += lineTotal;
    }
  }

  const totalOperatingCost = directCost + overheadCost;
  const clampedRate = Math.min(Math.max(serviceChargePct, 0), 85);

  let grossSellingPrice = 0;
  if (pricingMode === 'markup') {
    grossSellingPrice = totalOperatingCost * (1 + clampedRate / 100);
  } else {
    // Target Margin % = (Price - Cost) / Price => Price = Cost / (1 - Margin%)
    const denom = Math.max(0.05, 1 - clampedRate / 100);
    grossSellingPrice = totalOperatingCost / denom;
  }

  const monthlySellingPrice = grossSellingPrice * (1 - Math.max(0, discountPct) / 100);
  const grossProfit = monthlySellingPrice - totalOperatingCost;
  const grossMarginPct = monthlySellingPrice > 0 ? (grossProfit / monthlySellingPrice) * 100 : 0;
  // Strictly 12-month annualized contract value regardless of multi-year tenure
  const annualContractValue = monthlySellingPrice * 12;

  return {
    directCost: Math.round(directCost),
    overheadCost: Math.round(overheadCost),
    totalOperatingCost: Math.round(totalOperatingCost),
    monthlySellingPrice: Math.round(monthlySellingPrice),
    annualContractValue: Math.round(annualContractValue),
    grossProfit: Math.round(grossProfit),
    grossMarginPct: Number(grossMarginPct.toFixed(2)),
  };
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
