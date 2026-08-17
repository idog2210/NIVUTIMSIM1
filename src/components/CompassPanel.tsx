import { GripHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AzimuthSight } from '../types';
import {
  HEADING_ARROW_HALF_WIDTH_DEGREES,
  NEEDLE_SETTLE_SECONDS,
  cardinalName,
  degreesToMils,
  type CompassUnits,
} from '../engine/compass';
import { gridToMagnetic, normalizeAzimuth, smallestAngleDifference } from '../engine/coordinates';
import { useModalFocus } from '../hooks/useModalFocus';
import { Degrees, Meters } from './Measure';

/*
 * קבועי המצפן, ההמרה לאלפיות ושמות רוחות השמיים יושבים ב־src/engine/compass.ts:
 * הם חשבון שנבדק בבדיקות, ורכיב תצוגה אינו המקום שממנו מייצאים חשבון.
 */
export type { CompassUnits } from '../engine/compass';

type CompassPanelProps = {
  /** אזימוט הרשת של ציר ההליכה, כפי שהמנוע מודד אותו */
  heading: number;
  /** הפרש הצפונים בגזרה, במעלות. חיובי = צפון מגנטי ממזרח לצפון הרשת */
  declinationDegrees: number;
  /** true בשטח: המצפן שקוף, ניתן לגרירה מעל בד המפה, ואינו מודאלי */
  docked: boolean;
  /** האזימוט שנקבע על הטבעת. מוחזק מחוץ לרכיב כדי שיישמר בין פתיחות */
  bezel: number;
  units: CompassUnits;
  /** במשימות מדורגות הקריאה המספרית נסגרת: המכשיר נמדד, לא המסך */
  showDigitalReadout: boolean;
  /** גיליון המדידות שנלקחו אל עוגנים — הבסיס לחיתוך במפה */
  sights: AzimuthSight[];
  onBezelChange: (value: number) => void;
  onUnitsChange: (units: CompassUnits) => void;
  onClose: () => void;
};

