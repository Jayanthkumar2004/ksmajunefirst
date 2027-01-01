"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Play, Send, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => <Skeleton className="h-[320px] w-full rounded-md" />,
});

const LANG_TO_MONACO: Record<string, string> = {
  python: "python",
  java: "java",
  c: "c",
  cpp: "cpp",
  javascript: "javascript",
  sql: "sql",
};

const DEFAULT_STARTER: Record<string, string> = {
  python: "# Write your solution here\n",
  java: "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    \n  }\n}\n",
  c: "#include <stdio.h>\nint main() {\n  return 0;\n}\n",
  cpp: "#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n  return 0;\n}\n",
  javascript: "// Write your solution here\n",
  sql: "-- Write your SQL query here (self-review mode)\nSELECT ",
};

interface CodingExecResponse {
  verdict?: string;
  message?: string;
  passedTests?: number;
  totalTests?: number;
  scoreAwarded?: number;
  submissionId?: string;
  results?: Array<{ stdout?: string; stderr?: string; compileOutput?: string; statusDescription?: string }>;
  error?: string;
}

export function MockCodingIde({
  problem,
  marks,
  initialCode,
  initialLanguage,
  onSaveCode,
  onSubmitted,
}: {
  problem: {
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
    time_limit_seconds: number;
    memory_limit_kb: number;
    supported_languages: string[];
    starter_code: Record<string, string>;
  };
  marks: number;
  initialCode?: string;
  initialLanguage?: string;
  onSaveCode: (code: string, lang: string, submissionId?: string) => void;
  onSubmitted?: (summary: { verdict: string; passedTests: number; totalTests: number }) => void;
}) {
  const langs = problem.supported_languages?.length ? problem.supported_languages : ["python", "java", "c", "cpp", "javascript"];
  const [language, setLanguage] = useState(initialLanguage && langs.includes(initialLanguage) ? initialLanguage : langs[0] ?? "python");
  const [editorTheme, setEditorTheme] = useState<"vs-dark" | "light">("vs-dark");
  const [code, setCode] = useState(
    initialCode || problem.starter_code?.[language] || DEFAULT_STARTER[language] || "",
  );
  const [customInput, setCustomInput] = useState(problem.sample_input ?? "");
  const [isRunningCode, setIsRunningCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [output, setOutput] = useState<string>("");
  const [verdict, setVerdict] = useState<string | null>(null);
  const [testSummary, setTestSummary] = useState<{ passed: number; total: number } | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; language: string; verdict: string; passed: number; total: number; at: string }>>([]);
  const [splitPct, setSplitPct] = useState(44);

  const [isMobileViewport, setIsMobileViewport] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const handleEditorChange = useCallback((val: string | undefined) => {
    setCode(val ?? "");
  }, []);

  const editorOptions = useMemo(
    () =>
      isMobileViewport
        ? {
            minimap: { enabled: false },
            fontSize: 12,
            scrollBeyondLastLine: false,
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
            minimap: { enabled: false },
            fontSize: 13,
            scrollBeyondLastLine: false,
            wordWrap: "on" as const,
          },
    [isMobileViewport],
  );

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    const starter = problem.starter_code?.[nextLang] || DEFAULT_STARTER[nextLang] || "";
    setCode(starter);
    onSaveCode(starter, nextLang);
  };

  const execute = async (mode: "run" | "submit") => {
    if (language === "sql") {
      onSaveCode(code, "sql");
      setVerdict("self_review");
      setOutput("SQL saved for self-review mode. Automated SQL sandbox execution is not enabled.");
      return;
    }

    if (mode === "run") setIsRunningCode(true);
    else setIsSubmitting(true);

    try {
      const res = await fetch("/api/code-execution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problemId: problem.id,
          language,
          sourceCode: code,
          customInput: mode === "run" ? customInput : undefined,
          mode,
        }),
      });
      const data = (await res.json()) as CodingExecResponse;
      if (!res.ok) {
        setVerdict("error");
        setOutput(data.error || data.message || "Execution failed.");
        toast.error(data.error || data.message || "Execution failed.");
        return;
      }

      setVerdict(data.verdict ?? null);
      if (mode === "submit") {
        setTestSummary({ passed: data.passedTests ?? 0, total: data.totalTests ?? 0 });
        setHistory((prev) => [
          {
            id: data.submissionId ?? `${Date.now()}`,
            language,
            verdict: data.verdict ?? "submitted",
            passed: data.passedTests ?? 0,
            total: data.totalTests ?? 0,
            at: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
          },
          ...prev,
        ].slice(0, 8));
        onSaveCode(code, language, data.submissionId);
        onSubmitted?.({
          verdict: data.verdict ?? "submitted",
          passedTests: data.passedTests ?? 0,
          totalTests: data.totalTests ?? 0,
        });
        toast.success(`Verdict: ${(data.verdict ?? "done").replace(/_/g, " ")} (${data.passedTests ?? 0}/${data.totalTests ?? 0})`);
      } else {
        onSaveCode(code, language);
      }

      const first = data.results?.[0];
      const text =
        first?.compileOutput ||
        first?.stderr ||
        first?.stdout ||
        data.message ||
        (mode === "submit" ? `Passed ${data.passedTests ?? 0} of ${data.totalTests ?? 0} test cases.` : "Executed successfully.");
      setOutput(text);
    } catch {
      setOutput("Network error communicating with code execution sandbox.");
      toast.error("Execution request failed.");
    } finally {
      if (mode === "run") setIsRunningCode(false);
      else setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 lg:flex-row lg:gap-0 lg:p-0 lg:overflow-hidden">
      {/* Left Panel: Problem Statement */}
      <div
        className="custom-scrollbar space-y-3 overflow-y-auto p-1 lg:max-h-[68vh] lg:p-4 lg:border-r lg:border-border"
        style={{ flexBasis: `${splitPct}%` }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-heading text-base font-bold text-foreground">{problem.title}</h3>
          <div className="flex items-center gap-1.5">
            <Badge variant={problem.difficulty === "hard" ? "destructive" : problem.difficulty === "medium" ? "warning" : "success"} className="capitalize text-[10px]">
              {problem.difficulty}
            </Badge>
            <Badge variant="outline" className="text-[10px] tabular-nums">{marks} pts</Badge>
          </div>
        </div>
        <p className="whitespace-pre-line text-xs leading-relaxed text-foreground/90">{problem.description}</p>
        <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
          <span>Time limit: <strong className="text-foreground">{problem.time_limit_seconds}s</strong></span>
          <span>Memory: <strong className="text-foreground">{Math.round(problem.memory_limit_kb / 1024)} MB</strong></span>
        </div>
        {problem.input_format && (
          <div><div className="text-[11px] font-semibold text-muted-foreground uppercase">Input Format</div><p className="mt-0.5 text-xs text-foreground/90">{problem.input_format}</p></div>
        )}
        {problem.output_format && (
          <div><div className="text-[11px] font-semibold text-muted-foreground uppercase">Output Format</div><p className="mt-0.5 text-xs text-foreground/90">{problem.output_format}</p></div>
        )}
        {problem.constraints && (
          <div><div className="text-[11px] font-semibold text-muted-foreground uppercase">Constraints</div><pre className="mt-0.5 whitespace-pre-wrap rounded bg-background/70 p-2 font-mono text-[11px]">{problem.constraints}</pre></div>
        )}
        {(problem.sample_input || problem.sample_output) && (
          <div className="grid gap-2 sm:grid-cols-2">
            <div><div className="text-[11px] font-semibold text-muted-foreground">Sample Input</div><pre className="mt-0.5 rounded border border-border bg-background p-2 font-mono text-[11px]">{problem.sample_input || "—"}</pre></div>
            <div><div className="text-[11px] font-semibold text-muted-foreground">Sample Output</div><pre className="mt-0.5 rounded border border-border bg-background p-2 font-mono text-[11px]">{problem.sample_output || "—"}</pre></div>
          </div>
        )}
        {problem.explanation && (
          <div><div className="text-[11px] font-semibold text-muted-foreground uppercase">Hint / Explanation</div><p className="mt-0.5 text-xs text-muted-foreground">{problem.explanation}</p></div>
        )}
      </div>

      {/* Desktop Split Slider */}
      <div className="hidden items-center justify-center bg-elevated/40 px-0.5 lg:flex">
        <button
          type="button"
          title="Adjust split width"
          onClick={() => setSplitPct((p) => (p === 44 ? 34 : 44))}
          className="h-14 w-1.5 rounded-full bg-border hover:bg-primary transition-colors"
        />
      </div>

      {/* Right Panel: Monaco Editor + Console */}
      <div className="flex flex-1 flex-col gap-2.5 lg:p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <select
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value)}
              aria-label="Programming language"
              className="h-8 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground"
            >
              {langs.map((l) => (
                <option key={l} value={l}>{l.toUpperCase()}</option>
              ))}
            </select>
            <select
              value={editorTheme}
              onChange={(e) => setEditorTheme(e.target.value as "vs-dark" | "light")}
              aria-label="Editor theme"
              className="h-8 rounded-md border border-input bg-surface px-2 text-xs text-foreground"
            >
              <option value="vs-dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={isRunningCode} onClick={() => void execute("run")}>
              {isRunningCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Run Code
            </Button>
            <Button type="button" variant="forest" size="sm" disabled={isSubmitting} onClick={() => void execute("submit")}>
              {isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Submit Code
            </Button>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-border">
          <MonacoEditor
            height={isMobileViewport ? "260px" : "300px"}
            language={LANG_TO_MONACO[language] ?? "plaintext"}
            theme={editorTheme}
            value={code}
            onChange={handleEditorChange}
            options={editorOptions}
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <div className="mb-1 text-[11px] font-medium text-muted-foreground">Custom Input</div>
            <Textarea rows={3} value={customInput} onChange={(e) => setCustomInput(e.target.value)} className="font-mono text-xs" />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Output Console</span>
              {verdict && (
                <span className={`inline-flex items-center gap-1 font-semibold capitalize ${verdict === "accepted" ? "text-success" : "text-destructive"}`}>
                  {verdict === "accepted" ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                  {verdict.replace(/_/g, " ")}
                  {testSummary ? ` (${testSummary.passed}/${testSummary.total})` : ""}
                </span>
              )}
            </div>
            <pre className="h-[74px] overflow-auto rounded-md border border-border bg-background p-2 font-mono text-[11px] text-foreground">
              {output || "Run or submit your code to see output here."}
            </pre>
          </div>
        </div>

        {history.length > 0 && (
          <div className="rounded-md border border-border bg-background/50 p-2.5 text-[11px]">
            <div className="mb-1.5 font-semibold text-muted-foreground">Submission History</div>
            <div className="space-y-1">
              {history.map((h) => (
                <div key={h.id} className="flex items-center justify-between gap-2">
                  <span className="capitalize font-medium text-foreground">{h.verdict.replace(/_/g, " ")}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {h.language.toUpperCase()} &middot; {h.passed}/{h.total} cases &middot; {h.at}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
