# Upstream Integration Assessment

## Selected revision and source strategy

Element Web is included as the `element-web` Git submodule at tag `v1.12.36`, commit `9eb31af15759ebfee2de5466d77a8af6b0a5da17`. The Git link pins the exact upstream source revision while preserving Element's independent history. The E3/E4 prototypes apply an ordered patch series from `omilia-client/src/main/patches/element-web/` to the local worktree; the patches are not committed in the submodule, and the pinned gitlink is unchanged.

The submodule is the best fit for this experiment because Element must be built with its own workspace and Nx/pnpm tooling, and source-level React changes may eventually be needed. It gives developers the complete source tree without copying it into the testbed or pretending it is a normal Maven dependency. Cloning must include submodules (`git clone --recurse-submodules`) or initialize them with `git submodule update --init --recursive`.

| Approach | Advantages | Costs / limitations | Decision |
|---|---|---|---|
| Git submodule | Exact source pin, direct local development, intact upstream history and license files | Requires submodule-aware clone/update steps; source edits need deliberate divergence tracking | Selected for the experimental baseline |
| Maintained fork | Convenient place for a continuing patch series and custom branches | Creates an ongoing merge/rebase and release-tracking obligation before the need for patches is known | Defer until an accepted internal change cannot use configuration or the Module API |
| Published upstream artifact | Simple dependency declaration and version resolution | Does not provide the source workspace needed for native builds and React-level experiments | Not suitable as the primary integration |
| External configuration/module | Keeps custom code outside Element and is easier to compare across upstream updates | Limited to documented configuration and the versioned/partly alpha Module API | Prefer first for experiments where it is sufficient |

The root Maven project is an orchestrator, not a replacement for Element's build. `omilia-client` applies its ordered patch series at `initialize`, runs Element's frozen pnpm install and `apps/web` build, then copies the testbed-owned `config.json` and external modules into Element's ignored web roots. Node and pnpm are provisioned into `omilia-client/target`; a small Ant `chmod` execution makes the installed pnpm `.mjs` entry point executable for Nx child processes on this Linux environment. The `dev-env` service directories are intentionally not Maven modules because they define runtime test fixtures, not separately built artifacts.

## Project structure and build relationships

- Root `pom.xml` (`net.fhirfactory.harmonia:omilia-testbed`) aggregates the modules and pins Maven frontend tooling plus Node/pnpm versions.
- `omilia-client/pom.xml` owns config/module delivery, applies the reversible ordered patch series, and invokes Element's own scripts; it packages no Java application.
- `element-web/` is the pinned upstream worktree and retains its native monorepo, Nx, pnpm, webpack and Vitest structure; it is locally dirty only while the documented E3/E4 patches are applied.
- `dev-env/synapse/`, `dev-env/agora-sim/`, and `dev-env/info-source/` define the isolated local homeserver and E4 fixtures; generated homeserver data is ignored by Git.
- `docs/` records the source-management decision, verification evidence and recommended experiment sequence.

## Licensing and source-distribution considerations

Element's root `README.md` describes the project as multi-licensed under AGPLv3, GPLv3, or a paid Element Commercial License. Individual source files also carry SPDX expressions that are not identical: for example, `apps/web/src/stores/widgets/WidgetLayoutStore.ts` lists AGPLv3, GPLv3 and Element Commercial alternatives, while files in `packages/module-api` may list AGPLv3 or the commercial license. `LICENSE-COMMERCIAL` states that commercial use requires a valid written agreement.

The submodule strategy preserves upstream notices and does not change the license of Element source or the resulting application. Before distributing modified source or offering it as a network service, review the applicable license choice, each modified file's SPDX header, dependency licenses, notice requirements and any source-availability obligations with the appropriate legal reviewer. The testbed is not granting a commercial license and this assessment is not legal advice.

## Upstream maintenance policy

Keep the gitlink pinned and update it only as an explicit, reviewed change. `omilia-client/src/main/scripts/element-patches.sh` supports `check`, idempotent ordered `apply`, and reverse-order `revert`; a context conflict fails instead of silently changing a different upstream implementation. The patches are applied automatically at Maven `initialize`, so the Element worktree will be dirty during local development; `revert` restores the pinned source baseline. For each upstream update, record the old/new tags or commits, rebase and test every patch, review configuration and Module API behavior, and retest affected experiments. Prefer configuration and external modules; a fork is not created by this experiment and should be proposed for Solution Architect review if this patch series becomes a maintained product change. See `docs/widget-containers.md` for the upstream-file inventory and E4 assessment.