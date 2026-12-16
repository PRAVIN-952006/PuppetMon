import { useCallback, useEffect, useRef, useState } from "react";
import {
  createSameBoyEmulator,
  SAMEBOY_WRAPPER_EXPORTS,
  SameBoyEmulator,
  SbModel,
  type LoadedRomInfo,
} from "@puppet-mon/sameboy-wasm";

const ALLOWED_EXTENSIONS = [".gb", ".gbc"];

function isAllowedRomFilename(name: string): boolean {
  const lower = name.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function App() {
  const emulatorRef = useRef<SameBoyEmulator | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [instanceStatus, setInstanceStatus] = useState<
    "idle" | "creating" | "active" | "destroyed"
  >("idle");
  const [loadedRom, setLoadedRom] = useState<
    (LoadedRomInfo & { fileName: string }) | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleDestroy = useCallback(() => {
    const current = emulatorRef.current;
    if (current) {
      current.destroy();
      emulatorRef.current = null;
    }
    setLoadedRom(null);
    setErrorMessage(null);
    setInstanceStatus("destroyed");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const ensureEmulator = useCallback(async (): Promise<SameBoyEmulator> => {
    if (emulatorRef.current && !emulatorRef.current.isDestroyed) {
      return emulatorRef.current;
    }
    setInstanceStatus("creating");
    const instance = await createSameBoyEmulator(SbModel.CGB_E);
    emulatorRef.current = instance;
    setInstanceStatus("active");
    return instance;
  }, []);

  const handleCreate = useCallback(async () => {
    setErrorMessage(null);
    try {
      await ensureEmulator();
    } catch (err) {
      setInstanceStatus("idle");
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to initialize emulator."
      );
    }
  }, [ensureEmulator]);

  const handleFileSelected = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }

      setErrorMessage(null);

      if (!isAllowedRomFilename(file.name)) {
        setLoadedRom(null);
        setErrorMessage(
          `Unsupported file "${file.name}". Please select a Game Boy (.gb or .gbc) ROM.`
        );
        return;
      }

      if (file.size === 0) {
        setLoadedRom(null);
        setErrorMessage(
          `Selected file "${file.name}" is empty (0 bytes) and cannot be loaded.`
        );
        return;
      }

      try {
        const emulator = await ensureEmulator();
        // Read bytes strictly in local browser memory — never uploaded to any server.
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const info = emulator.loadRom(bytes);
        setLoadedRom({ ...info, fileName: file.name });
      } catch (err) {
        setLoadedRom(null);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Failed to load the selected ROM file."
        );
      }
    },
    [ensureEmulator]
  );

  // Release native WASM emulator resources automatically on unmount.
  useEffect(() => {
    return () => {
      if (emulatorRef.current) {
        emulatorRef.current.destroy();
        emulatorRef.current = null;
      }
    };
  }, []);

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#0b1020",
        color: "#e6edf7",
        fontFamily: "system-ui, -apple-system, sans-serif",
        padding: "2rem",
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
      }}
    >
      <section
        style={{
          width: "100%",
          maxWidth: "640px",
          background: "#131b31",
          border: "1px solid #263456",
          borderRadius: "16px",
          padding: "1.75rem",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.35)",
        }}
      >
        <header style={{ marginBottom: "1.5rem" }}>
          <h1 style={{ margin: "0 0 0.35rem", fontSize: "1.5rem" }}>
            PuppetMon — Local SameBoy Loader
          </h1>
          <p style={{ margin: 0, color: "#9eb0d0", fontSize: "0.95rem" }}>
            ROM files are read directly in your browser and passed to SameBoy
            WebAssembly in memory. Zero ROM bytes are ever uploaded.
          </p>
        </header>

        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            alignItems: "center",
            flexWrap: "wrap",
            marginBottom: "1.25rem",
          }}
        >
          <button
            type="button"
            data-testid="create-emulator-btn"
            onClick={handleCreate}
            disabled={instanceStatus === "creating" || instanceStatus === "active"}
            style={{
              padding: "0.6rem 1.1rem",
              borderRadius: "10px",
              border: "none",
              background:
                instanceStatus === "active" ? "#2d3b5e" : "#3b82f6",
              color: "#ffffff",
              fontWeight: 600,
              cursor:
                instanceStatus === "active" ? "not-allowed" : "pointer",
            }}
          >
            Create Emulator
          </button>

          <button
            type="button"
            data-testid="destroy-emulator-btn"
            onClick={handleDestroy}
            disabled={instanceStatus !== "active"}
            style={{
              padding: "0.6rem 1.1rem",
              borderRadius: "10px",
              border: "1px solid #4b5e87",
              background: "transparent",
              color: instanceStatus === "active" ? "#f87171" : "#64748b",
              fontWeight: 600,
              cursor:
                instanceStatus === "active" ? "pointer" : "not-allowed",
            }}
          >
            Destroy Emulator
          </button>

          <span
            data-testid="instance-status"
            style={{
              marginLeft: "auto",
              padding: "0.3rem 0.75rem",
              borderRadius: "999px",
              fontSize: "0.85rem",
              fontWeight: 600,
              background:
                instanceStatus === "active"
                  ? "rgba(34, 197, 94, 0.16)"
                  : "rgba(148, 163, 184, 0.15)",
              color:
                instanceStatus === "active" ? "#4ade80" : "#cbd5e1",
            }}
          >
            Status: {instanceStatus}
          </span>
        </div>

        <div
          style={{
            border: "1px dashed #3a4f7c",
            borderRadius: "12px",
            padding: "1.25rem",
            background: "#0f172a",
            marginBottom: "1rem",
          }}
        >
          <label
            htmlFor="rom-file-input"
            style={{
              display: "block",
              fontWeight: 600,
              marginBottom: "0.5rem",
            }}
          >
            Select a local Game Boy ROM (.gb / .gbc)
          </label>
          <input
            ref={fileInputRef}
            id="rom-file-input"
            data-testid="rom-file-input"
            type="file"
            accept=".gb,.gbc"
            onChange={handleFileSelected}
            style={{ color: "#cbd5e1", width: "100%" }}
          />
        </div>

        {errorMessage && (
          <div
            role="alert"
            data-testid="rom-error"
            style={{
              padding: "0.85rem 1rem",
              borderRadius: "10px",
              background: "rgba(239, 68, 68, 0.15)",
              border: "1px solid rgba(248, 113, 113, 0.45)",
              color: "#fecaca",
              marginBottom: "1rem",
              fontSize: "0.92rem",
            }}
          >
            {errorMessage}
          </div>
        )}

        {loadedRom && (
          <div
            data-testid="rom-loaded-info"
            style={{
              padding: "0.9rem 1rem",
              borderRadius: "10px",
              background: "rgba(34, 197, 94, 0.12)",
              border: "1px solid rgba(74, 222, 128, 0.4)",
              color: "#dcfce7",
              marginBottom: "1rem",
              fontSize: "0.92rem",
            }}
          >
            <div>
              <strong>ROM Loaded Locally:</strong> {loadedRom.title}
            </div>
            <div style={{ color: "#bbf7d0", marginTop: "0.25rem" }}>
              File: {loadedRom.fileName} ({loadedRom.byteLength.toLocaleString()}{" "}
              bytes) — kept in browser memory only
            </div>
          </div>
        )}

        <footer
          style={{
            marginTop: "1rem",
            paddingTop: "0.9rem",
            borderTop: "1px solid #23304f",
            fontSize: "0.82rem",
            color: "#8ea0c2",
          }}
        >
          Wrapper exports: {SAMEBOY_WRAPPER_EXPORTS.join(", ")}
        </footer>
      </section>
    </main>
  );
}
