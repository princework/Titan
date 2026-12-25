import { categoryOf } from './shared/brands.js';
export function distanceKm(a, b) {
  const r = Math.PI / 180,
    x =
      Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
export async function snapshot(db, { lat, lng, radius, brand, exclude }) {
  const here = { lat, lng },
    near = (rows) =>
      rows
        .map((r) => ({ ...r, km: Math.round(distanceKm(here, r) * 100) / 100 }))
        .filter((r) => r.km <= radius)
        .sort((a, b) => a.km - b.km);
  const stores = near(await db.find('Store', (s) => s.store_code !== exclude && s.status !== 'Closed')).map((s) => ({
    ...s,
    category: categoryOf(s.brand),
  }));
  const competitors = near(await db.find('Competitor')),
    pois = near(await db.find('Poi'));
  const area = (await db.find('Demographic')).find((d) => distanceKm(here, d) <= d.covers_km),
    demo = area?.radius[radius] ?? null;
  return {
    lat,
    lng,
    radius,
    brand,
    stores,
    competitors,
    pois,
    demographics: demo,
    demographics_area: area?.area ?? null,
    competitor_data: (await db.find('Competitor')).some((c) => distanceKm(here, c) <= 15),
    sample: { stores: stores.some((s) => s.sample), market: competitors.some((c) => c.sample) || !!area?.sample },
    ...score({ stores, competitors, demo, brand, radius }),
  };
}
/** Transparent, rule-based score. The AI explains it but never sets it. Weights belong in a master table (phase 3). */
export function score({ stores, competitors, demo, brand, radius }) {
  if (!demo)
    return {
      score: null,
      factors: [
        { label: 'Demographics', points: null, note: 'No population data loaded for this area, so no score is given' },
      ],
    };
  const cat = categoryOf(brand ?? 'Tanishq'),
    clamp = (n, a, b) => Math.max(a, Math.min(b, Math.round(n)));
  const same = stores.filter((s) => s.category === cat),
    rivals = competitors.filter((c) => c.category === cat),
    high = rivals.filter((c) => c.threat === 'High').length;
  const factors = [
    {
      label: 'Income',
      max: 35,
      points: clamp(((demo.income_index - 60) / 100) * 35, 0, 35),
      note: `Income index ${demo.income_index} (city average 100)`,
    },
    {
      label: 'Affluent households',
      max: 25,
      points: clamp((demo.affluent_pct / 45) * 25, 0, 25),
      note: `${demo.affluent_pct}% of households`,
    },
    {
      label: 'Competition',
      max: 20,
      points: clamp(20 - rivals.length * 2 - high * 3, 0, 20),
      note: `${rivals.length} ${cat.toLowerCase()} competitors, ${high} high threat`,
    },
    {
      label: 'Own network',
      max: 20,
      points: clamp(20 - same.reduce((t, s) => t + (s.km < 1 ? 8 : s.km < 2 ? 5 : 2), 0), 0, 20),
      note: `${same.length} other Titan ${cat.toLowerCase()} store${same.length === 1 ? '' : 's'} within ${radius} km`,
    },
  ];
  return { score: factors.reduce((t, f) => t + f.points, 0), factors };
}
