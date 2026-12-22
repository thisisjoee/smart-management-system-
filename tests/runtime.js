// Run both server entry points with isolated credentials, ports and a disposable replica set.
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { chromium } from "playwright";

const db = await MongoMemoryReplSet.create({
  binary: { version: "8.0.12" },
  replSet: { count: 1 },
});
const portProbe = createServer().listen(0, "127.0.0.1");
await once(portProbe, "listening");
const port = portProbe.address().port;
await new Promise((resolve) => portProbe.close(resolve));
const origin = "http://127.0.0.1:" + port;
const env = {
  ...process.env,
  MONGO_URI: db.getUri("test_runtime"),
  JWT_SECRET: crypto.randomUUID(),
  ADMIN_EMAIL: "seed@demo.test",
  ADMIN_PASSWORD: crypto.randomUUID(),
  PORT: String(port),
  APP_URL: origin,
  LLM_API_KEY: "",
  STT_PROVIDER: "off",
  TTS_PROVIDER: "off",
};
const start = (...args) =>
  spawn(process.execPath, ["scripts/run.js", ...args], {
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "inherit"],
  });
const browser = await chromium.launch({ channel: "msedge" });
try {
  for (let i = 0; i < 2; i++) {
    const seed = start("seed");
    assert.equal((await once(seed, "exit"))[0], 0);
  }
  for (const args of [[], ["dev"]]) {
    const child = start(...args);
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Startup timed out")),
          20000,
        );
        child.stdout.on("data", (buffer) => {
          if (String(buffer).includes("ClinicFlow listening")) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.once("exit", () => {
          clearTimeout(timer);
          reject(Error("Early exit"));
        });
      });
      const page = await browser.newPage();
      page.setDefaultTimeout(12000);
      await page.goto(origin);
      await page.locator("[name=email]").fill(env.ADMIN_EMAIL);
      await page.locator("[name=password]").fill(env.ADMIN_PASSWORD);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.getByText("Today’s schedule").waitFor();
      const snapshot = await page.request.get(origin + "/api/data");
      const data = await snapshot.json();
      assert.equal(data.users.length, 1);
      assert.equal(data.demo, false);
      assert.equal(data.patients.length, 0);
      assert.equal(data.assistant.stt, "off");
      assert(!JSON.stringify(data).includes(env.JWT_SECRET));
      await page
        .getByRole("button", { name: "Speak to Flow Assistant" })
        .click();
      await page.getByText(/Microphone disabled/).waitFor();
      await page.close();
      console.log(
        "PASS bootstrap, login and text-only fallback in " +
          (args.length ? "Vite development" : "production build"),
      );
    } finally {
      if (child.exitCode === null) {
        const ended = once(child, "exit");
        child.kill();
        await ended;
      }
    }
  }
} finally {
  await browser.close();
  await db.stop();
}
