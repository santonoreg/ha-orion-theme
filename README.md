# Orion — a "control room" theme for Home Assistant

Deep navy gradient, glass cards with a thin cyan edge and soft glow, amber highlight.
Made for energy and home dashboards. Pairs with [Fluvy](https://github.com/acosta290/fluvy) cards.

## What is in here

| Path | What |
| --- | --- |
| `themes/orion/orion.yaml` | The theme (HACS "Theme" category). Colours, card glass/glow, sidebar, chart colours. |
| `dashboards/orion-cockpit.yaml` | Demo dashboard with native cards (gauges, tiles, history graph), bound to a Bambu Lab P2S. |
| `hacs.json` | HACS metadata. |

## Install

1. HACS → ⋮ → **Custom repositories** → add `santonoreg/ha-orion-theme`, category **Theme**.
2. Download **Orion**. Your `configuration.yaml` needs
   `frontend: themes: !include_dir_merge_named themes` (Fluvy needs the same line).
3. Developer tools → YAML → **Reload themes**, then Profile → Theme → **Orion**,
   or set `theme: Orion` on a single dashboard view so Fluvy stays everywhere else.
4. Optional: paste `dashboards/orion-cockpit.yaml` into a new dashboard's raw configuration editor.

## Palette

| Role | Colour |
| --- | --- |
| Accent / "on" | `#4fd1d1` cyan |
| Highlight / heat / light | `#f0a030` amber |
| Good | `#3ddc97` |
| Problem | `#ff5c6c` |
| Page | `#07111f` → `#0b1d36` |
| Text | `#e8f1fb` / `#8fa6c1` |

## Roadmap

- Custom cards the theme alone cannot do: the energy-flow ring ("ΣΠΙΤΙ"), tab chips, hourly price bars.
- Build them on Fluvy's card base where that fits (Fluvy is GPL-3.0, so anything derived from its code stays GPL-3.0).
- A matching `.fluvy-palette.json` once the Fluvy import works.

## Credits

Look inspired by a Dutch "Thuis cockpit" dashboard screenshot; no code or personal data taken from it.

No licence chosen yet.
