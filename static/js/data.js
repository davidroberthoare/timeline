// ---------------------------------------------------------------------------
// Bundled demo dataset (INITIAL_DATA)
// ---------------------------------------------------------------------------
// This is the seed data copied into localStorage on first load (see
// loadData()/resetLocalData() in app.js). It mirrors the shape that a future
// Django/API backend should serve:
//   categories: hierarchical folder structure shown in the left tree.
//       { id, label, color, parent_id, icon }
//   groups:     vis-timeline swim-lanes (one or more per category).
//       { id, content, category_id }
//   items:      timeline events. Two types:
//       - "range":  { id, group, type:"range", start, end, content, category_id,
//                     className, location, description, media[], hasThumbnail,
//                     relative_anchors[] }
//       - "point":  memory markers. { id, group, type:"point", start, content,
//                     category_id, isMemoryMarker, color }
//   relative_anchors on an item reference another item by id with a relation
//   ("before"|"after"|"same_time_as") and a day offset.
//   Items span two years (2024-01-01 .. 2026-01-01); some run several months
//   to a full year, others last only a few weeks.
// ---------------------------------------------------------------------------
const INITIAL_DATA = {
    categories: [
        // --- People ---------------------------------------------------------
        { id: "people", label: "People", color: "#4f8cff", parent_id: null, icon: "fa-folder" },
        { id: "people-graydon", label: "Graydon", color: "#4f8cff", parent_id: "people", icon: "fa-folder" },
        { id: "people-david", label: "David", color: "#61afef", parent_id: "people", icon: "fa-folder" },
        { id: "people-dad", label: "Dad", color: "#7d9dff", parent_id: "people", icon: "fa-folder" },
        { id: "people-mom", label: "Mom", color: "#2fb4d4", parent_id: "people", icon: "fa-folder" },
        { id: "people-heather", label: "Heather", color: "#a8b7ff", parent_id: "people", icon: "fa-folder" },
        { id: "people-susannah", label: "Susannah", color: "#c084fc", parent_id: "people", icon: "fa-folder" },
        { id: "people-frances", label: "Frances", color: "#f472b6", parent_id: "people", icon: "fa-folder" },
        { id: "people-rissa", label: "Rissa", color: "#f59e0b", parent_id: "people", icon: "fa-folder" },
        { id: "people-other-family", label: "Other Family", color: "#56b6c2", parent_id: "people", icon: "fa-folder" },
        { id: "people-partners", label: "Partners", color: "#ef4444", parent_id: "people", icon: "fa-folder" },
        { id: "people-friends", label: "Friends", color: "#84cc16", parent_id: "people", icon: "fa-folder" },
        { id: "people-pets", label: "Pets", color: "#eab308", parent_id: "people", icon: "fa-folder" },
        // --- Life State -----------------------------------------------------
        { id: "life", label: "Life State", color: "#2fbf8f", parent_id: null, icon: "fa-folder" },
        { id: "life-home", label: "Home", color: "#2fbf8f", parent_id: "life", icon: "fa-folder" },
        { id: "life-travel", label: "Travel", color: "#34d399", parent_id: "life", icon: "fa-folder" },
        { id: "life-school", label: "School", color: "#10b981", parent_id: "life", icon: "fa-folder" },
        { id: "life-work", label: "Work", color: "#059669", parent_id: "life", icon: "fa-folder" },
        // --- Activities -----------------------------------------------------
        { id: "activities", label: "Activities", color: "#f5a623", parent_id: null, icon: "fa-folder" },
        { id: "act-projects", label: "Projects", color: "#f5a623", parent_id: "activities", icon: "fa-folder" },
        { id: "act-athletics", label: "Athletics", color: "#fb923c", parent_id: "activities", icon: "fa-folder" },
        { id: "act-theatre", label: "Theatre", color: "#e11d48", parent_id: "activities", icon: "fa-folder" },
        { id: "act-movies", label: "Movies", color: "#a855f7", parent_id: "activities", icon: "fa-folder" },
        { id: "act-music", label: "Music", color: "#ec4899", parent_id: "activities", icon: "fa-folder" },
        { id: "act-computers", label: "Computers", color: "#22d3ee", parent_id: "activities", icon: "fa-folder" },
        // --- World News / Other --------------------------------------------
        { id: "world-news", label: "World News", color: "#e06c75", parent_id: null, icon: "fa-folder" },
        { id: "other", label: "Other", color: "#9b51e0", parent_id: null, icon: "fa-folder" }
    ],
    groups: [
        { id: "g-graydon", content: "Graydon", category_id: "people-graydon" },
        { id: "g-david", content: "David", category_id: "people-david" },
        { id: "g-dad", content: "Dad", category_id: "people-dad" },
        { id: "g-mom", content: "Mom", category_id: "people-mom" },
        { id: "g-heather", content: "Heather", category_id: "people-heather" },
        { id: "g-susannah", content: "Susannah", category_id: "people-susannah" },
        { id: "g-frances", content: "Frances", category_id: "people-frances" },
        { id: "g-rissa", content: "Rissa", category_id: "people-rissa" },
        { id: "g-other-family", content: "Other Family", category_id: "people-other-family" },
        { id: "g-partners", content: "Partners", category_id: "people-partners" },
        { id: "g-friends", content: "Friends", category_id: "people-friends" },
        { id: "g-pets", content: "Pets", category_id: "people-pets" },
        { id: "g-home", content: "Home", category_id: "life-home" },
        { id: "g-travel", content: "Travel", category_id: "life-travel" },
        { id: "g-school", content: "School", category_id: "life-school" },
        { id: "g-work", content: "Work", category_id: "life-work" },
        { id: "g-projects", content: "Projects", category_id: "act-projects" },
        { id: "g-athletics", content: "Athletics", category_id: "act-athletics" },
        { id: "g-theatre", content: "Theatre", category_id: "act-theatre" },
        { id: "g-movies", content: "Movies", category_id: "act-movies" },
        { id: "g-music", content: "Music", category_id: "act-music" },
        { id: "g-computers", content: "Computers", category_id: "act-computers" },
        { id: "g-world-news", content: "World News", category_id: "world-news" },
        { id: "g-other", content: "Other", category_id: "other" }
    ],
    items: [
        // --- People ranges --------------------------------------------------
        {
            id: "i1", group: "g-graydon", type: "range",
            start: "2024-08-02", end: "2024-08-08",
            content: "Graydon's Housewarming",
            category_id: "people-graydon",
            className: "cat-people-graydon",
            location: "Maple Ave",
            description: "Pizza night in the new place, everyone finally saw the renovated attic.",
            media: ["https://images.unsplash.com/photo-1518780664697-55e3ad937233?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i9", relation: "after", offset_days: 0 }]
        },
        {
            id: "i2", group: "g-david", type: "range",
            start: "2025-11-01", end: "2026-01-15",
            content: "David Ships v1.0",
            category_id: "people-david",
            className: "cat-people-david",
            location: "Home Office",
            description: "Late nights, three deployment rollbacks, then finally green builds across the board.",
            media: ["https://images.unsplash.com/photo-1461749280684-dccba630e2f6?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i15", relation: "after", offset_days: 0 }]
        },
        {
            id: "i3", group: "g-dad", type: "range",
            start: "2024-02-01", end: "2024-05-15",
            content: "Dad's Workshop Renovation",
            category_id: "people-dad",
            className: "cat-people-dad",
            location: "Garage",
            description: "New workbench, tool wall, and lighting — the garage is finally usable again.",
            media: ["https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i13", relation: "same_time_as", offset_days: 0 }]
        },
        {
            id: "i4", group: "g-mom", type: "range",
            start: "2024-06-10", end: "2024-06-10",
            content: "Mom's Garden Party",
            category_id: "people-mom",
            className: "cat-people-mom",
            location: "Backyard",
            description: "Annual herb festival with neighbors, iced tea, and way too much lavender.",
            relative_anchors: []
        },
        {
            id: "i5", group: "g-heather", type: "range",
            start: "2024-03-10", end: "2024-03-14",
            content: "Heather Moves Across Town",
            category_id: "people-heather",
            className: "cat-people-heather",
            location: "Willow District",
            description: "A two-bedroom with actual closet space. The cat took three days to come out.",
            media: ["https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i1", relation: "before", offset_days: 0 }]
        },
        {
            id: "i6", group: "g-susannah", type: "range",
            start: "2026-01-10", end: "2026-01-10",
            content: "Susannah's New Year Recital",
            category_id: "people-susannah",
            className: "cat-people-susannah",
            location: "Community Hall",
            description: "Solo in the second movement — first time in front of a crowd.",
            relative_anchors: [{ anchor_item_id: "i21", relation: "same_time_as", offset_days: 0 }]
        },
        {
            id: "i7", group: "g-frances", type: "range",
            start: "2025-03-03", end: "2025-03-08",
            content: "Frances' Gallery Opening",
            category_id: "people-frances",
            className: "cat-people-frances",
            location: "Northside Studio",
            description: "First solo show: eleven pieces, three sold on opening night.",
            relative_anchors: []
        },
        {
            id: "i8", group: "g-rissa", type: "range",
            start: "2024-08-14", end: "2024-08-14",
            content: "Rissa's Birthday Bash",
            category_id: "people-rissa",
            className: "cat-people-rissa",
            location: "Riverside Pavilion",
            description: "Turned twelve. Kayak rides, a piñata, and a cake shaped like a rocket.",
            relative_anchors: []
        },
        {
            id: "i9", group: "g-other-family", type: "range",
            start: "2024-07-02", end: "2024-07-06",
            content: "Cousins Reunion",
            category_id: "people-other-family",
            className: "cat-people-other-family",
            location: "Lake House",
            description: "Fourteen cousins, two grills, one epic capture-the-flag rematch.",
            media: ["https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i14", relation: "same_time_as", offset_days: 0 }]
        },
        {
            id: "i10", group: "g-partners", type: "range",
            start: "2025-06-12", end: "2025-06-19",
            content: "Anniversary Getaway",
            category_id: "people-partners",
            className: "cat-people-partners",
            location: "Blue Ridge",
            description: "Cabin with a fireplace, zero signal, and sunrise hikes. Ten years.",
            media: ["https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i14", relation: "after", offset_days: 0 }]
        },
        {
            id: "i11", group: "g-friends", type: "range",
            start: "2025-07-20", end: "2025-07-21",
            content: "Beach Day with Friends",
            category_id: "people-friends",
            className: "cat-people-friends",
            location: "Crescent Bay",
            description: "Volleyball, questionable sandwiches, and everyone got sunburned anyway.",
            media: ["https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i20", relation: "before", offset_days: 0 }]
        },
        {
            id: "i12", group: "g-pets", type: "range",
            start: "2024-05-01", end: "2024-09-30",
            content: "Puppy Obedience Camp",
            category_id: "people-pets",
            className: "cat-people-pets",
            location: "Happy Tails Academy",
            description: "Biscuit learned 'sit' by day four. 'Stay' remains a work in progress.",
            relative_anchors: [{ anchor_item_id: "i11", relation: "before", offset_days: 0 }]
        },
        // --- Life State ranges ---------------------------------------------
        {
            id: "i13", group: "g-home", type: "range",
            start: "2024-01-05", end: "2024-12-20",
            content: "Kitchen Renovation",
            category_id: "life-home",
            className: "cat-life-home",
            location: "Home",
            description: "Countertops, backsplash, and a fridge that finally closes on its own.",
            media: ["https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: []
        },
        {
            id: "i14", group: "g-travel", type: "range",
            start: "2024-07-03", end: "2024-07-17",
            content: "PNW Road Trip",
            category_id: "life-travel",
            className: "cat-life-travel",
            location: "Pacific Northwest",
            description: "Oregon coast, a rainy campfire, and a lighthouse at golden hour.",
            media: ["https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i10", relation: "before", offset_days: 0 }]
        },
        {
            id: "i15", group: "g-school", type: "range",
            start: "2025-06-01", end: "2025-06-21",
            content: "Summer Data Camp",
            category_id: "life-school",
            className: "cat-life-school",
            location: "Campus Lab",
            description: "Three weeks of notebooks, dashboards, and a final project that actually worked.",
            relative_anchors: [{ anchor_item_id: "i16", relation: "same_time_as", offset_days: 0 }]
        },
        {
            id: "i16", group: "g-work", type: "range",
            start: "2025-01-05", end: "2025-06-30",
            content: "Product Launch Sprint",
            category_id: "life-work",
            className: "cat-life-work",
            location: "Head Office",
            description: "Feature freeze to ship in six months. The demo gods smiled on us.",
            media: ["https://images.unsplash.com/photo-1553877522-43269d4ea984?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i2", relation: "before", offset_days: 0 }]
        },
        // --- Activities ranges ---------------------------------------------
        {
            id: "i17", group: "g-projects", type: "range",
            start: "2025-03-01", end: "2025-06-30",
            content: "Backyard Greenhouse Build",
            category_id: "act-projects",
            className: "cat-act-projects",
            location: "Backyard",
            description: "Recycled windows, cedar frame, and a tomato crop nobody asked for.",
            relative_anchors: [{ anchor_item_id: "i13", relation: "after", offset_days: 0 }]
        },
        {
            id: "i18", group: "g-athletics", type: "range",
            start: "2025-01-04", end: "2025-09-30",
            content: "Marathon Training Block",
            category_id: "act-athletics",
            className: "cat-act-athletics",
            location: "Riverside Trail",
            description: "Peak week hit forty miles. New shoes already feel worn in.",
            media: ["https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i23", relation: "before", offset_days: 0 }]
        },
        {
            id: "i19", group: "g-theatre", type: "range",
            start: "2025-02-01", end: "2025-05-31",
            content: "Community Theatre: Oklahoma!",
            category_id: "act-theatre",
            className: "cat-act-theatre",
            location: "Old Playhouse",
            description: "Four months of rehearsals, one broken wagon wheel, standing ovations.",
            media: ["https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: []
        },
        {
            id: "i20", group: "g-movies", type: "range",
            start: "2025-06-05", end: "2025-08-28",
            content: "Summer Movie Marathon",
            category_id: "act-movies",
            className: "cat-act-movies",
            location: "Home Cinema",
            description: "Every sci-fi classic we could stream, one per night. The projector held up.",
            relative_anchors: []
        },
        {
            id: "i21", group: "g-music", type: "range",
            start: "2025-01-15", end: "2026-01-10",
            content: "Garage Band Rehearsals",
            category_id: "act-music",
            className: "cat-act-music",
            location: "Studio Annex",
            description: "Three originals finally tight enough to record. The kick drum survived.",
            media: ["https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=600&q=80"],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i19", relation: "after", offset_days: 0 }]
        },
        {
            id: "i22", group: "g-computers", type: "range",
            start: "2024-10-01", end: "2024-10-31",
            content: "Home Lab Server Build",
            category_id: "act-computers",
            className: "cat-act-computers",
            location: "Utility Closet",
            description: "Retired parts reborn as a NAS and Plex box. Temperatures nominal, mostly.",
            relative_anchors: [{ anchor_item_id: "i2", relation: "before", offset_days: 0 }]
        },
        // --- World News / Other ranges -------------------------------------
        {
            id: "i23", group: "g-world-news", type: "range",
            start: "2025-10-05", end: "2025-10-19",
            content: "Global Marathon Championship",
            category_id: "world-news",
            className: "cat-world-news",
            location: "Vienna",
            description: "Records fall in both divisions as the season's biggest road race wraps up.",
            relative_anchors: [{ anchor_item_id: "i18", relation: "after", offset_days: 0 }]
        },
        {
            id: "i24", group: "g-world-news", type: "range",
            start: "2024-08-09", end: "2024-08-15",
            content: "Heatwave Sweeps the Region",
            category_id: "world-news",
            className: "cat-world-news",
            location: "Regional",
            description: "Four straight days above 40°C; cooling shelters open across the metro.",
            relative_anchors: []
        },
        {
            id: "i25", group: "g-other", type: "range",
            start: "2025-09-05", end: "2025-09-14",
            content: "Neighborhood Harvest Festival",
            category_id: "other",
            className: "cat-other",
            location: "Main Square",
            description: "Heirloom tomato tasting, pie contest, and a surprisingly good samba band.",
            relative_anchors: [{ anchor_item_id: "i4", relation: "after", offset_days: 0 }]
        },
        // --- People memory markers -----------------------------------------
        {
            id: "m1", group: "g-graydon", type: "point",
            start: "2024-12-20", content: "Graydon starts new job",
            category_id: "people-graydon",
            isMemoryMarker: true,
            color: "#4f8cff"
        },
        {
            id: "m2", group: "g-david", type: "point",
            start: "2024-07-04", content: "David home from abroad",
            category_id: "people-david",
            isMemoryMarker: true,
            color: "#61afef"
        },
        {
            id: "m3", group: "g-dad", type: "point",
            start: "2024-11-15", content: "Dad retires",
            category_id: "people-dad",
            isMemoryMarker: true,
            color: "#7d9dff"
        },
        {
            id: "m4", group: "g-mom", type: "point",
            start: "2024-10-05", content: "Mom's pottery show",
            category_id: "people-mom",
            isMemoryMarker: true,
            color: "#2fb4d4"
        },
        {
            id: "m5", group: "g-heather", type: "point",
            start: "2025-02-14", content: "Heather gets engaged",
            category_id: "people-heather",
            isMemoryMarker: true,
            color: "#a8b7ff"
        },
        {
            id: "m6", group: "g-susannah", type: "point",
            start: "2024-09-28", content: "Susannah wins spelling bee",
            category_id: "people-susannah",
            isMemoryMarker: true,
            color: "#c084fc"
        },
        {
            id: "m7", group: "g-frances", type: "point",
            start: "2024-12-01", content: "Frances sells first painting",
            category_id: "people-frances",
            isMemoryMarker: true,
            color: "#f472b6"
        },
        {
            id: "m8", group: "g-rissa", type: "point",
            start: "2025-08-14", content: "Rissa starts middle school",
            category_id: "people-rissa",
            isMemoryMarker: true,
            color: "#f59e0b"
        },
        {
            id: "m9", group: "g-other-family", type: "point",
            start: "2024-12-24", content: "Grandma turns 80",
            category_id: "people-other-family",
            isMemoryMarker: true,
            color: "#56b6c2"
        },
        {
            id: "m10", group: "g-partners", type: "point",
            start: "2024-12-31", content: "New Year's getaway with partner",
            category_id: "people-partners",
            isMemoryMarker: true,
            color: "#ef4444"
        },
        {
            id: "m11", group: "g-friends", type: "point",
            start: "2024-11-01", content: "Old friends reconnect",
            category_id: "people-friends",
            isMemoryMarker: true,
            color: "#84cc16"
        },
        {
            id: "m12", group: "g-pets", type: "point",
            start: "2025-03-20", content: "Biscuit's first vet visit",
            category_id: "people-pets",
            isMemoryMarker: true,
            color: "#eab308"
        },
        // --- Life State memory markers -------------------------------------
        {
            id: "m13", group: "g-home", type: "point",
            start: "2025-08-15", content: "House refinanced",
            category_id: "life-home",
            isMemoryMarker: true,
            color: "#2fbf8f"
        },
        {
            id: "m14", group: "g-travel", type: "point",
            start: "2024-12-28", content: "First international flight",
            category_id: "life-travel",
            isMemoryMarker: true,
            color: "#34d399"
        },
        {
            id: "m15", group: "g-school", type: "point",
            start: "2024-09-02", content: "First day of college",
            category_id: "life-school",
            isMemoryMarker: true,
            color: "#10b981"
        },
        {
            id: "m16", group: "g-work", type: "point",
            start: "2025-10-01", content: "Promoted to team lead",
            category_id: "life-work",
            isMemoryMarker: true,
            color: "#059669"
        },
        // --- Activities memory markers -------------------------------------
        {
            id: "m17", group: "g-projects", type: "point",
            start: "2024-09-15", content: "Greenhouse framing complete",
            category_id: "act-projects",
            isMemoryMarker: true,
            color: "#f5a623"
        },
        {
            id: "m18", group: "g-athletics", type: "point",
            start: "2024-10-05", content: "First 10k race",
            category_id: "act-athletics",
            isMemoryMarker: true,
            color: "#fb923c"
        },
        {
            id: "m19", group: "g-theatre", type: "point",
            start: "2024-06-22", content: "Lead role audition",
            category_id: "act-theatre",
            isMemoryMarker: true,
            color: "#e11d48"
        },
        {
            id: "m20", group: "g-movies", type: "point",
            start: "2024-12-25", content: "Movie marathon with family",
            category_id: "act-movies",
            isMemoryMarker: true,
            color: "#a855f7"
        },
        {
            id: "m21", group: "g-music", type: "point",
            start: "2024-03-21", content: "First open mic night",
            category_id: "act-music",
            isMemoryMarker: true,
            color: "#ec4899"
        },
        {
            id: "m22", group: "g-computers", type: "point",
            start: "2025-04-20", content: "Homelab rack finished",
            category_id: "act-computers",
            isMemoryMarker: true,
            color: "#22d3ee"
        },
        // --- World News / Other memory markers ------------------------------
        {
            id: "m23", group: "g-world-news", type: "point",
            start: "2024-11-08", content: "Total lunar eclipse",
            category_id: "world-news",
            isMemoryMarker: true,
            color: "#e06c75"
        },
        {
            id: "m24", group: "g-other", type: "point",
            start: "2024-04-01", content: "Started garden journal",
            category_id: "other",
            isMemoryMarker: true,
            color: "#9b51e0"
        }
    ]
};