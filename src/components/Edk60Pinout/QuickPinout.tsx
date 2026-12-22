import React from 'react';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import {pins} from './pins';
import styles from './quick.module.css';

const headings = {
  H1: ['通信与控制', 'Bus & control'], H2: ['数字口与串口', 'Digital & UART'],
  H3: ['内排', 'Inner'], H4: ['外排', 'Outer'],
  H5: ['电源与复位', 'Power & reset'], H6: ['模拟与雷达串口', 'Analog & radar UART'],
};
type Header = keyof typeof headings;
const group = (id: Header) => pins.filter(([position]) => position.startsWith(`${id}.`));

// Keep back silkscreen markings separate from the electrical nets in pins.ts.
const functions: Record<string, string> = {
  'H1.5': 'LED', 'H1.6': 'EN',
  'H6.1': 'ADC', 'H6.2': 'ADC', 'H6.3': 'ADC', 'H6.4': 'ADC',
  'H6.5': 'RX', 'H6.6': 'TX',
};

function tone(net: string) {
  if (net === 'GND') return styles.ground;
  if (net.startsWith('GPIO')) return styles.signal;
  if (net === 'NC' || net.startsWith('TP') || net === '~RESET') return styles.other;
  return styles.power;
}

function Strip({id, en}: {id: Header; en: boolean}) {
  const label = `${id} · ${headings[id][en ? 1 : 0]}`;
  return (
    <div className={styles.strip} data-header={id} role="group" aria-label={label}>
      <strong className={styles.label}>{label}</strong>
      <div className={styles.contacts}>
        {group(id).map(([position, net, mark]) => (
          <div className={styles.pin} key={position} data-pin={position}>
            <span className={styles.position}>{position}</span>
            <b className={mark === 'IOREF' ? styles.other : tone(net)}>{net}</b>
            <span className={styles.mark} title={position === 'H1.6' ? (en ? 'Radar power enable' : '雷达电源使能') : undefined}>
              {mark === '—' && id === 'H4' ? '' : mark}
              {functions[position] && ` · ${functions[position]}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Locator only. The header order follows the component-side view, including H4.8 at left.
function Locator() {
  const rows: [Header, number, number, number, number][] = [
    ['H5', 12, 132, 0, 11], ['H6', 12, 237, 0, 11],
    ['H1', 228, 90, 0, 11], ['H2', 228, 215, 0, 11],
    ['H3', 69, 280, 10, 0], ['H4', 69, 301, 10, 0],
  ];
  return (
    <svg className={styles.board} viewBox="0 0 240 312" aria-hidden="true" focusable="false">
      <path fill="#154b89" stroke="#0f3767" strokeWidth="2" d="M9 11H231Q239 11 239 19V295H185L170 310H23L9 296H1V19Q1 11 9 11Z" />
      <rect x="17" y="1" width="42" height="62" rx="4" fill="#182a40" />
      <rect x="148" y="4" width="44" height="35" rx="4" fill="#d6e1ec" />
      <path d="M153 9H187" stroke="#51647b" strokeWidth="4" strokeLinecap="round" />
      <g fill="#f6c779" stroke="#fff2cc" strokeWidth="2">
        <circle cx="221" cy="39" r="8" /><circle cx="182" cy="289" r="8" />
      </g>
      {rows.map(([id, x, y, dx, dy]) => (
        <g key={id} fill="#0b213c" stroke="#f5d190" strokeWidth="1.8">
          {group(id).map(([position], index) => (
            <circle key={position} cx={x + dx * index} cy={y + dy * index} r="3.4" />
          ))}
        </g>
      ))}
      <g fill="#f4f8ff" fontSize="19" fontWeight="600" textAnchor="middle">
        <text x="38" y="40">DC</text><text x="168" y="62">USB-C</text>
        <text x="209" y="81">SW1</text><text x="190" y="271">SW2</text>
        <text x="44" y="143">H5</text><text x="44" y="249">H6</text>
        <text x="196" y="102">H1</text><text x="196" y="227">H2</text>
        <text x="42" y="286">H3</text><text x="42" y="307">H4</text>
        <text x="120" y="165" fontSize="27" fontWeight="700">EDK60</text>
      </g>
    </svg>
  );
}

export default function QuickPinout() {
  const en = useDocusaurusContext().i18n.currentLocale === 'en';
  return (
    <figure className={styles.figure} data-edk60-pinout="" aria-label={en
      ? 'EDK60 pinout, component side up. H5 and H6 on the left, H1 and H2 on the right, H3 and H4 at the bottom.'
      : 'EDK60 引脚速查，元件面正视。左侧 H5、H6，右侧 H1、H2，底部 H3、H4。'}>
      <div className={styles.frame}>
        <div className={styles.layout}>
          <div className={styles.left}>
            <div className={styles.name}>EDK60 <span>VA · V1.0</span></div>
            <Strip id="H5" en={en} />
            <Strip id="H6" en={en} />
          </div>
          <div className={styles.middle}>
            <strong>{en ? 'Component side' : '元件面正视'} · USB-C ↑</strong>
            <Locator />
            <span>SW1 · RESET<br />SW2 · BOOT / GPIO9</span>
          </div>
          <div className={styles.right}>
            <Strip id="H1" en={en} />
            <Strip id="H2" en={en} />
          </div>
        </div>
        <div className={styles.radar}>
          <Strip id="H3" en={en} />
          <Strip id="H4" en={en} />
        </div>
      </div>
      <figcaption className={styles.notes}>
          <strong>{en ? 'Disconnect USB-C and external power first.' : '插拔前断开 USB-C 和所有外部电源。'}</strong>{' '}
          {en ? 'H3 is the tested orientation. For H4, rotate the module 180° in the plane of the board. Do not shift it straight across or rotate it in H3.'
            : 'H3 正装已实测。使用 H4 反装位时，将模组在板面内旋转 180°。不能同向平移到 H4，也不能在 H3 原排掉头。'}
          <br />
          {en ? 'P is GPIO1, not power. D8–D11 are test points only. IOREF is a reference only.'
            : 'P 接 GPIO1，不是电源。D8–D11 仅接测试点，IOREF 仅作电压参考。'}
      </figcaption>
    </figure>
  );
}
