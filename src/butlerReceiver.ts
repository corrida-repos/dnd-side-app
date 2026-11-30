import { BUTLER_CHANNEL, BUTLER_TRANSFER, isHandoffMode, validTransferId } from './components/butlerTransfer';
import './styles.css';

const status = document.getElementById('transfer-status')!;
const sender = window.opener as Window | null;
const params = new URLSearchParams(location.hash.slice(1));
const transferId = params.get('transfer');
const mode = params.get('mode');
const origin = location.origin;

if (!sender || !validTransferId(transferId) || !isHandoffMode(mode)) {
  status.textContent = 'Start the handoff in Encounter Butler.';
} else {
  const send = (phase: string, extra?: { reason?: string; json?: string }) =>
    sender.postMessage({ type: BUTLER_TRANSFER, transferId, phase, ...extra }, origin);
  if (typeof BroadcastChannel === 'undefined') {
    status.textContent = 'This browser cannot relay the handoff. Use the JSON file option.';
    send('rejected', { reason: status.textContent });
  } else {
    const channel = new BroadcastChannel(BUTLER_CHANNEL);
    const offers = new Set<string>();
    let target: string | undefined;
    let discovery: number[] = [];
    let finished = false;
    let sentEncounter = false;
    let linked = false;
    let lastApp: 'life' | 'butler' = 'butler';
    let pollOpener = 0;
    const relay = (phase: string, extra?: object) =>
      channel.postMessage({ type: BUTLER_TRANSFER, transferId, phase, mode, tabId: target, ...extra });
    const activate = (app: 'life' | 'butler') => {
      if (!linked || lastApp === app) return;
      lastApp = app;
      if (app === 'life') send('request');
      else relay('request');
    };
    const closeLink = () => {
      if (!linked) return;
      relay('unlink');
      send('unlinked');
      finish('Disconnected. Open Encounter Butler to link again.');
    };
    const finish = (reason?: string) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      clearInterval(pollOpener);
      discovery.forEach(clearTimeout);
      window.removeEventListener('message', receive);
      channel.close();
      status.textContent = reason ?? (mode === 'campaign' ? 'The refresh is ready to review in Life Manager.' : 'The encounter is ready to review in Butler.');
      if (!linked && !sentEncounter) send(reason ? 'rejected' : 'accepted', { reason });
      if (!reason) window.setTimeout(() => window.close(), 700);
    };
    const discoverTabs = (bundle?: unknown) => {
      const discover = () => channel.postMessage({ type: BUTLER_TRANSFER, transferId, phase: 'discover', mode });
      discover();
      discovery = [
        window.setTimeout(discover, 200),
        window.setTimeout(discover, 400),
        window.setTimeout(() => {
          if (offers.size !== 1) {
            finish(offers.size ? 'Close extra Life Manager tabs and try again.' : 'Open Life Manager in one tab and try again.');
            return;
          }
          [target] = offers;
          relay('deliver', { bundle });
        }, 700),
      ];
    };
    const receive = ({ data, source, origin: from }: MessageEvent) => {
      if (from !== origin || source !== sender || data?.type !== BUTLER_TRANSFER || data.transferId !== transferId) return;
      if (mode === 'link' && linked) {
        if (data.phase === 'active') activate('butler');
        if (data.phase === 'handoff' && lastApp === 'life') relay('handoff', { payload: data.payload });
        if (data.phase === 'unlink') closeLink();
        return;
      }
      if (mode === 'campaign' && data.phase === 'export' && !discovery.length) discoverTabs(data.bundle);
      if (mode === 'encounter' && sentEncounter && data.phase === 'accepted') finish();
      if (mode === 'encounter' && sentEncounter && data.phase === 'rejected') {
        finish(typeof data.reason === 'string' ? data.reason : 'Butler could not read the encounter.');
      }
    };
    channel.onmessage = ({ data }) => {
      if (data?.type !== BUTLER_TRANSFER || data.transferId !== transferId || !validTransferId(data.tabId)) return;
      if (data.phase === 'offer' && !target) offers.add(data.tabId);
      if (!target || data.tabId !== target) return;
      if (mode === 'link' && data.phase === 'accepted' && !linked) {
        linked = true;
        clearTimeout(timeout);
        status.textContent = 'Linked. Keep this window open while switching between Owlbear and Life Manager.';
        send('linked');
        pollOpener = window.setInterval(() => { if (sender.closed) closeLink(); }, 3000);
        window.addEventListener('pagehide', closeLink, { once: true });
      }
      if (linked) {
        if (data.phase === 'active') activate('life');
        if (data.phase === 'handoff' && lastApp === 'butler' && typeof data.json === 'string') send('encounter', { json: data.json });
        if (data.phase === 'problem') send('problem', { reason: data.reason });
        if (data.phase === 'unlink') closeLink();
        return;
      }
      if (mode === 'campaign' && data.phase === 'accepted') finish();
      if (mode === 'encounter' && data.phase === 'encounter' && typeof data.json === 'string' && !sentEncounter) {
        sentEncounter = true;
        send('encounter', { json: data.json });
      }
      if (data.phase === 'rejected') finish(typeof data.reason === 'string' ? data.reason : 'Life Manager could not complete the handoff.');
    };
    const timeout = window.setTimeout(() => finish('The handoff timed out. Try again or use the JSON file option.'), 10_000);
    window.addEventListener('message', receive);
    if (mode === 'campaign') send('ready');
    else discoverTabs();
  }
}
