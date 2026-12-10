/* 仅 EDK60 / ESP32-C6；依据固定版本 BSP，GPIO12/13 留给原生 USB。
 * 首版不供电给模组。UART1 只在成功握手后的 SET_BAUD 路由到空 H3。 */
#include "bridge.h"
#include "driver/gpio.h"
#include "driver/uart.h"
#include "driver/usb_serial_jtag.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "hal/usb_serial_jtag_ll.h"
#include "soc/soc.h"
#include "soc/usb_serial_jtag_reg.h"
#include "sdkconfig.h"

#if !CONFIG_IDF_TARGET_ESP32C6 || !CONFIG_USJ_ENABLE_USB_SERIAL_JTAG || !CONFIG_ESP_CONSOLE_NONE || !CONFIG_ESP_CONSOLE_SECONDARY_NONE
#error "OTA-FW-01 needs ESP32-C6, USB Serial/JTAG enabled and both consoles disabled"
#endif

enum { H3_RX = GPIO_NUM_4, H3_TX = GPIO_NUM_5, RADAR_EN = GPIO_NUM_14,
       EVENT_DEPTH = 48, UART_RING = 8192, USB_OUTPUT_TIMEOUT_MS = 100 };
static const uart_port_t port = UART_NUM_1;
static bridge_t bridge;
static QueueHandle_t events;
static bool online;
static uint8_t encoded[WIRE_MAX];

static uint64_t now_ms(void) { return (uint64_t)esp_timer_get_time() / 1000; }

/* BUS_RESET 是锁存位：即使两次采样之间已拔插或重新枚举，也不漏掉这个边界。
 * is_connected 取自 IDF 的 SOF tick hook，不以命令空闲时间或 DTR 猜测拔线。 */
static bool bus_reset(void)
{
    return (usb_serial_jtag_ll_get_intraw_mask() & USB_SERIAL_JTAG_INTR_BUS_RESET) != 0;
}
static bool live(void) { return online && !bus_reset() && usb_serial_jtag_is_connected(); }

static void stop_uart(void)
{
    /* IDF 6.1 delete 先释放引脚，随后销毁队列、停用 UART 模块；新配置重置两个 FIFO。 */
    if (uart_is_driver_installed(port)) ESP_ERROR_CHECK(uart_driver_delete(port));
    events = NULL;
}
static bool configure_uart(uint32_t baud)
{
    const uart_config_t cfg = {.baud_rate = (int)baud, .data_bits = UART_DATA_8_BITS,
        .parity = UART_PARITY_DISABLE, .stop_bits = UART_STOP_BITS_1,
        .flow_ctrl = UART_HW_FLOWCTRL_DISABLE, .source_clk = UART_SCLK_DEFAULT};
    /* 没有软件 TX ring；未提交部分只保存在 bridge.tx，STOP 可直接废弃。 */
    if (!live() || uart_driver_install(port, UART_RING, 0, EVENT_DEPTH, &events, 0) != ESP_OK ||
        uart_param_config(port, &cfg) != ESP_OK ||
        uart_set_pin(port, H3_TX, H3_RX, UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE,
                     UART_PIN_NO_CHANGE, UART_PIN_NO_CHANGE) != ESP_OK ||
        uart_flush_input(port) != ESP_OK || !live()) {
        stop_uart();
        return false;
    }
    return true;
}
static int tx_some(const uint8_t *p, uint16_t n)
{
    return live() ? uart_tx_chars(port, (const char *)p, n) : -1;
}
static int tx_done(void)
{
    if (!live()) return -1;
    const esp_err_t r = uart_wait_tx_done(port, 0); /* FIFO 已入队不能替代最后停止位发送完毕 */
    return r == ESP_OK ? 1 : (r == ESP_ERR_TIMEOUT ? 0 : -1);
}

/* 单一调用方直接使用 IDF 6.1 C6 USB LL；没有跨连接遗留的软件 USB TX/RX ring。
 * 每个 USB IN 包不满 64 B，使主机无需等待额外 ZLP 才能取到最后一段。 */
