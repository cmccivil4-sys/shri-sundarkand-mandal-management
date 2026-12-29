import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const textPath = path.join(process.cwd(), 'src/data/sundarkand.json');
const scripture = JSON.parse(fs.readFileSync(textPath, 'utf8')) as {
  title: string;
  author: string;
  verses: Array<{ id: string; section: string; number: number; text: string }>;
};

test('bundled Sundarkand contains the complete Devanagari text for offline reading', () => {
  assert.match(scripture.title, /सुन्दरकाण्ड/);
  assert.equal(scripture.author, 'गोस्वामी तुलसीदास');
  assert.equal(scripture.verses.length, 126);
  assert.equal(new Set(scripture.verses.map((verse) => verse.id)).size, 126);
  assert.equal(scripture.verses.filter((verse) => verse.section === 'SHLOKA').length, 3);
  assert.equal(scripture.verses.filter((verse) => verse.section === 'CHAUPAI').length, 60);
  assert.equal(scripture.verses.filter((verse) => verse.section === 'DOHA').length, 60);
  assert.equal(scripture.verses.filter((verse) => verse.section === 'CHHAND').length, 3);
  assert.match(scripture.verses[0].text, /शान्तं शाश्वतम/);
  assert.match(scripture.verses.find((verse) => verse.id === 'sundarkand-60-doha')?.text ?? '', /सकल सुमंगल दायक/);
  assert.ok(scripture.verses.every((verse) => verse.text.trim().length > 0));
});
