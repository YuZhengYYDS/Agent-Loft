#include <node_api.h>
#include <stdint.h>
extern int32_t loft_prepare(void);
NAPI_MODULE_INIT() {
    napi_value ok;
    napi_get_boolean(env, loft_prepare() == 1, &ok);
    return ok;
}
