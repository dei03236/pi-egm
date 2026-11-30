# Pi integration

This is the Pi-owned adapter for unchanged upstream EGM skills, personas, and
resources. Apply these rules when executing EGM workflows, not to unrelated work.

## Host and upstream guides

The current host is Pi, not Codex, ChatGPT Work, Claude Code, or Cowork.
The extension supplies the resolved EGM package root alongside this guide.

Read the bundled `docs/codex.md` when an upstream skill requests its integration
guidance. Retain its portable safeguards, using the Pi mappings below instead
of its host-specific APIs. The original `docs/claude.md` is also bundled for
reference; a Claude-only prerequisite does not apply in Pi. Do not expand
`CLAUDE_PLUGIN_ROOT`, guess another host's cache, install another host's plugin,
or execute its packaging/test commands to run a Pi workflow.

## Bundled paths and personas

Resolve `agents/`, `resources/`, and integration guides against the supplied
EGM package root, never against similarly named files in the user's project.
Resolve a skill's `references/` against that installed skill's directory.
Resolve user inputs and generated artifacts against the working directory.
Do not guess an installation path.

Use Pi's `invoke_subagent` with the registered persona name, task `prompt`,
optional `mode`, and explicit `context_files`. The persona registry resolves
actual filenames and rejects unknown or ambiguous names. Do not invent filename
mappings or use Codex's `spawn_agent`, `fork_context`, or `fork_turns` options.

## Goldfish review and isolation

Use actual isolated child sessions for Goldfish reviewers, including reviewers
launched by a synthesizer. If the tool is unavailable, stop the review and report
the limitation; never simulate reviewers in the parent conversation.

Supply the target and required standards explicitly, using absolute paths for
bundled files. The tool supplies the registered persona text. Require reviewers
to examine the target, supplied standards, and selected supporting files before
returning findings. Report inaccessible or missing required inputs as an
incomplete review, not as a clean result.

Do not pass the parent transcript, private reasoning, expected answers, or
unselected conversational context to reviewers. During Goldfish review, do not
retrieve conversation history or persistent memory to fill gaps in the target.
This restriction does not prohibit ordinary parent-session memory use outside
the isolated review.

Fresh conversation context is not filesystem, instruction-file, or extension
isolation. In-memory sessions and read-only reviewer tools do not prove that
project instructions or other host resources are excluded. Do not claim stronger
isolation without a separate probe of the actual child context.

Wait for real reviewer completion before synthesizing. Preserve failures,
cancellations, timeouts, missing inputs, and empty results as incomplete work.
A tool's completion label alone does not establish a complete or clean review.
Do not claim that required reads were independently verified without evidence.

## Questions, approvals, and artifacts

Upstream question payloads express intent, not a literal Pi API. Inspect the
available structured question tool and adapt to its actual schema. If it is
unavailable, ask in plain text and wait. Preserve readiness checks, section
approvals, and implementation gates; unavailable tooling is not user approval.

Honor an explicit `EGM artifact directory: <path>` from the user's instructions.
Resolve relative paths against the working directory. Before creating or writing
to a directory outside that workspace (after resolving symbolic links), obtain
confirmation. If confirmation is declined or unavailable, use the working
directory and explain why.

Use clear Markdown links to generated artifacts with paths suitable for Pi.
Codex-specific link restrictions are not universal Pi requirements. Respect the
project's file-editing, line-ending, and permission rules.

## Role boundaries

The parent coordinates the workflow and obtains user approvals. Ordinary
reviewers report findings without changing files. Synthesizers combine actual
reviewer results and may dispatch isolated reviewers. Bootstrap orchestrators
retain their existing contract-generation role and tool permissions.

This guide adapts execution; it does not grant tools, elevate permissions, or
replace upstream workflow stages and standards.
