import "server-only";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

/** A scene: background + text layers; optionally a video clip filling `box` under an RGBA overlay. */
export type ReelScene = { background: Buffer; text: Buffer; video?: { mp4: Buffer; box: { x: number; y: number; w: number; h: number }; overlay: Buffer } | null };
export type ImageMotion = "push-in" | "pull-out" | "pan-left" | "pan-right" | "pan-up" | "still" | "cinematic" | "parallax";
export type TextIn = "rise" | "fade" | "slide-left" | "drop";
export type Transition = "fade" | "dissolve" | "slideleft" | "slideup" | "wipeleft" | "smoothleft" | "circleopen";
/** One entry per scene: duration, camera move, text entrance and the transition into the next scene. */
export type TimelineEntry = { durationSec: number; imageMotion: ImageMotion; textIn: TextIn; transition: Transition };
export type ReelOptions = { sceneSec?: number; lastSceneSec?: number; fadeSec?: number; fps?: number; width?: number; height?: number; timeline?: TimelineEntry[] };

/** Reusable camera-move presets (zoompan expressions on a 2x upscaled still). */
function motionExpr(m: ImageMotion, frames: number) {
  const zIn = (0.1 / frames).toFixed(6);
  const center = { x: "iw/2-(iw/zoom/2)", y: "ih/2-(ih/zoom/2)" };
  switch (m) {
    case "push-in":
      return { z: `min(1+${zIn}*on\\,1.1)`, ...center };
    case "pull-out":
      return { z: `max(1.1-${zIn}*on\\,1)`, ...center };
    case "pan-left":
      return { z: "1.12", x: `(iw-iw/zoom)*(1-on/${frames})`, y: center.y };
    case "pan-right":
      return { z: "1.12", x: `(iw-iw/zoom)*on/${frames}`, y: center.y };
    case "pan-up":
      return { z: "1.12", x: center.x, y: `(ih-ih/zoom)*(1-on/${frames})` };
    case "cinematic":
      // Slow eased push-in with a gentle upward drift.
      return { z: `1+0.09*(1-cos(PI*on/${frames}))/2`, x: center.x, y: `(ih-ih/zoom)*(0.55-0.1*on/${frames})` };
    case "parallax":
      // Background travels one way; the text layer drifts the other (see textInExpr).
      return { z: "1.16", x: `(iw-iw/zoom)*(0.15+0.7*on/${frames})`, y: center.y };
    default:
      return { z: "1", x: "0", y: "0" };
  }
}

/** Reusable text-entrance presets: overlay offsets over the first ~0.8s, then hold. */
function textInExpr(t: TextIn, parallax = false) {
  const ease = (from: number) => `if(lt(t,0.25),${from},if(lt(t,0.8),${from}*(1-(t-0.25)/0.55),0))`;
  const drift = parallax ? "-t*7" : "";
  switch (t) {
    case "slide-left":
      return { x: `${ease(70)}${drift}`, y: "0" };
    case "drop":
      return { x: drift || "0", y: ease(-44) };
    case "fade":
      return { x: drift || "0", y: "0" };
    default:
      return { x: drift || "0", y: ease(36) };
  }
}
export type ReelResult = { mp4: Buffer; durationSec: number };

/** Resolve an ffmpeg binary: FFMPEG_PATH, then the bundled ffmpeg-static, then the system one. */
function ffmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    const p = createRequire(import.meta.url)("ffmpeg-static") as string | null;
    if (p && existsSync(p)) return p;
  } catch {
    // fall through
  }
  return "ffmpeg";
}

function run(bin: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 }, (err, _stdout, stderr) => {
      if (err) reject(new Error(`ffmpeg failed: ${(stderr || err.message).toString().split("\n").slice(-6).join(" ")}`));
      else resolve();
    });
  });
}

/**
 * Motion-designed reel from rendered scene layers. Each scene's background gets a slow camera
 * move (alternating push-in / pull-out), the brand-typeset text layer fades and rises in, and
 * scenes cross-fade. Output: H.264 MP4, 30 fps, yuv420p, silent AAC track, +faststart.
 */
