import React, {useLayoutEffect, useRef, useState} from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import styles from './styles.module.css';

type Point = {x: number; y: number};
const center = {x: 0.5, y: 0.5};
const scales = [1, 1.5, 2, 3, 4, 6, 8, 12, 16];

export default function Edk60Schematic() {
  const en = useDocusaurusContext().i18n.currentLocale === 'en';
  const preview = useBaseUrl('/edk60/schematic/SCH_EDK60_VA-preview.png');
  const [point, setPoint] = useState<Point | null>(null);
  const title = en ? 'EDK60 VA schematic' : 'EDK60 VA 原理图';

  return (
    <>
      <button type="button" className={styles.preview} aria-haspopup="dialog"
        onClick={event => {
          const rect = event.currentTarget.querySelector('img')!.getBoundingClientRect();
          setPoint(event.detail && event.clientY < rect.bottom
            ? {x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height}
            : center);
        }}>
        <img src={preview} alt={title} width={1500} height={1061} loading="lazy" decoding="async" />
        {en ? 'Select an area to enlarge' : '点击原理图放大查看局部'}
      </button>
      {point && <Viewer {...{point, en, title, preview}} onClose={() => setPoint(null)} />}
    </>
  );
}

type ViewerProps = {point: Point; en: boolean; title: string; preview: string; onClose: () => void};

// Mounted only after activation, so the full image is never requested during SSR or page load.
function Viewer({point, en, title, preview, onClose}: ViewerProps) {
  const full = useBaseUrl('/edk60/schematic/SCH_EDK60_VA.png');
  const dialog = useRef<HTMLDialogElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const focus = useRef(point);
  const drag = useRef<Point | null>(null);
  const [level, setLevel] = useState(() => window.innerWidth < 640 ? 4 : 2);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useLayoutEffect(() => {
    dialog.current!.showModal();
  }, []);

  useLayoutEffect(() => {
    const view = pane.current!;
    view.scrollLeft = focus.current.x * view.scrollWidth - view.clientWidth / 2;
    view.scrollTop = focus.current.y * view.scrollHeight - view.clientHeight / 2;
  }, [level]);

  function zoom(next: number) {
    const view = pane.current!;
    focus.current = {
      x: (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth,
      y: (view.scrollTop + view.clientHeight / 2) / view.scrollHeight,
    };
    setLevel(next);
  }

  return (
    <dialog ref={dialog} className={styles.viewer} aria-label={title} onClose={onClose}
      onClick={event => {if (event.target === event.currentTarget) dialog.current?.close();}}>
      <div className={styles.toolbar}>
        <span className={styles.hint}>{en ? 'Drag to pan' : '拖动查看局部'}</span>
        <button type="button" aria-label={en ? 'Zoom out' : '缩小'} disabled={!level} onClick={() => zoom(level - 1)}>−</button>
        <output>{scales[level]}×</output>
        <button type="button" aria-label={en ? 'Zoom in' : '放大'} disabled={level === scales.length - 1} onClick={() => zoom(level + 1)}>+</button>
        <button type="button" onClick={() => zoom(0)}>{en ? 'Fit' : '适应窗口'}</button>
        <button type="button" onClick={() => dialog.current?.close()}>{en ? 'Close' : '关闭'}</button>
      </div>
      <div className={styles.pane} ref={pane} tabIndex={0} role="region"
        aria-label={en ? 'Drag or use arrow keys to pan' : '拖动或用方向键移动原理图'}
        onPointerDown={event => {
          if (event.pointerType !== 'mouse' || event.button !== 0) return;
          const view = event.currentTarget;
          view.setPointerCapture(event.pointerId);
          drag.current = {x: event.clientX + view.scrollLeft, y: event.clientY + view.scrollTop};
        }}
        onPointerMove={event => {
          if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          event.currentTarget.scrollLeft = drag.current.x - event.clientX;
          event.currentTarget.scrollTop = drag.current.y - event.clientY;
        }}
        onLostPointerCapture={() => {drag.current = null;}}>
        <img className={styles.sheet} src={full} alt={title} width={6000} height={4244} draggable={false}
          style={{width: `calc(var(--fit) * ${scales[level]})`, backgroundImage: `url("${preview}")`}}
          onLoad={() => setStatus('ready')} onError={() => setStatus('error')} />
      </div>
      {status !== 'ready' && (
        <div role="status" className={styles.message}>
          {status === 'loading'
            ? (en ? 'Loading high-resolution image…' : '正在加载高清图…')
            : (en ? 'Image unavailable. Close and open the PDF below.' : '高清图加载失败，请关闭预览，打开下方 PDF。')}
        </div>
      )}
    </dialog>
  );
}
