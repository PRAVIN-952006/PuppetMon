import type {
  SameBoyHandle,
  SameBoyModuleFactory,
  SameBoyModuleOptions,
  SameBoyWasmModule,
  SbModelValue,
} from "./sameboy.d.ts";

export type {
  SameBoyHandle,
  SameBoyModuleFactory,
  SameBoyModuleOptions,
  SameBoyWasmExports,
  SameBoyWasmModule,
  SbModelValue,
} from "./sameboy.d.ts";

export const SbModel = {
  CGB_E: 0,
  DMG_B: 1,
  AGB_A: 2,
} as const satisfies Record<string, SbModelValue>;

/** Public C wrapper function names exported by the SameBoy WASM module. */
export const SAMEBOY_WRAPPER_EXPORTS = [
  "sb_create",
  "sb_destroy",
  "sb_get_last_error",
  "sb_load_rom",
] as const;

export interface LoadedRomInfo {
  title: string;
  byteLength: number;
}

let cachedModulePromise: Promise<SameBoyWasmModule> | null = null;

/**
 * Loads and instantiates the compiled SameBoy WebAssembly module.
 */
export async function loadSameBoyWasm(
  options?: SameBoyModuleOptions
): Promise<SameBoyWasmModule> {
  if (!cachedModulePromise || options) {
    const loader = (async () => {
      // @ts-expect-error Emscripten ES6 artifact generated into ../dist/sameboy.js
      const mod = (await import("../dist/sameboy.js")) as {
        default: SameBoyModuleFactory;
      };
      return mod.default(options);
    })();
    if (!options) {
      cachedModulePromise = loader;
    }
    return loader;
  }
  return cachedModulePromise;
}

/**
 * Returns the wrapper's exported C functions present on the loaded WASM module.
 */
export function getExportedWrapperFunctions(module: SameBoyWasmModule): string[] {
  return SAMEBOY_WRAPPER_EXPORTS.filter(
    (name) => typeof (module as unknown as Record<string, unknown>)[`_${name}`] === "function"
  );
}

/**
 * Extracts the ASCII cartridge title (bytes 0x134..0x143) from a Game Boy ROM buffer.
 */
export function extractRomTitle(bytes: Uint8Array): string {
  if (bytes.byteLength < 0x144) {
    return "UNKNOWN";
  }
  let title = "";
  for (let i = 0x134; i < 0x144; i++) {
    const ch = bytes[i];
    if (ch === 0 || ch < 0x20 || ch >= 0x7f) {
      break;
    }
    title += String.fromCharCode(ch);
  }
  return title.trim() || "UNTITLED ROM";
}

/**
 * High-level TypeScript wrapper managing a single opaque SameBoy WASM instance.
 */
export class SameBoyEmulator {
  private readonly module: SameBoyWasmModule;
  private handle: SameBoyHandle | 0;
  private destroyed = false;

  constructor(module: SameBoyWasmModule, model: SbModelValue = SbModel.CGB_E) {
    this.module = module;
    const handle = module._sb_create(model);
    if (!handle) {
      const msg = this.readLastError() || "Failed to create SameBoy emulator instance.";
      throw new Error(msg);
    }
    this.handle = handle;
  }

  get isDestroyed(): boolean {
    return this.destroyed || this.handle === 0;
  }

  /** Returns the opaque handle (0 once destroyed). */
  getHandle(): number {
    return this.handle;
  }

  /** Reads the latest error message recorded by the C wrapper. */
  getLastError(): string {
    return this.readLastError();
  }

  /**
   * Loads ROM bytes directly from browser/local memory into the WASM emulator.
   * Never performs network I/O and always frees the temporary WASM transfer buffer.
   */
  loadRom(bytes: Uint8Array): LoadedRomInfo {
    if (this.isDestroyed) {
      throw new Error("Emulator instance has already been destroyed.");
    }
    if (!bytes || bytes.byteLength === 0) {
      this.module._sb_load_rom(this.handle as SameBoyHandle, 0, 0);
      throw new Error(this.readLastError() || "ROM file is empty.");
    }

    const ptr = this.module._malloc(bytes.byteLength);
    if (!ptr) {
      throw new Error("Failed to allocate WebAssembly memory for ROM bytes.");
    }

    try {
      this.module.HEAPU8.set(bytes, ptr);
      const rc = this.module._sb_load_rom(
        this.handle as SameBoyHandle,
        ptr,
        bytes.byteLength
      );
      if (rc !== 0) {
        throw new Error(
          this.readLastError() || `Failed to load ROM (error code ${rc}).`
        );
      }
      return {
        title: extractRomTitle(bytes),
        byteLength: bytes.byteLength,
      };
    } finally {
      this.module._free(ptr);
    }
  }

  /**
   * Safely releases all native SameBoy resources and clears the retained handle.
   * Idempotent: calling destroy() multiple times is safe.
   */
  destroy(): void {
    if (this.destroyed || this.handle === 0) {
      return;
    }
    const handleToFree = this.handle as SameBoyHandle;
    this.handle = 0;
    this.destroyed = true;
    this.module._sb_destroy(handleToFree);
  }

  private readLastError(): string {
    const ptr = this.module._sb_get_last_error();
    return ptr ? this.module.UTF8ToString(ptr) : "";
  }
}

export async function createSameBoyEmulator(
  model: SbModelValue = SbModel.CGB_E,
  options?: SameBoyModuleOptions
): Promise<SameBoyEmulator> {
  const module = await loadSameBoyWasm(options);
  return new SameBoyEmulator(module, model);
}
