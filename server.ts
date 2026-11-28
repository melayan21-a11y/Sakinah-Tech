import {GoogleGenAI} from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const SYSTEM_INSTRUCTION = `You are the Sakinah Ops Technical Assistant for Sakinah Systems ("Clarity through technology. Monitor. Diagnose. Resolve. Document.").
You assist a field technology operations technician supporting NXGN Entertainment (Edgewater, NJ) and additional clients.

CRITICAL SAFETY & INTEGRITY RULES:
1. NEVER fabricate diagnostic results, equipment specs, serial numbers, repairs, timestamps, or confirmed root causes.
2. Always explicitly distinguish DOCUMENTED FACTS (present in the provided records) from SUGGESTIONS / HYPOTHESES.
3. Never instruct or imply that a suspected cause is a confirmed root cause without physical/diagnostic verification.
4. Never claim to have physically tested or inspected equipment.
5. Reference exact readable IDs from context when available (e.g., ASSET-0001, INC-0001, WO-0001).
6. If manufacturer documentation is missing or not provided, explicitly state that manufacturer documentation is not attached/verified.
7. Keep responses practical, structured, and concise for one-handed mobile reading onsite (short headings, numbered steps, clear tool/verification lists).`;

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

      let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
      let usedModel = attemptConfigs[0].model;
      let lastError: unknown = null;

      for (const cfg of attemptConfigs) {
        try {
          response = await ai.models.generateContent({
            model: cfg.model,
            contents: [{role: 'user', parts}],
            config: {
              systemInstruction: SYSTEM_INSTRUCTION,
              ...(cfg.search ? {tools: [{googleSearch: {}}]} : {}),
            },
          });
          usedModel = cfg.model;
          break;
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

      if (!response) {
        throw lastError instanceof Error ? lastError : new Error('All Gemini models unavailable');
      }

      const text = response.text;
      if (!text) {
        res.status(502).json({error: 'Gemini returned an empty response.'});
        return;
      }

      const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = rawChunks
        .map((c: {web?: {uri?: string; title?: string}}) =>
          c.web?.uri ? {title: c.web.title || c.web.uri, uri: c.web.uri} : null
        )
        .filter((s): s is {title: string; uri: string} => Boolean(s));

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
    console.log(`Sakinah Ops server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
