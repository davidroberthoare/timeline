// ---------------------------------------------------------------------------
// Timeline POC application logic
// ---------------------------------------------------------------------------
// State is held in-memory in `appData` and mirrored to localStorage under
// STORAGE_KEY. All mutations flow through saveData() (create/update/delete),
// plus render/refresh calls to keep the category tree, timeline, and detail
// panel in sync. This layer is the seam that a future Django/API backend will
// replace: fetch() calls to read/write items, categories, groups, people,
// media, tags, and relative anchors.
//
// Global state:
//   appData                 - the full data set { categories, groups, items }
//   timeline                - the vis.Timeline instance
//   timelineGroups/Items    - vis.DataSet wrappers for the timeline
//   selectedItemId          - id of the item shown in the detail panel
//   selectedCategoryId      - currently selected tree category
//   activeCategoryVisibility- map of categoryId -> boolean (tree checkboxes)
//   expandedTreeNodes       - Set of expanded category ids
// ---------------------------------------------------------------------------
let appData = null;
let timeline = null;
let timelineGroups = null;
let timelineItems = null;
let selectedItemId = null;
let selectedCategoryId = null;
let activeCategoryVisibility = {};
let expandedTreeNodes = new Set(['family', 'family-maternal', 'career', 'career-creative', 'hobbies']);

const STORAGE_KEY = 'memento_timeline_poc_data';
const DEFAULT_START_DATE = '2024-01-01';

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[character]));
}

function classToken(value) {
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '-');
}

function dateOnly(value) {
    const date = value instanceof Date ? value : new Date(value);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

function markerColorClass(color) {
    const hex = String(color || '#4f8cff').toLowerCase();
    return `marker-${hex.replace(/[^a-f0-9]/g, '')}`;
}

function cloneInitialData() {
    return JSON.parse(JSON.stringify(INITIAL_DATA));
}

function isDataSet(value) {
    return value && Array.isArray(value.categories) && Array.isArray(value.groups) && Array.isArray(value.items);
}

function categoryClassName(categoryId) {
    return `cat-${classToken(categoryId)}`;
}

function nextRecordId(prefix, records) {
    let index = 1;
    while (records.some(record => record.id === `${prefix}${index}`)) {
        index += 1;
    }
    return `${prefix}${index}`;
}

function addDays(value, days) {
    const date = new Date(`${value}T00:00:00`);
    date.setDate(date.getDate() + days);
    return dateOnly(date);
}

// Seed browser storage from the bundled dataset on first load.
function loadData() {
    const saved = localStorage.getItem(STORAGE_KEY);
    let parsed = null;

    if (saved) {
        try {
            parsed = JSON.parse(saved);
        } catch(e) {
            parsed = null;
        }
    }

    appData = isDataSet(parsed) ? parsed : cloneInitialData();
    if (!isDataSet(parsed)) saveData();

    // Initialize all categories as visible
    appData.categories.forEach(c => {
        if (activeCategoryVisibility[c.id] === undefined) {
            activeCategoryVisibility[c.id] = true;
        }
    });
}

function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
}

function resetLocalData() {
    if (!window.confirm('Reset all local timeline data to the demo dataset?')) return;
    localStorage.removeItem(STORAGE_KEY);
    window.location.reload();
}

// Count items belonging to a category or any of its subcategories
function getCategoryItemCount(catId) {
    const descendantCatIds = getDescendantCategoryIds(catId);
    descendantCatIds.push(catId);
    return appData.items.filter(item => descendantCatIds.includes(item.category_id)).length;
}

function getDescendantCategoryIds(pId) {
    let list = [];
    const children = appData.categories.filter(c => c.parent_id === pId);
    children.forEach(c => {
        list.push(c.id);
        list = list.concat(getDescendantCategoryIds(c.id));
    });
    return list;
}

