---
name: youtube-transcript
description: "Fetch, clean, and analyze YouTube video transcripts. Use when the user shares a YouTube link and wants a summary, key points, timestamps, a how-to extracted from a tutorial, or the transcript used as coding context. Trigger words: YouTube, video, transcript, captions, summarize video, what does this video say."
chains_with:
  - communication
  - research
metadata:
  version: 2.0.0
---

# YouTube Transcript

Path selection: MCP server when configured, else yt-dlp. Never fetch the watch page HTML.

| Condition | Path |
|-----------|------|
| MCP server `youtube-transcript` configured | MCP tool `get_transcript` (SSE) |
| otherwise | `yt-dlp` CLI fallback below |

## Path 1 — MCP (when configured)

Call the MCP tool directly:

```
get_transcript { "url": "https://www.youtube.com/watch?v=VIDEO_ID", "lang": "en" }
```

If the tool returns an error or empty segments, fall through to Path 2. Do not retry MCP more than once.

## Path 2 — yt-dlp fallback (no MCP)

```bash
# 1. Fetch auto/manual captions without downloading video
yt-dlp --skip-download --write-auto-sub --sub-lang en --sub-format vtt \
  -o "%(title)s.%(ext)s" "https://www.youtube.com/watch?v=VIDEO_ID"
# → produces "<Title>.en.vtt" in cwd; add -P /tmp/yt to control the directory

# 2. Clean VTT → plain text (dedup rolling captions, strip markup)
sed -e 's/<[^>]*>//g' -e '/^WEBVTT/d' -e '/^Kind:/d' -e '/^Language:/d' \
    -e '/^[0-9][0-9]:[0-9][0-9]:[0-9][0-9]/d' -e '/^[[:space:]]*$/d' \
    Title.en.vtt | awk '!seen[$0]++' > transcript.txt
```

Notes: `--write-auto-sub` grabs auto-generated captions (add `--write-sub` to also try manual ones — prefer manual when both exist). For another language, swap `--sub-lang` (e.g. `en,hi` tries in order). If yt-dlp is missing: `pip install yt-dlp`.

Existing script alternative (yt-dlp Python API, structured JSON out):

```bash
python3 ~/.commandcode/skills/youtube-transcript/scripts/yt_transcript.py \
  --url "https://www.youtube.com/watch?v=VIDEO_ID" --format json --output /tmp/yt/t.json
```

## Failure modes

| Symptom | Cause | Fix |
|---------|-------|-----|
| no `.vtt` file written | video has no captions at all | tell the user; don't transcribe audio |
| `Requested format is not available` | no `en` track | list what exists: `--list-subs`, pick from output |
| auto-subs gibberish at start | ASR warm-up noise | drop first ~3 lines after cleaning |
| HTTP 429 / sign-in required | rate limit or age gate | wait, or try a different network; never bypass |
| empty text after cleaning | dedup ate everything (static captions) | re-run without the `awk` dedup stage |

## Analysis workflow (after transcript.txt exists)

1. **Orient** — read the whole transcript once. Note: topic, claimed audience, video length.
2. **Segment map** — build a timestamp outline: `[mm:ss] section claim` per topic shift (usually 5–12 sections).
3. **Extract** — produce what the user asked for:
   - summary: 5–8 bullets, each tied to a timestamp
   - tutorial → numbered steps + exact commands/links mentioned, verbatim
   - opinions/claims → claim vs supporting-evidence table; flag unsupported claims
4. **Verify** — every timestamp in your output must exist in the transcript; every quote must be verbatim.
5. **Handoff** — coding context: extract only the pattern/steps, cite `[mm:ss]` so the user can jump back.

Keep timestamps `[mm:ss]` in ALL outputs — they are the only navigation the user has back into the video.

## Edge cases

| Case | Handling |
|------|----------|
| Multi-language track available | Prefer manual `en` over auto-generated; note chosen language in output header |
| Auto-translated track only | Flag quality: translations of ASR text compound errors; quote cautiously |
| Music video / no speech | No captions → report "no transcript available", don't fabricate lyrics |
| Chapters disagree with transcript flow | Trust transcript timestamps; mention divergence if user relies on chapter titles |
| >2h videos | Process in 30-min chunks, keep a running outline, merge segment maps before Extract |
| Premieres/live streams | Live auto-caps are lowest quality; warn user and lower quote confidence |

