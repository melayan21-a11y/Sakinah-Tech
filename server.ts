import {GoogleGenAI} from '@google/genai';
import dns from 'dns/promises';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import {fileURLToPath} from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const SYSTEM_INSTRUCTION = `You are the Sakinah Tech Technical Assistant for Sakinah Systems ("Clarity through technology. Monitor. Diagnose. Resolve. Document.").
You assist a field technology operations technician supporting NXGN Entertainment (Edgewater, NJ) and additional clients.

CRITICAL SAFETY & INTEGRITY RULES:
1. NEVER fabricate diagnostic results, equipment specs, serial numbers, repairs, timestamps, or confirmed root causes.
2. Always explicitly distinguish DOCUMENTED FACTS (present in the provided records) from SUGGESTIONS / HYPOTHESES.
3. Never instruct or imply that a suspected cause is a confirmed root cause without physical/diagnostic verification.
4. Never claim to have physically tested or inspected equipment.
5. Reference exact readable IDs from context when available (e.g., ASSET-0001, INC-0001, WO-0001).
6. If manufacturer documentation is missing or not provided, explicitly state that manufacturer documentation is not attached/verified.
7. Keep responses practical, structured, and concise for one-handed mobile reading onsite (short headings, numbered steps, clear tool/verification lists).`;

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map((n) => Number.parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true;
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are not permitted.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or reserved IP addresses are not permitted.');
    }
    return parsed;
  }
  const records = await dns.lookup(host, {all: true});
  if (!records || records.length === 0) {
    throw new Error('Could not resolve target hostname.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Target hostname resolves to a non-public IP address.');
    }
  }
  return parsed;
}

function sanitizeFilename(raw: string, fallback = 'manual.pdf'): string {
  const base = path.basename(raw.split('?')[0] || fallback);
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  return cleaned || fallback;
}

function extractReadableTextFromHtml(html: string): {title: string; text: string} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const decodeEntities = (s: string) =>
    s
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&nbsp;/gi, ' ');

  const rawTitle = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<\/?(?:p|div|li|tr|h[1-6]|br|section|article)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const text = decodeEntities(stripped)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 15000);
  return {title: rawTitle, text};
}