// Renders the category tree into #categoryTreeContainer. Each generated node
// row carries the following interactive controls (all functional):
//   .tree-item-hover   - clicking the row selects the category (selectedCategoryId),
//                        toggles its expanded state, re-renders the tree, and
//                        highlights the category's items (highlightCategoryItems).
//   .tree-toggle       - the chevron icon expands/collapses the node's children
//                        without selecting it.
//   .cat-checkbox      - toggles visibility of the category and its descendants
//                        (toggleCategoryVisibility -> updateTimelineGroupVisibility).
// The rendered tree is recreated on every render; listeners are attached after
// innerHTML is set below.
function renderCategoryTree(filterQuery = '') {
    const container = document.getElementById('categoryTreeContainer');
    container.innerHTML = '';

    const query = filterQuery.trim().toLowerCase();

    // Group categories by parent
    const roots = appData.categories.filter(c => c.parent_id === null);

    function buildNodeHTML(cat, depth = 0) {
        const children = appData.categories.filter(c => c.parent_id === cat.id);
        const hasChildren = children.length > 0;
        const isChecked = activeCategoryVisibility[cat.id] !== false;
        const itemCount = getCategoryItemCount(cat.id);
        const isExpanded = expandedTreeNodes.has(cat.id) || query.length > 0;
        const isSelected = selectedCategoryId === cat.id;

        // Match filter query
        const matchesSelf = cat.label.toLowerCase().includes(query);
        const descendantCatIds = getDescendantCategoryIds(cat.id);
        const matchesChild = appData.categories
            .filter(c => descendantCatIds.includes(c.id))
            .some(c => c.label.toLowerCase().includes(query));

        if (query.length > 0 && !matchesSelf && !matchesChild) {
            return '';
        }

        let childrenHTML = '';
        if (hasChildren) {
            childrenHTML = `<div class="node-children ${isExpanded ? '' : 'hidden'} space-y-0.5 ml-1 border-l border-darkBorder/60 pl-1" id="children-${escapeHtml(cat.id)}">
                ${children.map(child => buildNodeHTML(child, depth + 1)).join('')}
            </div>`;
        }

        const folderIcon = hasChildren ? (isExpanded ? 'fa-folder-open text-accentBlue' : 'fa-folder text-textMuted') : 'fa-folder text-textMuted';

        return `
            <div class="tree-node text-xs">
                <div class="tree-depth-${depth} flex items-center justify-between py-1.5 px-2 rounded-lg tree-item-hover transition cursor-pointer ${isSelected ? 'tree-node-selected' : ''}"
                     data-cat-id="${escapeHtml(cat.id)}">
                    <div class="flex items-center space-x-2 truncate min-w-0 flex-1">
                        ${hasChildren ? 
                            `<i class="fa-solid fa-chevron-right text-[10px] text-textMuted transition-transform duration-150 tree-toggle ${isExpanded ? 'rotate-90' : ''}" data-cat-id="${cat.id}"></i>` : 
                            `<span class="w-2.5"></span>`
                        }
                        <i class="fa-regular ${folderIcon} text-xs"></i>
                        <span class="text-textPrimary font-medium truncate">${escapeHtml(cat.label)}</span>
                        ${itemCount > 0 ? `<span class="text-[10px] px-1.5 py-0.2 rounded-full bg-darkBg text-textMuted border border-darkBorder">${itemCount}</span>` : ''}
                    </div>
                    <div class="flex items-center space-x-2 shrink-0 ml-2">
                        <span class="w-2.5 h-2.5 rounded-full category-color-dot cat-color-${classToken(cat.id)}"></span>
                        <input type="checkbox" class="cat-checkbox rounded border-darkBorder bg-darkBg text-accentBlue focus:ring-0 cursor-pointer" 
                            data-cat-id="${escapeHtml(cat.id)}" ${isChecked ? 'checked' : ''}>
                    </div>
                </div>
                ${childrenHTML}
            </div>
        `;
    }

    container.innerHTML = roots.map(root => buildNodeHTML(root, 0)).join('');

    // Add Event Listeners for Tree Interaction
    container.querySelectorAll('.tree-item-hover').forEach(row => {
        row.addEventListener('click', (e) => {
            const catId = row.getAttribute('data-cat-id');
            selectedCategoryId = catId;
            
            // Toggle expand/collapse if has children
            if (expandedTreeNodes.has(catId)) {
                expandedTreeNodes.delete(catId);
            } else {
                expandedTreeNodes.add(catId);
            }
            
            renderCategoryTree(document.getElementById('categorySearchInput').value);
            highlightCategoryItems(catId);
        });
    });

    container.querySelectorAll('.tree-toggle').forEach(icon => {
        icon.addEventListener('click', (e) => {
            e.stopPropagation();
            const catId = icon.getAttribute('data-cat-id');
            if (expandedTreeNodes.has(catId)) {
                expandedTreeNodes.delete(catId);
            } else {
                expandedTreeNodes.add(catId);
            }
            renderCategoryTree(document.getElementById('categorySearchInput').value);
        });
    });

    container.querySelectorAll('.cat-checkbox').forEach(chk => {
        chk.addEventListener('click', (e) => e.stopPropagation());
        chk.addEventListener('change', (e) => {
            const catId = chk.getAttribute('data-cat-id');
            const checked = chk.checked;
            toggleCategoryVisibility(catId, checked);
        });
    });

    container.querySelectorAll('.category-color-dot').forEach(dot => {
        dot.addEventListener('click', (e) => {
            e.stopPropagation();
            changeCategoryColor();
        });
    });
}

