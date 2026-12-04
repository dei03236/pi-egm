# Changelog

Notable changes to `@tklu/pi-egm` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versions refer to this Pi fork, not upstream EGM releases. Historical entries
were reconstructed from Git history; their dates reflect version-bump commits
and do not independently establish npm publication dates.

## [0.7.0] - 2026-12-04

### Changed

- Sync selected bundled upstream skills and documentation with Google's EGM
  v0.2.0 as of 2026-12-04, retaining the Pi-specific integration layer.
- Refresh the README with upstream workflow guidance, a step-by-step first-design
  walkthrough, review requirements, and updated documentation links.
- Include the full `docs/` directory in the npm package, including architecture,
  FAQ, design documents, and documentation assets.

## [0.6.2] - 2026-11-30

### Fixed

- Pass the SDK's `getAgentDir()` result to `DefaultResourceLoader` when creating
  subagent resource loaders, preventing the missing-directory `startsWith`
  error on Pi 1.7.0 and other affected SDK versions.
- Add regression coverage for forwarding the SDK agent directory.

## [0.6.1] - 2026-11-30

### Added

- Pi-owned integration guide (`docs/pi.md`) and runtime adapter
  (`pi-integration.ts`), without modifying upstream skills.
- Automatic Pi guidance and resolved package-root paths in parent and child
  runs, with role-specific instructions for reviewers, synthesizers, and
  bootstrap orchestrators.
- Regression tests for guidance injection, nested child adapters, prompt
  overrides, missing-guide handling, and package contents.
- This changelog.

### Fixed

- Include the unchanged upstream `docs/codex.md` and `docs/claude.md` guides
  in npm packages so bundled references can resolve.
- Adapt upstream host-specific instructions to Pi while retaining portable
  review safeguards and user approval gates.
- Avoid duplicate integration guidance and preserve child roles when multiple
  adapter registrations are present.
- Preserve integration guidance when an earlier extension has supplied a
  rendered system-prompt override.
- Reject subagent calls before child creation when the Pi guide is missing,
  empty, or unreadable. Parent prompts report EGM as unavailable without
  preventing unrelated Pi work.

## [0.6.0] - 2026-11-25

### Added

- EGM Lite workflow for smaller changes, including its skill, documentation,
  and test scenarios.

### Changed

- Refresh upstream bootstrap and review workflows, shared execution
  instructions, and supporting documentation.
- Update the README's Pi workflow guidance.

## [0.5.4] - 2026-11-16

### Fixed

- Keep successful persona initialization silent to avoid disrupting Pi's
  terminal UI.
- Report persona registry problems through Pi's UI rather than raw terminal
  output.

### Added

- Optional persona diagnostics through `PI_EGM_DEBUG_LOG`.
- Regression coverage for quiet extension initialization.

## [0.5.3] - 2026-11-16

### Changed

- Refine the README's installation and usage documentation.

## [0.5.2] - 2026-11-16

### Changed

- Update README and npm package metadata for the public Pi fork.
- Consolidate fork documentation into the README.

## [0.5.1] - 2026-11-12

### Added

- Session-local persona registry with explicit handling of unknown and
  ambiguous persona names.
- Regression coverage for persona resolution, integration behavior, and
  deployment previews.

### Fixed

- Replace unsafe persona-path fallback behavior with registered persona
  resolution.
- Determine synthesizer and bootstrap tool permissions from resolved persona
  identities rather than caller-supplied name substrings.
- Harden deployment preview behavior.

## [0.5.0] - 2026-11-12

### Changed

- Refresh bundled skills, personas, resources, and documentation from upstream
  EGM.

### Added

- Inventive catalyst persona.

## Fork foundation - 2026-11-11

Based on the imported `@rizkiaprita/egm@0.3.2` npm package. These changes
preceded this fork's first recorded version bump; they are not a separate
published release.

### Fixed

- Announce child sessions before binding extensions so permission prompts
  can be forwarded to the parent, including nested runs.
- Propagate cancellation to child sessions.
- Await child extension shutdown before session disposal.
