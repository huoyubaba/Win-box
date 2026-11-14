// src/renderer/components/molecules/CascadeBarView.tsx
// 级联分类分子组件
import { useId } from 'react';
import { SelectionButton } from '../ui/SelectionButton';

export interface CascadeOption {
  id: string;
  label: string;
}

export interface CascadeLevel {
  key: string;
  label: string;
  value: string | null;
  options: CascadeOption[];
  allLabel?: string;
  pendingLabel?: string;
}

export interface CascadeBarViewProps {
  levels: CascadeLevel[];
  onPick: (levelKey: string, id: string) => void;
  cardStyle?: boolean;
  style?: React.CSSProperties;
}

export function CascadeBarView({
  levels,
  onPick,
  cardStyle = false,
  style,
}: CascadeBarViewProps) {
  const groupId = useId();
  return (
    <div className={cardStyle ? 'db-filters cascade' : 'cascade'} style={style}>
      {levels.map((lv, index) => {
        const opts: CascadeOption[] =
          lv.allLabel !== undefined ? [{ id: '', label: lv.allLabel }, ...lv.options] : lv.options;
        const chosen = lv.value !== null && lv.value !== undefined;
        const labelId = `${groupId}-level-${index}`;
        return (
          <fieldset
            key={lv.key}
            className={cardStyle ? 'db-filter-row cascade-level ui-a11y-fieldset' : 'cascade-row cascade-level ui-a11y-fieldset'}
            aria-labelledby={labelId}
          >
            <legend id={labelId} className={cardStyle ? 'db-filter-label cascade-label' : 'cascade-label'}>
              {lv.label}
            </legend>
            <div className="cascade-chips" role="radiogroup" aria-labelledby={labelId}>
              {opts.length === 0 && lv.pendingLabel ? (
                <span className="cascade-pending">{lv.pendingLabel}</span>
              ) : (
                opts.map((opt) => {
                  const selected = chosen && lv.value === opt.id;
                  return (
                    <SelectionButton
                      key={opt.id}
                      type="button"
                      selected={selected}
                      className="cascade-chip"
                      onClick={() => onPick(lv.key, opt.id)}
                    >
                      {opt.label}
                    </SelectionButton>
                  );
                })
              )}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

export default CascadeBarView;
