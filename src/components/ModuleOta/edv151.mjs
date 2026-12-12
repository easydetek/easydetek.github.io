// EDV151-N-H01 文本指令式 OTA。
// 依据《EDV151-N-H01雷达串口通信协议》第 4.7 节：
//   ota_start → ota_info<包总数>,<总字节数>,<CRC32 HEX> → ota_data<包号>,<长度>,<HEX> → ota_end
// 每包 64 字节（除尾包），总字节数 ≤ 116 KB，结束后模组自校验并重启。
// 未台架验证的假设集中在此处：命令以 CRLF 结尾、CRC32 为 IEEE 802.3。

export const MAX_BYTES = 116 * 1024;
export const PACKET_BYTES = 64;
export const LINE = '\r\n';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function crc32Hex(bytes) {
  return crc32(bytes).toString(16).toUpperCase().padStart(8, '0');
}

export function toHex(bytes, start = 0, end = bytes.length) {
  let s = '';
  for (let i = start; i < end; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s.toUpperCase();
}

export function packetCount(total) {
  return Math.ceil(total / PACKET_BYTES);
}

export function otaStart() { return `ota_start${LINE}`; }

export function otaInfo(packets, totalBytes, crcHex) {
  return `ota_info${packets},${totalBytes},${crcHex}${LINE}`;
}

export function otaData(index, bytes, start, end) {
  return `ota_data${index},${end - start},${toHex(bytes, start, end)}${LINE}`;
}

export function otaEnd() { return `ota_end${LINE}`; }

export function encodeLine(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

// 模组按行回复 ok / 错误。跨 read() 保留半行；只回传完整行。
export function lineReceiver(onLine) {
  let buf = '';
  return chunk => {
    for (const b of chunk) {
      if (b === 0x0a) { const line = buf.replace(/\r$/, ''); buf = ''; if (line) onLine(line); }
      else if (buf.length < 512) buf += String.fromCharCode(b);
    }
  };
}

export function isOk(line) { return /^ok\b/i.test(line.trim()); }
export function isError(line) { return /\b(err|error|fail|ng)\b/i.test(line); }

// 发一条文本命令并等模组回一行；超时、错误行、连接断开都抛错。
export async function sendAndWait(bridge, text, {timeoutMs = 3000} = {}) {
  if (bridge.closed) throw Error(bridge.failure || 'closed');
  let settle;
  const done = new Promise((res, rej) => { settle = {res, rej}; });
  const timer = setTimeout(() => settle.rej(Error('moduleTimeout')), timeoutMs);
  // 半行状态要在整个等待期间保留，不能每收到一片就重建。
  bridge.onRx = lineReceiver(line => {
    clearTimeout(timer);
    if (isOk(line)) settle.res(line);
    else settle.rej(Error(isError(line) ? 'moduleError' : 'moduleReply'));
  });
  try {
    await bridge.write(encodeLine(text));
    return await done;
  } finally {
    clearTimeout(timer);
    bridge.onRx = null;
  }
}

// 完整升级流程；调用方负责已连上桥并设好波特率。
export async function runOta({bridge, bytes, onProgress = () => {}, signal, timeoutMs = 3000}) {
  if (!bytes.length) throw Error('empty');
  if (bytes.length > MAX_BYTES) throw Error('tooBig');
  const packets = packetCount(bytes.length);
  const crcHex = crc32Hex(bytes);
  const started = Date.now();
  const check = () => { if (signal?.aborted) throw Error('cancelled'); };

  check();
  await sendAndWait(bridge, otaStart(), {timeoutMs});
  check();
  await sendAndWait(bridge, otaInfo(packets, bytes.length, crcHex), {timeoutMs});
  for (let i = 0; i < packets; i++) {
    check();
    const start = i * PACKET_BYTES, end = Math.min(start + PACKET_BYTES, bytes.length);
    await sendAndWait(bridge, otaData(i, bytes, start, end), {timeoutMs});
    onProgress(i + 1, packets);
  }
  check();
  await sendAndWait(bridge, otaEnd(), {timeoutMs: timeoutMs * 4});
  return {packets, bytes: bytes.length, crcHex, elapsedMs: Date.now() - started};
}
