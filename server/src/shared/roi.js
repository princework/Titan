// Single source of truth for ROI maths. The API and the browser both import this file.
export const ROI_DEFAULTS = {
  Renovation: {
    mode: 'incremental',
    capex: 85,
    sales: 4200,
    growth: 8,
    margin: 14,
    rent: 168,
    opex: 5.2,
    uplift: 12,
    rentIncrease: 8,
  },
  Conversion: {
    mode: 'incremental',
    capex: 60,
    sales: 2400,
    growth: 8,
    margin: 14,
    rent: 96,
    opex: 5.2,
    uplift: 10,
    rentIncrease: 5,
  },
  Opening: {
    mode: 'full',
    capex: 320,
    sales: 2600,
    growth: 12,
    margin: 14,
    rent: 110,
    opex: 5.2,
    uplift: 0,
    rentIncrease: 0,
  },
};
export const RENT_ESCALATION = 0.05;
export const YEARS = 6;

export function irr(flows) {
  const npv = (r) => flows.reduce((s, c, t) => s + c / (1 + r) ** t, 0);
  let lo = -0.99,
    hi = 10;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (npv(lo) * npv(m) <= 0) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}

/** All money in lakh rupees, all rates in percent. Pre-tax and before inventory funding. */
export function calcRoi(input) {
  const n = (k) => {
    const v = Number(input[k]);
    if (!Number.isFinite(v)) throw new Error(`ROI input "${k}" must be a number`);
    return v;
  };
  const capex = n('capex'),
    sales1 = n('sales'),
    g = n('growth') / 100,
    gm = n('margin') / 100,
    rent = n('rent'),
    opex = n('opex') / 100;
  if (capex <= 0) throw new Error('Capex must be more than zero');
  const full = input.mode === 'full';
  const share = full ? 1 : n('uplift') / 100,
    rentShare = full ? 1 : n('rentIncrease') / 100;
  const flows = [-capex],
    rows = [];
  let cum = -capex,
    payback = null;
  for (let y = 1; y <= YEARS; y++) {
    const storeSales = sales1 * (1 + g) ** (y - 1),
      counted = storeSales * share;
    const grossMargin = counted * gm,
      otherOpex = counted * opex,
      rentCost = rent * rentShare * (1 + RENT_ESCALATION) ** (y - 1);
    const ebitda = grossMargin - otherOpex - rentCost,
      before = cum;
    cum += ebitda;
    flows.push(ebitda);
    if (payback === null && cum >= 0 && ebitda > 0) payback = y - 1 + -before / ebitda;
    rows.push({ year: y, storeSales, counted, grossMargin, otherOpex, rentCost, ebitda, cumulative: cum });
  }
  const r = irr(flows);
  return {
    rows,
    irrPct: r === null ? null : r * 100,
    payback,
    roiPct: ((flows.slice(1).reduce((a, b) => a + b, 0) - capex) / capex) * 100,
  };
}
