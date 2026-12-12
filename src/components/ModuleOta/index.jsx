import React, {useEffect, useRef, useState} from 'react';
import {availability, identifyBridge, IDENTITY} from './hello.mjs';
import Edv151Ota from './Edv151Ota';
import './module-ota.css';

const words = {
  zh: {
    bridge: '核验已安装的升级桥（可选）', choose: '选择串口并核验 HELLO', stop: '断开连接',
    idle: '未连接。只在你点击后才会请求串口权限。', ready: '未连接。只在你点击后才会请求串口权限。',
    insecure: '当前页面不是安全上下文。请用 HTTPS 或 localhost 打开；未申请串口权限。',
    unsupported: '浏览器不支持 Web Serial。请用桌面 Chrome 或 Edge 打开；未申请串口权限。',
    choosing: '请在浏览器中选择 EDK60 原生 USB 串口，或取消。', waiting: '等待所选串口的 HELLO 应答…',
    verified: `桥已回复 ${IDENTITY}。仅核对协议身份，不代替升级。`,
    closed: '已断开。再次核验需重新选择串口。', cancelled: '未选择串口，未发送 HELLO。',
    framing: '应答帧格式不正确，未确认身份。', crc: '应答 CRC 错误，未确认身份。',
    unexpected: '应答类型、序号不匹配或重复应答，会话无效。', fault: '升级桥报告故障，会话无效。',
    identity: 'HELLO 应答状态或身份不符。请确认已安装专用升级桥。',
    timeout: '等待 HELLO 超时。检查 USB 连接和桥固件后，再手动重试。',
    dropped: '设备断开或串口读写中断。需要重新核验桥身份。',
    unavailable: '串口未能打开。请检查浏览器权限，并关闭占用串口的其他工具。',
    closeFailed: '关闭串口时发生错误。请拔下设备后重新连接。',
    files: '其他模组：核对本地文件（不写入）', module: '目标模组', prompt: '请选择模组', file: '本地 OTA 文件',
    hint: '文件不上传、不发送到设备。EDV163 与 EDV11P 尚未接入写入流程，这里只做文件核对。',
    none: '未选择文件。', hashing: '正在本机计算 SHA-256…', tooBig: '超过本工具 32 MiB 摘要上限，未读取。', empty: '文件为空，请重新选择。',
    hashError: '无法计算摘要。请在 HTTPS 或 localhost 中重选可读取的文件。', size: '字节',
    result: '以下是文件摘要，不是固件匹配或升级成功的证明。',
  },
  en: {
    bridge: 'Check the installed bridge (optional)', choose: 'Choose a port and check HELLO', stop: 'Disconnect',
    idle: 'Not connected. Port access is requested only when you click.', ready: 'Not connected. Port access is requested only when you click.',
    insecure: 'This page is not in a secure context. Open it over HTTPS or localhost. No port access was requested.',
    unsupported: 'Web Serial is not available. Use desktop Chrome or Edge. No port access was requested.',
    choosing: 'Select the EDK60 native USB port in the browser, or cancel.', waiting: 'Waiting for a HELLO reply on the selected port…',
    verified: `Bridge replied with ${IDENTITY}. This identifies the bridge, not an update.`,
    closed: 'Disconnected. Choose a port again to repeat the check.', cancelled: 'No port selected; HELLO was not sent.',
    framing: 'Invalid response frame. Bridge not identified.', crc: 'Response CRC failed. Bridge not identified.',
    unexpected: 'Unexpected response type, sequence number or duplicate reply. Session invalid.', fault: 'The bridge reported a fault. Session invalid.',
    identity: 'HELLO status or identity does not match. Check that the dedicated bridge is installed.',
    timeout: 'HELLO timed out. Check the USB connection and bridge firmware before retrying manually.',
    dropped: 'Device disconnected or serial I/O interrupted. Identify the bridge again.',
    unavailable: 'Cannot open the port. Check browser permissions and close any other tool using it.',
    closeFailed: 'Could not close the port cleanly. Unplug the device before reconnecting.',
    files: 'Other modules: check a local file (no writing)', module: 'Target module', prompt: 'Select a module', file: 'Local OTA file',
    hint: 'The file is not uploaded or sent to the device. EDV163 and EDV11P have no write path yet, so this only checks the file.',
    none: 'No file selected.', hashing: 'Calculating SHA-256 locally…', tooBig: 'Exceeds the 32 MiB hashing limit. File not read.', empty: 'File is empty. Choose another file.',
    hashError: 'Cannot calculate the digest. Use HTTPS or localhost and choose a readable file.', size: 'bytes',
    result: 'This digest does not prove firmware compatibility or a successful update.',
  },
};

