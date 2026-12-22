import React, {useState} from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import {pins, pinsEn} from './pins';
import styles from './styles.module.css';

const downloads = [
  ['PNG', 'EDK60-Pinout.png'],
  ['PDF (A3)', 'EDK60-Pinout-A3.pdf'],
  ['SVG', 'EDK60-Pinout.svg'],
];

export function PinoutPoster() {
  const en = useDocusaurusContext().i18n.currentLocale === 'en';
  const base = useBaseUrl('/edk60/pinout/');
  const zoom = en ? 'Open full-size SVG in a new tab' : '点击放大，在新标签页查看 SVG 原图';
  return (
    <div className={styles.poster}>
      <a className={styles.preview} href={`${base}EDK60-Pinout.svg`} target="_blank" rel="noopener noreferrer">
        <img src={`${base}EDK60-Pinout-preview.png`} width={2240} height={1784} decoding="async"
          alt={en ? 'EDK60 pinout (Chinese), H1–H6, RESET and BOOT' : 'EDK60 引脚图：H1–H6 孔位及 RESET、BOOT 按键'} />
        {zoom}
      </a>
      <div className={styles.actions}>
        <a className={styles.reader} href={`${base}EDK60-Pinout.html`} target="_blank" rel="noopener noreferrer">
          {en ? 'Interactive View' : '打开独立交互版'} <span aria-hidden="true">↗</span>
        </a>
        <div className={styles.downloads}>
          {en ? 'Download' : '下载'}
          {downloads.map(([label, file]) => (
            <a key={file} href={`${base}${file}`} download={file}
              aria-label={`${en ? 'Download' : '下载'} ${label}`}>{label}</a>
          ))}
        </div>
      </div>
    </div>
  );
}

type Sort = {column: number; direction: 'ascending' | 'descending'};

export function PinTable() {
  const {currentLocale} = useDocusaurusContext().i18n;
  const en = currentLocale === 'en';
  const columns = en
    ? ['Pin', 'Net', 'Back silkscreen', 'Function / limits', 'Arduino constant', 'Series resistor']
    : ['孔位', '设计网络', '背面丝印', '功能 / 限制', 'Arduino 常量', '串阻'];
  const [query, setQuery] = useState('');
  const [header, setHeader] = useState('');
  const [sort, setSort] = useState<Sort>();
  const key = query.trim().toUpperCase().replace(/^(H\d)-/, '$1.');
  const rows = (en ? pinsEn : pins).filter(row => {
    if (!row[0].startsWith(header)) return false;
    // Avoid partial matches such as GPIO1 → GPIO15 or H1.1 → H1.10.
    if (/^GPIO\d+$/.test(key)) return row[1] === key;
    if (/^H\d\.\d+$/.test(key)) return row[0] === key;
    if (/^(D\d+|RES|[PVGTRA])$/.test(key)) return row[2].split('/').includes(key);
    return row.join(' ').toUpperCase().includes(key);
  });
  if (sort) {
    const {column, direction} = sort;
    const collator = new Intl.Collator(currentLocale, {numeric: true});
    rows.sort((a, b) => collator.compare(a[column], b[column]) * (direction === 'ascending' ? 1 : -1));
  }

  return (
    <div className={styles.lookup}>
      <div className={styles.filters}>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          aria-label={en ? 'Search pins, signals or functions' : '搜索孔位、信号或功能'}
          placeholder={en ? 'Search GPIO4, A4, H2.7…' : '查 GPIO4、A4、H2.7…'} />
        <select value={header} onChange={event => setHeader(event.target.value)}
          aria-label={en ? 'Filter by header' : '按排针筛选'}>
          <option value="">{en ? 'All headers' : '全部排针'}</option>
          {['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].map(id => <option key={id}>{id}</option>)}
        </select>
        <button type="button" onClick={() => {setQuery(''); setHeader(''); setSort(undefined);}}>
          {en ? 'Reset' : '重置'}
        </button>
        <output aria-live="polite">{rows.length} / {pins.length}</output>
      </div>
      <div className={styles.scroll} role="region" tabIndex={0} aria-label={en ? 'EDK60 pin table' : 'EDK60 孔位功能表'}>
        <table>
          <thead>
            <tr>{columns.map((label, column) => {
              const direction = sort?.column === column ? sort.direction : undefined;
              return (
                <th key={label} scope="col" aria-sort={direction}>
                  <button type="button" onClick={() => setSort({column, direction: direction === 'ascending' ? 'descending' : 'ascending'})}>
                    {label} <span aria-hidden="true">{direction ? (direction === 'ascending' ? '↑' : '↓') : '↕'}</span>
                  </button>
                </th>
              );
            })}</tr>
          </thead>
          <tbody>
            {rows.map(([position, ...cells]) => (
              <tr key={position}>
                <th scope="row">{position}</th>
                {cells.map((cell, index) => <td key={columns[index + 1]}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p role="status">{en ? 'No matching pins. Try another search or reset the filters.' : '没有匹配的孔位。换个关键词，或重置筛选条件。'}</p>}
    </div>
  );
}
