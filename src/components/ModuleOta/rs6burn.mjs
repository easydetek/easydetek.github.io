// 正和 RS6x/7x 固件下载（BURN）协议，用于 EDV163 模组烧录。
// 依据《RS6x_7x_固件下载_开发手册_V1.10》第 2、3 章，字段布局与 SDK
// host_sample 的 host_burn.c / host_burn_comm_struct.h 逐项核对：
//   固定头 12 字节：magic "PSIC"(4) + version(1) + flag(1) + checksum u16 + plen u32
//   命令头 plen = 扩展头长度；ACK 的 plen = 数据长度
//   checksum：从帧头起按 u16 小端逐个累加取反码（计算时 checksum 位填 0）
//   dchecksum：data 的 u16 累加和
//   同步：0x7E → 'Y'(0x59)；烧录前发 "upgrade\r\n" 进更新模式
//   写 Flash 命令 0x31：paddr u32 + pnum u32 + dchecksum u16（扩展头 11 字节），数据紧跟在后
//   擦除 0x30：ce_cmd(1) + addr u32（扩展头 6 字节）；4K 擦除 ce_cmd=0x01
//   读 0x32：paddr u32 + pnum u32（扩展头 9 字节），应答带 pnum*256 字节数据
//   获取 Flash ID 0x33：扩展头 1 字节，应答带 4 字节 ID

export const SYNC_BYTE = 0x7e;
export const SYNC_ACK = 0x59;
export const MAGIC = [0x50, 0x53, 0x49, 0x43]; // "PSIC"
export const CMD = {ERASE: 0x30, WRITE: 0x31, READ: 0x32, FLASH_ID: 0x33, SETPC: 0x11};
export const FLAG = {ACK: 1, CHECKSUM: 2, ERR: 4, RETRY: 8};
export const PAGE = 256;
export const ERASE_4K = 0x1000;
export const MAX_WRITE_PAGES = 64;   // 16 KB 上限，手册建议每笔 4 KB
export const MAX_READ_PAGES = 2;     // 手册：每笔读出不超过 2 个 page
export const DEFAULT_CHUNK_PAGES = 16; // 4 KB
export const UPGRADE_TEXT = 'upgrade\r\n';

const HEADER = 12;

export function bytes(...v) { return Uint8Array.from(v); }

export function u16le(v) { return [v & 0xff, (v >> 8) & 0xff]; }
export function u32le(v) { return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]; }

export function sum16(data, start = 0, end = data.length) {
  let s = 0;
  let i = start;
  for (; i + 1 < end; i += 2) s += data[i] | (data[i + 1] << 8);
  if (i < end) s += data[i];
  return s & 0xffff;
}

export function checksum16(data, start = 0, end = data.length) {
  return (~sum16(data, start, end)) & 0xffff;
}

export function ascii(text) { return Uint8Array.from(Array.from(text, c => c.charCodeAt(0) & 0xff)); }

// 固定头 + 扩展头（含 cmdid）。flag 带 checksum 位；checksum 字段先置零再算。
// plen 含 cmdid：与 SDK 的 CMD_*_EXT_SIZE 一致（写 11、擦 6、读 9、ID 1、SETPC 5）。
export function buildCommand({cmdid, ext = [], version = 2}) {
  const extBytes = Array.from(ext);
  const plen = extBytes.length + 1;
  const hdr = [...MAGIC, version, FLAG.CHECKSUM, 0, 0, ...u32le(plen)];
  const frame = [...hdr, cmdid, ...extBytes];
  const sum = checksum16(Uint8Array.from(frame));
  frame[6] = sum & 0xff;
  frame[7] = (sum >> 8) & 0xff;
  return Uint8Array.from(frame);
}

export function eraseCmd(addr, ceCmd = 0x01, version = 2) {
  return buildCommand({cmdid: CMD.ERASE, ext: [ceCmd, ...u32le(addr)], version});
}

export function writeCmd(addr, pages, dchecksum, version = 2) {
  return buildCommand({cmdid: CMD.WRITE, ext: [...u32le(addr), ...u32le(pages), ...u16le(dchecksum)], version});
}

export function readCmd(addr, pages, version = 2) {
  return buildCommand({cmdid: CMD.READ, ext: [...u32le(addr), ...u32le(pages)], version});
}

