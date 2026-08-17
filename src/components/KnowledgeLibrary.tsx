import { BookOpen, Search, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { ContourSketch, KnowledgeEntry, KnowledgeGroup } from '../content/knowledge';
import { KNOWLEDGE_ENTRIES, KNOWLEDGE_GROUP_LABEL, searchKnowledge } from '../content/knowledge';
import { useModalFocus } from '../hooks/useModalFocus';

const GROUP_ORDER: KnowledgeGroup[] = ['landform', 'map-work', 'navigation'];

/**
 * איור חתך קווי גובה. לצורת שטח הגדרה מילולית לבדה אינה מספיקה: ההבדל בין שלוחה
 * לערוץ הוא כיוון הקמירות של הקו, ואי אפשר להעביר אותו במילים.
 */
function ContourFigure({ sketch }: { sketch: ContourSketch }) {
  if (!sketch) return null;
  const paths: Record<Exclude<ContourSketch, null>, string[]> = {
    spur: ['M10 78 Q60 30 110 78', 'M10 94 Q60 50 110 94', 'M10 110 Q60 70 110 110'],
    gully: ['M10 78 Q60 122 110 78', 'M10 62 Q60 104 110 62', 'M10 46 Q60 86 110 46'],
    saddle: ['M18 34 Q60 74 102 34', 'M18 118 Q60 78 102 118', 'M6 24 Q60 84 114 24', 'M6 128 Q60 68 114 128'],
    summit: ['M60 76 m-42 0 a42 30 0 1 0 84 0 a42 30 0 1 0 -84 0', 'M60 76 m-26 0 a26 19 0 1 0 52 0 a26 19 0 1 0 -52 0', 'M60 76 m-11 0 a11 8 0 1 0 22 0 a11 8 0 1 0 -22 0'],
    depression: ['M60 76 m-42 0 a42 30 0 1 0 84 0 a42 30 0 1 0 -84 0', 'M60 76 m-22 0 a22 16 0 1 0 44 0 a22 16 0 1 0 -44 0', 'M18 76 l0 8', 'M40 50 l0 8', 'M80 50 l0 8', 'M102 76 l0 8', 'M40 102 l0 -8', 'M80 102 l0 -8'],
    ridge: ['M8 110 Q40 40 60 40 Q80 40 112 110', 'M8 126 Q40 56 60 56 Q80 56 112 126', 'M8 94 Q40 24 60 24 Q80 24 112 94'],
    slope: ['M8 40 L112 40', 'M8 62 L112 62', 'M8 90 L112 90', 'M8 126 L112 126'],
    cliff: ['M8 60 L112 60', 'M8 66 L112 66', 'M8 72 L112 72', 'M8 112 L112 112'],
  };
  return (
    <svg className="contour-figure" viewBox="0 0 120 152" role="img" aria-label="איור חתך קווי גובה">
      {paths[sketch].map((d) => <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth="2.2" />)}
    </svg>
  );
}

type KnowledgeLibraryProps = {
  onClose: () => void;
  /** מונח שנפתח מיד — כשנכנסים לספרייה מלחיצה על מונח בממשק */
  initialTermId?: string;
};

/**
 * ספריית הידע.
 *
 * נפתחת גם מתוך המשימה (מקש K) **בלי לעצור את הסימולציה**: הטיימר, המרחק
 * והטלמטריה ממשיכים לרוץ, בדיוק כמו בשטח שבו עצירה כדי לחשוב עולה זמן. זה גם
 * ההבדל בינה לבין ההדרכה, שהיא שכבה חוסמת.
 */
export function KnowledgeLibrary({ onClose, initialTermId }: KnowledgeLibraryProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(initialTermId ?? KNOWLEDGE_ENTRIES[0].id);
  useModalFocus(panelRef, true);

  const results = useMemo(() => searchKnowledge(query), [query]);
  const selected: KnowledgeEntry = results.find((entry) => entry.id === selectedId)
    ?? results[0]
    ?? KNOWLEDGE_ENTRIES[0];

  const grouped = GROUP_ORDER
    .map((group) => ({ group, entries: results.filter((entry) => entry.group === group) }))
    .filter((section) => section.entries.length > 0);

  return (
    <div className="library-layer" role="presentation">
      <section ref={panelRef} className="library-panel" role="dialog" aria-modal="true" aria-labelledby="library-title">
        <header className="tool-panel-header">
          <div>
            <span className="panel-kicker">שכבת ידע</span>
            <h2 id="library-title" data-modal-title tabIndex={-1}>ספריית הידע</h2>
          </div>
          <button className="close-button light" type="button" onClick={onClose} aria-label="סגירת ספריית הידע"><X size={22} /></button>
        </header>
        <div className="library-body">
          <aside className="library-index">
            <label className="library-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                value={query}
                placeholder="חיפוש מונח"
                aria-label="חיפוש מונח בספריית הידע"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {grouped.length === 0 && <p className="field-note">לא נמצא מונח מתאים.</p>}
            {grouped.map((section) => (
              <div key={section.group} className="library-group">
                <strong>{KNOWLEDGE_GROUP_LABEL[section.group]}</strong>
                <ul>
                  {section.entries.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        className={entry.id === selected.id ? 'library-term active' : 'library-term'}
                        aria-current={entry.id === selected.id}
                        onClick={() => setSelectedId(entry.id)}
                      >
                        {entry.term}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </aside>
          <article className="library-entry">
            <div className="library-entry-heading">
              <div>
                <span className="panel-kicker">{KNOWLEDGE_GROUP_LABEL[selected.group]}</span>
                <h3>{selected.term}</h3>
              </div>
              <BookOpen size={22} aria-hidden="true" />
            </div>
            {selected.verificationStatus === 'pending' && (
              <span className="draft-badge">טעון אימות · ההגדרה נוסחה פנימית ולא מול חומר הקורס</span>
            )}
            <p className="library-short">{selected.shortDefinition}</p>
            <div className="library-long">
              <ContourFigure sketch={selected.sketch} />
              <p>{selected.longExplanation}</p>
            </div>
            <p className="field-note">
              הספרייה נפתחת גם באמצע ניווט במקש <kbd>K</kbd>, והשעון והמרחק ממשיכים לרוץ בזמן שהיא פתוחה.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
