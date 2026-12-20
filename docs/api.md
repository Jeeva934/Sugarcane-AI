# API reference

The interactive OpenAPI UI is available at `/docs` when the backend is running.
All application endpoints use `/api/v1`.

| Area | Routes |
|---|---|
| Auth | `POST /auth/register`, `/auth/login`, `/auth/logout`; `GET /auth/me`; `PATCH /auth/me` |
| Farms | `GET/POST /farms`; `GET/PATCH/DELETE /farms/{farm_id}` |
| Weather | `GET /weather/current?farm_id=...`, `GET /weather/history?farm_id=...`, `GET /weather/trends?farm_id=...`, `POST /weather/refresh?farm_id=...`, `POST /weather/guidance`, `POST /weather/guidance/all` |
| Risk | `POST /risk/predict`, `GET /risk/history`, `GET /risk/{prediction_id}`, `GET /risk/{prediction_id}/explanation` |
| Image diagnosis | `POST /diagnosis/predict` (multipart `file`, `consent_to_external_processing=true`, optional `language_code`, optional `farm_id` query); `GET /diagnosis/history`, `GET /diagnosis/{diagnosis_id}`, legacy `GET /diagnosis/{diagnosis_id}/heatmap` |
| Synthetic demonstration | `POST /demo/fusion/predict` (development only; multipart `file` and `farm_id`); `GET /demo/ale/{disease_class}` (development only) |
| Knowledge | `GET /knowledge/diseases?language=en|ta`, `GET /knowledge/diseases/{disease_class}?language=en|ta` |
| Admin | `GET /admin/models`, `POST /admin/knowledge`, `PATCH /admin/knowledge/{knowledge_id}`, `GET /admin/data-quality` |
| Health | `GET /health/live`, `GET /health/ready` |

Authentication uses an HttpOnly, SameSite session cookie. Configure secure
cookies and HTTPS in production. `/auth/forgot-password` is omitted until an
email delivery provider and token lifecycle are configured. Image diagnosis
requires a backend `GEMINI_API_KEY` and explicit per-upload consent via
`consent_to_external_processing=true`; images are sent to Google Gemini and
are not stored by this application. The backend strips image metadata and
resizes the image before sending it. The API returns a structured subject
assessment, qualitative model-reported confidence, explanation, visible
signs, and cautious next steps in the requested `language_code`. A disease
class is returned only when Gemini identifies a sugarcane leaf and reports a
high- or medium-confidence class from Healthy, Mosaic, RedRot, Rust, or Yellow;
medium-confidence results are presented as possible, preliminary findings.
Unrelated, unclear, or low-confidence images receive no disease class or
disease-specific advice.
When the optional local model disagrees with a medium-confidence result, the
local model's top class is shown only as a low-confidence candidate, and the
conflicting visual explanation and actions are withheld.
Published symptom descriptions for these classes are supplied as comparison
context; only symptoms visible in the uploaded image should drive a result.
Diagnosis metadata is saved by default; pass `save_to_history=false` for
language-only reanalysis. When the experimental local image model is enabled
and configured, a Grad-CAM++ overlay is returned only if its predicted class
matches the displayed result. This overlay visualizes the local model's focus,
not Gemini's reasoning, and is not proof of a diagnosis; uploaded images and
overlays are not stored. Results are preliminary and not field-validated;
confirm symptoms with an agricultural expert before treatment. Gemini remains
fallible, so this behavior does not guarantee perfect rejection of unrelated
images.

`GET /weather/trends?farm_id=...` returns daily temperature, humidity, and
rainfall estimates for the previous seven days from Open-Meteo. The frontend
plots these observations as a selectable trend chart; they are not disease
predictions or on-farm sensor measurements.

The development-only `POST /demo/fusion/predict` route combines the
experimental EfficientNetV2 output with synthetic-only XGBoost scores and
returns a demonstration-only late-fusion ranking, SHAP drivers, an ALE plot,
and Grad-CAM++ visualization. It is hidden in production and does not create
diagnosis or risk history records. Synthetic scores are not real disease
signals and must not guide farm decisions. Wilt is omitted from fusion because
the current image classifier has no Wilt class. YOLO is not run because no
bounding-box dataset or trained detector artifact is available.

`GET /demo/ale/{disease_class}` returns one of the five precomputed synthetic
ALE charts and mean-absolute TreeSHAP feature importances for the Weather &
Disease page. Both describe synthetic model behavior; they are not real weather
trends, disease observations, or farm-specific predictions, and are hidden in
production.

The demonstration route is disabled in production.

`POST /weather/guidance` accepts one `disease_class`; `POST /weather/guidance/all`
screens Mosaic, RedRot, Rust, Yellow, and Wilt separately. Both require an
authenticated user, a farm with GPS coordinates, available current or cached
weather, and a backend `GEMINI_API_KEY`. The selected language is used when
supplied; otherwise, the user's saved interface language is used. Guidance uses
current temperature, humidity, rainfall, wind, and up to seven previous days of
Open-Meteo estimates, plus crop and soil context. The batch prompt requires
disease-specific weather support before assigning moderate/high suitability
and includes only safe, non-chemical prevention context. The UI highlights
moderate/high levels and collapses low or insufficient-data results.

These are qualitative weather-suitability categories, not calibrated disease
probabilities, diagnoses, or forecasts; weather alone cannot establish pathogen
presence. Open-Meteo values are gridded estimates, not on-farm sensor readings.
Farm GPS, weather, selected diseases, and saved crop/soil details are sent to
Gemini; the UI discloses this before the action. Keep the key in the backend
environment; never put it in frontend configuration.
