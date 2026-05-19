import { Router } from "express";
import { GoogleGenAI } from "@google/genai";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { AnalyzeDataBody } from "@workspace/api-zod";

const router = Router();

const PLANS_WITH_VIZ = new Set(["free_trial", "pro"]);

function inferColumnType(values: unknown[]): string {
  const nonNull = values.filter((v) => v !== null && v !== undefined && v !== "");
  if (nonNull.length === 0) return "string";
  if (nonNull.every((v) => !isNaN(Number(v)))) return "number";
  if (nonNull.every((v) => !isNaN(Date.parse(String(v))))) return "date";
  return "string";
}

function buildColumnSummary(
  columns: Array<{ name: string; type: string; nullCount: number; sample: unknown[] }>
): string {
  return columns
    .map((c) => {
      const samples = c.sample.slice(0, 5).join(", ");
      return `- \`${c.name}\` (${c.type}, ${c.nullCount} nulls) — samples: ${samples}`;
    })
    .join("\n");
}

function parseFileContent(fileContent: string, fileName: string): unknown[] {
  const buf = Buffer.from(fileContent, "base64");
  if (fileName.endsWith(".csv")) {
    const text = buf.toString("utf-8");
    const result = Papa.parse(text, { header: true, dynamicTyping: true, skipEmptyLines: true });
    return result.data as unknown[];
  } else {
    const wb = XLSX.read(buf, { type: "buffer", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json(ws) as unknown[];
  }
}

router.post("/", async (req, res) => {
  const parsed = AnalyzeDataBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body", details: parsed.error.issues });
  }

  const { fileContent, fileName, query, plan, apiKey, currentData, columns } = parsed.data;

  const canViz = PLANS_WITH_VIZ.has(plan);

  // Parse file if provided; otherwise use currentData
  let data: unknown[] = currentData as unknown[];
  if (fileContent && fileName) {
    try {
      data = parseFileContent(fileContent, fileName);
    } catch (e) {
      return res.status(400).json({ error: "Failed to parse file" });
    }
  }

  const sampleRows = data.slice(0, 5);
  const colSummary = buildColumnSummary(columns as Array<{ name: string; type: string; nullCount: number; sample: unknown[] }>);

  const vizInstructions = canViz
    ? `If the user asks for a chart or visualization, respond with JSON:
{
  "type": "visualization",
  "chartConfig": {
    "type": "bar"|"line"|"pie"|"doughnut"|"scatter",
    "title": "chart title",
    "labels": ["label1", "label2", ...],
    "datasets": [{ "label": "series name", "data": [n1, n2, ...], "backgroundColor": "#00d4aa", "borderColor": "#00d4aa" }]
  },
  "message": "optional explanation"
}`
    : `Do NOT generate charts or visualizations — the user's plan (${plan}) does not include this feature. If they ask for a chart, set type to "message" and politely explain they need to upgrade to Pro.`;

  const prompt = `You are a senior data analyst AI. The user has a dataset with ${data.length} rows.

COLUMNS:
${colSummary}

SAMPLE DATA (first 5 rows):
${JSON.stringify(sampleRows, null, 2)}

USER QUERY: ${query}

You must respond with ONLY valid JSON in one of these formats:

1. For data transformations (filter, sort, add column, aggregate, etc.):
{
  "type": "transform",
  "data": [ ...full array of transformed rows... ],
  "message": "brief description of what was done"
}

2. ${vizInstructions}

3. For text analysis or explanations (summary statistics, insights, etc.):
{
  "type": "message",
  "message": "your analysis or explanation here"
}

RULES:
- Return ONLY the JSON object, no markdown, no explanation outside the JSON
- For transforms, include ALL rows in the data array (not just a sample)
- Keep column names exactly as they appear in the schema
- For numeric operations, ensure values are numbers not strings
- If uncertain which format fits, use "message" type`;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-lite-preview-06-17",
      contents: prompt,
    });

    const rawText = response.text ?? "";

    // Strip markdown fences if present
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```\s*$/, "")
      .trim();

    let result: unknown;
    try {
      result = JSON.parse(cleaned);
    } catch {
      // If parsing fails, return as a message
      return res.json({ type: "message", message: rawText });
    }

    return res.json(result);
  } catch (err: unknown) {
    req.log.error(err, "gemini api error");
    const message = err instanceof Error ? err.message : "AI request failed";
    return res.status(500).json({ error: message });
  }
});

export default router;
