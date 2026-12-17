import { chunkText } from './chunker.js';

describe('chunkText', () => {
  it('returns no chunks for empty text', () => {
    expect(chunkText(' \n ')).toEqual([]);
  });

  it('creates bounded chunks and overlap for long text', () => {
    const text = Array.from(
      { length: 100 },
      (_, index) => `Sentence ${index} has enough words to keep grouping meaningful.`,
    ).join(' ');

    const chunks = chunkText(text);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(2201);
    }
    expect(chunks[1].startsWith(chunks[0].slice(-200))).toBe(true);
  });

  it('splits a single oversized sentence', () => {
    const chunks = chunkText('a'.repeat(4500));
    expect(chunks).toHaveLength(3);
    expect(chunks.every((chunk) => chunk.length <= 2201)).toBe(true);
  });
});
