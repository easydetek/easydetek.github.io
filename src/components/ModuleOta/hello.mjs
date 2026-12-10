// 唯一的发送入口是空载荷 HELLO。不要把本模块扩展成通用串口终端。
export const IDENTITY = 'EDK60-OTA/1.0.0';
const END = 0xc0, ESC = 0xdb, HEADER = 6, MAX_BODY = HEADER + 1024 + 2;
const identityBytes = Uint8Array.from(IDENTITY, c => c.charCodeAt(0));

export function crc16(bytes) {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
  }
  return crc;
}

export function helloRequest(seq) {
  const head = [1, 1, seq & 255, seq >>> 8, 0, 0];
  const crc = crc16(head), wire = [END];
  for (const b of [...head, crc & 255, crc >>> 8]) {
    if (b === END || b === ESC) wire.push(ESC, b === END ? 0xdc : 0xdd);
    else wire.push(b);
  }
  return Uint8Array.from([...wire, END]);
}

// 启动日志不在帧内；只缓存一帧，保留跨 read() 边界的转义状态。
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

const u16 = (a, i) => a[i] | (a[i + 1] << 8);
export function checkHello(body, seq) {
  if (body.length < HEADER + 2 || body[0] !== 1 || body.length !== HEADER + u16(body, 4) + 2) throw Error('framing');
  if (crc16(body.slice(0, -2)) !== u16(body, body.length - 2)) throw Error('crc');
  if (body[1] === 0x41) throw Error('fault');
  if (body[1] !== 0x81 || u16(body, 2) !== seq) throw Error('unexpected');
  if (body[6] !== 0 || u16(body, 4) !== identityBytes.length + 1 || identityBytes.some((b, i) => b !== body[7 + i])) throw Error('identity');
}

export function availability(env) {
  if (!env.isSecureContext) return 'insecure';
  return env.navigator.serial?.requestPort ? 'ready' : 'unsupported';
}

// 择端口必须由点击事件同步发起；不枚举缓存授权、重试或自动重连。
export async function identifyBridge({serial, signal, notify, timeoutMs = 3500}) {
  let port, reader, writer, timer, ended, opened = false, verified = false;
  let stopWaiting;
  const stopped = new Promise(resolve => { stopWaiting = resolve; });
  // 浏览器/驱动的 close 也可能不返回；已发起关闭但无法确认时不能无限占用 UI。
  const closePort = async () => {
    let closeTimer;
    try {
      await Promise.race([port.close(), new Promise((_, reject) => {
        closeTimer = setTimeout(() => reject(Error('closeFailed')), timeoutMs);
      })]);
    } catch { if (ended !== 'dropped') notify('closeFailed'); }
    finally { clearTimeout(closeTimer); }
  };
  const finish = code => {
    if (ended) return;
    ended = code;
    stopWaiting();
    notify(code);
    // 唤醒阻塞中的读写；finally 中统一归还锁并关口。
    reader?.cancel().catch(() => {});
    writer?.abort().catch(() => {});
  };
  const abort = () => finish('closed');
  const unplug = e => { if (port && (e.target === port || e.port === port)) finish('dropped'); };
  signal.addEventListener('abort', abort);
  serial.addEventListener('disconnect', unplug);
  try {
    if (signal.aborted) return;
    notify('choosing');
    // 限定原生 ESP USB Serial/JTAG，不用 VID/PID 代替协议身份。
    port = await Promise.race([serial.requestPort({filters: [{usbVendorId: 0x303a, usbProductId: 0x1001}]}), stopped]);
    if (ended) return;
    notify('waiting');
    if (ended) return;
    timer = setTimeout(() => finish('timeout'), timeoutMs);
    await Promise.race([port.open({baudRate: 115200, flowControl: 'none'}).then(() => {
      // open 不能中途取消；若迟于超时/中止才完成，直接关口，绝不进入 HELLO。
      if (ended) return closePort();
      opened = true;
    }), stopped]);
    if (ended) return;
    reader = port.readable.getReader();
    writer = port.writable.getWriter();
    const seq = crypto.getRandomValues(new Uint16Array(1))[0];
    const receive = slipReceiver(body => {
      checkHello(body, seq);
      if (verified) throw Error('unexpected');
      verified = true;
      clearTimeout(timer);
      notify('verified');
    });
    await Promise.race([writer.write(helloRequest(seq)), stopped]);
    while (!ended) {
      const {value, done} = await reader.read();
      if (ended) break;
      if (done) { finish('dropped'); break; }
      receive(value);
    }
  } catch (e) {
    const known = ['framing', 'crc', 'identity', 'unexpected', 'fault'];
    finish(!port && e.name === 'NotFoundError' ? 'cancelled' : known.includes(e.message) ? e.message : opened ? 'dropped' : 'unavailable');
  } finally {
    clearTimeout(timer);
    serial.removeEventListener('disconnect', unplug);
    signal.removeEventListener('abort', abort);
    reader?.releaseLock();
    writer?.releaseLock();
    if (opened) await closePort();
  }
}
