import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatClock } from '../rules/calendar';
import * as E from '../state/engine';
import { dispatch, useGame } from '../state/store';
import { TimeAdvancePreview } from './CampaignDeadlines';
import { Card, Num } from './common';
import { goTo } from './nav';

/**
 * The rarer time moves, folded under the bar: any number of minutes, skipping to a time of day, or setting the date.
 * The panel is drawn on the page body, under its button, because the bar scrolls sideways on phones and would clip it.
 */
function MoreTime() {
  const s = useGame();
  const now = E.absNow(s);
  const next = E.campaignDeadlines(s).find((item) => item.pause);
  const blocked = E.waitingForDeadline(s);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const [mins, setMins] = useState(30);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const done = () => setAt(null);
  useEffect(() => {
    if (!at) return;
    const away = (e: Event) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) done();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && done();
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', done, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', done);
    };
  }, [at]);
  const toggle = () => {
    if (at) return done();
    const r = btn.current!.getBoundingClientRect();
    setAt({ top: r.bottom + 6, left: Math.max(16, Math.min(r.left, window.innerWidth - 300)) });
  };
  const to = (m: number, label: string) => (dispatch((st, c) => E.advanceTo(st, c, m, 'camp'), `skipping to ${label}`), done());
  return (
    <>
      <button ref={btn} className={`small dm-more-btn ${at ? 'open' : ''}`} aria-expanded={!!at} aria-haspopup="true" onClick={toggle} title="Advance by any amount, or skip to a time of day">
        More time ▾
      </button>
      {at &&
        createPortal(
          <div ref={panel} className="dm-more-panel" role="dialog" aria-label="More time" style={{ top: at.top, left: at.left, maxHeight: `calc(100dvh - ${at.top + 12}px)` }}>
            <span className="inline-group">
              <Num value={mins} onChange={setMins} min={1} max={527040} suffix="min" width={4} />
              <button className="small" disabled={blocked} onClick={() => (dispatch((st, c) => E.advance(st, c, mins, 'camp'), `${mins} minutes passing`), done())}>
                Advance
              </button>
            </span>
            <TimeAdvancePreview until={now + Math.round(mins)} />
            <span className="btn-row tight">
              {next && !blocked && <button className="small" onClick={() => {
                dispatch((st, cx) => E.advance(st, cx, next.at - now), 'advancing to the next decision');
                done();
              }}>To next decision</button>}
              {s.clockSkipUntil != null && <button className="small" disabled={blocked} onClick={() => {
                dispatch(E.resumeClockSkip, 'resuming the time skip');
                done();
              }}>Resume saved skip</button>}
            </span>
            <span className="btn-row tight">
              <button className="small" disabled={blocked} onClick={() => to(6 * 60, '06:00')}>To {formatClock(6 * 60, s.settings.clockFormat)}</button>
              <button className="small" disabled={blocked} onClick={() => to(12 * 60, 'noon')}>To noon</button>
              <button className="small" disabled={blocked} onClick={() => to(18 * 60, '18:00')}>To {formatClock(18 * 60, s.settings.clockFormat)}</button>
            </span>
            <button className="ghost small" onClick={() => (goTo('world'), done())} title="Calendar, date and time setup on the World tab">
              Set the date or time…
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}


export function AdventureTime({ dungeon }: { dungeon: boolean }) {
  const s = useGame();
  const lr = E.canLongRest(s);
  const adv = (minutes: number) => dispatch((st, ctx) => E.advance(st, ctx, minutes, 'camp'));
  return <Card title="Advance time and rest">
    <div className="btn-row">
      {!dungeon && <>
        <button className="small" onClick={() => adv(10)}>+10 min</button>
        <button className="small" onClick={() => adv(60)}>+1 hour</button>
        <button className="small" onClick={() => adv(240)}>+4 hours</button>
        <MoreTime />
      </>}
      <button className="small" onClick={() => dispatch((st, ctx) => E.shortRest(st, ctx), 'the Short Rest')}>Short Rest</button>
      <button className="small" disabled={!lr.ok} onClick={() => dispatch((st, ctx) => E.longRest(st, ctx), 'the Long Rest')} title={lr.ok ? 'Long Rest: 8 hours' : lr.reason}>Long Rest</button>
    </div>
  </Card>;
}
