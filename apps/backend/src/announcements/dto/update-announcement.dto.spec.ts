import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ANNOUNCEMENT_MAX_LENGTH,
  UpdateAnnouncementDto,
} from './update-announcement.dto';

describe('UpdateAnnouncementDto', () => {
  const validatePayload = (payload: object) =>
    validate(plainToInstance(UpdateAnnouncementDto, payload), {
      whitelist: true,
    });

  const failingProperties = async (payload: object) =>
    (await validatePayload(payload)).map((e) => e.property);

  it('accepts content alone', async () => {
    expect(await validatePayload({ content: 'Updated text' })).toHaveLength(0);
  });

  it('accepts date alone', async () => {
    expect(await validatePayload({ date: '2026-11-28' })).toHaveLength(0);
  });

  it('accepts both fields', async () => {
    expect(
      await validatePayload({ content: 'Updated', date: '2026-11-28' }),
    ).toHaveLength(0);
  });

  it('passes an empty object (the service rejects it)', async () => {
    expect(await validatePayload({})).toHaveLength(0);
  });

  it('accepts content exactly at the length limit', async () => {
    expect(
      await validatePayload({ content: 'a'.repeat(ANNOUNCEMENT_MAX_LENGTH) }),
    ).toHaveLength(0);
  });

  it.each([
    ['empty string', ''],
    ['whitespace only', '   '],
    ['null', null],
    ['a number', 42],
    ['over the length limit', 'a'.repeat(ANNOUNCEMENT_MAX_LENGTH + 1)],
  ])('rejects content that is %s', async (_label, value) => {
    expect(await failingProperties({ content: value })).toContain('content');
  });

  it.each([
    ['an impossible date', '2026-02-30'],
    ['the wrong format', '11/28/2026'],
    ['a full timestamp', '2026-11-28T10:00:00Z'],
    ['null', null],
  ])('rejects date that is %s', async (_label, value) => {
    expect(await failingProperties({ date: value })).toContain('date');
  });
});
