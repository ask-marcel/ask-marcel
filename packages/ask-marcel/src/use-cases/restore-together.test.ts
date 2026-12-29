import { expect, it } from 'bun:test';
import { ANSWERS_FILE, answersText, parseAnswers } from '../domain/new-places.ts';
import { HOME } from '../test-helpers/backup-world.ts';
import { inHome, recordTexts } from '../test-helpers/record-world.ts';
import { dataOn, IN_ZIP, restore, restoreWorld, zipOf } from '../test-helpers/restore-world.ts';

const answered = (id: string): string => answersText({ ...parseAnswers(''), answers: new Map([[id, 'no']]) });

it('one restore brings the records of the people and the words back, and joins the answers on new places', async () => {
  const texts = await recordTexts();
  const present = inHome({ [ANSWERS_FILE]: answered('team:t2'), 'people-state.json': '{}', 'glossary-state.json': '{}' });
  const world = restoreWorld({ texts: present }, {}, zipOf({ ...IN_ZIP, ...texts, [ANSWERS_FILE]: answered('team:t1') }));

  expect(await restore(world)).toMatchObject({ applied: true, rowsOfOwner: [] });
  expect(dataOn(world.disk)).toMatchObject(texts);
  expect(JSON.parse(world.disk.text(`${HOME}/${ANSWERS_FILE}`) ?? '')).toMatchObject({ answers: { 'team:t1': 'no', 'team:t2': 'no' } });
});
