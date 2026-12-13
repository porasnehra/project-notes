import { describe, expect, it } from 'vitest';
import { parseGeminiNotesResponse } from '../src/core/gemini';
import type { TranscriptSegment } from '../src/types/notes';

const sampleSegment: TranscriptSegment = {
  index: 0,
  startSec: 125,
  endSec: 260,
  timestamp: '02:05',
  titleHint: 'Bayes Theorem',
  text: 'Bayes theorem relates conditional probability. The posterior equals likelihood times prior divided by evidence.',
};

describe('parseGeminiNotesResponse', () => {
  it('parses valid structured JSON and clamps bestFrameIndex', () => {
    const raw = JSON.stringify({
      videoTitle: 'Probability Lecture 1',
      sections: [
        {
          title: 'Bayes Theorem Derivation',
          timestamp: '02:05',
          bestFrameIndex: 7,
          importantNotes: ['Posterior is proportional to likelihood times prior.'],
          formulas: [
            {
              name: "Bayes' Rule",
              latex: 'P(A|B) = \\frac{P(B|A)P(A)}{P(B)}',
              explanation: 'Computes updated belief after observing B.',
            },
          ],
          definitions: [
            {
              term: 'Posterior Probability',
              definition: 'Updated probability of hypothesis A given evidence B.',
            },
          ],
        },
      ],
    });

    const parsed = parseGeminiNotesResponse(raw, {
      videoTitle: 'Fallback Title',
      segment: sampleSegment,
      candidateCount: 3,
    });

    expect(parsed.videoTitle).toBe('Probability Lecture 1');
    expect(parsed.sections).toHaveLength(1);
    expect(parsed.sections[0].bestFrameIndex).toBe(2);
    expect(parsed.sections[0].formulas[0].latex).toContain('\\frac{P(B|A)P(A)}{P(B)}');
    expect(parsed.sections[0].definitions[0].term).toBe('Posterior Probability');
  });

  it('strips markdown fences and surrounding prose before parsing JSON', () => {
    const wrapped = [
      'Here is the extracted study section:',
      '```json',
      JSON.stringify({
        videoTitle: 'Linear Algebra',
        sections: [
          {
            title: 'Matrix Rank',
            timestamp: '02:05',
            bestFrameIndex: -2,
            importantNotes: ['Rank equals dimension of column space.'],
            formulas: [],
            definitions: [],
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseGeminiNotesResponse(wrapped, {
      videoTitle: 'Fallback',
      segment: sampleSegment,
      candidateCount: 3,
    });

    expect(parsed.sections[0].title).toBe('Matrix Rank');
    expect(parsed.sections[0].bestFrameIndex).toBe(0);
    expect(parsed.sections[0].importantNotes).toEqual(['Rank equals dimension of column space.']);
  });

  it('falls back gracefully to transcript-derived notes on malformed JSON', () => {
    const malformed = '{ "videoTitle": "Broken, "sections": [not valid json';
    const parsed = parseGeminiNotesResponse(malformed, {
      videoTitle: 'Lecture Fallback',
      segment: sampleSegment,
      candidateCount: 2,
    });

    expect(parsed.videoTitle).toBe('Lecture Fallback');
    expect(parsed.sections).toHaveLength(1);
    expect(parsed.sections[0].title).toBe('Bayes Theorem');
    expect(parsed.sections[0].timestamp).toBe('02:05');
    expect(parsed.sections[0].bestFrameIndex).toBe(0);
    expect(parsed.sections[0].importantNotes.length).toBeGreaterThan(0);
  });
});
