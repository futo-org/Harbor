import EventEmitter from 'eventemitter3';
import type { PolycentricActor } from './polycentric-actor';
import type { SignedEvent } from '../proto/polycentric/v2/events';
import type { Content } from '../proto/polycentric/v2/content';
import type { EventPushIssues } from '@polycentric/rs-core-wasm';

export type ContentCreatedPayload = {
  signedEvent: SignedEvent;
  /** Present when the commit included content. */
  content?: Content;
};

/** The outcome of pushing an identity's events to one server. */
export type ServerPushResult = {
  // May no longer be the active identity by the time the push finishes
  identity: string;
  server: string;
  /** Events the server issued errors or warnings for. */
  eventIssues: EventPushIssues[];
  /** Set when the push failed outright, e.g. the server was unreachable. */
  error?: unknown;
};

// For type safety, this interface maps event names to their payload types
interface EventMap {
  actorChanged: PolycentricActor | null;
  contentCreated: ContentCreatedPayload;
  pulled: string; // Identity key of the sync/pull
  pushResults: ServerPushResult[]; // One per server pushed to by a sync
}

export class EventService {
  private emitter = new EventEmitter();

  private emit<K extends keyof EventMap>(event: K, payload: EventMap[K]) {
    this.emitter.emit(event, payload);
  }

  private on<K extends keyof EventMap>(
    event: K,
    listener: (payload: EventMap[K]) => void,
  ) {
    this.emitter.on(event, listener);
  }

  private off<K extends keyof EventMap>(
    event: K,
    listener: (payload: EventMap[K]) => void,
  ) {
    this.emitter.off(event, listener);
  }

  // Actor events
  emitActorChanged(actor: PolycentricActor | null) {
    this.emit('actorChanged', actor);
  }
  onActorChanged(listener: (actor: PolycentricActor | null) => void) {
    this.on('actorChanged', listener);
  }
  offActorChanged(listener: (actor: PolycentricActor | null) => void) {
    this.off('actorChanged', listener);
  }

  // Content events
  emitContentCreated(payload: ContentCreatedPayload) {
    this.emit('contentCreated', payload);
  }
  onContentCreated(listener: (payload: ContentCreatedPayload) => void) {
    this.on('contentCreated', listener);
  }
  offContentCreated(listener: (payload: ContentCreatedPayload) => void) {
    this.off('contentCreated', listener);
  }

  // Pull events
  emitPulled(identityKey: string) {
    this.emit('pulled', identityKey);
  }
  onPulled(listener: (identityKey: string) => void) {
    this.on('pulled', listener);
  }
  offPulled(listener: (identityKey: string) => void) {
    this.off('pulled', listener);
  }

  // Push events
  emitPushResults(results: ServerPushResult[]) {
    this.emit('pushResults', results);
  }
  onPushResults(listener: (results: ServerPushResult[]) => void) {
    this.on('pushResults', listener);
  }
  offPushResults(listener: (results: ServerPushResult[]) => void) {
    this.off('pushResults', listener);
  }

  // Utility methods for cleanup
  public removeAllListeners() {
    this.emitter.removeAllListeners();
  }

  public removeAllListenersForEvent<K extends keyof EventMap>(event: K) {
    this.emitter.removeAllListeners(event);
  }
}
