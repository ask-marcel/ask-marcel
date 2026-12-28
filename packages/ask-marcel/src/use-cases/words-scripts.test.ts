import { describe, expect, it } from 'bun:test';
import { createWordsWorld, notes, rowsIn } from '../test-helpers/words-world.ts';

// Mails in a script with no large and small letters, alone and mixed with Latin letters.
const foundIn = async (text: string): Promise<ReadonlyArray<string>> => {
  const { found } = await createWordsWorld(notes(3, `## 08:12 — Robin\n${text}`)).refreshed();
  return found.map(({ word }) => word);
};

describe('a note in another script', () => {
  it.each([
    ['Chinese', '你好\n请确认 TFR 的日期\n我们下周需要 TFR 文件\nPMO 说可以\n谢谢', ['TFR', 'PMO']],
    ['Japanese', 'お疲れ様です\nTFR の日付を確認してください\n来週 PMO に送ります\nよろしく\nお願いします', ['TFR', 'PMO']],
    ['Arabic', 'مرحبا\nمتى موعد TFR من فضلك\nسنرسل الملف إلى PMO غدا\nشكرا\nمع التحية', ['TFR', 'PMO']],
    ['Hebrew', 'שלום\nמתי TFR מוכן\nנשלח ל PMO מחר\nתודה\nלהתראות', ['TFR', 'PMO']],
    ['Thai', 'สวัสดี\nกรุณาตรวจสอบ TFR วันนี้\nส่งให้ PMO พรุ่งนี้\nขอบคุณ\nครับ', ['TFR', 'PMO']],
    ['Korean', '안녕하세요\nTFR 날짜를 확인해 주세요\nPMO 에 보냅니다\n감사합니다\n안녕히', ['TFR', 'PMO']],
    ['Russian', 'Привет\nкогда будет готов TFR\nотправим в PMO завтра\nспасибо\nпока', ['TFR', 'PMO']],
    ['no space beside the word', '请确认TFR的日期\nPMO说可以\n下周OKR会议\n谢谢', ['TFR', 'PMO', 'OKR']],
    ['a mixed line with two short forms', '请 确认 TFR 和 PMO 的 日期', ['TFR', 'PMO']],
    ['a mixed line with a sign inside', '时间:TFR_会议\n请看PMO|文件', ['TFR', 'PMO']],
    ['a mixed mail', 'Hi Robin, 请确认 the TFR\n谢谢\n好的\nOK\n再见', ['TFR']],
  ])('keeps its words: %s', async (_what, text, words) => {
    expect(await foundIn(text)).toEqual(words);
  });

  it('more than four lines one under the other, each with a short form, are no list of codes', async () => {
    expect(await foundIn('请确认 TFR\n我们需要 PMO\n下周 OKR 会议\nQRX 说可以\n请看 XQZ')).toEqual(['TFR', 'PMO', 'OKR', 'QRX', 'XQZ']);
  });

  it('codes between Chinese lines are still codes', async () => {
    expect(await foundIn('你好\nNAD+CZ+XQZ\n请看 TFR\n谢谢')).toEqual(['TFR']);
  });

  it.each([
    ['TFR（Technical File Review）明天', 'Technical File Review'],
    ['请看Technical File Review（TFR）', 'Technical File Review'],
    ['请看TFR：Technical File Review', 'Technical File Review'],
  ])('a meaning with wide signs is found, and the program takes it: %s', async (text, meaning) => {
    const world = createWordsWorld({ ...notes(3, 'the TFR is late'), 'Chats/a.md': { text, at: '2026-12-10T08:00:00Z' } });
    const { found } = await world.refreshed();
    expect(found).toMatchObject([{ word: 'TFR', note: 'Chats/a.md', meaning }]);

    expect(await world.input({ op: 'meaning', word: 'TFR', meaning, note: 'Chats/a.md' })).toMatchObject({ value: { done: 1, refused: [] } });
  });

  it.each([
    ['TFR是技术文件审查的意思', '技术文件审查', 1],
    ['技术文件审查(TFR)', '技术文件审查', 1],
    ['TFR هو مراجعة الملف الفني', 'مراجعة الملف الفني', 1],
    ['技术文件审查。你好。请看TFR', '技术文件审查', 0],
  ])('the run can give a meaning in that script when it stands with the word: %s', async (text, meaning, done) => {
    const world = createWordsWorld({ 'Chats/a.md': { text, at: '2026-12-10T08:00:00Z' } });

    expect(await world.input({ op: 'meaning', word: 'TFR', meaning, note: 'Chats/a.md' })).toMatchObject({ value: { done } });
    expect(rowsIn(world.files)).toHaveLength(done);
  });
});
