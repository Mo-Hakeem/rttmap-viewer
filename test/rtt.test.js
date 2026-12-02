const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.join(__dirname, '..', 'src');

test('webview scripts parse without SyntaxError', () => {
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  for (const file of fs.readdirSync(SRC).filter((f) => f.endsWith('.ts'))) {
    const src = fs.readFileSync(path.join(SRC, file), 'utf8');
    let m;
    while ((m = re.exec(src))) {
      assert.doesNotThrow(() => new vm.Script(m[1].replace(/\$\{/g, '/*${*/')), `${file} script syntax`);
    }
  }
});

test('text log decode + events', async () => {
  const { decodeTextLog } = await import('../out/rtt.js');
  const log = '0> [INIT] boot v1.2\n0> WARN low battery\n1> FOTA slot B confirmed\n';
  const rep = decodeTextLog(log);
  assert.strictEqual(rep.channels.length, 2);
  const tags = rep.events.map((e) => e.tag);
  assert.ok(tags.includes('BOOT'));
  assert.ok(tags.includes('WARN'));
  assert.ok(tags.includes('FOTA'));
});

test('RAM dump decode finds control block', async () => {
  const { decodeRttDump } = await import('../out/rtt.js');
  // build a synthetic 0x20000000-based dump: CB at 0x100, name at 0x80,
  // up-buffer at 0x200 size 0x40 with "hello\n" written
  const base = 0x20000000;
  const size = 0x1000;
  const d = Buffer.alloc(size, 0);
  const w = (off, v) => d.writeUInt32LE(v >>> 0, off);
  d.write('SEGGER RTT\0\0\0\0\0\0', 0x100, 'latin1'); // 16B sig at CB
  w(0x110, 1); w(0x114, 1); w(0x118, 0); // maxUp=1 maxDown=1 pBuffer=0
  const namePtr = base + 0x80, bufPtr = base + 0x200;
  w(0x118 + 8, namePtr); // wait — channel table starts cbOff+24=0x118? recompute below
  // Actually CB: id[16] @0x100, counts @0x110/0x114, pBuffer @0x118, channels @0x11C
  // fix: rewrite channel entry at 0x11C
  const cc = 0x11C;
  w(cc, namePtr); w(cc + 4, bufPtr); w(cc + 8, 0x40); w(cc + 12, 6); w(cc + 16, 0); w(cc + 20, 0);
  d.write('TTY\0', 0x80, 'latin1');
  d.write('hello\n', 0x200, 'latin1');
  const rep = decodeRttDump(new Uint8Array(d), base);
  assert.strictEqual(rep.channels.length, 2); // up + down
  assert.strictEqual(rep.channels[0].name, 'TTY');
  assert.ok(rep.channels[0].data.includes('hello'));
});
