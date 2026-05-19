import { useState, useRef, useCallback, useEffect } from "react";
import { useLocation } from "wouter";
import { useAnalyzeData, type AnalyzeInputPlan } from "@workspace/api-client-react";
import { getStoredUser, clearStoredUser } from "@/lib/user-store";
import {
  parseFile,
  exportCSV,
  exportExcel,
  computeMemorySize,
  missingPercent,
  type ParsedFile,
  type ColumnInfo,
} from "@/lib/file-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import {
  Upload,
  Loader2,
  BarChart3,
  Download,
  Trash2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle,
  XCircle,
  ExternalLink,
  LogOut,
} from "lucide-react";

interface AuditEntry {
  id: number;
  query: string;
  timestamp: Date;
  status: "success" | "error";
  rowsBefore: number;
  rowsAfter: number;
}

interface ChartConfig {
  type: string;
  title: string;
  labels: string[];
  datasets: Array<{
    label: string;
    data: number[];
    backgroundColor?: string;
    borderColor?: string;
  }>;
}

const PLAN_LABELS: Record<string, string> = {
  free_trial: "Free Trial",
  basic: "Basic",
  premium: "Premium",
  pro: "Pro",
  none: "No Plan",
};

const CHART_COLORS = ["#00d4aa", "#38bdf8", "#a78bfa", "#fbbf24", "#f472b6"];

const MAX_REQUESTS = 50;

