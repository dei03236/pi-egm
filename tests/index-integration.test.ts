import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initializeIntegration, registerPiIntegration, requireIntegration } from "../pi-integration.ts";
import { registerHooks } from "node:module";
import { loadPersonaRegistry, PersonaRegistryInitializationError, UnknownPersonaError } from "../persona-registry.ts";

// Only the two host imports are stubbed; orchestration runs from the real index.ts.
const sources: Record<string, string> = {
  "@earendil-works/pi-coding-agent": "export const getAgentDir = () => '/sdk-agent-dir'; export const createAgentSession = () => { throw Error('unexpected host call'); }; export class DefaultResourceLoader { constructor(options) { this.options = options; } }; export const SessionManager = { inMemory() { throw Error('unexpected host call'); } };",
  "typebox": "export const Type = new Proxy({}, { get: () => (...args) => args });",
};
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (sources[specifier]) return { url: `data:text/javascript,${encodeURIComponent(sources[specifier])}`, shortCircuit: true };
  return next(specifier, context);
} });
const { __testing, default: extension } = await import("../index.ts");
hooks.deregister();

test("resource loader receives the SDK agent directory and integration factory", () => {
  const factory = () => {};
  const loader = __testing.createResourceLoader("/workspace", factory) as any;
  assert.deepEqual(loader.options, {
    cwd: "/workspace", agentDir: "/sdk-agent-dir", extensionFactories: [factory],
  });
});
async function registry(additional: { filename: string; name: string }[] = []) {
  const personas = [{ filename: "synthesizer.md", name: "egm-synthesizer" }, ...additional];
  return loadPersonaRegistry("/fixed", {
    readdir: async () => personas.map(persona => persona.filename),
    lstat: async () => ({ isFile: () => true, isSymbolicLink: () => false }),
    readFile: async (filePath: string) => {
      const filename = filePath.split(/[\\/]/).pop();
      const persona = personas.find(candidate => candidate.filename === filename);
      if (!persona) throw new Error(`unexpected registry path: ${filePath}`);
      return `---\nname: ${persona.name}\n---\nPERSONA`;
    },
    diagnostic: () => {},
  });
}
function harness(outcome: any, options: { readFailure?: boolean; bindFailure?: boolean; promptFailure?: boolean; shutdownFailure?: boolean; guideFailure?: boolean } = {}) {
  const log: string[] = [];
  const reads: string[] = [];
  const creations: any[] = [];
  const loaders: { cwd: string; factory: Function; reloads: number }[] = [];
  const dependencies: any = {
    createResourceLoader: (cwd: string, factory: Function) => {
      const loader = { cwd, factory, reloads: 0, reload: async () => { loader.reloads++; } };
      loaders.push(loader);
      return loader;
    },
    sessionManager: () => ({ getSessionId: () => "child" }),
    createAgentSession: async (config: any) => {
      creations.push(config);
      return { session: {
        abort: async () => { log.push("abort"); },
        bindExtensions: async () => { log.push("bind"); if (options.bindFailure) throw Error("bind failed"); },
        prompt: async (text: string) => { log.push(`prompt:${text}`); if (options.promptFailure) throw Error("prompt failed"); },
        getLastAssistantText: () => "result",
        extensionRunner: { hasHandlers: () => true, emit: async () => { log.push("shutdown"); if (options.shutdownFailure) throw Error("shutdown failed"); } },
        dispose: () => log.push("dispose"),
      } };
    },
    readFile: async (p: string) => {
      reads.push(p);
      if (options.readFailure) throw Error("read failed");
      return "PERSONA";
    },
  };
  const events: any = { emit: (name: string) => log.push(name) };
  const context: any = { cwd: "/work", model: {}, sessionManager: { getSessionId: () => "parent" }, ui: { setStatus: (value: any) => log.push(value ? "status" : "clear") } };
  const integrationOutcome = options.guideFailure
    ? Promise.resolve({ ok: false as const, cause: new Error("guide missing") })
    : Promise.resolve({ ok: true as const, guide: "PI GUIDE" });
  const tool = __testing.createSubagentToolDefinition("/fixed", events, outcome, integrationOutcome, dependencies);
  const invoke = (name: string, selected = tool, signal?: AbortSignal) => selected.execute("id", { subagent_type: name, prompt: "TASK" }, signal, undefined, context);
  return { log, reads, creations, loaders, invoke };
}
function assertCleanup(log: string[]) {
  assert.ok(log.includes("subagents:child:session-created"));
  assert.ok(log.includes("subagents:child:bound"));
  assert.deepEqual(log.slice(-4), ["shutdown", "dispose", "subagents:child:disposed", "clear"]);
}