function highlightCategoryItems(catId) {
    const descendantCatIds = getDescendantCategoryIds(catId);
    descendantCatIds.push(catId);

    const matchingItems = appData.items.filter(i => descendantCatIds.includes(i.category_id));
    
    if (matchingItems.length > 0 && timeline) {
        // Focus timeline on first matching item
        const targetDate = matchingItems[0].start;
        timeline.moveTo(targetDate, { animation: { duration: 400, easingFunction: 'easeInOutQuad' } });
        
        // Highlight item visually in vis-timeline
        timeline.setSelection(matchingItems.map(i => i.id));
        if (matchingItems[0].id) {
            populateDetailPanel(matchingItems[0].id);
            openRightPanel();
        }
    }
}

function toggleCategoryVisibility(catId, visible) {
    activeCategoryVisibility[catId] = visible;

    // Also toggle children recursively
    function markChildren(pId, v) {
        appData.categories.filter(c => c.parent_id === pId).forEach(c => {
            activeCategoryVisibility[c.id] = v;
            markChildren(c.id, v);
        });
    }
    markChildren(catId, visible);

    renderCategoryTree(document.getElementById('categorySearchInput').value);

    // Filter groups in vis-timeline
    updateTimelineGroupVisibility();
    updateActiveFiltersCounter();
}

function updateTimelineGroupVisibility() {
    // Determine active categories including parent-child inheritance
    const updatedGroups = appData.groups.map(g => {
        const catId = g.category_id;
        const isVisible = activeCategoryVisibility[catId] !== false;
        return {
            id: g.id,
            content: g.content,
            visible: isVisible
        };
    });

    if (timelineGroups) {
        timelineGroups.update(updatedGroups);
    }

        // Keep item filtering for lanes containing items from multiple categories.
    if (timelineItems) {
        const updatedItems = appData.items.map(item => {
            const isVisible = activeCategoryVisibility[item.category_id] !== false;
            const prep = prepareTimelineItem(item);
            if (!isVisible) {
                prep.className = (prep.className || '') + ' hidden';
            }
            return prep;
        });
        timelineItems.update(updatedItems);
    }
}

function updateActiveFiltersCounter() {
    const total = appData.categories.length;
    const visibleCount = Object.values(activeCategoryVisibility).filter(Boolean).length;
    const counterEl = document.getElementById('activeFiltersCount');
    if (counterEl) {
        counterEl.innerText = visibleCount === total ? 'All' : `${visibleCount} / ${total}`;
    }

    const visibleItems = appData.items.filter(i => activeCategoryVisibility[i.category_id] !== false).length;
    const itemsCounterEl = document.getElementById('visibleItemsCount');
    if (itemsCounterEl) {
        itemsCounterEl.innerText = `Showing ${visibleItems} of ${appData.items.length} events`;
    }
}

function initTimeline() {
    const container = document.getElementById('visualization');

    // Convert dataset items with custom HTML templates
    const processedItems = appData.items.map(item => prepareTimelineItem(item));

    timelineGroups = new vis.DataSet(appData.groups);
    timelineItems = new vis.DataSet(processedItems);

    const options = {
        orientation: 'top',
        height: '100%',
        stack: true,
        multiselect: true,
        editable: {
            updateTime: true,
            updateGroup: false,
            add: false,
            remove: false
        },
        horizontalScroll: true,
        zoomKey: 'ctrlKey',
        margin: {
            item: 12,
            axis: 10
        },
        tooltip: {
            followMouse: true,
            overflowMethod: 'cap',
            template: tooltipTemplate
        },
        start: '2024-01-01',
        end: '2026-02-01'
    };

    timeline = new vis.Timeline(container, timelineItems, timelineGroups, options);

    // Handle Selection Event -> Populate Right Panel
    // Clicking a timeline item selects it, populates the detail panel, and opens
    // the right panel. Functional.
    timeline.on('select', function (properties) {
        if (properties.items.length > 0) {
            selectedItemId = properties.items[0];
            populateDetailPanel(selectedItemId);
            openRightPanel();
        }
    });

    // Handle Drag/Drop update
    // Dragging/resizing a timeline item updates its start/end dates in appData
    // and persists to localStorage. Functional.
    timeline.on('itemchanged', function (item) {
        const existing = appData.items.find(i => i.id === item.id);
        if (existing) {
            existing.start = dateOnly(item.start);
            if (item.end) existing.end = dateOnly(item.end);
            saveData();
            if (selectedItemId === item.id) {
                populateDetailPanel(selectedItemId);
            }
        }
    });
}

