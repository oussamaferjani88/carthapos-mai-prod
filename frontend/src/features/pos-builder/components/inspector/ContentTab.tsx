import { useTranslation } from 'react-i18next';

import type { WidgetInstance } from '../../contract/layoutDocument';
import { defaultPropsFor } from '../../widgets/registry';
import { POS_BUILDER_NAMESPACE } from '../../i18n/register';
import { useBuilderState } from '../../store/builderContext';
import { useActivePage } from '../../store/selectors';
import { KPI_METRICS, metricLabelKey, type KpiMetric } from '../../widgets/dashboardLive';
import { offeredProps, offeredSpec } from './cardOptions';
import { PropField } from './PropField';

/**
 * What a card shows, as controls generated from its registry entry.
 *
 * `main` are the everyday choices, `more` the finer ones behind « Plus de réglages ». A prop
 * that does nothing in the style the card wears is not offered at all. Values come from the
 * instance, falling back to the registry's defaults when it predates a prop.
 */
export interface ContentTabProps {
  readonly instance: WidgetInstance;
  readonly part?: 'main' | 'more';
  readonly onCommitProp: (name: string, value: unknown, gestureId?: string) => void;
}

export function ContentTab({ instance, part = 'main', onCommitProp }: ContentTabProps) {
  const { t } = useTranslation(POS_BUILDER_NAMESPACE);
  const { pageId } = useActivePage();
  const { enabledModules } = useBuilderState().ui;
  const props = offeredProps(instance, part, enabledModules);
  if (props.length === 0) return null;
  const defaults = defaultPropsFor(instance.type);
  const metric = instance.type === 'kpi-tile' ? instance.props.metric : undefined;
  // A figure with no name of its own is called after what it counts.
  const autoLabel = KPI_METRICS.includes(metric as KpiMetric) ? t(metricLabelKey(metric as KpiMetric)) : undefined;
  return (
    <div className="pbe-simple" data-testid={`inspector-content-${part}`}>
      {props.map(([name, spec]) => (
        <PropField
          key={name}
          name={name}
          type={instance.type}
          spec={offeredSpec(instance, name, spec, { pageId, enabledModules })}
          placeholder={name === 'label' ? autoLabel : undefined}
          value={name in instance.props ? instance.props[name] : defaults[name]}
          onCommit={onCommitProp}
        />
      ))}
    </div>
  );
}
