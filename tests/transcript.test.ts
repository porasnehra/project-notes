import { describe, expect, it } from 'vitest';
import {
  buildVisualOnlySegments,
  extractChaptersFromDescription,
  formatTimestamp,
  parseInnertubeTranscript,
  parseJson3Captions,
  parseXmlCaptions,
  segmentTranscript,
} from '../src/core/transcript';
import type { TranscriptCue } from '../src/types/notes';

function makeSequentialCues(totalSec: number, stepSec = 10): TranscriptCue[] {
  const cues: TranscriptCue[] = [];
  for (let t = 0; t < totalSec; t += stepSec) {
    cues.push({
      startSec: t,
      durationSec: stepSec - 0.5,
      text: `Lecture sentence spoken at ${t} seconds.`,
    });
  }
  return cues;
}

describe('transcript segmentation and parsing', () => {
  it('segments transcript into 2 to 4 minute chunks when no chapters are present', () => {
    const cues = makeSequentialCues(600, 10);
    const segments = segmentTranscript(cues, [], 600);

    expect(segments.length).toBeGreaterThanOrEqual(3);
    expect(segments.length).toBeLessThanOrEqual(5);

    for (let i = 0; i < segments.length - 1; i++) {
      const duration = segments[i].endSec - segments[i].startSec;
      expect(duration).toBeGreaterThanOrEqual(115);
      expect(duration).toBeLessThanOrEqual(245);
    }
    expect(segments[0].timestamp).toBe('00:00');
  });

  it('aligns segments with chapter markers and splits oversized chapters', () => {
    const cues = makeSequentialCues(480, 10);
    const chapters = [
      { title: 'Introduction', startSec: 0 },
      { title: 'Eigenvalues Deep Dive', startSec: 90 },
    ];
    const segments = segmentTranscript(cues, chapters, 480);

    expect(segments[0].titleHint).toBe('Introduction');
    expect(segments[0].startSec).toBe(0);
    expect(segments[1].titleHint).toContain('Eigenvalues Deep Dive');
    expect(segments.length).toBeGreaterThanOrEqual(3);
  });

  it('extracts chapter markers from video description timestamps', () => {
    const description = [
      'Topics covered:',
      '00:00 Course Overview',
      '02:15 Gradient Descent Formula',
      '05:40 Convergence Proof',
    ].join('\n');

    const chapters = extractChaptersFromDescription(description, 600);
    expect(chapters).toEqual([
      { title: 'Course Overview', startSec: 0 },
      { title: 'Gradient Descent Formula', startSec: 135 },
      { title: 'Convergence Proof', startSec: 340 },
    ]);
  });

  it('parses json3 and XML caption tracks and decodes HTML entities', () => {
    const json3 = {
      events: [
        { tStartMs: 12000, dDurationMs: 3000, segs: [{ utf8: 'Force = ' }, { utf8: 'm &amp; a' }] },
        { tStartMs: 15000, dDurationMs: 2000, segs: [{ utf8: '   ' }] },
      ],
    };
    const json3Cues = parseJson3Captions(json3);
    expect(json3Cues).toEqual([
      { startSec: 12, durationSec: 3, text: 'Force = m & a' },
    ]);

    const xml = '<transcript><text start="65.5" dur="4.0">E &#39;energy&#39; &lt; 0</text></transcript>';
    const xmlCues = parseXmlCaptions(xml);
    expect(xmlCues).toEqual([
      { startSec: 65.5, durationSec: 4, text: "E 'energy' < 0" },
    ]);
    expect(formatTimestamp(65.5)).toBe('01:05');
  });

  it('parses Innertube transcript segments and builds visual-only segments when captions are empty', () => {
    const innertubePayload = {
      actions: [
        {
          updateEngagementPanelAction: {
            content: {
              transcriptRenderer: {
                content: {
                  transcriptSearchPanelRenderer: {
                    body: {
                      transcriptSegmentListRenderer: {
                        initialSegments: [
                          {
                            transcriptSegmentRenderer: {
                              startMs: '5000',
                              endMs: '9000',
                              snippet: { runs: [{ text: 'Propositional logic intro.' }] },
                            },
                          },
                        ],
                      },
                    },
                  },
                },
              },
            },
          },
        },
      ],
    };

    const cues = parseInnertubeTranscript(innertubePayload);
    expect(cues).toEqual([
      { startSec: 5, durationSec: 4, text: 'Propositional logic intro.' },
    ]);

    const visualSegments = buildVisualOnlySegments([], 540, 180);
    expect(visualSegments).toHaveLength(3);
    expect(visualSegments[0].timestamp).toBe('00:00');
    expect(visualSegments[1].timestamp).toBe('03:00');
    expect(visualSegments[2].timestamp).toBe('06:00');
  });
});
