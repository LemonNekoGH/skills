import type {
  DroppedFileTransfer,
  FileEntry,
  FileLocation,
  FilesApi,
  FileTarget,
  FileTransfer,
  FileTransferRequest,
} from "@deskfleet-repo/packages/client/src/files.ts"
import { SHOWCASE_VIRTUAL_FILES, type ShowcaseVirtualFile } from "../fixtures/files.ts"

function normalizeShowcasePath(baseDir: string, relativePath: string): string {
  const combined = relativePath.startsWith("/") ? relativePath : `${baseDir}/${relativePath}`
  const parts: string[] = []
  for (const part of combined.split("/")) {
    if (!part || part === ".") continue
    if (part === "..") parts.pop()
    else parts.push(part)
  }
  return `/${parts.join("/")}`
}

function resolveShowcaseVirtualFile(uri: string, basePath?: string): ShowcaseVirtualFile | undefined {
  const withoutHash = uri.split("#", 1)[0] ?? ""
  const withoutLine = withoutHash.replace(/:[1-9]\d*(?::[1-9]\d*)?$/u, "")
  const rawPath = withoutLine.startsWith("file://")
    ? decodeURIComponent(withoutLine.slice("file://".length))
    : decodeURIComponent(withoutLine)
  const baseDir = basePath ? basePath.replace(/\/[^/]*$/u, "") || "/" : "/workspace/deskfleet"
  return SHOWCASE_VIRTUAL_FILES[normalizeShowcasePath(baseDir, rawPath)]
}

function parentOf(path: string): string | null {
  const idx = path.lastIndexOf("/")
  return idx <= 0 ? (path === "/" ? null : "/") : path.slice(0, idx)
}

