import { useState } from 'react';
import { DUNGEON_TRAPS, type DungeonTrap } from '../rules/dungeon';
import { DUNGEON_THEMES, type Dungeon, type DungeonTheme } from '../rules/dungeonGenerator';
import { HAZARDS, type HazardId } from '../rules/hazards';
import { createDungeon, exploreDungeonRoom, openDungeonRoomEncounter } from '../state/engine';
import { dispatch, edit, useGame } from '../state/store';
import { Card, Num, Select, Text } from './common';
import { useUnits } from './Measurements';
import { TreasureCard } from './TreasureCard';

export function DungeonMap({ onTrap, onHazard }: { onTrap: (id: DungeonTrap) => void; onHazard: (id: HazardId) => void }) {
  const s = useGame();
  const [name, setName] = useState('');
  const [theme, setTheme] = useState<DungeonTheme>('tomb');
  const [count, setCount] = useState(8);
  const [selected, setSelected] = useState('');
  const dungeon = s.dungeons?.find((x) => x.id === (selected || s.place.dungeonId)) ?? s.dungeons?.[0];
  return (
    <Card title="Dungeon generator" className="span-2">
      <form className="form-row" onSubmit={(event) => {
        event.preventDefault();
        dispatch((st, ctx) => createDungeon(st, ctx, name, theme, count));
        setSelected('latest');
        setName('');
      }}>
        <Text label="Name (optional)" value={name} onChange={setName} />
        <Select label="Dungeon type" value={theme} onChange={setTheme} options={(Object.keys(DUNGEON_THEMES) as DungeonTheme[]).map((value) => ({ value, label: DUNGEON_THEMES[value].name }))} />
        <Num label="Rooms" value={count} onChange={(v) => setCount(Math.floor(v))} min={4} max={20} width={2} />
        <button type="submit">Generate dungeon</button>
      </form>
      {dungeon && <>
        <Select label="Saved dungeon" value={dungeon.id} onChange={setSelected} options={(s.dungeons ?? []).map((x) => ({ value: x.id, label: x.name }))} />
        <DungeonLayout key={dungeon.id} dungeon={dungeon} onTrap={onTrap} onHazard={onHazard} />
      </>}
      <p className="small muted">Schematic map and room contents adapted from the <a href="https://5e.tools/book.html#dmg,10" target="_blank" rel="noreferrer">2014 DMG, Appendix A</a> and <a href="https://5e.tools/book.html#xdmg,2,dungeons,0" target="_blank" rel="noreferrer">2024 DMG, Dungeons</a> on 5etools.</p>
    </Card>
  );
}

function DungeonLayout({ dungeon, onTrap, onHazard }: { dungeon: Dungeon; onTrap: (id: DungeonTrap) => void; onHazard: (id: HazardId) => void }) {
  const s = useGame();
  const { amount, measure } = useUnits();
  const [roomId, setRoomId] = useState(1);
  const room = dungeon.rooms.find((entry) => entry.id === roomId) ?? dungeon.rooms[0];
  const theme = DUNGEON_THEMES[dungeon.theme];
  const minX = Math.min(...dungeon.rooms.map((r) => r.x));
  const minY = Math.min(...dungeon.rooms.map((r) => r.y));
  const width = Math.max(...dungeon.rooms.map((r) => r.x)) - minX + 1;
  const position = (x: number, y: number) => ({ gridColumn: 1 + 2 * (x - minX), gridRow: 1 + 2 * (y - minY) });
  const links = dungeon.links.filter((link) => link.from === room.id || link.to === room.id);
  return (
    <>
      <p className="small">{theme.quirk} <b>Objective:</b> {theme.goal} (room {dungeon.goal}).</p>
      <div className="dungeon-map-scroll">
        <div className="dungeon-map" style={{ gridTemplateColumns: `repeat(${2 * width - 1}, 2.4rem)` }} aria-label="Schematic dungeon map">
          {dungeon.links.map(({ from, to, kind }) => {
            const a = dungeon.rooms[from - 1];
            const b = dungeon.rooms[to - 1];
            return <span key={`${from}-${to}`} className={`dungeon-link ${a.x === b.x ? 'vertical' : ''} ${kind === 'Secret door' ? 'secret' : ''}`}
              style={position((a.x + b.x) / 2, (a.y + b.y) / 2)} title={`Rooms ${from} and ${to}: ${kind}`} aria-hidden="true">
              {kind === 'Door' ? 'D' : kind === 'Secret door' ? 'S' : kind === 'Stairs' ? '↕' : ''}
            </span>;
          })}
          {dungeon.rooms.map((item) => <button key={item.id} style={position(item.x, item.y)} className={`small dungeon-room ${item.visited ? 'visited' : ''}`}
            aria-pressed={room.id === item.id} aria-label={`Room ${item.id}: ${item.name}${item.visited ? ', explored' : ''}`}
            title={item.name} onClick={() => setRoomId(item.id)}>{item.id}</button>)}
        </div>
      </div>
      <h3>{room.id}. {room.name}{room.visited ? ' · Explored' : ''}</h3>
      <p className="small">{room.shape}, {room.shape === 'Circle' ? `${measure(room.width, 'ft')} across` : `${amount(room.width, 'ft')} × ${measure(room.length, 'ft')}`}.
        {dungeon.entrances.includes(room.id) && ' Entrance from outside.'} {room.detail}</p>
      <p className="small">{room.stock}{room.occupants ? `: ${room.occupants}` : ''}{room.trap ? `: ${DUNGEON_TRAPS[room.trap].name}` : ''}{room.hazard ? `: ${HAZARDS[room.hazard].name}` : ''}{room.treasure ? ` · ${room.treasure}` : ''}</p>
      <div className="btn-row tight">
        {links.map(({ from, to, kind }) => {
          const other = from === room.id ? to : from;
          return <button key={other} className="small ghost" onClick={() => setRoomId(other)}>{kind} to room {other}</button>;
        })}
      </div>
      <label className="field">
        <span className="field-label">Room notes</span>
        <textarea rows={2} value={room.notes ?? ''} onChange={(event) => {
          const notes = event.target.value;
          edit((d) => { d.dungeons!.find((item) => item.id === dungeon.id)!.rooms.find((item) => item.id === room.id)!.notes = notes; });
        }} />
      </label>
      <div className="btn-row">
        <button disabled={!!(s.pauseForButler && s.tacticalEncounter)} onClick={() => dispatch((st, ctx) => exploreDungeonRoom(st, ctx, dungeon.id, room.id))}>Explore room (10 min)</button>
        {room.visited && ['Dominant inhabitant', 'Ally or pet', 'Wandering creature'].includes(room.stock) &&
          (room.encounterResolved ? <span>Room encounter resolved</span> : <button disabled={!!s.tacticalEncounter}
            onClick={() => dispatch((st, ctx) => openDungeonRoomEncounter(st, ctx, dungeon.id, room.id))}>
            {room.stockedEncounter ? 'Open room encounter' : 'Roll and open room encounter'}
          </button>)}
        {room.trap && <button className="small ghost" onClick={() => onTrap(room.trap!)}>Load trap in resolver</button>}
        {room.hazard && <button className="small ghost" onClick={() => onHazard(room.hazard!)}>Load hazard in resolver</button>}
      </div>
      {room.visited && room.treasure && <TreasureCard key={room.id} room={{ dungeonId: dungeon.id, entry: room }} />}
    </>
  );
}
