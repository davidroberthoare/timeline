# Life-Timeline POC — Tech Spec

## 1. Objective
A browser-based, no-build-framework POC that visually and functionally approximates the attached mockup: a life-events timeline (vis-timeline) with a category/folder sidebar, a top date/nav bar, and a right-hand detail/edit panel. Memories are a later "linked" layer, not part of this POC's core data.

## 2. Non-goals (this phase)
- No React/Vue/build pipeline. Plain HTML/CSS/JS, loaded via `<script>` tags (vis-timeline standalone build, jQuery optional, Framework7 Core for mobile chrome).
- No backend. Data lives in a static JSON file loaded at page init; edits mutate in-memory DataSets only (optionally echoed to localStorage for persistence across reloads).
- No auth, no multi-user sync (Django+Channels is a future phase).
- Memory markers are stubbed as simple point items — no separate memory data model yet.

## 3. Stack
| Layer | Choice | Notes |
|---|---|---|
| Timeline | `vis-timeline` (standalone build) | No bundler needed — confirmed standalone build exists. |
| Layout/mobile chrome | Framework7 Core (vanilla, not the React/Vue variant) | Gives you the panel/navbar/list-view components in the mockup style without a framework. |
| DOM convenience | jQuery (optional) | Only if Framework7 Core's own DOM helpers feel insufficient. |
| Sidebar tree | Framework7's built-in **Treeview** component (Core/vanilla build, not the React/Vue/Svelte wrapper) | Ships as a core Framework7 component, so no extra dependency beyond what you're already loading. Touch-friendly by default, supports nested items, icons, checkboxes, and lazy-loaded children out of the box. Decoupled from vis-timeline — see §5. |
| Styling | CSS custom properties (variables) for the dark theme, one stylesheet | Avoid overriding vis-timeline internals more than necessary; theme via CSS vars + a handful of class overrides. |

## 4. Layout shell (Framework7)
Four-pane app shell matching the mockup:
- **Left panel**: Framework7 `panel` (or a fixed-width flex column on desktop, collapsible drawer on mobile) containing the category tree.
- **Top navbar**: Framework7 `navbar` — date/month stepper, search icon, filter icon, settings, avatar. Purely presentational in POC; date stepper should call `timeline.moveTo()`.
- **Center**: vis-timeline instance, full width/height of the remaining space.
- **Right panel**: Framework7 `panel` (right side) — detail/edit form for the selected item, opened via vis-timeline's `select` event.

On mobile: left and right panels collapse to Framework7 overlay panels (swipe/tap to open); the timeline pane is the persistent view.

## 5. Sidebar tree — decoupled from vis-timeline
Do **not** try to render the mockup's folder tree as vis-timeline's built-in group labels. Reasons:
- vis-timeline's native group nesting is reliable to about three levels and its label area isn't designed for icons + colored dots + independent expand/collapse per node.
- Faking that via `groupTemplate` overrides means fighting the library's own row-height/label-width layout — high custom-CSS cost, which is what you're trying to avoid.

Instead:
1. Build the tree with Framework7's `Treeview` / `TreeviewItem` components (Core JS API — instantiate from a `categories.json` structure: id, label, color, parent_id, icon), rather than vis-timeline's group labels.
2. Each leaf category maps to one or more vis-timeline **group IDs**.
3. Checking/unchecking or expanding a tree node calls `timelineGroups.update()` to set `visible: true/false` on the corresponding vis-timeline groups — vis-timeline exposes this exact mechanism (subgroup/group visibility toggling).
4. Category color dots and icons render via Treeview's `media`/`label` slots, styled with your own theme CSS — independent of timeline styling.

This keeps the two components loosely coupled — swap either one later without touching the other.

