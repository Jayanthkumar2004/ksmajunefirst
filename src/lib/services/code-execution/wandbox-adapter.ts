import "server-only";
import type { CodingLanguage, ExecutionVerdict } from "@/types/domain";
import type { CodeExecutionService, ExecutionRequest, ExecutionResult } from "./types";

const WANDBOX_ENDPOINT = "https://wandbox.org/api/compile.json";

const WANDBOX_COMPILERS: Record<CodingLanguage, string> = {
  python: "cpython-3.13.18",
  javascript: "nodejs-20.17.0",
  c: "gcc-13.2.0-c",
  cpp: "gcc-13.2.0",
  java: "openjdk-jdk-21+35",
};

interface WandboxResponse {
  status?: string;
  signal?: string;
  compiler_output?: string;
  compiler_error?: string;
  compiler_message?: string;
  program_output?: string;
  program_error?: string;
  program_message?: string;
}

function normalizeOutput(value: string): string {
  return value.replace(/\r\n/g, "\n").trimEnd();
}

export class WandboxAdapter implements CodeExecutionService {
  readonly providerName = "wandbox-fallback";
  private readonly timeoutMs: number;

  constructor(timeoutMs = 15_000) {
    this.timeoutMs = Math.max(5_000, Math.min(20_000, timeoutMs));
  }

  isConfigured(): boolean {
    return true;
  }

  async execute(request: ExecutionRequest): Promise<ExecutionResult> {
    const compiler = WANDBOX_COMPILERS[request.language];
    if (!compiler) {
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

    // Wandbox saves Java source as prog.java, so drop `public` from top-level class declaration.
    const code =
      request.language === "java"
        ? request.sourceCode.replace(/\bpublic\s+class\s+([A-Za-z_]\w*)/, "class $1")
        : request.sourceCode;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const startMs = Date.now();

    try {
      const res = await fetch(WANDBOX_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          compiler,
          code,
          stdin: request.stdin ?? "",
        }),
        signal: controller.signal,
        cache: "no-store",
      });

      const elapsedMs = Date.now() - startMs;

      if (!res.ok) {
        return {
          verdict: "internal_error",
          stdout: null,
          stderr: `Fallback execution provider returned HTTP ${res.status}. Please try again shortly.`,
          compileOutput: null,
          executionTimeMs: elapsedMs,
          memoryKb: null,
          providerToken: null,
          providerName: this.providerName,
        };
      }

      const data = (await res.json()) as WandboxResponse;
      const compilerErr = (data.compiler_error ?? "").trim();
      const progErr = (data.program_error ?? "").trim();
      const stdout = data.program_output ?? "";
      const exitStatus = String(data.status ?? "");
      const signal = (data.signal ?? "").trim();

      let verdict: ExecutionVerdict = "accepted";
      let message = "Accepted";

      if (signal === "SIGKILL" || signal === "SIGXCPU") {
        verdict = "time_limit_exceeded";
        message = "Time Limit Exceeded";
      } else if (compilerErr && exitStatus !== "0") {
        verdict = "compilation_error";
        message = "Compilation Error";
      } else if (exitStatus !== "0") {
        verdict = "runtime_error";
        message = "Runtime Error";
      } else if (request.expectedOutput !== undefined) {
        if (normalizeOutput(stdout) !== normalizeOutput(request.expectedOutput)) {
          verdict = "wrong_answer";
          message = "Wrong Answer";
        }
      }

      return {
        verdict,
        stdout: stdout || null,
        stderr: progErr || null,
        compileOutput: compilerErr || null,
        executionTimeMs: elapsedMs,
        memoryKb: null,
        providerToken: null,
        providerName: this.providerName,
        message,
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      return {
        verdict: isTimeout ? "time_limit_exceeded" : "internal_error",
        stdout: null,
        stderr: isTimeout
          ? "Execution request timed out."
          : "Could not reach the backup execution provider. Please try again shortly.",
        compileOutput: null,
        executionTimeMs: Date.now() - startMs,
        memoryKb: null,
        providerToken: null,
        providerName: this.providerName,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
