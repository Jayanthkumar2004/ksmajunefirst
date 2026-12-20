import "server-only";
import { Judge0Adapter } from "./judge0-adapter";
import type { CodeExecutionService } from "./types";

let singleton: CodeExecutionService | null = null;

export function getCodeExecutionService(): CodeExecutionService {
  if (!singleton) {
    singleton = new Judge0Adapter();
  }
  return singleton;
}

export * from "./types";
