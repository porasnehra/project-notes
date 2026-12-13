import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { getPrintPayload } from '../core/storage';
import { MathBlock } from '../sidepanel/components/MathBlock';
import type { PrintPreferences, StudyGuide } from '../types/notes';

export function PrintApp() {
  const [guide, setGuide] = useState<StudyGuide | null>(null);
  const [prefs, setPrefs] = useState<PrintPreferences>({
    density: 'spacious',
    monochrome: false,
  });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getPrintPayload().then((payload) => {
      if (payload) {
        setGuide(payload.guide);
        setPrefs(payload.preferences);
      }
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    if (!loaded || !guide) {
      return;
    }
    let cancelled = false;
    const waitForReadyAndPrint = async () => {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      const images = Array.from(document.querySelectorAll('img'));
      await Promise.all(
        images.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
              })
        )
      );
      if (!cancelled) {
        window.setTimeout(() => {
          if (!cancelled) {
            window.print();
          }
        }, 150);
      }
    };
    waitForReadyAndPrint();
    return () => {
      cancelled = true;
    };
  }, [loaded, guide]);

  if (!loaded) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Preparing A4 study guide...
      </div>
    );
  }

  if (!guide) {
    return (
      <div className="mx-auto mt-12 max-w-lg rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs">
        <h1 className="text-base font-bold text-slate-900">No Study Notes Ready</h1>
        <p className="mt-2 text-xs text-slate-600">
          Generate study notes from the LectureSnap AI side panel first, then click Export PDF.
        </p>
      </div>
    );
  }

  const isCompact = prefs.density === 'compact';
  const isMono = prefs.monochrome;
  const formattedDate = new Date(guide.generatedAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-4">
      <div className="no-print mx-auto mb-5 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-slate-800">A4 Export Options:</span>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setPrefs((p) => ({ ...p, density: 'compact' }))}
              className={`rounded-md px-2.5 py-1 font-medium ${
                isCompact ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Compact
            </button>
            <button
              type="button"
              onClick={() => setPrefs((p) => ({ ...p, density: 'spacious' }))}
              className={`rounded-md px-2.5 py-1 font-medium ${
                !isCompact ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Spacious
            </button>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isMono}
              onChange={(e) => setPrefs((p) => ({ ...p, monochrome: e.target.checked }))}
              className="accent-slate-900"
            />
            Black &amp; White Print
          </label>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Printer className="h-3.5 w-3.5" />
          Save as PDF / Print
        </button>
      </div>

      <div
        className={`print-sheet mx-auto max-w-[210mm] rounded-xl border border-slate-200 bg-white shadow-sm ${
          isCompact ? 'p-6 space-y-4' : 'p-8 space-y-6'
        }`}
      >
        <header
          className={`print-avoid-break border-b-2 pb-4 ${
            isMono ? 'border-black' : 'border-indigo-600'
          }`}
        >
          <div
            className={`text-[10px] font-bold uppercase tracking-widest ${
              isMono ? 'text-slate-700' : 'text-indigo-600'
            }`}
          >
            LectureSnap AI Study Guide
          </div>
          <h1
            className={`mt-1 font-extrabold tracking-tight text-slate-950 ${
              isCompact ? 'text-xl' : 'text-2xl'
            }`}
          >
            {guide.videoTitle}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
            <span>
              <strong className="text-slate-900">Channel:</strong> {guide.channelName}
            </span>
            <span>
              <strong className="text-slate-900">Date:</strong> {formattedDate}
            </span>
            <span>
              <strong className="text-slate-900">Sections:</strong> {guide.sections.length}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500 break-all">
            <strong className="text-slate-700">Source:</strong> {guide.url}
          </div>
        </header>

        <div className={isCompact ? 'space-y-5' : 'space-y-7'}>
          {guide.sections.map((section, idx) => {
            const activeFrame =
              section.candidates[
                Math.max(0, Math.min(section.candidates.length - 1, section.bestFrameIndex))
              ];

            return (
              <section
                key={section.id}
                className={`border-b border-slate-200 last:border-b-0 ${
                  isCompact ? 'pb-4 space-y-2.5' : 'pb-6 space-y-3.5'
                }`}
              >
                <div className="print-break-after-avoid print-avoid-break flex items-baseline justify-between gap-3">
                  <h2
                    className={`font-bold text-slate-950 ${
                      isCompact ? 'text-sm' : 'text-base'
                    }`}
                  >
                    {idx + 1}. {section.title}
                  </h2>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${
                      isMono
                        ? 'border border-slate-700 text-slate-900'
                        : 'bg-indigo-50 text-indigo-700'
                    }`}
                  >
                    {section.timestamp}
                  </span>
                </div>

                {activeFrame && (
                  <figure className="print-avoid-break overflow-hidden rounded-lg border border-slate-300 bg-white">
                    <img
                      src={activeFrame.dataUrl}
                      alt={`${section.title} whiteboard capture`}
                      className={`w-full object-contain ${
                        isCompact ? 'max-h-[62mm]' : 'max-h-[82mm]'
                      } ${isMono ? 'grayscale contrast-125' : ''}`}
                    />
                    <figcaption className="border-t border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] text-slate-600">
                      Captured frame at {activeFrame.timestamp}
                    </figcaption>
                  </figure>
                )}

                {section.importantNotes.length > 0 && (
                  <div className="print-avoid-break space-y-1">
                    <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Important Notes
                    </h3>
                    <ul
                      className={`list-disc pl-5 text-slate-800 ${
                        isCompact ? 'space-y-0.5 text-[11px] leading-snug' : 'space-y-1 text-xs leading-relaxed'
                      }`}
                    >
                      {section.importantNotes.map((note, noteIdx) => (
                        <li key={`${section.id}-pnote-${noteIdx}`}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {section.formulas.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="print-break-after-avoid text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Key Formulas
                    </h3>
                    <div className={isCompact ? 'grid grid-cols-1 gap-1.5' : 'grid grid-cols-1 gap-2'}>
                      {section.formulas.map((formula, formulaIdx) => (
                        <div
                          key={`${section.id}-pformula-${formulaIdx}`}
                          className={`print-avoid-break rounded-lg border ${
                            isMono
                              ? 'border-slate-700 bg-white'
                              : 'border-indigo-200 bg-indigo-50/40'
                          } ${isCompact ? 'px-3 py-2' : 'px-3.5 py-2.5'}`}
                        >
                          <div className="text-xs font-bold text-slate-900">{formula.name}</div>
                          <MathBlock latex={formula.latex} className="my-1 text-slate-950" />
                          {formula.explanation && (
                            <p className="text-[11px] text-slate-700">{formula.explanation}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {section.definitions.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="print-break-after-avoid text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Definitions
                    </h3>
                    <div className={isCompact ? 'space-y-1' : 'space-y-1.5'}>
                      {section.definitions.map((def, defIdx) => (
                        <div
                          key={`${section.id}-pdef-${defIdx}`}
                          className={`print-avoid-break rounded-lg border ${
                            isMono ? 'border-slate-400 bg-white' : 'border-slate-200 bg-slate-50'
                          } ${isCompact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'} text-slate-800`}
                        >
                          <strong className="text-slate-950">{def.term}:</strong> {def.definition}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
