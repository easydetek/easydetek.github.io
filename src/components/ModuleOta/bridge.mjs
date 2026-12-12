// 主控到 EDK60 升级桥的帧层：SLIP + 定长头 + CRC16/CCITT-FALSE。
// 与板端 firmware/edk60-module-ota/main/wire.c、bridge.c 的约定一致。
export const IDENTITY = 'EDK60-OTA/1.0.0';
export const END = 0xc0, ESC = 0xdb;
const HEADER = 6, MAX_BODY = HEADER + 1024 + 2;

export const REQ = {HELLO: 0x01, SET_BAUD: 0x02, WRITE: 0x03, STOP: 0x04};
export const RSP = {RX: 0x40, FAULT: 0x41};
export const STATUS = {
  0: 'ok', 1: 'length', 2: 'state', 3: 'baud', 4: 'sequence', 5: 'uartConfig', 6: 'tx', 7: 'rx',
};

export function crc16(bytes) {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
  }
  return crc;
}

export function encodeFrame(type, seq, payload = []) {
  const p = Array.from(payload);
  if (p.length > 1024) throw Error('payload');
  const head = [1, type, seq & 255, seq >>> 8, p.length & 255, p.length >>> 8];
  const crc = crc16([...head, ...p]);
  const wire = [END];
  for (const b of [...head, ...p, crc & 255, crc >>> 8]) {
    if (b === END || b === ESC) wire.push(ESC, b === END ? 0xdc : 0xdd);
    else wire.push(b);
  }
  wire.push(END);
  return Uint8Array.from(wire);
}

export function decodeFrame(body) {
  if (body.length < HEADER + 2 || body[0] !== 1) throw Error('framing');
  const len = body[4] | (body[5] << 8);
  if (body.length !== HEADER + len + 2) throw Error('framing');
  if (crc16(body.slice(0, -2)) !== (body[body.length - 2] | (body[body.length - 1] << 8))) throw Error('crc');
  const type = body[1], seq = body[2] | (body[3] << 8), payload = body.slice(6, 6 + len);
  return {type, seq, payload, status: type === RSP.RX ? undefined : payload[0]};
}

// 只缓存不超过一帧；跨 read() 边界保留转义状态。
export function slipReceiver(onFrame) {
  let inside = false, escaped = false, body = [];
  return chunk => {
    for (let b of chunk) {
      if (b === END) {
        if (escaped) throw Error('framing');
        if (inside && body.length) onFrame(body);
        inside = true; body = []; continue;
      }
      if (!inside) continue;
      if (escaped) {
        if (b !== 0xdc && b !== 0xdd) throw Error('framing');
        b = b === 0xdc ? END : ESC; escaped = false;
      } else if (b === ESC) { escaped = true; continue; }
      if (body.length >= MAX_BODY) throw Error('framing');
      body.push(b);
    }
  };
}

export function availability(env) {
  if (!env.isSecureContext) return 'insecure';
  return env.navigator.serial?.requestPort ? 'ready' : 'unsupported';
}

// 一个会话只等一个命令应答；RX 由 onRx 单独收。
export class Bridge {
  constructor({port, reader, writer, closePort}) {
    this.port = port; this.reader = reader; this.writer = writer;
    this.closePort = closePort;
    this.seq = crypto.getRandomValues(new Uint16Array(1))[0];
    this.pending = null; this.closed = false; this.onRx = null; this.onFault = null;
  }

  static async open({serial, signal, timeoutMs = 3500, filters = [{usbVendorId: 0x303a, usbProductId: 0x1001}]}) {
    const port = await serial.requestPort({filters});
    let reader, writer, opened = false;
    const closePort = async () => {
      try { await port.close(); } catch { /* 已断开 */ }
    };
    await port.open({baudRate: 115200, flowControl: 'none'});
    opened = true;
    reader = port.readable.getReader();
    writer = port.writable.getWriter();
    const bridge = new Bridge({port, reader, writer, closePort});
    bridge.verified = false;
    bridge.pump(signal, timeoutMs);
    if (signal?.aborted) { await bridge.close(); throw Error('cancelled'); }
    return bridge;
  }

  // 后台读取：分发 RX / 唤醒等待中的命令 / 记录 FAULT。
  async pump(signal, timeoutMs) {
    const receive = slipReceiver(body => {
      const f = decodeFrame(body);
      if (f.type === RSP.RX) { this.onRx?.(f.payload); return; }
      if (f.type === RSP.FAULT) { this.onFault?.(f.payload[0]); return; }
      const p = this.pending;
      if (!p || p.type !== (f.type & 0x7f) || f.seq !== p.seq) return;
      this.pending = null;
      clearTimeout(p.timer);
      p.resolve(f);
    });
    const onAbort = () => { this.closed = true; this.reader.cancel().catch(() => {}); this.writer.abort().catch(() => {}); };
    signal?.addEventListener('abort', onAbort);
    this.timer = setTimeout(() => { if (!this.verified) this.fail('timeout'); }, timeoutMs);
    try {
      while (!this.closed) {
        const {value, done} = await this.reader.read();
        if (this.closed) break;
        if (done) { this.fail('dropped'); break; }
        receive(value);
      }
    } catch {
      if (!this.closed) this.fail('dropped');
    } finally {
      clearTimeout(this.timer);
      signal?.removeEventListener('abort', onAbort);
      this.pending?.reject?.(Error('closed'));
    }
  }

  fail(code) {
    if (this.closed) return;
    this.closed = true;
    this.failure = code;
    this.reader?.cancel().catch(() => {});
    this.writer?.abort().catch(() => {});
  }

  async command(type, payload = [], timeoutMs = 2000) {
    if (this.closed) throw Error(this.failure || 'closed');
    const seq = this.seq = (this.seq + 1) & 0xffff;
    const frame = encodeFrame(type, seq, payload);
    const reply = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending = null; reject(Error('timeout')); }, timeoutMs);
      this.pending = {type, seq, resolve, reject, timer};
    });
    await this.writer.write(frame);
    const f = await reply;
    if (this.pending?.timer) clearTimeout(this.pending.timer);
    if (f.status !== 0) throw Error(STATUS[f.status] || 'status');
    return f;
  }

  async hello() {
    const f = await this.command(REQ.HELLO, [], 3500);
    const expect = Array.from(IDENTITY, c => c.charCodeAt(0));
    const got = f.payload.slice(1);
    if (got.length !== expect.length || expect.some((b, i) => b !== got[i])) throw Error('identity');
    this.verified = true;
    clearTimeout(this.timer);
    return IDENTITY;
  }

  // rate 为模组侧 UART 速率；桥在切换成功后从 0 重新编号 RX。
  setBaud(rate) {
    const p = new Uint8Array(4);
    new DataView(p.buffer).setUint32(0, rate, true);
    return this.command(REQ.SET_BAUD, p);
  }

  write(bytes) {
    if (bytes.length < 1 || bytes.length > 1024) throw Error('length');
    return this.command(REQ.WRITE, bytes, 4000);
  }

  stop() { return this.command(REQ.STOP, []); }

  async close() {
    this.closed = true;
    clearTimeout(this.timer);
    try { this.reader?.releaseLock(); } catch { /* 已释放 */ }
    try { this.writer?.releaseLock(); } catch { /* 已释放 */ }
    await this.closePort?.();
  }
}
