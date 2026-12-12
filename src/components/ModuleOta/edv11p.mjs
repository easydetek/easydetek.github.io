// EDV11P 十六进制帧 OTA。
// 依据《EDV11P串口通用协议》：
//   帧：45 44 | 总长 u16 BE | msg id u16 BE | op | type | 载荷长 u16 BE | 载荷 | 校验
//   校验：从帧头起按字节求和，对 256 取余
//   op：0xA0 主机请求 / 0xA1 主机设置 / 0xA2 从机应答 / 0xA3 从机主动上报
// OTA：0x80 从机版本 → 0x81 协商 MTU → 0x82 升级通知 → 0x83 从机按偏移拉包 → 0x84 结果
// 未台架验证：0x83 的发起方向按指令表“由从机向主机发起”实现（模块发 Get，主机回 Report），
// 而示例表写成主机发送；两者矛盾，以指令表为准并记录在案。

export const OP = {GET: 0xa0, SET: 0xa1, REPORT: 0xa2, STATUS: 0xa3};
export const TYPE = {VERSION: 0x80, MTU: 0x81, NOTIFY: 0x82, DATA: 0x83, RESULT: 0x84};
const HEAD = [0x45, 0x44];

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes, start = 0, end = bytes.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function checksum(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length - 1; i++) sum = (sum + bytes[i]) & 0xff;
  return sum;
}

export function frame({msgId = 1, op, type, value = []}) {
  const v = Array.from(value);
  const total = 2 + 2 + 2 + 1 + 1 + 2 + v.length + 1;
  const out = [...HEAD,
    (total >> 8) & 0xff, total & 0xff,
    (msgId >> 8) & 0xff, msgId & 0xff,
    op, type,
    (v.length >> 8) & 0xff, v.length & 0xff,
    ...v, 0];
  out[out.length - 1] = checksum(out);
  return Uint8Array.from(out);
}

// 流式解析：丢弃帧头前的杂字节，长度或校验不对就丢一字节重新同步。
export function frameParser(onFrame) {
  let buf = [];
  return chunk => {
    buf.push(...chunk);
    for (;;) {
      while (buf.length && buf[0] !== 0x45) buf.shift();
      if (buf.length < 4) return;
      if (buf[1] !== 0x44) { buf.shift(); continue; }
      const total = (buf[2] << 8) | buf[3];
      if (total < 11 || total > 4 + 1024 + 8) { buf.shift(); continue; }
      if (buf.length < total) return;
      const cand = buf.slice(0, total);
      if (checksum(cand) !== cand[cand.length - 1]) { buf.shift(); continue; }
      buf = buf.slice(total);
      const valueLen = (cand[8] << 8) | cand[9];
      if (valueLen !== total - 11) continue;
      onFrame({
        msgId: (cand[4] << 8) | cand[5],
        op: cand[6], type: cand[7],
        value: cand.slice(10, 10 + valueLen),
      });
    }
  };
}

const u32 = (a, i) => ((a[i] << 24) >>> 0) + (a[i + 1] << 16) + (a[i + 2] << 8) + a[i + 3];
const be32 = n => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];

// 帧收发器：一个主机 msg id 序列 + 等待队列。
export class Link {
  constructor(bridge, {timeoutMs = 3000} = {}) {
    this.bridge = bridge;
    this.timeoutMs = timeoutMs;
    this.msgId = 1;
    this.queue = [];
    this.waiters = [];
    this.closed = false;
    this.parse = frameParser(f => this.dispatch(f));
    bridge.onRx = chunk => this.parse(chunk);
  }

  dispatch(f) {
    const waiter = this.waiters.find(w => w.match(f));
    if (waiter) { this.waiters.splice(this.waiters.indexOf(waiter), 1); clearTimeout(waiter.timer); waiter.resolve(f); }
    else this.queue.push(f);
  }

  next(match, timeoutMs = this.timeoutMs) {
    const hit = this.queue.findIndex(match);
    if (hit >= 0) return Promise.resolve(this.queue.splice(hit, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        reject(Error('moduleTimeout'));
      }, timeoutMs);
      const waiter = {match, resolve, timer};
      this.waiters.push(waiter);
    });
  }

  async request(op, type, value = [], expectType = type) {
    // 首个请求用 msg id 1；协议要求 0~0xFFF0 循环。
    const id = this.msgId;
    this.msgId = (this.msgId + 1) & 0xffff;
    const wait = this.next(f => f.type === expectType && (f.op === OP.REPORT || f.op === OP.STATUS));
    await this.bridge.write(frame({msgId: id, op, type, value}));
    return wait;
  }

  // 最先到达的帧胜出，其余等待者立即摘除，避免留下迟到的回调。
  race(matchers, timeoutMs = this.timeoutMs) {
    return new Promise((resolve, reject) => {
      const made = matchers.map((match, index) => {
        const waiter = {
          match: f => match(f) || null,
          resolve: f => { cleanup(); resolve({index, frame: f}); },
        };
        return waiter;
      });
      const timer = setTimeout(() => { cleanup(); reject(Error('moduleTimeout')); }, timeoutMs);
      const cleanup = () => {
        clearTimeout(timer);
        for (const w of made) {
          const i = this.waiters.indexOf(w);
          if (i >= 0) this.waiters.splice(i, 1);
        }
      };
      for (const w of made) this.waiters.push(w);
    });
  }

  async reply(msgId, type, value) {
    await this.bridge.write(frame({msgId, op: OP.REPORT, type, value}));
  }
}

// 完整升级：查询版本 → 协商 MTU → 通知 → 逐包应答从机拉取 → 等结果。
export async function runOta({bridge, bytes, onProgress = () => {}, signal, timeoutMs = 3000, pullTimeoutMs = 15000}) {
  if (!bytes.length) throw Error('empty');
  const link = new Link(bridge, {timeoutMs});
  const check = () => { if (signal?.aborted) throw Error('cancelled'); };

  check();
  const ver = await link.request(OP.GET, TYPE.VERSION, []);
  const softwareId = (ver.value[0] << 8) | ver.value[1];
  check();

  const mtuResp = await link.request(OP.SET, TYPE.MTU, [0x01, 0x00]);
  const deviceMtu = (mtuResp.value[0] << 8) | mtuResp.value[1];
  const mtu = Math.min(256, deviceMtu) || 64;
  check();

  const total = bytes.length;
  const crc = crc32(bytes);
  const notify = await link.request(OP.SET, TYPE.NOTIFY,
    [(softwareId >> 8) & 0xff, softwareId & 0xff, ...be32(total), ...be32(crc)]);
  if (notify.value[0] !== 0x01) throw Error('notifyRejected');
  check();

  // 从机按偏移拉包；主机逐包回数据，直到从机上报结果。
  const deadline = Date.now() + pullTimeoutMs;
  for (;;) {
    check();
    if (Date.now() > deadline) throw Error('noPullRequest');
    const {index, frame: req} = await link.race([
      f => f.type === TYPE.DATA && f.op === OP.GET,
      f => f.type === TYPE.RESULT,
    ], pullTimeoutMs);
    if (index === 1) {
      if (req.value[0] !== 0x01) throw Error('moduleFailed');
      return {bytes: total, mtu, softwareId, crc: crc.toString(16).toUpperCase().padStart(8, '0')};
    }
    const offset = u32(req.value, 0);
    if (offset >= total) throw Error('offsetOutOfRange');
    const end = Math.min(offset + mtu, total);
    await link.reply(req.msgId, TYPE.DATA, [...be32(offset), ...bytes.slice(offset, end)]);
    onProgress(end, total);
  }
}
