/**
 * Ελάχιστος αναγνώστης αρχείων OpenStreetMap .osm.pbf (π.χ. Geofabrik), χωρίς εξωτερικές βιβλιοθήκες.
 * Διαβάζει nodes (dense και απλά) και ways με τις ετικέτες τους· τις relations τις αγνοεί.
 * Μορφή: https://wiki.openstreetmap.org/wiki/PBF_Format
 */
import { closeSync, openSync, readSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** Ανάγνωση protobuf (varint, length-delimited) πάνω σε ένα Buffer */
export class ProtoReader {
  constructor(
    readonly b: Buffer,
    public p = 0,
    readonly e = b.length,
  ) {}
  more() {
    return this.p < this.e;
  }
  /** Ως 2^53 (αρκεί για ids/συντεταγμένες OSM) — με πολλαπλασιασμό, όχι bit shifts των 32 bit */
  varint(): number {
    let r = 0;
    let m = 1;
    let x: number;
    do {
      x = this.b[this.p++]!;
      r += (x & 0x7f) * m;
      m *= 128;
    } while (x & 0x80);
    return r;
  }
  svarint(): number {
    const v = this.varint();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
  tag(): [field: number, wire: number] {
    const t = this.varint();
    return [Math.floor(t / 8), t & 7];
  }
  bytes(): [start: number, end: number] {
    const n = this.varint();
    const s = this.p;
    this.p += n;
    return [s, this.p];
  }
  skip(wire: number) {
    if (wire === 0) this.varint();
    else if (wire === 1) this.p += 8;
    else if (wire === 2) {
      // Πρώτα το μήκος, μετά η μετακίνηση (το `this.p += this.varint()` θα κρατούσε την παλιά θέση)
      const n = this.varint();
      this.p += n;
    } else if (wire === 5) this.p += 4;
    else throw new Error(`protobuf: άγνωστος τύπος πεδίου ${wire}`);
  }
  packed(read: (r: ProtoReader) => number): number[] {
    const [s, e] = this.bytes();
    const sub = new ProtoReader(this.b, s, e);
    const out: number[] = [];
    while (sub.more()) out.push(read(sub));
    return out;
  }
}

const uv = (r: ProtoReader) => r.varint();
const sv = (r: ProtoReader) => r.svarint();

/** Τα (αποσυμπιεσμένα) PrimitiveBlocks του αρχείου, ένα-ένα (χωρίς να φορτώνεται όλο στη μνήμη) */
export function* pbfBlocks(path: string): Generator<Buffer> {
  const fd = openSync(path, 'r');
  let pos = 0;
  const len = Buffer.alloc(4);
  try {
    while (readSync(fd, len, 0, 4, pos) === 4) {
      pos += 4;
      const hb = Buffer.alloc(len.readUInt32BE(0));
      readSync(fd, hb, 0, hb.length, pos);
      pos += hb.length;
      let type = '';
      let size = 0;
      const h = new ProtoReader(hb);
      while (h.more()) {
        const [f, w] = h.tag();
        if (f === 1) {
          const [s, e] = h.bytes();
          type = hb.toString('utf8', s, e);
        } else if (f === 3) size = h.varint();
        else h.skip(w);
      }
      const bb = Buffer.alloc(size);
      readSync(fd, bb, 0, size, pos);
      pos += size;
      if (type !== 'OSMData') continue;
      const b = new ProtoReader(bb);
      let data: Buffer | null = null;
      while (b.more()) {
        const [f, w] = b.tag();
        if (f === 1) {
          const [s, e] = b.bytes();
          data = bb.subarray(s, e);
        } else if (f === 3) {
          const [s, e] = b.bytes();
          data = inflateSync(bb.subarray(s, e));
        } else if (f === 4 || f === 6 || f === 7) throw new Error('pbf: μη υποστηριζόμενη συμπίεση (μόνο zlib)');
        else b.skip(w);
      }
      if (data) yield data;
    }
  } finally {
    closeSync(fd);
  }
}

export type Tags = Record<string, string>;
export type PbfHandlers = {
  /** Κάθε node (tags = null αν δεν έχει ετικέτες) */
  node?: (id: number, lat: number, lng: number, tags: Tags | null) => void;
  /** Κάθε way με ετικέτες, με τα ids των nodes του */
  way?: (id: number, tags: Tags, refs: number[]) => void;
};

/** Διαβάζει ένα PrimitiveBlock και καλεί τους handlers */
export function parseBlock(buf: Buffer, h: PbfHandlers) {
  const r = new ProtoReader(buf);
  const strings: string[] = [];
  let gran = 100;
  let latOff = 0;
  let lonOff = 0;
  const groups: [number, number][] = [];
  while (r.more()) {
    const [f, w] = r.tag();
    if (f === 1) {
      const [s, e] = r.bytes();
      const st = new ProtoReader(buf, s, e);
      while (st.more()) {
        const [ff, ww] = st.tag();
        if (ff === 1) {
          const [a, z] = st.bytes();
          strings.push(buf.toString('utf8', a, z));
        } else st.skip(ww);
      }
    } else if (f === 2) groups.push(r.bytes());
    else if (f === 17) gran = r.varint();
    else if (f === 19)
      latOff = r.varint(); // int64 (όχι zigzag)· στην πράξη 0
    else if (f === 20) lonOff = r.varint();
    else r.skip(w);
  }
  const coord = (v: number, off: number) => (off + gran * v) * 1e-9;
  const tagsOf = (keys: number[], vals: number[]): Tags => {
    const t: Tags = {};
    keys.forEach((k, i) => (t[strings[k]!] = strings[vals[i]!]!));
    return t;
  };

  for (const [gs, ge] of groups) {
    const g = new ProtoReader(buf, gs, ge);
    while (g.more()) {
      const [f, w] = g.tag();
      if (f === 2 && h.node) {
        // DenseNodes: ids/lat/lon με διαφορές (delta), ετικέτες σε μία λίστα k,v,…,0 ανά node
        const [ds, de] = g.bytes();
        const d = new ProtoReader(buf, ds, de);
        let ids: number[] = [];
        let lats: number[] = [];
        let lons: number[] = [];
        let kv: number[] = [];
        while (d.more()) {
          const [ff, ww] = d.tag();
          if (ff === 1) ids = d.packed(sv);
          else if (ff === 8) lats = d.packed(sv);
          else if (ff === 9) lons = d.packed(sv);
          else if (ff === 10) kv = d.packed(uv);
          else d.skip(ww);
        }
        let id = 0;
        let la = 0;
        let lo = 0;
        let k = 0;
        for (let i = 0; i < ids.length; i++) {
          id += ids[i]!;
          la += lats[i]!;
          lo += lons[i]!;
          let tags: Tags | null = null;
          while (k < kv.length && kv[k] !== 0) {
            (tags ??= {})[strings[kv[k]!]!] = strings[kv[k + 1]!]!;
            k += 2;
          }
          k++;
          h.node(id, coord(la, latOff), coord(lo, lonOff), tags);
        }
      } else if (f === 1 && h.node) {
        // Απλό Node (σπάνιο στα αρχεία της Geofabrik)
        const [ns, ne] = g.bytes();
        const n = new ProtoReader(buf, ns, ne);
        let id = 0;
        let la = 0;
        let lo = 0;
        let keys: number[] = [];
        let vals: number[] = [];
        while (n.more()) {
          const [ff, ww] = n.tag();
          if (ff === 1) id = n.svarint();
          else if (ff === 2) keys = n.packed(uv);
          else if (ff === 3) vals = n.packed(uv);
          else if (ff === 8) la = n.svarint();
          else if (ff === 9) lo = n.svarint();
          else n.skip(ww);
        }
        h.node(id, coord(la, latOff), coord(lo, lonOff), keys.length ? tagsOf(keys, vals) : null);
      } else if (f === 3 && h.way) {
        const [ws, we] = g.bytes();
        const wr = new ProtoReader(buf, ws, we);
        let id = 0;
        let keys: number[] = [];
        let vals: number[] = [];
        let deltas: number[] = [];
        while (wr.more()) {
          const [ff, ww] = wr.tag();
          if (ff === 1) id = wr.varint();
          else if (ff === 2) keys = wr.packed(uv);
          else if (ff === 3) vals = wr.packed(uv);
          else if (ff === 8) deltas = wr.packed(sv);
          else wr.skip(ww);
        }
        if (!keys.length) continue;
        let ref = 0;
        const refs = deltas.map((dlt) => (ref += dlt));
        h.way(id, tagsOf(keys, vals), refs);
      } else g.skip(w);
    }
  }
}

/** Ολόκληρο το αρχείο, block-block */
export function readPbf(path: string, h: PbfHandlers) {
  for (const block of pbfBlocks(path)) parseBlock(block, h);
}
