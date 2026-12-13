import { describe, expect, it } from 'vitest';
import { slimGuideForPrint } from '../src/core/storage';
import type { CapturedFrame, StudyGuide } from '../src/types/notes';

function makeFrame(idx: number): CapturedFrame {
  return {
    dataUrl: `data:image/jpeg;base64,frame-${idx}`,
    timestampSec: idx * 30,
    timestamp: `00:${String(idx * 30).padStart(2, '0')}`,
    sharpness: 500,
    edgeDensity: 0.2,
    infoScore: 0.8,
    dHash: '0123456789abcdef',
  };
}

describe('storage print slimming', () => {
  it('retains only the selected candidate frame per section for PDF export', () => {
    const guide: StudyGuide = {
      videoId: 'abc123',
      videoTitle: 'Discrete Math Lecture 1',
      channelName: 'Academy',
      url: 'https://www.youtube.com/watch?v=abc123',
      generatedAt: '2026-12-13T10:00:00.000Z',
      sections: [
        {
          id: 'section-0',
          title: 'Propositions',
          timestamp: '00:00',
          timestampSec: 0,
          bestFrameIndex: 1,
          importantNotes: ['A proposition has a truth value.'],
          formulas: [],
          definitions: [],
          candidates: [makeFrame(0), makeFrame(1), makeFrame(2)],
        },
      ],
    };

    const slimmed = slimGuideForPrint(guide);
    expect(slimmed.sections[0].candidates).toHaveLength(1);
    expect(slimmed.sections[0].bestFrameIndex).toBe(0);
    expect(slimmed.sections[0].candidates[0].dataUrl).toBe('data:image/jpeg;base64,frame-1');
  });
});
