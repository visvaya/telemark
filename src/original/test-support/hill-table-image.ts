/** Builds x86 code in the shape of the original hill setup routine (made-up values). */
interface CodeBuilder {
  readonly bytes: number[];
  readonly at: number;
  word: (w: number) => CodeBuilder;
  single: (x: number) => CodeBuilder;
  callFar: (seg: number, off: number) => CodeBuilder;
  callNear: (target: number) => CodeBuilder;
  /** cmp al, n ; je +3 ; jmp rel16 (patched later). Returns the position of rel16. */
  branch: (n: number) => number;
  patchJump: (relAt: number, target: number) => void;
}

function codeBuilder(): CodeBuilder {
  const bytes: number[] = [];
  const self: CodeBuilder = {
    bytes,
    get at() {
      return bytes.length;
    },
    word(w) {
      // Use the short form where the original assembler would.
      const signed = w >= 0x8000 ? w - 0x10000 : w;
      if (signed >= -128 && signed <= 127) {
        bytes.push(0x6a, signed & 0xff);
      } else {
        bytes.push(0x68, w & 0xff, w >> 8);
      }
      return self;
    },
    single(x) {
      const v = new DataView(new ArrayBuffer(4));
      v.setFloat32(0, x, true);
      return self.word(v.getUint16(2, true)).word(v.getUint16(0, true));
    },
    callFar(seg, off) {
      bytes.push(0x9a, off & 0xff, off >> 8, seg & 0xff, seg >> 8);
      return self;
    },
    callNear(target) {
      const rel = (target - (bytes.length + 3)) & 0xffff;
      bytes.push(0xe8, rel & 0xff, rel >> 8);
      return self;
    },
    branch(n) {
      bytes.push(0x3c, n, 0x74, 0x03, 0xe9, 0, 0);
      return bytes.length - 2;
    },
    patchJump(relAt, target) {
      const rel = (target - (relAt + 2)) & 0xffff;
      bytes[relAt] = rel & 0xff;
      bytes[relAt + 1] = rel >> 8;
    },
  };
  return self;
}

export interface FakeHill {
  k: number;
  takeoff: number;
  /** Width of the landing hill; the original hills use 52. */
  width?: number;
  /** Centre x of the landing hill; the original hills use 132. */
  center?: number;
  /** Where the outrun starts; the original hills use 220. */
  outrunStart?: number;
  /** Trees the branch takes out of sight, as hills 4 and 9 of v2.10P do. */
  hide?: { layer: number; first: number; last: number };
}

/** `for i := first to last do trees[layer][i].x := -200`, as the original's branches code it. */
function emitHide(c: CodeBuilder, layer: number, first: number, last: number): void {
  const disp = 0x2b7e + layer * 0xa4;
  c.bytes.push(0xc7, 0x06, 0x86, 0x3d, first, 0x00, 0xc7, 0x06, 0x88, 0x3d, 0x00, 0x00, 0xeb, 0x0a);
  c.bytes.push(0x83, 0x06, 0x86, 0x3d, 0x01, 0x83, 0x16, 0x88, 0x3d, 0x00);
  c.bytes.push(0x8b, 0x3e, 0x86, 0x3d, 0xc1, 0xe7, 0x03, 0xc7, 0x85, disp & 0xff, disp >> 8, 0x38, 0xff);
  c.bytes.push(0x83, 0x3e, 0x88, 0x3d, 0x00, 0x75, 0xe2, 0x83, 0x3e, 0x86, 0x3d, last, 0x75, 0xdb);
}

function emitHill(c: CodeBuilder, h: FakeHill): void {
  c.single(3.5).single(9).single(23).single(h.takeoff).single(10).word(0xffa3);
  c.single(-1.1).single(221).single(0.017).word(12).word(30).word(0xffc0);
  c.callFar(0x1eee, 0x051f);
  c.single(h.center ?? 132)
    .single(130)
    .single(48)
    .single(h.width ?? 52)
    .single(h.outrunStart ?? 220)
    .single(0.003);
  c.word(95).word(2).word(h.k).word(0).word(0x60).single(0).single(0.6);
  c.callFar(0x1eee, 0x06e1);
  c.word(0x17).word(0x39).callFar(0x003f, 0x9da5);
  c.callNear(0);
  if (h.hide) emitHide(c, h.hide.layer, h.hide.first, h.hide.last);
}

export function buildImage(hills: FakeHill[], decoy = true): Uint8Array {
  const c = codeBuilder();
  if (decoy) {
    // A lone "cmp al, 1" elsewhere must not be taken for the table.
    c.branch(1);
    c.bytes.push(0x90, 0x90);
  }
  const pending: number[] = [];
  hills.forEach((h, i) => {
    const prev = pending.pop();
    if (prev !== undefined) c.patchJump(prev, c.at);
    const rel = c.branch(i + 1);
    emitHill(c, h);
    if (i < hills.length - 1) {
      c.bytes.push(0xe9, 0, 0); // jmp to the join point
    }
    pending.push(rel);
  });
  const last = pending.pop();
  if (last !== undefined) c.patchJump(last, c.at);
  c.bytes.push(0xbf, 0x8a, 0x49); // mov di, imm16 at the join point
  return Uint8Array.from(c.bytes);
}

/** Puts an executable image behind a minimal DOS MZ header of two paragraphs. */
export function mzExecutable(image: Uint8Array): Uint8Array {
  const headerBytes = 0x20;
  const size = headerBytes + image.length;
  const pages = Math.ceil(size / 512);
  const lastPageBytes = size - (pages - 1) * 512;
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  v.setUint16(0, 0x5a4d, true);
  v.setUint16(2, lastPageBytes === 512 ? 0 : lastPageBytes, true);
  v.setUint16(4, pages, true);
  v.setUint16(8, headerBytes / 16, true);
  out.set(image, headerBytes);
  return out;
}
