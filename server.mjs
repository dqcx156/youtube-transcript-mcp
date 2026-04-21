/**
 * YouTube Transcript MCP Server
 * 基于 YouTube InnerTube API，无第三方依赖
 * 工具：get_transcript / list_languages
 */

import { createInterface } from 'readline';

// ─── InnerTube API ────────────────────────────────────────────────────────────

function extractVideoId(input) {
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) return input;
  const m = input.match(/(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (m) return m[1];
  throw new Error(`无法识别的 YouTube URL 或视频 ID：${input}`);
}

async function fetchCaptionTracks(videoId) {
  const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38' } },
      videoId,
    }),
  });
  if (!res.ok) throw new Error(`InnerTube API 请求失败：${res.status}`);
  const data = await res.json();
  return data?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
}

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
}

async function fetchTranscriptXml(track) {
  const res = await fetch(track.baseUrl);
  if (!res.ok) throw new Error(`字幕下载失败：${res.status}`);
  return res.text();
}

function parseXml(xml) {
  const lines = [];
  for (const m of xml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)) {
    const text = decodeEntities(m[1].replace(/<[^>]+>/g, '')).trim();
    if (text) lines.push(text);
  }
  // 兼容旧格式 <text> 标签
  if (!lines.length) {
    for (const m of xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) {
      const text = decodeEntities(m[1]).trim();
      if (text) lines.push(text);
    }
  }
  return lines;
}

// ─── Tool handlers ────────────────────────────────────────────────────────────

async function toolListLanguages({ url }) {
  const videoId = extractVideoId(url);
  const tracks = await fetchCaptionTracks(videoId);
  if (!tracks.length) return '该视频没有可用字幕。';

  const list = tracks
    .map(t => `  ${t.languageCode.padEnd(12)} ${t.name?.simpleText ?? ''}`)
    .join('\n');
  return `视频 ${videoId} 可用字幕语言：\n${list}`;
}

async function toolGetTranscript({ url, lang }) {
  const videoId = extractVideoId(url);
  const tracks = await fetchCaptionTracks(videoId);

  if (!tracks.length) throw new Error('该视频没有可用字幕。');

  let track;
  if (lang) {
    track = tracks.find(t => t.languageCode === lang)
           ?? tracks.find(t => t.languageCode.startsWith(lang));
    if (!track) {
      const avail = tracks.map(t => t.languageCode).join(', ');
      throw new Error(`找不到语言 "${lang}"。可用语言：${avail}`);
    }
  } else {
    track = tracks[0];
  }

  const xml = await fetchTranscriptXml(track);
  const lines = parseXml(xml);
  if (!lines.length) throw new Error('字幕解析结果为空，XML 格式可能不支持。');

  const header = `语言：${track.languageCode}  |  共 ${lines.length} 行  |  视频：${videoId}\n${'─'.repeat(60)}\n`;
  return header + lines.join('\n');
}

// ─── MCP JSON-RPC server ──────────────────────────────────────────────────────

const TOOLS = [
  {
    name: 'get_transcript',
    description: '获取 YouTube 视频字幕全文。支持 URL 或视频 ID，可指定语言。',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'YouTube 视频链接或 11 位视频 ID' },
        lang: { type: 'string', description: '语言代码，如 zh-Hant、en、ja（不填则自动选第一个）' },
      },
      required: ['url'],
    },
  },
  {
    name: 'list_languages',
    description: '列出 YouTube 视频可用的字幕语言，用于在 get_transcript 前确认语言代码。',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'YouTube 视频链接或 11 位视频 ID' },
      },
      required: ['url'],
    },
  },
];

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

const rl = createInterface({ input: process.stdin, terminal: false });

rl.on('line', async (line) => {
  let msg;
  try { msg = JSON.parse(line.trim()); } catch { return; }

  const { id, method, params } = msg;

  if (method === 'initialize') {
    send({
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'youtube-transcript', version: '1.0.0' },
      },
    });

  } else if (method === 'notifications/initialized') {
    // 无需响应

  } else if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });

  } else if (method === 'tools/call') {
    const { name, arguments: args } = params;
    try {
      let text;
      if (name === 'get_transcript')  text = await toolGetTranscript(args);
      else if (name === 'list_languages') text = await toolListLanguages(args);
      else throw new Error(`未知工具：${name}`);

      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
    } catch (e) {
      send({
        jsonrpc: '2.0', id,
        result: { content: [{ type: 'text', text: `错误：${e.message}` }], isError: true },
      });
    }

  } else if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
  }
});