// Builds the vis-timeline item object for a source item. Point/memory markers
// get a marker color class (coloring the internal .vis-item.vis-dot); range
// items with a thumbnail render as a .timeline-photo-card via their template.
// These rendered items are the interactive timeline blocks described above.
function prepareTimelineItem(item) {
    const copy = { ...item };

    // Render memory point markers
    // vis-timeline draws point items using its own internal .vis-item.vis-dot
    // element (styled in theme.css), not a custom template. We add a marker
    // color class to the item's className so the dot is colored by category.
    if (item.isMemoryMarker || item.type === 'point') {
        copy.className = `${copy.className || ''} ${markerColorClass(item.color)}`.trim();
        return copy;
    }

    // Render photo attached cards on timeline if item has thumbnail
    if (item.hasThumbnail && item.media && item.media.length > 0) {
        copy.template = function (itemData) {
            return `
                <div class="timeline-photo-card">
                    <img src="${escapeHtml(itemData.media[0])}" alt="Photo">
                    <div class="title">${escapeHtml(itemData.content)}</div>
                </div>
            `;
        };
    }

    return copy;
}

function tooltipTemplate(itemData) {
    const title = escapeHtml(itemData.content || 'Memory Marker');
    if (itemData.isMemoryMarker || itemData.type === 'point') {
        return `<strong>${title}</strong><br>${escapeHtml(itemData.start)}`;
    }

    const thumbnail = itemData.media && itemData.media.length > 0
        ? `<img class="tooltip-thumbnail" src="${escapeHtml(itemData.media[0])}" alt="">`
        : '';
    const dates = `${escapeHtml(itemData.start)}${itemData.end ? ` to ${escapeHtml(itemData.end)}` : ''}`;
    return `<div class="tooltip-preview">${thumbnail}<span><strong>${title}</strong><br>${dates}</span></div>`;
}

function populateCategorySelect(select, selectedId = '') {
    select.innerHTML = appData.categories.map(category => `
        <option value="${escapeHtml(category.id)}" ${category.id === selectedId ? 'selected' : ''}>
            ${escapeHtml(category.label)}
        </option>
    `).join('');
}

function populateGroupSelect(select, selectedId = '') {
    select.innerHTML = appData.groups.map(group => `
        <option value="${escapeHtml(group.id)}" ${group.id === selectedId ? 'selected' : ''}>
            ${escapeHtml(group.content)}
        </option>
    `).join('');
}

function populateDetailPanel(itemId) {
    const item = appData.items.find(i => i.id === itemId);
    if (!item) return;

    document.getElementById('detailTitle').value = item.content || '';
    populateCategorySelect(document.getElementById('detailCategory'), item.category_id);
    document.getElementById('detailStartDate').value = item.start ? item.start.split('T')[0] : '';
    document.getElementById('detailEndDate').value = item.end ? item.end.split('T')[0] : '';
    document.getElementById('detailTime').value = item.time || '12:00';
    document.getElementById('detailLocation').value = item.location || 'Not set';
    document.getElementById('detailDescription').value = item.description || '';

    document.getElementById('detailEndDateField').classList.toggle('hidden', item.type === 'point');

    // Category badge
    const cat = appData.categories.find(c => c.id === item.category_id);
    const badge = document.getElementById('detailBadgeCategory');
    if (cat) {
        badge.innerText = cat.label;
        badge.className = `detail-category-badge text-[10px] font-bold px-2 py-0.5 rounded-full text-white uppercase tracking-wider cat-color-${classToken(cat.id)}`;
    } else {
        badge.innerText = 'General';
        badge.className = 'detail-category-badge text-[10px] font-bold px-2 py-0.5 rounded-full bg-accentBlue text-white uppercase tracking-wider';
    }

    // Hero image preview
    const heroImg = document.getElementById('detailHeroImage');
    if (item.media && item.media.length > 0) {
        heroImg.src = item.media[0];
    } else {
        heroImg.src = "https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=600&q=80";
    }

    // Populate Relative Anchors Chips
    renderRelativeAnchorChips(item);
}

// Renders the relative-date anchor chips for a selected item into
// #relativeAnchorsContainer. Each chip (functional) shows the relation and the
// referenced item's title, with an X button (.btn-remove-chip) that removes the
// anchor and persists.
function renderRelativeAnchorChips(item) {
    const container = document.getElementById('relativeAnchorsContainer');
    container.innerHTML = '';

    const anchors = item.relative_anchors || [];

    if (anchors.length === 0) {
        container.innerHTML = `<span class="text-xs text-textMuted italic">No relative anchors set</span>`;
        return;
    }

    anchors.forEach((anc, idx) => {
        const targetItem = appData.items.find(i => i.id === anc.anchor_item_id);
        const targetLabel = targetItem ? targetItem.content : anc.anchor_item_id;

        const chip = document.createElement('div');
        chip.className = "flex items-center space-x-1.5 bg-accentBlue/20 border border-accentBlue/40 text-accentBlue px-2.5 py-1 rounded-full text-xs";
        chip.innerHTML = `
            <i class="fa-solid fa-link text-[10px]"></i>
            <span><strong>${escapeHtml(anc.relation)}</strong> "${escapeHtml(targetLabel)}"</span>
            <button class="ml-1 text-textMuted hover:text-white btn-remove-chip" data-index="${idx}">
                <i class="fa-solid fa-xmark"></i>
            </button>
        `;
        container.appendChild(chip);
    });

    container.querySelectorAll('.btn-remove-chip').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const idx = parseInt(btn.getAttribute('data-index'));
            item.relative_anchors.splice(idx, 1);
            saveData();
            renderRelativeAnchorChips(item);
        });
    });
}

