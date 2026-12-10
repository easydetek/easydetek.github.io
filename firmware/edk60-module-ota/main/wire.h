#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum { MAX_PAYLOAD = 1024, RAW_MAX = MAX_PAYLOAD + 8, WIRE_MAX = 2 + RAW_MAX * 2 };
typedef struct {
    uint8_t type;
    uint16_t seq, len;
    const uint8_t *data; /* 借用解析器缓冲区，仅在下一字节输入前有效。 */
} frame_t;
typedef struct {
    uint8_t raw[RAW_MAX];
    size_t n;
    bool started, escaped, drop;
} decoder_t;
bool wire_byte(decoder_t *s, uint8_t b, frame_t *out);
size_t wire_encode(uint8_t *out, size_t cap, const frame_t *f);
