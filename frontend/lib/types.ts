export interface User {
  id: string
  email: string
  full_name: string
  role: string
  plan: string
  firm_id?: string
}

export interface SearchResult {
  id: string
  url: string
  court_code: string
  title: string
  citation: string
  date: string
  summary?: string
  similarity: number
}

export interface ChatSource {
  title: string
  court_code: string
  date: string
  url: string
  citation: string
  similarity: number
}

export interface ChatResponse {
  answer: string
  sources: ChatSource[]
  session_id: string
  count: number
}

export interface Matter {
  id: string
  user_id: string
  client_id: string | null
  client_name: string | null
  title: string
  description: string | null
  case_number: string | null
  court: string | null
  court_station: string | null
  matter_type: string | null
  status: string
  priority: string | null
  filing_date: string | null
  next_hearing: string | null
  opposing_party: string | null
  opposing_counsel: string | null
  estimated_value: string | null
  retainer_amount: string | null
  is_legal_aid: boolean
  created_at: string
}

export interface Client {
  id: string
  user_id: string
  full_name: string
  email: string | null
  phone: string | null
  id_number: string | null
  address: string | null
  county: string | null
  client_type: string | null
  company_name: string | null
  kra_pin: string | null
  notes: string | null
  is_active: boolean
  portal_access: boolean
  created_at: string
  matter_count: number
  unpaid_amount: string
}

export interface Invoice {
  id: string
  invoice_number: string
  client_id: string
  client_name: string | null
  matter_id: string | null
  matter_title: string | null
  subtotal: string
  tax_amount: string
  total_amount: string
  amount_paid: string
  currency: string
  status: string
  due_date: string | null
  notes: string | null
  created_at: string
}

export interface MatterParty {
  id: string
  matter_id: string
  full_name: string
  role: string
  id_number: string | null
  phone: string | null
  email: string | null
  created_at: string
}

export interface CalendarEvent {
  id: string
  user_id: string
  matter_id: string | null
  matter_title: string | null
  title: string
  description: string | null
  event_date: string
  end_date: string | null
  event_type: string | null
  court: string | null
  court_station: string | null
  reminder_7day: boolean
  reminder_1day: boolean
  reminder_morning: boolean
  created_at: string
}

export interface DashboardStats {
  active_matters: number
  total_clients: number
  unpaid_invoices: string
  upcoming_deadlines: number
}