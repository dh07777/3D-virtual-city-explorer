import { useEffect, useRef } from 'react';

const COL = { downtown: '#6fd6ff', tech: '#7d95ff', residential: '#ffc46b', harbor: '#ff6fe0', park: '#5dffa8' };
const SIZE = 240, RANGE = 140; // world ±140 → canvas

export default function Minimap({ engine }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!engine) return;
    const cv = ref.current, ctx = cv.getContext('2d'), k = SIZE / (RANGE * 2);
    const X = (x) => (x + RANGE) * k, Z = (z) => (z + RANGE) * k;
    const { data } = engine;

    // static layer, drawn once
    const base = document.createElement('canvas'); base.width = base.height = SIZE;
    const b = base.getContext('2d');
    b.fillStyle = '#07101c'; b.fillRect(0, 0, SIZE, SIZE);
    b.strokeStyle = '#26324a'; b.lineWidth = 8 * k;
    for (let r = -120; r <= 120; r += 30) { b.beginPath(); b.moveTo(X(-124), Z(r)); b.lineTo(X(124), Z(r)); b.moveTo(X(r), Z(-124)); b.lineTo(X(r), Z(124)); b.stroke(); }
    data.parks.forEach((p) => { b.fillStyle = '#1d5a3c'; b.fillRect(X(p.x - 11), Z(p.z - 11), 22 * k, 22 * k); });
    data.water.forEach((p) => { b.fillStyle = '#0d4f80'; b.fillRect(X(p.x - 10.5), Z(p.z - 10.5), 21 * k, 21 * k); });
    data.buildings.forEach((q) => { b.fillStyle = COL[q.district]; b.globalAlpha = 0.45 + Math.min(q.h / 150, 0.55); b.fillRect(X(q.x - q.w / 2), Z(q.z - q.d / 2), q.w * k, q.d * k); });
    b.globalAlpha = 1;
    data.locations.forEach((l) => { b.fillStyle = l.color; b.beginPath(); b.arc(X(l.center[0]), Z(l.center[1]), 3, 0, 7); b.fill(); });

    let raf;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      ctx.drawImage(base, 0, 0);
      ctx.fillStyle = '#fff';
      engine.cars.forEach((c) => ctx.fillRect(X(c.x) - 0.8, Z(c.z) - 0.8, 1.6, 1.6));
      const v = engine.getView(), cx = X(v.camX), cz = Z(v.camZ);
      ctx.fillStyle = 'rgba(0,229,255,0.22)'; ctx.beginPath(); ctx.moveTo(cx, cz);
      ctx.arc(cx, cz, 56, Math.PI / 2 - v.yaw - 0.55, Math.PI / 2 - v.yaw + 0.55); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 1.5; ctx.strokeRect(X(v.tx) - 5, Z(v.tz) - 5, 10, 10);
      ctx.fillStyle = '#00e5ff'; ctx.beginPath(); ctx.arc(cx, cz, 3, 0, 7); ctx.fill();
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [engine]);

  const click = (e) => {
    const r = ref.current.getBoundingClientRect();
    engine.flyToXZ(((e.clientX - r.left) / r.width) * RANGE * 2 - RANGE, ((e.clientY - r.top) / r.height) * RANGE * 2 - RANGE);
  };
  return <canvas ref={ref} width={SIZE} height={SIZE} className="minimap" onClick={click} aria-label="Minimap – click to travel" />;
}
