#pragma once
#include "wire.h"

enum { HELLO = 1, SET_BAUD, WRITE, STOP, RX = 0x40, FAULT = 0x41 };
enum { OK, BAD_LENGTH, BAD_STATE, BAD_BAUD, BAD_SEQUENCE, CONFIG_ERROR, TX_ERROR, RX_ERROR, USB_ERROR };
typedef enum { LOCKED, IDENTIFIED, ACTIVE } phase_t;
/* 单一任务调用。stop 必须在返回前断开 UART 引脚、清掉待发送字节。 */
typedef struct {
    void (*stop)(void);
    bool (*configure)(uint32_t baud);
    bool (*emit)(const frame_t *);
    int (*tx_some)(const uint8_t *data, uint16_t len); /* 0 = 本轮无空间 */
    int (*tx_done)(void); /* 1 = 线端空闲，0 = 尚未完成，-1 = 故障 */
} bridge_io_t;
typedef struct {
    bridge_io_t io;
    decoder_t decoder;
    phase_t phase;
    bool online, usb_fault;
    uint16_t next, rx_seq;
    uint8_t used[65536u / 8]; /* 物理连接内不重用，包括 STOP 后 */
    uint16_t tx_seq, tx_len, tx_pos;
    uint64_t deadline_ms;
    uint32_t baud;
    uint8_t tx[MAX_PAYLOAD];
} bridge_t;
void bridge_link(bridge_t *s, bool online); /* 真实物理边界，非逻辑 STOP */
void bridge_command(bridge_t *s, const frame_t *f, uint64_t now_ms);
void bridge_tx_poll(bridge_t *s, uint64_t now_ms);
void bridge_rx(bridge_t *s, const uint8_t *data, uint16_t n);
void bridge_fault(bridge_t *s, uint8_t reason);
