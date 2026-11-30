export const BUTLER_TRANSFER = 'life-manager/butler-transfer@1';
export const BUTLER_CHANNEL = 'life-manager:butler-transfer';
export type HandoffMode = 'campaign' | 'encounter' | 'link';
export type IncomingHandoff = { kind: 'campaign' | 'result'; data: unknown; campaign?: unknown };
export const validTransferId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
export const isHandoffMode = (mode: unknown): mode is HandoffMode =>
  mode === 'campaign' || mode === 'encounter' || mode === 'link';

let pendingEncounter: { id: string; json: string; expires: number } | undefined;
let partySelection: { id: string; excluded: string[] } | undefined;

export function queueButlerEncounter(id: string, json: string): void {
  pendingEncounter = { id, json, expires: Date.now() + 5 * 60_000 };
}

export function setButlerParticipantSelection(id: string, excluded: string[]): void {
  partySelection = { id, excluded };
}

export function butlerParticipantExclusions(id?: string): string[] {
  return partySelection?.id === id ? partySelection?.excluded ?? [] : [];
}

export function listenForButlerTransfer(
  review: (id: string, payload: IncomingHandoff, automatic: boolean) => void,
  encounter: () => { id: string; json: string } | undefined,
  connection: (linked: boolean) => void,
): () => void {
  if (window.top !== window || typeof BroadcastChannel === 'undefined') return () => {};
  const channel = new BroadcastChannel(BUTLER_CHANNEL);
  const tabId = crypto.randomUUID();
  const offers = new Map<string, { expires: number; mode: HandoffMode }>();
  let linkId: string | undefined;
  const reply = (transferId: string, phase: string, extra?: object) =>
    channel.postMessage({ type: BUTLER_TRANSFER, phase, transferId, tabId, ...extra });
  const announceFocus = () => {
    if (linkId && document.visibilityState === 'visible') reply(linkId, 'active');
  };
  const disconnect = () => {
    if (linkId) reply(linkId, 'unlink');
    linkId = undefined;
  };

  channel.onmessage = ({ data }) => {
    if (data?.type !== BUTLER_TRANSFER || !validTransferId(data.transferId)) return;
    const { transferId, mode } = data;
    const now = Date.now();
    if (transferId === linkId && data.tabId === tabId) {
      if (data.phase === 'unlink') {
        linkId = undefined;
        connection(false);
      }
      if (data.phase === 'request') reply(transferId, 'handoff', { json: encounter()?.json });
      if (data.phase === 'handoff' && (data.payload?.kind === 'campaign' || data.payload?.kind === 'result')) {
        try {
          review(transferId, data.payload, true);
        } catch (error) {
          reply(transferId, 'problem', { reason: error instanceof Error ? error.message : 'Life Manager could not read the update.' });
        }
      }
      return;
    }

    for (const [id, offer] of offers) if (offer.expires < now) offers.delete(id);
    if (data.phase === 'discover' && isHandoffMode(mode)) {
      offers.set(transferId, { expires: now + 15_000, mode });
      reply(transferId, 'offer');
    }
    const offer = offers.get(transferId);
    if (data.tabId !== tabId || !offer || offer.mode !== mode || data.phase !== 'deliver') return;
    offers.delete(transferId);
    if (mode === 'link') {
      disconnect();
      linkId = transferId;
      connection(true);
      reply(transferId, 'accepted');
      return;
    }
    if (mode === 'encounter') {
      if (pendingEncounter && pendingEncounter.expires >= now && pendingEncounter.id === encounter()?.id) {
        reply(transferId, 'encounter', { json: pendingEncounter.json });
      } else {
        pendingEncounter = undefined;
        reply(transferId, 'rejected', { reason: 'Choose Send to Owlbear Rodeo on the active encounter in Life Manager, then try again.' });
      }
      return;
    }
    try {
      review(transferId, { kind: 'campaign', data: data.bundle }, false);
      reply(transferId, 'accepted');
    } catch (error) {
      reply(transferId, 'rejected', { reason: error instanceof Error ? error.message : 'Life Manager could not read the campaign export.' });
    }
  };

  document.addEventListener('visibilitychange', announceFocus);
  window.addEventListener('focus', announceFocus);
  window.addEventListener('pagehide', disconnect);
  return () => {
    disconnect();
    channel.close();
    document.removeEventListener('visibilitychange', announceFocus);
    window.removeEventListener('focus', announceFocus);
    window.removeEventListener('pagehide', disconnect);
  };
}