function updateNewItemTypeFields() {
    const isPoint = document.getElementById('newItemType').value === 'point';
    document.getElementById('newItemEndField').classList.toggle('hidden', isPoint);
}

function openNewItemModal() {
    const defaultCategory = appData.categories.find(category => category.id === selectedCategoryId) || appData.categories[0];
    const defaultGroup = appData.groups.find(group => group.category_id === defaultCategory?.id) || appData.groups[0];
    const startDate = appData.items.find(item => item.type === 'range')?.start || DEFAULT_START_DATE;

    document.getElementById('newItemType').value = 'range';
    document.getElementById('newItemTitle').value = '';
    document.getElementById('newItemStart').value = startDate;
    document.getElementById('newItemEnd').value = addDays(startDate, 7);
    document.getElementById('newItemDescription').value = '';
    populateCategorySelect(document.getElementById('newItemCategory'), defaultCategory?.id);
    populateGroupSelect(document.getElementById('newItemGroup'), defaultGroup?.id);
    updateNewItemTypeFields();
    document.getElementById('itemModal').classList.remove('hidden');
}

function addItemToTimeline(item) {
    appData.items.push(item);
    timelineItems.add(prepareTimelineItem(item));
    saveData();
    renderCategoryTree(document.getElementById('categorySearchInput').value);
    updateTimelineGroupVisibility();
    updateActiveFiltersCounter();
    selectedItemId = item.id;
    populateDetailPanel(item.id);
    openRightPanel();
    timeline.setSelection([item.id]);
}

function createNewItem() {
    const type = document.getElementById('newItemType').value;
    const title = document.getElementById('newItemTitle').value.trim() || (type === 'point' ? 'Memory Marker' : 'New life event');
    const start = document.getElementById('newItemStart').value;
    const end = document.getElementById('newItemEnd').value || start;
    const categoryId = document.getElementById('newItemCategory').value;
    const groupId = document.getElementById('newItemGroup').value;
    const category = appData.categories.find(item => item.id === categoryId);

    if (!start) {
        window.alert('Choose a start date before creating the item.');
        return;
    }
    if (type === 'range' && end < start) {
        window.alert('The end date must be on or after the start date.');
        return;
    }

    const item = {
        id: nextRecordId(type === 'point' ? 'm' : 'i', appData.items),
        group: groupId,
        type,
        start,
        content: title,
        category_id: categoryId,
        className: categoryClassName(categoryId),
        location: '',
        description: document.getElementById('newItemDescription').value.trim(),
        media: [],
        relative_anchors: []
    };

    if (type === 'range') {
        item.end = end;
        item.time = '12:00';
    } else {
        item.isMemoryMarker = true;
        item.color = category?.color || '#4f8cff';
    }

    addItemToTimeline(item);
    document.getElementById('itemModal').classList.add('hidden');
}

function duplicateSelectedItem() {
    const source = appData.items.find(item => item.id === selectedItemId);
    if (!source) return;

    const copy = {
        ...source,
        id: nextRecordId(source.type === 'point' ? 'm' : 'i', appData.items),
        content: `${source.content || 'Untitled item'} (Copy)`,
        media: [...(source.media || [])],
        relative_anchors: []
    };
    if (copy.type === 'range' && copy.end) {
        copy.start = addDays(source.start, 1);
        copy.end = addDays(source.end, 1);
    } else {
        copy.start = addDays(source.start, 1);
    }

    addItemToTimeline(copy);
}

