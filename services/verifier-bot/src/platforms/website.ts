import type { ClaimField, Platform } from '../models.js';
import { Result } from '../result.js';
import { createCookieEnabledAxios } from '../utility.js';
import {
  TextVerifier,
  type TextVerifierGetClaimFieldsTestData,
  type TextVerifierVerificationTestData,
} from '../verifier.js';

const WEBSITE_TIMEOUT_MS = 10_000;
const MAX_WEBSITE_BYTES = 5_000_000;

class WebsiteTextVerifier extends TextVerifier {
  protected testDataVerification: TextVerifierVerificationTestData[] = [
    // Any page will do; this one is ours and the title is stable.
    {
      expectedText: 'FUTO - Computers Belong to You',
      claimFields: <ClaimField[]>[{ key: 0, value: 'https://futo.org/' }],
    },
  ];
  protected testDataGetClaimFields: TextVerifierGetClaimFieldsTestData[] = [
    {
      url: 'https://futo.org/',
      expectedClaimFields: [{ key: 0, value: 'https://futo.org/' }],
    },
  ];

  constructor() {
    super('Website');
  }

  protected async getText(claimField: ClaimField): Promise<Result<string>> {
    if (claimField.key !== 0) {
      const msg = `Invalid claim field type ${claimField.key}.`;
      return Result.err({ message: msg, extendedMessage: msg });
    }

    /*TODO this should probably be more like a domain claim or host claim?
        const id = claimField.value;
        const records = await dns.promises.resolveTxt(id);
        if (records.length == 0) {
            return Result.err({
                message: `Did not find TXT record on ${id}`,
                extendedMessage: `Did not find TXT record on ${id}`,
            });
        }

        let combinedRecords = '';
        for (let i = 0; i < records.length; i++) {
            combinedRecords += records[i];
        }

        return Result.ok(combinedRecords);*/

    const client = createCookieEnabledAxios();
    const response = await client.get(claimField.value, {
      signal: AbortSignal.timeout(WEBSITE_TIMEOUT_MS),
      maxContentLength: MAX_WEBSITE_BYTES,
    });

    if (response.status !== 200) {
      return Result.err({
        message: `Failed to retrieve website from URL ${claimField.value}`,
      });
    }

    return Result.ok(String(response.data));
  }

  public async getClaimFieldsByUrl(url: string): Promise<Result<ClaimField[]>> {
    return Result.ok([
      {
        key: 0,
        value: url,
      },
    ]);
  }
}

export const Website: Platform = {
  name: 'Website',
  verifiers: [new WebsiteTextVerifier()],
  version: 1,
};
