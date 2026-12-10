---
title: 开发工具
sidebar_position: 0.5
description: 按任务查找固件烧录、串口监视、雷达演示和设备协议调试工具。
---

# 开发工具

按任务查找工具，再核对设备型号。同是 EDK60 开发板，搭配不同的雷达模组，需要选用对应的固件和演示页。

## 烧录开发板固件

| 工具 | 来源 | 适用型号与用途 | 入口 |
| --- | --- | --- | --- |
| EDK60 在线烧录 | 易探 | EDK60 + EDV151 或 EDV11P 侧装版。用桌面 Chrome 或 Edge 写入配套示例；更新的是开发板，不是雷达模组。 | [EDV151 烧录](pathname:///edk60/flash.html) · [EDV11P 烧录](pathname:///edk60/edv11p/flash.html) |
| esptool | 第三方（乐鑫） | ESP32 系列开发板。可通过命令行或网页烧录；镜像和写入地址以所用板卡的说明为准。 | [命令行文档（ESP32）](https://docs.espressif.com/projects/esptool/en/latest/esp32/) · [网页烧录工具](https://espressif.github.io/esptool-js/) |

## 核对升级桥与模组固件文件

[EDK60 模组升级工具](./module-ota.mdx)：手动选择串口，通过 HELLO 核对已安装的专用升级桥。不接板也能选择 EDV11P、EDV163 或 EDV151，查看本地 OTA 文件的大小和 SHA-256 摘要。摘要不能证明文件与模组匹配。工具不会向开发板或模组写入固件。

## 离线演练模组升级

[EDK60 模组升级流程演练](./module-ota-rehearsal.mdx)（[独立离线版](pathname:///edk60/module-ota/rehearsal-family.html)）：用合成样本练习核对模组型号，观察模拟传输成功、断连或校验失败的结果。这是离线模拟，不连接设备，不提供可安装的桥固件，也不会更新开发板或雷达模组的任何固件。

## 查看串口数据

| 工具 | 来源 | 适用型号与用途 | 入口 |
| --- | --- | --- | --- |
| 浏览器串口终端 | 第三方（Google Chrome Labs） | 通用串口设备、USB 转串口适配器。在支持 Web Serial 的桌面浏览器中选择串口，按设备波特率查看输出；不解析雷达协议。 | [打开终端](https://googlechromelabs.github.io/serial-terminal/) |
| 雷达帧监视脚本 | 易探 | EDK60 + EDV151，需运行 `radar_bridge` 固件。脚本将雷达数据帧与 ESP-IDF 日志分开显示。需 Python 3 和 pyserial。 | [radar_monitor.py](pathname:///edk60/radar_monitor.py) |

## 查看雷达结果

| 工具 | 来源 | 适用型号与用途 | 入口 |
| --- | --- | --- | --- |
| 实时体征监视器 | 易探 | EDK60 + EDV151。烧入体征示例固件后，可查看呼吸率和心率。 | [查看实时体征](pathname:///edk60/monitor.html) |
| 人数与轨迹查看器 | 易探 | EDK60 + EDV11P 侧装版。使用人数统计示例固件，查看人数与多目标轨迹。 | [查看实时轨迹](pathname:///edk60/edv11p/track.html) |

其他模组的开发板固件、演示页和实施指南见 [EDK60 附件与资料](./开源硬件/EDK60/attachments.md)。

## 联调设备协议

| 工具 | 来源 | 适用型号与用途 | 入口 |
| --- | --- | --- | --- |
| Modbus RTU 主机测试脚本 | 易探 | EDV21C-4（RS-485 版）。协议第 10 节介绍 `modbus_rtu_host.py` 的串口枚举、示例帧和寄存器读取。 | [查看脚本用法](https://docs.easydetek.com/sensors/60GHz康养/edv21c/rs485-modbus/modbus-protocol/) |
| QModMaster | 第三方 | 通用 Modbus RTU 从站。用作主站前先核对站号、串口参数和寄存器地址；未验证与 EDV21C-4 的组合。 | [项目主页](https://sourceforge.net/projects/qmodmaster/) |
| Eclipse Mosquitto | 第三方（Eclipse） | EDV28A 及其他 MQTT 设备。自建 MQTT 服务时，EDV28A 对接说明提供了服务配置示例。 | [项目主页](https://mosquitto.org/) · [EDV28A 对接说明](https://docs.easydetek.com/sensors/60GHz康养/edv28a/mqtt/) |
