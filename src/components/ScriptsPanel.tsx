import { useState, type FormEvent } from 'react';
import { Code2, Plus, X } from 'lucide-react';
import {
  SCRIPT_TEMPLATE,
  newScriptId,
  validateScriptCode,
  type UserScript,
} from '../lib/scripts';

export type ScriptsPanelProps = {
  scripts: UserScript[];
  onChange: (scripts: UserScript[]) => void;
  onClose: () => void;
};

type Draft = {
  id: string | null;
  name: string;
  overlay: boolean;
  code: string;
};

function draftFor(script: UserScript | null): Draft {
  if (!script) {
    return { id: null, name: '', overlay: false, code: SCRIPT_TEMPLATE };
  }
  return { id: script.id, name: script.name, overlay: script.overlay, code: script.code };
}

export function ScriptsPanel({ scripts, onChange, onClose }: ScriptsPanelProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');

  const startNew = () => {
    setError('');
    setDraft(draftFor(null));
  };

  const edit = (script: UserScript) => {
    setError('');
    setDraft(draftFor(script));
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      setError('Give the script a name');
      return;
    }
    const syntax = validateScriptCode(draft.code);
    if (syntax) {
      setError(syntax);
      return;
    }
    const entry: UserScript = {
      id: draft.id ?? newScriptId(),
      name,
      overlay: draft.overlay,
      code: draft.code,
    };
    const exists = scripts.some((script) => script.id === entry.id);
    onChange(exists ? scripts.map((script) => (script.id === entry.id ? entry : script)) : [...scripts, entry]);
    setDraft({ ...draft, id: entry.id, name });
    setError('');
  };

  const remove = () => {
    if (!draft?.id) return;
    onChange(scripts.filter((script) => script.id !== draft.id));
    setDraft(null);
    setError('');
  };

  return (
    <aside className="chart-panel" aria-label="Scripts">
      <header className="chart-panel-head">
        <span className="chart-panel-title">
          <Code2 size={15} />
          Scripts
        </span>
        <span className="chart-panel-actions">
          <button type="button" aria-label="New script" onClick={startNew}>
            <Plus size={16} />
          </button>
          <button type="button" aria-label="Close scripts" onClick={onClose}>
            <X size={16} />
          </button>
        </span>
      </header>

      <div className="script-list">
        {scripts.length ? (
          scripts.map((script) => (
            <button
              key={script.id}
              type="button"
              className={`script-item ${draft?.id === script.id ? 'is-active' : ''}`}
              onClick={() => edit(script)}
            >
              <Code2 size={13} />
              <span>{script.name}</span>
              {script.overlay ? <em>overlay</em> : null}
            </button>
          ))
        ) : (
          <p className="chart-panel-empty">No scripts yet. Create one with +.</p>
        )}
      </div>

      {draft ? (
        <form className="script-editor" onSubmit={save}>
          <input
            className="script-name"
            value={draft.name}
            placeholder="Script name"
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <label className="script-overlay">
            <input
              type="checkbox"
              checked={draft.overlay}
              onChange={(event) => setDraft({ ...draft, overlay: event.target.checked })}
            />
            Overlay on price pane
          </label>
          <textarea
            className="script-code"
            spellCheck={false}
            value={draft.code}
            onChange={(event) => setDraft({ ...draft, code: event.target.value })}
          />
          {error ? <p className="chart-panel-error">{error}</p> : null}
          <div className="script-editor-actions">
            <button type="submit" className="button button-dark button-small">
              Save
            </button>
            {draft.id ? (
              <button type="button" className="script-delete" onClick={remove}>
                Delete
              </button>
            ) : null}
            <button type="button" className="script-cancel" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
          <p className="script-hint">
            ctx: open/high/low/close/volume, series, plot, hline, fill, indicator, na, year. Saved
            scripts appear in the chart's Indicators dialog.
          </p>
        </form>
      ) : null}
    </aside>
  );
}
