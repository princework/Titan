import { calcRoi, ROI_DEFAULTS } from '@shared/roi.js';
import { F, type Row } from '../lib';
const FIELDS: [string, string][] = [
  ['capex', 'Capex (₹ lakh)'],
  ['sales', 'Year 1 store sales (₹ lakh)'],
  ['growth', 'Sales growth a year (%)'],
  ['margin', 'Gross margin (%)'],
  ['rent', 'Rent a year (₹ lakh)'],
  ['opex', 'Other running cost (% of sales)'],
];
export const roiStart = (type: string, cost?: number): Row => ({
  ...(ROI_DEFAULTS as Row)[type],
  ...(cost ? { capex: cost } : {}),
});
export const roiOf = (v: Row) => {
  try {
    return calcRoi(v);
  } catch {
    return null;
  }
};
export function RoiFields({ v, set }: { v: Row; set: (p: Row) => void }) {
  return (
    <div className="form">
      {[
        ...FIELDS,
        ...(v.mode === 'incremental'
          ? ([
              ['uplift', 'Extra sales from the change (%)'],
              ['rentIncrease', 'Extra rent from the change (%)'],
            ] as [string, string][])
          : []),
      ].map(([k, l]) => (
        <F key={k} label={l}>
          <input
            required
            type="number"
            step="any"
            min="0"
            value={v[k]}
            onChange={(e) => set({ [k]: e.target.value })}
          />
        </F>
      ))}
    </div>
  );
}
export function RoiStats({ irr, payback, roi }: { irr: number | null; payback: number | null; roi: number }) {
  return (
    <div className="stats">
      <div>
        <b>{irr == null || irr <= -900 ? 'None' : `${irr.toFixed(1)}%`}</b>
        <span>IRR</span>
      </div>
      <div>
        <b>{payback == null ? 'Over 6' : payback.toFixed(1)}</b>
        <span>Years to pay back</span>
      </div>
      <div className={roi < 0 ? 'hot' : ''}>
        <b>{roi.toFixed(0)}%</b>
        <span>Return over 6 years</span>
      </div>
    </div>
  );
}
export function CashChart({ capex, rows }: { capex: number; rows: Row[] }) {
  const d = [-capex, ...rows.map((r) => r.cumulative)],
    hi = Math.max(0, ...d),
    lo = Math.min(0, ...d),
    H = 190,
    y = (n: number) => 22 + ((hi - n) / (hi - lo || 1)) * H;
  return (
    <svg
      viewBox="0 0 560 262"
      width="100%"
      role="img"
      aria-label={`Cumulative cash by year in lakh: ${d.map((n) => Math.round(n)).join(', ')}`}
    >
      {d.map((n, i) => (
        <g key={i}>
          <rect
            x={14 + i * 78}
            width={52}
            y={Math.min(y(0), y(n))}
            height={Math.max(2, Math.abs(y(n) - y(0)))}
            rx={3}
            fill={n < 0 ? '#9aa9bc' : 'var(--blue)'}
          />
          <text
            x={40 + i * 78}
            y={n < 0 ? y(n) + 15 : y(n) - 6}
            textAnchor="middle"
            fontSize="13"
            fontWeight="600"
            fill="var(--text)"
          >
            {Math.round(n).toLocaleString('en-IN')}
          </text>
          <text x={40 + i * 78} y={256} textAnchor="middle" fontSize="13" fill="var(--muted)">
            Year {i}
          </text>
        </g>
      ))}
      <line x1="8" x2="552" y1={y(0)} y2={y(0)} stroke="var(--line-strong)" />
    </svg>
  );
}
