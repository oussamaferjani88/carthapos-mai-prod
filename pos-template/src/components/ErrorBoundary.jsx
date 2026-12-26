import React from 'react';
import { AlertCircle, RefreshCw, Home } from 'lucide-react';
import { tr } from '@/lib/i18n';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      errorCount: 0
    };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    this.setState(prevState => ({
      error,
      errorInfo,
      errorCount: prevState.errorCount + 1
    }));

    // Log to console with full details
    console.error('═══════════════════════════════════════════════════════════');
    console.error('❌ ERROR BOUNDARY CAUGHT AN ERROR');
    console.error('═══════════════════════════════════════════════════════════');
    console.error('Error Message:', error?.message);
    console.error('Error Stack:', error?.stack);
    console.error('Component Stack:', errorInfo?.componentStack);
    console.error('Error Count:', this.state.errorCount + 1);
    console.error('═══════════════════════════════════════════════════════════');

    // Try to log to main process for file logging
    if (window.electronAPI?.invoke) {
      window.electronAPI.invoke('log-error', {
        message: error?.message,
        stack: error?.stack,
        componentStack: errorInfo?.componentStack,
        timestamp: new Date().toISOString()
      }).catch(err => console.error('Failed to log to main process:', err));
    }
  }

  handleReset = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null
    });
  };

  handleReload = () => {
    window.location.reload();
  };

  handleHome = () => {
    window.location.hash = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gradient-to-br from-destructive-soft to-warning-soft flex items-center justify-center p-4">
          <div className="bg-card rounded-lg shadow-2xl max-w-2xl w-full border-s-4 border-destructive p-6">
            {/* Header */}
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-destructive-soft rounded-lg">
                <AlertCircle className="w-6 h-6 text-destructive" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-destructive">{tr('Application Error')}</h1>
                <p className="text-sm text-muted-foreground">{tr('Something went wrong in the application')}</p>
              </div>
            </div>

            {/* Error Details */}
            <div className="bg-destructive-soft border border-destructive/30 rounded-lg p-4 mb-4 max-h-64 overflow-auto">
              <p className="font-mono text-sm text-destructive break-words whitespace-pre-wrap">
                {this.state.error?.message}
              </p>
            </div>

            {/* Stack Trace */}
            {this.state.errorInfo && (
              <details className="mb-4 cursor-pointer">
                <summary className="font-semibold text-foreground hover:text-foreground py-2">
                  {tr('📋 Technical Details (Click to expand)')}
                </summary>
                <div className="mt-2 bg-foreground text-background p-4 rounded text-xs overflow-auto max-h-48 font-mono">
                  <p className="text-destructive mb-2">{tr('Stack Trace:')}</p>
                  <p className="whitespace-pre-wrap">{this.state.error?.stack}</p>
                  <p className="text-primary-text mt-4 mb-2">{tr('Component Stack:')}</p>
                  <p className="whitespace-pre-wrap">{this.state.errorInfo.componentStack}</p>
                </div>
              </details>
            )}

            {/* Error Count */}
            <div className="bg-warning-soft border border-warning/30 rounded-lg p-3 mb-4">
              <p className="text-sm text-warning">
                <strong>{tr('Errors Caught:')}</strong> {this.state.errorCount}
                {this.state.errorCount > 3 && (
                  <span className="ms-2 text-destructive">{tr('⚠️ Multiple errors detected. Please check console.')}</span>
                )}
              </p>
            </div>

            {/* Debug Info */}
            <div className="bg-primary-soft border border-primary/30 rounded-lg p-3 mb-4">
              <p className="text-sm text-primary-text">
                💡 <strong>{tr('Debug Tip:')}</strong>{' '}{tr('Press')}{' '}<code className="bg-primary-soft px-2 py-1 rounded">Ctrl+Shift+I</code>{' '}{tr('to open DevTools and check the Console for detailed logs.')}
              </p>
            </div>

            {/* Actions */}
            <div className="flex gap-3 flex-wrap">
              <button
                onClick={this.handleReset}
                className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition"
              >
                <RefreshCw className="w-4 h-4" />
                {tr('Try Again')}
              </button>
              <button
                onClick={this.handleHome}
                className="flex items-center gap-2 px-4 py-2 bg-success text-success-foreground rounded-lg hover:bg-success/90 transition"
              >
                <Home className="w-4 h-4" />
                {tr('Go Home')}
              </button>
              <button
                onClick={this.handleReload}
                className="flex items-center gap-2 px-4 py-2 bg-muted-foreground text-white rounded-lg hover:bg-foreground transition"
              >
                <RefreshCw className="w-4 h-4" />
                {tr('Reload App')}
              </button>
            </div>

            {/* Footer */}
            <p className="text-xs text-muted-foreground mt-4 text-center">
              {tr('If the problem persists, please check the console logs (Ctrl+Shift+I) and report the error.')}
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
