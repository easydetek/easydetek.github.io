import {getEventListeners} from 'node:events';
import assert from 'node:assert/strict';
import test from 'node:test';
import {availability, helloRequest, identifyBridge} from '../src/components/ModuleOta/hello.mjs';

// 交接单请求向量；应答及反例的 CRC 独立用 binascii.crc_hqx(body, 0xffff) 生成。
const tx = 'c0010134120000fa2ac0';
const rx = 'c00181341210000045444b36302d4f54412f312e302e30892cc0';
const escapedTx = 'c00101dbdcdbdd000020c7c0';
const escapedRx = 'c00181dbdcdbdd10000045444b36302d4f54412f312e302e30ba8dc0';
const bytes = (hex) => Uint8Array.from(Buffer.from(hex, 'hex'));
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture(t, {sequence = 0x1234, choose, open, write, close, timeoutMs = 250} = {}) {
  t.mock.method(crypto, 'getRandomValues', array => array.fill(sequence));
  const ctrl = new AbortController();
  const serial = new EventTarget();
  const port = new EventTarget();
  let input, requests = 0, opens = 0, closes = 0;
  const phases = [], writes = [];
  port.readable = new ReadableStream({start(controller) { input = controller; }});
  port.writable = new WritableStream({write(chunk) {
    writes.push(Buffer.from(chunk).toString('hex'));
    return write?.(input);
  }});
  serial.requestPort = (options) => {
    requests++;
    assert.deepEqual(options.filters, [{usbVendorId: 0x303a, usbProductId: 0x1001}]);
    return choose ? choose() : Promise.resolve(port);
  };
  port.open = async options => {
    opens++;
    assert.equal(options.baudRate, 115200);
    await open?.();
  };
  port.close = async () => {
    assert.ok(!port.readable.locked && !port.writable.locked);
    closes++;
    await close?.();
  };
  const done = identifyBridge({serial, notify: state => phases.push(state), signal: ctrl.signal, timeoutMs});
  assert.equal(requests, 1, '必须在当前用户手势中选口，不能先 await');
  return {done, ctrl, phases, writes, port, input,
    unplug(device) { serial.dispatchEvent(Object.assign(new Event('disconnect'), {port: device})); },
    checkCleanup(opened = 1) {
      assert.equal(opens, opened); assert.equal(closes, opened);
      assert.ok(!port.readable.locked && !port.writable.locked);
      assert.equal(getEventListeners(serial, 'disconnect').length, 0);
      assert.equal(getEventListeners(ctrl.signal, 'abort').length, 0);
    },
  };
}

test('浏览器条件检查不申请权限', () => {
  const serial = {requestPort: () => assert.fail('不得选口')};
  assert.equal(availability({isSecureContext: false, navigator: {serial}}), 'insecure');
  assert.equal(availability({isSecureContext: true, navigator: {}}), 'unsupported');
  assert.equal(availability({isSecureContext: true, navigator: {serial}}), 'ready');
});

test('HELLO 字节与交接单一致；序号内的 C0、DB 必须转义', () => {
  assert.deepEqual(helloRequest(0x1234), bytes(tx));
  assert.deepEqual(helloRequest(0xdbc0), bytes(escapedTx));
});

test('真实入口：跨片转义、前置启动文本，核验后由用户断开且无其他命令', async t => {
  const f = fixture(t, {sequence: 0xdbc0, write(input) {
    for (const b of bytes('524f4dc0' + escapedRx)) input.enqueue(Uint8Array.of(b));
  }});
  await tick();
  assert.deepEqual(f.phases, ['choosing', 'waiting', 'verified']);
  f.ctrl.abort();
  await f.done;
  assert.deepEqual(f.writes, [escapedTx]);
  assert.equal(f.phases.at(-1), 'closed');
  f.checkCleanup();
});

