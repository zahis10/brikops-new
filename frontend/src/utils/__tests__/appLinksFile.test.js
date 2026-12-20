// apple-app-site-association is the file that tells an iPhone which links of app.brikops.com open the app
// (universal links). Apple reads the "components" lines from the top, and the first line that fits a link
// decides: a line with "exclude": true keeps that link in the browser. So the ORDER of the lines is part of
// what the file does.
// The legal pages (/legal/...) are plain pages of the site, not screens of the app: a link to one of them must
// stay in the browser. Before this test the file had the one line "/*", and a press on "privacy policy" in the
// site opened the app, which has no such screen and showed the list of projects.
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', '..', '..', 'public');
const FILE = path.join(PUBLIC, '.well-known', 'apple-app-site-association');
const APP_ID = '8FV5CZ886X.com.brikops.app';

const readFile = () => JSON.parse(fs.readFileSync(FILE, 'utf8'));

// A pattern of the file against the path of a link: "*" is any run of characters, "?" is one character.
const fits = (pattern, link) => {
  const source = pattern.split('').map((c) => (c === '*' ? '.*' : c === '?' ? '.' : c.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('');
  return new RegExp('^' + source + '$').test(link);
};

// What an iPhone that has the app does with a link of this domain: 'app' or 'browser'.
const opens = (file, link) => {
  for (const detail of file.applinks.details) {
    for (const line of detail.components) {
      if (fits(line['/'], link)) return line.exclude === true ? 'browser' : 'app';
    }
  }
  return 'browser';
};

describe('apple-app-site-association', () => {
  test('it is valid JSON, for our app only', () => {
    const file = readFile();
    expect(Object.keys(file).sort()).toEqual(['applinks', 'webcredentials']);
    expect(file.webcredentials).toEqual({ apps: [APP_ID] });
    expect(Object.keys(file.applinks)).toEqual(['details']);
    expect(file.applinks.details).toHaveLength(1);
    expect(file.applinks.details[0].appIDs).toEqual([APP_ID]);
  });

  test('two lines: first the legal pages are left out, then everything', () => {
    const lines = readFile().applinks.details[0].components;
    expect(lines).toHaveLength(2);
    expect(lines[0]['/']).toBe('/legal/*');
    expect(lines[0].exclude).toBe(true);
    expect(lines[1]).toEqual({ '/': '/*' });
  });

  test.each([
    '/legal/privacy.html', '/legal/privacy', '/legal/terms.html', '/legal/terms',
    '/legal/data-deletion.html', '/legal/data-deletion', '/legal/security.html', '/legal/',
  ])('%s stays in the browser', (link) => {
    expect(opens(readFile(), link)).toBe('browser');
  });

  test('every page of public/legal stays in the browser, with and without .html', () => {
    const pages = fs.readdirSync(path.join(PUBLIC, 'legal')).filter((name) => name.endsWith('.html'));
    expect(pages.length).toBeGreaterThan(0);
    const file = readFile();
    for (const name of pages) {
      expect(opens(file, '/legal/' + name)).toBe('browser');
      expect(opens(file, '/legal/' + name.replace(/\.html$/, ''))).toBe('browser');
    }
  });

  test.each([
    '/', '/projects', '/projects/abc/tasks', '/tasks/abc', '/settings/account', '/login', '/auth/wa',
    '/gate/abc', '/accessibility', '/legal', '/legalities',
  ])('%s opens the app', (link) => {
    expect(opens(readFile(), link)).toBe('app');
  });

  test('the file ends with one newline and has no tab', () => {
    const raw = fs.readFileSync(FILE, 'utf8');
    expect(raw.endsWith('}\n')).toBe(true);
    expect(raw.endsWith('\n\n')).toBe(false);
    expect(raw.includes('\t')).toBe(false);
  });
});
