import { describe, expect, test } from 'vitest';

import { suggestionFrom } from '../../../supabase/functions/suggest/answer.ts';
import { answerWith } from './suggest.test-support';

const sure = (value: unknown) => ({ value, confidence: 1 });

const NOT_READ = { value: null, confidence: 0 };

describe('an answer in the shape asked for', () => {
  test('is taken as JSON text or already parsed', () => {
    const expected = {
      title: 'Kaiser Wilhelm II. 1913',
      other_titles: ['Reichsadler'],
      place: 'Berlin',
      tags: ['Silber', 'Kaiserreich'],
      text: '5 MARK / 1913',
    };

    expect(suggestionFrom(answerWith(), 'Münzen')).toEqual(expected);
    expect(suggestionFrom(JSON.stringify(answerWith()), 'Münzen')).toEqual(
      expected,
    );
  });

  test('may say nothing at all', () => {
    const empty = {
      text: NOT_READ,
      title: NOT_READ,
      other_titles: [],
      place: NOT_READ,
      tags: [],
    };

    expect(suggestionFrom(empty, 'Münzen')).toEqual({
      title: null,
      other_titles: [],
      place: null,
      tags: [],
      text: null,
    });
  });

  test('loses what the model is less than half sure of', () => {
    const answer = answerWith({
      title: { value: 'Wilhelm I.', confidence: 0.49 },
      place: { value: 'Berlin', confidence: 0.5 },
      text: { value: '5 MARK', confidence: 0.1 },
      tags: [
        { value: 'Silber', confidence: 0.5 },
        { value: 'Gold', confidence: 0.49 },
      ],
    });

    expect(suggestionFrom(answer, 'Münzen')).toEqual({
      title: null,
      other_titles: [],
      place: 'Berlin',
      tags: ['Silber'],
      text: null,
    });
  });

  test('loses a tag that repeats the collection’s name or another tag', () => {
    const answer = answerWith({
      tags: [sure('münzen '), sure('Silber'), sure('silber'), sure('Adler')],
    });

    expect(suggestionFrom(answer, ' Münzen').tags).toEqual(['Silber', 'Adler']);
  });

  test('keeps a repeated tag it is sure of once', () => {
    const answer = answerWith({
      tags: [{ value: 'Silber', confidence: 0.1 }, sure('silber')],
    });

    expect(suggestionFrom(answer, 'Münzen').tags).toEqual(['silber']);
  });

  test('is trimmed', () => {
    const answer = answerWith({
      title: sure(' Kaiser\n'),
      other_titles: [' Reichsadler '],
      tags: [sure(' a ')],
    });

    expect(suggestionFrom(answer, 'Münzen')).toMatchObject({
      title: 'Kaiser',
      other_titles: ['Reichsadler'],
      tags: ['a'],
    });
  });

  test('may use every character it is given', () => {
    const answer = answerWith({
      title: sure('x'.repeat(300)),
      other_titles: ['y'.repeat(300)],
      place: sure('x'.repeat(500)),
      text: sure('x'.repeat(1000)),
      tags: [sure('x'.repeat(100))],
    });

    expect(suggestionFrom(answer, 'Münzen').title).toHaveLength(300);
  });

  test('loses a further name that repeats the title, the collection, a tag or another name', () => {
    const named = (...other_titles: string[]) =>
      suggestionFrom(answerWith({ other_titles }), 'Münzen').other_titles;

    expect(named('kaiser wilhelm ii. 1913', 'Adler')).toEqual(['Adler']);
    expect(named(' münzen', 'Adler')).toEqual(['Adler']);
    expect(named('silber', 'KAISERREICH')).toEqual([]);
    expect(named('Adler', 'adler ')).toEqual(['Adler']);
  });

  test('keeps a further name that repeats only a tag it is not sure of', () => {
    const answer = answerWith({
      other_titles: ['Adler'],
      tags: [{ value: 'Adler', confidence: 0.1 }],
    });

    expect(suggestionFrom(answer, 'Münzen').other_titles).toEqual(['Adler']);
  });

  test('may give two further names, in its order', () => {
    const answer = answerWith({ other_titles: ['b', 'a'] });

    expect(suggestionFrom(answer, 'Münzen').other_titles).toEqual(['b', 'a']);
  });

  test('loses a blank tag and nothing else', () => {
    const answer = answerWith({
      tags: [sure('Boot'), { value: ' ', confidence: 0 }, sure('Gold')],
    });

    expect(suggestionFrom(answer, 'Münzen')).toMatchObject({
      title: 'Kaiser Wilhelm II. 1913',
      tags: ['Boot', 'Gold'],
    });
  });

  test('may name five tags', () => {
    const answer = answerWith({ tags: [...'abcde'].map(sure) });

    expect(suggestionFrom(answer, 'Münzen').tags).toEqual([...'abcde']);
  });
});

describe('any other answer', () => {
  test.each([
    ['nothing', undefined],
    ['null', null],
    ['a list', [answerWith()]],
    ['prose', 'I cannot see a coin.'],
    ['prose after the JSON', `${JSON.stringify(answerWith())} Hope it helps!`],
    ['a code fence', `\`\`\`json\n${JSON.stringify(answerWith())}\n\`\`\``],
    ['an answer cut off', JSON.stringify(answerWith()).slice(0, -20)],
    ['an unknown key', answerWith({ price: sure('5') })],
    ['a missing field', { ...answerWith(), place: undefined }],
    ['a field that is bare text', answerWith({ title: 'Kaiser' })],
    ['a field without confidence', answerWith({ title: { value: 'Kaiser' } })],
    [
      'confidence as text',
      answerWith({ title: { value: 'a', confidence: '1' } }),
    ],
    [
      'confidence over 1',
      answerWith({ title: { value: 'a', confidence: 1.1 } }),
    ],
    [
      'confidence under 0',
      answerWith({ title: { value: 'a', confidence: -1 } }),
    ],
    ['a number for a name', answerWith({ title: sure(1913) })],
    ['a blank name', answerWith({ title: sure(' ') })],
    ['a name too long', answerWith({ title: sure('x'.repeat(301)) })],
    ['no further names', { ...answerWith(), other_titles: undefined }],
    ['further names that are null', answerWith({ other_titles: null })],
    ['further names that are no list', answerWith({ other_titles: 'Adler' })],
    ['three further names', answerWith({ other_titles: ['a', 'b', 'c'] })],
    [
      'a further name with confidence',
      answerWith({ other_titles: [sure('a')] }),
    ],
    ['a blank further name', answerWith({ other_titles: [' '] })],
    [
      'a further name too long',
      answerWith({ other_titles: ['x'.repeat(301)] }),
    ],
    ['a place too long', answerWith({ place: sure('x'.repeat(501)) })],
    ['a text too long', answerWith({ text: sure('x'.repeat(1001)) })],
    ['a tag too long', answerWith({ tags: [sure('x'.repeat(101))] })],
    ['a tag that is null', answerWith({ tags: [sure(null)] })],
    ['a tag that is bare text', answerWith({ tags: ['Silber'] })],
    ['tags that are no list', answerWith({ tags: 'Silber' })],
    ['six tags', answerWith({ tags: [...'abcdef'].map(sure) })],
  ])('is no answer: %s', (_, answer) => {
    expect(() => suggestionFrom(answer, 'Münzen')).toThrow('no_answer');
  });
});