export function flashIdCmd(version = 2) {
  return buildCommand({cmdid: CMD.FLASH_ID, ext: [], version});
}

export function setpcCmd(addr, version = 2) {
  return buildCommand({cmdid: CMD.SETPC, ext: u32le(addr), version});
}

// 从数据流里切出 ACK 帧；magic 之前的内容（同步字节、日志）丢弃。
export function ackParser(onFrame) {
  let buf = [];
  return chunk => {
    for (const b of chunk) buf.push(b);
    for (;;) {
      let at = -1;
      for (let i = 0; i + 3 < buf.length; i++) {
        if (buf[i] === MAGIC[0] && buf[i + 1] === MAGIC[1] && buf[i + 2] === MAGIC[2] && buf[i + 3] === MAGIC[3]) { at = i; break; }
      }
      if (at < 0) { if (buf.length > 3) buf = buf.slice(-3); return; }
      if (at > 0) buf = buf.slice(at);
      if (buf.length < HEADER) return;
      const plen = (buf[8] | (buf[9] << 8) | (buf[10] << 16) | (buf[11] << 24)) >>> 0;
      if (plen > 0x100000) { buf = buf.slice(1); continue; } // 明显不对，重新找 magic
      if (buf.length < HEADER + plen) return;
      const frame = Uint8Array.from(buf.slice(0, HEADER + plen));
      buf = buf.slice(HEADER + plen);
      onFrame(parseAck(frame));
    }
  };
}

export function parseAck(frame) {
  const plen = (frame[8] | (frame[9] << 8) | (frame[10] << 16) | (frame[11] << 24)) >>> 0;
  const data = frame.slice(HEADER, HEADER + plen);
  const flag = frame[5];
  const version = frame[4];
  const stored = frame[6] | (frame[7] << 8);
  const hdrSum = checksum16(frame, 0, HEADER);
  const allSum = checksum16(frame, 0, frame.length);
  const checksumOk = !(flag & FLAG.CHECKSUM) || hdrSum === 0 || allSum === 0;
  return {
    version, flag, plen, data,
    ack: !!(flag & FLAG.ACK),
    error: !!(flag & FLAG.ERR),
    retry: !!(flag & FLAG.RETRY),
    errCode: (flag & FLAG.ERR) ? (data[0] ?? 0xff) : 0,
    checksumOk, stored,
  };
}

export const ERR_TEXT = {
  1: 'checksum', 2: 'command', 3: 'address', 4: 'undefined', 5: 'flashErase', 6: 'flashWrite', 7: 'flashRead', 8: 'length',
};

class Burner {
  constructor(bridge, version, timeoutMs) {
    this.bridge = bridge;
    this.version = version;
    this.timeoutMs = timeoutMs;
    this.queue = [];
    this.waiter = null;
    this.buf = [];
    this.parse = ackParser(f => this.onFrame(f));
  }

  attach(bridge) { this.bridge = bridge; }

  feed(chunk) {
    // 同步阶段之前可能混有 'Y' 或日志；统一走 magic 查找。
    this.parse(chunk);
  }

  onFrame(f) {
    if (this.waiter) {
      const w = this.waiter; this.waiter = null; clearTimeout(w.timer);
      w.resolve(f);
    } else this.queue.push(f);
  }

  next(timeoutMs = this.timeoutMs) {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiter = null; reject(Error('moduleTimeout')); }, timeoutMs);
      this.waiter = {resolve, reject, timer};
    });
  }

  // 把一段数据经桥发到模组 UART；桥单帧上限 1024 字节，需分片。
  async sendRaw(bytes) {
    for (let off = 0; off < bytes.length; off += 1024) {
      await this.bridge.write(bytes.slice(off, off + 1024));
    }
  }

  static check(f) {
    if (f.retry) throw Error('retry');
    if (f.error) throw Error(ERR_TEXT[f.errCode] || 'deviceError');
    if (!f.ack) throw Error('nack');
    if (!f.checksumOk) throw Error('checksum');
  }
}

