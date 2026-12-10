idf_component_register(SRCS "app_main.c" "bridge.c" "wire.c"
                       INCLUDE_DIRS "."
                       PRIV_REQUIRES esp_driver_uart esp_driver_gpio esp_driver_usb_serial_jtag esp_hal_usb esp_timer soc)
