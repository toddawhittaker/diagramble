// The addresses and settings of the stack the server-backed specs run against: the built
// server beside the mock LTI platform, both on localhost (SPEC.md section 1, "Canvas
// launch"). The config starts the processes; the specs only need the addresses.
import { generateKeyPairSync } from "node:crypto";
import { parseOptions, settingsLines } from "../../../packages/mock-lti/src/main.ts";

export const APP_URL = "http://localhost:3000";
export const MOCK_URL = "http://localhost:4000";

/** The seven `LTI_*` settings the mock prints, with a tool key made for this run. */
export function ltiSettings(): Record<string, string> {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const settings: Record<string, string> = {};
  for (const line of settingsLines(parseOptions(["--tool-url", APP_URL, "--port", "4000"]))) {
    const at = line.indexOf("=");
    settings[line.slice(0, at)] = line.slice(at + 1);
  }
  settings["LTI_TOOL_KEY"] = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  return settings;
}
