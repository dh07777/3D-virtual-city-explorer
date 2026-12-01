import { useEffect, useRef } from 'react';
import gsap from 'gsap';

export default function InfoPanel({ info, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    gsap.fromTo(ref.current, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out' });
    gsap.fromTo(ref.current.querySelectorAll('.bar i'), { scaleX: 0 }, { scaleX: 1, duration: 0.8, delay: 0.2, ease: 'power2.out' });
  }, [info.id]);

  const rows = [
    ['Height', `${info.heightM} m · ${info.floors} floors`],
    ['District', info.districtName],
    ['Completed', info.built],
    ['Power draw', `${info.power.toLocaleString()} kW`],
    ['Energy source', info.energy],
    ['Efficiency', info.efficiency],
  ];
  return (
    <aside className="info" ref={ref} aria-live="polite">
      <button className="close" onClick={onClose} aria-label="Close building details">✕</button>
      <h2>{info.name}</h2>
      <p className="type">{info.type}</p>
      <dl>{rows.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}</dl>
      <div className="meter"><span>Occupancy <b>{info.occupancy}%</b></span><div className="bar"><i style={{ width: `${info.occupancy}%` }} /></div></div>
    </aside>
  );
}
