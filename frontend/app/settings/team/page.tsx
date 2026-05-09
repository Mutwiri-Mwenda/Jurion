'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Sidebar from '@/components/Sidebar'
import { useAuth } from '@/lib/auth'
import api from '@/lib/api'

interface TeamMember {
  id: string
  full_name: string
  email: string
  firm_role: string
  is_active: boolean
  joined_at: string
}

const ROLE_LABELS: Record<string, string> = {
  owner:             'Owner',
  senior_associate:  'Senior Associate',
  associate:         'Associate',
}

const ROLE_COLORS: Record<string, string> = {
  owner:            'text-[#c9a84c] bg-[#c9a84c]/10',
  senior_associate: 'text-blue-400 bg-blue-400/10',
  associate:        'text-white/50 bg-white/5',
}

export default function TeamPage() {
  const { user, can } = useAuth()
  const router = useRouter()

  const [members, setMembers]         = useState<TeamMember[]>([])
  const [loading, setLoading]         = useState(true)
  const [showInvite, setShowInvite]   = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole]   = useState('associate')
  const [inviteURL, setInviteURL]     = useState('')
  const [inviting, setInviting]       = useState(false)
  const [error, setError]             = useState('')

  useEffect(() => {
    if (user && !can('manage_team')) {
      router.replace('/dashboard')
      return
    }
    fetchMembers()
  }, [user])

  const fetchMembers = async () => {
    try {
      const res = await api.get('/team')
      setMembers(res.data.members)
    } catch {
      setError('Failed to load team members')
    } finally {
      setLoading(false)
    }
  }

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    setInviting(true)
    setError('')
    try {
      const res = await api.post('/team/invite', { email: inviteEmail, firm_role: inviteRole })
      setInviteURL(res.data.invite_url)
      setInviteEmail('')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      setError(e.response?.data?.error || 'Failed to send invite')
    } finally {
      setInviting(false)
    }
  }

  const handleRoleChange = async (memberID: string, newRole: string) => {
    try {
      await api.put(`/team/${memberID}/role`, { firm_role: newRole })
      setMembers(prev => prev.map(m => m.id === memberID ? { ...m, firm_role: newRole } : m))
    } catch {
      setError('Failed to update role')
    }
  }

  const handleRemove = async (memberID: string) => {
    if (!confirm('Remove this member from your firm?')) return
    try {
      await api.delete(`/team/${memberID}`)
      setMembers(prev => prev.filter(m => m.id !== memberID))
    } catch {
      setError('Failed to remove member')
    }
  }

  return (
    <div className="flex h-screen bg-[#0a0a0d] text-white">
      <Sidebar active="Team" />
      <main className="flex-1 overflow-y-auto p-8">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-2xl font-serif font-light text-white/90">Team</h1>
              <p className="text-sm text-white/30 mt-1">Manage your firm members and access levels</p>
            </div>
            <button
              onClick={() => { setShowInvite(true); setInviteURL('') }}
              className="px-4 py-2 bg-[#c9a84c]/15 border border-[#c9a84c]/30 text-[#c9a84c] text-sm rounded-lg hover:bg-[#c9a84c]/25 transition-all"
            >
              + Invite member
            </button>
          </div>

          {error && (
            <div className="mb-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Invite modal */}
          {showInvite && (
            <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
              <div className="bg-[#111115] border border-white/10 rounded-xl p-6 w-full max-w-md mx-4">
                <h2 className="text-lg font-serif font-light mb-4">Invite team member</h2>

                {inviteURL ? (
                  <div>
                    <p className="text-sm text-white/50 mb-3">Share this link with your colleague:</p>
                    <div className="flex items-center gap-2 p-3 bg-white/5 rounded-lg border border-white/10">
                      <span className="flex-1 text-xs text-white/70 break-all font-mono">{inviteURL}</span>
                      <button
                        onClick={() => { navigator.clipboard.writeText(inviteURL) }}
                        className="text-[10px] text-[#c9a84c] border border-[#c9a84c]/30 px-2 py-1 rounded hover:bg-[#c9a84c]/10 transition-all flex-shrink-0"
                      >
                        Copy
                      </button>
                    </div>
                    <p className="text-[11px] text-white/25 mt-2">Expires in 48 hours</p>
                    <div className="flex gap-2 mt-4">
                      <button
                        onClick={() => { setInviteURL(''); setInviteEmail('') }}
                        className="flex-1 py-2 text-sm border border-white/10 rounded-lg text-white/40 hover:text-white/70 transition-all"
                      >
                        Invite another
                      </button>
                      <button
                        onClick={() => setShowInvite(false)}
                        className="flex-1 py-2 text-sm bg-[#c9a84c]/15 border border-[#c9a84c]/30 text-[#c9a84c] rounded-lg hover:bg-[#c9a84c]/25 transition-all"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleInvite} className="space-y-4">
                    <div>
                      <label className="block text-xs text-white/40 mb-1">Email address</label>
                      <input
                        type="email"
                        value={inviteEmail}
                        onChange={e => setInviteEmail(e.target.value)}
                        required
                        placeholder="colleague@lawfirm.co.ke"
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/20 focus:outline-none focus:border-[#c9a84c]/40"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-white/40 mb-1">Role</label>
                      <select
                        value={inviteRole}
                        onChange={e => setInviteRole(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#c9a84c]/40"
                      >
                        <option value="senior_associate">Senior Associate</option>
                        <option value="associate">Associate</option>
                      </select>
                    </div>
                    {error && <p className="text-xs text-red-400">{error}</p>}
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowInvite(false)}
                        className="flex-1 py-2 text-sm border border-white/10 rounded-lg text-white/40 hover:text-white/70 transition-all"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={inviting}
                        className="flex-1 py-2 text-sm bg-[#c9a84c]/15 border border-[#c9a84c]/30 text-[#c9a84c] rounded-lg hover:bg-[#c9a84c]/25 transition-all disabled:opacity-50"
                      >
                        {inviting ? 'Sending…' : 'Generate invite link'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* Members list */}
          {loading ? (
            <div className="text-white/30 text-sm">Loading…</div>
          ) : (
            <div className="space-y-2">
              {members.map(member => (
                <div key={member.id}
                  className="flex items-center gap-4 px-4 py-3 bg-white/[0.02] border border-white/5 rounded-xl">
                  <div className="w-8 h-8 rounded-full bg-[#c9a84c]/10 text-[#c9a84c] flex items-center justify-center text-sm font-serif flex-shrink-0">
                    {member.full_name[0] || '?'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-white/80 truncate">
                      {member.full_name}
                      {!member.is_active && (
                        <span className="ml-2 text-[10px] text-white/25 border border-white/10 px-1.5 py-0.5 rounded">
                          Pending
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-white/30 truncate">{member.email}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    {member.firm_role === 'owner' ? (
                      <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS.owner}`}>
                        Owner
                      </span>
                    ) : (
                      <select
                        value={member.firm_role}
                        onChange={e => handleRoleChange(member.id, e.target.value)}
                        className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-white/60 focus:outline-none focus:border-[#c9a84c]/40"
                      >
                        <option value="senior_associate">Senior Associate</option>
                        <option value="associate">Associate</option>
                      </select>
                    )}
                    {member.id !== user?.id && member.firm_role !== 'owner' && (
                      <button
                        onClick={() => handleRemove(member.id)}
                        className="text-[11px] text-red-400/50 hover:text-red-400 transition-all px-2 py-1"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
