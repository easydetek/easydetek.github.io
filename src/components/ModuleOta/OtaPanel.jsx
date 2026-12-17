import React, {useEffect, useRef, useState} from 'react';
import {Bridge, availability} from './bridge.mjs';
import {runOta as runEdv151, MAX_BYTES as MAX_151, crc32Hex, packetCount} from './edv151.mjs';
import {runOta as runEdv11p} from './edv11p.mjs';
import {readIdentity as readEdv163, BAUD as BAUD_163} from './edv163.mjs';
import {runBurn, syncBridge, ascii, UPGRADE_TEXT} from './rs6burn.mjs';

const COMMUNITY_FAIL =
  'https://community.easydetek.com/?utm_source=docs&utm_medium=tool-failure&utm_campaign=module-ota';

const MAX_11P = 1024 * 1024;
const MAX_BURN = 4 * 1024 * 1024;

const MODELS = {
  EDV151: {
    mode: 'ota',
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
    run: args => runEdv151(args),
  },
  EDV11P: {
    mode: 'ota',
    title: {zh: '升级 EDV11P', en: 'Update EDV11P'},
    note: {
      zh: '十六进制帧，协商 MTU 后由模组按偏移拉包；模组上报 0x84 结果。',
      en: 'Hex frames: negotiate MTU, the module pulls by offset, then reports a 0x84 result.',
    },
    max: MAX_11P,
    done: {
      zh: '模组已上报升级成功。',
      en: 'The module reported success.',
    },
    run: args => runEdv11p(args),
  },
  EDV163: {
    mode: 'burn',
    appBaud: BAUD_163,
    title: {zh: '升级 EDV163', en: 'Update EDV163'},
    note: {
      zh: '通过正和 BURN 协议写入 Flash：发 upgrade 进入烧录模式，同步后擦除、写入并读回校验。',
      en: 'Writes flash over the Possumic BURN protocol: send upgrade, sync, erase, write and verify by read-back.',
    },
    max: MAX_BURN,
    done: {
      zh: '写入并校验完成。请给模组重新上电，再用“读取版本”确认固件版本。',
      en: 'Written and verified. Power-cycle the module, then use Read version to confirm the firmware.',
    },
  },
};

const words = {
  zh: {
    model: '目标模组', file: 'OTA 文件', baud: '模组串口速率', baudSync: '烧录同步速率', read: '读取版本',
    none: '未选择文件。', tooBig: '超过本工具上限，未读取。', empty: '文件为空。', readError: '无法读取文件。',
    size: '字节', crc: 'CRC32', packets: '包数',
    confirm: '已核对文件与目标模组，确认开始写入。',
    start: '开始升级', cancel: '中止', running: '正在通信',
    idle: '未开始。', connecting: '正在核验升级桥…', settingBaud: '正在设置模组串口速率…',
    cancelled: '已中止。', failed: '通信中止', log: '通信记录',
    device: '设备 ID', firmware: '固件版本', protocol: '协议版本', vendor: '厂商 ID', flashId: 'Flash ID',
    noSerial: '浏览器不支持 Web Serial。请用桌面 Chrome 或 Edge。',
    insecure: '当前不是安全上下文。请用 HTTPS 或 localhost 打开。',
  },
  en: {
    model: 'Target module', file: 'OTA file', baud: 'Module baud rate', baudSync: 'Burn sync baud', read: 'Read version',
    none: 'No file selected.', tooBig: 'Exceeds the limit of this tool. File not read.', empty: 'File is empty.', readError: 'Cannot read the file.',
    size: 'bytes', crc: 'CRC32', packets: 'packets',
    confirm: 'I checked the file and target module. Start writing.',
    start: 'Start update', cancel: 'Abort', running: 'Working',
    idle: 'Not started.', connecting: 'Checking the bridge…', settingBaud: 'Setting the module baud rate…',
    cancelled: 'Aborted.', failed: 'Stopped', log: 'Traffic log',
    device: 'Device ID', firmware: 'Firmware', protocol: 'Protocol version', vendor: 'Vendor ID', flashId: 'Flash ID',
    noSerial: 'Web Serial is not available. Use desktop Chrome or Edge.',
    insecure: 'Not a secure context. Open over HTTPS or localhost.',
  },
};

