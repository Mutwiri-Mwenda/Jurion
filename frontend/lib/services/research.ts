import api from '../api'
import type { SearchResult, ChatResponse } from '../types'

export const researchService = {
  search: (query: string, opts?: { courts?: string[]; date_from?: string; date_to?: string; limit?: number }) =>
    api.post('/research/search', {
      query,
      limit: opts?.limit ?? 10,
      courts: opts?.courts ?? [],
      date_from: opts?.date_from ?? '',
      date_to: opts?.date_to ?? '',
    }).then(r => r.data as { results: SearchResult[]; count: number; query: string }),

  chat: (query: string, session_id?: string, matter_id?: string) =>
    api.post('/research/chat', { query, session_id: session_id ?? '', matter_id: matter_id ?? '' })
      .then(r => r.data as ChatResponse),

  getJudgment: (id: string) =>
    api.get(`/research/judgments/${id}`).then(r => r.data),
}