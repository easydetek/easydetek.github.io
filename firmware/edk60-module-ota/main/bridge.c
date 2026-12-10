#include "bridge.h"
#include <string.h>

static void lock(bridge_t *s)
{
    s->phase = LOCKED;
    s->tx_len = s->tx_pos = s->rx_seq = 0;
    s->baud = 0;
    s->io.stop();
}
void bridge_link(bridge_t *s, bool online)
{
    lock(s);
    s->decoder = (decoder_t){0};
    s->online = online;
    s->usb_fault = false;
    memset(s->used, 0, sizeof(s->used));
}
static bool send_frame(bridge_t *s, uint8_t type, uint16_t seq, const uint8_t *p, uint16_t n)
{
    const frame_t f = {type, seq, n, p};
    if (!s->online || s->usb_fault) return false;
    if (s->io.emit(&f)) return true;
    /* 半截 USB 应答不能触发重发或继续 UART。等待物理重连。 */
    s->usb_fault = true;
    lock(s);
    return false;
}
static bool ack(bridge_t *s, uint8_t type, uint16_t seq, uint8_t status)
{
    static const uint8_t ident[] = "\0EDK60-OTA/1.0.0";
    if (type == HELLO && status == OK)
        return send_frame(s, type | 0x80, seq, ident, sizeof(ident) - 1);
    return send_frame(s, type | 0x80, seq, &status, 1);
}
void bridge_fault(bridge_t *s, uint8_t reason)
{
    lock(s);
    (void)send_frame(s, FAULT, 0, &reason, 1);
}
static void fail_command(bridge_t *s, uint8_t type, uint16_t seq, uint8_t reason)
{
    lock(s); /* 先撤销会话，再尝试报告；报告失败不恢复会话。 */
    if (ack(s, type, seq, reason)) (void)send_frame(s, FAULT, seq, &reason, 1);
}
static bool allowed(uint32_t baud)
{
    static const uint32_t rates[] = {9600,19200,38400,57600,115200,230400,256000,460800,921600};
    for (size_t i = 0; i < sizeof(rates)/sizeof(rates[0]); i++)
        if (baud == rates[i]) return true;
    return false;
}
void bridge_command(bridge_t *s, const frame_t *f, uint64_t now_ms)
{
    if (!s->online || s->usb_fault || f->type < HELLO || f->type > STOP) return;
    const uint16_t seq = f->seq;
    const uint8_t bit = (uint8_t)(1u << (seq % 8));
    uint8_t *slot = &s->used[seq / 8];
    if (f->type == STOP) { /* 安全停止不依赖序号正确或前一个 WRITE 完成。 */
        lock(s);
        *slot |= bit;
        (void)ack(s, STOP, seq, f->len ? BAD_LENGTH : OK);
        return;
    }
    if ((*slot & bit) || (f->type != HELLO && s->phase != LOCKED && seq != s->next)) {
        (void)ack(s, f->type, seq, BAD_SEQUENCE);
        return;
    }
    if (f->type != HELLO && (s->phase == LOCKED || s->tx_len != 0)) {
        (void)ack(s, f->type, seq, BAD_STATE);
        return;
    }
    *slot |= bit;
    s->next = (uint16_t)(seq + 1);
    if (f->type == HELLO) {
        lock(s);
        if (f->len == 0) s->phase = IDENTIFIED;
        (void)ack(s, HELLO, seq, f->len ? BAD_LENGTH : OK);
    } else if (f->type == SET_BAUD) {
        lock(s); /* 更改或拒绝速率前销毁旧的 RX、TX 和配置。 */
        if (f->len != 4) { fail_command(s, SET_BAUD, seq, BAD_LENGTH); return; }
        const uint8_t *p = f->data;
        const uint32_t baud = p[0] | (uint32_t)p[1]<<8 | (uint32_t)p[2]<<16 | (uint32_t)p[3]<<24;
        if (!allowed(baud)) { fail_command(s, SET_BAUD, seq, BAD_BAUD); return; }
        if (!s->io.configure(baud)) { fail_command(s, SET_BAUD, seq, CONFIG_ERROR); return; }
        s->phase = ACTIVE;
        s->baud = baud;
        (void)ack(s, SET_BAUD, seq, OK);
    } else if (s->phase != ACTIVE) {
        (void)ack(s, WRITE, seq, BAD_STATE);
    } else if (f->len == 0 || f->len > MAX_PAYLOAD) {
        (void)ack(s, WRITE, seq, BAD_LENGTH);
    } else {
        memcpy(s->tx, f->data, f->len);
        s->tx_seq = seq;
        s->tx_len = f->len;
        s->tx_pos = 0;
        /* 8N1：每字节 10 bits；额外预留 500 ms 调度与 USB 开销。 */
        s->deadline_ms = now_ms + 500 + (10000u * f->len + s->baud - 1) / s->baud;
    }
}
void bridge_tx_poll(bridge_t *s, uint64_t now_ms)
{
    if (!s->tx_len) return;
    if (now_ms < s->deadline_ms) {
        if (s->tx_pos < s->tx_len) {
            uint16_t left = s->tx_len - s->tx_pos;
            int n = s->io.tx_some(s->tx + s->tx_pos, left);
            if (n >= 0 && n <= left) { s->tx_pos += (uint16_t)n; return; }
        } else {
            int done = s->io.tx_done();
            if (done == 0) return;
            if (done == 1) {
                s->tx_len = s->tx_pos = 0;
                (void)ack(s, WRITE, s->tx_seq, OK);
                return;
            }
        }
    }
    fail_command(s, WRITE, s->tx_seq, TX_ERROR);
}
void bridge_rx(bridge_t *s, const uint8_t *data, uint16_t n)
{
    if (s->phase != ACTIVE || n == 0) return;
    if (n > MAX_PAYLOAD) { bridge_fault(s, RX_ERROR); return; }
    if (send_frame(s, RX, s->rx_seq, data, n)) s->rx_seq++;
}
