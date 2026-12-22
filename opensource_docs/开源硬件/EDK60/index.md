---
title: "EDK60 开发板"
sidebar_position: 1
---

# EDK60 开发板

> EDK60 是 EasyDetek 推出的开发板，用于雷达方案的快速评估与二次开发。

## 概述

EDK60 面向需要快速验证 EasyDetek 雷达方案的工程师与集成商：硬件参考设计完全开放，原理图等设计资料可直接从[附件与资料](./attachments)页获取，便于二次开发与产品化设计。

结合 [ed_radar 组件](/opensource/开源软件/ed-radar)，可在 ESP-IDF 中以统一 API 快速对接 EasyDetek 雷达模组，无需关注各型号的协议细节。

## 引脚图

打开 [EDK60 引脚图（Pinout）](./pinout)，查找排针位置和对应的 GPIO，也可下载高清图或 A3 打印版。

[<img src="/edk60/pinout/EDK60-Pinout-preview.png" alt="查看 EDK60 开发板引脚图" width="420" loading="lazy" />](./pinout)

## 示例工程

- **[EDK60 多工程 Demo（ed_edk60_demos）](/opensource/开源软件/ed-edk60-demos)** —— **20 个** ESP-IDF demo（含 EDV11P 人数统计、EDV163 水位监测、EDV163 挥手识别三套雷达桥，以及 EDX106 门锁感应 I2C 主控）
  （GPIO / UART / ADC / Wi-Fi / BLE / 低功耗 / 雷达透传），一套工程用 menuconfig 单选编译，
  含板级支持包、引脚表与避坑清单；源码仓库
  [easydetek/ed_edk60_demos](https://github.com/easydetek/ed_edk60_demos)
- **[EDK60 Arduino 快速入门（v0.1.0 开发版）](/opensource/开源软件/edk60-arduino)** —— Arduino 开发（开发版）：用 Arduino IDE 2 安装板级包与 EDK60 外设库，编译板载 LED、按键、ADC、I²C 与雷达电源示例。开发包需向 EasyDetek 官方获取；首次上板请用裸板运行 Blink，观察 L 灯是否按预期闪烁。

## 应用案例

- **[EDK60 + EDV151 呼吸心率监测方案](/blog/edk60-vital-signs-edv151)** —— 用 EDK60 搭载 EDV151 生命体征雷达，
  非接触测量呼吸与心率并实时上报 PC，含实测数据、串口协议与关键调参经验
- **[EDK60 + EDV11P 侧装人数统计与轨迹跟踪](/blog/edk60-edv11p-person-tracking)** —— 墙角侧装 60°，
  单模组覆盖一片区域，实时输出最多 6 个目标的坐标与人数，30 分钟实测帧完整率 100%
- **[EDK60 + EDV163 水位监测方案](/blog/edk60-edv163-water-level)** —— 吊装向下测距，
  水位 = 挂高 − 距离；含协议要点与转义处理（**待实机验证**）
- **[EDK60 + EDV163 挥手识别方案](/blog/edk60-edv163-gesture)** —— 文本行协议 + 点云混流，非接触挥手方向与距离触发（**待实机验证**）
- **[EDK60 + EDX106 门锁感应方案](/blog/edk60-edx106-door-lock)** —— 正对检测，触发亮灯；含寄存器配置与探距调参
- **[EDK60 + EDV163-N-03 人体存在检测方案](/blog/edk60-edv163-presence)** —— 非接触判断「有人 / 无人 + 静止 / 运动」，
  一次上报给出 9 字节单目标状态与 x/y/z 坐标（**✅ 2026-11-19 已上板验证**）

## 快速上手

- **[生命体征检测实施指南（EDK60 + EDV151）](./flash-guide)** —— 零基础、免安装软件，5 分钟把**生命体征固件**烧进 EDK60 开发板，
  插上 EDV151 雷达坐稳 20~40 秒就能看到心率 / 呼吸率
- **[人数统计雷达实施指南（EDV11P 侧装）](./track-guide)** —— 接线 → 烧录 → 看到轨迹的完整配方，
  含安装几何、参数表、验证清单与故障排查
- **[水位监测实施指南（EDV163）](./level-guide)** —— 接线 → 烧录 → 读水位曲线的完整配方（待实机验证）
- **[挥手识别实施指南（EDV163）](./gesture-guide)** —— 接线 → 烧录 → 看挥手方向（待实机验证）
- **[门锁感应实施指南（EDX106）](./door-lock-guide)** —— 接线 → 烧录 → 看触发的完整配方
- **[人体存在检测实施指南（EDV163-N-03）](./presence-guide)** —— 接线 → 烧录 → 看「有人 / 无人」的完整配方，
  含 V1.4 协议逐字节拆解、挂高与检测区域配置（**✅ 已上板验证**）

## 在线工具

不用装任何软件，浏览器里直接用（需 Chrome / Edge）：

**生命体征固件（EDK60 + EDV151）**

- [**网页烧录 · 体征固件**](pathname:///edk60/flash.html) —— 插 USB 即可把 EDV151 生命体征固件烧进 EDK60，无需 ESP-IDF
- [**网页实时监测**](pathname:///edk60/monitor.html) —— 连上板子就能看到心率 / 呼吸率 / 体动 / 距离

**人数统计固件（EDK60 + EDV11P）**

- [**网页烧录 · 人数统计固件**](pathname:///edk60/edv11p/flash.html) —— 插 USB 即可烧录，无需 ESP-IDF
- [**网页实时轨迹演示**](pathname:///edk60/edv11p/track.html) —— 连上板子就能看到目标轨迹与人数；默认只读，需手动确认才会写入雷达配置

**水位监测固件（EDK60 + EDV163）**

- [**网页烧录 · 水位监测固件**](pathname:///edk60/edv163/flash.html) —— 插 USB 即可烧录，无需 ESP-IDF（固件尚未实机验证）
- [**网页水位演示**](pathname:///edk60/edv163/level.html) —— 连上板子就能看到实时水位曲线；默认只读，需手动确认才会写入雷达配置

**挥手识别固件（EDK60 + EDV163）**

- [**网页烧录 · 挥手识别固件**](pathname:///edk60/edv163-gesture/flash.html) —— 插 USB 即可烧录，无需 ESP-IDF（固件**已实机验证**，v1.0.0）
- [**网页挥手识别演示**](pathname:///edk60/edv163-gesture/gesture.html) —— 连上板子就能看到挥手方向与距离；全链路只读，设备无命令接口

**门锁感应固件（EDK60 + EDX106）**

- [**网页烧录 · 门锁感应固件**](pathname:///edk60/edx106/flash.html) —— 插 USB 即可烧录，无需 ESP-IDF（固件**已实机验证**，v1.0.0）
- [**网页测试页（触发 + 调参）**](pathname:///edk60/edx106/test.html) —— 连上板子就能看到「有人 / 无人」与触发时间线；默认只读，写参数需逐条确认

**人体存在检测固件（EDK60 + EDV163-N-03）**

- [**网页烧录 · 人存检测演示固件**](pathname:///edk60/edv163-presence/flash.html) —— 插 USB 即可烧录，无需 ESP-IDF
  （烧的是 EDV163 纯字节双向透传桥，与水位示例同一固件；人存解析全在网页端）
- [**网页人体存在演示**](pathname:///edk60/edv163-presence/presence.html) —— 连上板子就能看到「有人 / 无人」、
  X-Y 俯视轨迹、检测范围与屏蔽区；默认只读，写参数需逐条确认

## 资料下载

- [原理图（SCH_EDK60_VA）](./attachments#原理图)：完整电路设计，PDF 格式

更多硬件资料（用户手册、示例工程等）将陆续发布在[附件与资料](./attachments)页。