## 6. Timeline configuration
- **Groups**: one per "swim-lane" row (e.g. a person, or a life-thread). Use `nestedGroups` where the mockup implies grouped rows (e.g. Maternal Line containing sub-rows).
- **Range items**: the colored horizontal blocks (education grant, career milestone, etc.) — `type: 'range'`, colored via a `className` mapped to category, not inline styles, so theme changes stay in CSS.
- **Point items**: the small circular "memory" markers — `type: 'point'`, rendered as the colored dots under/between blocks. Style via `template` for the point item, not the default vis-timeline dot, to get the ringed-circle look in the mockup.
- **Stacking**: where multiple range items share a lane and overlap in time, use `stack: true` per group, or explicit `subgroup` per item, matching the mockup's occasional double-row stacking within one lane.
- **Tooltips**: use `tooltip.template` for hover preview (thumbnail + title) rather than the default title attribute — closer to the mockup's inline thumbnails.
- **Selection → detail panel**: on `select`, look up the item in your JS data store and populate the right panel's fields (photo, date, time, location, description, relative-date chips, media thumbnails, related people, tags). This is plain DOM population — no timeline-side work needed.
- **Editing**: enable `editable: { updateTime: true, updateGroup: false, add: false }` initially — dragging/resizing existing items only. Add/remove via the detail panel's own form, not via timeline drag, to avoid building custom add-on-click flows in phase 1.

## 7. Data model (draft JSON, POC only)
```json
{
  "categories": [
    { "id": "family", "label": "Family", "color": "#4f8cff", "parent_id": null, "icon": "folder" },
    { "id": "family-maternal", "label": "Maternal Line", "color": "#2fbf8f", "parent_id": "family", "icon": "folder" }
  ],
  "groups": [
    { "id": "g1", "content": "Dad", "category_id": "family-maternal", "nestedInGroup": null }
  ],
  "items": [
    {
      "id": "i1", "group": "g1", "type": "range",
      "start": "2094-08-01", "end": "2094-08-20",
      "content": "Grand Canyon Trip",
      "category_id": "career-creative",
      "location": "11,004 W", "description": "...",
      "media": ["photo1.jpg", "video1.mp4"],
      "related_people": ["p1", "p2"], "tags": ["travel"],
      "relative_anchors": []
    },
    {
      "id": "m1", "group": "g1", "type": "point",
      "start": "2094-08-10", "content": "", "isMemoryMarker": true
    }
  ]
}
```
Fuzzy dates and open intervals are out of scope for this POC — use hard ISO dates only for now.

**Relative dates are the exception.** You flagged these as critical, so the structure needs to hold them now even though no logic acts on them yet:
- Every item carries a `relative_anchors` array (empty by default), reserved for entries like `{ "anchor_item_id": "i7", "relation": "before" | "after" | "same_time_as", "offset_days": null }`.
- In this POC, `relative_anchors` is write-only from the UI (the detail panel's "Relative date" chips can add/remove entries) and read-only for rendering — nothing recalculates `start`/`end` from it yet. That resolution logic (walking the anchor graph to compute actual dates) is future work, but the field's presence now means no migration is needed later.
- The mockup's "Relative date" chip row in the detail panel should be built as a real UI (add a chip, pick an anchor item, pick a relation) even though it only writes to `relative_anchors` and doesn't yet drive the timeline.

## 8. Styling approach
- One `theme.css` with CSS custom properties (`--bg`, `--panel-bg`, `--accent-blue`, `--accent-teal`, `--accent-orange`, `--text-dim`, etc.) matching the mockup's dark palette.
- Override only the vis-timeline classes needed for dark mode and item coloring (`.vis-item`, `.vis-item.range`, `.vis-labelset`, `.vis-group`) — a documented, supported customization path (custom CSS example exists in the library's own docs), not a full re-skin.
- Category → color mapping drives item `className`, not inline style, so one CSS edit re-themes everything.

## 9. Suggested build order for the agent
1. Static shell: Framework7 layout, empty panels, load vis-timeline with 2–3 dummy groups/items.
2. Wire JSON data model in; render real groups/items/points.
3. Sidebar tree + group-visibility toggling (decoupled, per §5).
4. Detail panel population on item select.
5. Dark theme CSS pass to match mockup.
6. Basic editing (drag to move/resize) + save-to-localStorage.
7. Mobile pass: collapsible panels, verify touch-scroll behavior, tune `horizontalScroll`/zoom options.

## 10. Resolved decisions
- **Relative dates**: not functional in this POC, but the data model reserves `relative_anchors` on every item and the detail panel builds a real (if inert) chip UI for it now, per §7 — no rework needed when the resolution logic gets built.
- **Sidebar tree library**: Framework7's built-in Treeview component (Core JS), not a separate tree dependency — see §3/§5.
