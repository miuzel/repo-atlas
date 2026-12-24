# Repo Atlas v2.7.1

**See how an AI-built codebase came to be.**

Repo Atlas is an agent skill and a local Git visualization tool for people who want to understand, not just generate, software. It turns a repository's history into an interactive 3D code city and connects it to the requirements that shaped it.

- Explore the codebase as a city: buildings represent files, height represents physical lines, roof styles hint at file roles, and lights show recent changes.
- Scrub the timeline to see files appear, move and disappear across sampled Git snapshots.
- Overlay feature clouds and inspect actual Goals from DSH Graph or OpenSpec. Search by title, identifier, version or state; follow attributable source files and commit evidence.
- Open source navigation and project-specific file-header descriptions. Request a richer Goal ledger only when you need it.
- Keep the map offline. No project dependencies are installed or executed, and no LLM calls are required by the deterministic collector or renderer.

## New in v2.7.1

File tooltips show the filename, directory, and any available header description from the selected snapshot. Icons summarize file metrics.

## New in v2.7.0

- Navigate the 3D city with held WASD keys and hold Space to pan by dragging. Explore islands, streets, bridges and landscaped plots.
- Use an optional `city_plan` to size and group districts from project evidence. Review the reasons and sources in district details.
- Follow deduplicated Goal droplets and gradient relation bands. Unrelated buildings dim and stop intercepting clicks.
- Add optional, sourced defect records to show façade wear and small sparks. Browse the visual key on demand and use roof filters directly above the map.

## Quick start

Requirements: Git, Python 3.10+, PyYAML 6.

```sh
git clone https://github.com/miuzel/repo-atlas.git
cd repo-atlas
python3 -m venv ~/.venvs/repo-atlas
~/.venvs/repo-atlas/bin/python -m pip install -r requirements.txt
~/.venvs/repo-atlas/bin/python -I scripts/atlas.py /path/to/project
```

Open `tmp/repo-atlas/atlas.html` under the target Git root. Keep the folder for updates. If Git does not ignore this folder, the CLI warns you. Keep private maps out of commits. Repo Atlas leaves ignore rules unchanged.

To use a dedicated folder inside or outside the repository, supply it as the second argument on every run, including updates to old caches. For example, `python3 -I scripts/atlas.py /path/to/project ~/maps/my-project --render` refreshes an existing map there. Use a separate folder per project.

## Install as an agent skill

Clone or copy this whole repository into your agent's skills folder as `repo-atlas`, so the folder contains `SKILL.md` directly. For example, Codex can discover skills under `~/.agents/skills/`. Reload skills, or ask your agent to read `SKILL.md` and follow it.

Try: **“Use Repo Atlas to map this repository. Extract the core capability blocks from real requirements and source evidence. Leave detailed Goal ledgers blank unless requested.”**

## Update and explore

```sh
# Re-render existing facts and user-edited mainline.yaml
python3 -I scripts/atlas.py /path/to/project --render

# Refresh latest snapshot file-header descriptions
python3 -I scripts/atlas.py /path/to/project --headers-only

# Prepare an on-demand ledger template for a real Goal ID
python3 -I scripts/atlas.py /path/to/project --render --ledger g-001
```

Use the environment where PyYAML is installed. See [usage and schema](references/usage.md) and [layout and classification](references/layout.md) for details.

## Evidence and limits

Repo Atlas samples the first-parent Git history and statically detects source-reference clues. It does not trace runtime calls, guarantee complete test coverage, or infer business priority from code size. Structural role hints and inferred capability mappings are labeled. Missing evidence remains unknown. A generated HTML map may contain repository paths, commit and requirement titles, and extracted headers; review it before sharing. It is kept local by default.

## 中文

**AI 持续写代码，负责人仍然应该能理解项目怎样演化。** Repo Atlas 将 Git 沿革、代码城市和需求云结合起来，让你从功能、实现、测试及证据多个层级观察项目。它兼容 DSH Graph / OpenSpec，也能用于普通 Git 仓库。按需补充 Goal 账本，避免对整个代码库逐文件调用大模型。详见 [使用说明](references/usage.md)。

## License

[MIT](LICENSE).
