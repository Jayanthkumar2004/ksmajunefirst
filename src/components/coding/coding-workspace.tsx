"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Play, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useTheme } from "@/components/theme/theme-provider";
import type { CodingLanguage } from "@/types/domain";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[380px] items-center justify-center rounded-xl bg-slate-900 text-sm text-slate-300">
      Loading code editor...
    </div>
  ),
});

interface ProblemProps {
  id: string;
  title: string;
  description: string;
  input_format: string | null;
  output_format: string | null;
  constraints: string | null;
  sample_input: string | null;
  sample_output: string | null;
  explanation: string | null;
  difficulty: string;
  total_marks: number;
  supported_languages: CodingLanguage[];
  starter_code: Record<string, string>;
}

const MONACO_LANG: Record<CodingLanguage, string> = {
  python: "python",
  java: "java",
  c: "c",
  cpp: "cpp",
  javascript: "javascript",
};

export function CodingWorkspace({
  problem,
  providerConfigured,
  initialHistory,
}: {
  problem: ProblemProps;
  providerConfigured: boolean;
  initialHistory: Array<{
    id: string;
    language: string;
    verdict: string;
    passed_tests: number;
    total_tests: number;
    score_awarded: number;
    submitted_at: string;
  }>;
}) {
  const { resolvedTheme } = useTheme();
  const langs = problem.supported_languages.length > 0 ? problem.supported_languages : (["python"] as CodingLanguage[]);
  const [language, setLanguage] = useState<CodingLanguage>(langs[0] ?? "python");
  const [theme, setTheme] = useState<"vs-dark" | "light">(resolvedTheme === "dark" ? "vs-dark" : "light");
  useEffect(() => {
    setTheme(resolvedTheme === "dark" ? "vs-dark" : "light");
  }, [resolvedTheme]);
  const [code, setCode] = useState(problem.starter_code[language] ?? "");
  const [customInput, setCustomInput] = useState(problem.sample_input ?? "");
  const [isRunningCode, setIsRunningCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [output, setOutput] = useState<{
    verdict?: string;
    stdout?: string | null;
    stderr?: string | null;
    compileOutput?: string | null;
    executionTimeMs?: number | null;
    memoryKb?: number | null;
    message?: string;
    passedTests?: number;
    totalTests?: number;
    scoreAwarded?: number;
    results?: Array<{ index: number; isHidden: boolean; verdict: string }>;
  } | null>(null);
  const [history, setHistory] = useState(initialHistory);

  const [isMobileViewport, setIsMobileViewport] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const handleCodeChange = useCallback((val: string | undefined) => {
    setCode(val ?? "");
  }, []);

  const editorOptions = useMemo(
    () =>
      isMobileViewport
        ? {
            fontSize: 13,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            wordWrap: "on" as const,
            folding: false,
            glyphMargin: false,
            lineNumbersMinChars: 3,
            renderLineHighlight: "none" as const,
            quickSuggestions: false,
            suggestOnTriggerCharacters: false,
            parameterHints: { enabled: false },
            hover: { enabled: "off" as const },
            scrollbar: { useShadows: false },
            smoothScrolling: false,
          }
        : {
            fontSize: 14,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
          },
    [isMobileViewport],
  );

  const handleLanguageChange = (next: CodingLanguage) => {
    setLanguage(next);
    setCode(problem.starter_code[next] ?? "");
  };

  const handleRunCode = async () => {
    if (isRunningCode) return;
    setIsRunningCode(true);
    setOutput(null);
    try {
      const res = await fetch("/api/code-execution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problemId: problem.id,
          language,
          sourceCode: code,
          customInput,
          mode: "run",
        }),
      });
      const data = await res.json();
      setOutput(data);
      if (res.status === 503) {
        toast.warning(data.message || "Code execution provider is not configured.");
        return;
      }
      if (!res.ok) {
        toast.error(data.error || "Execution failed");
        return;
      }
    } catch {
      toast.error("Network error while calling code execution service");
    } finally {
      setIsRunningCode(false);
    }
  };

  const handleSubmitCode = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setOutput(null);
    try {
      const res = await fetch("/api/code-execution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problemId: problem.id,
          language,
          sourceCode: code,
          customInput,
          mode: "submit",
        }),
      });
      const data = await res.json();
      setOutput(data);
      if (res.status === 503) {
        toast.warning(data.message || "Code execution provider is not configured.");
        return;
      }
      if (!res.ok) {
        toast.error(data.error || "Submission failed");
        return;
      }
      if (data.verdict === "accepted") toast.success("Accepted! All test cases passed.");
      else toast.info(`Verdict: ${String(data.verdict).replace(/_/g, " ")}`);
      setHistory((prev) => [
        {
          id: data.submissionId ?? `${Date.now()}`,
          language,
          verdict: data.verdict,
          passed_tests: data.passedTests ?? 0,
          total_tests: data.totalTests ?? 0,
          score_awarded: data.scoreAwarded ?? 0,
          submitted_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    } catch {
      toast.error("Network error while submitting solution");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {!providerConfigured && (
        <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 p-4 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <div>
            <div className="font-semibold">Code Execution Provider Not Configured</div>
            <p className="mt-0.5 text-xs">
              Configure <code>CODE_EXECUTION_PROVIDER</code> and <code>JUDGE0_BASE_URL</code> (plus
              RapidAPI keys if applicable) in your server environment to enable live sandboxed evaluation.
              No student code is ever executed on the Next.js server.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Problem Panel */}
        <Card className="border-royal-100 lg:col-span-5">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>{problem.title}</CardTitle>
              <Badge variant={problem.difficulty === "hard" ? "destructive" : problem.difficulty === "medium" ? "warning" : "success"}>
                {problem.difficulty} · {problem.total_marks} pts
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <p className="whitespace-pre-wrap leading-relaxed text-foreground">{problem.description}</p>
            {problem.input_format && (
              <div>
                <h4 className="font-semibold text-foreground">Input Format</h4>
                <p className="text-muted-foreground">{problem.input_format}</p>
              </div>
            )}
            {problem.output_format && (
              <div>
                <h4 className="font-semibold text-foreground">Output Format</h4>
                <p className="text-muted-foreground">{problem.output_format}</p>
              </div>
            )}
            {problem.constraints && (
              <div>
                <h4 className="font-semibold text-foreground">Constraints</h4>
                <code className="block rounded-lg border border-border bg-elevated p-2 text-xs text-foreground">{problem.constraints}</code>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Sample Input</h4>
                <pre className="rounded-lg bg-slate-900 p-2.5 text-xs text-slate-100">{problem.sample_input ?? "—"}</pre>
              </div>
              <div>
                <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Sample Output</h4>
                <pre className="rounded-lg bg-slate-900 p-2.5 text-xs text-slate-100">{problem.sample_output ?? "—"}</pre>
              </div>
            </div>
            {problem.explanation && (
              <div className="rounded-md border border-success/25 bg-success/10 p-3 text-xs text-foreground">
                <strong>Explanation:</strong> {problem.explanation}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Editor & Runner */}
        <div className="space-y-4 lg:col-span-7">
          <Card className="overflow-hidden border-royal-100">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2.5">
              <div className="flex items-center gap-2">
                <select
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs font-medium"
                  value={language}
                  onChange={(e) => handleLanguageChange(e.target.value as CodingLanguage)}
                >
                  {langs.map((l) => (
                    <option key={l} value={l}>{l.toUpperCase()}</option>
                  ))}
                </select>
                <select
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as "vs-dark" | "light")}
                >
                  <option value="vs-dark">Dark</option>
                  <option value="light">Light</option>
                </select>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isRunningCode}
                  onClick={() => void handleRunCode()}
                >
                  {isRunningCode ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  Run Code
                </Button>
                <Button
                  type="button"
                  variant="royal"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={() => void handleSubmitCode()}
                >
                  {isSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Submit
                </Button>
              </div>
            </div>
            <MonacoEditor
              height={isMobileViewport ? "300px" : "380px"}
              language={MONACO_LANG[language]}
              theme={theme}
              value={code}
              onChange={handleCodeChange}
              options={editorOptions}
            />
          </Card>

          <Card className="border-royal-100">
            <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-foreground">Custom Input (stdin)</div>
                <Textarea
                  className="min-h-[110px] font-mono text-xs"
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-foreground">Output / Verdict</div>
                <div className="min-h-[110px] rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-100">
                  {!output ? (
                    <span className="text-slate-400">Run or submit your code to see results.</span>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 font-semibold">
                        {output.verdict === "accepted" ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <XCircle className="h-4 w-4 text-red-400" />
                        )}
                        <span className="uppercase">{String(output.verdict ?? "result").replace(/_/g, " ")}</span>
                        {(output.executionTimeMs != null || output.memoryKb != null) && (
                          <span className="ml-auto text-[10px] font-normal text-slate-400">
                            {output.executionTimeMs != null ? `${output.executionTimeMs}ms` : ""}
                            {output.executionTimeMs != null && output.memoryKb != null ? " · " : ""}
                            {output.memoryKb != null ? `${(output.memoryKb / 1024).toFixed(1)} MB` : ""}
                          </span>
                        )}
                      </div>
                      {output.totalTests !== undefined && output.totalTests > 0 && (
                        <div className="text-emerald-300">
                          Passed: {output.passedTests}/{output.totalTests} · Score: {output.scoreAwarded}
                        </div>
                      )}
                      {output.message && <div className="text-amber-300">{output.message}</div>}
                      {output.stdout && <pre className="whitespace-pre-wrap text-white">{output.stdout}</pre>}
                      {output.compileOutput && <pre className="whitespace-pre-wrap text-red-300">{output.compileOutput}</pre>}
                      {output.stderr && <pre className="whitespace-pre-wrap text-red-300">{output.stderr}</pre>}
                      {output.results && output.results.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {output.results.map((r) => (
                            <span
                              key={r.index}
                              className={`rounded px-1.5 py-0.5 text-[10px] ${
                                r.verdict === "accepted" ? "bg-emerald-800 text-emerald-100" : "bg-red-900 text-red-100"
                              }`}
                            >
                              #{r.index} {r.isHidden ? "(Hidden)" : "(Sample)"}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-royal-100">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Submission History</CardTitle>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="text-xs text-muted-foreground">No submissions yet.</p>
              ) : (
                <div className="divide-y divide-border text-xs">
                  {history.slice(0, 8).map((h) => (
                    <div key={h.id} className="flex items-center justify-between py-2">
                      <div className="flex items-center gap-2">
                        <Badge variant={h.verdict === "accepted" ? "success" : "destructive"}>
                          {h.verdict.replace(/_/g, " ")}
                        </Badge>
                        <span className="uppercase text-muted-foreground">{h.language}</span>
                      </div>
                      <span>
                        {h.passed_tests}/{h.total_tests} tests · {h.score_awarded} pts
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
