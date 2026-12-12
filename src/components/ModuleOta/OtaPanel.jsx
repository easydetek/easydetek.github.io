import React, {useEffect, useRef, useState} from 'react';
import {Bridge, availability} from './bridge.mjs';
import {runOta as runEdv151, MAX_BYTES as MAX_151, crc32Hex, packetCount} from './edv151.mjs';
import {runOta as runEdv11p} from './edv11p.mjs';

// EDV11P 的固件长度上限协议未写明，这里只做 1 MiB 的防呆。
const MAX_11P = 1024 * 1024;

const MODELS = {
  EDV151: {
    title: {zh: '升级 EDV151', en: 'Update EDV151'},
    note: {
      zh: '文本指令推包，每包 64 字节，上限 116 KB；模组收到 ota_end 后自校验并重启。',
      en: 'Text commands, 64 bytes per packet, 116 KB limit. The module verifies and restarts after ota_end.',
    },
    max: MAX_151,
    done: {
      zh: '指令已全部发出。模组正在校验并重启，升级结果以重启后的版本为准。',
      en: 'All commands were sent. The module is verifying and restarting; check the version after restart.',
    },
    run: (args) => runEdv151(args),
  },
  EDV11P: {
    title: {zh: '升级 EDV11P', en: 'Update EDV11P'},
    note: {
      zh: '十六进制帧，协商 MTU 后由模组按偏移拉包；模组上报 0x84 结果。',
      en: 'Hex frames: negotiate MTU, the module pulls by offset, then reports a 0x84 result.',
    },
    max: MAX_11P,
    done: {
      zh: '模组已上报升级成功。仍需重新读取模组版本确认。',
      en: 'The module reported success. Read the module version again to confirm.',
    },
    run: (args) => runEdv11p(args),
  },
};

const words = {
  zh: {
    model: '目标模组', file: 'OTA 文件', baud: '模组串口速率',
    none: '未选择文件。', tooBig: '超过本工具上限，未读取。', empty: '文件为空。', readError: '无法读取文件。',
    size: '字节', crc: 'CRC32', packets: '包数',
    confirm: '已核对文件与目标模组，确认开始写入。',
    start: '开始升级', cancel: '中止', running: '正在升级',
    idle: '未开始。', choose: '请在浏览器中选择开发板的原生 USB 串口，或取消。',
    connecting: '正在核验升级桥…', settingBaud: '正在设置模组串口速率…',
    cancelled: '已中止。', failed: '升级中止', log: '通信记录',
    noSerial: '浏览器不支持 Web Serial。请用桌面 Chrome 或 Edge。',
    insecure: '当前不是安全上下文。请用 HTTPS 或 localhost 打开。',
  },
  en: {
    model: 'Target module', file: 'OTA file', baud: 'Module baud rate',
    none: 'No file selected.', tooBig: 'Exceeds the limit of this tool. File not read.', empty: 'File is empty.', readError: 'Cannot read the file.',
    size: 'bytes', crc: 'CRC32', packets: 'packets',
    confirm: 'I checked the file and target module. Start writing.',
    start: 'Start update', cancel: 'Abort', running: 'Updating',
    idle: 'Not started.', choose: 'Select the board’s native USB port in the browser, or cancel.',
    connecting: 'Checking the bridge…', settingBaud: 'Setting the module baud rate…',
    cancelled: 'Aborted.', failed: 'Update stopped', log: 'Traffic log',
    noSerial: 'Web Serial is not available. Use desktop Chrome or Edge.',
    insecure: 'Not a secure context. Open over HTTPS or localhost.',
  },
};

const BAUD_RATES = [921600, 460800, 256000, 230400, 115200];

export default function OtaPanel({lang = 'zh'}) {
  const t = words[lang];
  const [model, setModel] = useState('EDV151');
  const cfg = MODELS[model];
  const [file, setFile] = useState({state: 'none'});
  const [baud, setBaud] = useState(921600);
  const [confirmed, setConfirmed] = useState(false);
  const [status, setStatus] = useState('idle');
  const [pct, setPct] = useState(0);
  const [log, setLog] = useState([]);
  const [capability, setCapability] = useState(null);
  const session = useRef(null);

  useEffect(() => { setCapability(availability(window)); }, []);
  useEffect(() => () => { session.current?.abort(); }, []);
  const push = msg => setLog(old => [...old.slice(-60), msg]);

  function switchModel(next) {
    setModel(next); setFile({state: 'none'}); setConfirmed(false); setPct(0); setStatus('idle'); setLog([]);
  }

  async function choose(f) {
    if (!f) { setFile({state: 'none'}); return; }
    if (f.size === 0) { setFile({name: f.name, size: 0, state: 'empty'}); return; }
    if (f.size > cfg.max) { setFile({name: f.name, size: f.size, state: 'tooBig', limit: cfg.max}); return; }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      setFile({name: f.name, size: bytes.length, state: 'ready', bytes, crc: crc32Hex(bytes), packets: packetCount(bytes.length)});
    } catch { setFile({name: f.name, size: f.size, state: 'readError'}); }
  }

  async function start() {
    if (!file.bytes || session.current) return;
    const controller = new AbortController();
    session.current = controller;
    setStatus('connecting'); setPct(0); setLog([]);
    let bridge;
    try {
      bridge = await Bridge.open({serial: navigator.serial, signal: controller.signal});
      push(`bridge ${await bridge.hello()}`);
      setStatus('settingBaud');
      await bridge.setBaud(baud);
      push(`set_baud ${baud}`);
      bridge.onFault = code => push(`fault ${code}`);
      setStatus('running');
      push(`${model} · ${file.name} · ${file.size} B · CRC32 ${file.crc}`);
      const out = await cfg.run({
        bridge, bytes: file.bytes, signal: controller.signal,
        onProgress: (done, total) => {
          const p = total ? Math.round((done / total) * 100) : 0;
          setPct(p);
          if (p === 100 || p % 20 === 0) push(`progress ${p}%`);
        },
      });
      push(`ok ${JSON.stringify(out).slice(0, 160)}`);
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
    done: cfg.done[lang], cancelled: t.cancelled, failed: t.failed,
  }[status] || '';
  const disabled = running || !file.bytes || !confirmed || capability !== 'ready';

  return <section>
    <h2>{cfg.title[lang]}</h2>
    <p>{cfg.note[lang]}</p>
    <div className="mo-row">
      <label className="mo-field">{t.model}
        <select value={model} onChange={e => switchModel(e.target.value)} disabled={running}>
          {Object.keys(MODELS).map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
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
      {file.state === 'tooBig' && <p>{t.tooBig}（{Math.round(file.limit / 1024)} KB）</p>}
      {file.state !== 'none' && file.state !== 'ready' && file.state !== 'tooBig' && <p>{t[file.state]}</p>}
    </div>
    <label className="mo-confirm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={running} /> {t.confirm}</label>
    <div className="mo-row">
      <button type="button" className="button button--primary" onClick={start} disabled={disabled}>
        {running ? t.running : t.start}
      </button>
      <button type="button" className="button button--secondary" onClick={() => session.current?.abort()} disabled={!running}>{t.cancel}</button>
    </div>
    {capability && capability !== 'ready' && <p role="status">{t[capability]}</p>}
    {running && <progress max={100} value={pct} aria-label={t.running} />}
    <p role="status">{statusText}</p>
    {log.length > 0 && <>
      <p className="mo-log-title">{t.log}</p>
      <pre className="mo-log">{log.join('\n')}</pre>
    </>}
  </section>;
}
