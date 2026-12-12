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

const post  = (path, body) => send('POST', path, body)
const put   = (path, body) => send('PUT', path, body)
const patch = (path, body) => send('PATCH', path, body)
const del   = (path)       => send('DELETE', path)

async function getBlob(path) {
  const res = await fetch(BASE + path, { headers: authHeaders() })   // token in header, never the URL
  if (res.status === 401) { onUnauthorized(); throw new Error('Not authenticated') }
  if (!res.ok) throw new Error(`API error ${res.status}`)
  return res.blob()
}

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

  // Trips
  trips:       ()              => get('/trips'),
  createTrip:  (body)         => post('/trips', body),
  trip:        (id)           => get(`/trips/${id}`),
  updateTrip:  (id, body)     => patch(`/trips/${id}`, body),
  currencies:  ()             => get('/currencies'),

  // Members
  addMember:    (tid, body)       => post(`/trips/${tid}/members`, body),
  updateMember: (tid, mid, body)  => patch(`/trips/${tid}/members/${mid}`, body),
  deleteMember: (tid, mid)        => del(`/trips/${tid}/members/${mid}`),
  memberPassword: (tid, mid)      => get(`/trips/${tid}/members/${mid}/password`),

  // Expenses
  expenses:      (tid)            => get(`/trips/${tid}/expenses`),
  addExpense:    (tid, body)      => post(`/trips/${tid}/expenses`, body),
  updateExpense: (tid, eid, body) => patch(`/trips/${tid}/expenses/${eid}`, body),
  deleteExpense: (tid, eid)       => del(`/trips/${tid}/expenses/${eid}`),

  // Activity feed
  activity:    (tid)          => get(`/trips/${tid}/activity`),

  // Balances + summary
  balances:    (tid)          => get(`/trips/${tid}/balances`),
  summary:     (tid)          => get(`/trips/${tid}/summary`),

  // Settlements
  settlements:   (tid)            => get(`/trips/${tid}/settlements`),
  addSettlement: (tid, body)      => post(`/trips/${tid}/settlements`, body),
  deleteSettlement: (tid, sid)    => del(`/trips/${tid}/settlements/${sid}`),

  // Attachments (PDF / images on an expense)
  attachments:       (tid, eid)       => get(`/trips/${tid}/expenses/${eid}/attachments`),
  uploadAttachments: (tid, eid, fd)   => postForm(`/trips/${tid}/expenses/${eid}/attachments`, fd),
  attachmentBlob:    (aid)            => getBlob(`/attachments/${aid}`),
  deleteAttachment:  (aid)            => del(`/attachments/${aid}`),

  // Trip documents (tickets, visa, passport, vouchers…)
  documents:       (tid)        => get(`/trips/${tid}/documents`),
  addDocument:     (tid, fd)    => postForm(`/trips/${tid}/documents`, fd),
  updateDocument:  (tid, did, body) => patch(`/trips/${tid}/documents/${did}`, body),
  addDocFiles:     (tid, did, fd) => postForm(`/trips/${tid}/documents/${did}/files`, fd),
  docFileBlob:     (fid)        => getBlob(`/document-files/${fid}`),
  deleteDocument:  (did)        => del(`/documents/${did}`),
  deleteDocFile:   (fid)        => del(`/document-files/${fid}`),

  // FX (≈base display rates)
  fxRates:     ()             => get('/fx/rates'),
  fxRefresh:   ()             => post('/fx/refresh'),

  _postForm: postForm,
}
