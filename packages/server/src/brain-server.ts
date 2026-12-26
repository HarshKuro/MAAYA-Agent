/**
 * Local Brain Server (`maaya serve`).
 * Binds strictly to loopback (`127.0.0.1` / `::1`) with bearer token & HMAC owner_proof.
 * Handles Protocol v1 envelopes (`session.create`, `input.text.append`, `task.*`, `routines.set`, `live.*`).
 */

import http from 'node:http';
import { ComputerController, ControlMode } from '@maaya/computer';
import { AppNotesStore } from '@maaya/live';
import { RoutineStore, StreamingPlannerLoop, TaskQueue } from '@maaya/planner';
import {
  assertLoopbackHost,
  generateAuthToken,
  verifyBearerToken,
  verifyOwnerProof,
} from '@maaya/security';
import { ProtocolEnvelope, createBrainEnvelope } from './protocol.js';

export interface BrainServerOptions {
  host?: string;
  port?: number;
  authToken?: string;
  ownerToken?: string;
  planner: StreamingPlannerLoop;
  controller: ComputerController;
  tasks?: TaskQueue;
  routines?: RoutineStore;
  appNotes?: AppNotesStore;
}

export class LocalBrainServer {
  readonly host: string;
  readonly port: number;
  readonly authToken: string;
  private readonly ownerToken?: string;
  private readonly planner: StreamingPlannerLoop;
  private readonly controller: ComputerController;
  readonly tasks: TaskQueue;
  readonly routines: RoutineStore;
  readonly appNotes: AppNotesStore;
  private server: http.Server | null = null;
  private sessions = new Map<string, { id: string; mode: ControlMode; targetApp: string | null }>();

  constructor(options: BrainServerOptions) {
    this.host = options.host ?? '127.0.0.1';
    assertLoopbackHost(this.host);
    this.port = options.port ?? 8765;
    this.authToken = options.authToken ?? generateAuthToken();
    this.ownerToken = options.ownerToken;
    this.planner = options.planner;
    this.controller = options.controller;
    this.tasks = options.tasks ?? options.planner.tasks;
    this.routines = options.routines ?? new RoutineStore();
    this.appNotes = options.appNotes ?? new AppNotesStore();
  }

  async handleEnvelope(env: ProtocolEnvelope): Promise<ProtocolEnvelope> {
    const sid = env.session || 'default';

    switch (env.type) {
      case 'session.create': {
        const data = env.data as any;
        if (data.owner_nonce && data.owner_proof && this.ownerToken) {
          if (!verifyOwnerProof(this.ownerToken, data.owner_nonce, data.owner_proof)) {
            return createBrainEnvelope('error', sid, { code: 'invalid_owner_proof', message: 'Owner proof verification failed.' });
          }
        }
        const id = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const mode: ControlMode = data.mode || 'dry-run';
        this.controller.mode = mode;
        this.controller.targetApp = data.target_app ?? null;
        this.controller.driveConsent = Boolean(data.drive_consent);
        this.sessions.set(id, { id, mode, targetApp: this.controller.targetApp });
        return createBrainEnvelope('session.created', id, {
          session_id: id,
          mode,
          protocol_version: 1,
        });
      }
      case 'input.text.append': {
        const text = String((env.data as any).text || '');
        const sess = this.sessions.get(sid);
        const notes = this.appNotes.getForApp(sess?.targetApp);
        const res = await this.planner.runTurn(text, {
          activeApp: sess?.targetApp,
          appNotes: notes,
        });
        return createBrainEnvelope('computer.commands', sid, {
          used_instant: res.usedInstant,
          done: res.done,
          summary: res.summary,
          spoken: res.spoken,
          commands: res.dispatched.map((d) => ({
            raw: d.command.raw,
            ok: d.outcome.ok,
            observed_via: d.outcome.observedVia,
            detail: d.outcome.detail,
            error: d.outcome.error,
          })),
        });
      }
      case 'task.activate': {
        const t = this.tasks.activate(String((env.data as any).id || ''));
        return createBrainEnvelope('task.updated', sid, { task: t });
      }
      case 'task.dismiss': {
        const t = this.tasks.dismiss(String((env.data as any).id || ''));
        return createBrainEnvelope('task.updated', sid, { task: t });
      }
      case 'task.finish': {
        const t = this.tasks.done(String((env.data as any).id || ''));
        return createBrainEnvelope('task.updated', sid, { task: t });
      }
      case 'routines.set': {
        const list = Array.isArray((env.data as any).routines) ? (env.data as any).routines : [];
        for (const r of list) {
          if (r?.name && Array.isArray(r?.steps)) {
            this.routines.save(r.name, r.steps, r.description || '');
          }
        }
        return createBrainEnvelope('task.updated', sid, { routines: this.routines.list() });
      }
      default:
        return createBrainEnvelope('error', sid, { code: 'unknown_event', message: `Unsupported envelope type '${env.type}'` });
    }
  }

  async start(): Promise<{ host: string; port: number; url: string }> {
    assertLoopbackHost(this.host);
    this.server = http.createServer((req, res) => {
      if (req.url === '/health' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, service: 'maaya-brain', protocol: 1 }));
        return;
      }

      if (!verifyBearerToken(this.authToken, req.headers.authorization)) {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unauthorized: missing or invalid bearer token.' }));
        return;
      }

      if (req.url === '/v1/session' && req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', async () => {
          try {
            const env = JSON.parse(body) as ProtocolEnvelope;
            const reply = await this.handleEnvelope(env);
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify(reply));
          } catch (err: any) {
            res.writeHead(400, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ error: err?.message || 'Invalid JSON envelope' }));
          }
        });
        return;
      }

      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });

    await new Promise<void>((resolve) => {
      this.server!.listen(this.port, this.host, () => resolve());
    });
    const addr = this.server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : this.port;
    return { host: this.host, port: actualPort, url: `http://${this.host}:${actualPort}/v1/session` };
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    this.server = null;
  }
}
