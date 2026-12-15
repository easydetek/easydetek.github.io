import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCommand, checksum16, sum16, eraseCmd, writeCmd, readCmd, flashIdCmd, ackParser, runBurn, MAGIC, FLAG, CMD,
} from '../src/components/ModuleOta/rs6burn.mjs';

const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0').toUpperCase()).join(' ');

test('u16 校验为字累加取反', () => {
  assert.equal(sum16(Uint8Array.from([1, 0, 2, 0])), 3);
  assert.equal(checksum16(Uint8Array.from([1, 0, 2, 0])), 0xfffc);
  // 奇数长度尾部按单字节累加
  assert.equal(sum16(Uint8Array.from([1, 0, 2])), 3);
});

test('Flash ID 命令帧与手册字段布局一致', () => {
  const f = flashIdCmd(2);
  assert.deepEqual(Array.from(f.slice(0, 4)), MAGIC);
  assert.equal(f[4], 2);            // version
  assert.equal(f[5], FLAG.CHECKSUM); // flag
  assert.equal(f[12], CMD.FLASH_ID);
  assert.equal(f.length, 13);        // 12 字节固定头 + 1 字节扩展
  assert.equal((f[8] | (f[9] << 8)), 1); // plen = 1
});

test('擦除、写入、读取命令的扩展头长度', () => {
  assert.equal(eraseCmd(0x1000).length, 18);
  assert.equal((eraseCmd(0x1000)[8] | (eraseCmd(0x1000)[9] << 8)), 6);
  assert.equal(writeCmd(0, 16, 0x1234).length, 23);
  assert.equal((writeCmd(0, 16, 0x1234)[8] | (writeCmd(0, 16, 0x1234)[9] << 8)), 11);
  assert.equal(readCmd(0, 2).length, 21);
  assert.equal((readCmd(0, 2)[8] | (readCmd(0, 2)[9] << 8)), 9);
});

function ack({data = [], flag = FLAG.ACK | FLAG.CHECKSUM, version = 2} = {}) {
  const f = [...MAGIC, version, flag, 0, 0, ...u32(data.length), ...data];
  f[6] = 0; f[7] = 0;
  const s = checksum16(Uint8Array.from(f));
  f[6] = s & 0xff; f[7] = s >> 8;
  return Uint8Array.from(f);
}
function u32(v) { return [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]; }

test('ACK 解析器跨分片拼帧并跳过杂字节', () => {
  const frames = [];
  const feed = ackParser(f => frames.push(f));
  const a = ack({data: [1, 2, 3, 4]});
  feed(Uint8Array.from([0x59, 0x00, ...a.slice(0, 7)]));
  feed(a.slice(7));
  assert.equal(frames.length, 1);
  assert.equal(frames[0].plen, 4);
  assert.deepEqual(Array.from(frames[0].data), [1, 2, 3, 4]);
  assert.equal(frames[0].checksumOk, true);
});

