import { useState } from 'react';
import { Seg, useForm, type Row } from '../lib';
import { CashChart, RoiFields, roiOf, roiStart, RoiStats } from './RoiForm';
const n = (x: number) => Math.round(x).toLocaleString('en-IN');
function Site({ title, type }: { title: string; type: string }) {
  const f = useForm<Row>(roiStart(type)),
    r = roiOf(f.v);
  return (
    <div className="stack">
      <section className="card">
        <h2>{title}</h2>
        <RoiFields v={f.v} set={f.set} />
      </section>
      {r && (
        <>
          <RoiStats irr={r.irrPct} payback={r.payback} roi={r.roiPct} />
          <section className="card">
            <h2>Cumulative cash (₹ lakh)</h2>
            <CashChart capex={Number(f.v.capex)} rows={r.rows} />
          </section>
          <section className="card flush">
            <div className="bar">
              <h2>Year by year (₹ lakh)</h2>
            </div>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Year</th>
                    <th className="num">Sales counted</th>
                    <th className="num">Gross margin</th>
                    <th className="num">Running cost</th>
                    <th className="num">Rent</th>
                    <th className="num">EBITDA</th>
                  </tr>
                </thead>
                <tbody>
                  {r.rows.map((x: Row) => (
                    <tr key={x.year}>
                      <td>{x.year}</td>
                      <td className="num">{n(x.counted)}</td>
                      <td className="num">{n(x.grossMargin)}</td>
                      <td className="num">{n(x.otherOpex)}</td>
                      <td className="num">{n(x.rentCost)}</td>
                      <td className="num">
                        <b>{n(x.ebitda)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
export default function Roi() {
  const [type, setType] = useState('Opening'),
    [two, setTwo] = useState(false);
  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>ROI calculator</h1>
          <p className="sub">
            Six-year view, before tax. Stock funding is not included, which matters for jewellery stores. Starting
            values are examples.
          </p>
        </div>
        <Seg
          label="Request type"
          value={type}
          options={[
            ['Opening', 'Opening'],
            ['Renovation', 'Renovation'],
            ['Conversion', 'Conversion'],
          ]}
          onChange={setType}
        />
        <button className="btn" onClick={() => setTwo(!two)}>
          {two ? 'Show one site' : 'Compare two sites'}
        </button>
      </div>
      <div className={two ? 'two' : ''} key={type}>
        <Site title={two ? 'Site A' : 'Assumptions'} type={type} />
        {two && <Site title="Site B" type={type} />}
      </div>
    </div>
  );
}
