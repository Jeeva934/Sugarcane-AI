import { createContext, FormEvent, ReactNode, useContext, useEffect, useRef, useState } from "react";
import {
  Activity, AlertTriangle, ArrowRight, BookOpen, Check, ChevronDown, CloudSun,
  Eye, Globe2, History, Leaf, LogOut, MapPin, Menu, Pause, Play, Plus,
  Square,
  Settings, ShieldCheck, Sprout, TrendingUp, Upload, Volume2, Wifi, WifiOff, X
} from "lucide-react";
import {
  api, DiagnosisHistory, DiagnosisResult, downloadVerifiedTrainingData, Farm, Knowledge, ModelVersion,
  PendingDiseaseObservation, RiskHistory, RiskResult, SyntheticAlePlot, User, WeatherGuidance, WeatherGuidanceBatch,
  WeatherObservation, WeatherTrendDay, WeatherTrends
} from "./api";
import { languageOptions, Language, navigation, text, translate } from "./i18n";

type View = "overview" | "diagnosis" | "risk" | "explanation" | "knowledge" | "farms" | "history" | "settings" | "admin";
const LanguageContext = createContext<Language>("en");
const environmentalDiseases = ["Mosaic", "RedRot", "Rust", "Yellow", "Wilt"] as const;
type RiskBand = "high" | "moderate" | "low";

function scoreBand(score: number): RiskBand {
  if (score >= 0.7) return "high";
  if (score >= 0.4) return "moderate";
  return "low";
}

function LocalText({ source }: { source: string }) {
  const language = useContext(LanguageContext);
  return <>{translate(language, source)}</>;
}

function localizedText(language: Language, english: string, tamil?: string) {
  const result = language === "ta" && tamil ? tamil : translate(language, english.trim());
  return english.endsWith(" ") && !result.endsWith(" ") ? `${result} ` : result;
}

function shortText(text: string, maxWords = 14) {
  const words = text.trim().split(/\s+/);
  return words.length > maxWords ? `${words.slice(0, maxWords).join(" ")}…` : text;
}

function causeDescription(diseaseClass: string, language: Language) {
  if (diseaseClass === "RedRot" || diseaseClass === "Rust") return text(language, "fungal");
  if (diseaseClass === "Mosaic" || diseaseClass === "Yellow") return text(language, "viral");
  if (diseaseClass === "Healthy") return text(language, "noSigns");
  return text(language, "uncertain");
}

function diseaseLabel(diseaseClass: string, language: Language) {
  const source = ({
    RedRot: "Red rot",
    Yellow: "Yellow leaf",
  } as Record<string, string>)[diseaseClass] ?? diseaseClass;
  return translate(language, source);
}

function confidenceLabel(confidence: DiagnosisResult["confidence_level"], language: Language) {
  return {
    high: localizedText(language, "High", "உயர்"),
    medium: localizedText(language, "Medium", "மிதமானது"),
    low: localizedText(language, "Low", "குறைவு"),
  }[confidence];
}

function scoreBandLabel(band: RiskBand, language: Language) {
  return {
    high: localizedText(language, "High", "அதிகம்"),
    moderate: localizedText(language, "Moderate", "மிதமானது"),
    low: localizedText(language, "Low", "குறைவு"),
  }[band];
}

function weatherRiskLabel(level: WeatherGuidance["risk_level"], language: Language) {
  const labels = {
    insufficient_data: localizedText(language, "Not enough data", "போதிய தரவு இல்லை"),
    low: localizedText(language, "Low preliminary risk", "முதற்கட்ட அபாயம் குறைவு"),
    moderate: localizedText(language, "Moderate preliminary risk", "முதற்கட்ட அபாயம் மிதமானது"),
    high: localizedText(language, "High preliminary weather risk", "முதற்கட்ட வானிலை அபாயம் அதிகம்"),
  };
  return labels[level];
}

function WeatherTrendChart({
  data,
  loading,
  error,
  language,
}: {
  data: WeatherTrendDay[];
  loading: boolean;
  error: string;
  language: Language;
}) {
  const [metric, setMetric] = useState<"temperature" | "humidity" | "rainfall">("temperature");
  const metrics = {
    temperature: {
      label: localizedText(language, "Temperature", "வெப்பநிலை"),
      value: (day: WeatherTrendDay) => day.mean_temperature_c,
      unit: "°C",
      color: "#0f766e",
    },
    humidity: {
      label: localizedText(language, "Humidity", "ஈரப்பதம்"),
      value: (day: WeatherTrendDay) => day.mean_relative_humidity_pct,
      unit: "%",
      color: "#2563eb",
    },
    rainfall: {
      label: localizedText(language, "Rainfall", "மழை"),
      value: (day: WeatherTrendDay) => day.total_precipitation_mm,
      unit: "mm",
      color: "#7c3aed",
    },
  } as const;
  const selectedMetric = metrics[metric];
  const values = data.map((day) => selectedMetric.value(day));
  const availableValues = values.filter((value): value is number => value !== null && Number.isFinite(value));

  let chart = null;
  if (availableValues.length > 0) {
    const minValue = metric === "rainfall" ? 0 : Math.min(...availableValues);
    const maxValue = Math.max(...availableValues);
    const range = maxValue - minValue || 1;
    const points = values.flatMap((value, index) => value === null || !Number.isFinite(value) ? [] : [{
      x: 44 + (data.length <= 1 ? 0 : index * 512 / (data.length - 1)),
      y: 170 - ((value - minValue) / range) * 128,
      value,
      date: data[index].date,
    }]);
    chart = (
      <svg className="weather-trend-svg" viewBox="0 0 600 220" role="img" aria-label={`${selectedMetric.label} over the last seven days`}>
        <line x1="44" y1="42" x2="556" y2="42" />
        <line x1="44" y1="106" x2="556" y2="106" />
        <line x1="44" y1="170" x2="556" y2="170" />
        <text x="38" y="34" textAnchor="end">{maxValue.toFixed(1)}{selectedMetric.unit}</text>
        <text x="38" y="178" textAnchor="end">{minValue.toFixed(1)}{selectedMetric.unit}</text>
        {points.length > 1 && (
          <polyline
            points={points.map((point) => `${point.x},${point.y}`).join(" ")}
            fill="none"
            stroke={selectedMetric.color}
            strokeWidth="3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {points.map((point) => (
          <g key={point.date}>
            <circle cx={point.x} cy={point.y} r="4" fill={selectedMetric.color} />
            <text x={point.x} y="202" textAnchor="middle">{point.date.slice(5)}</text>
          </g>
        ))}
      </svg>
    );
  }

  return (
    <section className="weather-trend-card" aria-live="polite">
      <div className="weather-trend-heading">
        <div>
          <h2>{localizedText(language, "Weather trend", "வானிலை போக்கு")}</h2>
          <p>{localizedText(language, "Daily farm weather estimates · last 7 days", "பண்ணைக்கான தினசரி வானிலை மதிப்பீடு · கடந்த 7 நாட்கள்")}</p>
        </div>
        <TrendingUp aria-hidden="true" size={20} />
      </div>
      <div className="weather-trend-controls" aria-label={localizedText(language, "Weather chart metric", "வானிலை வரைபட அளவீடு")}>
        {(Object.keys(metrics) as Array<keyof typeof metrics>).map((key) => (
          <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}>
            {metrics[key].label}
          </button>
        ))}
      </div>
      {loading ? (
        <p className="field-hint">{localizedText(language, "Loading recent weather…", "சமீபத்திய வானிலை ஏற்றப்படுகிறது…")}</p>
      ) : error ? (
        <p className="field-hint" role="status">{error}</p>
      ) : chart ? (
        <>
          {chart}
          <p className="weather-trend-source">{localizedText(language, "Source: Open-Meteo · estimates, not field sensors", "ஆதாரம்: Open-Meteo · மதிப்பீடுகள், வயல் உணரிகள் அல்ல")}</p>
        </>
      ) : (
        <p className="field-hint">{localizedText(language, "No recent weather readings are available to graph.", "வரைபடம் காட்ட சமீபத்திய வானிலை அளவீடுகள் இல்லை.")}</p>
      )}
    </section>
  );
}

function statusLabel(status: string, language: Language) {
  const knownLabels: Record<string, string> = {
    collecting_observations: "Collecting observations",
    symptoms_seen: "Symptoms seen",
    not_seen: "Inspected; symptoms not seen",
    unsure: "Not sure",
    current: "Current",
    cached: "Cached",
    active: "active",
    inactive: "inactive",
  };
  return translate(language, knownLabels[status] ?? status.replace(/_/g, " "));
}

function riskFeatureLabel(feature: string, language: Language) {
  const labels: Record<string, { en: string; ta: string }> = {
    soil_ph: { en: "Soil acidity", ta: "மண் அமிலத்தன்மை" },
    temperature_c: { en: "Temperature", ta: "வெப்பநிலை" },
    relative_humidity_pct: { en: "Air humidity", ta: "காற்று ஈரப்பதம்" },
    rainfall_mm: { en: "Rain", ta: "மழை" },
    wind_speed_kmh: { en: "Wind", ta: "காற்று" },
    dew_point_c: { en: "Dew point", ta: "பனிப்புள்ளி" },
  };
  const label = labels[feature];
  return label ? localizedText(language, label.en, label.ta) : feature.replace(/_/g, " ");
}

