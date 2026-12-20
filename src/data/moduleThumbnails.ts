/**
 * 模组目录卡片的缩略图索引。
 *
 * 键是产品文档路由最后一段的型号（不区分大小写）；值只记录站内图片路径。
 * 只录入能与型号逐一核对的产品照片，来源与提取过程见 scripts/module-card-sources.json。
 * 尚未收录的型号不在此表中，DocCard 会继续使用主题原生卡片。
 */
export const moduleThumbnails: Readonly<Record<string, string>> = {
  // 5.8GHz
  EDC104C: '/img/module-cards/edc104c.webp',
  EDC114B: '/img/module-cards/edc114b.webp',
  EDC116: '/img/module-cards/edc116.webp',
  EDC132: '/img/module-cards/edc132.webp',
  EDC139: '/img/module-cards/edc139.webp',
  EDC15SA: '/img/module-cards/edc15sa.webp',
  EDC188C: '/img/module-cards/edc188c.webp',
  EDC189C: '/img/module-cards/edc189c.webp',
  EDC18F: '/img/module-cards/edc18f.webp',
  EDC18H: '/img/module-cards/edc18h.webp',
  EDC18J: '/img/module-cards/edc18j.webp',
  EDC18P: '/img/module-cards/edc18p.webp',
  EDC19A: '/img/module-cards/edc19a.webp',

  // 10.5GHz
  EDX106: '/img/module-cards/edx106.webp',

  // 24GHz
  EDQ10S: '/img/module-cards/edq10s.webp',
  EDQ12J: '/img/module-cards/edq12j.webp',
  EDQ155: '/img/module-cards/edq155.webp',
  EDQ15K: '/img/module-cards/edq15k.webp',
  EDQ15L: '/img/module-cards/edq15l.webp',
  EDQ15LG: '/img/module-cards/edq15lg.webp',
  EDQ15LK: '/img/module-cards/edq15lk.webp',
  EDQ15P: '/img/module-cards/edq15p.webp',
  EDQ18F: '/img/module-cards/edq18f.webp',
  EDQ18KA: '/img/module-cards/edq18ka.webp',

  // 60GHz
  EDV151: '/img/module-cards/edv151.webp',
  EDV163: '/img/module-cards/edv163.webp',
};

/**
 * 从文档卡片链接中取型号。中英文站、带或不带末尾斜杠、带查询参数都能识别。
 * 例：/modules/5.8GHz/edc104c、/en/modules/24GHz/edq15k/
 */
export function getModuleModel(href: string): string | undefined {
  const path = href.split(/[?#]/, 1)[0].replace(/\/+$/, '');
  const match = /\/modules\/[^/]+\/([a-z0-9]+)$/i.exec(path);
  return match?.[1].toUpperCase();
}

export function getModuleThumbnail(href: string): string | undefined {
  const model = getModuleModel(href);
  return model ? moduleThumbnails[model] : undefined;
}
