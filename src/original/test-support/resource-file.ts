/** A resource file in the layout of the original's Dsj.dat: a directory of u32 offsets, then u16 length and data. */
export function resourceFile(entries: ReadonlyMap<number, Uint8Array>, directoryEntries = 8): Uint8Array {
  const out: number[] = Array.from({ length: directoryEntries * 4 }, () => 0);
  for (const [id, data] of entries) {
    const offset = out.length;
    out.splice(id * 4, 4, offset & 0xff, (offset >> 8) & 0xff, (offset >> 16) & 0xff, offset >>> 24);
    out.push(data.length & 0xff, data.length >> 8, ...data);
  }
  return Uint8Array.from(out);
}