static bool emit(const frame_t *f)
{
    size_t n = wire_encode(encoded, sizeof(encoded), f), pos = 0;
    const uint64_t end = now_ms() + USB_OUTPUT_TIMEOUT_MS;
    if (!n) return false;
    while (pos < n && now_ms() < end && live()) {
        size_t left = n - pos;
        int put = usb_serial_jtag_ll_write_txfifo(encoded + pos, left < 63 ? (uint32_t)left : 63u);
        if (put) {
            usb_serial_jtag_ll_txfifo_flush();
            pos += (size_t)put;
        } else {
            vTaskDelay(1);
        }
    }
    return pos == n && live();
}

static void clear_usb_boundary(void)
{
    bridge_link(&bridge, false);
    /* C6 的 CDC ACM async FIFO，不是 JTAG FIFO；复位读写两个时钟域。 */
    const uint32_t mask = USB_SERIAL_JTAG_SERIAL_IN_AFIFO_RESET_WR | USB_SERIAL_JTAG_SERIAL_IN_AFIFO_RESET_RD |
                          USB_SERIAL_JTAG_SERIAL_OUT_AFIFO_RESET_WR | USB_SERIAL_JTAG_SERIAL_OUT_AFIFO_RESET_RD;
    REG_SET_BIT(USB_SERIAL_JTAG_SER_AFIFO_CONFIG_REG, mask);
    REG_CLR_BIT(USB_SERIAL_JTAG_SER_AFIFO_CONFIG_REG, mask);
    usb_serial_jtag_ll_clr_intsts_mask(USB_SERIAL_JTAG_INTR_BUS_RESET);
}
static void sync_usb(void)
{
    bool connected = usb_serial_jtag_is_connected();
    if (!bus_reset() && connected == online) return;
    online = false;
    clear_usb_boundary();
    if (connected) { online = true; bridge_link(&bridge, true); }
}

static bool uart_healthy(void)
{
    if (!events) return true;
    for (int i = 0; i < EVENT_DEPTH; i++) {
        uart_event_t e;
        /* ISR 的溢出通知若因队满丢失也可能发生静默丢字。保守视队满为故障。
         * C6 单核：查队满、取事件不能被 UART ISR 插入。 */
        static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
        portENTER_CRITICAL(&mux);
        bool full = uxQueueSpacesAvailable(events) == 0;
        bool got = xQueueReceive(events, &e, 0) == pdTRUE;
        portEXIT_CRITICAL(&mux);
        if (full || (got && e.type != UART_DATA)) return false;
        if (!got) return true;
    }
    return false; /* 连续事件风暴，不在不确定的 RX 顺序下继续 */
}
static bool check_uart(void)
{
    if (uart_healthy()) return true;
    bridge_fault(&bridge, RX_ERROR);
    bridge.decoder = (decoder_t){0};
    return false;
}
void app_main(void)
{
    /* 先写低输出锁存器，再使能输出；全工程没有拉高雷达 EN 的路径。 */
    ESP_ERROR_CHECK(gpio_set_level(RADAR_EN, 0));
    ESP_ERROR_CHECK(gpio_set_direction(RADAR_EN, GPIO_MODE_OUTPUT));
    bridge.io = (bridge_io_t){stop_uart, configure_uart, emit, tx_some, tx_done};
    clear_usb_boundary();
    for (;;) {
        sync_usb();
        if (!live() || bridge.usb_fault) { vTaskDelay(1); continue; }
        if (!check_uart()) continue;
        uint8_t buf[256];
        int n = usb_serial_jtag_ll_read_rxfifo(buf, sizeof(buf));
        for (int i = 0; i < n && live() && !bridge.usb_fault; i++) {
            frame_t f;
            if (wire_byte(&bridge.decoder, buf[i], &f) && check_uart() && live())
                bridge_command(&bridge, &f, now_ms());
        }
        if (!live() || bridge.usb_fault || !check_uart()) continue;
        bridge_tx_poll(&bridge, now_ms());
        int nr = 0;
        if (live() && bridge.phase == ACTIVE) {
            nr = uart_read_bytes(port, buf, sizeof(buf), 0);
            if (nr < 0) bridge_fault(&bridge, RX_ERROR);
            else if (nr && check_uart() && live()) bridge_rx(&bridge, buf, (uint16_t)nr);
        }
        /* 限制每轮工作量，并让 idle/SOF tick hook 获得运行机会。 */
        vTaskDelay(1);
    }
}
