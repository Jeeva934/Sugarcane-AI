from app.services.image_classifier import assess_prediction_uncertainty


def _ranked(scores: list[float]) -> list[dict]:
    classes = ("Healthy", "Mosaic", "RedRot", "Rust", "Yellow")
    return sorted(
        (
            {"disease_class": name, "uncalibrated_score": score}
            for name, score in zip(classes, scores)
        ),
        key=lambda item: item["uncalibrated_score"],
        reverse=True,
    )


def test_moderate_top_match_is_reported_as_uncertain():
    scores = [0.68, 0.12, 0.08, 0.07, 0.05]

    result = assess_prediction_uncertainty(scores, _ranked(scores))

    assert result["is_uncertain"] is True
    assert result["confidence_level"] == "low / uncertain"
    assert "conservative review threshold" in result["reason"]
    assert result["reason_code"] == "score_below_threshold"


def test_strongly_separated_top_match_passes_uncertainty_gate():
    scores = [0.90, 0.04, 0.03, 0.02, 0.01]

    result = assess_prediction_uncertainty(scores, _ranked(scores))

    assert result["is_uncertain"] is False
    assert result["confidence_level"] == "high"
    assert result["reason"] is None
    assert result["reason_code"] is None
