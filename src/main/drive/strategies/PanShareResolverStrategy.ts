import type { PlayResult } from '../../../shared/types';
import type { NativeDriveProvider, NativeDriveSharePorts } from '../NativeDriveSharePlayback';

export interface PanShareResolutionOutcome {
  result: PlayResult | null;
  failure: string;
}

export interface PanShareResolverStrategy {
  readonly provider: NativeDriveProvider;
  matches(id: string, flag?: string): boolean;
  resolveDirectShare(id: string, flag: string, ports: NativeDriveSharePorts): Promise<PanShareResolutionOutcome>;
}

export class DriveProviderRegistry {
  private readonly strategies = new Map<NativeDriveProvider, PanShareResolverStrategy>();

  register(strategy: PanShareResolverStrategy): void {
    this.strategies.set(strategy.provider, strategy);
  }

  get(provider: NativeDriveProvider): PanShareResolverStrategy | undefined {
    return this.strategies.get(provider);
  }

  getAll(): PanShareResolverStrategy[] {
    return Array.from(this.strategies.values());
  }
}
