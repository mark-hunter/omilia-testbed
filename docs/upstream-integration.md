# Upstream Integration Assessment

## Selected revision and source strategy

Element Web is included as the `element-web` Git submodule at tag `v1.12.36`, commit `9eb31af15759ebfee2de5466d77a8af6b0a5da17`. The Git link pins the exact upstream source revision while preserving Element's independent history. No tracked source files in the submodule have been modified for this baseline.

The submodule is the best fit for this experiment because Element must be built with its own workspace and Nx/pnpm tooling, and source-level React changes may eventually be needed. It gives developers the complete source tree without copying it into the testbed or pretending it is a normal Maven dependency. Cloning must include submodules (`git clone --recurse-submodules`) or initialize them with `git submodule update --init --recursive`.

| Approach | Advantages | Costs / limitations | Decision |
|---|---|---|---|
| Git submodule | Exact source pin, direct local development, intact upstream history and license files | Requires submodule-aware clone/update steps; source edits need deliberate divergence tracking | Selected for the experimental baseline |
| Maintained fork | Convenient place for a continuing patch series and custom branches | Creates an ongoing merge/rebase and release-tracking obligation before the need for patches is known | Defer until an accepted internal change cannot use configuration or the Module API |
| Published upstream artifact | Simple dependency declaration and version resolution | Does not provide the source workspace needed for native builds and React-level experiments | Not suitable as the primary integration |
| External configuration/module | Keeps custom code outside Element and is easier to compare across upstream updates | Limited to documented configuration and the versioned/partly alpha Module API | Prefer first for experiments where it is sufficient |

The root Maven project is an orchestrator, not a replacement for Element's build. `omilia-client` runs Element's frozen pnpm install, `apps/web` build, and root Vitest script. It stores the testbed-owned `config.json` under `omilia-client/src/main/config` and copies it to Element's ignored `apps/web/config.json`. Node and pnpm are provisioned into `omilia-client/target`; a small Ant `chmod` execution makes the installed pnpm `.mjs` entry point executable for Nx child processes on this Linux environment. The `dev-env/synapse` directory is intentionally not a Maven module because it defines a runtime test service, not a separately built artifact.

## Project structure and build relationships

- Root `pom.xml` (`net.fhirfactory.harmonia:omilia-testbed`) aggregates the modules and pins Maven frontend tooling plus Node/pnpm versions.
- `omilia-client/pom.xml` owns config delivery and invokes Element's own scripts; it packages no Java application.
- `element-web/` is the pinned upstream worktree and retains its native monorepo, Nx, pnpm, webpack and Vitest structure.
- `dev-env/synapse/` defines the isolated local homeserver, its generated data, and local test-account helpers; generated homeserver data is ignored by Git.
- `docs/` records the source-management decision, verification evidence and recommended experiment sequence.

## Licensing and source-distribution considerations

Element's root `README.md` describes the project as multi-licensed under AGPLv3, GPLv3, or a paid Element Commercial License. Individual source files also carry SPDX expressions that are not identical: for example, `apps/web/src/stores/widgets/WidgetLayoutStore.ts` lists AGPLv3, GPLv3 and Element Commercial alternatives, while files in `packages/module-api` may list AGPLv3 or the commercial license. `LICENSE-COMMERCIAL` states that commercial use requires a valid written agreement.

The submodule strategy preserves upstream notices and does not change the license of Element source or the resulting application. Before distributing modified source or offering it as a network service, review the applicable license choice, each modified file's SPDX header, dependency licenses, notice requirements and any source-availability obligations with the appropriate legal reviewer. The testbed is not granting a commercial license and this assessment is not legal advice.

## Upstream maintenance policy

Keep the gitlink pinned and update it only as an explicit, reviewed change. For each update, record the old/new Element tags or commits, rerun the locked install/build/tests, review changes to configuration and Module API behavior, and retest the experiments that use affected features. Prefer configuration and external modules; if an internal React change becomes necessary, list every changed upstream file and the reason. A maintained fork or a documented patch series should be proposed for architect review before repeated upstream edits are adopted.