export function CompassPanel({
  heading,
  declinationDegrees,
  docked,
  bezel,
  units,
  showDigitalReadout,
  sights,
  onBezelChange,
  onUnitsChange,
  onClose,
}: CompassPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalFocus(panelRef, !docked);

  /**
   * גרירה מעל בד המפה. הפעולה הפיזית שהקורס מלמד היא הנחת המצפן על הגיליון
   * ויישור קווי ההצפנה שבבסיסו לצפון המפה.
   */
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const bezelDragRef = useRef<number | null>(null);
  const bezelSvgRef = useRef<SVGSVGElement>(null);

  /**
   * המצפן הוא מכשיר מגנטי, ולכן הקריאה שהוא מציג היא האזימוט המגנטי — לא אזימוט
   * הרשת שהמנוע מודד.
   */
  const magneticHeading = gridToMagnetic(heading, declinationDegrees);

  /** מחט שמתייצבת ולא נצמדת: אינטרפולציה מעריכית אל הכיוון האמיתי */
  const [displayHeading, setDisplayHeading] = useState(magneticHeading);
  const displayRef = useRef(magneticHeading);
  const targetRef = useRef(magneticHeading);
  targetRef.current = magneticHeading;

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const delta = Math.min(0.1, (now - last) / 1000);
      last = now;
      const difference = ((targetRef.current - displayRef.current + 540) % 360) - 180;
      const blend = 1 - Math.exp(-delta / NEEDLE_SETTLE_SECONDS);
      displayRef.current = normalizeAzimuth(displayRef.current + difference * blend);
      setDisplayHeading(displayRef.current);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const startDrag = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (!docked) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  }, [docked, offset.x, offset.y]);

  const moveDrag = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setOffset({
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY),
    });
  }, []);

  const endDrag = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  }, []);

  /** סיבוב הטבעת בגרירה: הזווית נמדדת מול מרכז ה־viewBox */
  const bezelFromPointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const svg = bezelSvgRef.current;
    if (!svg) return bezel;
    const rect = svg.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    return Math.round(normalizeAzimuth((Math.atan2(dx, -dy) * 180) / Math.PI));
  };

  const needleOffset = smallestAngleDifference(displayHeading, bezel);
  const onCourse = needleOffset <= HEADING_ARROW_HALF_WIDTH_DEGREES;
  const roundedHeading = Math.round(displayHeading) % 360;
  const roundedBezel = Math.round(bezel);
  const roundedOffset = Math.round(needleOffset);

  return (
    <div
      ref={panelRef}
      className={docked ? 'floating-tool compass-tool docked' : 'floating-tool compass-tool'}
      role="dialog"
      aria-modal={docked ? undefined : true}
      aria-labelledby="compass-title"
      style={docked ? { transform: `translate(${offset.x}px, ${offset.y}px)` } : undefined}
    >
      <header
        className={docked ? 'draggable' : undefined}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div>
          <span className="panel-kicker">{docked && <GripHorizontal size={13} aria-hidden="true" />} אזימוט מגנטי</span>
          <h2 id="compass-title" data-modal-title tabIndex={-1}>מצפן</h2>
        </div>
        <button className="close-button" type="button" onClick={onClose} aria-label="סגירת מצפן"><X size={21} /></button>
      </header>
      {docked && <p className="tool-note compass-drag-hint">גררו את הכותרת כדי להניח את המצפן על גיליון המפה, ויישרו את קווי ההצפנה שבבסיס לצפון הגיליון.</p>}
      <div className="compass-bezel" role="img" aria-label={`אזימוט מגנטי ${roundedHeading} מעלות, ${cardinalName(roundedHeading)}`}>
        {/* קווי ההצפנה שבבסיס המצפן — מקבילות שמניחים על צפון הגיליון. */}
        <svg className="compass-baseplate" viewBox="0 0 320 320" aria-hidden="true">
          {[80, 106, 132, 158, 184, 210, 240].map((x) => (
            <line key={x} x1={x} y1="34" x2={x} y2="286" stroke="rgba(46,58,44,.32)" strokeWidth="1.4" />
          ))}
          <line x1="160" y1="24" x2="160" y2="296" stroke="rgba(150,60,40,.5)" strokeWidth="2.4" />
        </svg>
        <div className="compass-lubber"><span /></div>
        <svg className="compass-dial" viewBox="0 0 320 320" style={{ transform: `rotate(${-displayHeading}deg)` }} aria-hidden="true">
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
            // קיצורי רוחות השמיים בעברית: צ / מז / ד / מע.
            const label = angle === 0 ? 'צ' : angle === 90 ? 'מז' : angle === 180 ? 'ד' : angle === 270 ? 'מע' : String(angle);
            return (
              <text key={angle} x={160 + Math.cos(radians) * 96} y={165 + Math.sin(radians) * 96} textAnchor="middle" fill={angle === 0 ? '#a24332' : '#30382f'} fontSize={angle % 90 === 0 ? 20 : 12} fontWeight="700" transform={`rotate(${angle} ${160 + Math.cos(radians) * 96} ${165 + Math.sin(radians) * 96})`}>{label}</text>
            );
          })}
          <polygon points="160,45 151,160 169,160" fill="#ad4939" />
          <polygon points="160,275 151,160 169,160" fill="#374238" />
          <circle cx="160" cy="160" r="11" fill="#b69b6b" stroke="#514632" strokeWidth="3" />
        </svg>
        {/* הטבעת המסתובבת עם חץ ההכוונה. היא **אינה** מסתובבת עם החוגה: החניך
            קובע עליה אזימוט, ואז מסתובב עד שהמחט נכנסת אל תוך החץ. */}
        <svg
          ref={bezelSvgRef}
          className="compass-ring"
          viewBox="0 0 320 320"
          onPointerDown={(event) => { bezelDragRef.current = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); onBezelChange(bezelFromPointer(event)); }}
          onPointerMove={(event) => { if (bezelDragRef.current === event.pointerId) onBezelChange(bezelFromPointer(event)); }}
          onPointerUp={(event) => { if (bezelDragRef.current === event.pointerId) bezelDragRef.current = null; }}
          onPointerCancel={() => { bezelDragRef.current = null; }}
        >
          <g transform={`rotate(${bezel} 160 160)`}>
            <rect x="146" y="18" width="28" height="126" fill="none" stroke={onCourse ? '#3f6b3a' : '#a24332'} strokeWidth="4" rx="4" />
            <line x1="152" y1="24" x2="152" y2="138" stroke={onCourse ? '#3f6b3a' : '#a24332'} strokeWidth="2" />
            <line x1="168" y1="24" x2="168" y2="138" stroke={onCourse ? '#3f6b3a' : '#a24332'} strokeWidth="2" />
            <polygon points="160,6 150,24 170,24" fill={onCourse ? '#3f6b3a' : '#a24332'} />
          </g>
        </svg>
      </div>
      <div className="compass-bezel-controls">
        <label className="field-label" htmlFor="compass-bezel">אזימוט על הטבעת</label>
        <input
          id="compass-bezel"
          className="number-input"
          type="number"
          min={0}
          max={359}
          value={roundedBezel}
          onChange={(event) => onBezelChange(normalizeAzimuth(Number(event.target.value)))}
        />
        <div className="segmented-control compact" role="radiogroup" aria-label="יחידות">
          {(['degrees', 'mils'] as const).map((option) => (
            <button
              key={option} type="button" role="radio" aria-checked={units === option}
              className={units === option ? 'active' : ''} onClick={() => onUnitsChange(option)}
            >
              {option === 'degrees' ? 'מעלות' : 'אלפיות'}
            </button>
          ))}
        </div>
      </div>
      <output className="compass-readout">
        {showDigitalReadout ? (
          <>
            <strong><Degrees value={roundedHeading} pad /></strong>
            {units === 'mils' && <strong className="mils-readout"><bdi>{degreesToMils(roundedHeading)} מ״ל</bdi></strong>}
            <span>{cardinalName(roundedHeading)}</span>
          </>
        ) : (
          <span>{onCourse ? 'המחט בתוך החץ' : 'סובבו עד שהמחט תיכנס לחץ ההכוונה'}</span>
        )}
      </output>
      <p className="tool-note">
        הטבעת נשמרת על <Degrees value={roundedBezel} pad />
        {units === 'mils' && <> (<bdi>{degreesToMils(bezel)} מ״ל</bdi>)</>} —
        {onCourse ? ' אתם על הכיוון.' : ` סטייה של ${roundedOffset}° מהכיוון שנקבע.`}
      </p>
      {/*
        גיליון המדידות. מדידת אזימוט אל פרט שטח נראה היא הפעולה שממנה נבנה חיתוך
        אחורי, וקודם לכן המצפן לא ידע לעשות אותה כלל: הוא הציג רק את הכיוון שאליו
        החניך פונה, ולכן «איפה אני» נענתה על ידי חץ מיקום חי במקום על ידי החניך.
      */}
      <div className="compass-sights">
        <strong>מדידות אל עוגנים</strong>
        {sights.length === 0 ? (
          <p className="tool-note">
            כוונו את הרטיקל אל עוגן מזוהה בשטח ולחצו <kbd>T</kbd>. שתי מדידות מייצרות חיתוך,
            שלוש מייצרות משולש שגיאה.
          </p>
        ) : (
          <ul>
            {sights.map((sight, index) => (
              <li key={`${sight.landmarkId}-${sight.t}-${index}`}>
                <b>{sight.landmarkLabel}</b>
                <span><Degrees value={sight.magneticAzimuth} pad /> מגנטי · טווח <Meters value={sight.rangeMeters} /></span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="tool-note">
        הפרש הצפונים במשימה זו: {declinationDegrees > 0 ? '+' : ''}<Degrees value={declinationDegrees} /> —
        הצפון המגנטי {declinationDegrees >= 0 ? 'ממזרח' : 'ממערב'} לצפון הרשת.
        {' '}<strong>מאזימוט מפה לאזימוט מצפן — הפחיתו <Degrees value={Math.abs(declinationDegrees)} />; ממצפן למפה — הוסיפו אותן.</strong>
      </p>
      <p className="tool-note">
        המצפן מראה לאן אתם פונים. הקריאה היא של <strong>ציר ההליכה</strong>: המצפן מוצמד לגוף
        ואינו מסתובב עם הראש. ⚠️ קונבנציית האלפיות וקיצורי רוחות השמיים לא אומתו מול חומר הקורס.
      </p>
    </div>
  );
}
