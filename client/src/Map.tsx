import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as GLMap, Marker } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { categoryOf } from '@shared/brands.js';
import type { Row } from './lib';

maplibregl.setWorkerUrl(workerUrl); // without this the production build has no map

// Streets and buildings from OpenStreetMap, served by OpenFreeMap. Its borders are not the Survey of India's:
// choose a licensed India provider before Titan uses this publicly (see CLAUDE.md).
const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const INDIA: [[number, number], [number, number]] = [
  [68, 6.8],
  [97.4, 35.6],
];
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const fc = (features: any[]) => ({ type: 'FeatureCollection' as const, features });
const circle = (lat: number, lng: number, km: number) => {
  const ring = Array.from({ length: 73 }, (_, i) => {
    const a = (i / 72) * 2 * Math.PI;
    return [lng + (km * Math.sin(a)) / (111.32 * Math.cos((lat * Math.PI) / 180)), lat + (km * Math.cos(a)) / 110.57];
  });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
};
const label = (a: string, b: string) => {
  const d = document.createElement('div'),
    s = document.createElement('strong'),
    p = document.createElement('div');
  s.textContent = a;
  p.textContent = b;
  d.append(s, p);
  return d;
};
type P = {
  lat?: number;
  lng?: number;
  zoom?: number;
  radius?: number;
  stores?: Row[];
  competitors?: Row[];
  pois?: Row[];
  projects?: Row[];
  onPick?: (lat: number, lng: number) => void;
  onStore?: (code: string) => void;
  onProject?: (no: string) => void;
  size?: 'small' | 'large';
};
const none: Row[] = [];
export default function SiteMap(props: P) {
  const { lat, lng, zoom, radius, stores = none, competitors = none, pois = none, projects = none, size } = props;
  const el = useRef<HTMLDivElement>(null),
    map = useRef<GLMap>(),
    cb = useRef(props),
    [ready, setReady] = useState(false),
    [failed, setFailed] = useState(false);
  cb.current = props;

  useEffect(() => {
    let m: GLMap;
    try {
      m = new maplibregl.Map({
        container: el.current!,
        style: STYLE,
        attributionControl: { compact: true },
        cooperativeGestures: size !== 'large',
        ...(lat != null && lng != null
          ? { center: [lng, lat] as [number, number], zoom: zoom ?? 13 }
          : { bounds: INDIA, fitBoundsOptions: { padding: 12 } }),
      });
    } catch {
      setFailed(true); // no WebGL
      return;
    }
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    if (size === 'large') m.addControl(new maplibregl.FullscreenControl(), 'top-right');
    const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });
    m.on('load', () => {
      const navy = css('--navy');
      for (const l of m.getStyle().layers) {
        // Its international borders do not follow the Survey of India, so they are not drawn.
        if (/^boundary_(2|disputed)/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', 'none');
        const t = l.type === 'symbol' && JSON.stringify(l.layout?.['text-field'] ?? '');
        if (t && t.includes('name'))
          m.setLayoutProperty(l.id, 'text-field', [
            'coalesce',
            ['get', 'name:en'],
            ['get', 'name:latin'],
            ['get', 'name'],
          ]);
      }
      m.addSource('area', { type: 'geojson', data: fc([]) });
      m.addLayer({
        id: 'area',
        type: 'fill',
        source: 'area',
        paint: { 'fill-color': css('--blue'), 'fill-opacity': 0.08 },
      });
      m.addLayer({
        id: 'area-line',
        type: 'line',
        source: 'area',
        paint: { 'line-color': css('--blue'), 'line-width': 2 },
      });
      m.addSource('stores', { type: 'geojson', data: fc([]), cluster: true, clusterRadius: 44, clusterMaxZoom: 10 });
      m.addLayer({
        id: 'clusters',
        type: 'circle',
        source: 'stores',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': navy,
          'circle-opacity': 0.92,
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 2,
          'circle-radius': ['interpolate', ['linear'], ['get', 'point_count'], 2, 13, 25, 18, 120, 26],
        },
      });
      m.addLayer({
        id: 'cluster-n',
        type: 'symbol',
        source: 'stores',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#fff' },
      });
      m.addLayer({
        id: 'store',
        type: 'circle',
        source: 'stores',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 2,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 5, 14, 9],
        },
      });
      setReady(true);
    });
    m.on('mousemove', 'store', (e) => {
      const f = e.features![0];
      m.getCanvas().style.cursor = 'pointer';
      tip
        .setLngLat((f.geometry as any).coordinates)
        .setDOMContent(label(f.properties.name, f.properties.note))
        .addTo(m);
    });
    m.on('mouseleave', 'store', () => {
      m.getCanvas().style.cursor = '';
      tip.remove();
    });
    m.on('mouseenter', 'clusters', () => (m.getCanvas().style.cursor = 'pointer'));
    m.on('mouseleave', 'clusters', () => (m.getCanvas().style.cursor = ''));
    m.on('click', async (e) => {
      if (!m.getLayer('store')) return;
      const f = m.queryRenderedFeatures(e.point, { layers: ['store', 'clusters'] })[0];
      if (f?.properties.cluster_id != null) {
        const z = await (m.getSource('stores') as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id);
        m.easeTo({ center: (f.geometry as any).coordinates, zoom: z + 0.4 });
      } else if (f && cb.current.onStore) {
        tip.remove();
        cb.current.onStore(f.properties.code);
      } else cb.current.onPick?.(+e.lngLat.lat.toFixed(6), +e.lngLat.lng.toFixed(6));
    });
    return () => m.remove();
  }, []);

  useEffect(() => {
    if (!ready) return;
    (map.current!.getSource('stores') as GeoJSONSource).setData(
      fc(
        stores.map((s) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
          properties: {
            code: s.store_code,
            name: s.name,
            note: `${s.brand}, ${s.city}${s.approx ? ' (approximate position)' : ''}`,
            color: css(`--cat-${categoryOf(s.brand).toLowerCase()}`),
          },
        })),
      ),
    );
  }, [ready, stores]);

  const first = useRef(true);
  useEffect(() => {
    if (!ready) return;
    const m = map.current!,
      still = matchMedia('(prefers-reduced-motion: reduce)').matches,
      duration = still || first.current ? 0 : 1400;
    first.current = false;
    (m.getSource('area') as GeoJSONSource).setData(
      fc(radius && lat != null && lng != null ? [circle(lat, lng, radius)] : []) as any,
    );
    if (lat == null || lng == null) m.fitBounds(INDIA, { padding: 12, duration, pitch: 0 });
    else if (radius) {
      const dy = radius / 110.57,
        dx = radius / (111.32 * Math.cos((lat * Math.PI) / 180));
      m.fitBounds(
        [
          [lng - dx, lat - dy],
          [lng + dx, lat + dy],
        ],
        { padding: 24, duration },
      );
    } else m.easeTo({ center: [lng, lat], zoom: Math.max(m.getZoom(), zoom ?? 13), duration });
  }, [ready, lat, lng, radius]);

  useEffect(() => {
    if (!ready) return;
    const m = map.current!,
      made: Marker[] = [];
    const pin = (r: Row, cls: string, title: string, a: string, b: string, click?: () => void) => {
      const e = document.createElement(click ? 'button' : 'div');
      e.className = `pin ${cls}`;
      if (click) {
        e.setAttribute('aria-label', `${a}, ${b}`);
        e.addEventListener('click', (ev) => {
          ev.stopPropagation();
          click();
        });
      }
      e.title = title;
      const k = new maplibregl.Marker({ element: e, anchor: cls === 'site' ? 'bottom' : 'center' })
        .setLngLat([r.lng, r.lat])
        .addTo(m);
      if (!click) k.setPopup(new maplibregl.Popup({ offset: 14, closeButton: false }).setDOMContent(label(a, b)));
      made.push(k);
    };
    pois.forEach((p) => pin(p, 'poi', p.name, p.name, `${p.note}, ${p.km} km`));
    competitors.forEach((c) => pin(c, 'rival', c.name, c.name, `${c.category}, ${c.km} km, ${c.threat} threat`));
    projects
      .filter((p) => p.lat != null)
      .forEach((p) =>
        pin(p, `project ${p.sla}`, `${p.store_name}: ${p.type}`, p.store_name, `${p.type}, ${p.stage}`, () =>
          cb.current.onProject?.(p.request_no),
        ),
      );
    if (lat != null && lng != null) pin({ lat, lng }, 'site', 'This site', 'This site', `${lat}, ${lng}`);
    return () => made.forEach((k) => k.remove());
  }, [ready, lat, lng, competitors, pois, projects]);

  return (
    <div className={`map ${size ?? ''}`} role="region" aria-label="Map of stores and sites">
      <div ref={el} className="gl" />
      {failed ? (
        <p className="map-msg">This browser cannot show the map. The lists on this page still work.</p>
      ) : (
        !ready && <p className="map-msg">Loading map…</p>
      )}
    </div>
  );
}
export const Legend = ({ site }: { site?: boolean }) => (
  <div className="legend">
    {['Jewellery', 'Watches', 'Eyewear', 'Sarees'].map((c) => (
      <span key={c}>
        <i style={{ background: `var(--cat-${c.toLowerCase()})` }} />
        {c}
      </span>
    ))}
    {site && (
      <>
        <span>
          <i className="tri" />
          Competitor
        </span>
        <span>
          <i className="dia" />
          Footfall point
        </span>
      </>
    )}
  </div>
);
