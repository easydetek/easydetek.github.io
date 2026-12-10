/* 直接编译生产 wire.c/bridge.c；不打开串口、不包含雷达命令。 */
#include "bridge.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>
#ifdef NDEBUG
#error "Host tests require active assertions"
#endif
static bridge_t b;
static struct {
    bool cfg_ok, usb_ok;
    int chunk, done;
    uint32_t baud;
    uint8_t tx[MAX_PAYLOAD], last_data[MAX_PAYLOAD];
    frame_t last;
    size_t sent, emitted, by_type[256], stops;
} m;
static void stop(void) { m.baud = 0; m.stops++; }
static bool configure(uint32_t baud) { m.baud = baud; return m.cfg_ok; }
static bool emit(const frame_t *f)
{
    if (!m.usb_ok) return false;
    m.last = *f; m.last.data = m.last_data;
    memcpy(m.last_data, f->data, f->len);
    m.emitted++; m.by_type[f->type]++;
    return true;
}
static int tx(const uint8_t *p, uint16_t n)
{
    assert(m.baud);
    if (m.chunk < 0) return -1;
    size_t count = n > m.chunk ? (size_t)m.chunk : n;
    assert(m.sent + count <= sizeof(m.tx));
    memcpy(m.tx + m.sent, p, count); m.sent += count;
    return (int)count;
}
static int done(void) { return m.done; }
static void start(void)
{
    memset(&m, 0, sizeof(m)); memset(&b, 0, sizeof(b));
    m.cfg_ok = m.usb_ok = true; m.chunk = 2;
    b.io = (bridge_io_t){stop, configure, emit, tx, done};
    bridge_link(&b, true);
    assert(m.sent == 0 && m.baud == 0 && m.emitted == 0);
}
static void feed(const uint8_t *p, size_t n)
{
    frame_t f;
    while (n--) if (wire_byte(&b.decoder, *p++, &f)) bridge_command(&b, &f, 100);
}
static void cmd(uint8_t type, uint16_t seq, const uint8_t *p, uint16_t n)
{
    uint8_t buf[WIRE_MAX];
    size_t len = wire_encode(buf, sizeof(buf), &(frame_t){type, seq, n, p});
    assert(len); feed(buf, len);
}
static void expect_ack(uint8_t t, uint16_t seq, uint8_t status)
{
    assert(m.last.type == (t | 0x80) && m.last.seq == seq && m.last.data[0] == status);
    if (t == HELLO && status == OK) {
        assert(m.last.len == sizeof("EDK60-OTA/1.0.0"));
        assert(memcmp(m.last.data + 1, "EDK60-OTA/1.0.0", m.last.len - 1) == 0);
    } else assert(m.last.len == 1);
}
static const uint8_t hello[] = {0xc0,1,1,0x34,0x12,0,0,0xfa,0x2a,0xc0};
static const uint8_t speed[] = {0,0xc2,1,0}; /* 115200 LE */
static const uint8_t sample[] = {0xc0,0xdb,0,0x55,0xff};
static void arm(uint16_t seq)
{
    cmd(HELLO, seq, NULL, 0); expect_ack(HELLO, seq, OK);
    assert(b.phase == IDENTIFIED && !m.baud);
    cmd(SET_BAUD, ++seq, speed, 4); expect_ack(SET_BAUD, seq, OK);
    assert(b.phase == ACTIVE && m.baud == 115200);
}
static void vector_and_splits(void)
{
    uint8_t enc[WIRE_MAX];
    assert(wire_encode(enc, sizeof(enc), &(frame_t){HELLO,0x1234,0,NULL}) == sizeof(hello));
    assert(memcmp(enc, hello, sizeof(hello)) == 0);
    for (size_t split = 0; split <= sizeof(hello); split++) {
        start(); feed(hello, split); feed(hello + split, sizeof(hello)-split);
        expect_ack(HELLO, 0x1234, OK); assert(!m.sent && m.emitted == 1);
    }
    uint8_t payload[MAX_PAYLOAD];
    for (size_t i = 0; i < sizeof(payload); i++) payload[i] = i % 2 ? 0xdb : 0xc0;
    frame_t f = {WRITE, 0xdbc0, sizeof(payload), payload}, decoded;
    size_t n = wire_encode(enc, sizeof(enc), &f);
    assert(n > 2 * MAX_PAYLOAD && n <= WIRE_MAX);
    assert(wire_encode(enc, n-1, &f) == 0); assert(wire_encode(enc, n, &f) == n);
    decoder_t d = {0};
    for (size_t i = 0; i < n; i++) assert(wire_byte(&d, enc[i], &decoded) == (i+1 == n));
    assert(decoded.type == WRITE && decoded.seq == f.seq && decoded.len == MAX_PAYLOAD);
    assert(memcmp(decoded.data, payload, MAX_PAYLOAD) == 0);
}
static void bad_frames(void)
{
    /* 逐字段破坏向量，错误 CRC、版本或长度均不得触发任何交互。 */
    for (size_t i = 1; i < sizeof(hello)-1; i++) {
        start(); uint8_t bad[sizeof(hello)]; memcpy(bad, hello, sizeof(bad));
        bad[i] ^= 1; feed(bad, sizeof(bad)); assert(!m.emitted);
        feed(hello, sizeof(hello)); expect_ack(HELLO, 0x1234, OK);
    }
    start(); feed(hello+1, sizeof(hello)-1); assert(!m.emitted);
    for (size_t n = 1; n < sizeof(hello)-1; n++) {
        start(); feed(hello,n); const uint8_t end = 0xc0; feed(&end,1); assert(!m.emitted);
    }
    const uint8_t bad_esc[] = {0xc0,1,0xdb,0x99,1,0xc0,1,0xdb,0xc0};
    start(); feed(bad_esc, sizeof(bad_esc)); assert(!m.emitted);
    const uint8_t zero = 0;
    for (size_t i = 0; i <= RAW_MAX + 16; i++) feed(&zero, 1);
    feed(hello, sizeof(hello)); assert(m.emitted == 1); expect_ack(HELLO, 0x1234, OK);
    size_t before = m.emitted;
    cmd(HELLO|0x80, 0x1235, &zero, 1); cmd(RX, 0, sample, sizeof(sample));
    cmd(FAULT, 0, &zero, 1); cmd(0x77, 0, NULL, 0);
    assert(m.emitted == before && !m.sent); /* 主机的旧应答/事件不当作请求 */
}
static void writes_and_replay(void)
{
    start(); cmd(WRITE, 7, sample, 5); expect_ack(WRITE, 7, BAD_STATE);
    cmd(SET_BAUD, 6, speed, 4); expect_ack(SET_BAUD, 6, BAD_STATE);
    arm(0xfffd); cmd(WRITE, 9, sample, 5); expect_ack(WRITE, 9, BAD_SEQUENCE);
    cmd(WRITE, 0xffff, sample, 5);
    size_t old = m.emitted;
    bridge_tx_poll(&b,101); bridge_tx_poll(&b,102); bridge_tx_poll(&b,103);
    bridge_tx_poll(&b,104); assert(m.sent == 5 && m.emitted == old);
    assert(!memcmp(m.tx,sample,5)); /* 已装 FIFO，最后停止位尚未上线路 */
    cmd(WRITE,0xffff,sample,5); expect_ack(WRITE,0xffff,BAD_SEQUENCE);
    m.done = 1; bridge_tx_poll(&b,105); expect_ack(WRITE,0xffff,OK);
    cmd(WRITE,0xffff,sample,5); expect_ack(WRITE,0xffff,BAD_SEQUENCE);
    cmd(WRITE,0,NULL,0); expect_ack(WRITE,0,BAD_LENGTH); assert(m.sent == 5);
    bridge_rx(&b,sample,5); assert(m.last.type==RX && m.last.seq==0 && !memcmp(m.last.data,sample,5));
    bridge_rx(&b,sample,5); assert(m.last.seq==1);
    cmd(SET_BAUD,1,speed,4); bridge_rx(&b,sample,5); assert(m.last.type==RX && m.last.seq==0);
    cmd(STOP,2,NULL,0); expect_ack(STOP,2,OK);
    cmd(HELLO,0xfffd,NULL,0); expect_ack(HELLO,0xfffd,BAD_SEQUENCE);
    cmd(SET_BAUD,0xfffe,speed,4); expect_ack(SET_BAUD,0xfffe,BAD_SEQUENCE);
    cmd(WRITE,0xffff,sample,5); expect_ack(WRITE,0xffff,BAD_SEQUENCE);
    bridge_tx_poll(&b,106); assert(!m.baud && b.phase==LOCKED && m.sent==5);
}
static void stop_in_flight(void)
{
    start(); arm(1); cmd(WRITE,3,sample,5); bridge_tx_poll(&b,100); assert(m.sent==2);
    cmd(STOP,90,NULL,0); expect_ack(STOP,90,OK); assert(!m.baud && !b.tx_len);
    size_t old=m.emitted; bridge_tx_poll(&b,101); bridge_rx(&b,sample,5);
    assert(old==m.emitted && m.sent==2 && !m.by_type[WRITE|0x80]);
    cmd(WRITE,91,sample,5); expect_ack(WRITE,91,BAD_STATE);
    arm(92); cmd(STOP,94,sample,1); expect_ack(STOP,94,BAD_LENGTH); assert(!m.baud);
}
static void fault_paths(void)
{
    uint8_t bad_rate[] = {0xff,0xff,0xff,0xff};
    for (int mode=0;mode<3;mode++) {
        start(); arm(4); if (mode==2) m.cfg_ok=false;
        cmd(SET_BAUD,6,mode==2?speed:bad_rate,mode==0?3:4);
        assert(m.last.type==FAULT && m.last.data[0]==(mode==0?BAD_LENGTH:mode==1?BAD_BAUD:CONFIG_ERROR));
        assert(!m.baud && b.phase==LOCKED && m.by_type[SET_BAUD|0x80]==2);
        cmd(WRITE,7,sample,5); expect_ack(WRITE,7,BAD_STATE); assert(!m.sent);
    }
    for (int mode=0;mode<4;mode++) {
        start(); arm(8); cmd(WRITE,10,sample,5); m.chunk=mode==0?-1:5;
        bridge_tx_poll(&b,101);
        if (mode==1) { m.done=-1; bridge_tx_poll(&b,102); }
        if (mode==2) bridge_tx_poll(&b,b.deadline_ms);
        if (mode==3) bridge_fault(&b,RX_ERROR);
        assert(m.last.type==FAULT && m.last.data[0]==(mode==3?RX_ERROR:TX_ERROR));
        assert(!m.baud && !b.tx_len); size_t old=m.sent; bridge_tx_poll(&b,999); assert(old==m.sent);
    }
    start(); arm(8); m.usb_ok=false; bridge_rx(&b,sample,5); assert(b.usb_fault && !m.baud);
    m.usb_ok=true; size_t old=m.emitted; cmd(HELLO,12,NULL,0); assert(m.emitted==old);
    bridge_link(&b,false); bridge_link(&b,true); arm(8);
}
static void reconnect_fragments(void)
{
    uint8_t enc[WIRE_MAX];
    size_t n = wire_encode(enc,sizeof(enc),&(frame_t){WRITE,12,5,sample});
    for (size_t split=1;split<n;split++) {
        start(); arm(10); feed(enc,split); bridge_link(&b,false);
        cmd(HELLO,5,NULL,0); assert(b.phase==LOCKED);
        bridge_link(&b,true); feed(enc+split,n-split); bridge_tx_poll(&b,150);
        assert(!m.sent && !m.baud && b.phase==LOCKED);
        cmd(WRITE,12,sample,5); expect_ack(WRITE,12,BAD_STATE);
        arm(20); assert(!m.sent);
    }
    start(); arm(10); cmd(WRITE,12,sample,5); bridge_tx_poll(&b,101);
    bridge_link(&b,false); bridge_link(&b,true); bridge_tx_poll(&b,103);
    assert(m.sent==2 && b.phase==LOCKED && !m.by_type[WRITE|0x80]);
}
/* host 测试夹具模拟“仅有一个待决命令”的收件端；串口读回调须携带打开时
 * 的本地 epoch，不能用当前 epoch 标记一个在旧读循环内延迟返回的应答。 */
