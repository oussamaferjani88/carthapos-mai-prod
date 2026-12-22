import React from 'react';

/** One broken page shows this card, never a blank admin. `resetKey` (the route) clears it. */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
  }

  componentDidUpdate(previous) {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
        <h2 className="mb-2 font-medium text-destructive">Cette page ne s'est pas affichée</h2>
        <details className="text-sm text-muted-foreground">
          <summary>Détails de l'erreur</summary>
          <pre className="mt-2 whitespace-pre-wrap">{this.state.error?.toString()}</pre>
        </details>
        <button
          onClick={() => this.setState({ hasError: false, error: null })}
          className="mt-3 rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
        >
          Réessayer
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
