import { Plane, FileCheck, BookUser, BedDouble, Ticket, Bus, ShieldCheck, CreditCard, FileText } from 'lucide-react'

// Document types, with an icon + colour each. Keep keys in sync with the backend.
// `key` is the stored value; `short` is the compact label shown in chips.
export const DOC_TYPES = [
  { key: 'Flight ticket',     short: 'Flight',     icon: Plane,       color: '#0891b2' },
  { key: 'Visa',              short: 'Visa',       icon: FileCheck,   color: '#8b5cf6' },
  { key: 'Passport',          short: 'Passport',   icon: BookUser,    color: '#15406e' },
  { key: 'Hotel voucher',     short: 'Hotel',      icon: BedDouble,   color: '#f15a29' },
  { key: 'Attraction ticket', short: 'Attraction', icon: Ticket,      color: '#ec4899' },
  { key: 'Transport',         short: 'Transport',  icon: Bus,         color: '#f6b93b' },
  { key: 'Insurance',         short: 'Insurance',  icon: ShieldCheck, color: '#059669' },
  { key: 'ID',                short: 'ID',         icon: CreditCard,  color: '#64748b' },
  { key: 'Other',             short: 'Other',      icon: FileText,    color: '#64748b' },
]

export const docType = (k) => DOC_TYPES.find(t => t.key === k) || DOC_TYPES[DOC_TYPES.length - 1]
