---
title: Developer Tools
sidebar_position: 0.5
description: Find tools for flashing boards, monitoring serial output, viewing radar data and testing device protocols.
---

# Developer Tools

Choose a task, then check the hardware model. The EDK60 needs different firmware and viewers for different radar modules.

## Flash board firmware

| Tool | Source | Models and use | Open |
| --- | --- | --- | --- |
| EDK60 web flasher | EasyDetek | EDK60 with EDV151 or side-mounted EDV11P. Use desktop Chrome or Edge to flash the board. This does not update the radar module. | [EDV151 flasher](pathname:///edk60/flash.html) · [EDV11P flasher](pathname:///edk60/edv11p/flash.html) |
| esptool | Third party (Espressif) | ESP32 family boards. Flash from a terminal or a browser. Check the board documentation for the image and write address. | [CLI documentation (ESP32)](https://docs.espressif.com/projects/esptool/en/latest/esp32/) · [Web flasher](https://espressif.github.io/esptool-js/) |

## Check the update bridge and module firmware file

[EDK60 module update tool](./module-ota.mdx): Choose a serial port to identify the installed EDK60 update bridge with HELLO. Without a board, you can still select EDV11P, EDV163 or EDV151 and view the size and SHA-256 digest of a local OTA file. The digest does not confirm compatibility. The tool does not write firmware to the board or module.

## Rehearse a module update offline

[EDK60 module update rehearsal](./module-ota-rehearsal.mdx) · [Standalone offline version (in Chinese)](pathname:///edk60/module-ota/rehearsal-family.html): Use a synthetic sample to check the module model and see what happens after a successful transfer, a disconnect or a failed checksum. This offline simulation does not connect to hardware, provide installable bridge firmware or update any firmware on the board or radar module.

## Monitor a serial port

| Tool | Source | Models and use | Open |
| --- | --- | --- | --- |
| Browser serial terminal | Third party (Google Chrome Labs) | Serial devices and USB-to-serial adapters. Select the port and device baud rate in a desktop browser with Web Serial support. The terminal does not decode radar frames. | [Open terminal](https://googlechromelabs.github.io/serial-terminal/) |
| Radar frame monitor | EasyDetek | EDK60 with EDV151 and `radar_bridge` firmware. Separates radar frames from ESP-IDF logs. Requires Python 3 and pyserial. | [radar_monitor.py](pathname:///edk60/radar_monitor.py) |

## View radar results

| Tool | Source | Models and use | Open |
| --- | --- | --- | --- |
| Vital signs viewer | EasyDetek | EDK60 with EDV151. View breathing and heart rates after flashing the vital signs example. | [View vital signs](pathname:///edk60/monitor.html) |
| People count and track viewer | EasyDetek | EDK60 with side-mounted EDV11P. Use the people-counting example to display the count and tracks of multiple targets. | [View tracks](pathname:///edk60/edv11p/track.html) |

See [EDK60 attachments](https://docs.easydetek.com/opensource/开源硬件/EDK60/attachments/) for firmware, viewers and guides for other modules (in Chinese).

## Test device protocols

| Tool | Source | Models and use | Open |
| --- | --- | --- | --- |
| Modbus RTU host test script | EasyDetek | EDV21C-4 (RS-485). Section 10 of the protocol guide documents how to list ports, inspect example frames and read registers with `modbus_rtu_host.py`. | [Script usage (Chinese)](https://docs.easydetek.com/sensors/60GHz康养/edv21c/rs485-modbus/modbus-protocol/) |
| QModMaster | Third party | A general-purpose master for Modbus RTU devices. Check the station ID, serial settings and register map first. The EDV21C-4 pairing has not been verified. | [Project page](https://sourceforge.net/projects/qmodmaster/) |
| Eclipse Mosquitto | Third party (Eclipse) | EDV28A and other MQTT devices. The EDV28A integration guide includes a configuration example for a self-hosted broker. | [Project page](https://mosquitto.org/) · [EDV28A guide (Chinese)](https://docs.easydetek.com/sensors/60GHz康养/edv28a/mqtt/) |
