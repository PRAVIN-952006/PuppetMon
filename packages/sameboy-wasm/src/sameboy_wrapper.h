#ifndef SAMEBOY_WRAPPER_H
#define SAMEBOY_WRAPPER_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* Opaque handle — SameBoy internal structures remain private to the wrapper. */
typedef struct sb_instance sb_instance_t;

typedef enum {
    SB_MODEL_CGB_E = 0,
    SB_MODEL_DMG_B = 1,
    SB_MODEL_AGB_A = 2
} sb_model_t;

sb_instance_t *sb_create(int model);
void sb_destroy(sb_instance_t *instance);
const char *sb_get_last_error(void);
int sb_load_rom(sb_instance_t *instance, const uint8_t *data, size_t size);

#ifdef __cplusplus
}
#endif

#endif /* SAMEBOY_WRAPPER_H */
