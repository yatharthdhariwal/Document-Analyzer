import React, { useEffect, useState } from "react";
import { Check, Moon, Save, Sun } from "lucide-react";
import { api } from "../api/client";
import { Badge, Button, Card } from "../components/ui";

export function SettingsPage({
  darkMode,
  onToggleTheme,
}: {
  darkMode: boolean;
  onToggleTheme: () => void;
}) {
  const [cfg, setCfg] = useState<Record<string, any> | null>(null);
  const [llmProvider, setLlmProvider] = useState("openai");
  const [openaiModel, setOpenaiModel] = useState("gpt-4o-mini");
  const [localModel, setLocalModel] = useState("llama3.2");
  const [ocrEngine, setOcrEngine] = useState("auto");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.getSettings().then((s) => {
      setCfg(s);
      setLlmProvider(String(s.llm_provider || "openai"));
      setOpenaiModel(String(s.openai_model || "gpt-4o-mini"));
      setLocalModel(String(s.local_llm_model || "llama3.2"));
      setOcrEngine(String(s.ocr_engine || "auto"));
    });
  }, []);

  const handleSave = async () => {
    const updated = await api.updateSettings({
      llm_provider: llmProvider,
      openai_model: openaiModel,
      local_llm_model: localModel,
      ocr_engine: ocrEngine,
    });
    setCfg(updated);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold">Platform Settings</h1>
        <p className="text-xs text-slate-500">
          Configure UI appearance, LLM providers, OCR engines, and inspect active ML backends.
        </p>
      </div>

      <Card>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold">Appearance Theme</h3>
            <p className="text-xs text-slate-500">Switch between dark and light enterprise interface</p>
          </div>
          <Button variant="secondary" onClick={onToggleTheme}>
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {darkMode ? "Light Mode" : "Dark Mode"}
          </Button>
        </div>
      </Card>

      <Card className="space-y-4">
        <h3 className="text-sm font-semibold">AI, LLM & OCR Configuration</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium text-slate-500">LLM Provider</label>
            <select
              value={llmProvider}
              onChange={(e) => setLlmProvider(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="openai">OpenAI API (Env Key)</option>
              <option value="local">Local OpenAI-Compatible (Ollama/vLLM)</option>
              <option value="none">Offline Extractive RAG Only</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500">OCR Engine</label>
            <select
              value={ocrEngine}
              onChange={(e) => setOcrEngine(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="auto">Auto (RapidOCR ONNX / Tesseract)</option>
              <option value="rapidocr">RapidOCR ONNX</option>
              <option value="tesseract">Tesseract OCR</option>
              <option value="none">Disabled</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500">OpenAI Model</label>
            <input
              value={openaiModel}
              onChange={(e) => setOpenaiModel(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500">Local LLM Model</label>
            <input
              value={localModel}
              onChange={(e) => setLocalModel(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant={cfg?.openai_configured ? "success" : "warning"}>
              {cfg?.openai_configured ? "OPENAI_API_KEY Set" : "No API Key (Extractive Fallback Active)"}
            </Badge>
            <Badge variant="info">Embedder: {String(cfg?.embedding_backend || "...")}</Badge>
          </div>
          <Button onClick={handleSave}>
            {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saved ? "Saved" : "Save Settings"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