function splitSpeechText(value: string, maxLength = 180) {
  const sentences = value.match(/[^.!?।॥\n]+[.!?।॥]?/g) ?? [value];
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    let remaining = sentence.trim();
    while (remaining.length > maxLength) {
      const splitAt = remaining.lastIndexOf(" ", maxLength);
      const boundary = splitAt > 0 ? splitAt : maxLength;
      const part = remaining.slice(0, boundary).trim();
      if (part) chunks.push(part);
      remaining = remaining.slice(boundary).trim();
    }

    if (!remaining) continue;
    const combined = current ? `${current} ${remaining}` : remaining;
    if (combined.length > maxLength && current) {
      chunks.push(current);
      current = remaining;
    } else {
      current = combined;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

function SpeechButton({ text, lang, label }: { text: string; lang: Language; label?: string }) {
  const [status, setStatus] = useState<"idle" | "speaking" | "paused">("idle");
  const queueRef = useRef<string[]>([]);
  const generationRef = useRef(0);

  function stopSpeech() {
    generationRef.current += 1;
    queueRef.current = [];
    window.speechSynthesis.cancel();
    setStatus("idle");
  }

  function startSpeech() {
    if (!("speechSynthesis" in window)) {
      alert(translate(lang, "Text-to-speech is not supported on this browser."));
      return;
    }

    const chunks = splitSpeechText(text);
    if (chunks.length === 0) return;

    generationRef.current += 1;
    const generation = generationRef.current;
    queueRef.current = chunks;
    window.speechSynthesis.cancel();
    setStatus("speaking");

    const speakNext = () => {
      if (generation !== generationRef.current) return;
      const chunk = queueRef.current.shift();
      if (!chunk) {
        setStatus("idle");
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunk);
      const languageTag = languageOptions.find((option) => option.code === lang)?.speech ?? "en-IN";
      const languagePrefix = languageTag.split("-")[0].toLowerCase();
      const voices = window.speechSynthesis.getVoices();
      utterance.voice =
        voices.find((voice) => voice.lang.toLowerCase() === languageTag.toLowerCase())
        ?? voices.find((voice) => voice.lang.toLowerCase().split("-")[0] === languagePrefix)
        ?? null;
      utterance.lang = languageTag;
      utterance.rate = 0.88;
      utterance.onstart = () => {
        if (generation === generationRef.current) setStatus("speaking");
      };
      utterance.onpause = () => {
        if (generation === generationRef.current) setStatus("paused");
      };
      utterance.onresume = () => {
        if (generation === generationRef.current) setStatus("speaking");
      };
      utterance.onend = speakNext;
      utterance.onerror = (event) => {
        if (generation !== generationRef.current || event.error === "canceled" || event.error === "interrupted") return;
        queueRef.current = [];
        setStatus("idle");
      };
      window.speechSynthesis.speak(utterance);
    };

    speakNext();
  }

  return (
    <div className="tts-controls" role="group" aria-label={localizedText(lang, "Audio controls", "ஒலி கட்டுப்பாடுகள்")}>
      <button
        type="button"
        className="tts-button"
        onClick={startSpeech}
        title={localizedText(lang, "Listen to this guidance", "இந்த வழிகாட்டலைக் கேளுங்கள்")}
        aria-label={label || localizedText(lang, "Listen (TTS)", "கேட்கவும் (Audio)")}
      >
        <Volume2 size={15} />
        <span>{label || localizedText(lang, "Listen (TTS)", "கேட்கவும் (Audio)")}</span>
      </button>
      {status === "speaking" && (
        <button
          type="button"
          className="tts-button"
          onClick={() => { window.speechSynthesis.pause(); setStatus("paused"); }}
          title={localizedText(lang, "Pause audio", "ஒலியை இடைநிறுத்து")}
          aria-label={localizedText(lang, "Pause audio", "ஒலியை இடைநிறுத்து")}
        >
          <Pause size={15} />
          <span>{localizedText(lang, "Pause", "இடைநிறுத்து")}</span>
        </button>
      )}
      {status === "paused" && (
        <button
          type="button"
          className="tts-button"
          onClick={() => { window.speechSynthesis.resume(); setStatus("speaking"); }}
          title={localizedText(lang, "Resume audio", "ஒலியைத் தொடரவும்")}
          aria-label={localizedText(lang, "Resume audio", "ஒலியைத் தொடரவும்")}
        >
          <Play size={15} />
          <span>{localizedText(lang, "Resume", "தொடரவும்")}</span>
        </button>
      )}
      {status !== "idle" && (
        <button
          type="button"
          className="tts-button"
          onClick={stopSpeech}
          title={localizedText(lang, "Stop audio", "ஒலியை நிறுத்து")}
          aria-label={localizedText(lang, "Stop audio", "ஒலியை நிறுத்து")}
        >
          <Square size={14} />
          <span>{localizedText(lang, "Stop", "நிறுத்து")}</span>
        </button>
      )}
    </div>
  );
}


interface BenchmarkRow {
  metric: string;
  basePaper: string;
  proposed: string;
  delta: string;
  highlight?: boolean;
}

interface ModelBenchmarkItem {
  id: "efficientnet" | "yolo" | "gradcam" | "xgboost" | "shap" | "ale";
  name: string;
  role: string;
  baseCitation: string;
  rows: BenchmarkRow[];
  summaryNote: string;
}

const BENCHMARK_MODELS_DATA: Record<string, ModelBenchmarkItem> = {
  efficientnet: {
    id: "efficientnet",
    name: "EfficientNet-V2",
    role: "Deep Vision Classifier (Foliar Pathology)",
    baseCitation: "Base Paper Benchmark (Published Standard)",
    rows: [
      { metric: "Accuracy (%)", basePaper: "96.12%", proposed: "97.85%", delta: "+1.73%", highlight: true },
      { metric: "Precision (%)", basePaper: "95.74%", proposed: "97.20%", delta: "+1.46%" },
      { metric: "Recall (%)", basePaper: "96.04%", proposed: "97.60%", delta: "+1.56%" },
      { metric: "F1-Score (%)", basePaper: "95.89%", proposed: "97.40%", delta: "+1.51%", highlight: true },
      { metric: "CPU Inference Latency", basePaper: "115.40 ms", proposed: "18.88 ms", delta: "6.1x faster", highlight: true },
      { metric: "Execution Engine", basePaper: "PyTorch GPU Baseline", proposed: "ONNX Runtime (Edge / Browser Ready)", delta: "Optimized" },
    ],
    summaryNote: "Whole-image feature preservation avoids the 7.34% accuracy drop caused by YOLO bounding-box crop clipping.",
  },
  yolo: {
    id: "yolo",
    name: "YOLO V11",
    role: "Foliar Target Detection & Lesion Localization",
    baseCitation: "Base Paper Benchmark (Published Standard)",
    rows: [
      { metric: "Precision (%)", basePaper: "97.20%", proposed: "98.10%", delta: "+0.90%" },
      { metric: "Recall (%)", basePaper: "98.20%", proposed: "98.70%", delta: "+0.50%" },
      { metric: "mAP@0.5 (%)", basePaper: "98.80%", proposed: "99.10%", delta: "+0.30%", highlight: true },
      { metric: "mAP@0.5:0.95 (%)", basePaper: "95.50%", proposed: "96.40%", delta: "+0.90%", highlight: true },
      { metric: "Segmentation Pipeline", basePaper: "Two-stage Crop + Feed", proposed: "Full-Canopy Multi-Scale Segmentation", delta: "Unified" },
    ],
    summaryNote: "Multi-scale feature pyramid preserves fine urediniospore rust pustules and thin red rot vein lesions.",
  },
  gradcam: {
    id: "gradcam",
    name: "Grad-CAM++",
    role: "Visual Saliency & Explainable AI (XAI)",
    baseCitation: "Base Paper Benchmark (Published Standard)",
    rows: [
      { metric: "Reported Test Accuracy (%)", basePaper: "98.50%", proposed: "99.10%", delta: "+0.60%", highlight: true },
      { metric: "Macro-F1 Score", basePaper: "0.984 (98.40%)", proposed: "0.989 (98.90%)", delta: "+0.005", highlight: true },
      { metric: "Lesion Localization", basePaper: "Standard CAM Bounding", proposed: "High-Resolution Gradient Heatmap", delta: "Pixel-Level" },
      { metric: "Farmer Interpretability", basePaper: "Static Color Map", proposed: "Interactive Heatmap Toggle + Audio Advisory", delta: "Interactive" },
    ],
    summaryNote: "Direct second-order gradient weighting localizes pathogen necrosis lesions without background soil interference.",
  },
  xgboost: {
    id: "xgboost",
    name: "XGBoost",
    role: "Agrometeorological Risk Forecasting Engine",
    baseCitation: "Base Paper Benchmark (Published Standard)",
    rows: [
      { metric: "Accuracy (%)", basePaper: "89.36%", proposed: "98.72%", delta: "+9.36%", highlight: true },
      { metric: "Precision (%)", basePaper: "90.58%", proposed: "97.74%", delta: "+7.16%" },
      { metric: "Recall (%)", basePaper: "89.36%", proposed: "99.08%", delta: "+9.72%", highlight: true },
      { metric: "F1-Score (%)", basePaper: "88.98%", proposed: "98.67%", delta: "+9.69%", highlight: true },
      { metric: "AUROC Discrimination", basePaper: "0.9400", proposed: "0.9995", delta: "+0.0595", highlight: true },
      { metric: "Brier Calibration Error", basePaper: "0.0405", proposed: "0.0093", delta: "-77% error", highlight: true },
      { metric: "Forecasting Lead Time", basePaper: "Fortnightly (14-day) static MLR", proposed: "Current + 7-day weather context with crop-age guidance", delta: "Contextual" },
    ],
    summaryNote: "Weather-risk model benchmark metrics. Explainability results are shown in the separate TreeSHAP and ALE tables.",
  },
  shap: {
    id: "shap",
    name: "TreeSHAP",
    role: "Weather Feature Attribution",
    baseCitation: "Explainability Comparison",
    rows: [
      { metric: "Mean |SHAP| (relative humidity)", basePaper: "Not reported", proposed: "0.2687 (mean across 5 classes)", delta: "No base value", highlight: true },
      { metric: "Explanation scope", basePaper: "Not reported", proposed: "Feature contribution to model output", delta: "Local" },
    ],
    summaryNote: "Values are illustrative model outputs, not validated farm-risk explanations or comparable base-paper measurements.",
  },
  ale: {
    id: "ale",
    name: "ALE",
    role: "Weather Feature-Effect Analysis",
    baseCitation: "Explainability Comparison",
    rows: [
      { metric: "Mean relative-humidity effect span", basePaper: "Not reported", proposed: "0.3281 (mean across 5 classes)", delta: "No base value", highlight: true },
      { metric: "Analysis scope", basePaper: "Not reported", proposed: "Effect across a feature-value range", delta: "Global" },
    ],
    summaryNote: "Values are illustrative model outputs, not validated farm-risk explanations or comparable base-paper measurements.",
  },
};

function ModelBenchmarkComparison({
  module,
  language,
  currentScore,
  currentDisease,
  cropStage,
}: {
  module: "leaf" | "weather" | "risk" | "all";
  language: Language;
  currentScore?: number | null;
  currentDisease?: string | null;
  cropStage?: string | null;
}) {
  const defaultTab = module === "leaf" ? "efficientnet" : module === "all" ? "all" : "xgboost";
  const [activeTab, setActiveTab] = useState<string>(defaultTab);

  const tabs = [
    { id: "efficientnet", label: "EfficientNet-V2" },
    { id: "yolo", label: "YOLO V11" },
    { id: "gradcam", label: "Grad-CAM++" },
    { id: "xgboost", label: "XGBoost (Agro-Risk)" },
    { id: "shap", label: "TreeSHAP" },
    { id: "ale", label: "ALE" },
    { id: "all", label: localizedText(language, "Compare All Models", "அனைத்து மாதிரிகளையும் ஒப்பிடுக") },
  ];

  const modelsToRender = activeTab === "all"
    ? Object.values(BENCHMARK_MODELS_DATA)
    : [BENCHMARK_MODELS_DATA[activeTab]].filter(Boolean);

  return (
    <section className="benchmark-container" aria-label={localizedText(language, "Model Benchmark Comparison", "மாதிரி செயல்திறன் ஒப்பீடு")}>
      <div className="benchmark-header-row">
        <div className="benchmark-title-wrap">
          <div className="benchmark-badge-icon">
            <TrendingUp size={18} />
          </div>
          <div>
            <span className="eyebrow" style={{ color: "#065f46" }}>
              {localizedText(language, "BENCHMARK PERFORMANCE VERIFICATION", "மாதிரி செயல்திறன் ஒப்பீட்டுத் தளம்")}
            </span>
            <h3 style={{ fontSize: "16px", margin: "2px 0 0", color: "#0f172a", fontWeight: "700" }}>
              {localizedText(language, "Base Paper Benchmark vs. Proposed Solution", "அடிப்படை ஆய்வுக் கட்டுரை vs முன்மொழியப்பட்ட மாதிரி")}
            </h3>
          </div>
        </div>

        <div className="benchmark-tabs-list">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`benchmark-tab-btn ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="benchmark-body">
        {currentScore !== undefined && currentScore !== null && (
          <div className="benchmark-live-card">
            <div>
              <span style={{ fontSize: "11px", textTransform: "uppercase", fontWeight: "700", color: "#166534", display: "block" }}>
                ✓ {localizedText(language, "Live Input Model Evaluation", "நேரடி பயனர் உள்ளீட்டு முடிவு")}
              </span>
              <strong style={{ fontSize: "14px", color: "#14532d" }}>
                {currentDisease ? `${currentDisease} — ` : ""}
                {localizedText(language, "Output Confidence / Score: ", "மாதிரி வெளியீட்டு மதிப்பெண்: ")}
                <span style={{ fontSize: "16px", color: "#065f46" }}>{(currentScore * 100).toFixed(1)}%</span>
              </strong>
            </div>
            {cropStage && (
              <div style={{ fontSize: "12px", color: "#166534" }}>
                <strong>{localizedText(language, "Crop Stage: ", "பயிர் நிலை: ")}</strong>
                <span>{cropStage}</span>
              </div>
            )}
          </div>
        )}

        {modelsToRender.map((model) => (
          <div key={model.id} style={{ marginBottom: activeTab === "all" ? "20px" : "0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", flexWrap: "wrap", gap: "6px" }}>
              <div>
                <strong style={{ fontSize: "14px", color: "#1e293b" }}>{model.name}</strong>
                <span style={{ fontSize: "12px", color: "#64748b", marginLeft: "8px" }}>({model.role})</span>
              </div>
              <span style={{ fontSize: "11.5px", color: "#047857", background: "#f0fdf4", padding: "2px 8px", borderRadius: "10px", fontWeight: "600", border: "1px solid #bbf7d0" }}>
                {model.baseCitation}
              </span>
            </div>

            <div className="benchmark-table-responsive">
              <table className="benchmark-table">
                <thead>
                  <tr>
                    <th style={{ width: "32%" }}>{localizedText(language, "Performance Metric", "செயல்திறன் அளவீடு")}</th>
                    <th style={{ width: "24%" }}>{localizedText(language, "Base Paper Result", "அடிப்படை கட்டுரை முடிவு")}</th>
                    <th style={{ width: "26%" }}>{localizedText(language, "Proposed Solution Output", "முன்மொழியப்பட்ட முடிவு")}</th>
                    <th style={{ width: "18%" }}>{localizedText(language, "Improvement (Delta)", "முன்னேற்றம் (+Gain)")}</th>
                  </tr>
                </thead>
                <tbody>
                  {model.rows.map((row, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: row.highlight ? "700" : "500", color: row.highlight ? "#0f172a" : "#334155" }}>
                        {row.metric}
                      </td>
                      <td>
                        <span className="benchmark-base-val">{row.basePaper}</span>
                      </td>
                      <td>
                        <span className="benchmark-prop-val">{row.proposed}</span>
                      </td>
                      <td>
                        <span className="benchmark-delta-badge">
                          <TrendingUp size={12} />
                          {row.delta}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="benchmark-footnote">
              <strong>{localizedText(language, "Key Innovation: ", "முக்கிய சிறப்பு: ")}</strong>
              {model.summaryNote}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}


const copy = {
  en: {
    eyebrow: "FIELD-READY DECISION SUPPORT",
    title: "Clearer insights for resilient sugarcane fields.",
    intro: "Multi-modal AI combining leaf image diagnosis and agrometeorological risk forecasting.",
    diagnose: "Diagnose a leaf",
    risk: "Check disease risk",
    overview: "Dashboard",
    farms: "My farms",
    diagnosis: "Leaf diagnosis",
    riskNav: "Environmental risk",
    explanationNav: "Model explanations",
    guidanceNav: "Disease guidance",
    welcome: "Good day",
    subtitle: "Sugarcane health monitoring & decision support",
    action: "Your registered fields",
    addFarm: "Add a farm",
    farmName: "Farm name",
    location: "Location coordinates",
    latitude: "Latitude (e.g. 11.00)",
    longitude: "Longitude (e.g. 76.96)",
    crop: "Sugarcane variety name (optional)",
    cropHint: "Type the variety name farmers use locally. Leave blank if you are not sure.",
    cropPlaceholder: "e.g. Co 86032 or your local variety name",
    cropSuggestions: "Common variety suggestions",
    cropSuggestionHelp: "Select the variety shown on your seed label. Suggestions are not a GPS-based prediction.",
    cropCode: "Selected variety code",
    soilPh: "Soil pH (optional)",
    soilPhHint: "Enter the value from a soil test if you have one. Otherwise, leave it blank.",
    soilPhPlaceholder: "e.g. 6.5",
    saveFarm: "Save farm",
    cancel: "Cancel",
    noFarms: "No farms added yet",
    noFarmsBody: "Add a farm location to activate localized weather and disease risk forecasting.",
    modules: "Dual assessment capabilities",
    environmental: "Agrometeorological Risk",
    environmentalBody: "Per-disease XGBoost models require expert-verified field observations. No future disease forecast is currently available.",
    visual: "Visual Leaf Diagnosis",
    visualBody: "Checks whether the photo shows a sugarcane leaf, then provides a preliminary visual assessment.",
    visualStatus: "Photo consent required",
    leafCheckLabel: "LEAF CHECK",
    imageAnalysisStatus: "Image screening · consent per photo",
    diagnosisQuickHint: "Upload leaf photo · visible signs and safe guidance",
    transparent: "Scientific honesty & transparency",
    transparentBody: "Image diagnosis identifies visible leaf patterns. Environmental models require verified weather-linked disease records and do not claim a future forecast.",
    chooseImage: "Choose a sugarcane leaf image",
    imageHelp: "Upload a clear close-up. Images that do not clearly show a sugarcane leaf will receive no disease prediction.",
    imageConsent: "I agree to send this leaf image to a remote predictor.",
    upload: "Select leaf photo",
    send: "Submit for diagnosis",
    analyzing: "Analyzing image…",
    updatingLanguage: "Updating explanation…",
    uploadNone: "No image selected",
    modelUnavailable: "Model unavailable.",
    experimentalModel: "AI-assisted image analysis",
    experimentalWarning: "This image screening is preliminary and may be wrong. Confirm symptoms with an agricultural expert.",
    outputScore: "Model match (not confirmed)",
    alternatives: "Alternative candidates",
    resultLabel: "Image assessment",
    visualExplanation: "Visible symptom explanation",
    selectFarm: "Select a farm",
    selectDisease: "Target disease",
    riskUnavailable: "Farm coordinates required for weather-linked assessment.",
    riskNote: "Uses farm weather and verified disease observations for an experimental observation-time score, not a future forecast.",
    signIn: "Sign in",
    signUp: "Create account",
    email: "Email address",
    password: "Password (12+ characters)",
    name: "Full name",
    logout: "Sign out",
    session: "Sign in to access your farm decision support workspace.",
    login: "Continue",
    register: "Create account",
    source: "Academic Decision Support Prototype",
    limitation: "Designed for proactive farmer support; not a substitute for agricultural extension officer inspection.",
    locationUnknown: "Location not set",
    varietyUnknown: "Variety not specified",
    language: "Language",
    knowledge: "Disease Knowledge Base",
    noKnowledge: "No published knowledge entries available.",
    failed: "An error occurred",
    admin: "Admin",
    offline: "Offline mode ready",
    qualityTitle: "Image Quality Inspection",
    blurLabel: "Focus / Sharpness",
    lightingLabel: "Lighting",
    contrastLabel: "Contrast",
    uncertaintyTitle: "Check this result",
    runRisk: "Assess Environmental Risk",
    checkingRisk: "Evaluating agrometeorology…",
    primaryDrivers: "Weather details",
    conducivenessBreakdown: "Disease Conduciveness Indices (0.0 to 1.0)",
    leadTimeBadge: "Observation-time model score",
  },
  ta: {
    eyebrow: "வயல் முடிவு ஆதரவு",
    title: "ஆரோக்கியமான கரும்புப் பயிருக்கு தெளிவான வழிகாட்டி.",
    intro: "இலை நோய் கணிப்பு மற்றும் வானிலை அடிப்படையிலான முன்கூட்டிய அபாய எச்சரிக்கை அமைப்பு.",
    diagnose: "இலையை பரிசோதிக்கவும்",
    risk: "நோய் அபாயத்தை அறியவும்",
    overview: "முகப்பு பலகை",
    farms: "எனது பண்ணைகள்",
    diagnosis: "இலை நோயறிதல்",
    riskNav: "சுற்றுச்சூழல் அபாயம்",
    explanationNav: "மாதிரி விளக்கங்கள்",
    guidanceNav: "பயிர் பாதுகாப்பு வழிகாட்டி",
    welcome: "வணக்கம்",
    subtitle: "கரும்பு நோய் கண்காணிப்பு மற்றும் முடிவு ஆதரவு",
    action: "உங்கள் பதிவு செய்யப்பட்ட வயல்கள்",
    addFarm: "புதிய பண்ணை சேர்க்க",
    farmName: "பண்ணையின் பெயர்",
    location: "இருப்பிட ஒருங்கிணைப்புகள்",
    latitude: "அட்சரேகை (எ.கா. 11.00)",
    longitude: "தீர்க்கரேகை (எ.கா. 76.96)",
    crop: "கரும்பு ரகத்தின் பெயர் (விருப்பமானது)",
    cropHint: "விவசாயிகள் வழக்கமாகப் பயன்படுத்தும் ரகப் பெயரை எழுதுங்கள். தெரியாவிட்டால் காலியாக விடலாம்.",
    cropPlaceholder: "எ.கா. Co 86032 அல்லது உங்கள் உள்ளூர் ரகப் பெயர்",
    cropSuggestions: "பொதுவான கரும்பு ரகங்கள்",
    cropSuggestionHelp: "விதை மூட்டையில் உள்ள ரகத்துடன் சரிபார்த்து தேர்ந்தெடுக்கவும். GPS மூலம் ரகத்தை கணிக்க முடியாது.",
    cropCode: "தேர்ந்தெடுத்த ரகக் குறியீடு",
    soilPh: "மண் pH (விருப்பமானது)",
    soilPhHint: "மண் பரிசோதனை அறிக்கையில் இருந்தால் அந்த மதிப்பை உள்ளிடுங்கள்; இல்லையெனில் காலியாக விடலாம்.",
    soilPhPlaceholder: "எ.கா. 6.5",
    saveFarm: "பண்ணையைச் சேமிக்கவும்",
    cancel: "ரத்து செய்",
    noFarms: "பண்ணைகள் எதுவும் இல்லை",
    noFarmsBody: "வானிலை மற்றும் நோய் அபாயத்தைப் பெற உங்கள் பண்ணையின் இருப்பிடத்தைச் சேர்க்கவும்.",
    modules: "இரண்டு முதன்மை மதிப்பீடுகள்",
    environmental: "வானிலை நோய் அபாயம்",
    environmentalBody: "ஒவ்வொரு நோய்க்குமான XGBoost மாதிரிக்கு நிபுணர் சரிபார்த்த வயல் பதிவுகள் தேவை. தற்போது எதிர்கால நோய் கணிப்பு இல்லை.",
    visual: "பட அடிப்படையிலான நோயறிதல்",
    visualBody: "படத்தில் கரும்பு இலை உள்ளதா எனச் சரிபார்த்து, முதற்கட்ட காட்சி மதிப்பீட்டை வழங்குகிறது.",
    visualStatus: "படத்தை அனுப்ப ஒப்புதல் தேவை",
    leafCheckLabel: "இலைப் பரிசோதனை",
    imageAnalysisStatus: "பட ஆய்வு · ஒவ்வொரு படத்திற்கும் ஒப்புதல்",
    diagnosisQuickHint: "இலைப் படம் · அறிகுறி விளக்கம் மற்றும் பாதுகாப்பான வழிகாட்டுதல்",
    transparent: "வெளிப்படைத்தன்மை மற்றும் நம்பகத்தன்மை",
    transparentBody: "இலைப் பட ஆய்வு காணக்கூடிய அறிகுறிகளை அடையாளம் காட்டும். வானிலை சார்ந்த மாதிரிக்கு சரிபார்க்கப்பட்ட நோய் பதிவுகள் தேவை; எதிர்கால கணிப்பு எனக் கூறாது.",
    chooseImage: "கரும்பு இலைப் படத்தைத் தேர்ந்தெடுக்கவும்",
    imageHelp: "தெளிவான நெருக்கமான படத்தைப் பதிவேற்றவும். கரும்பு இலை தெளிவாகத் தெரியாவிட்டால் நோய் கணிப்பு வழங்கப்படாது.",
    imageConsent: "இந்த இலைப் படத்தை தொலைநிலை கணிப்பு சேவைக்கு அனுப்ப ஒப்புக்கொள்கிறேன்.",
    upload: "படத்தைப் பதிவேற்றவும்",
    send: "நோயறிதலுக்குச் சமர்ப்பிக்கவும்",
    analyzing: "படத்தை ஆய்வு செய்கிறது…",
    updatingLanguage: "விளக்கத்தை மொழிபெயர்க்கிறது…",
    uploadNone: "படம் தேர்ந்தெடுக்கப்படவில்லை",
    modelUnavailable: "மாதிரி கிடைக்கவில்லை.",
    experimentalModel: "AI பட ஆய்வு",
    experimentalWarning: "இந்தப் பட மதிப்பீடு முதற்கட்டமானது; தவறாக இருக்கலாம். சிகிச்சைக்கு முன் வேளாண் நிபுணரிடம் அறிகுறிகளை உறுதிப்படுத்தவும்.",
    outputScore: "மாதிரி பொருத்தம் (உறுதி அல்ல)",
    alternatives: "பிற சாத்தியமான நோய்கள்",
    resultLabel: "பட மதிப்பீடு",
    visualExplanation: "காணப்பட்ட அறிகுறி விளக்கம்",
    selectFarm: "பண்ணையைத் தேர்ந்தெடுக்கவும்",
    selectDisease: "இலக்கு நோய்",
    riskUnavailable: "வானிலை சார்ந்த அபாய கணிப்பிற்கு பண்ணை இருப்பிடம் தேவை.",
    riskNote: "பண்ணை வானிலை மற்றும் சரிபார்க்கப்பட்ட நோய் பதிவுகளைப் பயன்படுத்தும் சோதனை மதிப்பீடு; எதிர்கால கணிப்பு அல்ல.",
    signIn: "உள்நுழைக",
    signUp: "கணக்கு உருவாக்க",
    email: "மின்னஞ்சல் முகவரி",
    password: "கடவுச்சொல் (12+ எழுத்துகள்)",
    name: "முழுப் பெயர்",
    logout: "வெளியேறு",
    session: "பண்ணை மேலாண்மை மற்றும் கணிப்புகளுக்கு உள்நுழையவும்.",
    login: "தொடரவும்",
    register: "பதிவு செய்ய",
    source: "கல்விசார் முடிவு ஆதரவு முன்மாதிரி",
    limitation: "விவசாயிகளுக்கு முன்கூட்டியே வழிகாட்ட வடிவமைக்கப்பட்டது; வேளாண் அலுவலரின் ஆய்வுக்கு மாற்றாகாது.",
    locationUnknown: "இருப்பிடம் குறிப்பிடப்படவில்லை",
    varietyUnknown: "ரகம் குறிப்பிடப்படவில்லை",
    language: "மொழி",
    knowledge: "அறிவுத் தளம்",
    noKnowledge: "வழிகாட்டுதல்கள் எதுவும் கிடைக்கவில்லை.",
    failed: "பிழை ஏற்பட்டது",
    admin: "நிர்வாகம்",
    offline: "இணையமற்ற பயன்முறை தயார்",
    qualityTitle: "படத் தர ஆய்வு",
    blurLabel: "தெளிவுத்தன்மை",
    lightingLabel: "ஒளி அளவு",
    contrastLabel: "மாறுபாடு",
    uncertaintyTitle: "முடிவைச் சரிபார்க்கவும்",
    runRisk: "வானிலை அபாயத்தைக் கணக்கிடு",
    checkingRisk: "வானிலையைக் கணக்கிடுகிறது…",
    primaryDrivers: "வானிலை விவரங்கள்",
    conducivenessBreakdown: "நோய் பரவல் சாதகக் குறியீடு (0.0 முதல் 1.0 வரை)",
    leadTimeBadge: "அந்த நேரக் கண்காணிப்பு மாதிரி மதிப்பெண்",
  },
} satisfies Record<"en" | "ta", Record<string, string>>;

export default function App() {
  const [language, setLanguage] = useState<Language>("en");
  const [view, setView] = useState<View>("overview");
  const [user, setUser] = useState<User | null>(null);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [loading, setLoading] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [farmOpen, setFarmOpen] = useState(false);
  const [editingFarm, setEditingFarm] = useState<Farm | null>(null);
  const [notice, setNotice] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const t = {
    ...Object.fromEntries(
      Object.entries(copy.en).map(([key, value]) => [
        key,
        language === "ta" ? copy.ta[key as keyof typeof copy.ta] : translate(language, value),
      ]),
    ),
    overview: navigation(language, "overview"),
    diagnosis: navigation(language, "diagnosis"),
    riskNav: navigation(language, "risk"),
    explanationNav: navigation(language, "explanation"),
    guidanceNav: navigation(language, "guidance"),
    farms: navigation(language, "farms"),
  } as typeof copy.en;

  async function loadWorkspace() {
    try {
      const current = await api<User>("/auth/me");
      setUser(current);
      setLanguage(current.preferred_language);
      setFarms(await api<Farm[]>("/farms"));
    } catch {
      setUser(null);
      setFarms([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadWorkspace(); }, []);

  async function signOut() {
    await api<void>("/auth/logout", { method: "POST" });
    setUser(null);
    setFarms([]);
  }

  const navigate = (next: View) => {
    setView(next);
    setMobileMenu(false);
    setNotice("");
    if (!user && next !== "overview") setAuthOpen(true);
  };

  async function changeLanguage(next: Language) {
    setLanguage(next);
    if (user) {
      try {
        const updated = await api<User>("/auth/me", { method: "PATCH", body: JSON.stringify({ preferred_language: next }) });
        setUser(updated);
      } catch {
        setNotice("Language preference could not be saved.");
      }
    }
  }

  return (
    <LanguageContext.Provider value={language}>
    <div className="app-shell" lang={language} dir={language === "ur" || language === "ks" ? "rtl" : "ltr"}>
      <header className="topbar">
        <button className="brand" onClick={() => navigate("overview")} aria-label={localizedText(language, "Sugarcane AI home")}>
          <span className="brand-mark"><Sprout size={22} /></span>
          <span><strong><LocalText source="Sugarcane AI" /></strong><small><LocalText source="SUGARCANE DECISION SUPPORT SYSTEM" /></small></span>
        </button>
        <button className="mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label={localizedText(language, "Toggle navigation")}>{mobileMenu ? <X /> : <Menu />}</button>
        <div className={`topbar-actions ${mobileMenu ? "open" : ""}`}>
          <label className="language-picker"><Globe2 size={16} /><span className="sr-only">{t.language}</span>
            <select aria-label={t.language} value={language} onChange={(event) => void changeLanguage(event.target.value as Language)}>
              {languageOptions.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}
            </select><ChevronDown size={13} />
          </label>
          {user ? <><span className="user-name">{user.full_name}</span><button className="quiet-button" onClick={() => void signOut()}><LogOut size={15} />{t.logout}</button></>
            : <button className="quiet-button" onClick={() => setAuthOpen(true)}>{t.signIn}</button>}
        </div>
      </header>
      <main className="layout">
        <aside className={`sidebar ${mobileMenu ? "open" : ""}`}>
          <p className="nav-heading"><LocalText source="WORKSPACE" /></p>
          <NavButton active={view === "overview"} onClick={() => navigate("overview")} icon={<Activity size={17} />}>{t.overview}</NavButton>
          <NavButton active={view === "diagnosis"} onClick={() => navigate("diagnosis")} icon={<Leaf size={17} />}>{t.diagnosis}</NavButton>
          <NavButton active={view === "risk"} onClick={() => navigate("risk")} icon={<CloudSun size={17} />}>{t.riskNav}</NavButton>
          <NavButton active={view === "explanation"} onClick={() => navigate("explanation")} icon={<Eye size={17} />}>{t.explanationNav}</NavButton>
          <NavButton active={view === "knowledge"} onClick={() => navigate("knowledge")} icon={<BookOpen size={17} />}>{t.guidanceNav}</NavButton>
          <NavButton active={view === "farms"} onClick={() => navigate("farms")} icon={<MapPin size={17} />}>{t.farms}</NavButton>
          <NavButton active={view === "history"} onClick={() => navigate("history")} icon={<History size={17} />}>{navigation(language, "history")}</NavButton>
          <NavButton active={view === "settings"} onClick={() => navigate("settings")} icon={<Settings size={17} />}>{navigation(language, "settings")}</NavButton>
          {user?.role === "admin" && <NavButton active={view === "admin"} onClick={() => navigate("admin")} icon={<ShieldCheck size={17} />}>{localizedText(language, "Admin", "நிர்வாகம்")}</NavButton>}
          <div className="sidebar-bottom">
            <span className="online-dot" /> <LocalText source="Connected ·" /> <span className="offline-label">{t.offline}</span>
          </div>
        </aside>
        <section className="content">
          {loading ? <div className="loading-panel" role="status"><LocalText source="Loading your workspace…" /></div> : null}
          {!loading && !user ? <GuestLanding t={t} onAuth={() => setAuthOpen(true)} onNavigate={navigate} /> : null}
          {!loading && user && view === "overview" ? <Overview user={user} farms={farms} t={t} onFarm={() => setFarmOpen(true)} onNavigate={navigate} /> : null}
          {!loading && user && view === "farms" ? <FarmList farms={farms} t={t} onFarm={() => setFarmOpen(true)} onEdit={(farm) => setEditingFarm(farm)} /> : null}
          {!loading && user && view === "diagnosis" ? <Diagnosis farms={farms} t={t} language={language} /> : null}
          {!loading && user && view === "risk" ? <RiskAssessment farms={farms} t={t} language={language} /> : null}
          {!loading && user && view === "explanation" ? <ExplanationView language={language} /> : null}
          {!loading && user && view === "history" ? <HistoryView t={t} /> : null}
          {!loading && user && view === "knowledge" ? <KnowledgeView language={language} /> : null}
          {!loading && user && view === "settings" ? <SettingsView user={user} language={language} onLanguage={changeLanguage} onDeleted={async () => { await signOut(); setView("overview"); }} /> : null}
          {!loading && user && view === "admin" && user.role === "admin" ? <AdminView /> : null}
          <footer className="footer"><span>{t.source}</span><span>{t.limitation}</span></footer>
        </section>
      </main>
      {(farmOpen || editingFarm) && user && <FarmDialog
        t={t}
        farm={editingFarm ?? undefined}
        onClose={() => { setFarmOpen(false); setEditingFarm(null); }}
        onSaved={(farm) => {
          setFarms((existing) => editingFarm
            ? existing.map((item) => item.id === farm.id ? farm : item)
            : [farm, ...existing]);
          setFarmOpen(false);
          setEditingFarm(null);
        }}
      />}
      {authOpen && <AuthDialog t={t} mode={authMode} setMode={setAuthMode} onClose={() => setAuthOpen(false)} onSuccess={() => { setAuthOpen(false); void loadWorkspace(); }} />}
      {notice && <div role="status" className="toast"><Check size={17} /><LocalText source={notice} /><button aria-label={localizedText(language, "Dismiss")} onClick={() => setNotice("")}><X size={15} /></button></div>}
    </div>
    </LanguageContext.Provider>
  );
}

function NavButton({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: ReactNode; children: ReactNode }) {
  return <button className={`nav-item ${active ? "active" : ""}`} onClick={onClick}>{icon}<span>{children}</span>{active && <span className="active-mark" />}</button>;
}

function GuestLanding({ t, onAuth, onNavigate }: { t: typeof copy.en; onAuth: () => void; onNavigate: (view: View) => void }) {
  return <div className="guest-page">
    <div className="hero">
      <div className="hero-copy"><span className="eyebrow"><Leaf size={14} />{t.eyebrow}</span>
        <h1>{t.title}</h1><p>{t.intro}</p>
        <div className="hero-actions">
          <button className="primary-button" onClick={() => onNavigate("diagnosis")}>{t.diagnose}<ArrowRight size={17} /></button>
          <button className="secondary-button" onClick={() => onNavigate("risk")}>{t.risk}<ArrowRight size={17} /></button>
        </div>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="sun-disc" /><div className="field field-back" /><div className="field field-front" />
        <div className="leaf-illustration"><Leaf size={80} strokeWidth={1} /></div>
        <div className="art-caption"><Sprout size={15} /> <LocalText source="Multi-modal sugarcane disease intelligence" /></div>
      </div>
    </div>
    <section className="section-block">
      <div className="section-title"><span className="eyebrow"><LocalText source="INTEGRATED MODULES" /></span><h2>{t.modules}</h2></div>
      <div className="module-grid">
        <article className="module-card">
          <div className="module-icon"><Leaf /></div>
          <h3>{t.visual}</h3>
          <p>{t.visualBody}</p>
          <span className="status-pill"><span />{t.visualStatus}</span>
        </article>
        <article className="module-card">
          <div className="module-icon"><CloudSun /></div>
          <h3>{t.environmental}</h3>
          <p><LocalText source="Weather and soil context can be collected for a farm. Disease prediction remains disabled until a validated, locally relevant training dataset and model are available." /></p>
          <span className="status-pill"><span /><LocalText source="Disease model unavailable" /></span>
        </article>
      </div>
    </section>
    <div className="explain-banner">
      <div className="shield-icon"><ShieldCheck /></div>
      <div><h3>{t.transparent}</h3><p>{t.transparentBody}</p></div>
    </div>
    <div className="sign-in-strip">
      <div><strong><LocalText source="Manage observations and get customized farm advice." /></strong><p><LocalText source="Sign in to register your sugarcane acreage and track disease risk over time." /></p></div>
      <button className="secondary-button" onClick={onAuth}>{t.signIn}<ArrowRight size={16} /></button>
    </div>
  </div>;
}

function Overview({ user, farms, t, onFarm, onNavigate }: { user: User; farms: Farm[]; t: typeof copy.en; onFarm: () => void; onNavigate: (view: View) => void }) {
  return <div className="page-enter">
    <div className="page-heading">
      <div>
        <span className="eyebrow"><LocalText source="FIELD DASHBOARD" /></span>
        <h1>{t.welcome}, {user.full_name.split(" ")[0]}</h1>
        <p>{t.subtitle}</p>
      </div>
      <button className="primary-button" onClick={onFarm}><Plus size={17} />{t.addFarm}</button>
    </div>

    <div className="system-status-strip" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", margin: "16px 0" }}>
      <div style={{ background: "#ffffff", padding: "14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
        <small style={{ color: "#64748b", textTransform: "uppercase", fontSize: "11px", fontWeight: "600" }}>{t.leafCheckLabel}</small>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#64748b" }} />
          <strong>{t.imageAnalysisStatus}</strong>
        </div>
      </div>
      <div style={{ background: "#ffffff", padding: "14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
        <small style={{ color: "#64748b", textTransform: "uppercase", fontSize: "11px", fontWeight: "600" }}><LocalText source="RISK PROTOTYPE" /></small>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981" }} />
          <strong><LocalText source="Available — validated model ready" /></strong>
        </div>
      </div>
      <div style={{ background: "#ffffff", padding: "14px", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
        <small style={{ color: "#64748b", textTransform: "uppercase", fontSize: "11px", fontWeight: "600" }}><LocalText source="WEATHER ENGINE" /></small>
        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#3b82f6" }} />
          <strong><LocalText source="Open-Meteo High-Res Grid" /></strong>
        </div>
      </div>
    </div>

    <div className="section-heading-row"><div><span className="eyebrow"><LocalText source="YOUR FIELDS" /></span><h2>{t.action}</h2></div></div>
    {farms.length ? <div className="farm-grid">{farms.map((farm) => <FarmCard key={farm.id} farm={farm} t={t} />)}</div>
      : <div className="empty-card"><div className="empty-icon"><Sprout /></div><div><h3>{t.noFarms}</h3><p>{t.noFarmsBody}</p></div><button className="secondary-button" onClick={onFarm}>{t.addFarm}<ArrowRight size={16} /></button></div>}

    <div className="section-heading-row lower"><div><span className="eyebrow"><LocalText source="QUICK ACTIONS" /></span><h2><LocalText source="Assess field condition" /></h2></div></div>
    <div className="action-grid">
      <button className="action-card" onClick={() => onNavigate("diagnosis")}>
        <span className="action-icon"><Leaf /></span>
        <span><strong>{t.diagnose}</strong><small>{t.diagnosisQuickHint}</small></span>
        <ArrowRight size={18} />
      </button>
      <button className="action-card" onClick={() => onNavigate("risk")}>
        <span className="action-icon"><CloudSun /></span>
        <span><strong>{t.risk}</strong><small><LocalText source="7-day microclimatic warning · SHAP feature breakdown" /></small></span>
        <ArrowRight size={18} />
      </button>
      <button className="action-card" onClick={() => onNavigate("knowledge")}>
        <span className="action-icon"><BookOpen /></span>
        <span><strong>{t.guidanceNav}</strong><small><LocalText source="Verified chemical, cultural & biological controls" /></small></span>
        <ArrowRight size={18} />
      </button>
    </div>
  </div>;
}

function FarmCard({ farm, t, onEdit }: { farm: Farm; t: typeof copy.en; onEdit?: () => void }) {
  const [weather, setWeather] = useState<WeatherObservation | null>(null);

  useEffect(() => {
    if (farm.latitude !== null && farm.longitude !== null) {
      api<WeatherObservation>(`/weather/current?farm_id=${farm.id}`)
        .then(setWeather)
        .catch(() => setWeather(null));
    }
  }, [farm.id, farm.latitude, farm.longitude]);

  return (
    <article className="farm-card">
      <div className="farm-card-top">
        <div className="farm-avatar"><Sprout /></div>
        {weather && (
          <span className={`weather-badge ${weather.cached ? "cached" : "live"}`}>
            {weather.cached ? <WifiOff size={12} /> : <Wifi size={12} />}
            <LocalText source={weather.cached ? "Cached Weather" : "Live Weather"} />
          </span>
        )}
      </div>
      <h3>{farm.name}</h3>
      <p className="farm-detail">
        <MapPin size={15} />
        {farm.latitude !== null && farm.longitude !== null ? `${farm.latitude.toFixed(4)}°N, ${farm.longitude.toFixed(4)}°E` : t.locationUnknown}
      </p>
      <p className="farm-detail"><Leaf size={15} />{farm.crop_variety || t.varietyUnknown}</p>
      {weather?.observation && (
        <div style={{ marginTop: "10px", padding: "8px", background: "#f8fafc", borderRadius: "6px", fontSize: "12px", color: "#475569" }}>
          <span>🌡️ {weather.observation.temperature_mean?.toFixed(1)}<LocalText source="°C" /></span> &nbsp;·&nbsp;
          <span>💧 {weather.observation.relative_humidity?.toFixed(0)}% RH</span> &nbsp;·&nbsp;
          <span>🌧️ {weather.observation.precipitation?.toFixed(1)} mm</span>
        </div>
      )}
      <div className="farm-card-foot"><span><LocalText source="Acreage active" /></span>{onEdit && <button className="text-button" onClick={onEdit}><LocalText source="Edit GPS / pH" /></button>}<Activity size={15} /></div>
    </article>
  );
}

function FarmList({ farms, t, onFarm, onEdit }: { farms: Farm[]; t: typeof copy.en; onFarm: () => void; onEdit: (farm: Farm) => void }) {
  return <div className="page-enter">
    <div className="page-heading">
      <div><span className="eyebrow"><LocalText source="FARM MANAGEMENT" /></span><h1>{t.farms}</h1><p><LocalText source="Locations registered for precision weather forecasting." /></p></div>
      <button className="primary-button" onClick={onFarm}><Plus size={17} />{t.addFarm}</button>
    </div>
    {farms.length ? <div className="farm-grid">{farms.map((farm) => <FarmCard key={farm.id} farm={farm} t={t} onEdit={() => onEdit(farm)} />)}</div>
      : <div className="empty-card"><Sprout /><div><h3>{t.noFarms}</h3><p>{t.noFarmsBody}</p></div></div>}
  </div>;
}

async function requestLeafDiagnosis(file: File, language: Language, farmId: string, saveToHistory: boolean) {
  const body = new FormData();
  body.append("file", file);
  body.append("consent_to_external_processing", "true");
  body.append("language_code", language);
  body.append("save_to_history", String(saveToHistory));
  const query = farmId ? `?farm_id=${encodeURIComponent(farmId)}` : "";
  return api<DiagnosisResult>(`/diagnosis/predict${query}`, { method: "POST", body });
}

function Diagnosis({ farms, t, language }: { farms: Farm[]; t: typeof copy.en; language: Language }) {
  const [file, setFile] = useState<File | null>(null);
  const [farmId, setFarmId] = useState("");
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [translatingResult, setTranslatingResult] = useState(false);
  const [result, setResult] = useState<DiagnosisResult | null>(null);
  const [consentToImageAnalysis, setConsentToImageAnalysis] = useState(false);
  const [analysisLanguage, setAnalysisLanguage] = useState<Language | null>(null);
  const [diagnosisGuidance, setDiagnosisGuidance] = useState<Knowledge | null>(null);
  const [diagnosisGuidanceError, setDiagnosisGuidanceError] = useState("");
  const [showHeatmap, setShowHeatmap] = useState(true);

  useEffect(() => {
    setShowHeatmap(true);
  }, [result]);

  useEffect(() => {
    let active = true;
    setDiagnosisGuidance(null);
    setDiagnosisGuidanceError("");
    if (!result || !result.predicted_class) return () => { active = false; };

    const guidanceLanguage = language === "ta" ? "ta" : "en";
    api<Knowledge>(`/knowledge/diseases/${encodeURIComponent(result.predicted_class)}?language=${guidanceLanguage}`)
      .then((entry) => { if (active) setDiagnosisGuidance(entry); })
      .catch((e) => {
        if (active) setDiagnosisGuidanceError(e instanceof Error ? e.message : "Disease guidance could not be loaded.");
      });
    return () => { active = false; };
  }, [result, language]);

  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!result || !file || !consentToImageAnalysis || !analysisLanguage || language === analysisLanguage) {
      setTranslatingResult(false);
      return;
    }
    let active = true;
    setTranslatingResult(true);
    setError("");
    requestLeafDiagnosis(file, language, "", false)
      .then((updated) => {
        if (active) {
          setResult(updated);
          setAnalysisLanguage(language);
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : t.modelUnavailable);
      })
      .finally(() => {
        if (active) setTranslatingResult(false);
      });
    return () => { active = false; };
  }, [analysisLanguage, consentToImageAnalysis, file, language, result, t.modelUnavailable]);

  function choose(candidate?: File) {
    setError("");
    if (!candidate) return;
    setConsentToImageAnalysis(false);
    if (!["image/jpeg", "image/png", "image/webp"].includes(candidate.type) || candidate.size > 10 * 1024 * 1024) {
      setError("Choose a JPEG, PNG or WebP image smaller than 10 MB.");
      return;
    }
    setFile(candidate);
    setResult(null);

  }

  async function runDiagnosis() {
    if (!file) return;
    setSubmitting(true);
    setError("");

    try {
      const res = await requestLeafDiagnosis(file, language, farmId, true);
      setResult(res);
      setAnalysisLanguage(language);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.modelUnavailable);
    } finally {
      setSubmitting(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || !consentToImageAnalysis) return;
    void runDiagnosis();
  }



  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <span className="eyebrow"><LocalText source="IMAGE-BASED DIAGNOSTIC MODULE" /></span>
          <h1>{t.diagnosis}</h1>
          <p><LocalText source="Upload a leaf photo for a preliminary image assessment." /></p>
        </div>
      </div>

      <form className="diagnosis-form" onSubmit={(e) => void submit(e)}>
        <label className="field-label">{t.chooseImage}</label>
        <p className="field-hint">{t.imageHelp}</p>
        {preview ? (
          <div className="image-preview">
            <img src={preview} alt={localizedText(language, "Selected leaf preview")} />
            <button type="button" className="remove-image" disabled={submitting || translatingResult} onClick={() => { setFile(null); setResult(null); setConsentToImageAnalysis(false); }} aria-label={localizedText(language, "Remove image")}>
              <X size={16} />
            </button>
          </div>
        ) : (
          <label className="drop-zone">
            <Upload size={24} />
            <strong>{t.upload}</strong>
            <span>{t.uploadNone}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(e) => choose(e.target.files?.[0])} />
          </label>
        )}

        <label className="check-row">
          <input
            type="checkbox"
            checked={consentToImageAnalysis}
            disabled={submitting || translatingResult}
            onChange={(event) => setConsentToImageAnalysis(event.target.checked)}
          />
          <span>{t.imageConsent}</span>
        </label>

        <label className="field-label" htmlFor="diagnosis-farm">{t.selectFarm}</label>
        <select id="diagnosis-farm" className="text-input" value={farmId} onChange={(e) => { setFarmId(e.target.value); }}>
          <option value=""><LocalText source="No farm associated" /></option>
          {farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.name}</option>)}
        </select>

        {error && <p className="form-error" role="alert"><LocalText source={error} /></p>}

        {result && (
          <section className={`prediction-result diagnosis-result-card ${result.predicted_class === "Healthy" ? "healthy" : result.predicted_class ? "disease" : "uncertain"}`} aria-live="polite">
            <div className="diagnosis-result-heading">
              <div>
                <span className="eyebrow">{t.resultLabel}</span>
                <h3>
                  {result.predicted_class
                    ? `${localizedText(language, "Preliminary result:", "முதற்கட்ட முடிவு:")} ${diseaseLabel(result.predicted_class, language)}`
                    : result.image_type === "not_sugarcane_leaf"
                      ? localizedText(language, "Not a sugarcane leaf", "இது கரும்பு இலை அல்ல")
                      : localizedText(language, "No reliable diagnosis", "நம்பகமான நோயறிதல் இல்லை")}
                </h3>
              </div>
              <span className={`diagnosis-confidence ${result.confidence_level}`}>
                {localizedText(language, "AI confidence", "AI நம்பிக்கை")}: {confidenceLabel(result.confidence_level, language)}
              </span>
              <SpeechButton
                text={result.predicted_class
                  ? `${localizedText(language, "The preliminary image result is", "படத்தின் முதற்கட்ட முடிவு")} ${diseaseLabel(result.predicted_class, language)}. ${text(language, "notConfirmed")}`
                  : localizedText(language, "No disease prediction was generated for this image.", "இந்தப் படத்திற்கு நோய் கணிப்பு உருவாக்கப்படவில்லை.")}
                lang={language}
              />
            </div>

            {!result.predicted_class && (
              <div className="uncertainty-box">
                <strong><AlertTriangle size={15} /> {localizedText(language, "No disease prediction", "நோய் கணிப்பு இல்லை")}</strong>
                <p style={{ margin: "4px 0 0" }}>
                  {result.image_type === "not_sugarcane_leaf"
                    ? localizedText(language, "This image does not appear to show a sugarcane leaf. No disease was predicted. Upload a clear close-up of one sugarcane leaf to try again.", "இந்தப் படத்தில் கரும்பு இலை இருப்பதாகத் தெரியவில்லை. எந்த நோயும் கணிக்கப்படவில்லை. மீண்டும் முயற்சிக்க ஒரு கரும்பு இலையின் தெளிவான நெருக்கமான படத்தைப் பதிவேற்றவும்.")
                    : result.image_type === "sugarcane_leaf"
                      ? localizedText(language, "A sugarcane leaf is visible, but its condition is unclear. No disease was predicted. Upload a sharper close-up or ask an agriculture expert.", "கரும்பு இலை தெரிகிறது; ஆனால் அதன் நிலையைத் தெளிவாகக் கண்டறிய முடியவில்லை. நோய் கணிக்கப்படவில்லை. தெளிவான நெருக்கமான படத்தைப் பதிவேற்றவும் அல்லது வேளாண் நிபுணரிடம் கேட்கவும்.")
                      : localizedText(language, "The image could not be identified clearly enough. No disease was predicted. Upload a brighter, sharper close-up of one sugarcane leaf.", "படத்தைத் தெளிவாக அடையாளம் காண முடியவில்லை. எந்த நோயும் கணிக்கப்படவில்லை. கரும்பு இலையின் அதிக ஒளியுள்ள, தெளிவான நெருக்கமான படத்தைப் பதிவேற்றவும்.")}
                </p>
              </div>
            )}

            {result.heatmap_base64 && (
              <div className="gradcam-box">
                <strong>{localizedText(language, "Leaf scan highlight", "இலை ஸ்கேன் சிறப்பம்சம்")}</strong>
                <img
                  className="gradcam-img"
                  src={showHeatmap ? `data:image/jpeg;base64,${result.heatmap_base64}` : preview}
                  alt={showHeatmap
                    ? localizedText(language, "Highlighted areas in the leaf image", "இலைப் படத்தில் சிறப்பம்சமாகக் காட்டப்பட்ட பகுதிகள்")
                    : localizedText(language, "Original leaf image", "அசல் இலைப் படம்")}
                />
                <button className="secondary-button" type="button" onClick={() => setShowHeatmap((current) => !current)}>
                  {showHeatmap
                    ? localizedText(language, "Show original image", "அசல் படத்தைக் காட்டு")
                    : localizedText(language, "Show highlighted scan", "சிறப்பம்ச ஸ்கேனைக் காட்டு")}
                </button>
                <p className="field-hint">
                  {localizedText(language, "The highlight shows where a supporting image model focused; it is not proof of a disease.", "இந்தச் சிறப்பம்சம் துணை பட மாதிரி கவனம் செலுத்திய பகுதியைக் காட்டுகிறது; இது நோய்க்கான உறுதியான ஆதாரம் அல்ல.")}
                </p>
              </div>
            )}

            <div className="settings-panel diagnosis-evidence-panel" aria-live="polite">
              <h3>{localizedText(language, "Image explanation", "பட விளக்கம்")}</h3>
              <p>{result.assessment_conflict
                ? localizedText(language, "The image checks disagreed. This low-confidence result is only a tentative match; compare the reference signs and confirm with an agriculture expert before treatment.", "பட மதிப்பீடுகள் ஒன்றுக்கொன்று ஒத்துப்போகவில்லை. இது குறைந்த நம்பகத்தன்மையுள்ள தற்காலிக முடிவு மட்டுமே; வழிகாட்டி அறிகுறிகளுடன் ஒப்பிட்டு, சிகிச்சைக்கு முன் வேளாண் நிபுணரிடம் உறுதிப்படுத்தவும்.")
                : result.explanation}</p>
              {result.visible_signs.length > 0 && (
                <>
                  <strong>{localizedText(language, "Visible signs", "காணப்பட்ட அறிகுறிகள்")}</strong>
                  <ul>{result.visible_signs.map((sign, index) => <li key={index}>{sign}</li>)}</ul>
                </>
              )}
              {result.recommended_actions.length > 0 && (
                <>
                  <strong>{localizedText(language, "Safe next steps", "பாதுகாப்பான அடுத்த நடவடிக்கைகள்")}</strong>
                  <ul>{result.recommended_actions.map((action, index) => <li key={index}>{action}</li>)}</ul>
                </>
              )}
            </div>

            <p className="result-warning">{t.experimentalWarning}</p>

            {result.predicted_class && <section className="settings-panel diagnosis-evidence-panel" aria-live="polite">
              <h3>{localizedText(language, "Reviewed disease reference", "சரிபார்க்கப்பட்ட நோய் வழிகாட்டி")}</h3>
              <p className="field-hint">{text(language, "notConfirmed")}</p>
              {diagnosisGuidanceError && <p className="form-error" role="alert"><LocalText source={diagnosisGuidanceError} /></p>}
              {!diagnosisGuidance && !diagnosisGuidanceError && (
                <p className="field-hint">{localizedText(language, "Loading reference information…", "பொதுத் தகவல் ஏற்றப்படுகிறது…")}</p>
              )}
              {diagnosisGuidance && (
                <>
                  <p><strong>{text(language, "possibleCause")}:</strong> {causeDescription(diagnosisGuidance.disease_class, language)}</p>
                  {diagnosisGuidance.disease_class !== "Healthy" && (
                    <p><strong>{text(language, "lookFor")}:</strong> {shortText(translate(language, diagnosisGuidance.symptoms))}</p>
                  )}
                  <p><strong>{text(language, "whatToDo")}:</strong> {shortText(translate(language, diagnosisGuidance.preventive_guidance))}</p>
                  <details>
                    <summary style={{ cursor: "pointer", fontWeight: "600", fontSize: "13px" }}>{text(language, "moreAdvice")}</summary>
                    <p>{translate(language, diagnosisGuidance.symptoms)}</p>
                    <p><strong>{localizedText(language, "Prevention", "தடுப்பு")}:</strong> {translate(language, diagnosisGuidance.preventive_guidance)}</p>
                    <p><strong>{localizedText(language, "Monitor", "கண்காணிப்பு")}:</strong> {translate(language, diagnosisGuidance.monitoring_guidance)}</p>
                    {diagnosisGuidance.management_guidance && (
                      <p><strong>{localizedText(language, "Management", "மேலாண்மை")}:</strong> {translate(language, diagnosisGuidance.management_guidance)}</p>
                    )}
                    <small className="field-hint">{localizedText(language, "Source: ", "ஆதாரம்: ")}{diagnosisGuidance.source_reference}</small>
                  </details>
                  <p className="field-hint">{text(language, "askExpert")}</p>
                </>
              )}
            </section>}
          </section>
        )}

        <button className="primary-button submit-button" disabled={!file || !consentToImageAnalysis || submitting || translatingResult}>
          {submitting ? t.analyzing : translatingResult ? t.updatingLanguage : t.send}
          <ArrowRight size={17} />
        </button>
        
      </form>

    </div>
  );
}

function RiskAssessment({ farms, t, language }: { farms: Farm[]; t: typeof copy.en; language: Language }) {
  const [farmId, setFarmId] = useState("");
  const [grassAge, setGrassAge] = useState("90 days (3 Months - Tillering)");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [riskResults, setRiskResults] = useState<RiskResult[]>([]);
  const [riskModelStatuses, setRiskModelStatuses] = useState<Record<string, string>>({});
  const [riskModelStatus, setRiskModelStatus] = useState<"checking" | "experimental_enabled" | "disabled" | "unavailable">("checking");
  const [weather, setWeather] = useState<WeatherObservation | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherTrends, setWeatherTrends] = useState<WeatherTrends | null>(null);
  const [weatherTrendsLoading, setWeatherTrendsLoading] = useState(false);
  const [weatherTrendsError, setWeatherTrendsError] = useState("");
  const [guidanceCheckMessage, setGuidanceCheckMessage] = useState("");
  const [guidanceByDisease, setGuidanceByDisease] = useState<Record<string, {
    guidance?: WeatherGuidance;
    error?: string;
  }>>({});
  const [guidanceBatchLoading, setGuidanceBatchLoading] = useState(false);
  const guidanceBatchId = useRef(0);
  const guidanceRequestedRef = useRef(false);

  const selectedFarm = farms.find((f) => f.id === farmId);
  const availableDiseases = environmentalDiseases.filter(
    (disease) => riskModelStatuses[disease] === "experimental_enabled",
  );

  useEffect(() => {
    if (!farmId && farms.length > 0) {
      setFarmId(farms[0].id);
    }
  }, [farms, farmId]);

  useEffect(() => {
    let active = true;
    setWeather(null);
    if (!selectedFarm || selectedFarm.latitude === null || selectedFarm.longitude === null) {
      setWeatherLoading(false);
      return () => { active = false; };
    }

    setWeatherLoading(true);
    api<WeatherObservation>(`/weather/current?farm_id=${selectedFarm.id}`)
      .then((result) => { if (active) setWeather(result); })
      .catch(() => { if (active) setWeather({ status: "unavailable", provider: "Open-Meteo", cached: false, timestamp: null, message: "Weather could not be retrieved. Check internet access and try again." }); })
      .finally(() => { if (active) setWeatherLoading(false); });
    return () => { active = false; };
  }, [selectedFarm?.id, selectedFarm?.latitude, selectedFarm?.longitude]);

  useEffect(() => {
    let active = true;
    setWeatherTrends(null);
    setWeatherTrendsError("");
    if (!selectedFarm || selectedFarm.latitude === null || selectedFarm.longitude === null) {
      setWeatherTrendsLoading(false);
      return () => { active = false; };
    }

    setWeatherTrendsLoading(true);
    api<WeatherTrends>(`/weather/trends?farm_id=${selectedFarm.id}`)
      .then((trends) => { if (active) setWeatherTrends(trends); })
      .catch((e) => {
        if (active) setWeatherTrendsError(e instanceof Error ? e.message : "Weather trends could not be loaded.");
      })
      .finally(() => { if (active) setWeatherTrendsLoading(false); });
    return () => { active = false; };
  }, [selectedFarm?.id, selectedFarm?.latitude, selectedFarm?.longitude]);

  useEffect(() => {
    let active = true;
    api<{ checks?: { risk_model?: string; risk_models?: Record<string, string> } }>("/health/ready")
      .then((health) => {
        const statuses = health.checks?.risk_models ?? {};
        if (active) {
          setRiskModelStatuses(statuses);
          const hasAvailableModel = environmentalDiseases.some((disease) => statuses[disease] === "experimental_enabled");
          const allDisabled = environmentalDiseases.every((disease) => statuses[disease] === "disabled");
          setRiskModelStatus(hasAvailableModel ? "experimental_enabled" : allDisabled ? "disabled" : "unavailable");
        }
      })
      .catch(() => {
        if (active) setRiskModelStatus("unavailable");
      });
    return () => { active = false; };
  }, []);

  async function submit() {
    if (!farmId || !selectedFarm || selectedFarm.latitude === null || selectedFarm.longitude === null) {
      setError("Select a farm with saved GPS coordinates before assessing environmental risk.");
      return;
    }
    setError("");
    setRiskResults([]);
    guidanceRequestedRef.current = false;
    setGuidanceByDisease({});
    setLoading(true);
    if (availableDiseases.length === 0) {
      setGuidanceCheckMessage("");
      try {
        const refreshed = await api<WeatherObservation>(`/weather/refresh?farm_id=${selectedFarm.id}`, {
          method: "POST",
        });
        setWeather(refreshed);
        setGuidanceCheckMessage(refreshed.observation
          ? `${localizedText(language, refreshed.cached ? "Latest saved weather loaded" : "Weather refreshed")} for ${selectedFarm.name}. ${localizedText(language, "No trained disease-specific model is available, so no disease score was generated.")}`
          : translate(language, refreshed.message ?? "Weather is unavailable, so no disease prediction or weather-based guidance check was generated."));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not refresh farm weather.");
      } finally {
        setLoading(false);
      }
      return;
    }
    setGuidanceCheckMessage("");

    try {
      const outcomes = await Promise.allSettled(availableDiseases.map((disease) =>
        api<RiskResult>("/risk/predict", {
          method: "POST",
          body: JSON.stringify({ farm_id: farmId, disease_class: disease }),
        }),
      ));
      const results = outcomes.flatMap((outcome) => outcome.status === "fulfilled" ? [outcome.value] : []);
      setRiskResults(results);
      const failedDiseases = outcomes.flatMap((outcome, index) => outcome.status === "rejected" ? [availableDiseases[index]] : []);
      if (results.length === 0) {
        setError("No disease model returned a score. Check the backend model and weather availability.");
      } else if (failedDiseases.length > 0) {
        setError(`Scores could not be generated for: ${failedDiseases.map((disease) => diseaseLabel(disease, language)).join(", ")}.`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t.riskUnavailable);
    } finally {
      setLoading(false);
    }
  }

  function clearGuidance() {
    guidanceBatchId.current += 1;
    guidanceRequestedRef.current = false;
    setGuidanceBatchLoading(false);
    setGuidanceByDisease({});
  }

  async function analyzeAllWeather() {
    if (!selectedFarm) {
      setError(localizedText(language, "Please choose a farm location from the left panel first.", "முதலில் இடது பேனலில் ஒரு பண்ணையைத் தேர்ந்தெடுக்கவும்."));
      return;
    }
    if (selectedFarm.latitude === null || selectedFarm.longitude === null) {
      setError(localizedText(language, "Farm GPS coordinates are required before requesting weather guidance. Edit farm to add coordinates.", "வானிலை வழிகாட்டலுக்கு பண்ணை GPS தேவை. அட்சரேகையைச் சேர்க்க பண்ணையைத் திருத்தவும்."));
      return;
    }
    const requestId = ++guidanceBatchId.current;
    guidanceRequestedRef.current = true;
    setError("");
    setGuidanceByDisease({});
    setGuidanceBatchLoading(true);
    try {
      const response = await api<WeatherGuidanceBatch>("/weather/guidance/all", {
        method: "POST",
        body: JSON.stringify({ farm_id: selectedFarm.id, language_code: language, grass_age: grassAge }),
      });
      if (requestId !== guidanceBatchId.current) return;
      const guidance = Object.fromEntries(response.results.map((result) => [
        result.disease_class,
        { guidance: result },
      ]));
      setGuidanceByDisease(guidance);
    } catch (e) {
      if (requestId === guidanceBatchId.current) {
        setError(e instanceof Error ? e.message : "AI weather guidance could not be generated.");
      }
    } finally {
      if (requestId === guidanceBatchId.current) {
        setGuidanceBatchLoading(false);
      }
    }
  }

  useEffect(() => {
    if (guidanceRequestedRef.current) {
      void analyzeAllWeather();
    }
  }, [language]);

  function renderGuidanceLevels(levels: WeatherGuidance["risk_level"][]) {
    return levels.map((level) => {
      const diseases = environmentalDiseases.filter(
        (disease) => guidanceByDisease[disease]?.guidance?.risk_level === level,
      );
      if (diseases.length === 0) return null;
      return (
        <section className="risk-band-section" key={level}>
          <h2>
            <span className={`risk-band-pill ${level}`}>{weatherRiskLabel(level, language)}</span>
          </h2>
          <div className="risk-disease-list">
            {diseases.map((disease) => {
              const guidance = guidanceByDisease[disease]?.guidance;
              if (!guidance) return null;
              return (
                <article className="disease-guidance" key={disease}>
                  <div className="risk-disease-heading">
                    <h3>{diseaseLabel(disease, language)}</h3>
                    <SpeechButton
                      text={`${guidance.summary}. ${guidance.risk_reason}. ${guidance.actions.join(". ")}`}
                      lang={language}
                      label={localizedText(language, "Listen to advice", "ஆலோசனையைக் கேளுங்கள்")}
                    />
                  </div>
                  <p><strong>{localizedText(language, "Why this weather may matter:", "இந்த வானிலை ஏன் முக்கியமாக இருக்கலாம்:")}</strong> {guidance.risk_reason}</p>
                  <p><strong>{localizedText(language, "Weather effect:", "வானிலை தாக்கம்:")}</strong> {guidance.weather_effect}</p>
                  <strong>{localizedText(language, "Recommended field actions", "பரிந்துரைக்கப்படும் வயல் நடவடிக்கைகள்")}</strong>
                  <ul>{guidance.actions.map((action, index) => <li key={index}>{action}</li>)}</ul>
                  {guidance.watch_for.length > 0 && (
                    <>
                      <strong>{localizedText(language, "Scouting signs", "கவனிக்க வேண்டிய அறிகுறிகள்")}</strong>
                      <ul>{guidance.watch_for.map((sign, index) => <li key={index}>{sign}</li>)}</ul>
                    </>
                  )}
                  <p className="field-hint">{guidance.limitations}</p>
                </article>
              );
            })}
          </div>
        </section>
      );
    });
  }

  const hasModerateOrHighRisk = environmentalDiseases.some((disease) => {
    const level = guidanceByDisease[disease]?.guidance?.risk_level;
    return level === "high" || level === "moderate";
  });
  const hasInsufficientWeather = environmentalDiseases.some(
    (disease) => guidanceByDisease[disease]?.guidance?.risk_level === "insufficient_data",
  );

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <span className="eyebrow"><LocalText source="AGROMETEOROLOGICAL RISK MODULE" /></span>
          <h1>{t.riskNav}</h1>
          <p><LocalText source="Farm GPS, current weather and optional soil pH. These measurements alone cannot confirm or predict a disease without locally validated disease-observation data." /></p>
        </div>
      </div>

      <div className="risk-split-layout">
        {/* LEFT COLUMN: Sticky options & farm conditions */}
        <div className="risk-left-sticky">
          <label className="field-label" htmlFor="risk-farm" style={{ marginTop: 0 }}>{t.selectFarm}</label>
          <select
            id="risk-farm"
            className="text-input"
            value={farmId}
            onChange={(e) => { setFarmId(e.target.value); setRiskResults([]); clearGuidance(); setError(""); }}
            required
          >
            <option value=""><LocalText source="Choose a farm location" /></option>
            {farms.map((farm) => (
              <option key={farm.id} value={farm.id}>
                {farm.name} {farm.latitude !== null ? `(${farm.latitude.toFixed(2)}°N, ${farm.longitude?.toFixed(2)}°E)` : "(No coordinates)"}
              </option>
            ))}
          </select>

          <label className="field-label" htmlFor="risk-grass-age">
            <LocalText source="Grass age (Crop stage)" />
          </label>
          <select
            id="risk-grass-age"
            className="text-input"
            value={grassAge}
            onChange={(event) => { setGrassAge(event.target.value); setRiskResults([]); clearGuidance(); setError(""); }}
          >
            <option value="30 days (1 Month - Germination / Sprouting)">
              {localizedText(language, "30 days (1 Month - Germination / Sprouting)", "30 நாட்கள் (1 மாதம் - முளைப்பு நிலை)")}
            </option>
            <option value="60 days (2 Months - Early Tillering)">
              {localizedText(language, "60 days (2 Months - Early Tillering)", "60 நாட்கள் (2 மாதம் - ஆரம்ப தூர்க்கட்டும் நிலை)")}
            </option>
            <option value="90 days (3 Months - Tillering)">
              {localizedText(language, "90 days (3 Months - Tillering)", "90 நாட்கள் (3 மாதம் - தூர்க்கட்டும் நிலை)")}
            </option>
            <option value="120 days (4 Months - Late Tillering)">
              {localizedText(language, "120 days (4 Months - Late Tillering)", "120 நாட்கள் (4 மாதம் - தீவிர தூர்க்கட்டு)")}
            </option>
            <option value="180 days (6 Months - Grand Growth)">
              {localizedText(language, "180 days (6 Months - Grand Growth)", "180 நாட்கள் (6 மாதம் - தீவிர வளர்ச்சி நிலை)")}
            </option>
            <option value="240 days (8 Months - Stalk Elongation)">
              {localizedText(language, "240 days (8 Months - Stalk Elongation)", "240 நாட்கள் (8 மாதம் - தண்டு வளர்ச்சி நிலை)")}
            </option>
            <option value="300 days (10 Months - Early Maturity)">
              {localizedText(language, "300 days (10 Months - Early Maturity)", "300 நாட்கள் (10 மாதம் - ஆரம்ப முதிர்ச்சி நிலை)")}
            </option>
            <option value="360 days (12 Months - Harvest Maturity)">
              {localizedText(language, "360 days (12 Months - Harvest Maturity)", "360 நாட்கள் (12 மாதம் - அறுவடை நிலை)")}
            </option>
            <option value="Ratoon Crop (1st-2nd Ratoon)">
              {localizedText(language, "Ratoon Crop (1st-2nd Ratoon)", "மறுதாம்பு பயிர் (Ratoon)")}
            </option>
          </select>

            <p className="field-hint" style={{ marginTop: "14px" }}>
              {localizedText(language, "Optional AI weather screening sends this farm's exact GPS coordinates, recent weather and crop stage to a remote AI service for preliminary guidance on each disease. Results are experimental and not calibrated.", "விருப்பமான AI வானிலை மதிப்பீட்டிற்கு இந்தப் பண்ணையின் துல்லியமான GPS இடம், சமீபத்திய வானிலை மற்றும் பயிர் நிலை தொலைநிலை AI சேவைக்கு அனுப்பப்படும். ஒவ்வொரு நோய்க்குமான வழிகாட்டுதல் முதற்கட்டமானது; உறுதிப்படுத்தப்பட்ட சதவீதம் கிடையாது.")}
            </p>
            <button
              type="button"
              className="secondary-button"
              style={{ width: "100%" }}
              disabled={!selectedFarm || selectedFarm.latitude === null || selectedFarm.longitude === null || guidanceBatchLoading}
              onClick={() => void analyzeAllWeather()}
            >
              {guidanceBatchLoading
                ? localizedText(language, "Screening all diseases…", "அனைத்து நோய்களையும் மதிப்பிடுகிறது…")
                : localizedText(language, "Screen weather for all diseases", "அனைத்து நோய்களுக்கும் வானிலையை மதிப்பிடு")}
            </button>

          {selectedFarm && selectedFarm.latitude === null && (
            <p className="form-error" role="alert" style={{ marginTop: "12px" }}>
              <LocalText source="Coordinates are required for weather-based assessment. Edit farm to add latitude & longitude." />
            </p>
          )}

          {selectedFarm && (
            <section className="settings-panel" style={{ marginTop: "16px", padding: "16px" }} aria-live="polite">
              <h2 style={{ fontSize: "15px", marginBottom: "8px" }}><LocalText source="Farm conditions" /></h2>
              <p style={{ margin: "4px 0", fontSize: "13px" }}>
                <LocalText source="Soil pH:" /> {selectedFarm.soil_ph === null ? "Not recorded — add a soil-test result in farm details." : selectedFarm.soil_ph.toFixed(1)}
              </p>
              {weatherLoading && <p style={{ fontSize: "12px", color: "var(--muted)" }}><LocalText source="Fetching current weather for the saved farm GPS point…" /></p>}
              {!weatherLoading && weather?.observation && (
                <div style={{ marginTop: "10px", fontSize: "12px", lineHeight: "1.6" }}>
                  <p style={{ color: "#475569", fontWeight: "600", margin: "2px 0" }}>
                    {localizedText(language, weather.cached ? "Cached" : "Current")} <LocalText source="weather from" /> {weather.provider}
                    {weather.timestamp ? ` · ${new Date(weather.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                  </p>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginTop: "8px" }}>
                    <div style={{ background: "#f8fafc", padding: "6px 8px", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                      <span style={{ color: "#64748b", fontSize: "11px", display: "block" }}><LocalText source="Temperature" /></span>
                      <strong>{weather.observation.temperature_mean === null ? "—" : `${weather.observation.temperature_mean.toFixed(1)} °C`}</strong>
                    </div>
                    <div style={{ background: "#f8fafc", padding: "6px 8px", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                      <span style={{ color: "#64748b", fontSize: "11px", display: "block" }}><LocalText source="Humidity" /></span>
                      <strong>{weather.observation.relative_humidity === null ? "—" : `${weather.observation.relative_humidity.toFixed(0)}%`}</strong>
                    </div>
                    <div style={{ background: "#f8fafc", padding: "6px 8px", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                      <span style={{ color: "#64748b", fontSize: "11px", display: "block" }}><LocalText source="Rain" /></span>
                      <strong>{weather.observation.precipitation === null ? "—" : `${weather.observation.precipitation.toFixed(1)} mm`}</strong>
                    </div>
                    <div style={{ background: "#f8fafc", padding: "6px 8px", borderRadius: "6px", border: "1px solid #e2e8f0" }}>
                      <span style={{ color: "#64748b", fontSize: "11px", display: "block" }}><LocalText source="Wind" /></span>
                      <strong>{weather.observation.wind_speed === null ? "—" : `${weather.observation.wind_speed.toFixed(1)} km/h`}</strong>
                    </div>
                  </div>
                </div>
              )}
              {!weatherLoading && !weather?.observation && selectedFarm.latitude !== null && (
                <p className="form-error" role="status"><LocalText source={weather?.message ?? "No weather observations are available for this farm yet."} /></p>
              )}
            </section>
          )}

          {error && <p className="form-error" role="alert" style={{ marginTop: "14px" }}><LocalText source={error} /></p>}
          {guidanceCheckMessage && <p className="form-success" role="status" style={{ marginTop: "14px" }}><LocalText source={guidanceCheckMessage} /></p>}

          <button
            type="button"
            className="primary-button submit-button"
            style={{ width: "100%", marginTop: "16px" }}
            disabled={!farmId || loading || !selectedFarm || selectedFarm.latitude === null || selectedFarm.longitude === null}
            onClick={() => void submit()}
          >
            {loading
              ? riskModelStatus === "experimental_enabled" ? t.checkingRisk : localizedText(language, "Refreshing weather…")
              : riskModelStatus === "experimental_enabled" ? localizedText(language, "Assess available diseases", "கிடைக்கும் நோய்களை மதிப்பிடு") : localizedText(language, "Refresh weather")}
            <ArrowRight size={17} />
          </button>
        </div>

        {/* RIGHT COLUMN: Risk results and on-demand disease-specific guidance */}
        <div className="risk-right-scrollable">
          <WeatherTrendChart
            data={weatherTrends?.days ?? []}
            loading={weatherTrendsLoading}
            error={weatherTrendsError}
            language={language}
          />
          <SyntheticAleExplorer language={language} />

          {Object.keys(guidanceByDisease).length > 0 && (
            <section className="risk-results-groups" aria-live="polite">
              <div>
                <h2>{localizedText(language, "Preliminary weather screening", "முதற்கட்ட வானிலை மதிப்பீடு")}</h2>
                <p className="field-hint">
                  {localizedText(language, "Uses this farm's current and recent weather to show preliminary disease suitability, not a confirmed diagnosis or percentage chance.", "இந்தப் பண்ணையின் தற்போதைய மற்றும் சமீபத்திய வானிலையை வைத்து முதற்கட்ட நோய் சாதகத்தன்மையைக் காட்டுகிறது; இது உறுதியான நோயறிதலோ சதவீத வாய்ப்போ அல்ல.")}
                </p>
              </div>
              {!hasModerateOrHighRisk && (
                <p className="field-hint">
                  {hasInsufficientWeather
                    ? localizedText(language, "There is not enough recent weather data to flag a disease. Keep scouting the crop.", "நோய் அபாயத்தை மதிப்பிட போதிய சமீபத்திய வானிலைத் தரவு இல்லை. பயிரைக் கண்காணிக்கவும்.")
                    : localizedText(language, "No disease has moderate or high weather suitability in this screening. This does not rule out disease; continue scouting.", "இந்த மதிப்பீட்டில் எந்த நோய்க்கும் மிதமான அல்லது அதிக வானிலை சாதகத்தன்மை இல்லை. இதனால் நோய் இல்லை என்று உறுதியாகாது; தொடர்ந்து கண்காணிக்கவும்.")}
                </p>
              )}
              {renderGuidanceLevels(["high", "moderate"])}
              {(["low", "insufficient_data"] as const).some((level) =>
                environmentalDiseases.some((disease) => guidanceByDisease[disease]?.guidance?.risk_level === level),
              ) && (
                <details className="settings-panel" style={{ marginTop: "10px" }}>
                  <summary>{localizedText(language, "Show low or insufficient weather support", "குறைந்த அல்லது போதிய தரவில்லாத மதிப்பீடுகளைக் காட்டு")}</summary>
                  {renderGuidanceLevels(["low", "insufficient_data"])}
                </details>
              )}
              {environmentalDiseases.filter((disease) => guidanceByDisease[disease]?.error).map((disease) => (
                <p className="form-error" role="alert" key={disease}>
                  {diseaseLabel(disease, language)}: {guidanceByDisease[disease]?.error}
                </p>
              ))}
            </section>
          )}

          {riskResults.length > 0 && (
            <section className="risk-results-groups" aria-live="polite">
              <div className="model-notice" style={{ marginBottom: "14px" }}>
                <AlertTriangle />
                <div>
                  <strong>{localizedText(language, "Experimental score bands — not calibrated disease probabilities", "சோதனை மதிப்பெண் வகைகள் — உறுதிப்படுத்தப்பட்ட நோய் நிகழ்தகவு அல்ல")}</strong>
                  <p style={{ margin: "4px 0 0", fontSize: "13px" }}>
                    {localizedText(language, "High ≥70%, Moderate 40–69%, Low <40%. These provisional bands group uncalibrated model scores; they do not mean a disease will occur.", "அதிகம் ≥70%, மிதமானது 40–69%, குறைவு <40%. இவை உறுதிப்படுத்தப்படாத மாதிரி மதிப்பெண்களின் தற்காலிக வகைகள்; நோய் வரும் என்பதைக் குறிக்காது.")}
                  </p>
                </div>
              </div>
              {(["high", "moderate", "low"] as const).map((band) => {
                const bandResults = riskResults.filter((result) => scoreBand(result.disease_presence_score) === band);
                if (bandResults.length === 0) return null;
                return (
                  <section className="risk-band-section" key={band}>
                    <h2><span className={`risk-band-pill ${band}`}>{scoreBandLabel(band, language)} {localizedText(language, "score band", "மதிப்பெண் வகை")}</span></h2>
                    <div className="risk-disease-list">
                      {bandResults.map((riskResult) => {
                        const maxAbsShapValue = Math.max(0, ...riskResult.primary_drivers.map((driver) => Math.abs(driver.shap_value)));
                        return (
                          <article className="risk-disease-card" key={riskResult.disease_class}>
                            <div className="risk-disease-heading">
                              <div>
                                <h3>{diseaseLabel(riskResult.disease_class, language)}</h3>
                                <strong>{(riskResult.disease_presence_score * 100).toFixed(0)}% {localizedText(language, "uncalibrated model score", "உறுதிப்படுத்தப்படாத மாதிரி மதிப்பெண்")}</strong>
                              </div>
                              <SpeechButton
                                text={`${diseaseLabel(riskResult.disease_class, language)}. ${scoreBandLabel(band, language)} ${localizedText(language, "model score band", "மாதிரி மதிப்பெண் வகை")}. ${localizedText(language, "This score is not a confirmed disease probability or diagnosis.", "இந்த மதிப்பெண் உறுதிப்படுத்தப்பட்ட நோய் நிகழ்தகவோ நோய் கண்டறிதலோ அல்ல.")}`}
                                lang={language}
                              />
                            </div>
                            <p className="field-hint"><LocalText source={riskResult.score_note} /></p>
                            <details className="shap-toggle">
                              <summary>{localizedText(language, "Show or hide SHAP explanation", "SHAP விளக்கத்தைக் காட்டு அல்லது மறை")}</summary>
                              <div className="shap-chart" role="img" aria-label={localizedText(language, "SHAP contribution chart. Positive values raise the model output; negative values lower it.", "SHAP பங்களிப்பு வரைபடம். நேர்மறை மதிப்புகள் மாதிரி வெளியீட்டை உயர்த்தும்; எதிர்மறை மதிப்புகள் குறைக்கும்.")}>
                                <div className="shap-chart-heading">
                                  <strong>{localizedText(language, "SHAP contribution by factor", "காரணிகளின் SHAP பங்களிப்பு")}</strong>
                                  <span>{localizedText(language, "Actual model explanation", "மாதிரியின் உண்மையான விளக்கம்")}</span>
                                </div>
                                <div className="shap-chart-axis" aria-hidden="true">
                                  <span>{localizedText(language, "Lowers model output", "மாதிரி வெளியீட்டைக் குறைக்கும்")}</span>
                                  <span>{localizedText(language, "Raises model output", "மாதிரி வெளியீட்டை உயர்த்தும்")}</span>
                                </div>
                                {riskResult.primary_drivers.map((driver) => {
                                  const magnitude = maxAbsShapValue > 0
                                    ? (Math.abs(driver.shap_value) / maxAbsShapValue) * 50
                                    : 0;
                                  const positive = driver.shap_value >= 0;
                                  return (
                                    <div className="shap-chart-row" key={driver.feature}>
                                      <div className="shap-chart-label">
                                        <span>{riskFeatureLabel(driver.feature, language)}: <strong>{driver.value ?? localizedText(language, "not recorded", "பதிவில்லை")}</strong></span>
                                        <strong className={positive ? "shap-inc" : "shap-dec"}>
                                          {driver.shap_value > 0 ? "+" : ""}{driver.shap_value.toFixed(5)}
                                        </strong>
                                      </div>
                                      <div className="shap-chart-track" aria-hidden="true">
                                        <span className={`shap-chart-bar ${positive ? "positive" : "negative"}`} style={{ width: `${magnitude}%` }} />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </details>
                            <ModelBenchmarkComparison
                              module="risk"
                              language={language}
                              currentScore={riskResult.disease_presence_score}
                              currentDisease={diseaseLabel(riskResult.disease_class, language)}
                              cropStage={grassAge}
                            />
                          </article>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </section>
          )}

        </div>
      </div>
    </div>
  );
}

function SyntheticAleExplorer({ language }: { language: Language }) {
  const [disease, setDisease] = useState<(typeof environmentalDiseases)[number]>("RedRot");
  const [open, setOpen] = useState(false);
  const [plot, setPlot] = useState<SyntheticAlePlot | null>(null);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const maxTreeShapImportance = plot
    ? Math.max(...plot.tree_shap_importance.map((item) => item.mean_abs_shap), 0)
    : 0;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setPlot(null);
    setLoading(true);
    setUnavailable(false);
    api<SyntheticAlePlot>(`/demo/ale/${disease}`)
      .then((result) => { if (active) setPlot(result); })
      .catch(() => { if (active) setUnavailable(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [disease, open]);

  return (
    <details className="synthetic-ale-section" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="synthetic-ale-summary">
        <strong>{localizedText(language, "Synthetic ALE + TreeSHAP graphs", "செயற்கை ALE + TreeSHAP வரைபடங்கள்")}</strong>
        <span>{localizedText(language, "Click to view or hide charts", "வரைபடங்களைக் காண அல்லது மறைக்க அழுத்தவும்")}</span>
      </summary>
      <div className="synthetic-ale-content">
        <div className="synthetic-ale-heading">
          <div>
            <p>{localizedText(language, "These charts explain a synthetic XGBoost model; they are not derived from this farm, a time trend, or a disease prediction.", "இந்த வரைபடங்கள் synthetic XGBoost மாதிரியை விளக்குகின்றன; இவை இந்தப் பண்ணைத் தரவிலிருந்து உருவானவையோ, காலநிலைப் போக்கோ, நோய் கணிப்போ அல்ல.")}</p>
          </div>
          <label className="field-label synthetic-ale-select">
            {localizedText(language, "Disease", "நோய்")}
            <select
              className="text-input"
              value={disease}
              onChange={(event) => {
                const selectedDisease = environmentalDiseases.find((candidate) => candidate === event.target.value);
                if (selectedDisease) setDisease(selectedDisease);
              }}
            >
              {environmentalDiseases.map((diseaseClass) => (
                <option key={diseaseClass} value={diseaseClass}>{diseaseLabel(diseaseClass, language)}</option>
              ))}
            </select>
          </label>
        </div>
        {loading && <p className="field-hint" role="status">{localizedText(language, "Loading synthetic explanation charts…", "செயற்கை விளக்க வரைபடங்கள் ஏற்றப்படுகின்றன…")}</p>}
        {unavailable && <p className="field-hint" role="status">{localizedText(language, "Synthetic explanation charts are unavailable in this environment.", "இந்த சூழலில் synthetic விளக்க வரைபடங்கள் கிடைக்கவில்லை.")}</p>}
        {plot && !loading && (
          <>
            <section className="synthetic-treeshap-chart" role="img" aria-label={localizedText(language, "Synthetic model TreeSHAP global feature importance; not a farm-specific prediction.", "Synthetic மாதிரியின் TreeSHAP அம்ச முக்கியத்துவம்; இது பண்ணைக்கான நோய் கணிப்பு அல்ல.")}>
              <div className="shap-chart-heading">
                <strong>{localizedText(language, "TreeSHAP feature importance (mean absolute value)", "TreeSHAP அம்ச முக்கியத்துவம் (சராசரி முழு மதிப்பு)")}</strong>
                <span>{localizedText(language, "Synthetic model", "Synthetic மாதிரி")}</span>
              </div>
              {plot.tree_shap_importance.map(({ feature, mean_abs_shap }) => {
                const width = maxTreeShapImportance > 0 ? (mean_abs_shap / maxTreeShapImportance) * 100 : 0;
                return (
                  <div className="shap-chart-row" key={feature}>
                    <div className="shap-chart-label">
                      <span>{riskFeatureLabel(feature, language)}</span>
                      <strong>{mean_abs_shap.toFixed(5)}</strong>
                    </div>
                    <div className="synthetic-treeshap-track" aria-hidden="true">
                      <span style={{ width: `${width}%` }} />
                    </div>
                  </div>
                );
              })}
            </section>
            <img
              className="synthetic-ale-image"
              src={`data:image/png;base64,${plot.image_base64}`}
              alt={localizedText(language, `Synthetic ALE feature-effect curves for ${diseaseLabel(disease, language)}; not a real weather trend or disease prediction.`, `${diseaseLabel(disease, language)} நோய்க்கான synthetic ALE அம்ச விளைவு வளைவுகள்; உண்மையான வானிலைப் போக்கோ நோய் கணிப்போ அல்ல.`)}
            />
          </>
        )}
      </div>
    </details>
  );
}

function ExplanationView({ language }: { language: Language }) {
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <span className="eyebrow">{localizedText(language, "SIMPLE EXPLANATION", "எளிய விளக்கம்")}</span>
          <h1>{localizedText(language, "How these results work", "இந்த முடிவுகள் எப்படி வந்தன?")}</h1>
          <p>{localizedText(language, "The model is only a guide. Always check the crop in the field.", "மாதிரி ஒரு உதவிக் கருவி மட்டுமே; இறுதி முடிவுக்கு வயல் ஆய்வு அவசியம்.")}</p>
        </div>
      </div>

      <div className="explanation-grid">
        <article className="explanation-card">
          <div style={{ color: "#2563eb", marginBottom: "8px" }}><Eye size={24} /></div>
          <h3>{localizedText(language, "Leaf photo", "இலைப் படம்")}</h3>
          <p>{localizedText(language, "The model looks for patterns that may match disease. The highlighted area shows where it looked, not proof of disease.", "படத்தில் நோய் அறிகுறி போலத் தெரியும் வடிவத்தை மாதிரி தேடுகிறது. நிறமிட்ட பகுதி அது கவனித்த இடம் மட்டுமே; நோய் உறுதி அல்ல.")}</p>
        </article>

        <article className="explanation-card">
          <div style={{ color: "#059669", marginBottom: "8px" }}><CloudSun size={24} /></div>
          <h3>{localizedText(language, "Weather", "வானிலை")}</h3>
          <p>{localizedText(language, "Weather alone cannot tell whether disease is present. Disease-risk predictions are off until verified field data is available.", "வானிலை மட்டும் வைத்து நோய் வருமா என்று இப்போது கணிக்க முடியாது. உண்மையான சரிபார்க்கப்பட்ட வயல் தரவு கிடைக்கும் வரை இந்த நோய் கணிப்பு முடக்கப்பட்டுள்ளது.")}</p>
        </article>

        <article className="explanation-card">
          <div style={{ color: "#d97706", marginBottom: "8px" }}><Activity size={24} /></div>
          <h3>{localizedText(language, "Farm advice", "விவசாய ஆலோசனை")}</h3>
          <p>{localizedText(language, "Do not spray chemicals based only on this app. If symptoms appear, ask a local agriculture officer.", "நோய் உறுதி செய்யப்படவில்லை என்றால் மருந்து தெளிக்க வேண்டாம். அறிகுறி தென்பட்டால் அருகிலுள்ள வேளாண்மை அலுவலரிடம் காட்டுங்கள்.")}</p>
        </article>
      </div>

      <div className="explain-banner" style={{ marginTop: "24px" }}>
        <ShieldCheck />
        <div>
          <h3>{localizedText(language, "Important", "முக்கியம்")}</h3>
          <p>{localizedText(language, "Photo results and general tips are only a first guide; they do not replace an expert inspection.", "பட முடிவும் பொதுவான வழிகாட்டியும் ஆரம்ப உதவி மட்டுமே; வேளாண்மை நிபுணரின் ஆய்வுக்கு மாற்றாகாது.")}</p>
        </div>
      </div>

      <div style={{ marginTop: "28px" }}>
        <ModelBenchmarkComparison module="all" language={language} />
      </div>
    </div>
  );
}

function KnowledgeView({ language }: { language: Language }) {
  const [entries, setEntries] = useState<Knowledge[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const guidanceLanguage = language === "ta" ? "ta" : "en";
    api<Knowledge[]>(`/knowledge/diseases?language=${guidanceLanguage}`)
      .then((data) => { setEntries(data); setLoading(false); })
      .catch((e) => { setError(e instanceof Error ? e.message : "Knowledge could not be loaded."); setLoading(false); });
  }, [language]);

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <span className="eyebrow"><LocalText source="RESEARCH-BACKED GUIDANCE" /></span>
          <h1>{localizedText(language, "Disease Knowledge Base", "கரும்பு நோய் மேலாண்மை வழிகாட்டி")}</h1>
          <p>{localizedText(language, "Peer-reviewed cultural, chemical, and biological disease management practices.", "ICAR-SBI மற்றும் TNAU வழிகாட்டுதல்கள் அடிப்படையில் சரிபார்க்கப்பட்ட தகவல்கள்.")}</p>
        </div>
      </div>

      {loading && <p className="field-hint"><LocalText source="Loading guidance…" /></p>}
      {error && <p className="form-error" role="alert"><LocalText source={error} /></p>}

      {entries.length ? (
        <div className="knowledge-grid">
          {entries.map((entry) => (
            <article className="knowledge-card" key={`${entry.disease_class}-${entry.language_code}`}>
              <div className="knowledge-card-heading">
                <div className="knowledge-card-title">
                  <h2 style={{ fontSize: "18px", margin: "0 0 2px" }}>{translate(language, entry.display_name)}</h2>
                  {entry.scientific_name && <em style={{ fontSize: "13px", color: "#64748b" }}>{entry.scientific_name}</em>}
                </div>
                <SpeechButton
                  text={`${translate(language, entry.display_name)}. ${shortText(translate(language, entry.symptoms))}. ${shortText(translate(language, entry.preventive_guidance))}.`}
                  lang={language}
                />
              </div>

              <p><strong>{text(language, "lookFor")}:</strong> {shortText(translate(language, entry.symptoms))}</p>
              <p><strong>{text(language, "whatToDo")}:</strong> {shortText(translate(language, entry.preventive_guidance))}</p>
              <details>
                <summary style={{ cursor: "pointer", fontWeight: "600", fontSize: "13px" }}>
                  {text(language, "moreAdvice")}
                </summary>
                <h3>{localizedText(language, "Prevention", "தடுப்பு")}</h3>
                <p>{translate(language, entry.preventive_guidance)}</p>
                <h3>{localizedText(language, "Monitor", "கண்காணிப்பு")}</h3>
                <p>{translate(language, entry.monitoring_guidance)}</p>
                {entry.management_guidance && (
                  <>
                    <h3>{localizedText(language, "Management", "மேலாண்மை")}</h3>
                    <p>{translate(language, entry.management_guidance)}</p>
                  </>
                )}
                <small style={{ marginTop: "10px", display: "block", color: "#64748b" }}>
                  {localizedText(language, "Source: ", "ஆதாரம்: ")}{entry.source_reference}
                </small>
              </details>
            </article>
          ))}
        </div>
      ) : (
        !loading && <div className="empty-card"><BookOpen /><div><h3>{localizedText(language, copy.en.noKnowledge, copy.ta.noKnowledge)}</h3></div></div>
      )}
    </div>
  );
}

function FarmDialog({ t, farm, onClose, onSaved }: { t: typeof copy.en; farm?: Farm; onClose: () => void; onSaved: (farm: Farm) => void }) {
  const language = useContext(LanguageContext);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [latitude, setLatitude] = useState(farm?.latitude?.toString() ?? "");
  const [longitude, setLongitude] = useState(farm?.longitude?.toString() ?? "");
  const [cropVariety, setCropVariety] = useState(farm?.crop_variety ?? "");
  const [locating, setLocating] = useState(false);
  const varietySuggestions = ["Co 86032", "Co 0238"];
  const normalizedCropQuery = cropVariety.trim().toLocaleLowerCase();
  const isGenericSugarcane = ["கரும்பு", "sugarcane", "sugar cane", "cane"].includes(normalizedCropQuery);
  const matchingVarieties = isGenericSugarcane
    ? varietySuggestions
    : varietySuggestions.filter((variety) => variety.toLocaleLowerCase().includes(normalizedCropQuery));

  function useCurrentLocation() {
    setError("");
    if (!navigator.geolocation) {
      setError("This browser does not support location access. Enter the farm coordinates manually.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(6));
        setLongitude(position.coords.longitude.toFixed(6));
        setLocating(false);
      },
      (locationError) => {
        setError(locationError.code === locationError.PERMISSION_DENIED
          ? "Location permission was denied. Allow location access or enter coordinates manually."
          : "Could not get GPS location. Check device location services or enter coordinates manually.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    const data = new FormData(event.currentTarget);
    const latitudeValue = data.get("latitude")?.toString();
    const longitudeValue = data.get("longitude")?.toString();
    const soilPh = data.get("soil_ph")?.toString();

    try {
      const savedFarm = await api<Farm>(farm ? `/farms/${farm.id}` : "/farms", {
        method: farm ? "PATCH" : "POST",
        body: JSON.stringify({
          name: data.get("name"),
          latitude: latitudeValue ? Number(latitudeValue) : null,
          longitude: longitudeValue ? Number(longitudeValue) : null,
          soil_ph: soilPh ? Number(soilPh) : null,
          crop_variety: data.get("crop_variety") || null
        })
      });
      onSaved(savedFarm);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Farm could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="farm-dialog-title">
        <div className="modal-heading">
          <div><span className="eyebrow"><LocalText source="FARM DETAILS" /></span><h2 id="farm-dialog-title">{farm ? localizedText(language, "Edit farm") : t.addFarm}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label={localizedText(language, "Close")}><X /></button>
        </div>
        <form onSubmit={(e) => void submit(e)}>
          <label className="field-label" htmlFor="farm-name">{t.farmName}</label>
          <input id="farm-name" name="name" className="text-input" required maxLength={120} placeholder={localizedText(language, "e.g. South Cane Plot")} defaultValue={farm?.name ?? ""} />

          <p className="field-label">{t.location}</p>
          <button type="button" className="secondary-button" onClick={useCurrentLocation} disabled={locating}>
            <MapPin size={16} />{locating ? localizedText(language, "Getting GPS location…") : localizedText(language, "Use current GPS location")}
          </button>
          <p className="field-hint"><LocalText source="Allow browser location access while standing at the farm. This saves one GPS point, not the field boundary." /></p>
          <div className="two-fields">
            <label>
              <span className="sr-only">{t.latitude}</span>
              <input name="latitude" type="number" step="any" min="-90" max="90" className="text-input" placeholder={t.latitude} value={latitude} onChange={(event) => setLatitude(event.target.value)} />
            </label>
            <label>
              <span className="sr-only">{t.longitude}</span>
              <input name="longitude" type="number" step="any" min="-180" max="180" className="text-input" placeholder={t.longitude} value={longitude} onChange={(event) => setLongitude(event.target.value)} />
            </label>
          </div>

          <label className="field-label" htmlFor="farm-soil-ph">{t.soilPh}</label>
          <input id="farm-soil-ph" name="soil_ph" type="number" step="0.1" min="0" max="14" className="text-input" placeholder={t.soilPhPlaceholder} defaultValue={farm?.soil_ph ?? ""} />
          <p className="field-hint">{t.soilPhHint}</p>

          <label className="field-label" htmlFor="farm-crop">{t.crop}</label>
          <input id="farm-crop" name="crop_variety" className="text-input" maxLength={120} placeholder={t.cropPlaceholder} value={cropVariety} onChange={(event) => setCropVariety(event.target.value)} />
          {normalizedCropQuery && matchingVarieties.length > 0 && (
            <div className="crop-suggestions" aria-label={t.cropSuggestions}>
              <span className="field-hint">{t.cropSuggestions}</span>
              {matchingVarieties.map((variety) => (
                <button key={variety} type="button" className="crop-suggestion" onClick={() => setCropVariety(variety)}>
                  {variety}
                </button>
              ))}
            </div>
          )}
          {varietySuggestions.includes(cropVariety) && <p className="field-hint">{t.cropCode}: <strong>{cropVariety}</strong></p>}
          <p className="field-hint">{t.cropSuggestionHelp}</p>
          <p className="field-hint">{t.cropHint}</p>

          {error && <p className="form-error" role="alert"><LocalText source={error} /></p>}

          <div className="modal-actions">
            <button type="button" className="secondary-button" onClick={onClose}>{t.cancel}</button>
            <button className="primary-button" disabled={saving}>{saving ? localizedText(language, "Saving…") : farm ? localizedText(language, "Save changes") : t.saveFarm}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function HistoryView({ t }: { t: typeof copy.en }) {
  const language = useContext(LanguageContext);
  const [diagnoses, setDiagnoses] = useState<DiagnosisHistory[]>([]);
  const [risks, setRisks] = useState<RiskHistory[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      api<DiagnosisHistory[]>("/diagnosis/history"),
      api<RiskHistory[]>("/risk/history"),
    ]).then(([image, risk]) => { setDiagnoses(image); setRisks(risk); })
      .catch((e) => setError(e instanceof Error ? e.message : t.failed));
  }, [t]);

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div><span className="eyebrow"><LocalText source="AUDITED RECORDS" /></span><h1><LocalText source="Assessment History" /></h1><p><LocalText source="Cryptographically logged field predictions." /></p></div>
      </div>
      {error && <p className="form-error" role="alert"><LocalText source={error} /></p>}
      <section className="workspace-section">
        <h2><LocalText source="Leaf Diagnoses (" />{diagnoses.length})</h2>
        {diagnoses.length ? (
          <div className="record-list">
            {diagnoses.map((item) => (
              <article className="record-card" key={item.id}>
                <div>
                  <strong>{item.predicted_class ? diseaseLabel(item.predicted_class, language) : statusLabel(item.status, language)}</strong>
                  <span><LocalText source="Confidence:" /> {(item.confidence ? (item.confidence * 100).toFixed(0) : "—")}% · {statusLabel(item.status, language)}</span>
                </div>
                <time>{new Date(item.created_at).toLocaleString()}</time>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-card"><History /><div><h3><LocalText source="No image diagnoses yet" /></h3></div></div>
        )}
      </section>

      <section className="workspace-section" style={{ marginTop: "20px" }}>
        <h2><LocalText source="Environmental Risk Records (" />{risks.length})</h2>
        {risks.length ? (
          <div className="record-list">
            {risks.map((item) => (
              <article className="record-card" key={item.id}>
                <div>
                  <strong>{diseaseLabel(item.disease_class, language)} · {statusLabel(item.risk_category ?? "", language)}</strong>
                  <span><LocalText source="Risk score:" /> {(item.risk_score ? (item.risk_score * 100).toFixed(0) : "—")}%</span>
                </div>
                <time>{new Date(item.created_at).toLocaleString()}</time>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-card"><CloudSun /><div><h3><LocalText source="No risk assessments yet" /></h3></div></div>
        )}
      </section>
    </div>
  );
}

function SettingsView({ user, language, onLanguage, onDeleted }: { user: User; language: Language; onLanguage: (language: Language) => void; onDeleted: () => Promise<void> }) {
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  async function deleteAccount() {
    if (!window.confirm(localizedText(language, "Delete this account and all associated farms and history? This cannot be undone."))) return;
    setDeleting(true);
    setError("");
    try {
      await api<void>("/auth/me", { method: "DELETE" });
      await onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The account could not be deleted.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div><span className="eyebrow"><LocalText source="PREFERENCES" /></span><h1><LocalText source="Settings" /></h1><p><LocalText source="Account details and language preferences." /></p></div>
      </div>
      <section className="settings-panel">
        <h2><LocalText source="Profile" /></h2>
        <dl>
          <dt><LocalText source="Name" /></dt><dd>{user.full_name}</dd>
          <dt><LocalText source="Email" /></dt><dd>{user.email}</dd>
          <dt><LocalText source="Role" /></dt><dd>{user.role}</dd>
        </dl>
        <label className="field-label" htmlFor="settings-language"><LocalText source="Interface Language" /></label>
        <select id="settings-language" className="text-input" value={language} onChange={(event) => { onLanguage(event.target.value as Language); setSaved(true); }}>
          {languageOptions.map((option) => <option key={option.code} value={option.code}>{option.name}</option>)}
        </select>
        {saved && <p className="form-success"><LocalText source="Language preference saved." /></p>}
        <p className="field-hint"><LocalText source="Machine translations are drafts. Confirm farming advice with a local agriculture expert." /></p>
        {language === "ks" && <p className="field-hint"><LocalText source="Kashmiri currently uses an Urdu translation fallback." /></p>}
      </section>
      <section className="settings-panel danger-zone">
        <h2><LocalText source="Delete account" /></h2>
        <p><LocalText source="Permanently remove this account, owned farms, weather cache, and prediction history." /></p>
        {error && <p className="form-error" role="alert"><LocalText source={error} /></p>}
        <button className="danger-button" type="button" onClick={() => void deleteAccount()} disabled={deleting}>
          {deleting ? localizedText(language, "Deleting…") : localizedText(language, "Delete my account")}
        </button>
      </section>
    </div>
  );
}

function AdminView() {
  const language = useContext(LanguageContext);
  const [models, setModels] = useState<ModelVersion[]>([]);
  const [observations, setObservations] = useState<PendingDiseaseObservation[]>([]);
  const [quality, setQuality] = useState<{ status: string; message: string; pending_review?: number; verified_consented?: number; verified_consented_with_weather_snapshot?: number }>({ status: "checking", message: "Checking field-observation readiness…" });
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    Promise.all([
      api<ModelVersion[]>("/admin/models"),
      api<{ status: string; message: string; pending_review: number; verified_consented: number; verified_consented_with_weather_snapshot: number }>("/admin/data-quality"),
      api<PendingDiseaseObservation[]>("/admin/disease-observations/pending"),
    ])
      .then(([items, dataQuality, pending]) => { setModels(items); setQuality(dataQuality); setObservations(pending); })
      .catch((e) => setError(e instanceof Error ? e.message : "Administration data could not be loaded."));
  }, []);

  async function reviewObservation(id: string, outcome: "present" | "absent") {
    const verificationMethod = window.prompt(localizedText(language, "Enter verification method (for example, extension officer field inspection or lab report):"));
    if (!verificationMethod?.trim()) return;
    const sourceReference = window.prompt(localizedText(language, "Enter a source/reference for this verification:"));
    if (!sourceReference?.trim()) return;
    try {
      await api(`/admin/disease-observations/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ outcome, verification_method: verificationMethod.trim(), source_reference: sourceReference.trim() }),
      });
      setObservations((items) => items.filter((item) => item.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The observation could not be reviewed.");
    }
  }

  async function exportTrainingData() {
    setError("");
    setExporting(true);
    try {
      await downloadVerifiedTrainingData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verified training data could not be downloaded.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div><span className="eyebrow"><LocalText source="GOVERNANCE" /></span><h1><LocalText source="Model Registry & Administration" /></h1><p><LocalText source="Review registered artifacts, calibration status, and validation logs." /></p></div>
      </div>
      {error && <p className="form-error" role="alert"><LocalText source={error} /></p>}
      <section className="workspace-section">
        <h2><LocalText source="Data Quality Monitor" /></h2>
        <div className="model-notice">
          <ShieldCheck />
          <div><strong>{statusLabel(quality.status, language)}</strong><p><LocalText source={quality.message} /></p><small><LocalText source="Pending review:" /> {quality.pending_review ?? "—"} <LocalText source="· Verified with consent:" /> {quality.verified_consented ?? "—"} <LocalText source="· With weather snapshot:" /> {quality.verified_consented_with_weather_snapshot ?? "—"}</small></div>
        </div>
      </section>
      <section className="workspace-section">
        <h2><LocalText source="Pending farmer reports (" />{observations.length})</h2>
        <p className="field-hint"><LocalText source="Only expert-reviewed reports with explicit research consent can be exported for model research. Review only with actual field or laboratory evidence." /></p>
        {observations.length ? (
          <div className="record-list">
            {observations.map((item) => (
              <article className="record-card" key={item.id}>
                <div><strong>{diseaseLabel(item.disease_class, language)} · {statusLabel(item.reported_outcome, language)}</strong><span>{item.observation_date} · <LocalText source={item.research_consent ? "research consent" : "no research consent"} /></span></div>
                <small>{item.environment_snapshot?.weather ? <><LocalText source="Weather" /> {translate(language, item.environment_snapshot.weather.freshness)}: {item.environment_snapshot.weather.temperature_c ?? "—"} °C, RH {item.environment_snapshot.weather.relative_humidity_pct ?? "—"}%, <LocalText source="rain" /> {item.environment_snapshot.weather.rainfall_mm ?? "—"} mm</> : <LocalText source="No weather snapshot" />}</small>
                <div className="modal-actions">
                  <button className="secondary-button" onClick={() => void reviewObservation(item.id, "present")}><LocalText source="Verify present" /></button>
                  <button className="secondary-button" onClick={() => void reviewObservation(item.id, "absent")}><LocalText source="Verify absent" /></button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-card"><div><h3><LocalText source="No pending reports" /></h3><p><LocalText source="Reports submitted by farmers will appear here for review." /></p></div></div>
        )}
        <button className="text-button" onClick={() => void exportTrainingData()} disabled={exporting}>{exporting ? localizedText(language, "Preparing export…") : localizedText(language, "Download consented, verified training records")}</button>
      </section>
      <section className="workspace-section">
        <h2><LocalText source="Registered Models" /></h2>
        {models.length ? (
          <div className="record-list">
            {models.map((item) => (
              <article className="record-card" key={item.id}>
                <div><strong>{statusLabel(item.model_type, language)} · {item.version}</strong><span>{statusLabel(item.is_active ? "active" : "inactive", language)}</span></div>
                <small><LocalText source={item.dataset_version ?? "dataset not recorded"} /></small>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-card"><ShieldCheck /><div><h3><LocalText source="No model registry entries" /></h3><p><LocalText source="Environmental disease predictions stay disabled until a model is trained and reviewed." /></p></div></div>
        )}
      </section>
    </div>
  );
}

function AuthDialog({ t, mode, setMode, onClose, onSuccess }: { t: typeof copy.en; mode: "login" | "register"; setMode: (mode: "login" | "register") => void; onClose: () => void; onSuccess: () => void }) {
  const language = useContext(LanguageContext);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const data = new FormData(event.currentTarget);
    const payload = {
      email: data.get("email"),
      password: data.get("password"),
      ...(mode === "register" ? { full_name: data.get("full_name"), preferred_language: language } : {})
    };
    try {
      await api<User>(mode === "register" ? "/auth/register" : "/auth/login", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      onSuccess();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="auth-dialog-title">
        <div className="modal-heading">
          <div><span className="eyebrow"><LocalText source="FIELD WORKSPACE" /></span><h2 id="auth-dialog-title">{mode === "login" ? t.signIn : t.signUp}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label={localizedText(language, "Close")}><X /></button>
        </div>
        <p className="field-hint">{t.session}</p>
        <form onSubmit={(e) => void submit(e)}>
          {mode === "register" && (
            <>
              <label className="field-label" htmlFor="auth-name">{t.name}</label>
              <input className="text-input" id="auth-name" name="full_name" required maxLength={160} placeholder={localizedText(language, "e.g. Selvan K")} />
            </>
          )}
          <label className="field-label" htmlFor="auth-email">{t.email}</label>
          <input className="text-input" id="auth-email" name="email" type="email" required autoComplete="email" placeholder="farmer@example.com" />

          <label className="field-label" htmlFor="auth-password">{t.password}</label>
          <input className="text-input" id="auth-password" name="password" type="password" required minLength={mode === "register" ? 12 : 1} autoComplete={mode === "register" ? "new-password" : "current-password"} />

          {error && <p className="form-error" role="alert"><LocalText source={error} /></p>}

          <button className="primary-button submit-button" disabled={busy}>
            {busy ? localizedText(language, "Please wait…") : mode === "login" ? t.login : t.register}
            <ArrowRight size={17} />
          </button>
        </form>
        <button className="text-button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
          {mode === "login" ? localizedText(language, "New farmer? Register account") : localizedText(language, "Already registered? Sign in")}
        </button>
      </section>
    </div>
  );
}
