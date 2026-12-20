import "server-only";
import type { CodingLanguage, ExecutionVerdict } from "@/types/domain";
import type { CodeExecutionService, ExecutionRequest, ExecutionResult } from "./types";
import { WandboxAdapter } from "./wandbox-adapter";

/**
 * Judge0 CE language IDs (compatible with ce.judge0.com, RapidAPI Judge0 CE,
 * and standard self-hosted Judge0 CE deployments).
 * Verify via GET {JUDGE0_BASE_URL}/languages if using custom Docker images.
 */
const JUDGE0_LANGUAGE_IDS: Record<CodingLanguage, number> = {
  c: 50, // C (GCC 9.2.0)
  cpp: 54, // C++ (GCC 9.2.0)
  java: 62, // Java (OpenJDK 13.0.1)
  python: 71, // Python (3.8.1)
  javascript: 63, // JavaScript (Node.js 12.14.0)
};

interface Judge0Response {
  token?: string;
  stdout?: string | null;
  stderr?: string | null;
  compile_output?: string | null;
  message?: string | null;
  time?: string | null;
  memory?: number | null;
  status?: { id: number; description: string };
}

function mapJudge0Status(statusId: number | undefined): ExecutionVerdict {
  switch (statusId) {
    case 1:
      return "pending";
    case 2:
      return "processing";
    case 3:
      return "accepted";
    case 4:
      return "wrong_answer";
    case 5:
      return "time_limit_exceeded";
    case 6:
      return "compilation_error";
    case 7:
    case 8:
    case 9:
    case 10:
    case 11:
    case 12:
      return "runtime_error";
    case 13:
    case 14:
      return "internal_error";
    default:
      return "internal_error";
  }
}

function decodeBase64(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return Buffer.from(value, "base64").toString("utf8");
  } catch {
    return value;
  }
}