test("parent and nested tools share one initialization and read only registry paths", async () => {
  let loads = 0;
  const outcome = __testing.initializeRegistry("/fixed", async () => { loads++; return registry(); });
  const h = harness(outcome);
  const result = await h.invoke("egm-synthesizer");
  assert.equal(result.details.status, "completed");
  const nested = h.creations[0].customTools[0];
  await h.invoke(" SyNtHeSiZeR ", nested);
  assert.equal(loads, 1);
  const resolved = (await outcome as any).registry.byNormalizedKey.get("synthesizer").filePath;
  assert.deepEqual(h.reads, [resolved, resolved]);
  assert.ok(h.log.some(item => item.includes("PERSONA") && item.includes("TASK")));
  assertCleanup(h.log);
});

test("initialization rejection is handled before child creation", async t => {
  const unhandled: unknown[] = [];
  const listener = (error: unknown) => unhandled.push(error);
  process.on("unhandledRejection", listener);
  t.after(() => process.off("unhandledRejection", listener));
  const cause = new Error("enumeration unavailable");
  let loads = 0;
  const outcome = __testing.initializeRegistry("/fixed", async () => { loads++; throw cause; });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(unhandled, []);
  const h = harness(outcome);
  await assert.rejects(h.invoke("egm-synthesizer"), (error: any) => {
    assert.ok(error instanceof PersonaRegistryInitializationError);
    assert.equal(error.cause, cause);
    return true;
  });
  await assert.rejects(h.invoke("egm-synthesizer"), PersonaRegistryInitializationError);
  assert.equal(loads, 1);
  assert.deepEqual(h.creations, []);
  assert.deepEqual(h.reads, []);
  assert.deepEqual(h.log, []);
});

test("unknown names are rejected before child-session creation", async () => {
  const outcome = __testing.initializeRegistry("/fixed", () => registry());
  for (const name of ["../../secret", "C:\\secret", "egm-design-critic", "egm-bootstrap", "unknown-bootstrap", "unknown-synthesizer", "missing"]) {
    const h = harness(outcome);
    await assert.rejects(h.invoke(name), UnknownPersonaError);
    assert.deepEqual(h.reads, []);
    assert.deepEqual(h.creations, []);
    assert.deepEqual(h.log, []);
  }
});

test("bind, prompt, shutdown and cancellation failures preserve disposal notifications", async () => {
  const outcome = __testing.initializeRegistry("/fixed", () => registry());
  for (const options of [{ readFailure: true }, { bindFailure: true }, { promptFailure: true }, { shutdownFailure: true }]) {
    const h = harness(outcome, options);
    await assert.rejects(h.invoke("synthesizer"));
    assert.deepEqual(h.log.slice(-4), ["shutdown", "dispose", "subagents:child:disposed", "clear"]);
  }
  const h = harness(outcome);
  await assert.rejects(h.invoke("synthesizer", undefined, AbortSignal.abort()));
  assert.deepEqual(h.log.slice(-4), ["shutdown", "dispose", "subagents:child:disposed", "clear"]);
});
test("tool permissions follow exact registered persona identities, not caller substrings", async () => {
  const outcome = __testing.initializeRegistry("/fixed", () => registry([
    { filename: "bootstrap_orchestrator.md", name: "egm-bootstrap-orchestrator" },
    { filename: "custom-bootstrap.md", name: "egm-custom-bootstrap" },
    { filename: "custom-synthesizer.md", name: "egm-custom-synthesizer" },
    { filename: "design_critic.md", name: "egm-design" },
  ]));
  const synthesizerTools = ["read", "grep", "find", "ls", "write", "invoke_subagent"];
  const bootstrapTools = ["read", "grep", "find", "ls", "write", "edit", "bash", "invoke_subagent"];
  const reviewerTools = ["read", "grep", "find", "ls"];
  for (const [name, expected] of [
    ["egm-synthesizer", synthesizerTools],
    ["synthesizer", synthesizerTools],
    [" SYNTHESIZER ", synthesizerTools],
    ["egm-bootstrap-orchestrator", bootstrapTools],
    ["bootstrap_orchestrator", bootstrapTools],
    ["egm-custom-bootstrap", reviewerTools],
    ["egm-custom-synthesizer", reviewerTools],
    ["egm-design", reviewerTools],
  ] as const) {
    const h = harness(outcome);
    await assert.doesNotReject(h.invoke(name), `persona ${name} should resolve`);
    assert.deepEqual(h.creations[0].tools, expected, name);
    assert.deepEqual(h.creations[0].customTools.map((tool: any) => tool.name), expected.includes("invoke_subagent") ? ["invoke_subagent"] : [], name);
  }
});

