/**
 * Splits text into chunks of ~2000 characters with 200 character overlap.
 * Splits on paragraph boundaries first, then sentences. No empty chunks.
 * Each chunk after the first begins with up to 200 characters from the end of the previous chunk.
 */
export function chunkText(text: string): string[] {
  if (!text || text.trim().length === 0) return [];

  const MAX_CHUNK_SIZE = 2000;
  const OVERLAP = 200;

  // Split text into paragraphs (split on double newlines) and then into sentences
  const sentences: string[] = [];
  for (const para of text.split(/\n\s*\n/)) {
    for (const s of para.split(/(?<=[.!?])\s+/)) {
      const trimmed = s.trim();
      if (trimmed) sentences.push(trimmed);
    }
  }

  // Group sentences greedily so each chunk's total length does not exceed MAX_CHUNK_SIZE
  const chunks: string[] = [];
  let group: string[] = [];
  let groupLen = 0;

  for (const sent of sentences) {
    if (sent.length > MAX_CHUNK_SIZE) {
      if (group.length > 0) {
        chunks.push(group.join(' '));
        group = [];
        groupLen = 0;
      }
      for (let start = 0; start < sent.length; start += MAX_CHUNK_SIZE) {
        chunks.push(sent.slice(start, start + MAX_CHUNK_SIZE));
      }
      continue;
    }
    if (group.length > 0 && groupLen + 1 + sent.length > MAX_CHUNK_SIZE) {
      // Flush current group as a chunk
      chunks.push(group.join(' '));
      group = [];
      groupLen = 0;
    }
    group.push(sent);
    groupLen += sent.length + (group.length > 1 ? 1 : 0);
  }
  if (group.length > 0) chunks.push(group.join(' '));

  // Apply overlap: for each chunk after the first, prepend the last OVERLAP characters of the previous chunk
  const result: string[] = [];
  for (let i = 0; i < chunks.length; i++) {
    if (i === 0) {
      result.push(chunks[i]);
    } else {
      const prev = result[i - 1];
      const overlapText = prev.slice(-OVERLAP);
      result.push(overlapText + ' ' + chunks[i]);
    }
  }

  return result.filter((c): c is string => c.trim().length > 0);
}