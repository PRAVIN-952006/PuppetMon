import test from "node:test";
import assert from "node:assert/strict";
import loadSameBoy from "../dist/sameboy.js";
import { createValidTestRom } from "./test-rom.mjs";

const EXPECTED_EXPORTS = [
  "_sb_create",
  "_sb_destroy",
  "_sb_get_last_error",
  "_sb_load_rom",
];

test("exports only the C wrapper API and keeps SameBoy internals private", async () => {
  const mod = await loadSameBoy();
  const exportedWrapperFunctions = EXPECTED_EXPORTS.filter(
    (fn) => typeof mod[fn] === "function"
  );

  assert.deepEqual(exportedWrapperFunctions, EXPECTED_EXPORTS);
  assert.equal(mod._GB_alloc, undefined);
  assert.equal(mod._GB_init, undefined);
  assert.equal(mod._GB_load_rom_from_buffer, undefined);
  assert.equal(mod._GB_free, undefined);
  assert.equal(mod._GB_dealloc, undefined);
});

test("creates and destroys an emulator instance cleanly without crashing", async () => {
  const mod = await loadSameBoy();
  const handle = mod._sb_create(0);
  assert.ok(handle > 0, "Expected non-zero opaque handle");
  assert.equal(mod.UTF8ToString(mod._sb_get_last_error()), "");

  mod._sb_destroy(handle);
  // Destroying NULL/0 handle must be a safe no-op
  mod._sb_destroy(0);
});

test("loads a valid Game Boy test ROM from WASM memory", async () => {
  const mod = await loadSameBoy();
  const handle = mod._sb_create(0);
  assert.ok(handle > 0);

  const rom = createValidTestRom("PUPPETMON TEST");
  const ptr = mod._malloc(rom.byteLength);
  assert.ok(ptr > 0);
  try {
    mod.HEAPU8.set(rom, ptr);
    const rc = mod._sb_load_rom(handle, ptr, rom.byteLength);
    assert.equal(rc, 0, `Expected rc=0, got error: ${mod.UTF8ToString(mod._sb_get_last_error())}`);
    assert.equal(mod.UTF8ToString(mod._sb_get_last_error()), "");
  } finally {
    mod._free(ptr);
    mod._sb_destroy(handle);
  }
});

test("rejects empty, truncated, invalid-checksum, and null-instance ROM loads with clear errors", async () => {
  const mod = await loadSameBoy();
  const handle = mod._sb_create(0);
  assert.ok(handle > 0);

  try {
    // Empty ROM
    assert.notEqual(mod._sb_load_rom(handle, 0, 0), 0);
    assert.match(mod.UTF8ToString(mod._sb_get_last_error()), /empty/i);

    // Too small (< 0x150 bytes)
    const small = new Uint8Array(64);
    const smallPtr = mod._malloc(small.byteLength);
    try {
      mod.HEAPU8.set(small, smallPtr);
      assert.notEqual(mod._sb_load_rom(handle, smallPtr, small.byteLength), 0);
      assert.match(mod.UTF8ToString(mod._sb_get_last_error()), /too small/i);
    } finally {
      mod._free(smallPtr);
    }

    // Corrupt header checksum
    const corrupt = createValidTestRom("CORRUPT ROM");
    corrupt[0x14d] = (corrupt[0x14d] ^ 0xff) & 0xff;
    const corruptPtr = mod._malloc(corrupt.byteLength);
    try {
      mod.HEAPU8.set(corrupt, corruptPtr);
      assert.notEqual(mod._sb_load_rom(handle, corruptPtr, corrupt.byteLength), 0);
      assert.match(mod.UTF8ToString(mod._sb_get_last_error()), /checksum/i);
    } finally {
      mod._free(corruptPtr);
    }

    // Null instance
    assert.notEqual(mod._sb_load_rom(0, 0, 0), 0);
    assert.match(mod.UTF8ToString(mod._sb_get_last_error()), /not initialized/i);
  } finally {
    mod._sb_destroy(handle);
  }
});