test("extension registers the integrated tool and initializes quietly without launching a child", async () => {
  const tools: any[] = [];
  const handlers = new Map<string, Function>();
  extension({
    registerTool: (tool: any) => tools.push(tool),
    on: (event: string, handler: Function) => handlers.set(event, handler),
    events: { emit() {} },
  } as any);
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, "invoke_subagent");
  const notifications: any[] = [];
  await handlers.get("session_start")!({}, {
    hasUI: true, ui: { notify: (...args: any[]) => notifications.push(args) },
  });
  assert.deepEqual(notifications, []);
});

function integrationHandlers(root = "/fixed", guide = Promise.resolve({ ok: true as const, guide: "PI GUIDE" }), role?: "reviewer" | "synthesizer" | "bootstrap") {
  const handlers: Function[] = [];
  registerPiIntegration({ on: (_name: string, handler: Function) => handlers.push(handler) } as any, root, guide, role);
  return handlers;
}

test("Pi adapter injects guide and resolved package root on every run, without changing unrelated sections", async () => {
  const [handler] = integrationHandlers("/installed/egm with spaces");
  for (const prompt of ["Run EGM", "An unrelated task"]) {
    const event = { prompt, systemPrompt: "BASE", systemPromptOptions: { sections: { existing: "KEEP" } } };
    assert.equal(await handler(event), undefined);
    assert.deepEqual(event.systemPromptOptions.sections, {
      existing: "KEEP",
      egm_pi_integration: 'EGM package root: "/installed/egm with spaces"\n\nPI GUIDE',
    });
  }
});

test("Pi adapter supports rendered-prompt hosts and is idempotent across repeated registrations", async () => {
  const [parent] = integrationHandlers();
  const [child] = integrationHandlers("/fixed", undefined, "reviewer");
  let systemPrompt = "BASE";
  for (const handler of [parent, child, parent, child]) {
    const result = await handler({ systemPrompt });
    systemPrompt = result.systemPrompt;
  }
  assert.equal(systemPrompt.split("<egm_pi_integration>").length - 1, 1);
  assert.equal(systemPrompt.split("<egm_pi_role>").length - 1, 1);
  assert.ok(systemPrompt.startsWith("BASE"));
  assert.match(systemPrompt, /Role: Goldfish reviewer/);
  assert.match(systemPrompt, /PI GUIDE/);
});

test("structured child role survives discovered parent adapter in either registration order", async () => {
  const [parent] = integrationHandlers();
  const [child] = integrationHandlers("/fixed", undefined, "synthesizer");
  for (const handlers of [[parent, child], [child, parent]]) {
    const event = { systemPrompt: "BASE", systemPromptOptions: { sections: {} as Record<string, string> } };
    for (const handler of handlers) await handler(event);
    assert.deepEqual(Object.keys(event.systemPromptOptions.sections).sort(), ["egm_pi_integration", "egm_pi_role"]);
    assert.match(event.systemPromptOptions.sections.egm_pi_role, /Role: synthesizer/);
  }
});

test("every child and nested child explicitly loads the role-specific Pi adapter", async () => {
  const outcome = __testing.initializeRegistry("/fixed", () => registry([
    { filename: "bootstrap_orchestrator.md", name: "egm-bootstrap-orchestrator" },
    { filename: "design_critic.md", name: "egm-design" },
  ]));
  for (const [name, expectedRole] of [
    ["egm-design", "Goldfish reviewer"], ["egm-synthesizer", "synthesizer"],
    ["egm-bootstrap-orchestrator", "bootstrap orchestrator"],
  ]) {
    const h = harness(outcome);
    await h.invoke(name);
    assert.equal(h.loaders.length, 1);
    assert.equal(h.loaders[0].cwd, "/work");
    assert.equal(h.loaders[0].reloads, 1);
    assert.equal(h.creations[0].resourceLoader, h.loaders[0]);
    const handlers: Function[] = [];
    h.loaders[0].factory({ on: (_name: string, handler: Function) => handlers.push(handler) });
    const event = { systemPrompt: "BASE", systemPromptOptions: { sections: {} as Record<string, string> } };
    await handlers[0](event);
    assert.match(event.systemPromptOptions.sections.egm_pi_integration, /PI GUIDE/);
    assert.ok(event.systemPromptOptions.sections.egm_pi_role.includes(expectedRole));
    if (name === "egm-synthesizer") {
      await h.invoke("egm-design", h.creations[0].customTools[0]);
      const nestedHandlers: Function[] = [];
      h.loaders[1].factory({ on: (_name: string, handler: Function) => nestedHandlers.push(handler) });
      await nestedHandlers[0](event);
      assert.match(event.systemPromptOptions.sections.egm_pi_role, /Goldfish reviewer/);
    }
  }
});