// 模拟 RS6x 模组：接收 upgrade 进入烧录态；0x7E 回 'Y'；实现擦除、写、读、Flash ID。
class FakeModule {
  constructor(flashSize = 64 * 1024) {
    this.flash = new Uint8Array(flashSize).fill(0xff);
    this.state = 'app';
    this.buf = [];
    this.pendingWrite = null;
  }
  feed(chunk) { this.buf.push(...chunk); this.process(); }
  process() {
    for (;;) {
      if (this.state === 'app') {
        const s = String.fromCharCode(...this.buf);
        const at = s.indexOf('upgrade\r\n');
        if (at >= 0) { this.buf = this.buf.slice(at + 9); this.state = 'boot'; continue; }
        return;
      }
      // boot：先把写 Flash 后续的裸数据收完，再解析命令帧
      if (this.pendingWrite) {
        const w = this.pendingWrite;
        const take = Math.min(w.left, this.buf.length);
        w.buf.push(...this.buf.slice(0, take));
        this.buf = this.buf.slice(take);
        w.left -= take;
        if (w.left > 0) return;
        this.pendingWrite = null;
        const ok = sum16(Uint8Array.from(w.buf)) === w.dsum;
        if (ok) this.flash.set(w.buf, w.paddr);
        this.emit(ok ? ack() : ack({flag: FLAG.ACK | FLAG.CHECKSUM | FLAG.ERR, data: [1]}));
        continue;
      }
      // boot：找 magic
      if (this.buf.length < 4) return;
      let at = -1;
      for (let i = 0; i + 3 < this.buf.length; i++)
        if (this.buf[i] === 0x50 && this.buf[i + 1] === 0x53 && this.buf[i + 2] === 0x49 && this.buf[i + 3] === 0x43) { at = i; break; }
      if (at < 0) { this.buf = this.buf.slice(-3); return; }
      if (at > 0) this.buf = this.buf.slice(at);
      if (this.buf.length < 12) return;
      const plen = this.buf[8] | (this.buf[9] << 8) | (this.buf[10] << 16) | (this.buf[11] << 24);
      if (this.buf.length < 12 + plen) return;
      const frame = this.buf.slice(0, 12 + plen);
      this.buf = this.buf.slice(12 + plen);
      this.emit(this.handle(frame, plen));
    }
  }
  emit(bytes) { this.out?.(bytes); }
  handle(frame, plen) {
    const sum = checksum16(Uint8Array.from(frame));
    if (sum !== 0) return ack({flag: FLAG.ACK | FLAG.CHECKSUM | FLAG.ERR, data: [1]});
    const cmdid = frame[12];
    if (cmdid === CMD.FLASH_ID) return ack({data: [0xef, 0x40, 0x18, 0x00]});
    if (cmdid === CMD.ERASE) {
      const ce = frame[13];
      const addr = frame[14] | (frame[15] << 8) | (frame[16] << 16) | (frame[17] << 24);
      const size = ce === 1 ? 4096 : ce === 2 ? 32768 : 65536;
      this.flash.fill(0xff, addr, Math.min(addr + size, this.flash.length));
      return ack();
    }
    if (cmdid === CMD.WRITE) {
      const paddr = frame[13] | (frame[14] << 8) | (frame[15] << 16) | (frame[16] << 24);
      const pnum = frame[17] | (frame[18] << 8) | (frame[19] << 16) | (frame[20] << 24);
      const dsum = frame[21] | (frame[22] << 8);
      this.pendingWrite = {paddr, pnum, dsum, left: pnum * 256, buf: []};
      return ack();
    }
    if (cmdid === CMD.READ) {
      const paddr = frame[13] | (frame[14] << 8) | (frame[15] << 16) | (frame[16] << 24);
      const pnum = frame[17] | (frame[18] << 8) | (frame[19] << 16) | (frame[20] << 24);
      return ack({data: Array.from(this.flash.slice(paddr, paddr + pnum * 256))});
    }
    return ack({flag: FLAG.ACK | FLAG.CHECKSUM | FLAG.ERR, data: [4]});
  }
}

function bridgeFor(module, {maxChunk = 1024} = {}) {
  const bridge = {
    onRx: null, writes: 0,
    async write(bytes) {
      if (bytes.length > maxChunk) throw Error('bridgeLimit');
      bridge.writes++;
      module.out = b => setTimeout(() => bridge.onRx?.(b), 0);
      module.feed(Array.from(bytes));
    },
  };
  return bridge;
}

test('整包烧录：擦除→写入→读回校验', async () => {
  const module = new FakeModule();
  // 进更新模式：发 upgrade
  module.state = 'boot';
  const bridge = bridgeFor(module);
  const fw = Uint8Array.from({length: 5000}, (_, i) => (i * 7) & 0xff);
  const progress = [];
  const out = await runBurn({bridge, bytes: fw, onProgress: (l, p) => progress.push([l, p])});
  assert.equal(out.bytes, 5000);
  assert.equal(out.erased, 8192);
  assert.deepEqual(Array.from(module.flash.slice(0, 5000)), Array.from(fw));
  assert.ok(module.flash.slice(5000, 8192).every(v => v === 0xff), '尾部按 0xFF 填充，不破坏未用区');
  assert.ok(progress.some(([l]) => String(l).startsWith('erase')));
  assert.ok(progress.some(([l]) => String(l).startsWith('verify')));
});

test('读回不一致时报 verifyMismatch', async () => {
  const module = new FakeModule();
  module.state = 'boot';
  const origHandle = module.handle.bind(module);
  module.handle = (frame, plen) => {
    const r = origHandle(frame, plen);
    if (frame[12] === CMD.READ) {
      // 改掉一个数据字节并重算校验，模拟 Flash 内容与固件不一致
      const c = Array.from(r);
      c[12 + 5] ^= 0xff;
      c[6] = 0; c[7] = 0;
      const s = checksum16(Uint8Array.from(c));
      c[6] = s & 0xff; c[7] = s >> 8;
      return Uint8Array.from(c);
    }
    return r;
  };
  const bridge = bridgeFor(module);
  await assert.rejects(runBurn({bridge, bytes: Uint8Array.from([1, 2, 3])}), /verifyMismatch/);
});

test('模组回错误码时中止', async () => {
  const module = new FakeModule();
  module.state = 'boot';
  module.handle = () => ack({flag: FLAG.ACK | FLAG.CHECKSUM | FLAG.ERR, data: [5]});
  const bridge = bridgeFor(module);
  await assert.rejects(runBurn({bridge, bytes: Uint8Array.from([1, 2, 3])}), /flashErase/);
});

test('空固件被拒绝且不写任何东西', async () => {
  const module = new FakeModule();
  module.state = 'boot';
  const bridge = bridgeFor(module);
  await assert.rejects(runBurn({bridge, bytes: new Uint8Array(0)}), /empty/);
  assert.equal(bridge.writes, 0);
});
