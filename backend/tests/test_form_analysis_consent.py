import pytest
from fastapi import HTTPException

from api.routes.form_analysis import analyze_form_video


@pytest.mark.asyncio
async def test_form_analysis_rejects_video_before_reading_without_explicit_consent():
    class UnreadableUpload:
        async def read(self, *_args, **_kwargs):
            raise AssertionError("A clip must not be read without consent")

        async def close(self):
            raise AssertionError("A clip must not be opened or closed without consent")

    with pytest.raises(HTTPException) as exc:
        await analyze_form_video(
            UnreadableUpload(),
            "squat",
            "side",
            False,
            {"user_id": "athlete-1"},
        )

    assert exc.value.status_code == 400
    assert "Consent is required" in exc.value.detail
