let appData = null;
let timeline = null;
let timelineGroups = null;
let timelineItems = null;
let selectedItemId = null;
let selectedCategoryId = null;
let activeCategoryVisibility = {};
let expandedTreeNodes = new Set(['family', 'family-maternal', 'career', 'career-creative', 'hobbies']);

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
    const classes = {
        '#4f8cff': 'marker-blue',
        '#2fbf8f': 'marker-teal',
        '#f5a623': 'marker-orange',
        '#9b51e0': 'marker-purple'
    };
    return classes[String(color || '#4f8cff').toLowerCase()] || 'marker-blue';
}

// Load data from LocalStorage if exists
function loadData() {
    const saved = localStorage.getItem('memento_timeline_poc_data');
    if (saved) {
        try {
            appData = JSON.parse(saved);
        } catch(e) {
            appData = JSON.parse(JSON.stringify(INITIAL_DATA));
        }
    } else {
        appData = JSON.parse(JSON.stringify(INITIAL_DATA));
    }

    // Initialize all categories as visible
    appData.categories.forEach(c => {
        if (activeCategoryVisibility[c.id] === undefined) {
            activeCategoryVisibility[c.id] = true;
        }
    });
}

function saveData() {
    localStorage.setItem('memento_timeline_poc_data', JSON.stringify(appData));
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
        start: '2094-07-28',
        end: '2094-08-30'
    };

    timeline = new vis.Timeline(container, timelineItems, timelineGroups, options);

    // Handle Selection Event -> Populate Right Panel
    timeline.on('select', function (properties) {
        if (properties.items.length > 0) {
            selectedItemId = properties.items[0];
            populateDetailPanel(selectedItemId);
            openRightPanel();
        }
    });

    // Handle Drag/Drop update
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

function prepareTimelineItem(item) {
    const copy = { ...item };

    // Render memory point markers
    if (item.isMemoryMarker || item.type === 'point') {
        copy.template = function (itemData) {
            return `
                <div class="memory-marker ${markerColorClass(itemData.color)}">
                    <div class="memory-marker-dot"></div>
                </div>
            `;
        };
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

function populateDetailPanel(itemId) {
    const item = appData.items.find(i => i.id === itemId);
    if (!item) return;

    document.getElementById('detailTitle').value = item.content || '';
    document.getElementById('detailStartDate').value = item.start ? item.start.split('T')[0] : '';
    document.getElementById('detailTime').value = item.time || '12:00';
    document.getElementById('detailLocation').value = item.location || 'Not set';
    document.getElementById('detailDescription').value = item.description || '';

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

function setupFormHandlers() {
    // Save item changes
    document.getElementById('btnSaveItem').addEventListener('click', () => {
        if (!selectedItemId) return;

        const item = appData.items.find(i => i.id === selectedItemId);
        if (item) {
            item.content = document.getElementById('detailTitle').value;
            item.start = document.getElementById('detailStartDate').value;
            item.time = document.getElementById('detailTime').value;
            item.location = document.getElementById('detailLocation').value;
            item.description = document.getElementById('detailDescription').value;

            // Re-render in timeline
            timelineItems.update(prepareTimelineItem(item));
            saveData();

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
        appData.items = appData.items.filter(i => i.id !== selectedItemId);
        timelineItems.remove(selectedItemId);
        saveData();
        closeRightPanel();
    });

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
        rightPanel.classList.toggle('translate-x-full');
    });

    document.getElementById('btnCloseRightPanel').addEventListener('click', () => {
        closeRightPanel();
    });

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
        timeline.moveTo('2094-08-10');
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
    document.getElementById('rightPanel').classList.remove('translate-x-full');
}

function closeRightPanel() {
    document.getElementById('rightPanel').classList.add('translate-x-full');
}

window.onload = function() {
    loadData();
    renderCategoryTree();
    initTimeline();
    setupFormHandlers();
    setupNavigationControls();
    updateActiveFiltersCounter();

    // Initial view focus
    setTimeout(() => {
        if (timeline) {
            timeline.moveTo('2094-08-10');
            updateDateDisplay();
        }
    }, 200);
};
