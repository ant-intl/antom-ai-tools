import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const contracts = JSON.parse(readFileSync(new URL('../references/guide/reference/contracts.json', import.meta.url), 'utf8'));

export const SDK_COORDINATES = contracts.sdk.groupId + ':' + contracts.sdk.artifactId;
export const SDK_VERSION = contracts.sdk.version;
// The platform may update an artifact without changing its declared version.
export const SDK_SHA256 = createHash('sha256')
  .update(readFileSync(new URL(`./aci-cli/sdk/common-sdk-${SDK_VERSION}.jar`, import.meta.url)))
  .digest('hex');
