// Chromium's streaming WebM has no Duration. Only touch the small Info
// element in the header. Remuxing the clusters can change their sizes and
// requires multiple full-size buffers on a phone.
export async function withDuration(blob, seconds) {
  const head = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
  const view = new DataView(head.buffer);
  function element(offset) {
    if (!head[offset]) return null;
    const idLen = Math.clz32(head[offset]) - 23;
    const sizeAt = offset + idLen;
    if (idLen > 4 || !head[sizeAt]) return null;
    let id = 0;
    for (let i = offset; i < sizeAt; i++) id = id * 256 + head[i];
    const width = Math.clz32(head[sizeAt]) - 23;
    const start = sizeAt + width;
    if (start > head.length) return null;
    let size = head[sizeAt] & (255 >> width);
    let unknown = size === 255 >> width;
    for (let i = sizeAt + 1; i < start; i++) {
      size = size * 256 + head[i];
      unknown &&= head[i] === 255;
    }
    return { id, sizeAt, start, end: unknown ? Infinity : start + size };
  }
  // Only handle MediaRecorder's unindexed, unknown-size segment. Other
  // containers may already have Cues or a SeekHead with absolute offsets.
  const ebml = element(0);
  if (ebml?.id !== 0x1a45dfa3) return blob;
  const segment = element(ebml.end);
  if (segment?.id !== 0x18538067 || segment.end !== Infinity) return blob;
  const info = element(segment.start);
  if (info?.id !== 0x1549a966 || info.end > head.length) return blob;
  let scale = 1000000;
  for (let i = info.start; i < info.end;) {
    const item = element(i);
    if (!item || item.end > info.end || item.id === 0x4489 || item.id === 0xbf)
      return blob;
    if (item.id === 0x2ad7b1) {
      scale = 0;
      for (let j = item.start; j < item.end; j++)
        scale = scale * 256 + view.getUint8(j);
      if (!Number.isSafeInteger(scale) || scale < 1) return blob;
    }
    i = item.end;
  }
  const duration = new Uint8Array(11);
  duration.set([0x44, 0x89, 0x88]);
  new DataView(duration.buffer).setFloat64(3, (seconds * 1e9) / scale);
  const length = info.end - info.start + duration.length;
  // A two-byte EBML size fits the bounded Info element.
  const size = Uint8Array.of(0x40 | (length >> 8), length & 255);
  return new Blob(
    [
      head.subarray(0, info.sizeAt),
      size,
      head.subarray(info.start, info.end),
      duration,
      blob.slice(info.end),
    ],
    { type: blob.type },
  );
}