export default function App() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const user = getStoredUser();

  const [apiKey, setApiKey] = useState("");
  const [file, setFile] = useState<ParsedFile | null>(null);
  const [currentRows, setCurrentRows] = useState<Record<string, unknown>[]>([]);
  const [currentColumns, setCurrentColumns] = useState<ColumnInfo[]>([]);
  const [query, setQuery] = useState("");
  const [showAllRows, setShowAllRows] = useState(false);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [requestCount, setRequestCount] = useState(0);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [chartConfig, setChartConfig] = useState<ChartConfig | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const auditIdRef = useRef(0);

  const analyze = useAnalyzeData();

  useEffect(() => {
    if (!user) setLocation("/");
    if (user?.trial_expired) setLocation("/pricing");
  }, []);

  const handleFileChange = useCallback(async (f: File) => {
    if (f.size > 10 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max file size is 10MB.", variant: "destructive" });
      return;
    }
    if (!f.name.endsWith(".csv") && !f.name.endsWith(".xlsx") && !f.name.endsWith(".xls")) {
      toast({ title: "Unsupported file", description: "Please upload a .csv or .xlsx file.", variant: "destructive" });
      return;
    }
    setParsing(true);
    try {
      const parsed = await parseFile(f);
      setFile(parsed);
      setCurrentRows(parsed.rows);
      setCurrentColumns(parsed.columns);
      setResultMessage(null);
      setChartConfig(null);
      toast({ title: "File loaded", description: `${parsed.rows.length} rows, ${parsed.columns.length} columns` });
    } catch {
      toast({ title: "Parse error", description: "Could not read the file.", variant: "destructive" });
    } finally {
      setParsing(false);
    }
  }, [toast]);

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFileChange(f);
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) handleFileChange(f);
  }

  function resetSession() {
    setFile(null);
    setCurrentRows([]);
    setCurrentColumns([]);
    setQuery("");
    setResultMessage(null);
    setChartConfig(null);
    setAudit([]);
    setRequestCount(0);
  }

  function handleLogout() {
    clearStoredUser();
    setLocation("/");
  }

  async function handleAnalyze() {
    if (!user) return;
    if (!apiKey.trim()) {
      toast({ title: "API key required", description: "Enter your Gemini API key in the sidebar.", variant: "destructive" });
      return;
    }
    if (!query.trim()) {
      toast({ title: "Query required", description: "Type a command before running.", variant: "destructive" });
      return;
    }
    if (!file) {
      toast({ title: "No file", description: "Upload a file first.", variant: "destructive" });
      return;
    }
    if (requestCount >= MAX_REQUESTS) {
      toast({ title: "Session limit reached", description: `Max ${MAX_REQUESTS} requests per session.`, variant: "destructive" });
      return;
    }

    const rowsBefore = currentRows.length;

    analyze.mutate(
      {
        data: {
          fileContent: file.fileContent,
          fileName: file.fileName,
          query: query.trim(),
          plan: user.plan_type as AnalyzeInputPlan,
          apiKey: apiKey.trim(),
          currentData: currentRows as Record<string, unknown>[],
          columns: currentColumns,
        },
      },
      {
        onSuccess: (result) => {
          setRequestCount((c) => c + 1);
          const rowsAfter = result.type === "transform" && result.data ? (result.data as unknown[]).length : rowsBefore;

          if (result.type === "transform" && result.data) {
            setCurrentRows(result.data as Record<string, unknown>[]);
            setResultMessage(result.message ?? "Data transformed successfully.");
            setChartConfig(null);
          } else if (result.type === "visualization" && result.chartConfig) {
            setChartConfig(result.chartConfig as ChartConfig);
            setResultMessage(result.message ?? null);
          } else if (result.type === "message") {
            setResultMessage(result.message ?? "");
            setChartConfig(null);
          }

          auditIdRef.current += 1;
          setAudit((prev) => [
            { id: auditIdRef.current, query: query.trim(), timestamp: new Date(), status: "success", rowsBefore, rowsAfter },
            ...prev,
          ]);
          setQuery("");
        },
        onError: (err) => {
          setRequestCount((c) => c + 1);
          const msg = err instanceof Error ? err.message : "AI request failed";
          toast({ title: "Analysis failed", description: msg, variant: "destructive" });
          auditIdRef.current += 1;
          setAudit((prev) => [
            { id: auditIdRef.current, query: query.trim(), timestamp: new Date(), status: "error", rowsBefore, rowsAfter: rowsBefore },
            ...prev,
          ]);
        },
      }
    );
  }

  const previewRows = showAllRows ? currentRows : currentRows.slice(0, 5);
  const memSize = currentRows.length ? computeMemorySize(currentRows) : null;
  const missingPct = currentRows.length ? missingPercent(currentRows, currentColumns) : null;
  const canViz = user?.plan_type === "free_trial" || user?.plan_type === "pro";
  const canVoice = user?.plan_type === "free_trial" || user?.plan_type === "premium" || user?.plan_type === "pro";

  function renderChart() {
    if (!chartConfig) return null;
    const data = chartConfig.labels.map((label, i) => {
      const point: Record<string, unknown> = { name: label };
      chartConfig.datasets.forEach((ds) => {
        point[ds.label] = ds.data[i] ?? 0;
      });
      return point;
    });

    const t = chartConfig.type.toLowerCase();

    if (t === "pie" || t === "doughnut") {
      const pieData = chartConfig.labels.map((label, i) => ({
        name: label,
        value: chartConfig.datasets[0]?.data[i] ?? 0,
      }));
      return (
        <ResponsiveContainer width="100%" height={320}>
          <PieChart>
            <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={120} innerRadius={t === "doughnut" ? 60 : 0} label>
              {pieData.map((_, i) => (
                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      );
    }

    if (t === "line") {
      return (
        <ResponsiveContainer width="100%" height={320}>
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(215 20% 16%)" />
            <XAxis dataKey="name" tick={{ fill: "hsl(215 15% 50%)", fontSize: 12 }} />
            <YAxis tick={{ fill: "hsl(215 15% 50%)", fontSize: 12 }} />
            <Tooltip contentStyle={{ backgroundColor: "hsl(215 25% 10%)", border: "1px solid hsl(215 20% 16%)", borderRadius: 6 }} />
            <Legend />
            {chartConfig.datasets.map((ds, i) => (
              <Line key={ds.label} type="monotone" dataKey={ds.label} stroke={ds.borderColor ?? CHART_COLORS[i % CHART_COLORS.length]} strokeWidth={2} dot={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      );
    }

    return (
      <ResponsiveContainer width="100%" height={320}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(215 20% 16%)" />
          <XAxis dataKey="name" tick={{ fill: "hsl(215 15% 50%)", fontSize: 12 }} />
          <YAxis tick={{ fill: "hsl(215 15% 50%)", fontSize: 12 }} />
          <Tooltip contentStyle={{ backgroundColor: "hsl(215 25% 10%)", border: "1px solid hsl(215 20% 16%)", borderRadius: 6 }} />
          <Legend />
          {chartConfig.datasets.map((ds, i) => (
            <Bar key={ds.label} dataKey={ds.label} fill={ds.backgroundColor ?? CHART_COLORS[i % CHART_COLORS.length]} radius={[3, 3, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar */}
      <aside className="w-64 border-r border-border bg-sidebar flex flex-col flex-shrink-0">
        {/* Brand */}
        <div className="px-5 py-4 border-b border-sidebar-border flex items-center gap-2">
          <div className="w-7 h-7 rounded bg-primary flex items-center justify-center">
            <BarChart3 className="w-4 h-4 text-primary-foreground" />
          </div>
          <span className="font-mono font-bold text-sidebar-foreground tracking-tight">NEXUS</span>
        </div>

        {/* User + Plan */}
        {user && (
          <div className="px-5 py-3 border-b border-sidebar-border">
            <p className="text-xs text-sidebar-foreground font-medium truncate" data-testid="text-user-email">{user.email}</p>
            <span className="inline-block mt-1 px-2 py-0.5 rounded text-xs font-mono bg-primary/15 text-primary">
              {PLAN_LABELS[user.plan_type] ?? user.plan_type}
            </span>
          </div>
        )}

        {/* API Key */}
        <div className="px-5 py-4 border-b border-sidebar-border">
          <label className="text-xs text-muted-foreground font-mono block mb-1.5">GEMINI API KEY</label>
          <Input
            data-testid="input-api-key"
            type="password"
            placeholder="AIza..."
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            className="text-xs h-8 bg-background border-sidebar-border"
          />
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 mt-1.5 text-xs text-muted-foreground hover:text-primary transition-colors"
          >
            Get free key <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Requests */}
        <div className="px-5 py-3 border-b border-sidebar-border">
          <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
            <span className="font-mono">REQUESTS</span>
            <span data-testid="text-request-count">{requestCount} / {MAX_REQUESTS}</span>
          </div>
          <div className="h-1 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${(requestCount / MAX_REQUESTS) * 100}%` }}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="px-5 py-4 border-b border-sidebar-border space-y-2">
          <Button
            data-testid="button-reset-session"
            variant="secondary"
            size="sm"
            className="w-full text-xs font-mono"
            onClick={resetSession}
          >
            <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Reset Session
          </Button>
          <Button
            data-testid="button-change-plan"
            variant="secondary"
            size="sm"
            className="w-full text-xs font-mono"
            onClick={() => setLocation("/pricing")}
          >
            Change Plan
          </Button>
          <Button
            data-testid="button-logout"
            variant="secondary"
            size="sm"
            className="w-full text-xs font-mono"
            onClick={handleLogout}
          >
            <LogOut className="w-3.5 h-3.5 mr-1.5" /> Sign out
          </Button>
        </div>

        {/* Audit trail */}
        <div className="px-5 py-3 flex-1 overflow-y-auto">
          <p className="text-xs font-mono text-muted-foreground mb-2">HISTORY</p>
          {audit.length === 0 && (
            <p className="text-xs text-muted-foreground italic">No commands yet.</p>
          )}
          <div className="space-y-2">
            {audit.map((entry) => (
              <div key={entry.id} className="rounded border border-border bg-card p-2">
                <div className="flex items-start gap-1.5">
                  {entry.status === "success" ? (
                    <CheckCircle className="w-3 h-3 text-primary mt-0.5 flex-shrink-0" />
                  ) : (
                    <XCircle className="w-3 h-3 text-destructive mt-0.5 flex-shrink-0" />
                  )}
                  <p className="text-xs text-foreground line-clamp-2 leading-relaxed">{entry.query}</p>
                </div>
                <p className="text-xs text-muted-foreground mt-1 font-mono">
                  {entry.rowsBefore} → {entry.rowsAfter} rows
                </p>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto p-6 space-y-6 min-w-0">

        {/* File Upload */}
        {!file ? (
          <div
            data-testid="zone-upload"
            className={`rounded-xl border-2 border-dashed p-16 flex flex-col items-center justify-center cursor-pointer transition-colors ${
              isDragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-card"
            }`}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={handleInputChange}
            />
            {parsing ? (
              <Loader2 className="w-10 h-10 text-primary animate-spin mb-4" />
            ) : (
              <Upload className="w-10 h-10 text-muted-foreground mb-4" />
            )}
            <p className="text-sm font-medium text-foreground mb-1">
              {parsing ? "Parsing file..." : "Drop your spreadsheet here"}
            </p>
            <p className="text-xs text-muted-foreground">CSV or Excel (.xlsx) &mdash; up to 10MB</p>
          </div>
        ) : (
          <>
            {/* Dataset Overview */}
            <section>
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="font-mono text-xs text-muted-foreground">DATASET</h2>
                  <p className="text-sm font-semibold text-foreground">{file.fileName}</p>
                </div>
                <Button
                  data-testid="button-remove-file"
                  variant="secondary"
                  size="sm"
                  className="text-xs"
                  onClick={resetSession}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" /> Remove
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
                {[
                  { label: "ROWS", value: currentRows.length.toLocaleString() },
                  { label: "COLUMNS", value: currentColumns.length.toLocaleString() },
                  { label: "MISSING", value: missingPct ?? "—" },
                  { label: "SIZE", value: memSize ?? "—" },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border border-border bg-card p-3">
                    <p className="text-xs font-mono text-muted-foreground mb-1">{m.label}</p>
                    <p className="text-lg font-bold text-foreground font-mono" data-testid={`metric-${m.label.toLowerCase()}`}>{m.value}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {currentColumns.map((col) => (
                  <span
                    key={col.name}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-border bg-card text-xs text-foreground font-mono"
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${col.type === "number" ? "bg-chart-1" : col.type === "date" ? "bg-chart-2" : "bg-chart-3"}`} />
                    {col.name}
                  </span>
                ))}
              </div>
            </section>

            {/* Data Preview */}
            <section>
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-mono text-xs text-muted-foreground">DATA PREVIEW</h2>
                {currentRows.length > 5 && (
                  <button
                    data-testid="button-toggle-rows"
                    className="text-xs text-primary hover:underline flex items-center gap-1"
                    onClick={() => setShowAllRows((v) => !v)}
                  >
                    {showAllRows ? <><ChevronUp className="w-3.5 h-3.5" /> Show less</> : <><ChevronDown className="w-3.5 h-3.5" /> Show all {currentRows.length} rows</>}
                  </button>
                )}
              </div>
              <div className="rounded-lg border border-border overflow-auto max-h-72">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted">
                      {currentColumns.map((col) => (
                        <th key={col.name} className="px-3 py-2 text-left font-mono text-muted-foreground whitespace-nowrap">
                          {col.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row, i) => (
                      <tr key={i} className="border-b border-border hover:bg-card transition-colors">
                        {currentColumns.map((col) => (
                          <td key={col.name} className="px-3 py-2 text-foreground whitespace-nowrap max-w-xs truncate">
                            {row[col.name] === null || row[col.name] === undefined ? (
                              <span className="text-muted-foreground italic">null</span>
                            ) : (
                              String(row[col.name])
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Command Interface */}
            <section>
              <h2 className="font-mono text-xs text-muted-foreground mb-2">AI COMMAND</h2>
              {!canViz && (
                <div className="flex items-start gap-2 rounded-lg border border-border bg-card p-3 mb-3 text-xs text-muted-foreground">
                  <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                  <span>Charts are not available on the {PLAN_LABELS[user?.plan_type ?? ""]} plan. Upgrade to Pro to visualize data.</span>
                </div>
              )}
              {!canVoice && (
                <div className="flex items-start gap-2 rounded-lg border border-border bg-card p-3 mb-3 text-xs text-muted-foreground">
                  <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                  <span>Voice commands are not available on the {PLAN_LABELS[user?.plan_type ?? ""]} plan. Upgrade to Premium or Pro.</span>
                </div>
              )}
              <div className="flex gap-3">
                <Textarea
                  data-testid="textarea-query"
                  placeholder='e.g. "Filter rows where Revenue > 10000" or "Show me a bar chart of Sales by Region"'
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleAnalyze();
                  }}
                  rows={3}
                  className="flex-1 resize-none bg-card border-border text-sm text-foreground font-mono placeholder:text-muted-foreground placeholder:font-sans"
                  disabled={analyze.isPending}
                />
                <Button
                  data-testid="button-analyze"
                  onClick={handleAnalyze}
                  disabled={analyze.isPending || !query.trim()}
                  className="self-end font-mono text-sm h-10 px-5"
                >
                  {analyze.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    "Run"
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground mt-1.5">
                Ctrl+Enter to run
              </p>
            </section>

            {/* Results */}
            {(resultMessage || chartConfig) && (
              <section>
                <h2 className="font-mono text-xs text-muted-foreground mb-2">RESULT</h2>

                {resultMessage && (
                  <div className="rounded-lg border border-border bg-card p-4 mb-4">
                    <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap" data-testid="text-result-message">
                      {resultMessage}
                    </p>
                  </div>
                )}

                {chartConfig && (
                  <div className="rounded-lg border border-border bg-card p-4 mb-4">
                    <h3 className="font-mono text-xs text-muted-foreground mb-4">{chartConfig.title}</h3>
                    {renderChart()}
                  </div>
                )}

                {/* Updated data preview after transform */}
                {!chartConfig && currentRows.length > 0 && (
                  <div className="rounded-lg border border-border overflow-auto max-h-64">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border bg-muted">
                          {currentColumns.map((col) => (
                            <th key={col.name} className="px-3 py-2 text-left font-mono text-muted-foreground whitespace-nowrap">
                              {col.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {currentRows.slice(0, 10).map((row, i) => (
                          <tr key={i} className="border-b border-border hover:bg-muted/50 transition-colors">
                            {currentColumns.map((col) => (
                              <td key={col.name} className="px-3 py-2 text-foreground whitespace-nowrap max-w-xs truncate">
                                {row[col.name] === null || row[col.name] === undefined ? (
                                  <span className="text-muted-foreground italic">null</span>
                                ) : (
                                  String(row[col.name])
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* Export */}
            <section>
              <h2 className="font-mono text-xs text-muted-foreground mb-2">EXPORT</h2>
              <div className="flex gap-3">
                <Button
                  data-testid="button-export-csv"
                  variant="secondary"
                  size="sm"
                  className="font-mono text-xs"
                  onClick={() => exportCSV(currentRows, file?.fileName ?? "data")}
                  disabled={!currentRows.length}
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" /> Export CSV
                </Button>
                <Button
                  data-testid="button-export-excel"
                  variant="secondary"
                  size="sm"
                  className="font-mono text-xs"
                  onClick={() => exportExcel(currentRows, file?.fileName ?? "data")}
                  disabled={!currentRows.length}
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" /> Export Excel
                </Button>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
