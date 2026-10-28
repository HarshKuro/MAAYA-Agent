"""
MAAYA Local Unified Voice Server (Kokoro-82M TTS + faster-whisper STT)
Accelerated via dedicated NVIDIA RTX 3050 GPU (CUDA)
Exposes OpenAI-compatible /v1/audio/speech and /v1/audio/transcriptions endpoints.
"""

import io
import os
import torch
import soundfile as sf
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Response
from pydantic import BaseModel
from typing import Optional

app = FastAPI(title="MAAYA Local Voice Server (Kokoro-82M & faster-whisper)", version="1.0.0")

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
COMPUTE_TYPE = "float16" if DEVICE == "cuda" else "int8"
WHISPER_MODEL_NAME = os.getenv("WHISPER_MODEL", "Systran/faster-whisper-base.en")
KOKORO_LANG = os.getenv("KOKORO_LANG", "a")  # 'a' = American English

print(f"[MAAYA Voice Server] Initializing on device: {DEVICE} ({torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU'})")

# Lazy model loaders
_whisper_model = None
_kokoro_pipeline = None


def get_whisper():
    global _whisper_model
    if _whisper_model is None:
        from faster_whisper import WhisperModel
        print(f"[STT] Loading faster-whisper model: {WHISPER_MODEL_NAME} ({COMPUTE_TYPE})...")
        _whisper_model = WhisperModel(WHISPER_MODEL_NAME, device=DEVICE, compute_type=COMPUTE_TYPE)
        print("[STT] faster-whisper model loaded successfully.")
    return _whisper_model


def get_kokoro():
    global _kokoro_pipeline
    if _kokoro_pipeline is None:
        from kokoro import KPipeline
        print(f"[TTS] Loading Kokoro-82M pipeline (lang={KOKORO_LANG}, device={DEVICE})...")
        _kokoro_pipeline = KPipeline(lang_code=KOKORO_LANG, device=DEVICE)
        print("[TTS] Kokoro-82M pipeline loaded successfully.")
    return _kokoro_pipeline


class SpeechRequest(BaseModel):
    model: Optional[str] = "kokoro"
    input: str
    voice: Optional[str] = "af_bella"
    response_format: Optional[str] = "wav"
    speed: Optional[float] = 1.0


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "device": DEVICE,
        "gpu_name": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        "vram_allocated_mb": round(torch.cuda.memory_allocated(0) / (1024 * 1024), 2) if torch.cuda.is_available() else 0,
        "tts_model": "Kokoro-82M",
        "stt_model": WHISPER_MODEL_NAME,
    }


@app.post("/v1/audio/speech")
async def generate_speech(req: SpeechRequest):
    """
    OpenAI-compatible Text-To-Speech endpoint using Kokoro-82M.
    """
    text = req.input.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Input text cannot be empty.")

    voice = req.voice or "af_bella"
    speed = req.speed or 1.0

    try:
        pipeline = get_kokoro()
        generator = pipeline(text, voice=voice, speed=speed, split_pattern=r'\n+')

        audio_segments = []
        sample_rate = 24000

        for _, _, audio in generator:
            audio_segments.append(audio)

        if not audio_segments:
            raise HTTPException(status_code=500, detail="Kokoro generated no audio output.")

        import numpy as np
        combined = np.concatenate(audio_segments)

        out_buffer = io.BytesIO()
        sf.write(out_buffer, combined, sample_rate, format='WAV')
        out_buffer.seek(0)

        return Response(content=out_buffer.read(), media_type="audio/wav")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Speech synthesis error: {str(e)}")


@app.post("/v1/audio/transcriptions")
async def transcribe_audio(
    file: UploadFile = File(...),
    model: Optional[str] = Form(None),
    language: Optional[str] = Form(None),
    response_format: Optional[str] = Form("json"),
):
    """
    OpenAI-compatible Speech-To-Text endpoint using faster-whisper.
    """
    try:
        audio_bytes = await file.read()
        if len(audio_bytes) == 0:
            return {"text": ""}

        audio_stream = io.BytesIO(audio_bytes)
        whisper = get_whisper()

        lang = language if language and language != "unknown" else None
        segments, info = whisper.transcribe(audio_stream, language=lang, beam_size=5)

        full_text = " ".join([seg.text.strip() for seg in segments if seg.text.strip()])

        return {
            "text": full_text,
            "language": info.language if info else "en",
            "duration": round(info.duration, 2) if info else 0.0,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Transcription error: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8880"))
    uvicorn.run(app, host="0.0.0.0", port=port)

