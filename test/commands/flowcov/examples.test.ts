import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

// `oclif readme` (run with COLUMNS=120) joins a wrapped example line with the continuation
// character of the platform it runs on: "\" on Linux, where the release job runs, and "^" on
// Windows. An example that wraps makes the README differ between platforms, so none may wrap.
const COLUMNS = 120;
// The README indents each example command and prefixes it with "$ ".
const PREFIX = '    $ ';

const messagesDir = resolve('messages');

describe('command examples', () => {
  for (const file of readdirSync(messagesDir).filter((name) => name.endsWith('.md'))) {
    it(`fit on one line of the README for ${file}`, () => {
      const command = file.replace(/\.md$/, '').replace('.', ' ');
      const examples = readFileSync(resolve(messagesDir, file), 'utf8')
        .split('\n')
        .filter((line) => line.includes('<%= config.bin %>'))
        .map((line) => line.trim().replace('<%= config.bin %> <%= command.id %>', `sf ${command}`));
      expect(examples.length).toBeGreaterThan(0);
      const tooLong = examples.filter((example) => PREFIX.length + example.length >= COLUMNS);
      expect(tooLong).toEqual([]);
    });
  }
});
