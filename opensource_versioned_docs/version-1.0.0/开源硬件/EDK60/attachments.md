---
title: "附件与资料"
sidebar_position: 3
---

import Edk60Schematic from '@site/src/components/Edk60Schematic';
import QuickPinout from '@site/src/components/Edk60Pinout/QuickPinout';

# EDK60 附件与资料

> 本页汇总 EDK60 开发板的软硬件资料，持续更新。

## 原理图

<Edk60Schematic />

- **[SCH_EDK60_VA.pdf](./assets/SCH_EDK60_VA.pdf)** —— EDK60 原理图（VA 版本），PDF 格式

## 引脚图

<QuickPinout />

- [EDK60 引脚图（Pinout）](./pinout) · [打开交互版](pathname:///edk60/pinout/EDK60-Pinout.html)
- 下载：<a href="/edk60/pinout/EDK60-Pinout.png" download>高清 PNG</a> · <a href="/edk60/pinout/EDK60-Pinout-A3.pdf" download>A3 打印版 PDF</a> · <a href="/edk60/pinout/EDK60-Pinout.svg" download>矢量图 SVG</a>

## 固件

按雷达模组和用途选一行。可用 Chrome 或 Edge 在线烧录，也可下载 `.bin` 手动烧录。表中都是 **EDK60 开发板**的合并固件，烧录地址为 `0x0`，不会更改雷达模组自身的固件。

| 雷达模组与用途 | 开发板固件下载 | 在线烧录与演示 | 实施指南与应用案例 |
|---|---|---|---|
| EDV151：非接触测呼吸率、心率 | [edk60_edv151_vital.bin](pathname:///edk60/edk60_edv151_vital.bin) | [烧录](pathname:///edk60/flash.html) · [实时体征](pathname:///edk60/monitor.html) | [生命体征指南](./flash-guide.md) · [呼吸心率监测与调参](/blog/edk60-vital-signs-edv151) |
| EDV11P 侧装：统计人数、跟踪多个目标 | [edk60_edv11p_track.bin](pathname:///edk60/edv11p/edk60_edv11p_track.bin) | [烧录](pathname:///edk60/edv11p/flash.html) · [实时轨迹](pathname:///edk60/edv11p/track.html) | [人数统计指南](./track-guide.md) · [30 分钟人数与轨迹实测](/blog/edk60-edv11p-person-tracking) |
| EDV163 水位/测距版：用挂高减去到水面的距离算水位 | [edk60_edv163_level.bin](pathname:///edk60/edv163/edk60_edv163_level.bin) | [烧录](pathname:///edk60/edv163/flash.html) · [水位曲线](pathname:///edk60/edv163/level.html) | [水位监测指南](./level-guide.md) · [吊装测距与水位换算（待实机验证）](/blog/edk60-edv163-water-level) |
| EDV163 挥手版：识别四向挥手、按手部距离触发 | [edk60_edv163_gesture.bin](pathname:///edk60/edv163-gesture/edk60_edv163_gesture.bin) | [烧录](pathname:///edk60/edv163-gesture/flash.html) · [手势演示](pathname:///edk60/edv163-gesture/gesture.html) | [挥手识别指南](./gesture-guide.md) · [挥手方向与距离触发实测](/blog/edk60-edv163-gesture) |
| EDV163-N-03 人存版：判断有人/无人，读取单目标坐标 | [edk60_edv163_bridge.bin](pathname:///edk60/edv163-presence/edk60_edv163_bridge.bin) | [烧录](pathname:///edk60/edv163-presence/flash.html) · [人体存在演示](pathname:///edk60/edv163-presence/presence.html) | [人体存在检测指南](./presence-guide.md) · [有人/无人切换的首轮上板验证](/blog/edk60-edv163-presence) |
| EDX106-N-01：通过 I2C 配置门锁雷达，读取 OUT 触发电平 | [edk60_edx106_door_lock.bin](pathname:///edk60/edx106/edk60_edx106_door_lock.bin) | [烧录](pathname:///edk60/edx106/flash.html) · [感应触发测试](pathname:///edk60/edx106/test.html) | [门锁感应指南](./door-lock-guide.md) · [门前感应触发与闭锁防抖](/blog/edk60-edx106-door-lock) |

- **EDV163 选型**：水位与人存示例共用同一份开发板透传固件，但雷达模组固件和网页解析协议不同；挥手版则输出文本行。请用表中同一行的演示页。
- **EDX106 下载校验**：当前下载包为 v1.1.0。烧录页和案例所列的旧 SHA-256 与该包不符，请勿用旧值校验这份下载。

## PC 侧工具

| 工具 | 用途 | 下载 |
|---|---|---|
| radar_watch.py | 体征验收：实时显示心率呼吸、达标判定、日志落盘 | [下载](pathname:///edk60/radar_watch.py) |
| radar_monitor.py | 通用监视：自动分离日志与雷达数据帧 | [下载](pathname:///edk60/radar_monitor.py) |
| radar_cmd.py | 直接给雷达模组下发命令（读参数、调增益、改上报周期） | [下载](pathname:///edk60/radar_cmd.py) |

:::tip 运行环境
三个脚本依赖 Python 3 与 `pyserial`，安装：`pip install pyserial`
:::

## 相关文档

- [EDK60 开发板概览](./index.md)：了解开发板的硬件与接口。
- [EDK60 多工程 Demo 总表](../../开源软件/ed-edk60-demos.md)：查找 GPIO、UART、Wi-Fi、BLE 等 ESP-IDF 示例，以及工程源码、引脚表和编译方法。总表列的是可选编译的示例，不是每项都有独立指南或案例文章。

## 其他资料

用户手册等资料将持续补充到本页；如需获取未列出的资料，请联系
[support@easydetek.com](mailto:support@easydetek.com)。