const BAUD_RATES = [921600, 460800, 256000, 230400, 115200];
// 烧录同步要求低于 921600
const SYNC_RATES = [460800, 256000, 230400, 115200];

const sleep = ms => new Promise(r => setTimeout(r, ms));

export default function OtaPanel({lang = 'zh'}) {
  const t = words[lang];
  const [model, setModel] = useState('EDV151');
  const cfg = MODELS[model];
  const isRead = cfg.mode === 'read';
  const isBurn = cfg.mode === 'burn';
  const [file, setFile] = useState({state: 'none'});
  const [baud, setBaud] = useState(921600);
  const [syncBaud, setSyncBaud] = useState(460800);
  const [confirmed, setConfirmed] = useState(false);
  const [status, setStatus] = useState('idle');
  const [pct, setPct] = useState(0);
  const [readout, setReadout] = useState(null);
  const [log, setLog] = useState([]);
  const [copied, setCopied] = useState(false);
  const [capability, setCapability] = useState(null);
  const session = useRef(null);

  useEffect(() => { setCapability(availability(window)); }, []);
  useEffect(() => () => { session.current?.abort(); }, []);
  const push = msg => setLog(old => [...old.slice(-80), msg]);

  function switchModel(next) {
    setModel(next); setFile({state: 'none'}); setConfirmed(false); setPct(0);
    setStatus('idle'); setLog([]); setReadout(null);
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
    if (session.current) return;
    if (!isRead && !file.bytes) return;
    const controller = new AbortController();
    session.current = controller;
    setStatus('connecting'); setPct(0); setLog([]); setReadout(null);
    let bridge;
    try {
      bridge = await Bridge.open({serial: navigator.serial, signal: controller.signal});
      push(`bridge ${await bridge.hello()}`);
      bridge.onFault = code => push(`fault ${code}`);
      if (isRead) {
        setStatus('settingBaud');
        await bridge.setBaud(cfg.baud);
        push(`set_baud ${cfg.baud}`);
        setStatus('running');
        const out = await cfg.run({bridge, signal: controller.signal});
        setReadout(out);
        push(`version ${out.deviceId} ${out.firmware}`);
      } else if (isBurn) {
        push(`${model} · ${file.name} · ${file.size} B`);
        setStatus('settingBaud');
        await bridge.setBaud(cfg.appBaud);
        push(`set_baud ${cfg.appBaud}`);
        await bridge.write(ascii(UPGRADE_TEXT));
        push('upgrade');
        await sleep(300);
        await bridge.setBaud(syncBaud);
        push(`set_baud ${syncBaud}`);
        setStatus('running');
        await syncBridge(bridge, {signal: controller.signal, timeoutMs: 6000});
        push('sync ok');
        const out = await runBurn({
          bridge, bytes: file.bytes, signal: controller.signal,
          onProgress: (label, p) => {
            const n = Math.round((p || 0) * 100);
            setPct(n);
            if (String(label).startsWith('erase') || String(label).startsWith('write')) {
              if (n === 0 || n === 100 || n % 20 === 0) push(label);
            }
          },
        });
        push(`ok flash ${out.flashId.map(b => b.toString(16).padStart(2, '0')).join('')} · ${out.bytes} B · ver ${out.version}`);
      } else {
        setStatus('settingBaud');
        await bridge.setBaud(baud);
        push(`set_baud ${baud}`);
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
      }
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

  async function readVersionNow() {
    if (session.current) return;
    const controller = new AbortController();
    session.current = controller;
    setStatus('connecting'); setLog([]); setReadout(null);
    let bridge;
    try {
      bridge = await Bridge.open({serial: navigator.serial, signal: controller.signal});
      push(`bridge ${await bridge.hello()}`);
      await bridge.setBaud(BAUD_163);
      push(`set_baud ${BAUD_163}`);
      const out = await readEdv163({bridge, signal: controller.signal});
      setReadout(out);
      push(`version ${out.deviceId} ${out.firmware}`);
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
  async function copyLog() {
    try {
      await navigator.clipboard.writeText(log.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { setCopied(false); }
  }
  const statusText = {
    idle: t.idle, connecting: t.connecting, settingBaud: t.settingBaud, running: t.running,
    done: cfg.done ? cfg.done[lang] : '', cancelled: t.cancelled, failed: t.failed,
  }[status] || '';
  const disabled = running || capability !== 'ready' || (!isRead && (!file.bytes || !confirmed));

  return <section>
    <h2>{cfg.title[lang]}</h2>
    <p>{cfg.note[lang]}</p>
    <div className="mo-row">
      <label className="mo-field">{t.model}
        <select value={model} onChange={e => switchModel(e.target.value)} disabled={running}>
          {Object.keys(MODELS).map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      {!isRead && <label className="mo-field">{t.file}
        <input type="file" onChange={e => choose(e.target.files[0])} disabled={running} />
      </label>}
      {!isBurn && <label className="mo-field">{isRead ? t.baud : t.baud}
        <select value={isRead ? cfg.baud : baud} onChange={e => setBaud(Number(e.target.value))} disabled={running || isRead}>
          {(isRead ? [cfg.baud] : BAUD_RATES).map(r => <option key={r} value={r}>{r}</option>)}
        </select>
      </label>}
      {isBurn && <label className="mo-field">{t.baudSync}
        <select value={syncBaud} onChange={e => setSyncBaud(Number(e.target.value))} disabled={running}>
          {SYNC_RATES.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
      </label>}
    </div>
    {!isRead && <div className="mo-summary" role="status">
      {file.state === 'none' && <p>{t.none}</p>}
      {file.name && <p>{file.name} · {file.size} {t.size}</p>}
      {file.state === 'ready' && <p>{t.crc}: <code>{file.crc}</code> · {t.packets}: {file.packets}</p>}
      {file.state === 'tooBig' && <p>{t.tooBig}（{Math.round(file.limit / 1024)} KB）</p>}
      {file.state !== 'none' && file.state !== 'ready' && file.state !== 'tooBig' && <p>{t[file.state]}</p>}
    </div>}
    {!isRead && <label className="mo-confirm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={running} /> {t.confirm}</label>}
    <div className="mo-row">
      <button type="button" className="button button--primary" onClick={start} disabled={disabled}>
        {running ? t.running : isRead ? t.read : t.start}
      </button>
      {isBurn && <button type="button" className="button button--secondary" onClick={readVersionNow} disabled={running || capability !== 'ready'}>{t.read}</button>}
      <button type="button" className="button button--secondary" onClick={() => session.current?.abort()} disabled={!running}>{t.cancel}</button>
    </div>
    {capability && capability !== 'ready' && <p role="status">{t[capability]}</p>}
    {running && !isRead && <progress max={100} value={pct} aria-label={t.running} />}
    <p role="status">{statusText}</p>
    {readout && <div className="mo-summary" role="status">
      <p>{t.device}: <code>{readout.deviceId || '—'}</code></p>
      <p>{t.firmware}: <code>{readout.firmware || '—'}</code></p>
      <p>{t.protocol}: <code>{readout.protocolVersion}</code> · {t.vendor}: <code>{readout.vendorId || '—'}</code></p>
    </div>}
    {log.length > 0 && <>
      <p className="mo-log-title">{t.log}</p>
      <pre className="mo-log">{log.join('\n')}</pre>
    </>}
    {status === 'failed' && log.length > 0 && <div className="mo-community" role="note">
      <span>{lang === 'en' ? 'Update stopped?' : '升级中断了？'}</span>
      <button type="button" className="button button--sm button--secondary" onClick={copyLog}>
        {copied ? (lang === 'en' ? 'Copied' : '已复制') : (lang === 'en' ? 'Copy log' : '复制通信记录')}
      </button>
      <a href={COMMUNITY_FAIL} target="_blank" rel="noopener noreferrer">
        {lang === 'en' ? 'Ask in the developer community' : '到开发者社区提问'}
      </a>
    </div>}
  </section>;
}