export async function composeReel(scenes: ReelScene[], opts: ReelOptions = {}): Promise<ReelResult> {
  if (scenes.length === 0) throw new Error("A reel needs at least one scene.");
  const fps = opts.fps ?? 30;
  const W = opts.width ?? 1080;
  const H = opts.height ?? 1920;
  const fade = opts.fadeSec ?? 0.5;
  const tl = opts.timeline;
  const durs = scenes.map((_, i) => tl?.[i]?.durationSec ?? (i === scenes.length - 1 ? (opts.lastSceneSec ?? 3.8) : (opts.sceneSec ?? 3.2)));
  const total = durs.reduce((a, b) => a + b, 0) - fade * (scenes.length - 1);

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lumora-reel-"));
  try {
    const args: string[] = ["-y", "-hide_banner", "-loglevel", "error"];
    let input = 0;
    const idx: { bg?: number; video?: number; overlay?: number; fg: number }[] = [];
    for (const [i, s] of scenes.entries()) {
      const fg = path.join(dir, `fg-${i}.png`);
      await fs.writeFile(fg, s.text);
      if (s.video) {
        const clip = path.join(dir, `clip-${i}.mp4`);
        const ov = path.join(dir, `ov-${i}.png`);
        await fs.writeFile(clip, s.video.mp4);
        await fs.writeFile(ov, s.video.overlay);
        args.push("-stream_loop", "-1", "-t", durs[i].toFixed(3), "-i", clip);
        args.push("-loop", "1", "-framerate", String(fps), "-t", durs[i].toFixed(3), "-i", ov);
        idx.push({ video: input, overlay: input + 1, fg: input + 2 });
        input += 2;
      } else {
        const bg = path.join(dir, `bg-${i}.png`);
        await fs.writeFile(bg, s.background);
        args.push("-i", bg); // single frame: zoompan generates the clip
        idx.push({ bg: input, fg: input + 1 });
        input += 1;
      }
      args.push("-loop", "1", "-framerate", String(fps), "-t", durs[i].toFixed(3), "-i", fg);
      input += 1;
    }
    args.push("-f", "lavfi", "-t", total.toFixed(3), "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");
    const audioIndex = input;

    const filters: string[] = [];
    scenes.forEach((s, i) => {
      const frames = Math.round(durs[i] * fps);
      const motion = tl?.[i]?.imageMotion ?? (i % 2 === 0 ? "push-in" : "pull-out");
      const n = idx[i];
      if (s.video && n.video !== undefined && n.overlay !== undefined) {
        // Stock clip: fill its frame, subtle cinematic push, then the matted design overlay on top.
        const b = s.video.box;
        filters.push(
          `[${n.video}:v]fps=${fps},scale=${b.w}:${b.h}:force_original_aspect_ratio=increase,crop=${b.w}:${b.h},scale=${Math.round(b.w * 1.08 / 2) * 2}:-2,crop=${b.w}:${b.h}:'(iw-ow)/2':'(ih-oh)/2-(ih-oh)*0.3*t/${durs[i].toFixed(3)}',setsar=1,pad=${W}:${H}:${b.x}:${b.y}:black,format=rgba[vb${i}]`,
        );
        filters.push(`[vb${i}][${n.overlay}:v]overlay=0:0:format=auto,trim=duration=${durs[i].toFixed(3)},setpts=PTS-STARTPTS,format=yuv420p[b${i}]`);
      } else {
        // Upscale first so the camera move is smooth (zoompan works on whole pixels).
        const m = motionExpr(motion, frames);
        filters.push(`[${n.bg}:v]scale=${W * 2}:${H * 2},zoompan=z='${m.z}':x='${m.x}':y='${m.y}':d=${frames}:s=${W}x${H}:fps=${fps},setsar=1,format=yuv420p[b${i}]`);
      }
      filters.push(`[${n.fg}:v]format=rgba,fade=t=in:st=0.25:d=0.55:alpha=1[f${i}]`);
      const t = textInExpr(tl?.[i]?.textIn ?? "rise", motion === "parallax");
      filters.push(`[b${i}][f${i}]overlay=x='${t.x}':y='${t.y}':eval=frame:format=auto,trim=duration=${durs[i].toFixed(3)},setpts=PTS-STARTPTS,format=yuv420p[s${i}]`);
    });
    let last = "s0";
    let offset = 0;
    for (let i = 1; i < scenes.length; i++) {
      offset += durs[i - 1] - fade;
      const out = i === scenes.length - 1 ? "v" : `x${i}`;
      const transition = tl?.[i - 1]?.transition ?? "fade";
      filters.push(`[${last}][s${i}]xfade=transition=${transition}:duration=${fade}:offset=${offset.toFixed(3)}[${out}]`);
      last = out;
    }
    if (scenes.length === 1) filters.push(`[s0]null[v]`);

    const out = path.join(dir, "reel.mp4");
    args.push(
      "-filter_complex",
      filters.join(";"),
      "-map",
      "[v]",
      "-map",
      `${audioIndex}:a`,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "21",
      "-pix_fmt",
      "yuv420p",
      "-r",
      String(fps),
      "-c:a",
      "aac",
      "-b:a",
      "64k",
      "-shortest",
      "-movflags",
      "+faststart",
      out,
    );
    await run(ffmpegPath(), args, 180_000);
    return { mp4: await fs.readFile(out), durationSec: Number(total.toFixed(2)) };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** First good frame of a video clip as a JPEG (used to lay out the design around it). */
export async function posterFrame(mp4: Buffer, atSec = 0.6): Promise<Buffer> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lumora-poster-"));
  try {
    const src = path.join(dir, "in.mp4");
    const out = path.join(dir, "poster.jpg");
    await fs.writeFile(src, mp4);
    await run(ffmpegPath(), ["-y", "-hide_banner", "-loglevel", "error", "-ss", String(atSec), "-i", src, "-frames:v", "1", "-q:v", "3", out], 30_000);
    return await fs.readFile(out);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
