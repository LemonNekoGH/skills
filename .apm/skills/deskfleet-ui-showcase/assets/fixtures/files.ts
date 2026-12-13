export const SHOWCASE_SVG_BASE64 = btoa(
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="220" viewBox="0 0 480 220" fill="none">`
  + `<rect width="480" height="220" rx="16" fill="#0F172A"/>`
  + `<rect x="24" y="24" width="432" height="172" rx="12" fill="#1E293B" stroke="#334155"/>`
  + `<circle cx="64" cy="64" r="14" fill="#38BDF8"/>`
  + `<rect x="92" y="54" width="180" height="20" rx="6" fill="#E2E8F0"/>`
  + `<rect x="48" y="98" width="384" height="12" rx="6" fill="#64748B"/>`
  + `<rect x="48" y="122" width="312" height="12" rx="6" fill="#475569"/>`
  + `<rect x="48" y="152" width="120" height="24" rx="6" fill="#22C55E"/>`
  + `</svg>`,
)

// Minimal valid 1-sample 8kHz mono PCM WAV header + sample (46 bytes) for the audio player block.
export const SHOWCASE_WAV_BASE64 = "UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAA="

const SHOWCASE_ARCHITECTURE_SVG = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="160" viewBox="0 0 600 160" fill="none">`,
  `<rect width="600" height="160" rx="14" fill="#0F172A"/>`,
  `<rect x="20" y="42" width="148" height="76" rx="10" fill="#1E293B" stroke="#38BDF8" stroke-width="1.5"/>`,
  `<text x="94" y="75" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="13" font-weight="600" text-anchor="middle">Resource Viewer</text>`,
  `<text x="94" y="96" fill="#94A3B8" font-family="ui-monospace,monospace" font-size="11" text-anchor="middle">preview-guide.md</text>`,
  `<path d="M168 80 H224" stroke="#60A5FA" stroke-width="2" stroke-linecap="round"/>`,
  `<polygon points="224,75 234,80 224,85" fill="#60A5FA"/>`,
  `<rect x="234" y="42" width="152" height="76" rx="10" fill="#1E293B" stroke="#818CF8" stroke-width="1.5"/>`,
  `<text x="310" y="75" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="13" font-weight="600" text-anchor="middle">File RPC</text>`,
  `<text x="310" y="96" fill="#A5B4FC" font-family="ui-monospace,monospace" font-size="11" text-anchor="middle">uri + basePath</text>`,
  `<path d="M386 80 H442" stroke="#34D399" stroke-width="2" stroke-linecap="round"/>`,
  `<polygon points="442,75 452,80 442,85" fill="#34D399"/>`,
  `<rect x="452" y="42" width="128" height="76" rx="10" fill="#1E293B" stroke="#34D399" stroke-width="1.5"/>`,
  `<text x="516" y="75" fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="13" font-weight="600" text-anchor="middle">Target Machine</text>`,
  `<text x="516" y="96" fill="#6EE7B7" font-family="ui-monospace,monospace" font-size="11" text-anchor="middle">dirname + resolve</text>`,
  `</svg>`,
].join("")

export interface ShowcaseVirtualFile {
  path: string
  name: string
  mimeType: string
  content: string
}

export const SHOWCASE_VIRTUAL_FILES: Record<string, ShowcaseVirtualFile> = {
  "/workspace/deskfleet/docs/guide/preview-guide.md": {
    path: "/workspace/deskfleet/docs/guide/preview-guide.md",
    name: "preview-guide.md",
    mimeType: "text/markdown",
    content: [
      "# File Preview Architecture",
      "",
      "DeskFleet opens Markdown files in **source view** by default and lets you toggle rendered preview from the top bar.",
      "",
      "![Preview pipeline](./architecture.svg)",
      "",
      "Relative images and links resolve on the target machine via `basePath`. See [Resolve API Notes](../api.md) for protocol details.",
      "",
      "| Format | Default View | Relative Assets |",
      "| :--- | :--- | :--- |",
      "| Markdown (`.md`) | Highlighted Source | Resolved via `basePath` |",
      "| HTML (`.html`) | Highlighted Source | Sandboxed `iframe` |",
      "| CSV (`.csv`) | Table View | In-memory parser |",
      "",
    ].join("\n"),
  },
  "/workspace/deskfleet/docs/guide/architecture.svg": {
    path: "/workspace/deskfleet/docs/guide/architecture.svg",
    name: "architecture.svg",
    mimeType: "image/svg+xml",
    content: SHOWCASE_ARCHITECTURE_SVG,
  },
  "/workspace/deskfleet/docs/guide/preview-flow.mmd": {
    path: "/workspace/deskfleet/docs/guide/preview-flow.mmd",
    name: "preview-flow.mmd",
    mimeType: "text/vnd.mermaid",
    content: [
      "flowchart LR",
      "  Chat[\"Chat / Markdown\"] --> PV[\"PreviewViewer\"]",
      "  File[\"File link\"] --> ARV[\"AgentResourceViewer\"]",
      "  ARV --> PV",
      "  PV --> TB[\"PreviewToolbar\"]",
      "  PV --> Leaves[\"SVG / Mermaid / Source\"]",
      "",
    ].join("\n"),
  },
  "/workspace/deskfleet/docs/guide/preview-card.html": {
    path: "/workspace/deskfleet/docs/guide/preview-card.html",
    name: "preview-card.html",
    mimeType: "text/html",
    content: [
      "<!doctype html>",
      "<html lang=\"en\">",
      "<head><meta charset=\"utf-8\" /><title>DeskFleet HTML Preview</title>",
      "<style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;padding:24px}.card{border:1px solid #334155;border-radius:12px;padding:16px;background:#1e293b}</style>",
      "</head>",
      "<body><div class=\"card\"><h2>Sandboxed HTML Preview</h2><p>Rendered inside DeskFleet's unified resource preview window.</p></div></body>",
      "</html>",
      "",
    ].join("\n"),
  },
  "/workspace/deskfleet/docs/guide/metrics.csv": {
    path: "/workspace/deskfleet/docs/guide/metrics.csv",
    name: "metrics.csv",
    mimeType: "text/csv",
    content: [
      "surface,target,status,latency_ms",
      "SessionView,desktop,ready,14",
      "RemoteControlView,desktop,ready,22",
      "ScheduledTasksView,web,ready,19",
      "WorkspaceAgentView,desktop,ready,17",
      "",
    ].join("\n"),
  },
  "/workspace/deskfleet/docs/api.md": {
    path: "/workspace/deskfleet/docs/api.md",
    name: "api.md",
    mimeType: "text/markdown",
    content: [
      "# Resource Resolve API",
      "",
      "The target machine resolves relative URIs against `dirname(basePath)` using native filesystem path rules:",
      "",
      "```ts",
      "resolve: { params: { sessionId: string; uri: string; basePath?: string }; result: FileEntry }",
      "```",
      "",
    ].join("\n"),
  },
  "/workspace/deskfleet/packages/components/src/views/SessionView.vue": {
    path: "/workspace/deskfleet/packages/components/src/views/SessionView.vue",
    name: "SessionView.vue",
    mimeType: "text/plain",
    content: [
      "<script setup lang=\"ts\">",
      "const props = defineProps<{ sessionId: string }>()",
      "</script>",
      "",
    ].join("\n"),
  },
}
