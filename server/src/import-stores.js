import { parse } from 'csv-parse/sync';
const key = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const ALIAS = {
  store_code: ['storecode', 'code', 'storeid', 'sapcode', 'outletcode'],
  brand: ['brand', 'brandname', 'format', 'banner'],
  name: ['name', 'storename', 'store', 'outletname', 'title'],
  city: ['city', 'town', 'district'],
  state: ['state', 'statename'],
  region: ['region', 'zone'],
  sub_region: ['subregion', 'subzone', 'cluster'],
  lat: ['lat', 'latitude', 'y'],
  lng: ['lng', 'lon', 'long', 'longitude', 'x'],
  coords: ['coordinates', 'coordinate', 'latlong', 'latlng', 'location', 'geo'],
  address: ['address', 'fulladdress'],
  area_sqft: ['areasqft', 'area', 'sqft', 'carpetarea'],
  ownership: ['ownership', 'ownershipmodel', 'model', 'type'],
  lease_holder: ['leaseholder', 'leaseheldby'],
  accuracy: ['coordinateaccuracy', 'accuracy'],
  source_date: ['sourcedate'],
};
const REGION = {
  North:
    'delhi,newdelhi,haryana,punjab,chandigarh,himachalpradesh,jammuandkashmir,jammukashmir,ladakh,uttarpradesh,uttarakhand,rajasthan',
  South: 'karnataka,tamilnadu,kerala,andhrapradesh,telangana,puducherry,pondicherry,lakshadweep',
  West: 'maharashtra,gujarat,goa,madhyapradesh,chhattisgarh,dadraandnagarhaveli,damananddiu,dadraandnagarhavelianddamananddiu',
  East: 'westbengal,odisha,orissa,bihar,jharkhand,assam,sikkim,tripura,meghalaya,manipur,mizoram,nagaland,arunachalpradesh,andamanandnicobarislands',
};
const regionOf = (state) => Object.keys(REGION).find((r) => REGION[r].split(',').includes(key(state))) ?? '';
const BRANDS = {
  tanishq: 'Tanishq',
  mia: 'Mia',
  miabytanishq: 'Mia',
  caratlane: 'CaratLane',
  zoya: 'Zoya',
  titanworld: 'Titan World',
  worldoftitan: 'Titan World',
  titan: 'Titan World',
  titaneye: 'Titan Eye+',
  titaneyeplus: 'Titan Eye+',
  helios: 'Helios',
  heliosluxe: 'Helios',
  fastrack: 'Fastrack',
  taneira: 'Taneira',
};
const ok = (a, b) => a >= 6 && a <= 37.5 && b >= 68 && b <= 97.5;

export function toStores(text) {
  const rows = parse(text, { columns: true, skip_empty_lines: true, bom: true, trim: true, relax_column_count: true }),
    report = { read: rows.length, kept: 0, swapped: 0, no_region: 0, rejected: [], duplicates: 0 },
    out = [],
    seen = new Set(),
    codes = new Set();
  const cols = {};
  for (const c of Object.keys(rows[0] ?? {}))
    for (const [f, a] of Object.entries(ALIAS)) if (!cols[f] && a.includes(key(c))) cols[f] = c;
  if (!cols.brand) throw new Error('No brand column found');
  if (!(cols.lat && cols.lng) && !cols.coords) throw new Error('No latitude and longitude columns found');
  rows.forEach((r, i) => {
    const g = (f) => (cols[f] ? String(r[cols[f]] ?? '').trim() : '');
    let [lat, lng] = cols.lat ? [g('lat'), g('lng')] : g('coords').split(/[,\s]+/);
    lat = parseFloat(lat);
    lng = parseFloat(lng);
    if (!ok(lat, lng) && ok(lng, lat)) {
      [lat, lng] = [lng, lat];
      report.swapped++;
    }
    if (!ok(lat, lng)) return report.rejected.push(`Row ${i + 2}: coordinates missing or outside India`);
    if (!g('brand')) return report.rejected.push(`Row ${i + 2}: brand missing`);
    const brand = BRANDS[key(g('brand'))] ?? g('brand'),
      id = `${brand}|${lat.toFixed(5)}|${lng.toFixed(5)}|${key(g('name'))}`;
    if (seen.has(id)) return void report.duplicates++;
    seen.add(id);
    let code = g('store_code') || `${key(brand).slice(0, 3).toUpperCase()}-${String(i + 1).padStart(4, '0')}`;
    if (codes.has(code)) code = `${code}-${i + 1}`;
    codes.add(code);
    const z = g('region'),
      region =
        ['North', 'South', 'East', 'West'].find((x) => key(z).startsWith(x.toLowerCase())) ?? regionOf(g('state'));
    if (!region) report.no_region++;
    const own = /fran|fofo|foco/i.test(g('ownership')) ? 'Franchise' : 'Company';
    out.push({
      store_code: code,
      brand,
      name: g('name') || `${brand} ${g('city')}`.trim(),
      city: g('city'),
      state: g('state'),
      region: region || 'Unmapped',
      sub_region: g('sub_region') || 'All',
      lat,
      lng,
      address: g('address'),
      area_sqft: Number(g('area_sqft').replace(/[^\d.]/g, '')) || null,
      ownership: own,
      ownership_known: !!g('ownership'),
      lease_holder: /fran/i.test(g('lease_holder')) ? 'Franchise' : own,
      format: '',
      status: 'Open',
      approx: /approx/i.test(g('accuracy')),
      source_date: g('source_date'),
      sample: false,
    });
  });
  report.kept = out.length;
  report.columns = cols;
  return { stores: out, report };
}
