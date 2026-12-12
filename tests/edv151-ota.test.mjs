import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_BYTES, crc32Hex, packetCount, otaInfo, otaData, encodeLine, lineReceiver, runOta} from '../src/components/ModuleOta/edv151.mjs';

test('CRC32 采用 IEEE 标准向量', () => {
  assert.equal(crc32Hex(encodeLine('123456789')), 'CBF43926');
  assert.equal(crc32Hex(new Uint8Array()), '00000000');
});

test('分包与包数按 64 字节切分', () => {
  assert.equal(packetCount(0), 0);
  assert.equal(packetCount(1), 1);
  assert.equal(packetCount(64), 1);
  assert.equal(packetCount(65), 2);
  assert.equal(MAX_BYTES / 1024, 116);
});

test('命令格式与协议第 4.7 节一致', () => {
  assert.equal(otaInfo(3, 130, 'A1B2C3D4'), 'ota_info3,130,A1B2C3D4\r\n');
  const bytes = Uint8Array.from([0x01, 0x02, 0xff]);
  assert.equal(otaData(7, bytes, 0, 3), 'ota_data7,3,0102FF\r\n');
  // 尾包长度按实际字节数，不按固定 64
  const big = new Uint8Array(130).fill(0xab);
  assert.equal(otaData(2, big, 128, 130), 'ota_data2,2,ABAB\r\n');
});

test('行接收器跨分片保留半行', () => {
  const lines = [];
  const feed = lineReceiver(l => lines.push(l));
  feed(encodeLine('o')); feed(encodeLine('k\r')); feed(encodeLine('\nnext\r\n'));
  assert.deepEqual(lines, ['ok', 'next']);
});

function fakeBridge(reply = 'ok', split = 2) {
  const bridge = {
    closed: false, onRx: null, lines: [],
    async write(bytes) {
      bridge.lines.push(String.fromCharCode(...bytes).replace(/\r\n$/, ''));
      const out = encodeLine(`${reply}\r\n`);
      setTimeout(() => {
        bridge.onRx?.(out.slice(0, split));
        bridge.onRx?.(out.slice(split));
      }, 0);
    },
  };
  return bridge;
}

test('完整升级按顺序发命令并回进度', async () => {
  const bridge = fakeBridge();
  const bytes = new Uint8Array(130).fill(0x5a);
  const seen = [];
  const out = await runOta({bridge, bytes, onProgress: (d, t) => seen.push(`${d}/${t}`)});
  assert.equal(out.packets, 3);
  assert.equal(out.bytes, 130);
  assert.equal(out.crcHex, crc32Hex(bytes));
  assert.deepEqual(bridge.lines.slice(0, 2), ['ota_start', `ota_info3,130,${out.crcHex}`]);
  assert.equal(bridge.lines[2], `ota_data0,64,${'5A'.repeat(64)}`);
  assert.equal(bridge.lines[4], 'ota_data2,2,5A5A');
  assert.equal(bridge.lines.at(-1), 'ota_end');
  assert.deepEqual(seen, ['1/3', '2/3', '3/3']);
});

test('模组回错或超时中止，且不继续发后续包', async () => {
  const bridge = fakeBridge('err');
  await assert.rejects(runOta({bridge, bytes: new Uint8Array(200)}), /moduleError/);
  assert.equal(bridge.lines.length, 1);
  assert.equal(bridge.lines[0], 'ota_start');
});

test('拒绝空文件与超过 116 KB 的文件', async () => {
  const bridge = fakeBridge();
  await assert.rejects(runOta({bridge, bytes: new Uint8Array(0)}), /empty/);
  await assert.rejects(runOta({bridge, bytes: new Uint8Array(MAX_BYTES + 1)}), /tooBig/);
  assert.equal(bridge.lines.length, 0);
});

test('中止信号在发第一个包前生效', async () => {
  const bridge = fakeBridge();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(runOta({bridge, bytes: new Uint8Array(10), signal: controller.signal}), /cancelled/);
  assert.equal(bridge.lines.length, 0);
});
