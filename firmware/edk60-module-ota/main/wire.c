#include "wire.h"

enum { END = 0xc0, ESC = 0xdb, ESC_END = 0xdc, ESC_ESC = 0xdd };
static uint16_t crc_byte(uint16_t crc, uint8_t b)
{
    crc ^= (uint16_t)b << 8;
    for (int i = 0; i < 8; i++) {
        crc = (uint16_t)((crc << 1) ^ ((crc & 0x8000u) ? 0x1021u : 0u));
    }
    return crc;
}
static uint16_t le16(const uint8_t *p) { return (uint16_t)(p[0] | (p[1] << 8)); }

bool wire_byte(decoder_t *s, uint8_t b, frame_t *out)
{
    if (b == END) {
        const size_t n = s->n;
        bool ok = s->started && !s->drop && !s->escaped && n >= 8;
        s->started = true;
        s->n = 0;
        s->drop = s->escaped = false;
        if (!ok || s->raw[0] != 1 || le16(s->raw + 4) != n - 8) return false;
        uint16_t crc = 0xffff;
        for (size_t i = 0; i < n - 2; i++) crc = crc_byte(crc, s->raw[i]);
        if (crc != le16(s->raw + n - 2)) return false;
        *out = (frame_t){s->raw[1], le16(s->raw + 2), le16(s->raw + 4), s->raw + 6};
        return true;
    }
    if (!s->started || s->drop) return false;
    if (s->escaped) {
        s->escaped = false;
        if (b == ESC_END) b = END;
        else if (b == ESC_ESC) b = ESC;
        else { s->drop = true; return false; }
    } else if (b == ESC) { s->escaped = true; return false; }
    if (s->n == sizeof(s->raw)) s->drop = true;
    else s->raw[s->n++] = b;
    return false;
}

static bool put(uint8_t *out, size_t cap, size_t *n, uint8_t b)
{
    const bool escape = b == END || b == ESC;
    if (cap - *n < (escape ? 2u : 1u)) return false;
    if (escape) { out[(*n)++] = ESC; b = b == END ? ESC_END : ESC_ESC; }
    out[(*n)++] = b;
    return true;
}
size_t wire_encode(uint8_t *out, size_t cap, const frame_t *f)
{
    if (cap < 2 || f->len > MAX_PAYLOAD || (f->len && !f->data)) return 0;
    uint8_t head[] = {1, f->type, (uint8_t)f->seq, (uint8_t)(f->seq >> 8),
                      (uint8_t)f->len, (uint8_t)(f->len >> 8)};
    size_t n = 1;
    uint16_t crc = 0xffff;
    out[0] = END;
    for (size_t i = 0; i < sizeof(head) + f->len; i++) {
        uint8_t b = i < sizeof(head) ? head[i] : f->data[i - sizeof(head)];
        crc = crc_byte(crc, b);
        if (!put(out, cap, &n, b)) return 0;
    }
    if (!put(out, cap, &n, (uint8_t)crc) || !put(out, cap, &n, (uint8_t)(crc >> 8)) || n == cap) return 0;
    out[n++] = END;
    return n;
}
