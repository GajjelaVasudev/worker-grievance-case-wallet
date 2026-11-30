import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { isSafePwaApiBypassUrl } from "../src/pwa/usePwaLifecycle.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, "../public");

test("manifest.webmanifest conforms to Lilac Meadow tokens and references existing icon files", () => {
  const manifestPath = path.join(publicDir, "manifest.webmanifest");
  const raw = fs.readFileSync(manifestPath, "utf8");
  const manifest = JSON.parse(raw) as {
    name: string;
    short_name: string;
    start_url: string;
    display: string;
    background_color: string;
    theme_color: string;
    icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  };

  assert.equal(manifest.name, "Worker Grievance Case Wallet");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.background_color, "#FAF9FD");
  assert.equal(manifest.theme_color, "#1F212E");

  const sizes = new Set(manifest.icons.map((icon) => icon.sizes));
  assert.ok(sizes.has("192x192"), "Manifest must include 192x192 icon");
  assert.ok(sizes.has("512x512"), "Manifest must include 512x512 icon");
  assert.ok(
    manifest.icons.some((icon) => icon.purpose === "maskable" && icon.sizes === "512x512"),
    "Manifest must include 512x512 maskable icon"
  );

  for (const icon of manifest.icons) {
    const relativePath = icon.src.replace(/^\/+/, "");
    const diskPath = path.join(publicDir, relativePath);
    assert.ok(fs.existsSync(diskPath), `Icon referenced in manifest missing on disk: ${icon.src}`);
    assert.ok(fs.statSync(diskPath).size > 0, `Icon file is empty: ${icon.src}`);
  }

  assert.ok(
    fs.existsSync(path.join(publicDir, "icons/apple-touch-icon.png")),
    "apple-touch-icon.png must exist for iOS install support"
  );
});

test("service worker caches static shell only and never intercepts /api/* or background syncs audio", () => {
  const swPath = path.join(publicDir, "sw.js");
  const swSource = fs.readFileSync(swPath, "utf8");

  assert.match(swSource, /url\.pathname\.startsWith\(["']\/api\/["']\)/);
  assert.match(swSource, /if\s*\(\s*request\.method\s*!==\s*["']GET["']\s*\)/);
  assert.match(swSource, /SKIP_WAITING/);
  assert.doesNotMatch(swSource, /addEventListener\(["']sync["']/);
  assert.doesNotMatch(swSource, /BackgroundSync/);
});

test("isSafePwaApiBypassUrl protects dynamic API routes from shell caching", () => {
  assert.equal(isSafePwaApiBypassUrl("/api/cases"), true);
  assert.equal(isSafePwaApiBypassUrl("/api/recordings/123"), true);
  assert.equal(isSafePwaApiBypassUrl("/api/cases/abc/evidence"), true);
  assert.equal(isSafePwaApiBypassUrl("/"), false);
  assert.equal(isSafePwaApiBypassUrl("/index.html"), false);
  assert.equal(isSafePwaApiBypassUrl("/manifest.webmanifest"), false);
  assert.equal(isSafePwaApiBypassUrl("/icons/icon-192.png"), false);
});