// 发 0x7E 直到模组回 'Y'，周期 50ms。调用前需把桥设到低于 921600 的速率。
export async function syncBridge(bridge, {intervalMs = 50, timeoutMs = 6000, signal} = {}) {
  let synced = false;
  const prev = bridge.onRx;
  bridge.onRx = chunk => {
    for (const b of chunk) if (b === SYNC_ACK) synced = true;
  };
  try {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (signal?.aborted) throw Error('cancelled');
      await bridge.write(Uint8Array.from([SYNC_BYTE]));
      await new Promise(r => setTimeout(r, intervalMs));
      if (synced) return true;
    }
    throw Error('noSync');
  } finally {
    if (!synced) bridge.onRx = prev;
  }
}

export async function runBurn({bridge, bytes: fw, onProgress = () => {}, signal, timeoutMs = 3000, chunkPages = DEFAULT_CHUNK_PAGES, version = 2}) {
  fw = Uint8Array.from(fw);
  if (!fw.length) throw Error('empty');
  const check = () => { if (signal?.aborted) throw Error('cancelled'); };
  check();
  const b = new Burner(bridge, version, timeoutMs);
  bridge.onRx = chunk => b.feed(chunk);

  // 第一步：回读 Flash ID，同时确认帧头和校验被接受；版本不匹配时换用版本 1。
  let fid = null, used = version, lastErr = null;
  for (const v of [version, version === 2 ? 1 : 2]) {
    try {
      await b.sendRaw(flashIdCmd(v));
      const f = await b.next();
      Burner.check(f);
      if (f.plen !== 4) throw Error('flashIdLength');
      fid = [f.data[0], f.data[1], f.data[2], f.data[3]];
      used = v;
      b.version = v;
      break;
    } catch (e) { lastErr = e; }
  }
  if (!fid) throw lastErr || Error('flashId');
  const flashId = fid;

  // 擦除：从 0 到固件大小（4K 对齐），逐块 4K；芯片擦除（ce=0）绝不使用。
  const eraseEnd = Math.ceil(fw.length / ERASE_4K) * ERASE_4K;
  for (let addr = 0; addr < eraseEnd; addr += ERASE_4K) {
    check();
    await b.sendRaw(eraseCmd(addr, 0x01, b.version));
    Burner.check(await b.next());
    onProgress(`erase ${addr}/${eraseEnd}`, 0);
  }
  check();

  // 写入：paddr 256 对齐、每笔 chunkPages 个 page（4 KB），先头发指令，收 ACK 再发数据。
  const pages = chunkPages;
  for (let addr = 0; addr < fw.length; addr += pages * PAGE) {
    check();
    const block = new Uint8Array(pages * PAGE);
    block.fill(0xff);
    block.set(fw.slice(addr, Math.min(addr + pages * PAGE, fw.length)));
    const dsum = sum16(block);
    const pnum = block.length / PAGE;
    await b.sendRaw(writeCmd(addr, pnum, dsum, b.version));
    Burner.check(await b.next());
    await b.sendRaw(block);
    Burner.check(await b.next());
    onProgress(`write ${Math.min(addr + block.length, fw.length)}/${fw.length}`, Math.min(addr + block.length, fw.length) / fw.length);
  }
  check();

  // 读回校验：每笔最多 2 page，逐字节与固件比对（不足整页的尾部按 0xFF 填充比较）。
  const verifyPages = MAX_READ_PAGES;
  for (let addr = 0; addr < eraseEnd; addr += verifyPages * PAGE) {
    check();
    const pnum = Math.min(verifyPages, (eraseEnd - addr) / PAGE);
    await b.sendRaw(readCmd(addr, pnum, b.version));
    const f = await b.next(timeoutMs * 2);
    Burner.check(f);
    if (f.plen !== pnum * PAGE) throw Error('readLength');
    for (let i = 0; i < f.data.length; i++) {
      const at = addr + i;
      const expect = at < fw.length ? fw[at] : 0xff;
      if (f.data[i] !== expect) throw Error('verifyMismatch');
    }
    onProgress(`verify ${Math.min(addr + pnum * PAGE, eraseEnd)}/${eraseEnd}`, Math.min(addr + pnum * PAGE, eraseEnd) / eraseEnd);
  }

  bridge.onRx = null;
  return {bytes: fw.length, erased: eraseEnd, flashId, version: b.version};
}
