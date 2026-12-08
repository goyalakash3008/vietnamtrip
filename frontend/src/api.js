const BASE = '/api'
const TOKEN_KEY = 'vn_token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t) => { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY) }

function authHeaders(extra = {}) {
  const t = getToken()
  return t ? { ...extra, Authorization: `Bearer ${t}` } : extra
}

function onUnauthorized() {
  setToken(null)
  location.replace('/')
}

async function get(path, params = {}) {
  const url = new URL(BASE + path, window.location.origin)
  Object.entries(params).forEach(([k, v]) => {
    if (v !== null && v !== undefined && v !== '') url.searchParams.set(k, v)
  })
  const res = await fetch(url, { headers: authHeaders() })
  if (res.status === 401) { onUnauthorized(); throw new Error('Not authenticated') }
  if (!res.ok) throw new Error(`API error ${res.status}`)
  return res.json()
}

async function send(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: authHeaders(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (res.status === 401) { onUnauthorized(); throw new Error('Not authenticated') }
  if (!res.ok) {
    let detail = `API error ${res.status}`
    try { const j = await res.json(); if (j?.detail) detail = j.detail } catch { /* non-JSON */ }
    throw new Error(detail)
  }
  return res.json()
}

const post = (path, body) => send('POST', path, body)
const put  = (path, body) => send('PUT', path, body)
const del  = (path)       => send('DELETE', path)

// Multipart upload — let the browser set the boundary (no Content-Type header).
async function postForm(path, formData) {
  const res = await fetch(BASE + path, { method: 'POST', headers: authHeaders(), body: formData })
  if (res.status === 401) { onUnauthorized(); throw new Error('Not authenticated') }
  if (!res.ok) {
    let detail = `API error ${res.status}`
    try { const j = await res.json(); if (j?.detail) detail = j.detail } catch { /* non-JSON */ }
    throw new Error(detail)
  }
  return res.json()
}

export const api = {
  // Auth
  authConfig: ()                   => get('/auth/config'),
  me:         ()                   => get('/auth/me'),
  login:      (username, password) => post('/auth/login', { username, password }),

  // Owner — user / invite management
  users:      ()           => get('/auth/users'),
  addUser:    (body)       => post('/auth/users', body),
  updateUser: (id, body)   => put(`/auth/users/${id}`, body),
  deleteUser: (id)         => del(`/auth/users/${id}`),

  // Trips (Phase 1 stub; expenses/splits/settlements land in Phase 2)
  trips:      ()           => get('/trips'),

  _postForm: postForm,
}