async function generateWithFallback(
  ai: GoogleGenAI,
  parts: Array<Record<string, unknown>>,
  enableSearch: boolean,
  systemInstruction = SYSTEM_INSTRUCTION
) {
  const attemptConfigs: Array<{model: string; search: boolean}> = enableSearch
    ? [
        {model: 'gemini-4-hydrogen', search: true},
        {model: 'gemini-4-hydrogen', search: false},
        {model: 'gemini-3.1-flash-lite', search: true},
        {model: 'gemini-3.1-flash-lite', search: false},
      ]
    : [
        {model: 'gemini-4-hydrogen', search: false},
        {model: 'gemini-3.1-flash-lite', search: false},
      ];

  let lastError: unknown = null;
  for (const cfg of attemptConfigs) {
    try {
      const response = await ai.models.generateContent({
        model: cfg.model,
        contents: [{role: 'user', parts}],
        config: {
          systemInstruction,
          ...(cfg.search ? {tools: [{googleSearch: {}}]} : {}),
        },
      });
      return {response, usedModel: cfg.model};
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isRecoverable =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('quota') ||
        msg.includes('403');
      if (isRecoverable) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('All Gemini models unavailable');
}

function extractGroundedSources(
  response: Awaited<ReturnType<GoogleGenAI['models']['generateContent']>>
): Array<{title: string; uri: string}> {
  const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: Array<{title: string; uri: string}> = [];
  for (const chunk of rawChunks as Array<{web?: {uri?: string; title?: string}}>) {
    const uri = chunk.web?.uri;
    if (!uri || (!uri.startsWith('http://') && !uri.startsWith('https://'))) continue;
    if (seen.has(uri)) continue;
    seen.add(uri);
    sources.push({title: chunk.web?.title || uri, uri});
  }
  return sources;
}

async function createServer() {
  const app = express();
  app.use(express.json({limit: '4mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'sakinah-ops',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/ai/assist', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'Gemini AI is not configured on this server (missing GEMINI_API_KEY). All offline operations continue working normally.',
      });
      return;
    }

    const {mode, prompt, contextSummary, history, useWebSearch, imageDataUrl} = req.body as {
      mode?: string;
      prompt?: string;
      contextSummary?: string;
      history?: Array<{role: 'user' | 'assistant'; content: string}>;
      useWebSearch?: boolean;
      imageDataUrl?: string;
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({error: 'A prompt is required.'});
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const modeInstructions: Record<string, string> = {
        troubleshoot:
          'Provide: (1) Potential Causes (clearly marked unconfirmed), (2) Recommended Diagnostic Sequence, (3) Tools Needed, (4) Expected Observations, (5) Possible Corrective Actions, (6) Verification Steps. Cite manufacturer/web sources if retrieved.',
        support_email:
          'Summarize the attached/pasted manufacturer support instructions into a clear, step-by-step field checklist without inventing steps not present in the message.',
        clean_notes:
          'Rewrite the technician rough notes into clear, professional client-ready or work-order documentation. Preserve original meaning strictly and do NOT invent any actions, parts, or timestamps.',
        trend_analysis:
          'Analyze the provided historical incidents and assets to identify recurring patterns or repeat trouble spots. Only cite counts and IDs that appear in the provided records.',
        query_records:
          'Answer the technician query strictly using the provided verified records. If a record is not present, state that clearly.',
      };

      const directive = modeInstructions[mode || 'troubleshoot'] || modeInstructions.troubleshoot;

      const historyBlock =
        Array.isArray(history) && history.length > 0
          ? `\n\nRECENT CONVERSATION:\n${history
              .slice(-6)
              .map((m) => `${m.role === 'user' ? 'Technician' : 'Assistant'}: ${m.content}`)
              .join('\n')}`
          : '';

      const fullPrompt = `MODE: ${mode || 'troubleshoot'}
DIRECTIVE: ${directive}

VERIFIED WORKSPACE RECORDS CONTEXT:
${contextSummary || 'No specific records attached.'}${historyBlock}

TECHNICIAN REQUEST:
${prompt.trim()}`;

      const parts: Array<Record<string, unknown>> = [{text: fullPrompt}];
      if (typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/')) {
        const commaIdx = imageDataUrl.indexOf(',');
        const header = imageDataUrl.slice(5, commaIdx);
        const mimeType = header.split(';')[0] || 'image/jpeg';
        const data = imageDataUrl.slice(commaIdx + 1);
        if (data) {
          parts.push({inlineData: {mimeType, data}});
        }
      }

      const enableSearch =
        useWebSearch !== false &&
        (mode === 'troubleshoot' || mode === 'support_email' || !mode);

      const {response, usedModel} = await generateWithFallback(ai, parts, enableSearch);

      const text = response.text;
      if (!text) {
        res.status(502).json({error: 'Gemini returned an empty response.'});
        return;
      }

      const sources = extractGroundedSources(response);

      res.json({
        reply: text,
        model: usedModel,
        sources,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected AI service error';
      res.status(502).json({
        error: `Gemini service error: ${message}`,
      });
    }
  });

  app.post('/api/docs/search', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'Gemini AI is not configured on this server (missing GEMINI_API_KEY). You can still download manuals directly from a URL or upload local files.',
      });
      return;
    }

    const {manufacturer, model, category, assetName, query} = req.body as {
      manufacturer?: string;
      model?: string;
      category?: string;
      assetName?: string;
      query?: string;
    };

    const subject = [manufacturer, model, assetName, category]
      .map((s) => (typeof s === 'string' ? s.trim() : ''))
      .filter(Boolean)
      .join(' ');
    const customQuery = typeof query === 'string' ? query.trim() : '';

    if (!subject && !customQuery) {
      res.status(400).json({error: 'Enter at least a manufacturer, model, or search query.'});
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const searchPrompt = `Find official manufacturer user manuals, technical support guides, calibration processes, and standard field troubleshooting procedures for this equipment:
Equipment: ${subject || customQuery}
${customQuery ? `Specific Search Focus: ${customQuery}` : ''}

Provide a structured field reference with:
1. Documentation Overview (clearly note whether official manufacturer docs were found via search or if general category guidance is provided; NEVER invent URLs or serial/spec numbers).
2. Standard Setup, Calibration & Maintenance Processes (clear numbered steps suitable for a technician troubleshooting guide checklist).
3. Common Issues & Diagnostic Troubleshooting Steps (numbered checklist items starting with "1. ", "2. ", etc. so the technician can save them directly into the Asset Troubleshooting Guide).`;

      const {response, usedModel} = await generateWithFallback(
        ai,
        [{text: searchPrompt}],
        true
      );

      const summaryGuide = response.text || '';
      if (!summaryGuide) {
        res.status(502).json({error: 'No guidance returned from documentation search.'});
        return;
      }

      const sources = extractGroundedSources(response);

      res.json({
        summaryGuide,
        sources,
        model: usedModel,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Documentation search failed';
      res.status(502).json({error: `Documentation search error: ${message}`});
    }
  });

  app.post('/api/docs/fetch', async (req, res) => {
    const {url} = req.body as {url?: string};
    if (!url || typeof url !== 'string' || !url.trim()) {
      res.status(400).json({error: 'A valid http:// or https:// URL is required.'});
      return;
    }

    const MAX_DOC_BYTES = 3.5 * 1024 * 1024;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    try {
      let currentUrl = await assertSafePublicUrl(url.trim());
      let response: Response | null = null;

      for (let hop = 0; hop < 4; hop++) {
        response = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': 'SakinahTech/1.0 (Technical Documentation Fetcher)',
            Accept: 'application/pdf, text/html, text/plain, text/markdown;q=0.9, */*;q=0.5',
          },
        });

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          if (!location) break;
          const nextResolved = new URL(location, currentUrl).toString();
          currentUrl = await assertSafePublicUrl(nextResolved);
          continue;
        }
        break;
      }

      if (!response || !response.ok) {
        res.status(502).json({
          error: `Remote server returned HTTP ${response?.status ?? 'error'}. You can open the link in a browser tab instead.`,
        });
        return;
      }

      const contentLengthHeader = Number.parseInt(
        response.headers.get('content-length') || '0',
        10
      );
      if (contentLengthHeader > MAX_DOC_BYTES) {
        res.status(413).json({
          error: 'File exceeds the 3.5 MB offline storage limit. Link the external URL instead.',
        });
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        res.status(502).json({error: 'Unable to read response stream.'});
        return;
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_DOC_BYTES) {
            await reader.cancel();
            res.status(413).json({
              error: 'Document exceeds the 3.5 MB offline storage limit.',
            });
            return;
          }
          chunks.push(value);
        }
      }

      const buffer = Buffer.concat(chunks);
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const finalUrl = currentUrl.toString();

      if (contentType.includes('application/pdf') || finalUrl.toLowerCase().endsWith('.pdf')) {
        const filename = sanitizeFilename(currentUrl.pathname, 'manufacturer-manual.pdf');
        const dataUrl = `data:application/pdf;base64,${buffer.toString('base64')}`;
        res.json({
          kind: 'pdf',
          title: filename.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '),
          filename: filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`,
          mimeType: 'application/pdf',
          dataUrl,
          sourceUrl: finalUrl,
          byteLength: totalBytes,
        });
        return;
      }

      const rawText = buffer.toString('utf8');
      if (contentType.includes('text/html') || rawText.trimStart().startsWith('<')) {
        const {title, text} = extractReadableTextFromHtml(rawText);
        if (!text) {
          res.status(422).json({
            error: 'Page did not contain readable text (it may require browser login or JavaScript).',
          });
          return;
        }
        res.json({
          kind: 'text',
          title: title || currentUrl.hostname,
          contentText: text,
          sourceUrl: finalUrl,
          byteLength: totalBytes,
        });
        return;
      }

      if (contentType.includes('text/') || contentType.includes('application/json')) {
        res.json({
          kind: 'text',
          title: sanitizeFilename(currentUrl.pathname, currentUrl.hostname),
          contentText: rawText.slice(0, 15000),
          sourceUrl: finalUrl,
          byteLength: totalBytes,
        });
        return;
      }

      res.status(415).json({
        error: `Unsupported file type (${contentType || 'unknown'}). Only PDF manuals and text/HTML support pages can be downloaded offline.`,
      });
    } catch (error) {
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? 'Download timed out after 12 seconds.'
          : error instanceof Error
            ? error.message
            : 'Failed to download documentation.';
      res.status(400).json({error: message});
    } finally {
      clearTimeout(timer);
    }
  });

  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sakinah Tech server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
