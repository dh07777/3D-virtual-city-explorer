import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import CityEngine from './city/CityEngine.js';
import { LOCATIONS } from './data/locations.js';
import Minimap from './components/Minimap.jsx';
import InfoPanel from './components/InfoPanel.jsx';
import Stats from './components/Stats.jsx';
import Search from './components/Search.jsx';

export default function App() {
  const mountRef = useRef(null);
  const splashRef = useRef(null);
  const [engine, setEngine] = useState(null);
  const [night, setNight] = useState(true);
  const [loc, setLoc] = useState(0);
  const [selected, setSelected] = useState(null);
  const [hover, setHover] = useState(null);
  const [auto, setAuto] = useState(false);
  const [cycle, setCycle] = useState(false);
  const [rain, setRain] = useState(false);
  const [street, setStreet] = useState(false);
  const [quality, setQuality] = useState('high');
  const [tools, setTools] = useState(false);

  useEffect(() => {
    const e = new CityEngine(mountRef.current, { onSelect: setSelected, onHover: setHover });
    setEngine(e); setQuality(e.quality);
    e.intro();
    gsap.to(splashRef.current, { opacity: 0, duration: 1, delay: 0.4, onComplete: () => (splashRef.current.style.display = 'none') });
    return () => e.dispose();
  }, []);

  const goto = (i) => { setLoc(i); setSelected(null); engine.clearSelection(); engine.flyToLocation(i); setTools(false); };
  const toggleNight = () => { if (cycle) { engine.setCycle(false); setCycle(false); } engine.setNight(!night); setNight(!night); };
  const toggleCycle = () => { const c = !cycle; const n = engine.setCycle(c); setCycle(c); setNight(n); };
  const toggleAuto = () => { engine.setAutoRotate(!auto); setAuto(!auto); };
  const toggleRain = () => { engine.setRain(!rain); setRain(!rain); };
  const toggleStreet = () => { engine.setStreet(!street); setStreet(!street); };
  const close = () => { setSelected(null); engine.clearSelection(); };
  const pickQuality = (q) => { engine.setQuality(q); setQuality(q); };
  const place = LOCATIONS[loc];

  // keep the day/night label in sync while the automatic cycle runs
  useEffect(() => {
    if (!cycle || !engine) return;
    const id = setInterval(() => setNight(engine.night), 1000);
    return () => clearInterval(id);
  }, [cycle, engine]);

  return (
    <div className={`app ${night ? 'night' : 'day'}`} style={{ '--loc': place.color }}>
      <div className="viewport" ref={mountRef} />

      <header className="brand">
        <h1>Nexus City</h1>
        <p>{place.name}<span> · {place.tag}</span></p>
      </header>

      <nav className="locations" aria-label="City locations">
        {LOCATIONS.map((l, i) => (
          <button key={l.id} className={i === loc ? 'active' : ''} style={{ '--c': l.color }} onClick={() => goto(i)}>
            <i /><b>{l.name}</b><small>{l.tag}</small>
          </button>
        ))}
      </nav>

      <section className={`tools ${tools ? 'open' : ''}`} aria-label="City tools">
        <Search engine={engine} onPick={(i) => { setSelected(i); setTools(false); }} />
        <div className="chips">
          <button className={cycle ? 'on' : ''} onClick={toggleCycle}>Auto day/night</button>
          <button className={rain ? 'on' : ''} onClick={toggleRain}>Rain</button>
          <button className={street ? 'on' : ''} onClick={toggleStreet}>Street view</button>
        </div>
        <div className="quality" role="group" aria-label="Graphics quality">
          {['low', 'medium', 'high'].map((q) => (<button key={q} className={quality === q ? 'on' : ''} onClick={() => pickQuality(q)}>{q}</button>))}
        </div>
        <Stats engine={engine} night={night} rain={rain} />
      </section>

      {selected ? <InfoPanel info={selected} onClose={close} /> : (
        <aside className="place-card"><h2>{place.name}</h2><p>{place.desc}</p><p className="hint">Tap or click any building to inspect it.</p></aside>
      )}

      <div className="minimap-wrap"><Minimap engine={engine} /></div>

      <div className="toolbar" role="toolbar" aria-label="Camera controls">
        <button onClick={() => engine.zoom(0.7)} aria-label="Zoom in">＋</button>
        <button onClick={() => engine.zoom(1.4)} aria-label="Zoom out">－</button>
        <button onClick={toggleAuto} className={auto ? 'on' : ''}>{auto ? 'Stop' : 'Orbit'}</button>
        <button onClick={() => { engine.resetView(); setStreet(false); }}>Reset</button>
        <button className="menu" onClick={() => setTools(!tools)}>Tools</button>
        <button onClick={toggleNight} className="mode">{night ? '☀ Day' : '☾ Night'}</button>
      </div>
      <p className="keys">Drag to rotate · scroll to zoom · right-drag or WASD to move</p>

      {hover && !selected && <div className="tip" style={{ left: hover.x + 14, top: hover.y + 14 }}>{hover.name}</div>}
      <div className="splash" ref={splashRef}><span>Nexus City</span><em>Initialising smart-city grid…</em></div>
    </div>
  );
}
