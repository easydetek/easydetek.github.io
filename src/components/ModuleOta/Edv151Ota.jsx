import React, {useEffect, useRef, useState} from 'react';
import {Bridge, availability} from './bridge.mjs';
import {MAX_BYTES, crc32Hex, packetCount, runOta} from './edv151.mjs';

const words = {
  zh: {
    title: '升级 EDV151',
    intro: `选择本地 OTA 文件，经 EDK60 上的升级桥写入 EDV151 模组。总字节数上限 ${MAX_BYTES / 1024} KB，每包 64 字节。`,
    file: 'OTA 文件', prompt: '选择文件', none: '未选择文件。',
    tooBig: `超过 ${MAX_BYTES / 1024} KB 上限，未读取。`, empty: '文件为空。', readError: '无法读取文件。',
    size: '字节', packets: '包数', crc: 'CRC32',
    baud: '模组串口速率', confirm: '已核对文件与目标模组，确认开始写入。',
    start: '开始升级', cancel: '中止', running: '正在升级',
    idle: '未开始。', needFile: '先选择 OTA 文件。', needConfirm: '请勾选确认后再开始。',
    noSerial: '浏览器不支持 Web Serial。请用桌面 Chrome 或 Edge。',
    insecure: '当前不是安全上下文。请用 HTTPS 或 localhost 打开。',
    choosing: '请在浏览器中选择开发板的原生 USB 串口，或取消。',
    connecting: '正在核验升级桥…', settingBaud: '正在设置模组串口速率…',
    done: '升级指令已全部发出，模组正在校验并重启。升级结果以模组重启后的版本为准，本工具不读取版本号。',
    failed: '升级中止',
    log: '通信记录',
    warn: '本流程尚未在台架上验证；命令结尾与 CRC32 变体按协议推断，首次实测请记录完整通信记录。',
  },
  en: {
    title: 'Update EDV151',
    intro: `Pick a local OTA file and write it to an EDV151 module through the EDK60 bridge. Limit ${MAX_BYTES / 1024} KB, 64 bytes per packet.`,
    file: 'OTA file', prompt: 'Choose a file', none: 'No file selected.',
    tooBig: `Exceeds the ${MAX_BYTES / 1024} KB limit. File not read.`, empty: 'File is empty.', readError: 'Cannot read the file.',
    size: 'bytes', packets: 'packets', crc: 'CRC32',
    baud: 'Module baud rate', confirm: 'I checked the file and target module. Start writing.',
    start: 'Start update', cancel: 'Abort', running: 'Updating',
    idle: 'Not started.', needFile: 'Choose an OTA file first.', needConfirm: 'Tick the confirmation first.',
    noSerial: 'Web Serial is not available. Use desktop Chrome or Edge.',
    insecure: 'Not a secure context. Open over HTTPS or localhost.',
    choosing: 'Select the board’s native USB port in the browser, or cancel.',
    connecting: 'Checking the bridge…', settingBaud: 'Setting the module baud rate…',
    done: 'All update commands were sent; the module is verifying and restarting. The result is the version after restart, which this tool does not read.',
    failed: 'Update stopped',
    log: 'Traffic log',
    warn: 'This flow has not been verified on a bench. Line terminator and CRC32 variant are inferred from the protocol; keep the full log on the first real test.',
  },
};

const BAUD_RATES = [921600, 460800, 256000, 230400, 115200];

