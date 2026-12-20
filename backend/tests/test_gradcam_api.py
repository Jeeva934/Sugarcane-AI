from io import BytesIO

from PIL import Image


def test_gemini_diagnosis_does_not_claim_a_local_gradcam(client, monkeypatch):
    import app.api.routes as routes

    client.post(
        "/api/v1/auth/register",
        json={
            "email": "gemini_diagnosis_tester@example.com",
            "password": "a-strong-password-123",
            "full_name": "Test Farmer",
        },
    )
    monkeypatch.setattr(routes.settings, "gemini_api_key", "test-key")
    monkeypatch.setattr(
        routes,
        "analyze_leaf_image",
        lambda **kwargs: {
            "subject": "sugarcane_leaf",
            "condition": "Healthy",
            "confidence": "high",
            "explanation": "No visible disease signs.",
            "visible_signs": [],
            "recommended_actions": ["Continue routine monitoring."],
        },
    )
    buffer = BytesIO()
    Image.new("RGB", (20, 20), "green").save(buffer, format="JPEG")

    response = client.post(
        "/api/v1/diagnosis/predict",
        files={"file": ("healthy_leaf.jpg", buffer.getvalue(), "image/jpeg")},
        data={"consent_to_external_processing": "true", "language_code": "en"},
    )
    assert response.status_code == 200
    assert response.json()["predicted_class"] == "Healthy"
    assert response.json()["heatmap_base64"] is None

    diagnosis_id = client.get("/api/v1/diagnosis/history").json()[0]["id"]
    heatmap_response = client.get(f"/api/v1/diagnosis/{diagnosis_id}/heatmap")
    assert heatmap_response.status_code == 404
