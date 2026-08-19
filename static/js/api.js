// ---------------------------------------------------------------------------
// API wrapper for the django-ninja backend.
// ---------------------------------------------------------------------------
// Thin fetch() layer used by app.js. Handles session auth (CSRF cookie),
// JSON encoding, and error normalization. All payload shapes mirror the
// django-ninja schemas in timeline/schemas.py and match what vis-timeline's
// DataSet expects (ISO date strings, string ids, className per item).
// ---------------------------------------------------------------------------

const API_BASE = '/api/';

async function getCsrfToken() {
    const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
    return match ? match[1] : '';
}

async function apiRequest(method, path, body, isForm = false) {
    const headers = { 'X-CSRFToken': await getCsrfToken() };
    let payload;
    if (body !== undefined && body !== null) {
        if (isForm) {
            payload = body;
        } else {
            headers['Content-Type'] = 'application/json';
            payload = JSON.stringify(body);
        }
    }

    let response;
    try {
        response = await fetch(API_BASE + path, {
            method,
            headers,
            body: payload,
            credentials: 'same-origin'
        });
    } catch (networkError) {
        const err = new Error('Cannot reach the server. Is the backend running?');
        err.status = 0;
        throw err;
    }

    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);

    if (!response.ok) {
        const err = new Error((data && data.detail) || `API ${method} ${path} failed (${response.status})`);
        err.status = response.status;
        err.data = data;
        throw err;
    }
    return data;
}

const API = {
    get: (path) => apiRequest('GET', path),
    post: (path, body) => apiRequest('POST', path, body),
    patch: (path, body) => apiRequest('PATCH', path, body),
    del: (path) => apiRequest('DELETE', path),
    upload: (path, formData) => apiRequest('POST', path, formData, true),

    fetchTimelines: () => apiRequest('GET', 'timelines'),
    fetchTimelineFull: (id) => apiRequest('GET', `timelines/${encodeURIComponent(id)}/full`),

    createItem: (payload) => apiRequest('POST', 'items', payload),
    updateItem: (id, payload) => apiRequest('PATCH', `items/${encodeURIComponent(id)}`, payload),
    deleteItem: (id) => apiRequest('DELETE', `items/${encodeURIComponent(id)}`),

    createAnchor: (itemId, payload) => apiRequest('POST', `items/${encodeURIComponent(itemId)}/anchors`, payload),
    deleteAnchor: (id) => apiRequest('DELETE', `anchors/${encodeURIComponent(id)}`),

    uploadMedia: (itemId, formData) => apiRequest('POST', `items/${encodeURIComponent(itemId)}/media`, formData, true),
    deleteMedia: (id) => apiRequest('DELETE', `media/${encodeURIComponent(id)}`),

    fetchPeople: () => apiRequest('GET', 'people'),
    createPerson: (payload) => apiRequest('POST', 'people', payload),
    fetchTags: () => apiRequest('GET', 'tags'),
    addTags: (itemId, payload) => apiRequest('POST', `items/${encodeURIComponent(itemId)}/tags`, payload),

    search: (q) => apiRequest('GET', `search?q=${encodeURIComponent(q)}`),
    userMe: () => apiRequest('GET', 'user/me')
};
