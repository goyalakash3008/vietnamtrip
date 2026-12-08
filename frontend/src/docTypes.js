import { Plane, FileCheck, BookUser, BedDouble, Ticket, Bus, ShieldCheck, CreditCard, FileText } from 'lucide-react'

// Document types, with an icon + colour each. Keep keys in sync with the backend.
export const DOC_TYPES = [
  { key: 'Flight ticket',     icon: Plane,       color: '#0891b2' },
  { key: 'Visa',              icon: FileCheck,   color: '#8b5cf6' },
  { key: 'Passport',          icon: BookUser,    color: '#15406e' },
  { key: 'Hotel voucher',     icon: BedDouble,   color: '#f15a29' },
  { key: 'Attraction ticket', icon: Ticket,      color: '#ec4899' },
  { key: 'Transport',         icon: Bus,         color: '#f6b93b' },
  { key: 'Insurance',         icon: ShieldCheck, color: '#059669' },
  { key: 'ID',                icon: CreditCard,  color: '#64748b' },
  { key: 'Other',             icon: FileText,    color: '#64748b' },
]

export const docType = (k) => DOC_TYPES.find(t => t.key === k) || DOC_TYPES[DOC_TYPES.length - 1]
