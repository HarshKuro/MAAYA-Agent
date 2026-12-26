#!/usr/bin/env node
/**
 * Generates SHA256SUMS for release artifacts and an SPDX 2.3 SBOM
 * (`maaya-sbom.spdx.json`) from package.json & workspace packages.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function generateReleaseManifest(rootDir = process.cwd(), outDir = join(rootDir, 'dist-release')) {
  mkdirSync(outDir, { recursive: true });

  const rootPkg = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8'));
  const filesToHash = [
    'package.json',
    'THIRD_PARTY_NOTICES.md',
    'apps/cli/dist/index.js',
    'packaging/windows/install.ps1',
    'packaging/linux/install.sh',
    'packaging/macos/install.sh',
  ].filter((rel) => existsSync(join(rootDir, rel)));

  const checksumLines = filesToHash.map((rel) => {
    const hash = createHash('sha256').update(readFileSync(join(rootDir, rel))).digest('hex');
    return `${hash}  ${rel}`;
  });

  const shaPath = join(outDir, 'SHA256SUMS');
  writeFileSync(shaPath, checksumLines.join('\n') + '\n', 'utf8');

  const packagesDir = join(rootDir, 'packages');
  const workspacePkgs = existsSync(packagesDir)
    ? readdirSync(packagesDir)
        .map((dir) => join(packagesDir, dir, 'package.json'))
        .filter((p) => existsSync(p))
        .map((p) => JSON.parse(readFileSync(p, 'utf8')))
    : [];

  const sbom = {
    spdxVersion: 'SPDX-2.3',
    dataLicense: 'CC0-1.0',
    SPDXID: 'SPDXRef-DOCUMENT',
    name: `${rootPkg.name}-${rootPkg.version}`,
    documentNamespace: `https://maaya.local/spdx/${rootPkg.name}-${rootPkg.version}`,
    creationInfo: {
      created: new Date().toISOString(),
      creators: ['Tool: maaya-generate-release-manifest'],
    },
    packages: [
      {
        name: rootPkg.name,
        SPDXID: 'SPDXRef-Root',
        versionInfo: rootPkg.version,
        downloadLocation: 'NOASSERTION',
        licenseConcluded: 'MIT',
      },
      ...workspacePkgs.map((pkg, i) => ({
        name: pkg.name,
        SPDXID: `SPDXRef-Workspace-${i + 1}`,
        versionInfo: pkg.version || '0.1.0',
        downloadLocation: 'NOASSERTION',
        licenseConcluded: 'MIT',
      })),
    ],
  };

  const sbomPath = join(outDir, 'maaya-sbom.spdx.json');
  writeFileSync(sbomPath, JSON.stringify(sbom, null, 2) + '\n', 'utf8');
  return { shaPath, sbomPath, hashedCount: checksumLines.length, packageCount: sbom.packages.length };
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}`) {
  const res = generateReleaseManifest();
  console.log(`Generated ${res.shaPath} (${res.hashedCount} files) and ${res.sbomPath} (${res.packageCount} packages).`);
}
