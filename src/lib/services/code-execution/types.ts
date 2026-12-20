import type { CodingLanguage, ExecutionVerdict } from "@/types/domain";

export interface ExecutionRequest {
  language: CodingLanguage;
  sourceCode: string;
  stdin?: string;
  expectedOutput?: string;
  timeLimitSeconds?: number;
  memoryLimitKb?: number;
}

export interface ExecutionResult {
  verdict: ExecutionVerdict;
  stdout: string | null;
  stderr: string | null;
  compileOutput: string | null;
  executionTimeMs: number | null;
  memoryKb: number | null;
  providerToken: string | null;
  providerName: string;
  message?: string;
}

export interface CodeExecutionService {
  readonly providerName: string;
  isConfigured(): boolean;
  execute(request: ExecutionRequest): Promise<ExecutionResult>;
}
