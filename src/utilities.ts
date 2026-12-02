import { commands, Uri, workspace, type WorkspaceFolder } from "vscode";
import path from "node:path";
import { EXTENSION_ID } from "./constants.ts";

export function getConfigUri(ws: WorkspaceFolder) {
  return Uri.joinPath(ws.uri, ".devcontainer", "devcontainer.json");
}

export function getHomeDir(): string {
  return process.env["HOME"] ?? process.env["USERPROFILE"] ?? "";
}

export function getWorkspaceFolder(): WorkspaceFolder | undefined {
  return workspace.workspaceFolders?.[0];
}

export async function hasDevcontainerConfig(ws: WorkspaceFolder | undefined) {
  if (!ws) {
    return false;
  }
  try {
    // Resolve the config via the VS Code filesystem API rather than Node's fs: When we're "running" in the dev container, the extension is still on the host and fs.existsSync would run on the local machine.
    await workspace.fs.stat(getConfigUri(ws));
    return true;
  } catch {
    return false;
  }
}

function makeWorkspaceSlug(wsFsPath: string): string {
  const name = path.basename(wsFsPath).toLowerCase();
  let slug = name.replaceAll(/[^a-z0-9._-]+/gu, "-");
  slug = slug.replaceAll(/^[._-]+|[._-]+$/gu, "");
  return slug || "workspace";
}

export function getHostAlias(wsFsPath: string): string {
  const slug = makeWorkspaceSlug(wsFsPath);
  return `${EXTENSION_ID}-${slug}`;
}

export async function updateDevcontainerContext() {
  await commands.executeCommand(
    "setContext",
    `${EXTENSION_ID}.hasConfig`,
    await hasDevcontainerConfig(getWorkspaceFolder()),
  );
}

export const DEFAULT_DOCKER_PATH = "docker";

// Path or name of the Docker-compatible CLI (e.g. `podman`), from the `dev-containers-oss.dockerPath` setting.
export function getDockerPath(): string {
  const value = workspace
    .getConfiguration(EXTENSION_ID)
    .get<string>("dockerPath", DEFAULT_DOCKER_PATH);
  return value.trim() || DEFAULT_DOCKER_PATH;
}

// Path or name of the Docker Compose-compatible CLI (e.g. `podman-compose`), from the `dev-containers-oss.dockerComposePath` setting.
export function getDockerComposePath(): string {
  const value = workspace
    .getConfiguration(EXTENSION_ID)
    .get<string>("dockerComposePath", "");
  return value.trim();
}

// Where a quoted value will be parsed:
// - "sh": a POSIX shell script (e.g. the WSL availability check). Single quotes, nothing expands.
// - "ssh": an ssh_config `ProxyCommand`, which ssh hands to the platform shell (cmd.exe on
//   Windows, where single quotes don't work). Double quotes, and backslashes stay literal so
//   Windows paths survive.
export type QuoteStyle = "sh" | "ssh";

// Quote a command line argument. Only when it needs it, so simple words like the default `docker` stay untouched.
export function quoteCliArgument(value: string, style: QuoteStyle): string {
  const safe = style === "ssh" ? /^[\w./:\\+@%=-]+$/u : /^[\w./:+@%=-]+$/u;
  if (safe.test(value)) {
    return value;
  }
  return style === "ssh"
    ? `"${value.replaceAll('"', String.raw`\"`)}"`
    : `'${value.replaceAll("'", String.raw`'\''`)}'`;
}
