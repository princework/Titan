import { useState } from 'react';
import { LOGO_SRC } from './brand';
export function Logo() {
  const [ok, set] = useState(true);
  return (
    <div className="logo">
      {ok ? <img src={LOGO_SRC} alt="Titan" onError={() => set(false)} /> : <b>Titan</b>}
      <span>Store Lifecycle Management</span>
    </div>
  );
}
