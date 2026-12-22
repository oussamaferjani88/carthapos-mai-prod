import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { POS_BUILDER_NAMESPACE } from '../i18n/register';

/**
 * Keeps one broken widget from taking down the canvas.
 *
 * A widget throw is a bug in that widget, not a reason to lose the layout the
 * user spent the session building, so the boundary renders an in-place,
 * translated placeholder occupying the same grid cell.
 *
 * The class boundary cannot call `useTranslation`, so the already-translated
 * fallback element is built by the functional wrapper and handed in as a prop.
 * That element was created while i18n was live, so it stays valid after the
 * throw.
 */

export interface WidgetErrorBoundaryProps {
  readonly widgetType: string;
  /** Changing this clears a caught error — pass the widget type. */
  readonly resetKey: string;
  readonly fallback: ReactNode;
  readonly children: ReactNode;
}

interface WidgetErrorBoundaryState {
  readonly error: Error | null;
}

class Boundary extends Component<WidgetErrorBoundaryProps, WidgetErrorBoundaryState> {
  override state: WidgetErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): WidgetErrorBoundaryState {
    return { error };
  }

  override componentDidUpdate(previous: WidgetErrorBoundaryProps): void {
    if (previous.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // The builder has no error reporter yet, so the console is the only sink.
    console.error(
      `[pos-builder] widget "${this.props.widgetType}" threw`,
      error,
      info.componentStack,
    );
  }

  override render(): ReactNode {
    return this.state.error ? this.props.fallback : this.props.children;
  }
}

export function WidgetErrorBoundary({
  widgetType,
  resetKey,
  children,
}: Omit<WidgetErrorBoundaryProps, 'fallback'>) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);

  return (
    <Boundary
      widgetType={widgetType}
      resetKey={resetKey}
      fallback={
        <div
          role="alert"
          data-testid="widget-error"
          className="flex h-full w-full flex-col items-center justify-center gap-1 overflow-hidden p-2 text-center"
          style={{
            background: 'var(--pb-surface)',
            color: 'var(--pb-text)',
            border: '1px dashed var(--pb-border)',
            borderRadius: 'var(--pb-radius)',
            fontSize: 'var(--pb-font-size)',
          }}
        >
          <AlertTriangle
            aria-hidden
            style={{ width: 16, height: 16, flexShrink: 0, color: 'var(--pb-accent)' }}
          />
          <span className="truncate font-medium" style={{ maxWidth: '100%' }}>
            {t('widgets.error.title', { widget: widgetType })}
          </span>
          <span className="truncate" style={{ maxWidth: '100%', color: 'var(--pb-muted)' }}>
            {t('widgets.error.hint')}
          </span>
        </div>
      }
    >
      {children}
    </Boundary>
  );
}