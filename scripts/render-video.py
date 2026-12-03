import asyncio
import json
import math
import os
import random
import re
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request

import edge_tts
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFilter, ImageFont


def get_media_duration(ffmpeg_exe: str, path: str) -> float:
    proc = subprocess.run(
        [ffmpeg_exe, "-i", path],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="ignore",
    )
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", proc.stderr)
    if not m:
        return 5.0
    h, mins, secs = int(m.group(1)), int(m.group(2)), float(m.group(3))
    return max(1.5, h * 3600 + mins * 60 + secs)


def format_ass_time(seconds: float) -> str:
    cs = int(round(seconds * 100))
    h = cs // 360000
    cs %= 360000
    m = cs // 6000
    cs %= 6000
    s = cs // 100
    cs %= 100
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def split_caption_chunks(text: str, max_words: int = 5) -> list[str]:
    words = text.strip().split()
    if not words:
        return []
    chunks = []
    for i in range(0, len(words), max_words):
        chunks.append(" ".join(words[i : i + max_words]))
    return chunks


def generate_cinematic_bg(
    out_path: str,
    niche: str,
    headline: str,
    scene_index: int,
    accent_hex: str = "#8b5cf6",
):
    w, h = 1080, 1920
    palettes = [
        ((10, 8, 28), (48, 22, 92), (168, 85, 247)),
        ((8, 18, 34), (14, 58, 92), (34, 211, 238)),
        ((18, 10, 24), (76, 20, 62), (244, 114, 182)),
        ((9, 14, 24), (24, 38, 72), (99, 102, 241)),
    ]
    c_top, c_mid, c_glow = palettes[scene_index % len(palettes)]

    img = Image.new("RGB", (w, h), c_top)
    draw = ImageDraw.Draw(img)

    # Vertical gradient
    for y in range(h):
        t = y / h
        r = int(c_top[0] * (1 - t) + c_mid[0] * t * 0.7)
        g = int(c_top[1] * (1 - t) + c_mid[1] * t * 0.7)
        b = int(c_top[2] * (1 - t) + c_mid[2] * t * 0.7)
        draw.line([(0, y), (w, y)], fill=(r, g, b))

    # Atmospheric radial glow
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    cx = w // 2 + (scene_index % 2 * 120 - 60)
    cy = int(h * 0.42)
    for radius in range(520, 40, -40):
        alpha = int(18 * (1 - radius / 540))
        gdraw.ellipse(
            [cx - radius, cy - radius, cx + radius, cy + radius],
            fill=(c_glow[0], c_glow[1], c_glow[2], alpha),
        )
    glow = glow.filter(ImageFilter.GaussianBlur(40))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    draw = ImageDraw.Draw(img)

    # Starfield / subtle particles
    rng = random.Random(42 + scene_index * 17)
    for _ in range(180):
        sx = rng.randint(0, w - 1)
        sy = rng.randint(0, h - 1)
        size = rng.choice([1, 1, 2, 3])
        brightness = rng.randint(110, 245)
        draw.ellipse([sx, sy, sx + size, sy + size], fill=(brightness, brightness, 255))

    # Subtle geometric radar / signal rings in center
    for ring_r in [160, 260, 360]:
        draw.ellipse(
            [cx - ring_r, cy - ring_r, cx + ring_r, cy + ring_r],
            outline=(c_glow[0], c_glow[1], c_glow[2]),
            width=2,
        )

    # Load Windows Arial Bold or fallback
    font_paths = [
        "C:/Windows/Fonts/arialbd.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arial.ttf",
    ]
    font_badge = font_title = ImageFont.load_default()
    for fp in font_paths:
        if os.path.exists(fp):
            font_badge = ImageFont.truetype(fp, 30)
            font_title = ImageFont.truetype(fp, 56)
            break

    # Top niche pill
    badge_text = niche.upper()
    bbox = draw.textbbox((0, 0), badge_text, font=font_badge)
    bw = bbox[2] - bbox[0] + 48
    bx = (w - bw) // 2
    draw.rounded_rectangle([bx, 180, bx + bw, 244], radius=32, fill=(24, 24, 38), outline=c_glow, width=2)
    draw.text((bx + 24, 196), badge_text, font=font_badge, fill=(235, 235, 255))

    # Center headline
    words = headline.split()
    lines = []
    cur = []
    for word in words:
        cur.append(word)
        test_line = " ".join(cur)
        tb = draw.textbbox((0, 0), test_line, font=font_title)
        if tb[2] - tb[0] > 880 and len(cur) > 1:
            cur.pop()
            lines.append(" ".join(cur))
            cur = [word]
    if cur:
        lines.append(" ".join(cur))

    y_start = int(h * 0.36)
    for idx, ln in enumerate(lines[:4]):
        tb = draw.textbbox((0, 0), ln, font=font_title)
        lw = tb[2] - tb[0]
        lx = (w - lw) // 2
        ly = y_start + idx * 72
        draw.text((lx + 3, ly + 3), ln, font=font_title, fill=(0, 0, 0))
        draw.text((lx, ly), ln, font=font_title, fill=(255, 255, 255))

    img.save(out_path, quality=95)


