import { LocateFixed, Map as MapIcon, RotateCcw, Satellite, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MissionConfig, WorldPoint } from '../types';
import { azimuthBetween, distanceBetween, mapToWorld, worldToMap } from '../engine/coordinates';
import { terrainHeight, terrainSlopeDegrees } from '../engine/terrain';

type MapPanelProps = {
  mission: MissionConfig;
  route: WorldPoint[];
  playerPosition: WorldPoint;
  heading: number;
  onAddPoint: (point: WorldPoint) => void;
  onClear: () => void;
  onConnectGoal: () => void;
  onClose: () => void;
};

const MAP_SIZE = 700;

function rotatePoint(x: number, y: number, angle: number, inverse = false) {
  const radians = (inverse ? -angle : angle) * Math.PI / 180;
  const cx = MAP_SIZE / 2;
  const cy = MAP_SIZE / 2;
  const dx = x - cx;
  const dy = y - cy;
  return {
    x: cx + dx * Math.cos(radians) - dy * Math.sin(radians),
    y: cy + dx * Math.sin(radians) + dy * Math.cos(radians),
  };
}

export function MapPanel({ mission, route, playerPosition, heading, onAddPoint, onClear, onConnectGoal, onClose }: MapPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [layer, setLayer] = useState<'topographic' | 'aerial'>('topographic');
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const base = document.createElement('canvas');
    base.width = MAP_SIZE;
    base.height = MAP_SIZE;
    const baseContext = base.getContext('2d');
    if (!baseContext) return;

    const cell = 4;
    for (let y = 0; y < MAP_SIZE; y += cell) {
      for (let x = 0; x < MAP_SIZE; x += cell) {
        const world = mapToWorld(x + cell / 2, y + cell / 2, MAP_SIZE, MAP_SIZE);
        const height = terrainHeight(world.x, world.z);
        const slope = terrainSlopeDegrees(world.x, world.z);
        if (layer === 'topographic') {
          const tone = Math.max(0, Math.min(1, (height + 35) / 130));
          const r = Math.round(201 - tone * 55 - Math.min(25, slope * 0.35));
          const g = Math.round(190 - tone * 47 - Math.min(18, slope * 0.2));
          const b = Math.round(151 - tone * 32);
          const contour = Math.abs(((height + 200) % 10) - 5) > 4.2;
          baseContext.fillStyle = contour ? `rgb(${r - 34},${g - 31},${b - 24})` : `rgb(${r},${g},${b})`;
        } else {
          const shade = Math.max(0, Math.min(1, (height + 30) / 120));
          const variation = Math.sin(x * 0.19 + y * 0.13) * 5;
          baseContext.fillStyle = `rgb(${Math.round(91 + shade * 42 + variation)},${Math.round(102 + shade * 35 + variation)},${Math.round(69 + shade * 24)})`;
        }
        baseContext.fillRect(x, y, cell, cell);
      }
    }

    ctx.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
    ctx.fillStyle = '#283128';
    ctx.fillRect(0, 0, MAP_SIZE, MAP_SIZE);
    ctx.save();
    ctx.translate(MAP_SIZE / 2, MAP_SIZE / 2);
    ctx.rotate(rotation * Math.PI / 180);
    ctx.translate(-MAP_SIZE / 2, -MAP_SIZE / 2);
    ctx.drawImage(base, 0, 0);

    const trail = [
      { x: -480, z: 365 }, { x: -330, z: 300 }, { x: -155, z: 205 },
      { x: -35, z: 80 }, { x: 95, z: -85 }, { x: 285, z: -250 }, { x: 470, z: -335 },
    ];
    ctx.beginPath();
    trail.forEach((point, index) => {
      const mapped = worldToMap(point, MAP_SIZE, MAP_SIZE);
      if (index === 0) ctx.moveTo(mapped.x, mapped.y); else ctx.lineTo(mapped.x, mapped.y);
    });
    ctx.strokeStyle = layer === 'topographic' ? 'rgba(105,75,49,.64)' : 'rgba(220,200,151,.58)';
    ctx.lineWidth = 5;
    ctx.setLineDash([12, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (route.length > 1) {
      ctx.beginPath();
      route.forEach((point, index) => {
        const mapped = worldToMap(point, MAP_SIZE, MAP_SIZE);
        if (index === 0) ctx.moveTo(mapped.x, mapped.y); else ctx.lineTo(mapped.x, mapped.y);
      });
      ctx.strokeStyle = '#d06f45';
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    route.forEach((point, index) => {
      const mapped = worldToMap(point, MAP_SIZE, MAP_SIZE);
      ctx.beginPath();
      ctx.arc(mapped.x, mapped.y, index === 0 ? 9 : 8, 0, Math.PI * 2);
      ctx.fillStyle = index === 0 ? '#172019' : '#f3e5c1';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#d06f45';
      ctx.stroke();
      ctx.fillStyle = index === 0 ? '#f3e5c1' : '#172019';
      ctx.font = 'bold 12px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(index === 0 ? 'ה' : String(index), mapped.x, mapped.y + 0.5);
    });

    const goal = worldToMap(mission.goal, MAP_SIZE, MAP_SIZE);
    ctx.beginPath();
    ctx.arc(goal.x, goal.y, 13, 0, Math.PI * 2);
    ctx.strokeStyle = '#f4e3b6';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(goal.x, goal.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#f4e3b6';
    ctx.fill();

    const player = worldToMap(playerPosition, MAP_SIZE, MAP_SIZE);
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(heading * Math.PI / 180);
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(9, 11);
    ctx.lineTo(0, 7);
    ctx.lineTo(-9, 11);
    ctx.closePath();
    ctx.fillStyle = '#f0dfb5';
    ctx.strokeStyle = '#172019';
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#172019';
    ctx.font = 'bold 17px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('צ', MAP_SIZE / 2, 28);
    ctx.beginPath();
    ctx.moveTo(MAP_SIZE / 2, 34);
    ctx.lineTo(MAP_SIZE / 2 - 6, 48);
    ctx.lineTo(MAP_SIZE / 2 + 6, 48);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(22,29,23,.82)';
    ctx.fillRect(26, MAP_SIZE - 48, 96, 25);
    ctx.fillStyle = '#f5e6be';
    ctx.fillRect(36, MAP_SIZE - 36, 70, 3);
    ctx.font = '12px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('100 מ׳', 72, MAP_SIZE - 40);
  }, [heading, layer, mission.goal, playerPosition, rotation, route]);

  const handleMapClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const displayX = (event.clientX - rect.left) / rect.width * MAP_SIZE;
    const displayY = (event.clientY - rect.top) / rect.height * MAP_SIZE;
    const unrotated = rotatePoint(displayX, displayY, rotation, true);
    onAddPoint(mapToWorld(unrotated.x, unrotated.y, MAP_SIZE, MAP_SIZE));
  };

  const segments = route.slice(1).map((point, index) => ({
    distance: distanceBetween(route[index], point),
    azimuth: azimuthBetween(route[index], point),
  }));

  return (
    <div className="tool-panel map-panel" role="dialog" aria-modal="true" aria-labelledby="map-title">
      <header className="tool-panel-header">
        <div><span className="panel-kicker">כלי תכנון</span><h2 id="map-title">מפת המשימה</h2></div>
        <button className="close-button light" type="button" onClick={onClose} aria-label="סגירת מפה"><X size={22} /></button>
      </header>
      <div className="map-workspace">
        <aside className="map-sidebar">
          <div className="segmented-control" aria-label="שכבת מפה">
            <button className={layer === 'topographic' ? 'active' : ''} type="button" onClick={() => setLayer('topographic')}><MapIcon size={17} /> טופוגרפית</button>
            <button className={layer === 'aerial' ? 'active' : ''} type="button" onClick={() => setLayer('aerial')}><Satellite size={17} /> תצלום אוויר</button>
          </div>
          <section className="map-instructions">
            <span className="step-index">01</span>
            <div><strong>סמנו ציר</strong><p>לחצו על המפה כדי להוסיף נקודות מעבר. המסלול נשמר בין שתי השכבות.</p></div>
          </section>
          <section className="map-instructions">
            <span className="step-index">02</span>
            <div><strong>הצפינו את המפה</strong><p>סובבו את המפה כך שתתאים לכיוון העמידה שלכם בשטח.</p></div>
          </section>
          <label className="field-label" htmlFor="map-rotation">סיבוב מפה: {Math.round(rotation)}°</label>
          <input id="map-rotation" className="range-input" type="range" min="-180" max="180" value={rotation} onChange={(event) => setRotation(Number(event.target.value))} />
          <div className="map-action-grid">
            <button type="button" onClick={() => setRotation(-heading)}><LocateFixed size={17} /> הצפן לפי הכיוון</button>
            <button type="button" onClick={() => setRotation(0)}><RotateCcw size={17} /> צפון למעלה</button>
            <button type="button" onClick={onClear}><Trash2 size={17} /> מחיקת ציר</button>
            <button type="button" onClick={onConnectGoal}><MapIcon size={17} /> חיבור ליעד</button>
          </div>
          <div className="segment-summary">
            <strong>{segments.length} מקטעים</strong>
            {segments.length === 0 ? <p>עדיין לא סומן ציר.</p> : segments.map((segment, index) => (
              <div className="segment-row" key={`${index}-${segment.distance}`}><span>מקטע {index + 1}</span><b>{Math.round(segment.distance)} מ׳ · {Math.round(segment.azimuth)}°</b></div>
            ))}
          </div>
        </aside>
        <div className="map-canvas-wrap">
          <canvas ref={canvasRef} width={MAP_SIZE} height={MAP_SIZE} onClick={handleMapClick} aria-label="מפה אינטראקטיבית לתכנון מסלול" />
          <span className="map-hint">לחיצה מוסיפה נקודת מעבר</span>
        </div>
      </div>
      <footer className="tool-panel-footer">
        <span>המיקום מוצג רק במשימת הלימוד הראשונה</span>
        <button className="primary-button" type="button" onClick={onClose}>שמירת הציר ויציאה לשטח</button>
      </footer>
    </div>
  );
}
