import { Component } from 'react'
import type { ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      // Couleurs de la charte (DESIGN.md) en dur : cet écran doit s'afficher même si les styles n'ont pas chargé
      return (
        <div
          role="alert"
          style={{
            display: 'flex',
            minHeight: '100vh',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '1rem',
            padding: '2rem',
            background: '#f7f6f2',
            color: '#174123',
            fontFamily: "'Hanken Grotesk', system-ui, sans-serif",
            textAlign: 'center',
          }}
        >
          <h1 style={{ margin: 0, fontFamily: "'Hepta Slab', Georgia, serif", fontSize: '2rem' }}>La page n’a pas pu s’afficher.</h1>
          <p style={{ margin: 0, maxWidth: '32rem', lineHeight: 1.6 }}>Un incident est survenu de notre côté. Rechargez la page ; si le problème revient, repartez de l’accueil.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ minHeight: 48, padding: '0 1.5rem', border: 0, borderRadius: 999, background: '#174123', color: '#ffffff', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}
            >
              Recharger la page
            </button>
            <a href="/" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 48, padding: '0 1.5rem', borderRadius: 999, background: '#f2f6f0', color: '#174123', fontWeight: 600, textDecoration: 'none' }}>
              Revenir à l’accueil
            </a>
          </div>
          {/* Détails techniques : en développement seulement, jamais montrés au public */}
          {import.meta.env.DEV && this.state.error && (
            <pre style={{ maxWidth: '48rem', marginTop: '1.5rem', padding: '1rem', overflow: 'auto', borderRadius: 12, background: '#ffffff', textAlign: 'left', fontSize: '0.8125rem' }}>
              {this.state.error.toString()}
              {this.state.error.stack && `\n\n${this.state.error.stack}`}
            </pre>
          )}
        </div>
      )
    }

    return this.props.children
  }
}

