import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const androidNamespace = 'http://schemas.android.com/apk/res/android';

function readXml(path: string): Document {
  const document = new DOMParser().parseFromString(readFileSync(new URL(path, import.meta.url), 'utf8'), 'application/xml');
  expect(document.getElementsByTagName('parsererror')).toHaveLength(0);
  return document;
}

it('limits the Android sharing resource to the dedicated export cache directory', () => {
  const document = readXml('../../android/app/src/main/res/xml/file_paths.xml');
  expect(document.documentElement.tagName).toBe('paths');
  expect([...document.documentElement.children].map(element => ({
    kind: element.tagName, name: element.getAttribute('name'), path: element.getAttribute('path'),
  }))).toEqual([{ kind: 'cache-path', name: 'gymbro_exports', path: 'gymbro-exports/' }]);
});

it('binds the sharing resource to a private provider with explicit URI grants', () => {
  const document = readXml('../../android/app/src/main/AndroidManifest.xml');
  const providers = [...document.getElementsByTagName('provider')]
    .filter(element => element.getAttributeNS(androidNamespace, 'name') === 'androidx.core.content.FileProvider');
  expect(providers).toHaveLength(1);
  const provider = providers[0];
  expect(provider.getAttributeNS(androidNamespace, 'authorities')).toBe('${applicationId}.fileprovider');
  expect(provider.getAttributeNS(androidNamespace, 'exported')).toBe('false');
  expect(provider.getAttributeNS(androidNamespace, 'grantUriPermissions')).toBe('true');
  const resources = [...provider.getElementsByTagName('meta-data')]
    .filter(element => element.getAttributeNS(androidNamespace, 'name') === 'android.support.FILE_PROVIDER_PATHS');
  expect(resources).toHaveLength(1);
  expect(resources[0].getAttributeNS(androidNamespace, 'resource')).toBe('@xml/file_paths');
});
