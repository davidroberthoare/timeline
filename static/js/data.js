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
// ---------------------------------------------------------------------------
const INITIAL_DATA = {
    categories: [
        { id: "family", label: "Family", color: "#4f8cff", parent_id: null, icon: "fa-folder" },
        { id: "family-paternal", label: "Paternal Line", color: "#4f8cff", parent_id: "family", icon: "fa-folder" },
        { id: "family-maternal", label: "Maternal Line", color: "#2fbf8f", parent_id: "family", icon: "fa-folder" },
        { id: "generations", label: "Generations 1-5", color: "#2fbf8f", parent_id: "family-maternal", icon: "fa-folder" },
        { id: "reto", label: "Reto", color: "#f5a623", parent_id: "family-maternal", icon: "fa-folder" },
        { id: "enwel", label: "Enwel-locatized", color: "#e06c75", parent_id: "family-maternal", icon: "fa-folder" },
        { id: "powers", label: "Powers", color: "#61afef", parent_id: "family-maternal", icon: "fa-folder" },
        { id: "beta", label: "Beta", color: "#abb2bf", parent_id: "family-maternal", icon: "fa-folder" },
        { id: "career", label: "Career", color: "#4f8cff", parent_id: null, icon: "fa-folder" },
        { id: "career-tech", label: "Career - Tech Sector", color: "#4f8cff", parent_id: "career", icon: "fa-folder" },
        { id: "career-creative", label: "Career - Creative", color: "#2fbf8f", parent_id: "career", icon: "fa-folder" },
        { id: "hobbies", label: "Shared Hobbies", color: "#9b51e0", parent_id: "career-creative", icon: "fa-folder" },
        { id: "sub-hobbies-1", label: "Sub Hobbies A", color: "#c678dd", parent_id: "hobbies", icon: "fa-folder" },
        { id: "sub-hobbies-2", label: "Sub Hobbies B", color: "#98c379", parent_id: "hobbies", icon: "fa-folder" }
    ],
    groups: [
        { id: "g1", content: "Grand Canyon Trip", category_id: "family-maternal" },
        { id: "g2", content: "Paternal Line", category_id: "family-paternal" },
        { id: "g3", content: "Maternal Line", category_id: "family-maternal" },
        { id: "g4", content: "Generations 1-5", category_id: "generations" },
        { id: "g5", content: "Reto", category_id: "reto" },
        { id: "g6", content: "Career - Creative", category_id: "career-creative" },
        { id: "g7", content: "Shared Hobbies", category_id: "hobbies" }
    ],
    items: [
        {
            id: "i1", group: "g1", type: "range",
            start: "2094-08-01", end: "2094-08-20",
            content: "Grand Canyon Trip",
            category_id: "family-maternal",
            className: "cat-family-maternal",
            location: "11,004 W",
            description: "Family voyage across the West Rim. Beautiful sunrise over the ridge.",
            media: [
                "https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=600&q=80",
                "https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=600&q=80"
            ],
            hasThumbnail: true,
            relative_anchors: [{ anchor_item_id: "i2", relation: "before", offset_days: 2 }]
        },
        {
            id: "i2", group: "g3", type: "range",
            start: "2094-08-05", end: "2094-08-14",
            content: "Education Grant",
            category_id: "family-maternal",
            className: "cat-family-maternal",
            location: "Boston, MA",
            description: "Approved foundation funding grant for maternal lineage study.",
            relative_anchors: []
        },
        {
            id: "i3", group: "g3", type: "range",
            start: "2094-08-18", end: "2094-08-26",
            content: "Baby's First Words",
            category_id: "career-creative",
            className: "cat-career-creative",
            location: "Home",
            hasThumbnail: true,
            description: "Recorded first full sentence during weekend family gathering.",
            relative_anchors: []
        },
        {
            id: "i4", group: "g4", type: "range",
            start: "2094-08-12", end: "2094-08-19",
            content: "Business Expansion",
            category_id: "generations",
            className: "cat-family-maternal",
            location: "New York",
            description: "Expanding regional office network.",
            relative_anchors: []
        },
        {
            id: "i5", group: "g6", type: "range",
            start: "2094-08-02", end: "2094-08-07",
            content: "Tech Research",
            category_id: "career-tech",
            className: "cat-milestone",
            location: "Lab 4",
            description: "Prototype testing phase.",
            relative_anchors: []
        },
        {
            id: "i6", group: "g6", type: "range",
            start: "2094-08-09", end: "2094-08-16",
            content: "Creative Business",
            category_id: "career-creative",
            className: "cat-milestone",
            location: "Design Studio",
            description: "New creative venture setup.",
            relative_anchors: []
        },
        {
            id: "i7", group: "g7", type: "range",
            start: "2094-08-15", end: "2094-08-22",
            content: "Shared Hobbies - Renew",
            category_id: "hobbies",
            className: "cat-hobbies",
            location: "Community Center",
            description: "Weekly collaborative workshop session.",
            relative_anchors: []
        },
        // Point items (Memory markers)
        {
            id: "m1", group: "g3", type: "point",
            start: "2094-08-10", content: "",
            category_id: "family-maternal",
            isMemoryMarker: true,
            color: "#4f8cff"
        },
        {
            id: "m2", group: "g4", type: "point",
            start: "2094-08-14", content: "",
            category_id: "generations",
            isMemoryMarker: true,
            color: "#2fbf8f"
        },
        {
            id: "m3", group: "g3", type: "point",
            start: "2094-08-21", content: "",
            category_id: "career-creative",
            isMemoryMarker: true,
            color: "#f5a623"
        },
        {
            id: "m4", group: "g6", type: "point",
            start: "2094-08-11", content: "",
            category_id: "hobbies",
            isMemoryMarker: true,
            color: "#9b51e0"
        }
    ]
};

