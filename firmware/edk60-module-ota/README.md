# OTA-FW-01：EDK60 空载 UART 升级桥

ESP-IDF 工程名 `edk60_module_ota`，版本 `1.0.0`。这是 **USB Serial/JTAG ↔ UART1 字节桥**，不是雷达升级器，也不对 ESP 自身执行 OTA。固件不含探测、握手、擦除、写 Flash 等雷达指令。上电及 HELLO 均不会启动 UART。**首版仅用于无雷达的测试；H3 不插模组，GPIO14 始终保持低电平。**

## 硬件与工程

目标是 EDK60_VA V1.0，ESP32-C6-MINI-1-N4，4 MB Flash、无 PSRAM。依据：[板型记录](../../opensource_docs/开源硬件/EDK60/presence-guide.md)、[固定版本 BSP](https://github.com/easydetek/ed_edk60_demos/blob/96c7102a1abb9b48d3a5f1525926f4d3c147a1e4/components/edk60_board/include/edk60_board.h#L147-L150)、[H3 接线记录](../../blog/2026-11-19-edk60-edv163-presence.md#L75-L89)。GPIO12/13 保留给原生 USB；GPIO4 是板端 RX，GPIO5 是板端 TX。GPIO14 高有效，空载版不启用板上雷达电源。

工程以 ESP-IDF `v6.1` (`fff9895c82d744c7237be8847347bdd1b07c6643`) 和 RISC-V GCC `15.2.0` 为基线。采用 IDF 内置的单 factory app 分区表，无额外组件下载。连续的整片合并镜像若从 0 写入并填充至 app，其 `0x9000–0xffff` 区间会覆盖默认 NVS / phy_init 等区域；不要将其当作保留用户数据的升级包。已校验的[合并候选与摘要清单](../../static/edk60/module-ota/bridge-candidate/manifest.json)单独存放在站点静态目录，未放行安装。内部交付见[主管验收记录](../../../docs/project/edk60-ota/OTA-FW-01.html)（含偏移、摘要和台架门槛）。

### 本地复编

从本工程目录运行 `pwsh -File ./build-local.ps1 -Out "$env:TEMP/edk60-candidate-$(New-Guid)"`。在已激活的匹配 IDF 环境也可运行 `python build_candidate.py --out <新的输出目录>`。脚本在临时目录重新配置和构建，不访问设备，保留构建目录；输出目录存在时拒绝覆盖。用清单中的 SHA-256 与本地生成的合并文件核对，不要用文件名或字节数代替摘要。

- `main/wire.c` 是无动态分配的 SLIP 解码/编码器；越界或错误转义后等到下一分隔符才恢复。
- `main/bridge.c` 管理权限、请求序号、断连、TX 完成期限和 RX 序号。不依赖 IDF。
- `main/app_main.c` 的单个 FreeRTOS 任务串行处理 USB 输入、UART 事件、一个待完成 WRITE 及 RX；每轮让出一个 tick。UART 驱动使用 8192 字节 RX ring、48 项事件队列，不建软件 TX ring。重放位图固定 8192 字节；主任务栈配置 6144 字节。
- 主、次控制台和应用日志均关闭，USB 外设保持启用。ROM 在应用启动前仍可能输出字节，主机应等合法 SLIP 帧而不是把启动文本当协议数据。不要修改 eFuse。

## 协议与失效行为

线格式：`C0 [version:u8=1, type:u8, seq:u16le, len:u16le, payload:0..1024, CRC:u16le] C0`。方括号内整段转义：`C0→DB DC`、`DB→DB DD`。CRC16/CCITT-FALSE：多项式 `0x1021`，初值 `0xffff`，不反射，无末尾异或，覆盖从 version 到 payload 末字节。CRC、长度、版本或转义错误均丢弃，不触发 UART 操作。

| 请求 | 载荷与行为 |
|---|---|
| `01 HELLO` | 空。先停用旧 UART，再回复 `81`：`00` + ASCII `EDK60-OTA/1.0.0`，没有末尾 NUL。 |
| `02 SET_BAUD` | 必须先 HELLO，载荷是 4 字节 LE。允许 9600、19200、38400、57600、115200、230400、256000、460800、921600；8N1，无流控。切换速率废弃旧配置和已缓存 RX。 |
| `03 WRITE` | 有效 SET_BAUD 后可写 1–1024 个不解释的原始字节。只有全部进入 UART 且 `uart_wait_tx_done` 确认发送完毕才回复成功。超时、部分失败或 ACK 丢失时结果未知，不能自动补写。成功不代表雷达收到或写入。 |
| `04 STOP` | 空。即使序号过期或正在执行 WRITE，也先停掉 UART 并废弃尚未提交的部分，再回 ACK；无法撤回已上线路的字节。带多余载荷也停，但回长度错误。 |

应答类型为 `请求类型 | 0x80`，回显请求序号。除成功 HELLO 外，载荷为单字节状态：`0 OK`、`1 长度错`、`2 状态错`、`3 不支持速率`、`4 重复/非预期序号`、`5 UART 配置错`、`6 TX 失败`、`7 RX 失败`。`8` 为 USB 故障保留；USB 输出失败不能假定主机可收到通知。`40 RX` 的载荷为原始数据，成功 SET_BAUD 后首包序号为 0，之后按 u16 递增。`41 FAULT` 的单字节载荷为原因；命令故障使用该命令序号，异步故障使用 0。收件端应按类型区分事件和应答，不能只看序号。

同一时刻只等待一个命令。HELLO 可选择尚未使用的序号，随后 SET_BAUD/WRITE 逐次 `+1`（u16）。同一物理连接内，已消费序号不允许再次使用，包括 STOP、重新 HELLO 和故障恢复之后；65536 个编号耗尽须重新枚举。STOP 例外，可重复执行安全停用，但不会重新允许写。同一物理连接内重新打开串口应选择新的 HELLO 序号。此措施阻止误重发，不是密码学认证：v1 没有 nonce，不能防止攻击者跨物理连接重放整段握手。

- **停用/恢复：** STOP、不合法的在序 SET_BAUD、UART 配置/发送错误、UART RX 溢出、帧错或事件队列饱和均销毁旧 UART/待发数据；恢复必须从一个新 HELLO 开始。USB 输出超时后锁定至物理重连，不重发旧应答。
- **物理 USB 边界：** C6 的 SOF 连接监测配合硬件锁存的 BUS_RESET 判断拔插/重新枚举；跨边界清理 SLIP 半帧、USB 硬件收发 FIFO、UART、序号和授权。上层 reader 必须丢弃上一连接的待决请求和迟到回调。仅关闭 Web Serial/COM 口时，USB 主机仍可能持续发送 SOF；这不等于物理断连。要明确停用应先发 STOP；重开时始终重新 HELLO。

## 无设备 host 回归

从本目录在 Windows PowerShell 运行以下命令，只会编译 PC 可执行文件；不访问 COM 口，也不用 IDF staging。

```powershell
$out = Join-Path $env:TEMP ("edk60-ota-host-" + [guid]::NewGuid() + ".exe")
gcc -std=c11 -O2 -Wall -Wextra -Werror -pedantic -Imain main/wire.c main/bridge.c tests/host_bridge.c -o $out
if ($LASTEXITCODE -eq 0) { & $out }
```

测试直接运行生产协议代码，用 mock 代替 USB 与 UART。覆盖固定 HELLO 向量 `C0 01 01 34 12 00 00 FA 2A C0`、任意切分位置、极限载荷/转义、坏 CRC、截断/超长、重新同步、无效速率、STOP 中断待发数据、序号回绕/重放、错误/迟到/重复应答、实际 drain 前不 ACK、RX/TX/USB 故障、重连前后半帧不拼接。host 测试不证明硬件波特率、最后停止位或 USB 物理时序。

## 待授权的无雷达台架 Gate（本次未执行）

断电后先确认板号、H3 上无模组，再以跳线连接 GPIO5 TX 与 GPIO4 RX，或使用独立供电的 3.3 V UART 对端并共地，不接 H3 电源脚。只传合成测试字节，逐种所需波特率核对双向数据和 RX 连号；记录持续时长、字节数和是否发生 FAULT，不能把允许配置的速率写成持续吞吐保证。逻辑分析仪应确认 WRITE 成功 ACK 晚于最后停止位。还需验证保留板端供电时拔插 USB、主机总线复位、暂停读 USB 引发的故障及重新识别；复位后不应出现旧 RX/ACK 或旧会话的 UART 输出。未放行前不接雷达，不做模组擦写。
