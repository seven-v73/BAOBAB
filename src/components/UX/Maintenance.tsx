import { Link } from 'react-router-dom'
import { Wrench } from 'lucide-react'
import './Maintenance.css'

// Mode maintenance (Admin > Paramètres) : les visiteurs voient ce message, les administrateurs
// gardent le site avec un bandeau de rappel. Connexion et admin restent accessibles.
// C'est un affichage : l'API continue de répondre.

export const MaintenancePage = ({ message, platformName }: { message: string; platformName: string }) => (
  <main className="mmt" role="main">
    <div className="mmt-card">
      <img src="/Logo/Fichier%203.svg" alt={platformName} width="144" height="48" />
      <span className="mmt-icon" aria-hidden="true">
        <Wrench size={26} strokeWidth={1.8} />
      </span>
      <h1>Le site fait une courte pause</h1>
      <p>{message}</p>
      <Link to="/login" className="mmt-login">
        Accès équipe
      </Link>
    </div>
  </main>
)

export const MaintenanceBanner = () => (
  <div className="mmt-banner" role="status">
    <Wrench size={16} aria-hidden="true" /> Mode maintenance actif : les visiteurs voient la page de maintenance.{' '}
    <Link to="/admin?section=settings">Désactiver</Link>
  </div>
)
