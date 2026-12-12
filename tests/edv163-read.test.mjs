import test from 'node:test';
import assert from 'node:assert/strict';
import {readIdentity, BAUD, TYPE} from '../src/components/ModuleOta/edv163.mjs';
import {frame, frameParser, OP} from '../src/components/ModuleOta/edv11p.mjs';

const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');

test('EDV163 串口固定 256000', () => {
  assert.equal(BAUD, 256000);
});

// 模拟模组：0x01 回协议版本与厂商 ID，0x02 回设备 ID 与固件版本。
function fakeModule({product = [0x00, 0x45, 0x44], module = 'EDQ163_VB,V2.0.0'} = {}) {
  const bridge = {
    closed: false, onRx: null, sent: [],
    async write(data) {
      bridge.sent.push(hex(data));
      const frames = [];
      frameParser(f => frames.push(f))(data);
      for (const f of frames) {
        const value = f.type === TYPE.PRODUCT ? product
          : f.type === TYPE.MODULE ? Array.from(module, c => c.charCodeAt(0)) : null;
        if (!value) continue;
        setTimeout(() => bridge.onRx?.(frame({msgId: f.msgId, op: OP.REPORT, type: f.type, value})), 0);
      }
    },
  };
  return bridge;
}

test('读取设备 ID 与固件版本', async () => {
  const bridge = fakeModule();
  const out = await readIdentity({bridge});
  assert.equal(out.protocolVersion, 0);
  assert.equal(out.vendorId, 'ED');
  assert.equal(out.deviceId, 'EDQ163_VB');
  assert.equal(out.firmware, 'V2.0.0');
  assert.equal(out.raw, 'EDQ163_VB,V2.0.0');
});

test('请求帧只带操作与类型，不带参数', async () => {
  const bridge = fakeModule();
  await readIdentity({bridge});
  assert.equal(bridge.sent[0], hex(frame({msgId: 1, op: OP.GET, type: TYPE.PRODUCT})));
  assert.equal(bridge.sent[1], hex(frame({msgId: 2, op: OP.GET, type: TYPE.MODULE})));
});

test('模块信息缺少逗号时不硬拆', async () => {
  const bridge = fakeModule({module: 'EDQ163_VB'});
  const out = await readIdentity({bridge});
  assert.equal(out.deviceId, 'EDQ163_VB');
  assert.equal(out.firmware, '');
});

test('模组不应答时超时', async () => {
  const silent = {closed: false, onRx: null, async write() {}};
  await assert.rejects(readIdentity({bridge: silent, timeoutMs: 150}), /moduleTimeout/);
});

test('已中止的信号不再发请求', async () => {
  const bridge = fakeModule();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(readIdentity({bridge, signal: controller.signal}), /cancelled/);
  assert.equal(bridge.sent.length, 0);
});