function setupFormHandlers() {
    // Save item changes
    document.getElementById('btnSaveItem').addEventListener('click', () => {
        if (!selectedItemId) return;

        const item = appData.items.find(i => i.id === selectedItemId);
        if (item) {
            const start = document.getElementById('detailStartDate').value;
            const end = document.getElementById('detailEndDate').value || start;
            if (!start || (item.type === 'range' && end < start)) {
                window.alert('Enter a valid date range before saving.');
                return;
            }

            item.content = document.getElementById('detailTitle').value;
            item.category_id = document.getElementById('detailCategory').value;
            item.className = categoryClassName(item.category_id);
            item.start = start;
            if (item.type === 'range') {
                item.end = end;
            }
            item.time = document.getElementById('detailTime').value;
            item.location = document.getElementById('detailLocation').value;
            item.description = document.getElementById('detailDescription').value;

            const category = appData.categories.find(i => i.id === item.category_id);
            if (item.type === 'point' && category) item.color = category.color;

            // Re-render in timeline
            timelineItems.update(prepareTimelineItem(item));
            saveData();
            renderCategoryTree(document.getElementById('categorySearchInput').value);
            updateActiveFiltersCounter();
            populateDetailPanel(item.id);

            // Temporary visual feedback
            const btn = document.getElementById('btnSaveItem');
            const origText = btn.innerText;
            btn.innerText = 'Saved!';
            btn.classList.replace('bg-accentBlue', 'bg-accentTeal');
            setTimeout(() => {
                btn.innerText = origText;
                btn.classList.replace('bg-accentTeal', 'bg-accentBlue');
            }, 1200);
        }
    });

    // Delete Item
    document.getElementById('btnDeleteItem').addEventListener('click', () => {
        if (!selectedItemId) return;
        const deletedItemId = selectedItemId;
        appData.items = appData.items.filter(i => i.id !== selectedItemId);
        appData.items.forEach(item => {
            item.relative_anchors = (item.relative_anchors || []).filter(anchor => anchor.anchor_item_id !== deletedItemId);
        });
        timelineItems.remove(deletedItemId);
        saveData();
        selectedItemId = null;
        renderCategoryTree(document.getElementById('categorySearchInput').value);
        updateActiveFiltersCounter();
        timeline.setSelection([]);
        closeRightPanel();
    });

    document.getElementById('btnNewItem').addEventListener('click', openNewItemModal);
    document.getElementById('btnDuplicateItem').addEventListener('click', duplicateSelectedItem);

    const itemModal = document.getElementById('itemModal');
    document.getElementById('newItemType').addEventListener('change', updateNewItemTypeFields);
    document.getElementById('btnCloseItemModal').addEventListener('click', () => itemModal.classList.add('hidden'));
    document.getElementById('btnCancelNewItem').addEventListener('click', () => itemModal.classList.add('hidden'));
    document.getElementById('btnCreateItem').addEventListener('click', createNewItem);

    // Add Relative Anchor Modal Logic
    const modal = document.getElementById('anchorModal');
    document.getElementById('btnAddAnchorChip').addEventListener('click', () => {
        if (!selectedItemId) return;

        // Populate targets dropdown
        const select = document.getElementById('modalAnchorTarget');
        select.innerHTML = '';
        appData.items.filter(i => i.id !== selectedItemId).forEach(i => {
            const opt = document.createElement('option');
            opt.value = i.id;
            opt.innerText = i.content || i.id;
            select.appendChild(opt);
        });

        modal.classList.remove('hidden');
    });

    document.getElementById('btnCloseAnchorModal').addEventListener('click', () => modal.classList.add('hidden'));
    document.getElementById('btnCancelAnchor').addEventListener('click', () => modal.classList.add('hidden'));

    document.getElementById('btnConfirmAnchor').addEventListener('click', () => {
        if (!selectedItemId) return;
        const item = appData.items.find(i => i.id === selectedItemId);
        if (item) {
            if (!item.relative_anchors) item.relative_anchors = [];
            item.relative_anchors.push({
                anchor_item_id: document.getElementById('modalAnchorTarget').value,
                relation: document.getElementById('modalAnchorRelation').value,
                offset_days: parseInt(document.getElementById('modalAnchorOffset').value) || 0
            });
            saveData();
            renderRelativeAnchorChips(item);
        }
        modal.classList.add('hidden');
    });
}

function setupNavigationControls() {
    // Panel sidebars toggles
    const leftSidebar = document.getElementById('leftSidebar');
    const rightPanel = document.getElementById('rightPanel');

    document.getElementById('toggleLeftSidebar').addEventListener('click', () => {
        leftSidebar.classList.toggle('-translate-x-full');
    });

    document.getElementById('toggleRightPanel').addEventListener('click', () => {
        const isOpen = !rightPanel.classList.contains('translate-x-full') && !rightPanel.classList.contains('right-panel-hidden');
        if (isOpen) closeRightPanel();
        else openRightPanel();
    });

    document.getElementById('btnCloseRightPanel').addEventListener('click', () => {
        closeRightPanel();
    });

    document.getElementById('btnResetData').addEventListener('click', resetLocalData);

    // Date Navigation Buttons
    document.getElementById('btnPrevMonth').addEventListener('click', () => {
        if (!timeline) return;
        const range = timeline.getWindow();
        const diff = range.end - range.start;
        timeline.setWindow(range.start.getTime() - diff/2, range.end.getTime() - diff/2);
        updateDateDisplay();
    });

    document.getElementById('btnNextMonth').addEventListener('click', () => {
        if (!timeline) return;
        const range = timeline.getWindow();
        const diff = range.end - range.start;
        timeline.setWindow(range.start.getTime() + diff/2, range.end.getTime() + diff/2);
        updateDateDisplay();
    });

    document.getElementById('btnToday').addEventListener('click', () => {
        if (!timeline) return;
        timeline.moveTo('2025-01-01');
        updateDateDisplay();
    });

    document.getElementById('btnZoomIn').addEventListener('click', () => timeline && timeline.zoomIn(0.5));
    document.getElementById('btnZoomOut').addEventListener('click', () => timeline && timeline.zoomOut(0.5));
    document.getElementById('btnFitAll').addEventListener('click', () => timeline && timeline.fit());

    document.getElementById('btnResetFilters').addEventListener('click', () => {
        appData.categories.forEach(c => activeCategoryVisibility[c.id] = true);
        renderCategoryTree();
        updateTimelineGroupVisibility();
        updateActiveFiltersCounter();
    });

    // Tree controls & Search events
    document.getElementById('categorySearchInput').addEventListener('input', (e) => {
        renderCategoryTree(e.target.value);
    });

    document.getElementById('btnExpandAllTree').addEventListener('click', () => {
        appData.categories.forEach(c => expandedTreeNodes.add(c.id));
        renderCategoryTree(document.getElementById('categorySearchInput').value);
    });

    document.getElementById('btnCollapseAllTree').addEventListener('click', () => {
        expandedTreeNodes.clear();
        renderCategoryTree(document.getElementById('categorySearchInput').value);
    });
}