async def synthesize_voice(text: str, out_mp3: str, voice: str, rate: str):
    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)
    await comm.save(out_mp3)


async def render_job(spec_path: str):
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    niche = spec.get("niche", "Mistérios e Curiosidades")
    voice = spec.get("voice", "pt-BR-AntonioNeural")
    rate = spec.get("rate", "+10%")
    output_mp4 = spec["output_mp4"]
    scenes = spec["cenas"]

    os.makedirs(os.path.dirname(os.path.abspath(output_mp4)), exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        scene_videos = []
        scene_audios = []
        ass_events = []
        cursor = 0.0

        for i, sc in enumerate(scenes):
            narration = sc["narracao"].strip()
            headline = sc.get("texto_tela", spec.get("titulo", "")).strip()

            mp3_path = os.path.join(tmp, f"voice_{i}.mp3")
            await synthesize_voice(narration, mp3_path, voice, rate)
            dur = get_media_duration(ffmpeg_exe, mp3_path) + 0.15
            scene_audios.append(mp3_path)

            # Subtitle timing across exact voiceover duration
            chunks = split_caption_chunks(narration, max_words=5)
            if chunks:
                chunk_dur = dur / len(chunks)
                for ci, chunk in enumerate(chunks):
                    st = cursor + ci * chunk_dur
                    et = cursor + (ci + 1) * chunk_dur
                    clean_chunk = chunk.replace("{", "").replace("}", "")
                    ass_events.append(
                        f"Dialogue: 0,{format_ass_time(st)},{format_ass_time(et)},Default,,0,0,0,,{clean_chunk.upper()}"
                    )
            cursor += dur

            bg_img = os.path.join(tmp, f"bg_{i}.png")
            custom_img = sc.get("imagem_path")
            if custom_img and os.path.exists(custom_img):
                with Image.open(custom_img) as im:
                    im = im.convert("RGB")
                    # Fit/crop to 1080x1920 (9:16)
                    target_ratio = 1080 / 1920
                    src_ratio = im.width / im.height
                    if src_ratio > target_ratio:
                        new_w = int(im.height * target_ratio)
                        left = (im.width - new_w) // 2
                        im = im.crop((left, 0, left + new_w, im.height))
                    else:
                        new_h = int(im.width / target_ratio)
                        top = (im.height - new_h) // 2
                        im = im.crop((0, top, im.width, top + new_h))
                    im = im.resize((1080, 1920), Image.Resampling.LANCZOS)
                    im.save(bg_img, quality=95)
            else:
                generate_cinematic_bg(bg_img, niche, headline, i)

            frames = max(30, int(round(dur * 30)))
            scene_mp4 = os.path.join(tmp, f"scene_{i}.mp4")

            # Smooth Ken Burns zoom-in
            zoom_expr = "min(zoom+0.0012,1.18)"
            subprocess.run(
                [
                    ffmpeg_exe,
                    "-y",
                    "-loop", "1",
                    "-i", bg_img,
                    "-vf", f"scale=1080:1920,zoompan=z='{zoom_expr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s=1080x1920:fps=30,format=yuv420p",
                    "-t", f"{dur:.3f}",
                    "-c:v", "libx264",
                    "-preset", "fast",
                    "-pix_fmt", "yuv420p",
                    scene_mp4,
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            scene_videos.append(scene_mp4)

        # Write ASS subtitle file
        ass_path = os.path.join(tmp, "subs.ass")
        ass_content = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,62,&H00FFFFFF,&H0000FFFF,&H00000000,&H96000000,-1,0,0,0,100,100,0,0,1,5,2,2,60,60,360,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""" + "\n".join(ass_events)
        with open(ass_path, "w", encoding="utf-8") as f:
            f.write(ass_content)

        # Concat video list & audio list
        v_list = os.path.join(tmp, "vlist.txt")
        with open(v_list, "w", encoding="utf-8") as f:
            for sv in scene_videos:
                f.write(f"file '{sv.replace(os.sep, '/')}'\n")

        raw_video = os.path.join(tmp, "raw_video.mp4")
        subprocess.run(
            [ffmpeg_exe, "-y", "-f", "concat", "-safe", "0", "-i", v_list, "-c", "copy", raw_video],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        # Concat voiceovers with slight 0.15s padding per clip
        a_inputs = []
        a_filter_parts = []
        for idx, sa in enumerate(scene_audios):
            a_inputs.extend(["-i", sa])
            a_filter_parts.append(f"[{idx}:a]apad=pad_dur=0.15[a{idx}]")
        concat_a = "".join(f"[a{i}]" for i in range(len(scene_audios)))
        voice_wav = os.path.join(tmp, "voice_full.wav")
        subprocess.run(
            [
                ffmpeg_exe,
                "-y",
                *a_inputs,
                "-filter_complex",
                f"{';'.join(a_filter_parts)};{concat_a}concat=n={len(scene_audios)}:v=0:a=1[vout]",
                "-map", "[vout]",
                voice_wav,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        total_dur = cursor
        # Subtle warm dark ambient pad (C2 + G2 + Eb3 soft low-pass) mixed at low volume under voice
        ass_escaped = ass_path.replace("\\", "/").replace(":", "\\:")
        subprocess.run(
            [
                ffmpeg_exe,
                "-y",
                "-i", raw_video,
                "-i", voice_wav,
                "-f", "lavfi",
                "-i", f"aevalsrc=0.18*sin(2*PI*65.41*t)+0.12*sin(2*PI*98.00*t)+0.08*sin(2*PI*155.56*t):d={total_dur:.3f}:s=44100",
                "-filter_complex",
                (
                    f"[0:v]ass='{ass_escaped}'[vsub];"
                    "[2:a]lowpass=f=240,volume=0.12,afade=t=in:st=0:d=1.5,"
                    f"afade=t=out:st={max(0, total_dur-2):.2f}:d=2[bgm];"
                    "[1:a]volume=1.15[vox];"
                    "[vox][bgm]amix=inputs=2:duration=first:dropout_transition=2[aout]"
                ),
                "-map", "[vsub]",
                "-map", "[aout]",
                "-c:v", "libx264",
                "-preset", "medium",
                "-crf", "20",
                "-c:a", "aac",
                "-b:a", "192k",
                "-movflags", "+faststart",
                output_mp4,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

    print(json.dumps({"ok": True, "output_mp4": output_mp4, "duration_seconds": round(cursor, 2)}))


if __name__ == "__main__":
    asyncio.run(render_job(sys.argv[1]))
