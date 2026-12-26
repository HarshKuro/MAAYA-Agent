/**
 * First-run Onboarding Wizard:
 * 1. Model pick (best benchmarked or keyless Demo)
 * 2. Store key in OS Credential Store (never plaintext)
 * 3. Egress disclosure & explicit consent
 * 4. Real dry-run verification ("scroll down") before completion
 */

import { ComputerController } from '@maaya/computer';
import { DemoModelAdapter, pickBestFirstModel } from '@maaya/models';
import { StreamingPlannerLoop } from '@maaya/planner';
import { EgressConsentManager } from '@maaya/security';
import { OsCredentialStore } from './credentials.js';

export interface OnboardingInput {
  modelSpec?: string;
  apiKey?: string;
  consentGranted: boolean;
}

export interface OnboardingResult {
  completed: boolean;
  selectedModel: string;
  keyStored: boolean;
  consentGranted: boolean;
  dryRunPassed: boolean;
  disclosureText: string;
}

export class OnboardingWizard {
  readonly credentials: OsCredentialStore;
  readonly consent: EgressConsentManager;

  constructor(options: { credentials?: OsCredentialStore; consent?: EgressConsentManager } = {}) {
    this.credentials = options.credentials ?? new OsCredentialStore();
    this.consent = options.consent ?? new EgressConsentManager();
  }

  async run(input: OnboardingInput): Promise<OnboardingResult> {
    const picked = pickBestFirstModel(process.env, input.modelSpec);

    if (!picked.isLocal) {
      this.consent.registerService({
        serviceId: picked.vendor,
        serviceName: picked.vendor.toUpperCase(),
        endpoint: `https://api.${picked.vendor}.com`,
        dataTypes: ['screen', 'voice', 'text'],
        isLocal: false,
      });
    }

    const disclosureText = this.consent.formatDisclosureSummary();

    let keyStored = false;
    if (input.apiKey && picked.envKey) {
      await this.credentials.setSecret(picked.envKey, input.apiKey);
      keyStored = true;
    }

    if (input.consentGranted && !picked.isLocal) {
      this.consent.grantConsent(picked.vendor, ['screen', 'voice', 'text']);
    }

    // Always run a safe dry-run verification ("scroll down") with zero OS side effects
    const ctrl = new ComputerController({ mode: 'dry-run' });
    const demo = new DemoModelAdapter();
    const loop = new StreamingPlannerLoop({
      controller: ctrl,
      streamModel: async function* (prompt) {
        for await (const chunk of demo.stream({ messages: [{ role: 'user', content: prompt }] })) {
          yield chunk.delta;
        }
      },
    });
    const turn = await loop.runTurn('scroll down');
    const dryRunPassed = turn.dispatched.length > 0 && turn.dispatched.every((d) => d.outcome.observedVia === 'dry-run');

    return {
      completed: (picked.isLocal || input.consentGranted) && dryRunPassed,
      selectedModel: picked.spec,
      keyStored,
      consentGranted: picked.isLocal || input.consentGranted,
      dryRunPassed,
      disclosureText,
    };
  }
}
