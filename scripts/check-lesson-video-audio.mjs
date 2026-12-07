// Quét tiếng video bài học trên Bunny: báo video không có track âm thanh, câm toàn bộ,
// hoặc có đoạn câm tuyệt đối dài (dấu hiệu tiếng bị mất lúc cắt / xuất — lỗi TradingView bài 2-5).
// Chỉ đọc, không ghi DB.
//
// Chạy:
//   node scripts/check-lesson-video-audio.mjs                      # mọi bài học có video
//   node scripts/check-lesson-video-audio.mjs --course tradingview # lọc theo tên khoá (không phân biệt hoa thường)
//   node scripts/check-lesson-video-audio.mjs --guid <video-guid>  # kiểm 1 video vừa upload, trước khi gắn vào bài
//
// Cần ffmpeg: lấy từ FFMPEG_PATH, rồi `ffmpeg` trên PATH, rồi bản đi kèm python imageio-ffmpeg.
// Thoát với mã 1 nếu có video lỗi.
import { createClient } from "@supabase/supabase-js";
import { execFileSync, spawn } from "child_process";
import { readFileSync } from "fs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);

// Cùng mặc định với components/shared/VideoPlayer.tsx
const CDN_HOSTNAME = env.NEXT_PUBLIC_BUNNY_CDN_HOSTNAME || "vz-bf774635-eca.b-cdn.net";
const REFERER = "https://lmsrova.vercel.app/";
// Câm tuyệt đối (mẫu = 0) đo được ở video lỗi là -91 dB; khoảng lặng tự nhiên khi nói vẫn > -60 dB.
const SILENCE_DB = -80;
const MIN_SILENCE_SEC = 3;
// Câm ngắn hơn ngưỡng này thường là chỗ chuyển cảnh lúc dựng → chỉ cảnh báo, không tính lỗi.
const GAP_ERROR_SEC = 10;
const CONCURRENCY = 3;

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function findFfmpeg() {
  const candidates = [process.env.FFMPEG_PATH, "ffmpeg"].filter(Boolean);
  for (const bin of candidates) {
    try {
      execFileSync(bin, ["-version"], { stdio: "ignore" });
      return bin;
    } catch {}
  }
  try {
    return execFileSync("python3", ["-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {}
  console.error("Không tìm thấy ffmpeg. Cài ffmpeg, hoặc đặt FFMPEG_PATH=/đường/dẫn/ffmpeg.");
  process.exit(2);
}

const FFMPEG = findFfmpeg();

function runFfmpeg(url) {
  return new Promise((resolve) => {
    const p = spawn(FFMPEG, [
      "-hide_banner", "-nostats",
      "-headers", `Referer: ${REFERER}\r\n`,
      "-i", url, "-vn",
      "-af", `silencedetect=n=${SILENCE_DB}dB:d=${MIN_SILENCE_SEC},volumedetect`,
      "-f", "null", "-",
    ]);
    let log = "";
    p.stderr.on("data", (d) => (log += d));
    p.on("close", (code) => resolve({ code, log }));
  });
}

async function checkVideo(guid) {
  // File MP4 dự phòng 360p (VideoPlayer dùng) nhẹ nhất; thư viện tắt MP4 thì lùi về HLS 240p.
  let res;
  for (const path of ["play_360p.mp4", "240p/video.m3u8"]) {
    res = await runFfmpeg(`https://${CDN_HOSTNAME}/${guid}/${path}`);
    if (res.code === 0) break;
  }
  const { code, log } = res;
  if (code !== 0 && !/Duration:/.test(log)) return { status: "ERROR", note: "không tải được video từ Bunny" };

  const duration = (() => {
    const m = log.match(/Duration: (\d+):(\d+):([\d.]+)/);
    return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null;
  })();
  if (!/Stream #.*Audio:/.test(log)) return { status: "NO_AUDIO", note: "không có track âm thanh", duration };

  const meanDb = parseFloat(log.match(/mean_volume: (-?[\d.]+|-inf) dB/)?.[1] ?? "-inf");
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  // silence kéo tới hết file thì không có silence_end
  const gaps = starts.map((s, i) => [s, ends[i] ?? duration ?? s]);
  const silentSec = gaps.reduce((t, [s, e]) => t + (e - s), 0);

  if (!isFinite(meanDb) || (duration && silentSec >= duration - 1)) {
    return { status: "SILENT", note: "câm toàn bộ", duration };
  }
  if (gaps.length) {
    const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
    const list = gaps.map(([s, e]) => `${fmt(s)}–${fmt(e)}`).join(", ");
    const longest = Math.max(...gaps.map(([s, e]) => e - s));
    const status = longest >= GAP_ERROR_SEC ? "GAP" : "WARN";
    return { status, note: `câm ${Math.round(silentSec)}s: ${list}`, duration };
  }
  return { status: "OK", note: `${meanDb} dB`, duration };
}

async function loadTargets() {
  const guid = arg("--guid");
  if (guid) return [{ label: `(video ${guid})`, guid }];

  const sb = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
  const { data, error } = await sb
    .from("lessons")
    .select("title, video_url, order_index, modules!inner(order_index, courses!inner(title))")
    .not("video_url", "is", null);
  if (error) throw new Error(`lessons: ${error.message}`);

  const course = arg("--course")?.toLowerCase();
  return data
    .filter((l) => l.video_url && (!course || l.modules.courses.title.toLowerCase().includes(course)))
    .sort(
      (a, b) =>
        a.modules.courses.title.localeCompare(b.modules.courses.title) ||
        a.modules.order_index - b.modules.order_index ||
        a.order_index - b.order_index
    )
    .map((l) => ({ label: `${l.modules.courses.title} › ${l.title}`, guid: l.video_url }));
}

const targets = await loadTargets();
console.log(`Kiểm ${targets.length} video (ffmpeg: ${FFMPEG})\n`);

const results = new Array(targets.length);
let next = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < targets.length) {
      const i = next++;
      results[i] = { ...targets[i], ...(await checkVideo(targets[i].guid)) };
      const r = results[i];
      const icon = { OK: "✅", WARN: "⚠️ " }[r.status] ?? "❌";
      console.log(`${icon} ${r.status.padEnd(8)} ${r.label} — ${r.note} [${r.guid}]`);
    }
  })
);

const bad = results.filter((r) => r.status !== "OK" && r.status !== "WARN");
const warned = results.filter((r) => r.status === "WARN").length;
console.log(
  `\n${results.length - bad.length}/${results.length} video ổn` +
    (warned ? ` (${warned} có đoạn câm ngắn < ${GAP_ERROR_SEC}s, nên nghe lại).` : ".")
);
if (bad.length) {
  console.log("Video lỗi:");
  for (const r of bad) console.log(`  - ${r.label}: ${r.note} [${r.guid}]`);
  process.exit(1);
}