test("guide failure is handled immediately, reported in parent prompts, and rejected by tools before creating a child", async () => {
  const cause = new Error("missing");
  const failed = initializeIntegration("/fixed", async () => { throw cause; });
  assert.deepEqual(await failed, { ok: false, cause });
  await assert.rejects(requireIntegration("/fixed", failed), (error: any) => {
    assert.match(error.message, /cannot load Pi integration guide.*pi\.md/);
    assert.equal(error.cause, cause);
    return true;
  });
  const [handler] = integrationHandlers("/fixed", failed as any);
  // Pi swallows hook exceptions: the parent policy must be returned, not thrown.
  const event = { systemPrompt: "BASE", systemPromptOptions: { sections: {} as Record<string, string> } };
  await handler(event);
  assert.match(event.systemPromptOptions.sections.egm_pi_integration, /EGM is unavailable/);
  assert.match(event.systemPromptOptions.sections.egm_pi_integration, /Unrelated work may continue/);
  const oldHostResult = await handler({ systemPrompt: "BASE" });
  assert.match(oldHostResult.systemPrompt, /EGM is unavailable/);
  const empty = await initializeIntegration("/fixed", async () => " \n");
  assert.equal(empty.ok, false);

  const outcome = __testing.initializeRegistry("/fixed", () => registry());
  const h = harness(outcome, { guideFailure: true });
  await assert.rejects(h.invoke("synthesizer"), /cannot load Pi integration guide/);
  assert.deepEqual(h.loaders, []);
  assert.deepEqual(h.creations, []);
  assert.deepEqual(h.reads, []);
});

test("adapter updates the effective forced prompt and tolerates mixed legacy/structured handler order", async () => {
  const [parent] = integrationHandlers();
  const [child] = integrationHandlers("/fixed", undefined, "reviewer");
  const legacy = async (event: any) => ({ systemPrompt: event.systemPrompt + "\nLEGACY" });
  for (const chain of [[legacy, parent, child, parent], [parent, legacy, child, parent]]) {
    const options: any = { sections: { unrelated: "KEEP" } };
    const errors: unknown[] = [];
    // Model the documented SDK runner: render after each handler, assign returned
    // systemPrompt to forceSystemPrompt, and catch exceptions without aborting.
    const render = () => options.forceSystemPrompt ?? ("BASE\n" + Object.entries(options.sections).map(([k, v]) => `<${k}>\n${v}\n</${k}>`).join("\n"));
    for (const handler of chain) {
      try {
        const result = await handler({ get systemPrompt() { return render(); }, systemPromptOptions: options });
        if (result?.systemPrompt !== undefined) options.forceSystemPrompt = result.systemPrompt;
      } catch (error) { errors.push(error); }
    }
    const finalPrompt = render();
    assert.deepEqual(errors, []);
    assert.match(finalPrompt, /LEGACY/);
    assert.match(finalPrompt, /PI GUIDE/);
    assert.match(finalPrompt, /Goldfish reviewer/);
    assert.equal(finalPrompt.split("<egm_pi_integration>").length - 1, 1);
    assert.equal(finalPrompt.split("<egm_pi_role>").length - 1, 1);
    assert.equal(options.sections.unrelated, "KEEP");
  }
});

test("real extension supplies bundled Pi guidance, not just another read instruction", async () => {
  const handlers = new Map<string, Function>();
  extension({ registerTool() {}, on: (name: string, handler: Function) => handlers.set(name, handler), events: { emit() {} } } as any);
  const event = { systemPrompt: "BASE", systemPromptOptions: { sections: {} as Record<string, string> } };
  await handlers.get("before_agent_start")!(event);
  const guide = event.systemPromptOptions.sections.egm_pi_integration;
  assert.match(guide, /# Pi integration/);
  assert.match(guide, /Read the bundled `docs\/codex\.md`/);
  assert.match(guide, /current host is Pi/);
  assert.match(guide, /not.*filesystem/);
});

test("published file allowlist retains the adapter and unchanged upstream integration guides", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  for (const file of ["pi-integration.ts", "docs/pi.md", "docs/codex.md", "docs/claude.md"]) {
    assert.ok(manifest.files.includes(file) || (file.startsWith("docs/") && manifest.files.includes("docs/")), file);
    assert.ok((await readFile(new URL("../" + file, import.meta.url), "utf8")).trim(), file);
  }
});
