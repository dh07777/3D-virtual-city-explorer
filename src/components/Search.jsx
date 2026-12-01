import { useMemo, useState } from 'react';

export default function Search({ engine, onPick }) {
  const [q, setQ] = useState('');
  const hits = useMemo(() => {
    if (!engine || q.trim().length < 2) return [];
    const s = q.toLowerCase();
    return engine.data.infos.filter((i) => i.name.toLowerCase().includes(s) || i.districtName.toLowerCase().includes(s)).slice(0, 6);
  }, [engine, q]);
  return (
    <div className="search">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a building…" aria-label="Search buildings" />
      {hits.length > 0 && (
        <ul>{hits.map((i) => (
          <li key={i.id}><button onClick={() => { engine.selectById(i.id); onPick(i); setQ(''); }}>{i.name}<small>{i.districtName}</small></button></li>
        ))}</ul>
      )}
    </div>
  );
}
