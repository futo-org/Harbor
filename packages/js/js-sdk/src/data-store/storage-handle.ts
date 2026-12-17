import type { IEventRepository } from '../platform-interfaces/event-repository';
import type { ILoginRepository } from '../platform-interfaces/login-repository';
import type { ISecureStorage } from '../platform-interfaces/secure-storage';
import { EventStore } from './event-store';
import { LoginStore } from './login-store';

export interface PlatformStorageProviders {
  eventRepository: IEventRepository;
  loginRepository: ILoginRepository;
  secureStorage?: ISecureStorage;
}

/**
 * StorageHandle provides an interface for data persistence operations.
 *
 * Storage wraps the raw repositories with business logic stores and provides
 * access to both the raw repositories and the business logic stores.
 *
 * Application code should always use the primary events,
 * content, and logins properties, not the raw repositories.
 *
 * Usage:
 * ```typescript
 * // Access business logic stores
 * await storage.events.save(signedEvent);
 * await storage.content.save(digest, bytes);
 * ```
 */
export class StorageHandle {
  public readonly _providers: PlatformStorageProviders;
  public readonly events: EventStore;
  public readonly logins: LoginStore;

  constructor(providers: PlatformStorageProviders) {
    this._providers = providers;
    this.events = new EventStore(providers.eventRepository);
    this.logins = new LoginStore(
      providers.loginRepository,
      providers.secureStorage,
    );
  }
}
