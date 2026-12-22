import type { ClientMsg, ServerMsg } from './netTypes';

type MsgHandler = (msg: ServerMsg) => void;

export class NetClient {
  private ws: WebSocket | null = null;
  private handlers = new Set<MsgHandler>();
  private pendingQueue: ClientMsg[] = [];
  private reconnectTimer: number | null = null;
  private disposed = false;
  public clientId: string | null = null;
  public connected = false;
  private onConnChange?: (connected: boolean) => void;

  constructor(onConnChange?: (connected: boolean) => void) {
    this.onConnChange = onConnChange;
    this.connect();
  }

  public onMessage(fn: MsgHandler): () => void {
    this.handlers.add(fn);
    return () => this.handlers.delete(fn);
  }

  private connect(): void {
    if (this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        this.connected = true;
        this.onConnChange?.(true);
        ws.send(JSON.stringify({ type: 'list_rooms' } satisfies ClientMsg));
        while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
          const next = this.pendingQueue.shift()!;
          ws.send(JSON.stringify(next));
        }
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as ServerMsg;
          if (parsed.type === 'welcome') {
            this.clientId = parsed.clientId;
          }
          for (const h of this.handlers) h(parsed);
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        this.connected = false;
        this.onConnChange?.(false);
        this.ws = null;
        if (!this.disposed) {
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = null;
            this.connect();
          }, 700);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.connected = false;
      this.onConnChange?.(false);
    }
  }

  public send(msg: ClientMsg): void {
    if (this.disposed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }
    // Queue critical lobby/match actions so they never drop while socket is opening or reconnecting
    if (msg.type !== 'player_state') {
      if (this.pendingQueue.length > 24) this.pendingQueue.shift();
      this.pendingQueue.push(msg);
    }
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.connect();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.pendingQueue = [];
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.handlers.clear();
  }
}
