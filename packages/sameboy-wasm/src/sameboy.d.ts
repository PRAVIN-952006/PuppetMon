/**
 * TypeScript declarations for the SameBoy WebAssembly C wrapper.
 *
 * SameBoy internal C structures (such as GB_gameboy_t) are strictly private
 * to the C wrapper; callers interact exclusively through opaque numeric handles.
 */

export type SameBoyHandle = number & { readonly __brand: "SameBoyHandle" };

export type SbModelValue = 0 | 1 | 2;

export interface SameBoyWasmExports {
  /** Creates a new SameBoy emulator instance and returns an opaque handle (0 on failure). */
  _sb_create(model: SbModelValue | number): SameBoyHandle;
  /** Destroys an emulator instance and releases all native SameBoy resources. Safe on 0. */
  _sb_destroy(instance: SameBoyHandle): void;
  /** Returns a C string pointer describing the last wrapper error (empty string if none). */
  _sb_get_last_error(): number;
  /** Loads ROM bytes from WASM linear memory into the emulator instance. Returns 0 on success. */
  _sb_load_rom(instance: SameBoyHandle, dataPtr: number, size: number): number;
  /** Allocates a temporary buffer in WASM linear memory. */
  _malloc(size: number): number;
  /** Frees a buffer previously allocated with _malloc. */
  _free(ptr: number): void;
}

export interface SameBoyWasmModule extends SameBoyWasmExports {
  readonly HEAPU8: Uint8Array;
  UTF8ToString(ptr: number, maxBytesToRead?: number): string;
}

export interface SameBoyModuleOptions {
  locateFile?: (path: string, scriptDirectory: string) => string;
}

export type SameBoyModuleFactory = (
  options?: SameBoyModuleOptions
) => Promise<SameBoyWasmModule>;
