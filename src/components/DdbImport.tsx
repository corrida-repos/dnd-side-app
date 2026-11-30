import { useRef, useState } from 'react';
import { dispatch, useGame } from '../state/store';
import * as E from '../state/engine';
import { ddbJsonUrl, parseDdbImport } from '../rules/ddb';
import { fmtPurse } from '../rules/coins';
import { Card, Text, Toggle, Rule } from './common';

export function DdbImportCard() {
  const s = useGame();
  const [link, setLink] = useState('');
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof parseDdbImport> | null>(null);
  const [error, setError] = useState('');
  const [parts, setParts] = useState<E.DdbParts>({ stats: true, inventory: true, spells: true, resources: true, conditions: false });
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

  const campaign = preview?.campaign;
  const first = preview?.characters[0];

  return (
    <Card title="Import from D&D Beyond">
      <p className="small">
        DMing a campaign? On the campaign page, run the <b>Copy party for Encounter Butler</b> bookmark. Paste the export below or upload the downloaded JSON file.{' '}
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
      {preview && (
        <div className="calc small">
          {campaign !== undefined && <h3>{campaign || 'Campaign export'} · {preview.characters.length} sheets</h3>}
          <ul className="plain">
            {preview.characters.map((sheet) => (
              <li key={sheet.ddbId}>
                <b>{sheet.name}</b> · {sheet.className} {sheet.level} · {sheet.size} · {sheet.hp}/{sheet.maxHp} HP · {fmtPurse(sheet.purse)} ·{' '}
                {sheet.inventory.length} inventory lines, {sheet.items.length} magic items, {sheet.spells.length} spells, {sheet.resources.length} resources
                {sheet.warnings.map((warning) => <div key={warning} className="warn-text">{warning}</div>)}
              </li>
            ))}
          </ul>
          {campaign !== undefined && <p>Campaign imports match existing sheets by D&amp;D Beyond ID. Shared party inventory stays in D&amp;D Beyond.</p>}
          <div className="chips">
            <Toggle checked={parts.stats} onChange={(v) => setParts({ ...parts, stats: v })} label="Stats, HP and senses" />
            <Toggle checked={parts.inventory} onChange={(v) => setParts({ ...parts, inventory: v })} label="Inventory, containers, coins and magic items" />
            <Toggle checked={parts.spells} onChange={(v) => setParts({ ...parts, spells: v })} label="Spells" />
            <Toggle checked={parts.resources} onChange={(v) => setParts({ ...parts, resources: v })} label="Spell slots and limited uses" />
            <Toggle checked={parts.conditions} onChange={(v) => setParts({ ...parts, conditions: v })} label="Exhaustion and death saves" />
          </div>
          <button
            className="primary"
            onClick={() => {
              dispatch((st, cx) => campaign !== undefined
                ? E.importDdbParty(st, cx, preview.characters, parts)
                : E.importDdb(st, cx, preview.characters[0], parts));
              setPreview(null);
              setText('');
            }}
          >
            {campaign !== undefined ? 'Sync campaign sheets' : `${first && E.ddbImportTarget(s, first) ? 'Sync' : 'Add'} ${first?.name}`}
          </button>
        </div>
      )}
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