for (const [name, hex, result] of [
  ['CRC 损坏', rx.replace('892cc0', '882cc0'), 'crc'],
  ['过期序号', 'c00181351210000045444b36302d4f54412f312e302e303a19c0', 'unexpected'],
  ['身份大小写/内容必须匹配', 'c00181341210000045444b36302d4f54412f312e302e31a83cc0', 'identity'],
  ['身份多出尾零', 'c00181341211000045444b36302d4f54412f312e302e3000f1b2c0', 'identity'],
  ['状态非零', 'c001813412010001198cc0', 'identity'],
  ['FAULT', 'c0014134120100000822c0', 'fault'],
  ['截断', 'c001813412c0', 'framing'],
  ['超长', 'c0' + '01'.repeat(1033) + 'c0', 'framing'],
  ['非法转义', 'c001db00c0', 'framing'],
]) {
  test(name + '：身份不通过，并关闭端口', async t => {
    const f = fixture(t, {write: input => input.enqueue(bytes(hex))});
    await f.done;
    assert.deepEqual(f.phases, ['choosing', 'waiting', result]);
    assert.deepEqual(f.writes, [tx]);
    f.checkCleanup();
  });
}

test('重复应答使已核验会话失效', async t => {
  const f = fixture(t, {write: input => input.enqueue(bytes(rx + rx))});
  await f.done;
  assert.deepEqual(f.phases, ['choosing', 'waiting', 'verified', 'unexpected']);
  assert.deepEqual(f.writes, [tx]);
  f.checkCleanup();
});

for (const [name, state] of [['NotFoundError', 'cancelled'], ['SecurityError', 'unavailable']]) {
  test('选择器拒绝：' + name + ' 不打开、不写入且清理监听', async t => {
    const f = fixture(t, {choose() { throw new DOMException('', name); }});
    await f.done;
    assert.deepEqual(f.phases, ['choosing', state]);
    assert.deepEqual(f.writes, []);
    f.checkCleanup(0);
  });
}

for (const why of ['拔出所选端口', 'EOF', '读错误', '等待超时']) {
  test(why + '：结束读循环、关闭所选端口且不重连', async t => {
    const f = fixture(t, {timeoutMs: why === '等待超时' ? 20 : 250});
    await tick();
    f.unplug(new EventTarget()); // 无关端口断开不能终止本会话。
    assert.deepEqual(f.phases, ['choosing', 'waiting']);
    if (why === '拔出所选端口') f.unplug(f.port);
    if (why === 'EOF') f.input.close();
    if (why === '读错误') f.input.error(new DOMException('', 'NetworkError'));
    await f.done;
    assert.equal(f.phases.at(-1), why === '等待超时' ? 'timeout' : 'dropped');
    assert.deepEqual(f.writes, [tx]);
    f.checkCleanup();
  });
}

// 用受控计时器证明 UI 的 promise 先于驱动的迟到结果结束，无需等待真实设备/超时时长。
for (const stage of ['choose', 'open', 'write', 'close']) {
  test(`${stage} 挂起时，超时或中止仍可结束 UI 会话`, async t => {
    let unblock, expire;
    const pending = new Promise(resolve => { unblock = resolve; });
    t.mock.method(globalThis, 'setTimeout', fn => { expire = fn; });
    const f = fixture(t, {[stage]: () => pending});
    let settled = false;
    f.done.then(() => { settled = true; });
    await tick();
    if (stage === 'choose' || stage === 'close') f.ctrl.abort();
    else expire();
    await tick();
    if (stage === 'close') { expire(); await tick(); }
    try {
      assert.equal(settled, true, '终态通知后页面不能无限 busy');
      assert.equal(f.phases.at(-1), {choose: 'closed', open: 'timeout', write: 'timeout', close: 'closeFailed'}[stage]);
    } finally {
      unblock(f.port); // 迟到的选择不可打开，迟到的 open 必须关口。
      await f.done;
      await tick();
    }
    assert.deepEqual(f.writes, ['write', 'close'].includes(stage) ? [tx] : []);
    f.checkCleanup(stage === 'choose' ? 0 : 1);
  });
}
