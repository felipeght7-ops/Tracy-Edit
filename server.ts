import dotenv from "dotenv";
dotenv.config();

import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const apiKey = process.env.GEMINI_API_KEY;

const ai = new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
  },
});

const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: "v1beta",
  httpOptions: {
    headers: { "User-Agent": "aistudio-build" },
  },
});

const ALLOWED_AUDIO_MIME = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mp3",
  "audio/mpeg",
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/m4a",
]);

interface CaptionSegment {
  start: number;
  end: number;
  text: string;
}

function splitTranscriptEvenly(text: string, duration: number): CaptionSegment[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(" ");
  const maxWordsPerCue = 7;
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += maxWordsPerCue) {
    chunks.push(words.slice(i, i + maxWordsPerCue).join(" "));
  }
  const safeDuration = Math.max(duration, chunks.length * 1.2);
  const segDur = safeDuration / chunks.length;
  return chunks.map((chunk, idx) => ({
    start: Number((idx * segDur).toFixed(2)),
    end: Number(Math.min(safeDuration, (idx + 1) * segDur - 0.05).toFixed(2)),
    text: chunk,
  }));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "35mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Real audio transcription & timed caption segmentation via Gemini
  app.post("/api/transcribe", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            "Chave de API não configurada no servidor. Configure GEMINI_API_KEY nas configurações de Secrets.",
        });
      }

      const body = req.body as {
        audioBase64?: unknown;
        mimeType?: unknown;
        duration?: unknown;
        language?: unknown;
        maxCharsPerLine?: unknown;
      };

      const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
      const rawMime = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "audio/wav";
      const mimeType = ALLOWED_AUDIO_MIME.has(rawMime) ? rawMime : "audio/wav";
      const duration = typeof body.duration === "number" && Number.isFinite(body.duration) && body.duration > 0
        ? Math.min(body.duration, 1800)
        : 10;
      const language = typeof body.language === "string" ? body.language.trim() : "pt-BR";
      const maxChars =
        typeof body.maxCharsPerLine === "number" && Number.isFinite(body.maxCharsPerLine)
          ? Math.max(18, Math.min(64, Math.round(body.maxCharsPerLine)))
          : 38;

      if (!audioBase64 || audioBase64.length < 32) {
        return res.status(400).json({ error: "Áudio vazio ou inválido para transcrição." });
      }

      // Step 1: High-accuracy transcription with gemini-3.5-transcribe (v1beta)
      const transcription = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: "text",
            text: `Transcreva fielmente todo o áudio falado no idioma (${language}), com pontuação natural e sem comentários extras. Se não houver fala audível, responda exatamente: [SEM_FALA]`,
          },
        ],
        store: false,
      });

      const fullText = (transcription.output_text ?? "").trim();

      if (!fullText || fullText.includes("[SEM_FALA]")) {
        return res.json({
          transcript: "",
          segments: [],
          message: "Nenhuma fala clara foi detectada neste trecho de áudio.",
        });
      }

      // Step 2: Segment transcript into crisp timed subtitles using gemini-helium structured JSON
      let segments: CaptionSegment[] = [];
      try {
        const segmentRes = await ai.interactions.create({
          model: "gemini-helium",
          system_instruction:
            "Você é um editor profissional de legendas de vídeo. Divida a transcrição em legendas curtas, legíveis e bem sincronizadas dentro da duração total fornecida. Responda apenas com JSON válido.",
          input: `Duração total do áudio: ${duration.toFixed(2)} segundos.\nLimite ideal por legenda: ${maxChars} caracteres.\nTranscrição:\n${fullText}`,
          generation_config: { thinking_level: "low" },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  start: { type: "number", description: "Início da legenda em segundos." },
                  end: { type: "number", description: "Fim da legenda em segundos." },
                  text: { type: "string", description: "Texto curto da legenda." },
                },
                required: ["start", "end", "text"],
              },
            },
          },
          store: false,
        });

        const parsed = JSON.parse((segmentRes.output_text ?? "[]").trim()) as CaptionSegment[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          let cursor = 0;
          segments = parsed
            .filter((s) => s && typeof s.text === "string" && s.text.trim().length > 0)
            .map((s) => {
              const start = Math.max(cursor, Math.min(duration - 0.1, Number(s.start) || cursor));
              const rawEnd = Number(s.end) || start + 1.8;
              const end = Math.max(start + 0.35, Math.min(duration, rawEnd));
              cursor = end;
              return {
                start: Number(start.toFixed(2)),
                end: Number(end.toFixed(2)),
                text: s.text.trim(),
              };
            });
        }
      } catch {
        segments = splitTranscriptEvenly(fullText, duration);
      }

      if (segments.length === 0) {
        segments = splitTranscriptEvenly(fullText, duration);
      }

      return res.json({ transcript: fullText, segments });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao processar transcrição.";
      console.error("[/api/transcribe]", msg);
      return res.status(502).json({
        error: `Falha ao gerar legendas automáticas: ${msg}`,
      });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Tracy Edit server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