function updateDateDisplay() {
    if (!timeline) return;
    const range = timeline.getWindow();
    const mid = new Date((range.start.getTime() + range.end.getTime()) / 2);
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    document.getElementById('currentDateDisplay').innerText = `${monthNames[mid.getMonth()]} ${mid.getFullYear()}`;
}

function openRightPanel() {
    document.getElementById('rightPanel').classList.remove('translate-x-full', 'right-panel-hidden');
}

function closeRightPanel() {
    document.getElementById('rightPanel').classList.add('right-panel-hidden');
}

// ---------------------------------------------------------------------------
// Toast notifications
// ---------------------------------------------------------------------------
// Lightweight, non-blocking feedback mechanism used across the UI. When the
// app moves to a Django/API backend, notifications like "Saved", "Deleted",
// and error/success messages should ideally be migrated to a proper toast
// system, but for now this inline utility is sufficient.
let toastTimer = null;

function showToast(message, type = 'info') {
    let container = document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toastContainer';
        container.className = 'fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 pointer-events-none';
        document.body.appendChild(container);
    }

    const colors = {
        info: 'bg-darkPanel border-darkBorder text-textPrimary',
        success: 'bg-darkPanel border-accentTeal/60 text-accentTeal',
        error: 'bg-darkPanel border-accentRed/60 text-accentRed'
    };

    const toast = document.createElement('div');
    toast.className = `px-4 py-2 rounded-lg border shadow-xl text-sm font-medium ${colors[type] || colors.info}`;
    toast.textContent = message;
    container.appendChild(toast);

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        if (toast.parentNode) toast.remove();
    }, 3000);
}

// ---------------------------------------------------------------------------
// Stub functions for features that are not yet implemented
// ---------------------------------------------------------------------------
// These represent the intended behavior of UI elements that are currently
// presentational only. Each shows a "not yet implemented" toast so the
// interaction is clearly signposted. When the Django/API backend lands, these
// stubs will be replaced with real implementations that call the API.

// Top-right "Filter" icon (sliders). Intended to open a filter popover/drawer
// for narrowing visible timeline items by category, tag, type, date range, or
// contributor. Backend hook: GET/POST /api/filters (persisted filter presets).
function openFilterMenu() {
    showToast('Filter menu — not yet implemented');
}

// Top-right "Search" icon (magnifier). Intended to open a global search overlay
// across items, people, categories, and media. Backend hook: GET /api/search?q=.
function openSearchOverlay() {
    showToast('Global search — not yet implemented');
}

// Top-right "Settings" icon (gear). Intended to open an app/account settings
// drawer (profile, theme, notifications, data sync preferences).
// Backend hook: GET/PATCH /api/user/settings.
function openSettings() {
    showToast('Settings — not yet implemented');
}

// Top-right avatar. Intended to open a user menu (profile, account, logout).
// Backend hook: GET /api/user/me, POST /api/auth/logout.
function openUserMenu() {
    showToast('User profile menu — not yet implemented');
}

// Top-center date label chevron-down. Intended to open a calendar/date picker
// for jumping the timeline window to a specific month/year.
function openDatePicker() {
    showToast('Date picker — not yet implemented');
}

// "Shared Timeline" badge. Intended to indicate/select the collaborative scope
// and show who is currently viewing/contributing. Backend hook: websocket
// presence (Django Channels) + GET /api/timelines.
function openSharedTimelineInfo() {
    showToast('Shared timeline info — not yet implemented');
}