function FileCheck({t}) {
  const [model, setModel] = useState('');
  const [file, setFile] = useState({state: 'none'});
  const revision = useRef(0);
  useEffect(() => () => { revision.current++; }, []);
  async function select(f) {
    const token = ++revision.current;
    if (!f) { setFile({state: 'none'}); return; }
    const info = {name: f.name, size: f.size};
    const state = f.size === 0 ? 'empty' : f.size > 32 * 1024 * 1024 ? 'tooBig' : 'hashing';
    setFile({...info, state});
    if (state !== 'hashing') return;
    try {
      const buf = await f.arrayBuffer();
      if (token !== revision.current) return;
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
      if (token === revision.current) setFile({...info, state: 'result', digest: Array.from(digest, b => b.toString(16).padStart(2, '0')).join('')});
    } catch { if (token === revision.current) setFile({...info, state: 'hashError'}); }
  }
  return <section>
    <h2>{t.files}</h2>
    <p>{t.hint}</p>
    <div className="mo-row">
      <label className="mo-field">{t.module}
        <select value={model} onChange={e => { setModel(e.target.value); select(null); }}>
          <option value="">{t.prompt}</option>
          {['EDV11P', 'EDV163', 'EDV151'].map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label className="mo-field">{t.file}
        <input key={model} type="file" disabled={!model} onChange={e => select(e.target.files[0])} />
      </label>
    </div>
    <div className="mo-summary" role="status">
      {file.name && <p>{file.name} · {file.size} {t.size}</p>}
      {file.digest && <p>SHA-256: <code>{file.digest}</code></p>}
      <p>{t[file.state]}</p>
    </div>
  </section>;
}

function BridgeCheck({t}) {
  const [capability, setCapability] = useState(null);
  const [status, setStatus] = useState('idle');
  const [busy, setBusy] = useState(false);
  const session = useRef(null);
  useEffect(() => {
    setCapability(availability(window));
    const leave = () => session.current?.abort();
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); const s = session.current; session.current = null; s?.abort(); };
  }, []);
  function connect() {
    if (session.current || availability(window) !== 'ready') return;
    const s = new AbortController(); session.current = s; setBusy(true);
    const notify = value => { if (session.current === s) setStatus(value); };
    identifyBridge({serial: navigator.serial, signal: s.signal, notify}).catch(() => notify('unavailable')).finally(() => {
      if (session.current === s) { session.current = null; setBusy(false); }
    });
  }
  return <section>
    <h2>{t.bridge}</h2>
    <div className="mo-row">
      <button type="button" className="button button--secondary" onClick={connect} disabled={busy || capability !== 'ready'}>{t.choose}</button>
      <button type="button" className="button button--secondary" onClick={() => session.current?.abort()} disabled={!busy || !['waiting', 'verified'].includes(status)}>{t.stop}</button>
    </div>
    <p role="status">{t[capability && capability !== 'ready' ? capability : status]}</p>
  </section>;
}

export default function ModuleOta({lang = 'zh'}) {
  const t = words[lang];
  return <>
    <Edv151Ota lang={lang} />
    <FileCheck t={t} />
    <BridgeCheck t={t} />
  </>;
}
