import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Eye, Layers } from 'lucide-react'
import { ficheService } from '../../services/api'
import { useNotifications } from '../../hooks/useNotifications'
import { countryNameOf } from '../../utils/afrique'
import './AdminFiches.css'

// Actions groupées de la base de connaissances : tout valider / tout publier, ou pays par pays.
// Chaque action passe par une simulation (nombre exact de fiches concernées) puis une confirmation.
// Les contenus sensibles ne sont jamais publiés en lot ; leur validation groupée est une option.

type Cible = 'valide_expert' | 'publie'
type ParPays = Record<string, Record<string, number>>

interface Demande {
  cible: Cible
  pays?: string
  concernees: number
  sensiblesExclues: number
}

const LIBELLE: Record<Cible, { verbe: string; passe: string; depuis: string }> = {
  valide_expert: { verbe: 'Valider', passe: 'validée(s)', depuis: '« en revue » à « validée » (reste privée)' },
  publie: { verbe: 'Publier', passe: 'publiée(s)', depuis: '« en revue » ou « validée » à « publiée » (visible sur le site)' },
}

export const FichesGroupees = ({ parPays, onFait, ouvert = false }: { parPays: ParPays; onFait: () => void; ouvert?: boolean }) => {
  const { success, error } = useNotifications()
  const [inclureSensibles, setInclureSensibles] = useState(false)
  const [demande, setDemande] = useState<Demande | null>(null)
  const [note, setNote] = useState('')
  const [enCours, setEnCours] = useState(false)
  const dialogRef = useRef<HTMLDivElement | null>(null)

  const lignes = useMemo(
    () =>
      Object.entries(parPays)
        .map(([code, n]) => ({ code, nom: countryNameOf(code) || code, enRevue: n.en_revue || 0, validees: n.valide_expert || 0, publiees: n.publie || 0 }))
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
    [parPays],
  )
  const totaux = lignes.reduce((t, l) => ({ enRevue: t.enRevue + l.enRevue, validees: t.validees + l.validees, publiees: t.publiees + l.publiees }), { enRevue: 0, validees: 0, publiees: 0 })

  useEffect(() => {
    if (!demande) return
    dialogRef.current?.focus()
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !enCours && setDemande(null)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [demande, enCours])

  const preparer = async (cible: Cible, pays?: string) => {
    setEnCours(true)
    try {
      const { data } = await ficheService.decisionGroupee({ cible, pays, inclureSensibles, simulation: true })
      setNote('')
      setDemande({ cible, pays, concernees: data.concernees, sensiblesExclues: data.sensiblesExclues })
    } catch {
      error('Impossible de préparer l’action groupée.')
    } finally {
      setEnCours(false)
    }
  }

  const confirmer = async () => {
    if (!demande) return
    setEnCours(true)
    try {
      const { data } = await ficheService.decisionGroupee({ cible: demande.cible, pays: demande.pays, inclureSensibles, note: note.trim() || undefined })
      const ou = demande.pays ? ` (${countryNameOf(demande.pays) || demande.pays})` : ''
      success(`${data.modifiees} fiche(s) ${LIBELLE[demande.cible].passe}${ou}.${data.sensiblesExclues ? ` ${data.sensiblesExclues} fiche(s) sensible(s) laissée(s) de côté.` : ''}`)
      setDemande(null)
      onFait()
    } catch {
      error('Action groupée non enregistrée.')
    } finally {
      setEnCours(false)
    }
  }

  return (
    <details className="maf-groupe" open={ouvert}>
      <summary>
        <Layers size={18} aria-hidden="true" /> Actions groupées : tout valider ou publier, ou pays par pays
      </summary>
      <div className="maf-groupe-corps">
        <p className="maf-groupe-aide">
          Valider garde les fiches privées ; publier les rend visibles sur le site. Un écran de confirmation indique toujours le nombre exact de fiches concernées. Les fiches sensibles ne sont jamais publiées en lot : elles se publient une par une, avec une note.
        </p>
        <label className="maf-case maf-case--plate">
          <input type="checkbox" checked={inclureSensibles} onChange={(event) => setInclureSensibles(event.target.checked)} /> Inclure les fiches sensibles dans la validation groupée
        </label>
        <div className="maf-groupe-table" role="region" aria-label="Fiches par pays" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Pays</th>
                <th scope="col">En revue</th>
                <th scope="col">Validées</th>
                <th scope="col">Publiées</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              <tr className="maf-groupe-total">
                <th scope="row">Tous les pays</th>
                <td>{totaux.enRevue}</td>
                <td>{totaux.validees}</td>
                <td>{totaux.publiees}</td>
                <td className="maf-groupe-actions">
                  <button type="button" className="btn btn-outline btn-small" disabled={enCours || !totaux.enRevue} onClick={() => preparer('valide_expert')}>
                    <CheckCircle2 size={15} aria-hidden="true" /> Tout valider
                  </button>
                  <button type="button" className="btn btn-primary btn-small" disabled={enCours || !(totaux.enRevue + totaux.validees)} onClick={() => preparer('publie')}>
                    <Eye size={15} aria-hidden="true" /> Tout publier
                  </button>
                </td>
              </tr>
              {lignes.map((l) => (
                <tr key={l.code}>
                  <th scope="row">{l.nom}</th>
                  <td>{l.enRevue}</td>
                  <td>{l.validees}</td>
                  <td>{l.publiees}</td>
                  <td className="maf-groupe-actions">
                    <button type="button" className="btn btn-outline btn-small" disabled={enCours || !l.enRevue} onClick={() => preparer('valide_expert', l.code)} aria-label={`Valider les fiches : ${l.nom}`}>
                      Valider
                    </button>
                    <button type="button" className="btn btn-ghost btn-small" disabled={enCours || !(l.enRevue + l.validees)} onClick={() => preparer('publie', l.code)} aria-label={`Publier les fiches : ${l.nom}`}>
                      Publier
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {demande && (
        <div className="maf-voile" onClick={() => !enCours && setDemande(null)}>
          <div ref={dialogRef} tabIndex={-1} className="maf-fiche maf-confirmer" role="alertdialog" aria-modal="true" aria-labelledby="maf-confirmer-titre" onClick={(event) => event.stopPropagation()}>
            <h3 id="maf-confirmer-titre">
              {LIBELLE[demande.cible].verbe} {demande.concernees} fiche(s){demande.pays ? ` : ${countryNameOf(demande.pays) || demande.pays}` : ' : tous les pays'}
            </h3>
            {demande.concernees > 0 ? (
              <p>Elles passeront de {LIBELLE[demande.cible].depuis}.</p>
            ) : (
              <p>Aucune fiche ne correspond à cette action.</p>
            )}
            {demande.sensiblesExclues > 0 && (
              <p className="maf-alerte">
                {demande.sensiblesExclues} fiche(s) sensible(s) laissée(s) de côté{demande.cible === 'publie' ? ' : à publier une par une, avec une note.' : ' (cochez « Inclure les fiches sensibles » pour les valider aussi).'}
              </p>
            )}
            {demande.cible === 'publie' && demande.concernees > 0 && <p className="maf-groupe-aide">Elles apparaîtront sur les fiches pays, dans Repères et dans la recherche.</p>}
            <label className="maf-note">
              Note (gardée dans l’historique de chaque fiche)
              <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} placeholder="Ex. : relu par le comité éditorial le 6 décembre." />
            </label>
            <div className="maf-actions">
              <button type="button" className={demande.cible === 'publie' ? 'btn btn-primary' : 'btn btn-outline'} disabled={enCours || !demande.concernees} onClick={confirmer}>
                {enCours ? 'En cours…' : `${LIBELLE[demande.cible].verbe} ${demande.concernees} fiche(s)`}
              </button>
              <button type="button" className="btn btn-ghost" disabled={enCours} onClick={() => setDemande(null)}>
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </details>
  )
}

// Version autonome pour la page Paramètres : charge elle-même les compteurs par pays
export const FichesGroupeesParametres = () => {
  const [parPays, setParPays] = useState<ParPays | null>(null)
  const [echec, setEchec] = useState(false)
  const charger = () =>
    ficheService
      .getStats()
      .then(({ data }) => {
        setParPays(data.pays)
        setEchec(false)
      })
      .catch(() => setEchec(true))
  useEffect(() => {
    charger()
  }, [])
  if (echec) return <p className="maf-groupe-aide">Compteurs indisponibles pour le moment. Réessayez plus tard ou passez par la section Base de connaissances.</p>
  if (!parPays) return <p className="maf-groupe-aide" role="status">Chargement des fiches…</p>
  if (!Object.keys(parPays).length) return <p className="maf-groupe-aide">Aucune fiche importée pour l’instant.</p>
  return <FichesGroupees parPays={parPays} onFait={charger} ouvert />
}