typedef struct { bool pending; uint32_t epoch; uint8_t type; uint16_t seq; uint64_t deadline; } waiter_t;
static bool take_ack(waiter_t *w, uint32_t reader_epoch, const frame_t *f, uint64_t now)
{
    if (!w->pending || w->epoch != reader_epoch) return false;
    if (now >= w->deadline) { w->pending = false; return false; }
    if (f->type != (w->type | 0x80) || f->seq != w->seq || f->len < 1) return false;
    if (f->data[0] == OK && w->type == HELLO) {
        if (f->len != sizeof("EDK60-OTA/1.0.0") ||
            memcmp(f->data + 1, "EDK60-OTA/1.0.0", f->len - 1)) return false;
    } else if (f->len != 1) return false;
    w->pending = false;
    return true;
}
static void stale_responses(void)
{
    start(); feed(hello,sizeof(hello));
    waiter_t w = {true,2,HELLO,0x1234,500};
    frame_t stale = m.last;
    stale.seq++; assert(!take_ack(&w,2,&stale,100));
    stale=m.last; stale.type=WRITE|0x80; assert(!take_ack(&w,2,&stale,100));
    stale=m.last; stale.len--; assert(!take_ack(&w,2,&stale,100));
    assert(!take_ack(&w,1,&m.last,100)); /* 旧连接迟来的读回调 */
    assert(take_ack(&w,2,&m.last,100)); assert(!take_ack(&w,2,&m.last,110));
    w=(waiter_t){true,3,HELLO,0x1234,500}; assert(!take_ack(&w,3,&m.last,500) && !w.pending);
}
int main(void)
{
    vector_and_splits(); bad_frames(); writes_and_replay(); stop_in_flight();
    fault_paths(); reconnect_fragments(); stale_responses();
    puts("PASS: wire vectors/splits, invalid frames, TX drain/replay, STOP, faults, physical epoch reset (host mocks)");
    return 0;
}
