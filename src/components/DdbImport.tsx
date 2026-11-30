import { useMemo, useRef, useState } from 'react';
import { dispatch, useGame } from '../state/store';
import * as E from '../state/engine';
import { ddbJsonUrl, parseDdbImport, type DdbImportPreview } from '../rules/ddb';
import { fmtPurse } from '../rules/coins';
import { Card, Text, Toggle, Rule } from './common';

export function DdbImportCard() {
  const s = useGame();
  const [link, setLink] = useState('');
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<DdbImportPreview | null>(null);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const url = ddbJsonUrl(link);
  const synced = s.characters.filter((c) => c.ddbId);

  const read = (raw: string) => {
    setError('');
    try {
      setPreview(parseDdbImport(JSON.parse(raw)));
    } catch (e) {
      setPreview(null);
      setError((e as Error).message.startsWith('This') ? (e as Error).message : `Couldn't read that: ${(e as Error).message}`);
    }
  };

  return (
    <Card title="Import from D&D Beyond">
      <p className="small">
        Send campaign sheets directly from Encounter Butler with <b>Send to Life Manager</b>. You can also paste an export or upload a downloaded JSON file.{' '}
        <a href="https://github.com/corrida-repos/owlbear-rodeo-butler/blob/main/docs/USAGE.md#sync-a-dd-beyond-party" target="_blank" rel="noreferrer">Bookmark setup</a>
      </p>
      <details>
        <summary>Import a single public sheet</summary>
        <ol className="small steps">
          <li>On D&amp;D Beyond, set the character&apos;s privacy to <b>Public</b> (Character Settings → Privacy).</li>
          <li>
            Paste the character sheet link or ID here, then open the data link it gives you:
            <div className="btn-row tight">
              <Text value={link} onChange={setLink} placeholder="https://www.dndbeyond.com/characters/12345678" />
              {url && (
                <a className="button-link" href={url} target="_blank" rel="noreferrer">
                  Open character data
                </a>
              )}
            </div>
          </li>
          <li>Select everything on that page (Ctrl+A or Cmd+A), copy it, and paste it below, or save the page and upload the file.</li>
        </ol>
      </details>
      <textarea
        rows={3}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setPreview(null);
          setError('');
        }}
        aria-label="D&D Beyond character or campaign JSON"
        placeholder="Paste character or campaign JSON"
      />
      <div className="btn-row tight">
        <button className="small" disabled={!text.trim()} onClick={() => read(text)}>
          Read pasted data
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json,text/plain"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) {
              setText('');
              read(await f.text());
            }
            if (fileRef.current) fileRef.current.value = '';
          }}
        />
      </div>
      {error && <p className="small bad-text">{error}</p>}
      {preview && <DdbReview preview={preview} onApplied={() => {
        setPreview(null);
        setText('');
      }} />}
      {synced.length > 0 && (
        <p className="small muted">
          Synced: {synced.map((c) => `${c.name} (${c.ddbSyncedAt ?? 'earlier'})`).join(', ')}. Import again any time to update them; food, water, item knowledge and history stay as they are.
        </p>
      )}
      <Rule>
        Sync brings sheet data into this browser. Review the selected fields before applying an update, since imported HP, coins, and resources can replace values you tracked here.
      </Rule>
    </Card>
  );
}

const DDB_PARTS = {
  stats: 'Stats, HP and senses',
  inventory: 'Inventory, containers, coins and magic items',
  spells: 'Spells',
  resources: 'Spell slots and limited uses',
  conditions: 'Exhaustion and death saves',
} satisfies Record<keyof E.DdbParts, string>;
const DDB_GROUPS = Object.keys(DDB_PARTS) as (keyof E.DdbParts)[];

export function IncomingDdbReview({ preview, onDismiss }: { preview: DdbImportPreview; onDismiss: () => void }) {
  const [applied, setApplied] = useState(false);
  return (
    <Card title="D&D Beyond campaign refresh">
      {applied ? (
        <div className="btn-row">
          <span role="status">Campaign sheets refreshed.</span>
          <button className="small" onClick={onDismiss}>Done</button>
        </div>
      ) : <DdbReview preview={preview} onApplied={() => setApplied(true)} onDismiss={onDismiss} />}
    </Card>
  );
}

function DdbReview({ preview, onApplied, onDismiss }: { preview: DdbImportPreview; onApplied: () => void; onDismiss?: () => void }) {
  const s = useGame();
  const [parts, setParts] = useState<E.DdbParts>({ stats: true, inventory: true, spells: true, resources: true, conditions: false });
  const campaign = preview.campaign !== undefined;
  const first = preview.characters[0];
  const comparison = useMemo(() => campaign ? E.previewDdbParty(s, preview.characters, parts, preview) : undefined, [s, preview, parts, campaign]);
  const changes = comparison?.rows.filter((row) => row.isNew || row.changes.length);
  const displayed = changes ? changes.map((row) => row.sheet) : preview.characters;

  return (
    <div className="calc small">
      {campaign && <h3>{preview.campaign || 'Campaign export'} · {preview.characters.length} sheets</h3>}
      {preview.fetchedAt !== undefined && <p>Fetched {new Date(preview.fetchedAt).toLocaleString()}</p>}
      {comparison?.stale ? (
        <p className="bad-text" role="alert">A newer export for this campaign was already applied. Refresh the campaign in Butler.</p>
      ) : (
        <>
          {changes && (
            <p role="status">
              {changes.length ? `${changes.length} to refresh · ${preview.characters.length - changes.length} unchanged` : 'Selected fields already match D&D Beyond.'}
            </p>
          )}
          <ul className="plain">
            {displayed.map((sheet, index) => {
              const row = changes?.[index];
              return (
                <li key={sheet.ddbId}>
                  <b>{sheet.name}</b> · {sheet.className} {sheet.level} · {sheet.size} · {sheet.hp}/{sheet.maxHp} HP · {fmtPurse(sheet.purse)} ·{' '}
                  {sheet.inventory.length} inventory lines, {sheet.items.length} magic items, {sheet.spells.length} spells, {sheet.resources.length} resources
                  {row && <div>{row.isNew ? 'New character' : row.changes.map((group) => group === 'name' ? 'Name' : DDB_PARTS[group]).join(' · ')}</div>}
                  {sheet.warnings.map((warning) => <div key={warning} className="warn-text">{warning}</div>)}
                </li>
              );
            })}
          </ul>
          {campaign && <p>D&amp;D Beyond values replace selected fields. Shared party inventory stays in D&amp;D Beyond.</p>}
          <div className="chips">
            {DDB_GROUPS.map((group) => (
              <Toggle key={group} checked={parts[group]} onChange={(value) => setParts((current) => ({ ...current, [group]: value }))} label={DDB_PARTS[group]} />
            ))}
          </div>
        </>
      )}
      <div className="btn-row">
        <button
          className="primary"
          disabled={comparison?.stale || changes?.length === 0}
          onClick={() => {
            dispatch((st, cx) => campaign
              ? E.importDdbParty(st, cx, preview.characters, parts, preview)
              : E.importDdb(st, cx, first, parts), campaign ? 'the D&D Beyond campaign refresh' : undefined);
            onApplied();
          }}
        >
          {campaign ? 'Apply refresh' : `${E.ddbImportTarget(s, first) ? 'Sync' : 'Add'} ${first.name}`}
        </button>
        {onDismiss && <button className="ghost" onClick={onDismiss}>Dismiss</button>}
      </div>
    </div>
  );
}
