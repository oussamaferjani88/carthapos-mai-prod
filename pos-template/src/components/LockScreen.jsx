import { useState } from 'react'
import { Lock } from 'lucide-react'
import AuthKeyboard from './AuthKeyboard'
import AuthScene from './AuthScene'
import { tr } from '@/lib/i18n';

const INITIALS_COLORS = [
  'bg-primary/15 text-primary',
  'bg-primary/15 text-primary-text',
  'bg-success/15 text-success',
  'bg-warning/15 text-warning',
  'bg-purple-500/15 text-purple-600 dark:text-purple-300',
]

function getInitials(name) {
  if (!name) return '?'
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
}

function getInitialsColor(name) {
  if (!name) return INITIALS_COLORS[0]
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return INITIALS_COLORS[Math.abs(hash) % INITIALS_COLORS.length]
}

export default function LockScreen({ user, onUnlock, onLogout, config }) {
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handlePasswordSubmit = async (password) => {
    setError('')
    setLoading(true)
    try {
      const result = await window.electronAPI.authenticateUser(user.username, password)
      if (result && result.id) {
        onUnlock(result)
      } else {
        setError(tr('Mot de passe incorrect'))
      }
    } catch (err) {
      setError(String(err?.message || tr('Mot de passe incorrect')).replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthScene config={config} className="fixed inset-0 z-50 animate-in fade-in duration-300">
      <div className="w-full max-w-md text-center">
        {user.avatar_url ? (
          <img src={user.avatar_url} alt="" className="mx-auto mb-4 h-20 w-20 rounded-full object-cover" />
        ) : (
          <div className={`auth-face mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full text-2xl font-bold ${getInitialsColor(user.full_name)}`}>
            {getInitials(user.full_name)}
          </div>
        )}
        <p className="text-2xl font-bold tracking-tight text-foreground">{user.full_name || user.username}</p>
        <p className="mb-6 mt-1 flex items-center justify-center gap-1.5 text-sm text-muted-foreground"><Lock size={14} />{tr('POS verrouillé')}</p>
        <AuthKeyboard onSubmit={handlePasswordSubmit} onBack={onLogout} error={error} loading={loading} />
      </div>
    </AuthScene>
  )
}