export default function Edv151Ota({lang = 'zh'}) {
  const t = words[lang];
  const [file, setFile] = useState({state: 'none'});
  const [baud, setBaud] = useState(921600);
  const [confirmed, setConfirmed] = useState(false);
  const [status, setStatus] = useState('idle');
  const [progress, setProgress] = useState({done: 0, total: 0});
  const [log, setLog] = useState([]);
  const [capability, setCapability] = useState(null);
  const session = useRef(null);

  useEffect(() => { setCapability(availability(window)); }, []);
  useEffect(() => () => { session.current?.abort(); }, []);

  const push = msg => setLog(old => [...old.slice(-60), msg]);

  async function choose(f) {
    if (!f) { setFile({state: 'none'}); return; }
    if (f.size === 0) { setFile({name: f.name, size: 0, state: 'empty'}); return; }
    if (f.size > MAX_BYTES) { setFile({name: f.name, size: f.size, state: 'tooBig'}); return; }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      setFile({name: f.name, size: bytes.length, state: 'ready', bytes, crc: crc32Hex(bytes), packets: packetCount(bytes.length)});
    } catch { setFile({name: f.name, size: f.size, state: 'readError'}); }
  }

  async function start() {
    if (!file.bytes || session.current) return;
    const controller = new AbortController();
    session.current = controller;
    setStatus('connecting'); setProgress({done: 0, total: file.packets}); setLog([]);
    let bridge;
    try {
      bridge = await Bridge.open({serial: navigator.serial, signal: controller.signal});
      push(`bridge ${await bridge.hello()}`);
      setStatus('settingBaud');
      await bridge.setBaud(baud);
      push(`set_baud ${baud}`);
      bridge.onFault = code => push(`fault ${code}`);
      setStatus('running');
      push(`file ${file.name} · ${file.size} B · CRC32 ${file.crc} · ${file.packets} packets`);
      const out = await runOta({
        bridge, bytes: file.bytes, signal: controller.signal,
        onProgress: (done, total) => {
          setProgress({done, total});
          if (done === 1 || done === total || done % 100 === 0) push(`ota_data ${done}/${total}`);
        },
      });
      push(`done ${out.packets} packets in ${(out.elapsedMs / 1000).toFixed(1)} s`);
      setStatus('done');
    } catch (e) {
      const cancelled = e.message === 'cancelled' || e.name === 'NotFoundError';
      push(`stop ${cancelled ? 'cancelled' : e.message}`);
      setStatus(cancelled ? 'cancelled' : 'failed');
    } finally {
      if (bridge) { try { await bridge.close(); } catch { /* 已断开 */ } }
      session.current = null;
    }
  }

  const running = ['connecting', 'settingBaud', 'running'].includes(status);
  const statusText = {
    idle: t.idle, connecting: t.connecting, settingBaud: t.settingBaud, running: t.running,
    done: t.done, cancelled: t.failed, failed: t.failed,
  }[status] || '';
  const disabled = running || !file.bytes || !confirmed || capability !== 'ready';

  return <section>
    <h2>{t.title}</h2>
    <p>{t.intro}</p>
    <div className="mo-row">
      <label className="mo-field">{t.file}
        <input type="file" onChange={e => choose(e.target.files[0])} disabled={running} />
      </label>
      <label className="mo-field">{t.baud}
        <select value={baud} onChange={e => setBaud(Number(e.target.value))} disabled={running}>
          {BAUD_RATES.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
      </label>
    </div>
    <div className="mo-summary" role="status">
      {file.state === 'none' && <p>{t.none}</p>}
      {file.name && <p>{file.name} · {file.size} {t.size}</p>}
      {file.state === 'ready' && <p>{t.crc}: <code>{file.crc}</code> · {t.packets}: {file.packets}</p>}
      {file.state !== 'none' && file.state !== 'ready' && <p>{t[file.state]}</p>}
    </div>
    <label className="mo-confirm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={running} /> {t.confirm}</label>
    <div className="mo-row">
      <button type="button" className="button button--primary" onClick={start} disabled={disabled}>
        {running ? t.running : t.start}
      </button>
      <button type="button" className="button button--secondary" onClick={() => session.current?.abort()} disabled={!running}>{t.cancel}</button>
    </div>
    {capability && capability !== 'ready' && <p role="status">{t[capability]}</p>}
    {progress.total > 0 && <progress max={progress.total} value={progress.done} aria-label={t.running} />}
    <p role="status">{statusText}</p>
    {log.length > 0 && <>
      <p className="mo-log-title">{t.log}</p>
      <pre className="mo-log">{log.join('\n')}</pre>
    </>}
  </section>;
}