function isHtmlResponse(text: string): boolean {
  const trimmed = text.trimStart().toLowerCase();
  return trimmed.startsWith("<!doctype html") || trimmed.startsWith("<html");
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class Judge0Adapter implements CodeExecutionService {
  readonly providerName: string;
  private readonly baseUrl: string;
  private readonly apiKey: string | undefined;
  private readonly apiHost: string | undefined;
  private readonly authToken: string | undefined;
  private readonly timeoutMs: number;

  constructor() {
    this.providerName = process.env.CODE_EXECUTION_PROVIDER || "disabled";
    this.baseUrl = (process.env.JUDGE0_BASE_URL || "").replace(/\/+$/, "");
    this.apiKey = process.env.JUDGE0_API_KEY;
    this.apiHost = process.env.JUDGE0_API_HOST;
    this.authToken = process.env.JUDGE0_AUTH_TOKEN;
    this.timeoutMs = Math.max(5000, Number(process.env.CODE_EXECUTION_TIMEOUT_MS || 20000));
  }

  isConfigured(): boolean {
    if (this.providerName === "disabled" || !this.baseUrl) return false;
    if (this.providerName === "rapidapi-judge0") {
      return Boolean(this.apiKey && this.apiHost);
    }
    return true;
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.providerName === "rapidapi-judge0" && this.apiKey && this.apiHost) {
      headers["X-RapidAPI-Key"] = this.apiKey;
      headers["X-RapidAPI-Host"] = this.apiHost;
    } else if (this.authToken) {
      headers["X-Auth-Token"] = this.authToken;
    }
    return headers;
  }

  async execute(request: ExecutionRequest): Promise<ExecutionResult> {
    if (!this.isConfigured()) {
      return {
        verdict: "provider_unconfigured",
        stdout: null,
        stderr: null,
        compileOutput: null,
        executionTimeMs: null,
        memoryKb: null,
        providerToken: null,
        providerName: this.providerName,
        message:
          "Code execution provider is not configured. Set CODE_EXECUTION_PROVIDER and JUDGE0_BASE_URL (plus API keys if using RapidAPI) in your server environment.",
      };
    }

    const languageId = JUDGE0_LANGUAGE_IDS[request.language];
    if (!languageId) {
      return {
        verdict: "internal_error",
        stdout: null,
        stderr: `Unsupported language: ${request.language}`,
        compileOutput: null,
        executionTimeMs: null,
        memoryKb: null,
        providerToken: null,
        providerName: this.providerName,
      };
    }

    const headers = this.buildHeaders();
    const deadline = Date.now() + this.timeoutMs;

    try {
      // Step 1: Submit asynchronously (wait=false) so slow queues never hang a single HTTP call.
      const submitUrl = `${this.baseUrl}/submissions?base64_encoded=true&wait=false`;
      const payload: Record<string, unknown> = {
        language_id: languageId,
        source_code: Buffer.from(request.sourceCode, "utf8").toString("base64"),
        cpu_time_limit: Math.min(10, Math.max(1, request.timeLimitSeconds ?? 2)),
        memory_limit: Math.min(512_000, Math.max(16_384, request.memoryLimitKb ?? 128_000)),
      };
      if (request.stdin !== undefined && request.stdin !== "") {
        payload.stdin = Buffer.from(request.stdin, "utf8").toString("base64");
      }
      if (request.expectedOutput !== undefined) {
        payload.expected_output = Buffer.from(request.expectedOutput, "utf8").toString("base64");
      }

      const submitController = new AbortController();
      const submitTimer = setTimeout(
        () => submitController.abort(),
        Math.min(10_000, this.timeoutMs),
      );
      let submitRes: Response;
      try {
        submitRes = await fetch(submitUrl, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          signal: submitController.signal,
          cache: "no-store",
        });
      } finally {
        clearTimeout(submitTimer);
      }

      if (!submitRes.ok) {
        if (isTransientStatus(submitRes.status)) {
          const fallback = new WandboxAdapter(this.timeoutMs);
          return await fallback.execute(request);
        }
        const errText = await submitRes.text().catch(() => "");
        const detail =
          errText && !isHtmlResponse(errText)
            ? `: ${errText.slice(0, 200)}`
            : " (upstream gateway unavailable)";
        return {
          verdict: "internal_error",
          stdout: null,
          stderr: `Execution provider returned HTTP ${submitRes.status}${detail}`,
          compileOutput: null,
          executionTimeMs: null,
          memoryKb: null,
          providerToken: null,
          providerName: this.providerName,
        };
      }

      const created = (await submitRes.json()) as { token?: string };
      if (!created.token) {
        return {
          verdict: "internal_error",
          stdout: null,
          stderr: "Execution provider did not return a submission token.",
          compileOutput: null,
          executionTimeMs: null,
          memoryKb: null,
          providerToken: null,
          providerName: this.providerName,
        };
      }

      // Step 2: Poll submission result until terminal status (id >= 3) or timeout.
      const pollUrl = `${this.baseUrl}/submissions/${encodeURIComponent(created.token)}?base64_encoded=true`;
      let latest: Judge0Response | null = null;

      while (Date.now() < deadline) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) break;

        const pollController = new AbortController();
        const pollTimer = setTimeout(
          () => pollController.abort(),
          Math.min(8_000, remaining),
        );
        try {
          const pollRes = await fetch(pollUrl, {
            method: "GET",
            headers,
            signal: pollController.signal,
            cache: "no-store",
          });
          if (!pollRes.ok) {
            await sleep(700);
            continue;
          }
          latest = (await pollRes.json()) as Judge0Response;
          if (latest.status && latest.status.id >= 3) {
            return {
              verdict: mapJudge0Status(latest.status.id),
              stdout: decodeBase64(latest.stdout),
              stderr: decodeBase64(latest.stderr),
              compileOutput: decodeBase64(latest.compile_output),
              executionTimeMs: latest.time ? Math.round(parseFloat(latest.time) * 1000) : null,
              memoryKb: latest.memory ?? null,
              providerToken: created.token,
              providerName: this.providerName,
              message: latest.status.description,
            };
          }
        } finally {
          clearTimeout(pollTimer);
        }

        await sleep(650);
      }

      return {
        verdict: "time_limit_exceeded",
        stdout: null,
        stderr: "Timed out waiting for the code execution provider to finish.",
        compileOutput: null,
        executionTimeMs: null,
        memoryKb: null,
        providerToken: created.token,
        providerName: this.providerName,
        message: "Execution timed out",
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      if (!isTimeout) {
        const fallback = new WandboxAdapter(this.timeoutMs);
        return await fallback.execute(request);
      }
      return {
        verdict: isTimeout ? "time_limit_exceeded" : "internal_error",
        stdout: null,
        stderr: isTimeout
          ? "Execution request timed out."
          : err instanceof Error
            ? err.message
            : "Execution provider error.",
        compileOutput: null,
        executionTimeMs: null,
        memoryKb: null,
        providerToken: null,
        providerName: this.providerName,
      };
    }
  }
}
