import { useEffect, useState } from 'react';

// Simulated smart-city telemetry that drifts over time; FPS is real.
export default function Stats({ engine, night, rain }) {
  const [s, setS] = useState({ fps: 60, traffic: 62, grid: 71, air: 42 });
  useEffect(() => {
    if (!engine) return;
    const id = setInterval(() => setS((p) => {
      const drift = (v, t, k) => Math.round(v + (t - v) * 0.2 + (Math.random() - 0.5) * k);
      return { fps: engine.fps, traffic: drift(p.traffic, night ? 35 : 75, 8), grid: drift(p.grid, night ? 88 : 60, 6), air: drift(p.air, rain ? 20 : 45, 5) };
    }), 1500);
    return () => clearInterval(id);
  }, [engine, night, rain]);
  const rows = [['Traffic load', s.traffic, '%'], ['Grid demand', s.grid, '%'], ['Air quality index', s.air, ''], ['Frame rate', s.fps, ' fps']];
  return (
    <div className="stats">
      {rows.map(([k, v, u]) => (<div key={k}><span>{k}</span><b>{v}{u}</b></div>))}
    </div>
  );
}
