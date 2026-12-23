# Orion — a "control room" theme for Home Assistant

Deep navy gradient, glass cards with a thin cyan edge and soft glow, amber highlight.
Made for energy and home dashboards. Pairs with [Fluvy](https://github.com/acosta290/fluvy) cards.

## What is in here

| Path | What |
| --- | --- |
| `themes/orion.yaml` | The theme (HACS "Theme" category): Home Assistant colours, card glass/glow, sidebar, chart colours, and the `fluvy-*` variables so Fluvy cards wear Orion colours. One dark look, also used when the user is in light mode. |
| `examples/orion-cockpit-fluvy.yaml` | The cockpit dashboard built on Fluvy cards (welcome, people, stats, tabs, devices, energy flow, printer, hourly power). |
| `examples/orion-cockpit.yaml` | Demo dashboard with native cards (gauges, tiles, history graph), bound to a Bambu Lab P2S. |
| `dist/orion-cockpit-card.js` | The cockpit card: welcome, people, stats, tabs, devices, glowing energy-flow ring, 3D printer, hourly power bars. No dependencies; styled on its own. |
| `examples/orion-device-cards.yaml` | `orion-device-card` (3D printer, washing machine, air purifier) and `orion-flow-card` (live energy flow) for sections views. |
| `orion-glow-card` (in the same file) | Wraps any card (e.g. a tile) and gives it a coloured border and glow while its entity is on / home; people away are dimmed. `{type: custom:orion-glow-card, card: {type: tile, entity: light.x}}` |
| `orion-filter-card` (in the same file) | Floor chips, and the rooms of the chosen floor. Cards wrapped in `orion-glow-card` hide when none of their entities is on that floor / in that room (entities with no area always show). |
| `examples/orion-cockpit-card.yaml` | A panel view using that card (the look of the original mock-up). |
| `hacs.json` | HACS metadata. |

## Install

1. HACS → ⋮ → **Custom repositories** → add `santonoreg/ha-orion-theme`, category **Theme**.
2. Download **Orion**. Your `configuration.yaml` needs
   `frontend: themes: !include_dir_merge_named themes` (Fluvy needs the same line).
3. Developer tools → YAML → **Reload themes**, then Profile → Theme → **Orion**,
   or set `theme: Orion` on a single dashboard view so Fluvy stays everywhere else.
4. Optional: paste `examples/orion-cockpit.yaml` into a new dashboard's raw configuration editor.

## Palette

| Role | Colour |
| --- | --- |
| Accent / "on" | `#4fd1d1` cyan |
| Highlight / heat / light | `#f0a030` amber |
| Good | `#3ddc97` |
| Problem | `#ff5c6c` |
| Page | `#07111f` → `#0b1d36` |
| Text | `#e8f1fb` / `#8fa6c1` |

## Cockpit card

Register `dist/orion-cockpit-card.js` as a **JavaScript module** dashboard resource (copy it to `/config/www/`,
or point to it on jsDelivr pinned to a commit), then use `examples/orion-cockpit-card.yaml`.
The energy flow only shows what you meter: nodes without power draw are dimmed.

## Fluvy cards

Install [Fluvy](https://github.com/acosta290/fluvy) first. Orion defines the same variable names a
Fluvy theme defines, with its own values, so the cards follow the theme without a palette import.
Fluvy cards get the Orion colours and cyan edge; the soft glow applies to Home Assistant's own cards.
If a Fluvy update adds new variables, they have to be added here too.

## Roadmap

- A visual editor for the cockpit card.

## Credits

Look inspired by a Dutch "Thuis cockpit" dashboard screenshot; no code or personal data taken from it.

No licence chosen yet. The theme follows Fluvy's variable names and reuses its spacing and type values;
Fluvy is GPL-3.0, so consider GPL-3.0 if you publish Orion.

### orion-badge (view badge)

```yaml
badges:
  - type: custom:orion-badge
    entity: weather.home          # weather / moon / any entity: glows while it has a value
    tap_action: {action: navigate, navigation_path: /343d02cd_wefo_weather}
  - type: custom:orion-badge      # presence: shows the name only, glows while any listed tracker is home
    entity: person.nike
    name: Νίκη
    presence: [device_tracker.samsung_a34_nikes]
```

`orion-filter-card` also takes `badges:` (a list of `orion-badge` configs, without `type`) and shows them on the right of the floor row.

Category chips: give `orion-filter-card` a `categories:` list (`id`, `name`, `icon`) and set the same `category: <id>` on the `orion-glow-card`s that belong to it. Cards without a `category` stay visible whatever category is picked.

### Smart-plug consumption in the device popup

Every `orion-device-card` accepts `power_device: <device id of a smart plug>`. Tapping the picture opens the popup, which then also lists the plug's power, today's and this month's energy, voltage and current. `power_only: true` limits the popup to those readings. `kind: dehumidifier` draws a plain appliance that only has a plug (`entity`, `power`, `energy`).

### Flow card slots

`orion-flow-card` nodes take `slot`: left, top, right, bottom, corner, plus topleft, topright and bottomright (the card grows a little taller when bottomright is used).
`layout: wide` draws the flow across the full width: nodes on a 3×3 grid around the hub, right-angle wires and glowing repeaters at the corners (use the card with `grid_options: {columns: full}` in a full-width section).
In the wide layout each node can take `art:` (tower, lamp, dehumidifier, printer3d, charger, washer, blanket, pc) to draw a miniature of the device instead of an icon; every node gets its own wire from the hub.

**3D printer picture.** While it prints, the printer panel shows the `camera` if it answers; otherwise the job's preview (`image`), which fills from the bottom up with the progress and a glowing line at the printing height; with neither, the drawn printer animates (moving head, part rising with the progress). `tray` (the active AMS tray sensor) colours the fill with the filament colour. Without a camera the preview sits inside the drawn printer. `popup_cards` adds any cards (for example the Bambu Lab print status, AMS and print control cards) at the top of the printer's popup, above the device's entities, which fold under one toggle.

### Tablets and phones: one dashboard, every size

The cards measure the room the page really has (rotation and the sidebar included) and lay themselves out for it, so one dashboard serves every device:

| Page width | Devices | Lights / plugs | Energy flow |
|---|---|---|---|
| phone, under 560 px | 2 per row, values stacked | full-width row, control beside the name | portrait drawing |
| tablet, under 1250 px | as many 215 px cards as fit (3–4) | the same columns, control under the name | wide |
| desktop | as many 320 px cards as fit | the same | wide |

Theme variables: `orion-device-min` and `orion-switch-min` set the smallest card width in px, and `orion-density` (`phone`, `compact`, `normal`) forces a layout.

### Orion Compact (tablets)

`Orion Compact` is Orion with denser sizes. Choose it per device in Profile → Theme; other devices keep Orion. Its variables decide the sizes and can be edited in `themes/orion.yaml`:

| Variable | Effect |
|---|---|
| `orion-device-min`, `orion-switch-min` | smallest width of device cards and of light / plug tiles, in px |
| `orion-art-height`, `orion-title-size`, `orion-value-size`, `orion-label-size`, `orion-gap`, `orion-kv-margin`, `orion-status-pad`, `orion-status-size` | sizes inside device cards |
| `orion-area-display` | `none` hides the room name in the status box |

For the grid sizes to follow the theme, put a glow card's size in `grid:` instead of `grid_options:` (`grid_options` always wins). Reload the page after switching theme.
