/**
 * Egress disclosure & explicit consent manager.
 * Nothing (screen frames, microphone audio, or desktop context) is sent to any
 * hosted service before the user explicitly agrees to the disclosure naming
 * every service and data type.
 */

export type EgressDataType = 'screen' | 'voice' | 'text' | 'accessibility';

export interface EgressServiceDisclosure {
  serviceId: string;
  serviceName: string;
  endpoint: string;
  dataTypes: EgressDataType[];
  isLocal: boolean;
}

export interface ConsentRecord {
  serviceId: string;
  granted: boolean;
  dataTypes: EgressDataType[];
  grantedAt: string;
}

export class EgressConsentError extends Error {
  readonly serviceId: string;
  constructor(serviceId: string, message: string) {
    super(message);
    this.name = 'EgressConsentError';
    this.serviceId = serviceId;
  }
}

export class EgressConsentManager {
  private readonly disclosures = new Map<string, EgressServiceDisclosure>();
  private readonly consents = new Map<string, ConsentRecord>();

  registerService(disclosure: EgressServiceDisclosure): void {
    this.disclosures.set(disclosure.serviceId, disclosure);
  }

  listDisclosures(): EgressServiceDisclosure[] {
    return Array.from(this.disclosures.values());
  }

  formatDisclosureSummary(): string {
    const hosted = this.listDisclosures().filter((d) => !d.isLocal);
    if (hosted.length === 0) {
      return 'All configured services run locally on 127.0.0.1. No screen or voice data leaves this machine.';
    }
    const lines = [
      'Data Egress Disclosure — The following external services will receive data if you consent:',
    ];
    for (const d of hosted) {
      lines.push(`  - ${d.serviceName} (${d.endpoint}): receives [${d.dataTypes.join(', ')}]`);
    }
    return lines.join('\n');
  }

  grantConsent(serviceId: string, dataTypes?: EgressDataType[]): ConsentRecord {
    const disc = this.disclosures.get(serviceId);
    const record: ConsentRecord = {
      serviceId,
      granted: true,
      dataTypes: dataTypes ?? disc?.dataTypes ?? ['text'],
      grantedAt: new Date().toISOString(),
    };
    this.consents.set(serviceId, record);
    return record;
  }

  revokeConsent(serviceId: string): void {
    this.consents.delete(serviceId);
  }

  hasConsent(serviceId: string, dataType: EgressDataType): boolean {
    const disc = this.disclosures.get(serviceId);
    if (disc?.isLocal) return true;
    const rec = this.consents.get(serviceId);
    return Boolean(rec && rec.granted && rec.dataTypes.includes(dataType));
  }

  requireConsent(serviceId: string, dataType: EgressDataType): void {
    if (!this.hasConsent(serviceId, dataType)) {
      const name = this.disclosures.get(serviceId)?.serviceName ?? serviceId;
      throw new EgressConsentError(
        serviceId,
        `EgressBlocked: Cannot send '${dataType}' data to '${name}' before explicit user consent.`
      );
    }
  }
}
