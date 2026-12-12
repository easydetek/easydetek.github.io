// EDV163 只读身份查询。
// 依据《EDV163 替换 EDQ152 成品通用协议 V1.3》：
//   串口固定 256000、8N1、大端；帧与 EDV11P 相同（45 44 + 长度 + msg id + op + type + 长度 + TLV + 求和校验）。
//   0x01 产品信息：1 字节协议版本 + 2 字节厂商 ID
//   0x02 雷达模块信息：9 字节设备 ID + ',' + 6 字节固件版本
// 该协议没有任何 OTA 命令，因此这里只读，不写。
import {OP, Link} from './edv11p.mjs';

export const BAUD = 256000;
export const TYPE = {PRODUCT: 0x01, MODULE: 0x02};

const text = bytes => Array.from(bytes, b => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '')).join('').replace(/\0+$/, '');

export async function readIdentity({bridge, signal, timeoutMs = 3000}) {
  const link = new Link(bridge, {timeoutMs});
  if (signal?.aborted) throw Error('cancelled');

  const product = await link.request(OP.GET, TYPE.PRODUCT);
  if (signal?.aborted) throw Error('cancelled');
  const module = await link.request(OP.GET, TYPE.MODULE);

  const raw = text(module.value);
  const cut = raw.indexOf(',');
  return {
    protocolVersion: product.value[0],
    vendorId: text(product.value.slice(1)),
    deviceId: (cut >= 0 ? raw.slice(0, cut) : raw).trim(),
    firmware: cut >= 0 ? raw.slice(cut + 1).trim() : '',
    raw,
  };
}
