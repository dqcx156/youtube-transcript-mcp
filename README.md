# youtube-transcript-mcp

A lightweight MCP (Model Context Protocol) server that fetches YouTube video transcripts using YouTube's native InnerTube API — **no API key, no third-party dependencies**.

## Features

- 🚫 Zero npm dependencies — pure Node.js with built-in `fetch`
- 🔑 No API key required
- 🌐 Auto-detects available caption languages
- 🛠️ Two tools: `get_transcript` and `list_languages`

## Tools

### `get_transcript`

Fetch the full transcript of a YouTube video.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `url` | string | ✅ | YouTube URL or 11-character video ID |
| `lang` | string | ❌ | Language code (e.g. `zh-Hant`, `en`, `ja`). Defaults to the first available track. |

**Example response:**
```
语言：zh-Hant  |  共 884 行  |  视频：cOxXsKLXbAw
────────────────────────────────────────────────────────────
大家好，我是腦總
今天我們書接上回
...
```

### `list_languages`

List all available caption language codes for a video. Use this first if you're unsure which `lang` code to pass to `get_transcript`.

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `url` | string | ✅ | YouTube URL or 11-character video ID |

**Example response:**
```
视频 cOxXsKLXbAw 可用字幕语言：
  zh-Hant      
```

## Installation

### Prerequisites

- [Node.js](https://nodejs.org/) v18+ (uses native `fetch`)

### Setup for Claude Code

1. Clone or download `server.mjs` to a local directory, e.g. `C:\Users\<you>\Scripts\youtube-mcp\`

2. Add the MCP server to `~/.claude.json`:

```json
{
  "mcpServers": {
    "youtube-transcript": {
      "command": "node",
      "args": ["/absolute/path/to/youtube-mcp/server.mjs"]
    }
  }
}
```

> **Windows users:** Use the full path to `node.exe`, e.g. `C:\\Program Files\\nodejs\\node.exe`, to avoid PowerShell execution policy issues.

3. Restart Claude Code. The tools will be available immediately.

## How It Works

This server calls YouTube's internal [InnerTube API](https://github.com/zerodytrash/YouTube-Internal-Clients) — the same endpoint used by the official YouTube mobile app — to retrieve caption track metadata. It then fetches and parses the caption XML directly.

```
POST https://www.youtube.com/youtubei/v1/player
  → captionTracks[].baseUrl  (per-language XML URL)
    → parse <p> tags → plain text
```

No authentication or API key is needed because InnerTube uses the Android client context, which YouTube treats as a trusted first-party client.

## License

MIT
