import type { ClientMsg, ServerMsg } from './netTypes';

type MsgHandler = (msg: ServerMsg) => void;

export class NetClient {
  private ws: WebSocket | null = null;
  private handlers = new Set<MsgHandler>();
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
    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        this.onConnChange?.(true);
        this.send({ type: 'list_rooms' });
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
          this.reconnectTimer = window.setTimeout(() => this.connect(), 1800);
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
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.handlers.clear();
  }
}
