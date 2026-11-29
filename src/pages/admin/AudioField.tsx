import { useState } from 'react'
import { Mic, Trash2 } from 'lucide-react'
import { uploadService } from '../../services/api'
import { useNotifications } from '../../hooks/useNotifications'

// Enregistrement audio d'un contenu (proverbe dit dans sa langue, ambiance d'une ville).
// Le crédit (qui parle ou qui a enregistré, avec son accord) est demandé avant publication.

export interface AudioValue {
  url?: string
  credit?: string
  language?: string
}

interface AudioFieldProps {
  label: string
  hint: string
  value: AudioValue
  onChange: (value: AudioValue) => void
  withLanguage?: boolean
}

export const AudioField = ({ label, hint, value, onChange, withLanguage = false }: AudioFieldProps) => {
  const { showError } = useNotifications()
  const [uploading, setUploading] = useState(false)

  const upload = async (file?: File) => {
    if (!file) return
    setUploading(true)
    try {
      const response = await uploadService.uploadAudio(file)
      if (!response.data?.url) throw new Error('url')
      onChange({ ...value, url: response.data.url })
    } catch {
      showError('L’envoi du son a échoué (mp3, m4a, ogg ou wav, 15 Mo au plus).')
    } finally {
      setUploading(false)
    }
  }

  return (
    <fieldset className="mba-prov">
      <legend>{label}</legend>
      <p className="mba-prov-hint">{hint}</p>
      {value.url ? (
        <div className="mba-audio">
          <audio controls preload="none" src={value.url} />
          <button type="button" className="mba-prov-remove" aria-label="Retirer le son" onClick={() => onChange({})}>
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <label className="mba-prov-add">
          <Mic size={16} aria-hidden="true" /> {uploading ? 'Envoi…' : 'Ajouter un enregistrement'}
          <input
            type="file"
            accept="audio/*"
            hidden
            disabled={uploading}
            onChange={(event) => {
              upload(event.target.files?.[0])
              event.target.value = ''
            }}
          />
        </label>
      )}
      {value.url && (
        <div className="mba-audio-fields">
          <input aria-label="Crédit" placeholder="Crédit : voix ou enregistrement, avec accord *" value={value.credit ?? ''} onChange={(e) => onChange({ ...value, credit: e.target.value })} />
          {withLanguage && (
            <input aria-label="Langue parlée" placeholder="Langue parlée" value={value.language ?? ''} onChange={(e) => onChange({ ...value, language: e.target.value })} />
          )}
        </div>
      )}
    </fieldset>
  )
}
