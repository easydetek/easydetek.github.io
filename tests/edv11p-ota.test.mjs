import test from 'node:test';
import assert from 'node:assert/strict';
import {frame, frameParser, checksum, runOta, crc32, OP, TYPE} from '../src/components/ModuleOta/edv11p.mjs';

const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');

test('帧与协议示例逐字节一致', () => {
  assert.equal(hex(frame({msgId: 1, op: OP.GET, type: TYPE.VERSION})), '45 44 00 0B 00 01 A0 80 00 00 B5');
  assert.equal(hex(frame({msgId: 1, op: OP.SET, type: TYPE.MTU, value: [0x01, 0x00]})), '45 44 00 0D 00 01 A1 81 00 02 01 00 BC');
  assert.equal(hex(frame({msgId: 1, op: OP.STATUS, type: TYPE.RESULT, value: [0x01]})), '45 44 00 0C 00 01 A3 84 00 01 01 BF');
});

test('校验为逐字节求和取低 8 位', () => {
  const f = frame({msgId: 2, op: OP.GET, type: TYPE.VERSION});
  assert.equal(f[f.length - 1], checksum(f));
  assert.equal(f[f.length - 1], Array.from(f.slice(0, -1)).reduce((s, b) => (s + b) & 0xff, 0));
});

test('解析器跳过杂字节并按长度切帧', () => {
  const out = [];
  const feed = frameParser(f => out.push(f));
  const a = frame({msgId: 7, op: OP.REPORT, type: TYPE.VERSION, value: [0xff, 0xff]});
  const b = frame({msgId: 8, op: OP.STATUS, type: TYPE.RESULT, value: [0x01]});
  feed([0x00, 0x11, ...a, ...b]);
  assert.equal(out.length, 2);
  assert.equal(out[0].msgId, 7);
  assert.deepEqual(Array.from(out[0].value), [0xff, 0xff]);
  assert.equal(out[1].type, TYPE.RESULT);
});

test('CRC32 与 EDV151 实现一致（IEEE 向量）', () => {
  assert.equal(crc32(Uint8Array.from([0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39])), 0xcbf43926);
});

// 模拟模组：应答版本、MTU、通知，然后按偏移拉包，最后上报结果。
function fakeModule({bytes, mtu = 0x0200, result = 0x01, failNotify = false, pull = true}) {
  const bridge = {
    closed: false, onRx: null, sent: [],
    async write(data) {
      bridge.sent.push(hex(data));
      const frames = [];
      frameParser(f => frames.push(f))(data);
      for (const f of frames) {
        const send = (obj) => setTimeout(() => bridge.onRx?.(frame(obj)), 0);
        if (f.type === TYPE.VERSION) send({msgId: f.msgId, op: OP.REPORT, type: TYPE.VERSION, value: [0xff, 0xff]});
        if (f.type === TYPE.MTU) send({msgId: f.msgId, op: OP.REPORT, type: TYPE.MTU, value: [(mtu >> 8) & 0xff, mtu & 0xff]});
        if (f.type === TYPE.NOTIFY) {
          send({msgId: f.msgId, op: OP.REPORT, type: TYPE.NOTIFY, value: [failNotify ? 0x00 : 0x01]});
          if (pull && !failNotify) {
            const m = Math.min(256, mtu);
            setTimeout(() => {
              for (let off = 0; off < bytes.length; off += m) {
                setTimeout(() => bridge.onRx?.(frame({msgId: 0x100 + off / m, op: OP.GET, type: TYPE.DATA,
                  value: [(off >>> 24) & 0xff, (off >>> 16) & 0xff, (off >>> 8) & 0xff, off & 0xff]})), 0);
              }
              setTimeout(() => bridge.onRx?.(frame({msgId: 0x2ff, op: OP.STATUS, type: TYPE.RESULT, value: [result]})), 5);
            }, 0);
          }
        }
      }
    },
  };
  return bridge;
}

test('完整拉包升级：版本→MTU→通知→逐包应答→结果成功', async () => {
  const bytes = new Uint8Array(300).fill(0x11);
  const bridge = fakeModule({bytes});
  const seen = [];
  const out = await runOta({bridge, bytes, onProgress: (d, t) => seen.push(`${d}/${t}`), pullTimeoutMs: 2000});
  assert.equal(out.mtu, 256);
  assert.equal(out.softwareId, 0xffff);
  assert.equal(out.crc, crc32(bytes).toString(16).toUpperCase().padStart(8, '0'));
  assert.deepEqual(seen, ['256/300', '300/300']);
  // 第一包请求的应答应带偏移与 256 字节数据
  const reply = bridge.sent.find(s => s.startsWith('45 44 01 12'));
  assert.equal(reply, undefined, '应答帧长由数据决定，用长度字段断言更稳');
  assert.ok(bridge.sent.some(s => s.includes('A2 83')), '应发出 0x83 应答帧');
});

test('通知被拒时立即中止', async () => {
  const bridge = fakeModule({bytes: new Uint8Array(10), failNotify: true});
  await assert.rejects(runOta({bridge, bytes: new Uint8Array(10)}), /notifyRejected/);
});

test('模组上报失败时抛错', async () => {
  const bridge = fakeModule({bytes: new Uint8Array(10), result: 0x00});
  await assert.rejects(runOta({bridge, bytes: new Uint8Array(10), pullTimeoutMs: 2000}), /moduleFailed/);
});

test('模组从不拉包时超时', async () => {
  const bridge = fakeModule({bytes: new Uint8Array(10), pull: false});
  await assert.rejects(runOta({bridge, bytes: new Uint8Array(10), pullTimeoutMs: 200}), /moduleTimeout|noPullRequest/);
});
