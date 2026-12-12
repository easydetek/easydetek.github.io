import React, {useEffect, useRef, useState} from 'react';
import {availability, identifyBridge, IDENTITY} from './hello.mjs';
import OtaPanel from './OtaPanel';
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
  },
};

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
    <OtaPanel lang={lang} />
    <BridgeCheck t={t} />
  </>;
}
