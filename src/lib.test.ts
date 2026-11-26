import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { resolveRendererFile } from "./renderer-path";
import { isLocalHost, isPositionVisible, loadSettings, MIN_WIDTH, normalizeApiUrl, saveSettings } from "./settings";

function makeRenderer(): string {
  const root = mkdtempSync(join(tmpdir(), "buildcheck-renderer-"));
  mkdirSync(join(root, "assets"));
  writeFileSync(join(root, "index.html"), "<html></html>");
  writeFileSync(join(root, "assets", "index-abc.js"), "console.log(1)");
  return root;
}

test("renderer: existing files are served", () => {
  const root = makeRenderer();
  assert.equal(resolveRendererFile(root, "/assets/index-abc.js"), join(root, "assets", "index-abc.js"));
  assert.equal(resolveRendererFile(root, "/index.html"), join(root, "index.html"));
});

test("renderer: application routes fall back to index.html", () => {
  const root = makeRenderer();
  const index = join(root, "index.html");
  for (const route of ["/", "/catalog", "/b/AbC_123-xyz", "/builds/12", "/admin"]) {
    assert.equal(resolveRendererFile(root, route), index, route);
  }
});

test("renderer: missing assets and traversal attempts are rejected", () => {
  const root = makeRenderer();
  assert.equal(resolveRendererFile(root, "/assets/missing.js"), null);
  assert.equal(resolveRendererFile(root, "/../../secret.txt"), null);
  assert.equal(resolveRendererFile(root, "/..%2F..%2Fsecret.txt"), null);
  assert.equal(resolveRendererFile(root, "/%E0%A4%A"), null);
  assert.equal(resolveRendererFile(root, "/a%00b"), null);
});

test("settings: API address is validated and reduced to the origin", () => {
  assert.equal(normalizeApiUrl(" https://buildcheck.example.ru/api/ "), "https://buildcheck.example.ru");
  assert.equal(normalizeApiUrl("buildcheck.example.ru:8443"), "https://buildcheck.example.ru:8443");
  assert.equal(normalizeApiUrl("http://localhost:8000"), "http://localhost:8000");
  assert.equal(normalizeApiUrl("http://127.0.0.1"), "http://127.0.0.1");
  assert.throws(() => normalizeApiUrl(""), /Укажите адрес/);
  assert.throws(() => normalizeApiUrl("http://example.ru"), /Незащищённое/);
  assert.throws(() => normalizeApiUrl("ftp://example.ru"), /https/);
  assert.throws(() => normalizeApiUrl("https://user:pass@example.ru"), /логин/);
  assert.throws(() => normalizeApiUrl("https://"), /неверно/);
});

test("settings: local host detection", () => {
  assert.ok(isLocalHost("localhost") && isLocalHost("127.0.0.1") && isLocalHost("[::1]"));
  assert.ok(!isLocalHost("localhost.evil.ru") && !isLocalHost("192.168.1.10"));
});

test("window position saved on a disconnected monitor is not reused", () => {
  const primary = { x: 0, y: 0, width: 1920, height: 1040 };
  const second = { x: 1920, y: 0, width: 1920, height: 1040 };
  const win = { x: 2200, y: 100, width: 1360, height: 860 };
  assert.ok(isPositionVisible(win, [primary, second]));
  assert.ok(!isPositionVisible(win, [primary]), "second monitor unplugged");
  assert.ok(isPositionVisible({ x: 100, y: 50, width: 1360, height: 860 }, [primary]));
  assert.ok(isPositionVisible({ x: -1200, y: 50, width: 1360, height: 860 }, [primary]), "160 px still visible");
  assert.ok(!isPositionVisible({ x: -1300, y: 50, width: 1360, height: 860 }, [primary]), "only 60 px visible");
  assert.ok(!isPositionVisible({ x: 100, y: 1030, width: 1360, height: 860 }, [primary]), "title bar below the screen");
  assert.ok(!isPositionVisible(win, []));
});

test("settings: save, load and recover from damage", () => {
  const dir = mkdtempSync(join(tmpdir(), "buildcheck-settings-"));
  const file = join(dir, "nested", "settings.json");

  assert.equal(loadSettings(file).apiBaseUrl, "https://localhost");
  assert.equal(loadSettings(file, "https://prod.example.ru").apiBaseUrl, "https://prod.example.ru");

  saveSettings(file, { apiBaseUrl: "https://my.example.ru", window: { width: 1500, height: 900, x: 10, y: 20, maximized: true } });
  assert.deepEqual(loadSettings(file), {
    apiBaseUrl: "https://my.example.ru",
    window: { width: 1500, height: 900, x: 10, y: 20, maximized: true },
  });

  writeFileSync(file, JSON.stringify({ apiBaseUrl: "javascript:alert(1)", window: { width: 300, height: "big" } }));
  const repaired = loadSettings(file);
  assert.equal(repaired.apiBaseUrl, "https://localhost");
  assert.equal(repaired.window.width, MIN_WIDTH);
  assert.equal(repaired.window.height, 860);

  writeFileSync(file, "{ not json");
  assert.equal(loadSettings(file).apiBaseUrl, "https://localhost");
});
