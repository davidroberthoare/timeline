// ---------------------------------------------------------------------------
// Timeline application logic
// ---------------------------------------------------------------------------
// State lives in `appData`, loaded once from the django-ninja API (see api.js)
// via GET /api/timelines/{id}/full. All mutations call the API (POST/PATCH/
// DELETE) and update the in-memory copy + vis-timeline DataSets from the
// response. Optimistic-locking: PATCH sends `version`; a 409 means the item
// was edited elsewhere and the UI reloads.
//
// Global state:
//   appData                 - the loaded timeline { categories, groups, items,
//                              people, tags }
//   activeTimelineId        - currently active timeline scope id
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
let expandedTreeNodes = new Set([]);
let activeTimelineId = null;

const DEFAULT_START_DATE = '2024-01-01';
const SCOPE_STORAGE_KEY = 'memento_active_timeline_id';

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

// Darken a #rrggbb hex color by the given fraction (0..1). Returns the
// original string if it can't be parsed.
function darkenColor(color, fraction) {
    const hex = String(color || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return color;
    const value = parseInt(hex, 16);
    const r = Math.round(((value >> 16) & 255) * (1 - fraction));
    const g = Math.round(((value >> 8) & 255) * (1 - fraction));
    const b = Math.round((value & 255) * (1 - fraction));
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

// Generates per-category color rules from the loaded dataset and injects them
// as a <style> block. Category colors are stored in the DB and can change, so
// they can't live only in the static theme.css. Both dark and light variants
// are emitted; the light ones are scoped to body.light-theme.
function injectCategoryStyles() {
    const existing = document.getElementById('categoryDynamicStyles');
    if (existing) existing.remove();

    const rules = [];
    const seenMarkers = new Set();

    (appData.categories || []).forEach(category => {
        const token = classToken(category.id);
        const color = category.color || '#4f8cff';
        const dark = darkenColor(color, 0.4);
        const marker = `marker-${color.replace('#', '').toLowerCase()}`;

        rules.push(`.vis-item.cat-${token}{background-color:${color}!important;border-color:${color}!important;}`);
        rules.push(`body.light-theme .vis-item.cat-${token}{background-color:${dark}!important;border-color:${dark}!important;}`);
        rules.push(`.category-color-dot.cat-color-${token}{background-color:${color};}`);
        rules.push(`body.light-theme .category-color-dot.cat-color-${token}{background-color:${dark};}`);
        rules.push(`.detail-category-badge.cat-color-${token}{background-color:${color};}`);
        rules.push(`body.light-theme .detail-category-badge.cat-color-${token}{background-color:${dark};}`);

        if (!seenMarkers.has(marker)) {
            seenMarkers.add(marker);
            rules.push(`.vis-item.vis-dot.${marker}{border-color:${color};}`);
            rules.push(`body.light-theme .vis-item.vis-point.${marker}{color:${dark}!important;}`);
        }
    });

    const style = document.createElement('style');
    style.id = 'categoryDynamicStyles';
    style.textContent = rules.join('\n');
    document.head.appendChild(style);
}

function categoryClassName(categoryId) {
    return `cat-${classToken(categoryId)}`;
}

function addDays(value, days) {
    const date = new Date(`${value}T00:00:00`);
    date.setDate(date.getDate() + days);
    return dateOnly(date);
}

// Returns the full-size URL of the item's first media (or placeholder).
function mediaUrl(item) {
    if (item && item.media && item.media.length) {
        const m = item.media[0];
        return m.url || m.thumbnail_url || m;
    }
    return 'https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=600&q=80';
}

// Returns a thumbnail-friendly URL for the item's first media.
function mediaThumb(item) {
    if (item && item.media && item.media.length) {
        const m = item.media[0];
        return m.thumbnail_url || m.url || m;
    }
    return '';
}

function handleApiError(error) {
    if (error.status === 401) {
        window.location.href = '/accounts/login/';
        return;
    }
    if (error.status === 409) {
        showToast('This item was modified by someone else. Reloading…', 'error');
        setTimeout(() => window.location.reload(), 1200);
        return;
    }
    showToast(error.message || 'Request failed', 'error');
}

// Load the timeline scope list into the sidebar select and remember the active one.
async function loadTimelineScopes() {
    const timelines = await API.fetchTimelines();
    const select = document.getElementById('timelineScopeSelect');
    select.innerHTML = timelines.map(t => `
        <option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>
    `).join('');

    const stored = localStorage.getItem(SCOPE_STORAGE_KEY);
    const preferred = stored && timelines.some(t => t.id === stored) ? stored : timelines[0]?.id;
    activeTimelineId = preferred || null;
    if (preferred) select.value = preferred;
    return timelines;
}

// Load the full dataset for the active timeline from the API.
async function loadData() {
    if (!activeTimelineId) {
        appData = { categories: [], groups: [], items: [], people: [], tags: [] };
        return;
    }
    appData = await API.fetchTimelineFull(activeTimelineId);

    // Initialize all categories as visible.
    appData.categories.forEach(c => {
        if (activeCategoryVisibility[c.id] === undefined) {
            activeCategoryVisibility[c.id] = true;
        }
    });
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
//   .tree-item-hover   - click selects the category, toggles expand/collapse,
//                        re-renders the tree, and highlights the category's items.
//   .tree-toggle       - chevron expands/collapses the node's children.
//   .cat-checkbox      - toggles visibility of the category and its descendants.
function renderCategoryTree(filterQuery = '') {
    const container = document.getElementById('categoryTreeContainer');
    container.innerHTML = '';

    const query = filterQuery.trim().toLowerCase();
    const roots = appData.categories.filter(c => c.parent_id === null);

    function buildNodeHTML(cat, depth = 0) {
        const children = appData.categories.filter(c => c.parent_id === cat.id);
        const hasChildren = children.length > 0;
        const isChecked = activeCategoryVisibility[cat.id] !== false;
        const itemCount = getCategoryItemCount(cat.id);
        const isExpanded = expandedTreeNodes.has(cat.id) || query.length > 0;
        const isSelected = selectedCategoryId === cat.id;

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

    container.querySelectorAll('.tree-item-hover').forEach(row => {
        row.addEventListener('click', (e) => {
            const catId = row.getAttribute('data-cat-id');
            selectedCategoryId = catId;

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
        const targetDate = matchingItems[0].start;
        timeline.moveTo(targetDate, { animation: { duration: 400, easingFunction: 'easeInOutQuad' } });

        timeline.setSelection(matchingItems.map(i => i.id));
        if (matchingItems[0].id) {
            populateDetailPanel(matchingItems[0].id);
            openRightPanel();
        }
    }
}

function toggleCategoryVisibility(catId, visible) {
    activeCategoryVisibility[catId] = visible;

    function markChildren(pId, v) {
        appData.categories.filter(c => c.parent_id === pId).forEach(c => {
            activeCategoryVisibility[c.id] = v;
            markChildren(c.id, v);
        });
    }
    markChildren(catId, visible);

    renderCategoryTree(document.getElementById('categorySearchInput').value);
    updateTimelineGroupVisibility();
    updateActiveFiltersCounter();
}

function updateTimelineGroupVisibility() {
    const updatedGroups = appData.groups.map(g => {
        const catId = g.category_id;
        const isVisible = activeCategoryVisibility[catId] !== false;
        return { id: g.id, content: g.content, visible: isVisible };
    });

    if (timelineGroups) {
        timelineGroups.update(updatedGroups);
    }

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

    // Clicking a timeline item selects it, populates the detail panel, opens
    // the right panel.
    timeline.on('select', function (properties) {
        if (properties.items.length > 0) {
            selectedItemId = properties.items[0];
            populateDetailPanel(selectedItemId);
            openRightPanel();
        }
    });

    // Dragging/resizing a timeline item updates its dates via the API.
    timeline.on('itemchanged', async function (item) {
        const existing = appData.items.find(i => i.id === item.id);
        if (!existing) return;
        try {
            const updated = await API.updateItem(item.id, {
                version: existing.version,
                start: dateOnly(item.start),
                ...(item.end ? { end: dateOnly(item.end) } : {})
            });
            Object.assign(existing, updated);
            if (selectedItemId === item.id) populateDetailPanel(selectedItemId);
        } catch (error) {
            handleApiError(error);
        }
    });
}

// Builds the vis-timeline item object for a source item. Point/memory markers
// get a marker color class; range items with a thumbnail render as a
// .timeline-photo-card via their template.
function prepareTimelineItem(item) {
    const copy = { ...item };

    if (item.isMemoryMarker || item.type === 'point') {
        copy.className = `${copy.className || ''} ${markerColorClass(item.color)}`.trim();
        return copy;
    }

    if (item.hasThumbnail && item.media && item.media.length > 0) {
        const thumb = mediaThumb(item);
        copy.template = function (itemData) {
            return `
                <div class="timeline-photo-card">
                    <img src="${escapeHtml(thumb)}" alt="Photo">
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
        ? `<img class="tooltip-thumbnail" src="${escapeHtml(mediaThumb(itemData))}" alt="">`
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

    const cat = appData.categories.find(c => c.id === item.category_id);
    const badge = document.getElementById('detailBadgeCategory');
    if (cat) {
        badge.innerText = cat.label;
        badge.className = `detail-category-badge text-[10px] font-bold px-2 py-0.5 rounded-full text-white uppercase tracking-wider cat-color-${classToken(cat.id)}`;
    } else {
        badge.innerText = 'General';
        badge.className = 'detail-category-badge text-[10px] font-bold px-2 py-0.5 rounded-full bg-accentBlue text-white uppercase tracking-wider';
    }

    document.getElementById('detailHeroImage').src = mediaUrl(item);

    renderRelativeAnchorChips(item);
    renderMediaLibrary(item);
    renderRelatedPeople(item);
    renderTags(item);
}

function renderRelativeAnchorChips(item) {
    const container = document.getElementById('relativeAnchorsContainer');
    container.innerHTML = '';

    const anchors = item.relative_anchors || [];

    if (anchors.length === 0) {
        container.innerHTML = `<span class="text-xs text-textMuted italic">No relative anchors set</span>`;
        return;
    }

    anchors.forEach(anchor => {
        const targetItem = appData.items.find(i => i.id === anchor.anchor_item_id);
        const targetLabel = targetItem ? targetItem.content : anchor.anchor_item_id;

        const chip = document.createElement('div');
        chip.className = "flex items-center space-x-1.5 bg-accentBlue/20 border border-accentBlue/40 text-accentBlue px-2.5 py-1 rounded-full text-xs";
        chip.innerHTML = `
            <i class="fa-solid fa-link text-[10px]"></i>
            <span><strong>${escapeHtml(anchor.relation)}</strong> "${escapeHtml(targetLabel)}"</span>
            <button class="ml-1 text-textMuted hover:text-white btn-remove-chip" data-anchor-id="${escapeHtml(anchor.id)}">
                <i class="fa-solid fa-xmark"></i>
            </button>
        `;
        container.appendChild(chip);
    });

    container.querySelectorAll('.btn-remove-chip').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const anchorId = btn.getAttribute('data-anchor-id');
            try {
                await API.deleteAnchor(anchorId);
                item.relative_anchors = (item.relative_anchors || []).filter(a => a.id !== anchorId);
                renderRelativeAnchorChips(item);
            } catch (error) {
                handleApiError(error);
            }
        });
    });
}

function renderMediaLibrary(item) {
    const grid = document.getElementById('mediaLibraryGrid');
    grid.innerHTML = '';

    (item.media || []).forEach((media, idx) => {
        const tile = document.createElement('div');
        const url = media.thumbnail_url || media.url;
        const isVideo = media.kind === 'video';
        const isAudio = media.kind === 'audio';
        tile.className = "relative rounded-lg overflow-hidden border border-darkBorder h-20 bg-darkBg flex items-center justify-center";
        if (isVideo) {
            tile.innerHTML = `
                <img src="${escapeHtml(url)}" class="w-full h-full object-cover opacity-60">
                <i class="fa-solid fa-play text-white text-lg absolute"></i>
            `;
        } else if (isAudio) {
            tile.innerHTML = `<i class="fa-solid fa-music text-lg text-textMuted"></i>`;
        } else if (url) {
            tile.innerHTML = `<img src="${escapeHtml(url)}" class="w-full h-full object-cover">`;
        } else {
            tile.innerHTML = `<i class="fa-solid fa-file text-lg text-textMuted"></i>`;
        }
        const removeBtn = document.createElement('button');
        removeBtn.className = "absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 hover:bg-accentRed/80 text-white text-[9px] flex items-center justify-center";
        removeBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
        removeBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            if (!window.confirm('Remove this media item?')) return;
            try {
                await API.deleteMedia(media.id);
                item.media = (item.media || []).filter(m => m.id !== media.id);
                renderMediaLibrary(item);
                refreshTimelineItem(item);
            } catch (error) {
                handleApiError(error);
            }
        });
        tile.appendChild(removeBtn);
        grid.appendChild(tile);
    });

    if ((item.media || []).length === 0) {
        grid.innerHTML = `<span class="col-span-3 text-[10px] text-textMuted italic text-center py-6">No media attached</span>`;
    }
}

function renderRelatedPeople(item) {
    const container = document.getElementById('relatedPeopleContainer');
    container.innerHTML = '';

    const people = item.people || [];
    if (people.length === 0) {
        container.innerHTML = `<span class="text-xs text-textMuted italic">No related people</span>`;
        return;
    }
    people.forEach(person => {
        const chip = document.createElement('div');
        chip.className = "flex items-center space-x-1.5 bg-darkBg px-2.5 py-1 rounded-full border border-darkBorder";
        chip.innerHTML = `
            <img src="${escapeHtml(person.avatar_url || 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=60&q=80')}" class="w-5 h-5 rounded-full object-cover">
            <span class="text-xs text-textPrimary">${escapeHtml(person.name)}</span>
        `;
        container.appendChild(chip);
    });
}

function renderTags(item) {
    const container = document.getElementById('tagsContainer');
    container.innerHTML = '';

    const tags = item.tags || [];
    if (tags.length === 0) {
        container.innerHTML = `<span class="text-xs text-textMuted italic">No tags</span>`;
        return;
    }
    tags.forEach(label => {
        const chip = document.createElement('span');
        chip.className = "text-xs bg-darkBg border border-darkBorder px-2.5 py-1 rounded-md text-textMuted";
        chip.innerText = `#${label}`;
        container.appendChild(chip);
    });
}

function refreshTimelineItem(item) {
    if (timelineItems && timelineItems.get(item.id)) {
        timelineItems.update(prepareTimelineItem(item));
    }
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
    renderCategoryTree(document.getElementById('categorySearchInput').value);
    updateTimelineGroupVisibility();
    updateActiveFiltersCounter();
    selectedItemId = item.id;
    populateDetailPanel(item.id);
    openRightPanel();
    timeline.setSelection([item.id]);
}

async function createNewItem() {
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

    const payload = {
        timeline: activeTimelineId,
        group: groupId || null,
        type,
        category: categoryId,
        title,
        start,
        ...(type === 'range' ? { end, time: '12:00' } : { is_memory_marker: true, color: category?.color || '#4f8cff' }),
        description: document.getElementById('newItemDescription').value.trim()
    };

    try {
        const item = await API.createItem(payload);
        addItemToTimeline(item);
        document.getElementById('itemModal').classList.add('hidden');
    } catch (error) {
        handleApiError(error);
    }
}

async function duplicateSelectedItem() {
    const source = appData.items.find(item => item.id === selectedItemId);
    if (!source) return;

    const shiftedStart = addDays(source.start, 1);
    const payload = {
        timeline: activeTimelineId,
        type: source.type,
        category: source.category_id,
        group: source.group || null,
        title: `${source.content || 'Untitled item'} (Copy)`,
        start: shiftedStart,
        ...(source.type === 'range' && source.end ? { end: addDays(source.end, 1) } : {}),
        ...(source.type === 'point' ? { is_memory_marker: true, color: source.color } : {}),
        description: source.description || ''
    };

    try {
        const item = await API.createItem(payload);
        addItemToTimeline(item);
    } catch (error) {
        handleApiError(error);
    }
}

function setupFormHandlers() {
    document.getElementById('btnSaveItem').addEventListener('click', async () => {
        if (!selectedItemId) return;

        const item = appData.items.find(i => i.id === selectedItemId);
        if (!item) return;

        const start = document.getElementById('detailStartDate').value;
        const end = document.getElementById('detailEndDate').value || start;
        if (!start || (item.type === 'range' && end < start)) {
            window.alert('Enter a valid date range before saving.');
            return;
        }

        const categoryId = document.getElementById('detailCategory').value;
        const payload = {
            version: item.version,
            title: document.getElementById('detailTitle').value,
            category: categoryId,
            start,
            ...(item.type === 'range' ? { end } : {}),
            time: document.getElementById('detailTime').value,
            location: document.getElementById('detailLocation').value,
            description: document.getElementById('detailDescription').value
        };

        try {
            const updated = await API.updateItem(item.id, payload);
            Object.assign(item, updated);
            refreshTimelineItem(item);
            renderCategoryTree(document.getElementById('categorySearchInput').value);
            updateActiveFiltersCounter();
            populateDetailPanel(item.id);

            const btn = document.getElementById('btnSaveItem');
            const origText = btn.innerText;
            btn.innerText = 'Saved!';
            btn.classList.replace('bg-accentBlue', 'bg-accentTeal');
            setTimeout(() => {
                btn.innerText = origText;
                btn.classList.replace('bg-accentTeal', 'bg-accentBlue');
            }, 1200);
        } catch (error) {
            handleApiError(error);
        }
    });

    document.getElementById('btnDeleteItem').addEventListener('click', async () => {
        if (!selectedItemId) return;
        if (!window.confirm('Delete this event? This cannot be undone.')) return;

        const deletedItemId = selectedItemId;
        try {
            await API.deleteItem(deletedItemId);
            appData.items = appData.items.filter(i => i.id !== deletedItemId);
            timelineItems.remove(deletedItemId);
            selectedItemId = null;
            renderCategoryTree(document.getElementById('categorySearchInput').value);
            updateActiveFiltersCounter();
            timeline.setSelection([]);
            closeRightPanel();
        } catch (error) {
            handleApiError(error);
        }
    });

    document.getElementById('btnNewItem').addEventListener('click', openNewItemModal);
    document.getElementById('btnDuplicateItem').addEventListener('click', duplicateSelectedItem);

    const itemModal = document.getElementById('itemModal');
    document.getElementById('newItemType').addEventListener('change', updateNewItemTypeFields);
    document.getElementById('btnCloseItemModal').addEventListener('click', () => itemModal.classList.add('hidden'));
    document.getElementById('btnCancelNewItem').addEventListener('click', () => itemModal.classList.add('hidden'));
    document.getElementById('btnCreateItem').addEventListener('click', createNewItem);

    // Media upload.
    const mediaInput = document.getElementById('mediaFileInput');
    document.getElementById('btnUploadMedia').addEventListener('click', () => {
        if (!selectedItemId) return;
        mediaInput.click();
    });
    mediaInput.addEventListener('change', async () => {
        const item = appData.items.find(i => i.id === selectedItemId);
        if (!item || mediaInput.files.length === 0) return;
        for (const file of mediaInput.files) {
            const formData = new FormData();
            formData.append('file', file);
            try {
                const media = await API.uploadMedia(item.id, formData);
                item.media = [...(item.media || []), media];
            } catch (error) {
                handleApiError(error);
                break;
            }
        }
        mediaInput.value = '';
        renderMediaLibrary(item);
        refreshTimelineItem(item);
    });

    // Add Relative Anchor Modal Logic.
    const modal = document.getElementById('anchorModal');
    document.getElementById('btnAddAnchorChip').addEventListener('click', () => {
        if (!selectedItemId) return;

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

    document.getElementById('btnConfirmAnchor').addEventListener('click', async () => {
        if (!selectedItemId) return;
        const item = appData.items.find(i => i.id === selectedItemId);
        if (!item) return;

        const payload = {
            anchor_item: document.getElementById('modalAnchorTarget').value,
            relation: document.getElementById('modalAnchorRelation').value,
            offset_days: parseInt(document.getElementById('modalAnchorOffset').value) || 0
        };

        try {
            const anchor = await API.createAnchor(item.id, payload);
            if (!item.relative_anchors) item.relative_anchors = [];
            item.relative_anchors.push(anchor);
            renderRelativeAnchorChips(item);
        } catch (error) {
            handleApiError(error);
        }
        modal.classList.add('hidden');
    });
}

function setupNavigationControls() {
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

    document.getElementById('btnResetData').addEventListener('click', () => {
        window.location.reload();
    });

    // Timeline scope switching: remember the selection and reload from the API.
    document.getElementById('timelineScopeSelect').addEventListener('change', (e) => {
        const timelineId = e.target.value;
        if (timelineId) {
            localStorage.setItem(SCOPE_STORAGE_KEY, timelineId);
            window.location.reload();
        }
    });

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
function openFilterMenu() {
    showToast('Filter menu — not yet implemented');
}

function openSearchOverlay() {
    showToast('Global search — not yet implemented');
}

// ---------------------------------------------------------------------------
// Settings popup + theme toggle
// ---------------------------------------------------------------------------
// A small dropdown (gear icon in the navbar) with user preferences. The theme
// toggle flips body.light-theme, which re-themes the entire UI via the CSS
// custom properties in theme.css. The choice is persisted to localStorage.
// ---------------------------------------------------------------------------
const THEME_STORAGE_KEY = 'memento_theme';

function applyTheme(theme) {
    const isLight = theme === 'light';
    document.body.classList.toggle('light-theme', isLight);

    const toggle = document.getElementById('themeToggle');
    if (toggle) {
        toggle.classList.toggle('bg-accentBlue', isLight);
        toggle.classList.toggle('bg-darkBorder', !isLight);
        toggle.setAttribute('aria-checked', String(isLight));
    }
    const knob = document.getElementById('themeToggleKnob');
    if (knob) {
        knob.style.transform = isLight ? 'translateX(24px)' : 'translateX(0)';
    }
    const label = document.getElementById('themeLabel');
    if (label) label.innerText = isLight ? 'Light' : 'Dark';
}

function setTheme(theme) {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    applyTheme(theme);
}

function initTheme() {
    applyTheme(localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark');
}

function toggleTheme() {
    const isLight = document.body.classList.contains('light-theme');
    setTheme(isLight ? 'dark' : 'light');
}

function openSettings() {
    const popup = document.getElementById('settingsPopup');
    if (!popup) return;
    popup.classList.toggle('hidden');
}

function closeSettings() {
    const popup = document.getElementById('settingsPopup');
    if (popup) popup.classList.add('hidden');
}

function setupSettings() {
    const popup = document.getElementById('settingsPopup');
    if (!popup) return;

    const gear = document.querySelector('[data-action="settings"]');
    if (gear) gear.addEventListener('click', openSettings);

    const closeBtn = document.getElementById('btnCloseSettings');
    if (closeBtn) closeBtn.addEventListener('click', closeSettings);

    const toggle = document.getElementById('themeToggle');
    if (toggle) toggle.addEventListener('click', toggleTheme);

    // Close the popup when clicking outside it.
    document.addEventListener('click', (e) => {
        const isPopupClick = popup.contains(e.target);
        const isGear = e.target.closest('[data-action="settings"]');
        if (!isPopupClick && !isGear && !popup.classList.contains('hidden')) {
            closeSettings();
        }
    });
}

function openUserMenu() {
    showToast('User profile menu — not yet implemented');
}

function openDatePicker() {
    showToast('Date picker — not yet implemented');
}

function openSharedTimelineInfo() {
    showToast('Shared timeline info — not yet implemented');
}

function changeLineageScope() {
    showToast('Switch lineage scope — not yet implemented');
}

function openMediaLibraryMenu() {
    showToast('Media library actions — not yet implemented');
}

function addRelatedPerson() {
    showToast('Add related person — not yet implemented');
}

function openRelatedPerson() {
    showToast('Open related person — not yet implemented');
}

function editContextTags() {
    showToast('Edit context tags — not yet implemented');
}

function changeCategoryColor() {
    showToast('Change category color — not yet implemented');
}

function setupStubHandlers() {
    const wire = (selector, handler) => {
        const element = document.querySelector(selector);
        if (element) element.addEventListener('click', handler);
    };

    wire('[data-action="filter"]', openFilterMenu);
    wire('[data-action="search"]', openSearchOverlay);
    wire('[data-action="user-menu"]', openUserMenu);
    wire('[data-action="date-picker"]', openDatePicker);
    wire('[data-action="shared-timeline"]', openSharedTimelineInfo);
    wire('[data-action="media-menu"]', openMediaLibraryMenu);
    wire('[data-action="add-person"]', addRelatedPerson);
    wire('[data-action="edit-tags"]', editContextTags);

    document.querySelectorAll('select[data-action="lineage-scope"]').forEach(select => {
        select.addEventListener('change', changeLineageScope);
    });
}

window.onload = async function () {
    try {
        await loadTimelineScopes();
        await loadData();
    } catch (error) {
        handleApiError(error);
        if (!appData) appData = { categories: [], groups: [], items: [], people: [], tags: [] };
    }

    renderCategoryTree();
    injectCategoryStyles();
    initTimeline();
    setupFormHandlers();
    setupNavigationControls();
    setupStubHandlers();
    setupSettings();
    initTheme();

    const initialItem = appData.items.find(item => item.type !== 'point') || appData.items[0];
    if (initialItem) {
        selectedItemId = initialItem.id;
        populateDetailPanel(initialItem.id);
    } else {
        populateCategorySelect(document.getElementById('detailCategory'), appData.categories[0]?.id);
    }
    updateActiveFiltersCounter();

    setTimeout(() => {
        if (timeline) {
            // Auto-zoom to fit the loaded data on page load (and, because
            // switching scope reloads the page, on scope switches too).
            timeline.fit();
            updateDateDisplay();
        }
    }, 200);
};
