import { X } from 'lucide-react';

type CompassPanelProps = {
  heading: number;
  magneticDeclination: number;
  onClose: () => void;
};

const cardinal = (heading: number) => {
  const directions = ['צפון', 'צפון־מזרח', 'מזרח', 'דרום־מזרח', 'דרום', 'דרום־מערב', 'מערב', 'צפון־מערב'];
  return directions[Math.round(heading / 45) % 8];
};

export function CompassPanel({ heading, magneticDeclination, onClose }: CompassPanelProps) {
  const roundedHeading = Math.round(heading) % 360;
  return (
    <div className="floating-tool compass-tool" role="dialog" aria-modal="true" aria-labelledby="compass-title">
      <header>
        <div><span className="panel-kicker">צפון מגנטי</span><h2 id="compass-title">מצפן</h2></div>
        <button className="close-button" type="button" onClick={onClose} aria-label="סגירת מצפן"><X size={21} /></button>
      </header>
      <div className="compass-bezel" aria-label={`כיוון נוכחי ${roundedHeading} מעלות, ${cardinal(roundedHeading)}`}>
        <div className="compass-lubber"><span /></div>
        <svg className="compass-dial" viewBox="0 0 320 320" style={{ transform: `rotate(${-heading}deg)` }} aria-hidden="true">
          <circle cx="160" cy="160" r="145" fill="#ede3cc" stroke="#9e8e6e" strokeWidth="3" />
          <circle cx="160" cy="160" r="125" fill="none" stroke="#b9a98b" strokeWidth="1" />
          {Array.from({ length: 72 }, (_, index) => {
            const angle = index * 5;
            const major = angle % 30 === 0;
            const radians = (angle - 90) * Math.PI / 180;
            const inner = major ? 112 : 120;
            return (
              <line
                key={angle}
                x1={160 + Math.cos(radians) * inner}
                y1={160 + Math.sin(radians) * inner}
                x2={160 + Math.cos(radians) * 137}
                y2={160 + Math.sin(radians) * 137}
                stroke="#2c332c"
                strokeWidth={major ? 2.5 : 1}
              />
            );
          })}
          {Array.from({ length: 12 }, (_, index) => {
            const angle = index * 30;
            const radians = (angle - 90) * Math.PI / 180;
            const label = angle === 0 ? 'צ' : angle === 90 ? 'מ' : angle === 180 ? 'ד' : angle === 270 ? 'ע' : String(angle);
            return (
              <text key={angle} x={160 + Math.cos(radians) * 96} y={165 + Math.sin(radians) * 96} textAnchor="middle" fill={angle === 0 ? '#a24332' : '#30382f'} fontSize={angle % 90 === 0 ? 20 : 12} fontWeight="700" transform={`rotate(${angle} ${160 + Math.cos(radians) * 96} ${165 + Math.sin(radians) * 96})`}>{label}</text>
            );
          })}
          <polygon points="160,45 151,160 169,160" fill="#ad4939" />
          <polygon points="160,275 151,160 169,160" fill="#374238" />
          <circle cx="160" cy="160" r="11" fill="#b69b6b" stroke="#514632" strokeWidth="3" />
        </svg>
      </div>
      <div className="compass-readout">
        <strong>{String(roundedHeading).padStart(3, '0')}°</strong>
        <span>{cardinal(roundedHeading)}</span>
      </div>
      <p className="tool-note">סטיית הצפון המגנטי במפה: {magneticDeclination > 0 ? '+' : ''}{magneticDeclination}°. המצפן אינו מצביע אל היעד.</p>
    </div>
  );
}
