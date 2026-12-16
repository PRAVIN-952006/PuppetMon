#include "sameboy_wrapper.h"

#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "gb.h"

#define SB_MIN_ROM_SIZE 0x150u
#define SB_MAX_ROM_SIZE (8u * 1024u * 1024u)
#define SB_ERROR_BUF_SIZE 256u

struct sb_instance {
    GB_gameboy_t *gb;
    bool rom_loaded;
};

static char sb_last_error[SB_ERROR_BUF_SIZE] = "";

static void sb_clear_error(void)
{
    sb_last_error[0] = '\0';
}

static void sb_set_error(const char *message)
{
    if (!message) {
        sb_clear_error();
        return;
    }
    snprintf(sb_last_error, sizeof(sb_last_error), "%s", message);
}

static void sb_silent_log_callback(GB_gameboy_t *gb, const char *string, GB_log_attributes_t attributes)
{
    (void)gb;
    (void)string;
    (void)attributes;
}

static bool sb_resolve_model(int model, GB_model_t *out_model)
{
    switch (model) {
        case SB_MODEL_CGB_E:
            *out_model = GB_MODEL_CGB_E;
            return true;
        case SB_MODEL_DMG_B:
            *out_model = GB_MODEL_DMG_B;
            return true;
        case SB_MODEL_AGB_A:
            *out_model = GB_MODEL_AGB_A;
            return true;
        default:
            return false;
    }
}

static bool sb_validate_header_checksum(const uint8_t *data)
{
    uint8_t checksum = 0;
    for (size_t addr = 0x0134u; addr <= 0x014Cu; addr++) {
        checksum = (uint8_t)(checksum - data[addr] - 1u);
    }
    return checksum == data[0x014Du];
}

sb_instance_t *sb_create(int model)
{
    sb_clear_error();

    GB_model_t gb_model;
    if (!sb_resolve_model(model, &gb_model)) {
        sb_set_error("Unsupported Game Boy model identifier.");
        return NULL;
    }

    sb_instance_t *instance = (sb_instance_t *)calloc(1, sizeof(sb_instance_t));
    if (!instance) {
        sb_set_error("Failed to allocate wrapper instance.");
        return NULL;
    }

    GB_gameboy_t *gb = GB_alloc();
    if (!gb) {
        free(instance);
        sb_set_error("Failed to allocate SameBoy core.");
        return NULL;
    }

    GB_init(gb, gb_model);
    GB_set_log_callback(gb, sb_silent_log_callback);

    instance->gb = gb;
    instance->rom_loaded = false;
    return instance;
}

void sb_destroy(sb_instance_t *instance)
{
    if (!instance) {
        return;
    }

    if (instance->gb) {
        GB_dealloc(instance->gb);
        instance->gb = NULL;
    }

    instance->rom_loaded = false;
    free(instance);
}

const char *sb_get_last_error(void)
{
    return sb_last_error;
}

int sb_load_rom(sb_instance_t *instance, const uint8_t *data, size_t size)
{
    sb_clear_error();

    if (!instance || !instance->gb) {
        sb_set_error("Emulator instance is not initialized.");
        return -1;
    }

    if (!data || size == 0u) {
        sb_set_error("ROM file is empty.");
        return -2;
    }

    if (size < SB_MIN_ROM_SIZE) {
        sb_set_error("ROM file is too small to contain a valid Game Boy header (minimum 336 bytes).");
        return -3;
    }

    if (size > SB_MAX_ROM_SIZE) {
        sb_set_error("ROM file exceeds the maximum supported size (8 MiB).");
        return -4;
    }

    if (!sb_validate_header_checksum(data)) {
        sb_set_error("Invalid Game Boy ROM header checksum.");
        return -5;
    }

    GB_load_rom_from_buffer(instance->gb, data, size);
    GB_reset(instance->gb);
    instance->rom_loaded = true;
    return 0;
}
