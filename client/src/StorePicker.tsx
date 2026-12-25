import { useId, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { Row } from './lib';
/** Type to find a store by name, city, brand or code. */
export default function StorePicker({
  stores,
  value,
  onChange,
  label = 'Store',
  placeholder = 'Search by name, city or code',
}: {
  stores: Row[];
  value: string;
  onChange: (code: string) => void;
  label?: string;
  placeholder?: string;
}) {
  const id = useId(),
    [open, setOpen] = useState(false),
    [text, setText] = useState(''),
    [at, setAt] = useState(0),
    input = useRef<HTMLInputElement>(null),
    chosen = stores.find((s) => s.store_code === value);
  const hits = useMemo(() => {
    const w = text.toLowerCase().split(/\s+/).filter(Boolean);
    return stores
      .filter((s) => {
        const t = `${s.name} ${s.city} ${s.state} ${s.brand} ${s.store_code}`.toLowerCase();
        return w.every((x) => t.includes(x));
      })
      .slice(0, 40);
  }, [text, stores]);
  const pick = (s: Row) => {
    onChange(s.store_code);
    setOpen(false);
    setText('');
  };
  return (
    <div className="f picker" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <label htmlFor={id}>{label}</label>
      <Search size={17} aria-hidden />
      <input
        id={id}
        ref={input}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && hits[at] ? `${id}-${at}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={open ? text : (chosen?.name ?? '')}
        onFocus={() => {
          setText('');
          setAt(0);
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setAt(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            const n = Math.max(0, Math.min(hits.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
            setAt(n);
            document.getElementById(`${id}-${n}`)?.scrollIntoView({ block: 'nearest' });
          } else if (e.key === 'Enter' && open) {
            e.preventDefault();
            if (hits[at]) pick(hits[at]);
          } else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && (
        <ul role="listbox" id={`${id}-list`} aria-label={label}>
          {hits.map((s, i) => (
            <li
              key={s.store_code}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
            >
              {s.name}
              <small>
                {s.city}, {s.state}
              </small>
            </li>
          ))}
          {!hits.length && <li className="none">No store matches.</li>}
        </ul>
      )}
    </div>
  );
}
