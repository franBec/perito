import { execFileSync } from "node:child_process";
import { mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";

type VideoAttachment = {
  name: string;
  path?: string;
};

type TestResult = {
  attachments?: VideoAttachment[];
};

type Spec = {
  title: string;
  tests?: Array<{ results?: TestResult[] }>;
};

type Suite = {
  specs?: Spec[];
  suites?: Suite[];
};

type Report = {
  suites?: Suite[];
};

type Video = {
  title: string;
  path: string;
};

const DEFAULT_SLOW_MO = 500;
const DEFAULT_PACE_MS = 1500;

function positiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value ?? fallback);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");
}

function collectVideos(report: Report): Video[] {
  const videos: Video[] = [];
  const seen = new Set<string>();

  const walk = (suite: Suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        for (const result of test.results ?? []) {
          const video = result.attachments?.find(
            (attachment) =>
              attachment.name === "video" && attachment.path !== undefined,
          );

          if (video?.path === undefined || seen.has(video.path)) {
            continue;
          }

          seen.add(video.path);
          videos.push({ title: spec.title, path: video.path });
        }
      }
    }

    for (const child of suite.suites ?? []) {
      walk(child);
    }
  };

  for (const suite of report.suites ?? []) {
    walk(suite);
  }

  return videos;
}

async function main() {
  const tag = process.argv[2];

  if (!tag) {
    throw new Error("usage: pnpm record:flow @flow:name");
  }

  const safeTag = tag.replace(/[^a-zA-Z0-9_-]+/g, "_");
  const artifactsDirectory = path.resolve("artifacts");
  const reportPath = path.resolve("test-results", "record-report.json");
  const slowMo = positiveNumber(process.env.PW_SLOWMO, DEFAULT_SLOW_MO);
  const paceMs = positiveNumber(process.env.PW_PACE_MS, DEFAULT_PACE_MS);

  await rm("test-results", { recursive: true, force: true });
  await mkdir(artifactsDirectory, { recursive: true });

  execFileSync("pnpm", ["exec", "bddgen"], { stdio: "inherit" });

  let playwrightError: unknown = null;

  try {
    execFileSync(
      "pnpm",
      [
        "exec",
        "playwright",
        "test",
        "--grep",
        tag,
        "--reporter=list,json",
      ],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          PW_VIDEO: "on",
          PW_SLOWMO: String(slowMo),
          PW_PACE_MS: String(paceMs),
          PW_TIMEOUT: process.env.PW_TIMEOUT ?? "120000",
          PLAYWRIGHT_JSON_OUTPUT_NAME: reportPath,
        },
      },
    );
  } catch (error) {
    playwrightError = error;
  }

  const reportText = await readFile(reportPath, "utf8").catch(() => null);

  if (reportText === null) {
    throw playwrightError ?? new Error("No Playwright JSON report was written.");
  }

  const videos = collectVideos(JSON.parse(reportText) as Report);

  if (videos.length === 0) {
    throw new Error("No videos produced. Check the Playwright output.");
  }

  const existing = await readdir(artifactsDirectory);
  const stalePrefix = `${safeTag}-`;

  for (const file of existing) {
    if (file === `${safeTag}.mp4` || file.startsWith(stalePrefix)) {
      await rm(path.join(artifactsDirectory, file), { force: true });
    }
  }

  const outputs: string[] = [];

  for (const [index, video] of videos.entries()) {
    const slug = slugify(video.title) || `scenario-${index + 1}`;
    const output = path.join(
      artifactsDirectory,
      `${safeTag}-${String(index + 1).padStart(2, "0")}-${slug}.mp4`,
    );
    const input = path.isAbsolute(video.path)
      ? video.path
      : path.resolve(video.path);

    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        "-i",
        input,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "22",
        "-preset",
        "slow",
        "-movflags",
        "+faststart",
        output,
      ],
      { stdio: "inherit" },
    );

    outputs.push(output);
  }

  for (const output of outputs) {
    const info = await stat(output);
    console.log(`${(info.size / 1024).toFixed(1)} KB  ${output}`);
  }

  if (playwrightError !== null) {
    throw playwrightError;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
