import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import * as fs from "node:fs/promises";
import * as path from "node:path";

export type IntegrationRole = "reviewer" | "synthesizer" | "bootstrap";
type IntegrationOutcome = { ok: true; guide: string } | { ok: false; cause: unknown };

export function initializeIntegration(
  root: string, readFile: (file: string, encoding: "utf8") => Promise<string> = fs.readFile,
): Promise<IntegrationOutcome> {
  const guidePath = path.join(root, "docs", "pi.md");
  // Convert failures to data immediately, including when no workflow has started.
  return readFile(guidePath, "utf8").then(guide => {
    if (!guide.trim()) throw new Error("The integration guide is empty.");
    return { ok: true as const, guide: guide.trim() };
  }).catch(cause => ({ ok: false as const, cause }));
}

function installationError(root: string, cause: unknown): Error {
  return new Error(`EGM: cannot load Pi integration guide at ${path.join(root, "docs", "pi.md")}. Repair/reinstall the package.`, { cause });
}

export async function requireIntegration(root: string, outcome: Promise<IntegrationOutcome>): Promise<string> {
  const result = await outcome;
  if (!result.ok) throw installationError(root, result.cause);
  return result.guide;
}

const roleGuidance: Record<IntegrationRole, string> = {
  reviewer: "Role: Goldfish reviewer. Examine the supplied target and standards; report missing inputs and findings without editing files or retrieving conversation history/memory.",
  synthesizer: "Role: synthesizer. Dispatch actual isolated reviewers as required, wait for their results, and preserve failed or incomplete reviews in the synthesis.",
  bootstrap: "Role: bootstrap orchestrator. Follow the upstream contract-generation workflow within the existing tool permissions and user approval gates.",
};

function upsertSection(prompt: string, key: string, content: string): string {
  const section = `<${key}>\n${content}\n</${key}>`;
  const pattern = new RegExp(`<${key}>[\\s\\S]*?</${key}>`, "g");
  let found = false;
  const updated = prompt.replace(pattern, () => {
    if (found) return "";
    found = true;
    return section;
  });
  return found ? updated : `${prompt}\n\n${section}`;
}

export function registerPiIntegration(
  pi: ExtensionAPI, root: string, outcome: Promise<IntegrationOutcome>, role?: IntegrationRole,
): void {
  pi.on("before_agent_start", async event => {
    const result = await outcome;
    // Pi catches hook exceptions and continues. Keep a visible, non-throwing
    // failure policy in parent prompts; tools independently reject missing guides.
    const guidance = result.ok ? result.guide
      : "EGM is unavailable: the bundled docs/pi.md is missing, empty, or unreadable. Do not start or continue an EGM workflow. Ask the user to repair/reinstall the package. Unrelated work may continue.";
    const content = `EGM package root: ${JSON.stringify(root)}\n\n${guidance}`;
    // A fixed section key is idempotent when both the installed EGM extension
    // and the explicit child adapter are loaded. The parent never clears a role.
    if (event.systemPromptOptions?.sections) {
      event.systemPromptOptions.sections.egm_pi_integration = content;
      if (role) event.systemPromptOptions.sections.egm_pi_role = roleGuidance[role];
      // A prior rendered-prompt override hides structured sections. Update the
      // effective override too, while keeping sections for transcript replay.
      if (typeof event.systemPromptOptions.forceSystemPrompt !== "string") return;
    }
    // Older Pi versions expose only the chained rendered system prompt.
    const effectivePrompt = event.systemPromptOptions?.forceSystemPrompt ?? event.systemPrompt;
    let systemPrompt = upsertSection(effectivePrompt, "egm_pi_integration", content);
    if (role) systemPrompt = upsertSection(systemPrompt, "egm_pi_role", roleGuidance[role]);
    return { systemPrompt };
  });
}
