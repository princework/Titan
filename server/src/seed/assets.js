// SAMPLE asset lines (from the mock-up). Phase 3 replaces this with the ERP asset register.
const L = [
  ['Display counters (set of 6)', 'Retail', 4.6],
  ['VM wall fixtures', 'Retail', 1.8],
  ['Showcase lighting', 'Retail', 2.4],
  ['False ceiling and lighting', 'Project', 3.9],
  ['HVAC units (2)', 'Project', 5.1],
  ['Signage and facade', 'Project', 2.2],
  ['POS terminals (3)', 'IT', 1.4],
  ['CCTV and NVR', 'IT', 0.9],
  ['Network switch and router', 'IT', 0.6],
];
export const sampleAssets = (request_no) =>
  L.map(([description, category, wdv], i) => ({
    asset_id: `FA-${request_no.slice(4)}-${i + 1}`,
    request_no,
    description,
    category,
    wdv,
    classification: '',
    action: '',
  }));
