# Architecture

```mermaid
flowchart LR
  Browser[React + TypeScript frontend] -->|HTTP-only session cookie| API[FastAPI /api/v1]
  API --> Auth[Authentication and access control]
  API --> Services[Farm, weather, knowledge, history services]
  Services --> DB[(SQLite)]
  Weather[Open-Meteo current conditions] --> Services
  API -->|image only after per-upload consent| Gemini[Gemini multimodal leaf screening]
  Gemini --> API
  API -. explicit unavailable until validated artifacts .-> Risk[XGBoost / SHAP / ALE adapter]
  API -. development demonstration only .-> Image[Experimental EfficientNetV2 classifier]
```

The environmental and image modules are separate for real inference. The
development-only `/demo/environmental-risk` endpoint applies explicitly
synthetic XGBoost models to farm weather inputs, and `/demo/fusion/predict`
combines the resulting demo scores with EfficientNetV2 image scores. Their
outputs, SHAP values, and ALE plots are not disease predictions and are never
saved to prediction history. Both routes are disabled in production. YOLO is
not used because no suitable bounding-box training data or detector artifact is
available, and the evaluated crop pipeline was rejected for field inference.
Wilt is also omitted from the fused ranking because the image classifier has no
matching Wilt class.

The normal `POST /diagnosis/predict` path uses the configured Gemini model after
the user explicitly consents to image transfer. It returns a disease class only
for high- or medium-confidence sugarcane-leaf assessments; medium-confidence
classes are marked as possible, preliminary findings. Unrelated, unclear, and
low-confidence images receive no disease class. Uploaded image bytes are not
stored by the application. If the experimental local image model is enabled
and configured, a disagreement with a medium-confidence result changes the
displayed class to the local model's low-confidence top candidate and withholds
the conflicting explanation/actions. A Grad-CAM++ overlay is returned only
when its class agrees with the displayed result; it visualizes the local
model's focus, not Gemini's reasoning, and is not stored.

External weather data is fetched only for a farm whose user supplied
coordinates; provider failure falls back to visibly cached observations and
does not imply freshness.

## Current implementation boundary

Implemented: account registration/login/logout, secure cookie sessions,
user-owned farms, current Open-Meteo observation retrieval and caching, reviewed
knowledge CRUD API, bounded upload validation, consented Gemini leaf screening,
rate limiting, health checks, history persistence, audit logging, account
deletion, and explicit model-unavailable responses for unconfigured services.

Not implemented: validated environmental-risk inference, YOLO detector inference, production late fusion,
historical weather backfill, persistent image/object storage, password reset,
production account-management UI beyond deletion, PWA/offline inference,
production-grade distributed rate limiting, and full frontend test suite.

Farm records can store one user-permitted GPS point and optional manually
measured soil pH. Current Open-Meteo weather is displayed as context only.
Without matching, verified disease observations and a validated model artifact,
the environmental-risk API does not produce disease scores.
