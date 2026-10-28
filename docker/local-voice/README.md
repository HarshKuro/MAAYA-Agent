# Local Voice Server: Kokoro-82M TTS & faster-whisper STT

Run state-of-the-art neural speech generation and speech-to-text fully offline with dedicated NVIDIA RTX GPU acceleration.

## Models Included

1. **Kokoro-82M (TTS)**:
   - 82M parameter open weights neural TTS model.
   - Ultra-fast, natural speech quality rivaling commercial cloud TTS providers.
   - Default female voice: `af_bella` (also supports `af_sarah`, `bf_emma`, `am_adam`, `bm_george`).
   - Endpoint: `POST /v1/audio/speech` (OpenAI Audio API compliant).

2. **faster-whisper (STT)**:
   - CTranslate2 reimplementation of Whisper.
   - Up to 4x faster than standard Whisper with lower VRAM footprint.
   - Runs on CUDA `float16` on your NVIDIA RTX 3050 GPU.
   - Default model: `Systran/faster-whisper-base.en` (or `Systran/faster-whisper-small`).
   - Endpoint: `POST /v1/audio/transcriptions` (OpenAI Audio API compliant).

---

## Quickstart via Docker Compose

### 1. Start Containers with GPU Acceleration
Run the pre-configured `local-voice` profile in `docker-compose.yml`:

```bash
docker compose --profile local-voice up -d
```

This launches:
- **Kokoro-82M TTS**: `http://localhost:8880/v1/audio/speech`
- **faster-whisper STT**: `http://localhost:8881/v1/audio/transcriptions`

### 2. Configure Environment (`.env`)
Add the following to your `.env` file:

```env
VOICE_PROVIDER=local
LOCAL_TTS_URL=http://127.0.0.1:8880/v1/audio/speech
LOCAL_STT_URL=http://127.0.0.1:8881/v1/audio/transcriptions
KOKORO_VOICE=af_bella
```

### 3. Run MAAYA in Local Voice Mode
```bash
# Launch interactive voice center powered by Kokoro & faster-whisper:
maaya voice -p local

# Or single query with voice input & output:
maaya ask -r 5 --voice --voice-provider local
```

---

## VRAM Footprint on RTX 3050 (4GB)

| Component | VRAM Used | Compute Type |
|---|---|---|
| Kokoro-82M TTS | ~450 MB | FP16 (CUDA) |
| faster-whisper STT (`base.en`) | ~400 MB | FP16 (CUDA) |
| **Total VRAM** | **~850 MB** | **Leaves >3GB free on 4GB RTX 3050** |