export function createShowcaseFilesApi(): FilesApi {
  const localDirs = new Map<string, FileEntry[]>([
    ["/Users/ada/Projects/deskfleet", [
      { name: "README.md", path: "/Users/ada/Projects/deskfleet/README.md", kind: "file", size: 4096, modifiedAt: Date.now() },
      { name: "ScreenRecording_11-11.mp4", path: "/Users/ada/Projects/deskfleet/ScreenRecording_11-11.mp4", kind: "file", size: 69_206_016, modifiedAt: Date.now() },
    ]],
  ])
  const remoteDirs = new Map<string, FileEntry[]>([
    ["/srv/runner", [
      { name: "logs", path: "/srv/runner/logs", kind: "directory", size: 0, modifiedAt: Date.now() },
    ]],
    ["/srv/runner/logs", []],
  ])
  const droppedSizes = new Map<string, { size: number; kind: "file" | "directory" }>()
  const transferQueue: FileTransfer[] = []
  const transferListeners = new Set<(transfers: FileTransfer[]) => void>()

  const emitTransfers = () => {
    const snapshot = structuredClone(transferQueue)
    for (const listener of transferListeners) listener(snapshot)
  }

  const enqueueTransfer = async (request: FileTransferRequest): Promise<string> => {
    const name = request.source.path.split(/[\\/]/u).filter(Boolean).at(-1) ?? request.source.path
    const dropped = droppedSizes.get(request.source.path)
    const kind = request.kind ?? dropped?.kind ?? "file"
    const totalBytes = dropped?.size ?? 16_384
    const id = `transfer-showcase-${transferQueue.length + 1}`
    const task: FileTransfer = {
      id,
      name,
      kind,
      source: structuredClone(request.source),
      destination: structuredClone(request.destination),
      state: "transferring",
      transferredBytes: Math.round(totalBytes * 0.45),
      totalBytes,
      bytesPerSecond: Math.max(4096, Math.round(totalBytes * 2)),
    }
    transferQueue.push(task)
    emitTransfers()
    setTimeout(() => {
      if (task.state !== "transferring") return
      task.transferredBytes = totalBytes
      task.bytesPerSecond = 0
      task.state = "completed"
      const dirs = request.destination.target.kind === "local" ? localDirs : remoteDirs
      const destDir = request.destination.path.replace(/\/+$/u, "") || "/"
      const targetEntries = dirs.get(destDir) ?? []
      dirs.set(destDir, targetEntries)
      const itemPath = `${destDir}/${name}`
      if (!targetEntries.some(entry => entry.name === name)) {
        targetEntries.push({
          name,
          path: itemPath,
          kind,
          size: kind === "file" ? totalBytes : 0,
          modifiedAt: Date.now(),
        })
        targetEntries.sort((a, b) => Number(b.kind === "directory") - Number(a.kind === "directory") || a.name.localeCompare(b.name))
      }
      if (kind === "directory" && !dirs.has(itemPath)) dirs.set(itemPath, [])
      emitTransfers()
    }, 280)
    return id
  }

  return {
    list: async (target: FileTarget, path?: string) => {
      if (target.kind === "local") {
        const resolved = path ?? "/Users/ada/Projects/deskfleet"
        return {
          path: resolved,
          parentPath: parentOf(resolved),
          homePath: "/Users/ada/Projects/deskfleet",
          roots: [{ name: "/", path: "/" }],
          entries: structuredClone(localDirs.get(resolved) ?? []),
          grantId: "showcase-local-grant",
        }
      }
      const resolved = path ?? "/srv/runner"
      return {
        path: resolved,
        parentPath: parentOf(resolved),
        homePath: "/srv/runner",
        roots: [{ name: "/", path: "/" }],
        entries: structuredClone(remoteDirs.get(resolved) ?? []),
      }
    },
    chooseLocalDirectory: async () => null,
    enqueue: enqueueTransfer,
    enqueueDropped: async (dataTransfer: DroppedFileTransfer, destination: FileLocation) => {
      const ids: string[] = []
      for (const file of Array.from(dataTransfer.files)) {
        const path = `/Users/ada/Drops/${file.name}`
        droppedSizes.set(path, { size: file.size || 4096, kind: file.size === 0 ? "directory" : "file" })
        ids.push(await enqueueTransfer({ source: { target: { kind: "local" }, path }, destination }))
      }
      return ids
    },
    transfers: async () => structuredClone(transferQueue),
    cancel: async id => {
      const task = transferQueue.find(item => item.id === id)
      if (task && task.state !== "completed") {
        task.state = "cancelled"
        task.bytesPerSecond = 0
        emitTransfers()
      }
    },
    retry: async id => {
      const task = transferQueue.find(item => item.id === id)
      if (task) {
        task.state = "completed"
        task.transferredBytes = task.totalBytes ?? 0
        emitTransfers()
      }
    },
    onChanged: listener => {
      transferListeners.add(listener)
      return () => { transferListeners.delete(listener) }
    },
    resolveResource: async request => {
      const resolved = resolveShowcaseVirtualFile(request.uri, request.basePath)
      if (resolved) {
        const data = new TextEncoder().encode(resolved.content)
        return {
          path: resolved.path,
          name: resolved.name,
          kind: "file",
          size: data.byteLength,
          modifiedAt: Date.now(),
        }
      }
      return {
        path: "/workspace/deskfleet/ScreenRecording_11-11.mp4",
        name: "ScreenRecording_11-11.mp4",
        kind: "file",
        size: 69_206_016,
        modifiedAt: Date.now(),
      }
    },
    readResource: async request => {
      const resolved = resolveShowcaseVirtualFile(request.uri, request.basePath)
      if (resolved) {
        return {
          name: resolved.name,
          mimeType: resolved.mimeType,
          data: new TextEncoder().encode(resolved.content),
        }
      }
      throw new Error(`Showcase resource not found: ${request.uri}`)
    },
    saveResource: async () => null,
    uploadAttachment: async (request, options) => {
      const totalBytes = request.data.byteLength || 69_206_016
      const steps = [0, 0.18, 0.42, 0.68, 0.88, 1]
      for (const ratio of steps) {
        if (options?.signal?.aborted) {
          throw new DOMException("Attachment upload cancelled", "AbortError")
        }
        options?.onProgress?.({
          transferredBytes: Math.round(totalBytes * ratio),
          totalBytes,
        })
        if (ratio < 1) {
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(resolve, 380)
            options?.signal?.addEventListener("abort", () => {
              clearTimeout(timer)
              reject(new DOMException("Attachment upload cancelled", "AbortError"))
            }, { once: true })
          })
        }
      }
      const scope = request.sessionId ?? `.drafts/${request.draftId ?? "draft"}`
      const path = `/workspace/deskfleet/session-attachments/${scope}/${request.name}`
      return {
        path,
        uri: `file://${path}`,
        name: request.name,
        size: request.data.byteLength,
      }
    },
  }
}
