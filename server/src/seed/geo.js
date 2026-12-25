// SAMPLE geography for development. Replace stores with: npm run import:stores -- path/to/stores.csv
const S = (store_code, brand, name, city, state, region, lat, lng, area_sqft = 1800, ownership = 'Company') => ({
  store_code,
  brand,
  name,
  city,
  state,
  region,
  sub_region: 'All',
  lat,
  lng,
  area_sqft,
  ownership,
  lease_holder: ownership === 'Company' ? 'Company' : 'Franchise',
  format: 'High street',
  status: 'Open',
  sample: true,
});
const O = [12.9719, 77.6412],
  off = (km, deg, [a, b] = O) => [
    +(a + (km * Math.cos((deg * Math.PI) / 180)) / 110.57).toFixed(5),
    +(b + (km * Math.sin((deg * Math.PI) / 180)) / (111.32 * Math.cos((a * Math.PI) / 180))).toFixed(5),
  ];
const B = (code, brand, name, km, deg, own) =>
  S(code, brand, name, 'Bengaluru', 'Karnataka', 'South', ...off(km, deg), 1800, own);
export const stores = [
  S('SMP-TNQ-01', 'Tanishq', 'Tanishq Indiranagar', 'Bengaluru', 'Karnataka', 'South', ...O, 4200),
  B('SMP-CRL-01', 'CaratLane', 'CaratLane 100 Ft Road', 1.1, 40),
  B('SMP-MIA-01', 'Mia', 'Mia 12th Main', 1.6, 110),
  B('SMP-TTW-01', 'Titan World', 'Titan World CMH Road', 0.8, 200),
  B('SMP-TEP-01', 'Titan Eye+', 'Titan Eye+ CMH Road', 0.9, 222, 'Franchise'),
  B('SMP-HEL-01', 'Helios', 'Helios 12th Main', 1.4, 92),
  B('SMP-FST-01', 'Fastrack', 'Fastrack Double Road', 2.3, 320),
  B('SMP-TNQ-02', 'Tanishq', 'Tanishq MG Road', 4.6, 252),
  B('SMP-TNR-01', 'Taneira', 'Taneira Ulsoor', 3.8, 262),
  S(
    'SMP-TNQ-11',
    'Tanishq',
    'Tanishq Chandigarh',
    'Chandigarh',
    'Chandigarh',
    'North',
    30.7415,
    76.7825,
    3800,
    'Franchise',
  ),
  S('SMP-TTW-11', 'Titan World', 'Titan World Chandigarh', 'Chandigarh', 'Chandigarh', 'North', 30.7389, 76.7801, 1400),
  S('SMP-HEL-11', 'Helios', 'Helios Mohali', 'Mohali', 'Punjab', 'North', 30.6782, 76.7396, 1200),
  S('SMP-TNQ-12', 'Tanishq', 'Tanishq South Delhi', 'New Delhi', 'Delhi', 'North', 28.5677, 77.2433, 5200),
  S('SMP-FST-12', 'Fastrack', 'Fastrack Central Delhi', 'New Delhi', 'Delhi', 'North', 28.6315, 77.2167, 900),
  S('SMP-TNQ-21', 'Tanishq', 'Tanishq Bandra', 'Mumbai', 'Maharashtra', 'West', 19.0607, 72.8362, 4600),
  S('SMP-TEP-21', 'Titan Eye+', 'Titan Eye+ Andheri', 'Mumbai', 'Maharashtra', 'West', 19.1197, 72.8468, 1100),
  S('SMP-TNQ-31', 'Tanishq', 'Tanishq Park Street', 'Kolkata', 'West Bengal', 'East', 22.5535, 88.3522, 4100),
];
const C = (name, category, km, deg, threat, note) => {
  const [lat, lng] = off(km, deg);
  return { name, category, lat, lng, threat, note, sample: true };
};
export const competitors = [
  C('Large-format jeweller A', 'Jewellery', 0.7, 62, 'High', 'Bridal focus'),
  C('Independent jewellers (cluster)', 'Jewellery', 0.5, 168, 'Medium', 'Daily wear'),
  C('Large-format jeweller B', 'Jewellery', 1.3, 140, 'High', 'Opened recently'),
  C('Lab-grown diamond boutique', 'Jewellery', 1.9, 20, 'Medium', 'Younger buyers'),
  C('Mall jeweller', 'Jewellery', 2.8, 285, 'Medium', 'Mall anchor'),
  C('Eyewear chain', 'Eyewear', 1.0, 332, 'High', ''),
  C('Multi-brand watch store', 'Watches', 1.2, 185, 'Low', ''),
];
const P = (name, km, deg, note) => {
  const [lat, lng] = off(km, deg);
  return { name, lat, lng, note, sample: true };
};
export const pois = [
  P('Metro station', 1.2, 300, 'Daily commuters'),
  P('Mall', 3.4, 248, 'Weekend peak'),
  P('Cafe and retail strip', 1.3, 100, 'Evening footfall'),
];
// Catchment figures from the mock-up. Illustrative, one city only. Areas without data say so in the UI.
export const demographics = [
  {
    area: 'Indiranagar, Bengaluru',
    lat: O[0],
    lng: O[1],
    covers_km: 6,
    sample: true,
    radius: {
      1: { population: 62000, households: 17000, affluent_pct: 44, median_age: 32, working_pct: 52, income_index: 168 },
      3: {
        population: 420000,
        households: 115000,
        affluent_pct: 38,
        median_age: 31,
        working_pct: 46,
        income_index: 142,
      },
      5: {
        population: 1180000,
        households: 320000,
        affluent_pct: 31,
        median_age: 30,
        working_pct: 41,
        income_index: 121,
      },
    },
  },
];
