/**
 * Copyright (c) Microsoft Corporation.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { test as base, type Page, _electron } from "@playwright/test";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import {
  type ReleaseKey,
  downloadAndUnzipCodium,
} from "./downloadAndUnzipCodium.ts";

export { expect } from "@playwright/test";

type TestOptions = {
  fixture: string;
  release: ReleaseKey;
};

type TestFixtures = {
  createTempDir: () => Promise<string>;
  workbox: Page;
};

const isWindows = process.platform === "win32";

const additionalArgsByRelease: Record<ReleaseKey, string[]> = {
  firstSupported: [],
  latest: ["--enable-proposed-api=s-h-a-d-o-w.dev-containers-oss"],
};

export const test = base.extend<TestOptions & TestFixtures>({
  fixture: ["basic", { option: true }],
  release: ["latest", { option: true }],

  workbox: async ({ createTempDir, release, fixture }, use) => {
    const additionalArgs = additionalArgsByRelease[release];
    const defaultCachePath = await createTempDir();
    const userDataPath = path.join(defaultCachePath, "user-data");
    const cacheFixturePath = path.join(defaultCachePath, "fixture");
    await fs.promises.cp(
      path.join(__dirname, "fixtures", fixture),
      cacheFixturePath,
      {
        recursive: true,
      },
    );

    const codiumPath = await downloadAndUnzipCodium(release);
    console.log(`Using VSCodium from ${codiumPath}`);

    const electronApp = await _electron.launch({
      executablePath: codiumPath,
      args: [
        ...additionalArgs,

        // From https://github.com/microsoft/vscode-test/blob/0ec222ef170e102244569064a12898fb203e5bb7/lib/runTest.ts#L126-L160
        // https://github.com/microsoft/vscode/issues/84238
        "--no-sandbox",
        // https://github.com/microsoft/vscode-test/issues/221
        "--disable-gpu-sandbox",
        // https://github.com/microsoft/vscode-test/issues/120
        "--disable-updates",
        "--skip-welcome",
        "--skip-release-notes",
        "--disable-workspace-trust",
        `--extensionDevelopmentPath=${path.join(__dirname, "..")}`,
        `--extensions-dir=${path.join(defaultCachePath, "extensions")}`,
        `--user-data-dir=${userDataPath}`,
        // Logs default to a shared, per-second-timestamped dir in ~/.local/state/VSCodium, which are used for output channels => parallel instances would write to the same output channel.
        `--logsPath=${path.join(userDataPath, "logs")}`,
        isWindows ? process.env["WSL_FIXTURE_PATH"]! : cacheFixturePath,
      ],
    });

    const workbox = await electronApp.firstWindow();
    await workbox.context().tracing.start({
      screenshots: true,
      snapshots: true,
      title: test.info().title,
    });

    await use(workbox);

    const tracePath = test.info().outputPath("trace.zip");
    await workbox.context().tracing.stop({ path: tracePath });
    test.info().attachments.push({
      name: "trace",
      path: tracePath,
      contentType: "application/zip",
    });

    await electronApp.close();

    const logPath = path.join(defaultCachePath, "user-data");
    if (fs.existsSync(logPath)) {
      const logOutputPath = test.info().outputPath("vscode-logs");
      await fs.promises.cp(logPath, logOutputPath, { recursive: true });
    }
  },

  // playwright requires an object for fixtures, even if unused
  // oxlint-disable-next-line no-empty-pattern
  createTempDir: async ({}, use) => {
    const tempDirs: string[] = [];

    await use(async () => {
      const tempDir = await fs.promises.realpath(
        await fs.promises.mkdtemp(path.join(os.tmpdir(), "pwtest-")),
      );
      tempDirs.push(tempDir);
      return tempDir;
    });

    for (const tempDir of tempDirs) {
      await fs.promises.rm(tempDir, { recursive: true });
    }
  },
});