// Left sidebar "Scope Selector" (timeline select). Intended to switch between
// named timeline scopes (Primary Timeline, Family Archive, Career & Projects).
// Backend hook: GET /api/timelines, GET /api/timelines/:id/items.
function changeTimelineScope() {
    showToast('Switch timeline scope — not yet implemented');
}

// Left sidebar second "Scope Selector" (lineage/contributor select). Intended
// to switch between lineage views (e.g. JLShen Lineage vs All Contributors).
// Backend hook: GET /api/lineages, GET /api/lineages/:id.
function changeLineageScope() {
    showToast('Switch lineage scope — not yet implemented');
}

// Media Library "..." overflow button. Intended to open a menu of bulk actions
// on the current item's media (upload, reorder, remove). Backend hook:
// POST /api/items/:id/media, DELETE /api/media/:id.
function openMediaLibraryMenu() {
    showToast('Media library actions — not yet implemented');
}

// Media Library photo thumbnail. Intended to open a full-size lightbox viewer.
// Backend hook: GET /api/media/:id (original file).
function openMediaPreview() {
    showToast('Media preview — not yet implemented');
}

// Media Library video thumbnail (play icon). Intended to play the embedded
// video in a lightbox/player. Backend hook: GET /api/media/:id (stream URL).
function playMedia() {
    showToast('Video playback — not yet implemented');
}

// Media Library "Audio note" tile. Intended to attach/play an audio note for
// the item. Backend hook: POST /api/items/:id/media (audio), GET stream URL.
function addAudioNote() {
    showToast('Audio note — not yet implemented');
}

// "Related People" "+ Add" button. Intended to open a person-picker to attach
// contributors to the item. Backend hook: GET /api/people, POST /api/items/:id/people.
function addRelatedPerson() {
    showToast('Add related person — not yet implemented');
}

// "Related People" individual chips. Intended to open the person's profile or
// allow removal from the item. Backend hook: GET /api/people/:id, DELETE /api/items/:id/people/:personId.
function openRelatedPerson() {
    showToast('Open related person — not yet implemented');
}

// "Context Tags" chips. Intended to allow editing/removing tags on the item
// (and possibly filtering by tag). Backend hook: GET/POST /api/items/:id/tags.
function editContextTags() {
    showToast('Edit context tags — not yet implemented');
}

// Category color dots in the tree. Intended to open a color picker to change the
// category color. Backend hook: PATCH /api/categories/:id (color).
function changeCategoryColor() {
    showToast('Change category color — not yet implemented');
}

// Setup wiring for all currently non-functional interactive elements. Each
// handler is a stub that fires a "not yet implemented" toast. These are the
// features to implement in the next (Django/API) stage.
function setupStubHandlers() {
    const wire = (selector, handler) => {
        const element = document.querySelector(selector);
        if (element) element.addEventListener('click', handler);
    };

    wire('[data-action="filter"]', openFilterMenu);
    wire('[data-action="search"]', openSearchOverlay);
    wire('[data-action="settings"]', openSettings);
    wire('[data-action="user-menu"]', openUserMenu);
    wire('[data-action="date-picker"]', openDatePicker);
    wire('[data-action="shared-timeline"]', openSharedTimelineInfo);
    wire('[data-action="timeline-scope"]', changeTimelineScope);
    wire('[data-action="lineage-scope"]', changeLineageScope);
    wire('[data-action="media-menu"]', openMediaLibraryMenu);
    wire('[data-action="media-preview"]', openMediaPreview);
    wire('[data-action="media-play"]', playMedia);
    wire('[data-action="media-audio"]', addAudioNote);
    wire('[data-action="add-person"]', addRelatedPerson);
    wire('[data-action="related-person"]', openRelatedPerson);
    wire('[data-action="edit-tags"]', editContextTags);

    // Select inputs (use change event, not click)
    const scopeSelects = document.querySelectorAll('select[data-action]');
    scopeSelects.forEach(select => {
        select.addEventListener('change', () => {
            const action = select.getAttribute('data-action');
            if (action === 'timeline-scope') changeTimelineScope();
            if (action === 'lineage-scope') changeLineageScope();
        });
    });
}

window.onload = function() {
    loadData();
    renderCategoryTree();
    initTimeline();
    setupFormHandlers();
    setupNavigationControls();
    setupStubHandlers();
    const initialItem = appData.items.find(item => item.type !== 'point') || appData.items[0];
    if (initialItem) {
        selectedItemId = initialItem.id;
        populateDetailPanel(initialItem.id);
    } else {
        populateCategorySelect(document.getElementById('detailCategory'), appData.categories[0]?.id);
    }
    updateActiveFiltersCounter();

    // Initial view focus
    setTimeout(() => {
        if (timeline) {
            timeline.moveTo('2025-01-01');
            updateDateDisplay();
        }
    }, 200);
};
