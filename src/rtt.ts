// SEGGER RTT decoder — parses the "SEGGER RTT" control block in a RAM dump
// and drains up-buffers into per-channel text; also replays text logs.

export interface RttChannel {
  index: number; name: string;
  bufferSize: number; wrOff: number; rdOff: number;
  flags: number; data: string;
}
export interface RttEvent {
  channel: string; line: string;
  level: 'info' | 'warn' | 'error' | 'milestone';
  tag?: string;
}
export interface RttReport {
  mode: 'ram' | 'text';
  baseAddress?: number; controlBlockOffset?: number;
  channels: RttChannel[]; events: RttEvent[];
  warnings: string[];
}

// ---- binary RAM dump path ----

function asciiAt(d: Uint8Array, off: number, max: number): string {
  let s = '';
  for (let i = 0; i < max && off + i < d.length; i++) {
    const c = d[off + i];
    if (c === 0) break;
    s += c >= 32 && c < 127 ? String.fromCharCode(c) : '.';
  }
  return s;
}
function u32be(d: Uint8Array, off: number): number {
  return ((d[off] << 24) | (d[off + 1] << 16) | (d[off + 2] << 8) | d[off + 3]) >>> 0;
}
function u32le(d: Uint8Array, off: number): number {
  return (d[off] | (d[off + 1] << 8) | (d[off + 2] << 16) | (d[off + 3] << 24)) >>> 0;
}

// RTT CB is host-endian; try LE first (Cortex-M), fall back BE.
function parseChannels(d: Uint8Array, cbOff: number, base: number,
                       littleEndian: boolean): { channels: RttChannel[]; warnings: string[] } {
  const u32 = littleEndian ? u32le : u32be;
  const channels: RttChannel[] = [];
  const warnings: string[] = [];
  const maxUp = u32(d, cbOff + 16);
  const maxDown = u32(d, cbOff + 20);
  if (maxUp <= 0 || maxUp > 16 || maxDown < 0 || maxDown > 16) {
    return { channels, warnings: [`implausible channel counts up=${maxUp} down=${maxDown}`] };
  }
  // CB layout (32-bit target): acID[16] @+0, MaxNumUp @+16, MaxNumDown @+20,
  // pBuffer ptr @+24 (4B), channel CBs @+28.
  let ccOff = cbOff + 28;
  for (let i = 0; i < maxUp + maxDown; i++) {
    if (ccOff + 24 > d.length) { warnings.push('channel table truncated'); break; }
    const namePtr = u32(d, ccOff);
    const bufPtr = u32(d, ccOff + 4);
    const bufSize = u32(d, ccOff + 8) | 0; // signed-ish
    const wrOff = u32(d, ccOff + 12) | 0;
    const rdOff = u32(d, ccOff + 16) | 0;
    const flags = u32(d, ccOff + 20);
    const isUp = i < maxUp;
    let name = `ch${i}`;
    if (namePtr) {
      const noff = namePtr - base;
      if (noff >= 0 && noff < d.length) name = asciiAt(d, noff, 32) || name;
    }
    let data = '';
    if (isUp && bufPtr && bufSize > 0 && bufSize < 1 << 20) {
      const boff = bufPtr - base;
      if (boff >= 0 && boff + bufSize <= d.length) {
        const avail = ((wrOff - rdOff) % bufSize + bufSize) % bufSize;
        const out: number[] = [];
        for (let k = 0; k < avail && out.length < 65536; k++) {
          out.push(d[boff + ((rdOff + k) % bufSize)]);
        }
        data = Buffer.from(out).toString('latin1');
      } else {
        warnings.push(`${name}: buffer 0x${bufPtr.toString(16)} outside dump`);
      }
    }
    channels.push({ index: i, name, bufferSize: bufSize, wrOff, rdOff, flags, data });
    ccOff += 24;
  }
  return { channels, warnings };
}

const TAG_RULES: [RegExp, RttEvent['level'], string][] = [
  [/FOTA|fota_|slot|bootloader/i, 'milestone', 'FOTA'],
  [/INIT|BOOT|RESET|POWER/i, 'milestone', 'BOOT'],
  [/NBIOT|NB-IoT|GPRS|LTE|REGIST/i, 'milestone', 'MODEM'],
  [/ASSERT|FATAL|panic/i, 'error', 'ASSERT'],
  [/ERROR|ERR:|FAIL/i, 'error', 'ERR'],
  [/WARN|WARNING/i, 'warn', 'WARN'],
  [/g_fota_dbg|0x[0-9A-Fa-f]{8}/, 'info', 'DBG'],
];

export function extractEvents(channels: RttChannel[]): RttEvent[] {
  const events: RttEvent[] = [];
  for (const ch of channels) {
    const lines = ch.data.split(/\r?\n/);
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      let level: RttEvent['level'] = 'info';
      let tag: string | undefined;
      for (const [re, lv, tg] of TAG_RULES) {
        if (re.test(t)) { level = lv; tag = tg; break; }
      }
      if (level !== 'info' || channels.length === 1) {
        events.push({ channel: ch.name, line: t.slice(0, 300), level, tag });
      }
    }
  }
  return events.slice(0, 5000);
}

export function decodeRttDump(dump: Uint8Array, baseAddress = 0x20000000): RttReport {
  const warnings: string[] = [];
  const sig = 'SEGGER RTT';
  let idx = -1;
  outer: for (let i = 0; i + sig.length <= dump.length; i++) {
    for (let k = 0; k < sig.length; k++) {
      if (dump[i + k] !== sig.charCodeAt(k)) continue outer;
    }
    idx = i;
    break;
  }
  if (idx < 0) {
    return { mode: 'ram', channels: [], events: [],
             warnings: ['"SEGGER RTT" control block not found — is this a RAM dump with RTT enabled?'] };
  }
  // try LE then BE, pick whichever yields sane channel names
  let best = parseChannels(dump, idx, baseAddress, true);
  if (best.warnings.length || best.channels.every((c) => c.name.startsWith('ch'))) {
    const be = parseChannels(dump, idx, baseAddress, false);
    if (be.warnings.length < best.warnings.length) best = be;
  }
  const channels = best.channels;
  return {
    mode: 'ram', baseAddress, controlBlockOffset: idx,
    channels, events: extractEvents(channels),
    warnings: [...warnings, ...best.warnings],
  };
}

// ---- text log replay path ----
// Accepts "N> text" channel prefixes or plain lines.
export function decodeTextLog(text: string): RttReport {
  const channels = new Map<string, string[]>();
  const re = /^(\d+)>\s?(.*)$/;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    const m = re.exec(line);
    const ch = m ? `ch${m[1]}` : 'log';
    const body = m ? m[2] : line;
    if (!channels.has(ch)) channels.set(ch, []);
    channels.get(ch)!.push(body);
  }
  const chList: RttChannel[] = [...channels.entries()].map(([name, lines], i) => ({
    index: i, name, bufferSize: 0, wrOff: 0, rdOff: 0, flags: 0,
    data: lines.join('\n'),
  }));
  return { mode: 'text', channels: chList, events: extractEvents(chList), warnings: [] };
}

export function looksBinary(d: Uint8Array): boolean {
  const sample = Math.min(d.length, 4096);
  let nonPrintable = 0;
  for (let i = 0; i < sample; i++) {
    const c = d[i];
    if (c !== 9 && c !== 10 && c !== 13 && (c < 32 || c > 126)) nonPrintable++;
  }
  return nonPrintable / sample > 0.3;
}
