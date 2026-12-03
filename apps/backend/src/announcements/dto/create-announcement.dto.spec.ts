import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ANNOUNCEMENT_MAX_LENGTH,
  CreateAnnouncementDto,
} from './create-announcement.dto';

describe('CreateAnnouncementDto', () => {
  const validPayload = {
    siteId: '123e4567-e89b-12d3-a456-426614174000',
    body: 'Volunteer workday this Saturday at 10am.',
  };

  const validatePayload = (payload: object) =>
    validate(plainToInstance(CreateAnnouncementDto, payload), {
      whitelist: true,
    });

  const failingProperties = async (payload: object) =>
    (await validatePayload(payload)).map((e) => e.property);

  it('should accept a valid payload', async () => {
    expect(await validatePayload(validPayload)).toHaveLength(0);
  });

  it('should reject a missing body', async () => {
    const payload: Record<string, unknown> = { ...validPayload };
    delete payload.body;
    expect(await failingProperties(payload)).toContain('body');
  });

  it('should reject an empty body', async () => {
    expect(await failingProperties({ ...validPayload, body: '' })).toContain(
      'body',
    );
  });

  it('should reject a whitespace-only body', async () => {
    expect(await failingProperties({ ...validPayload, body: '   ' })).toContain(
      'body',
    );
  });

  it('should reject a body over the length limit', async () => {
    expect(
      await failingProperties({
        ...validPayload,
        body: 'a'.repeat(ANNOUNCEMENT_MAX_LENGTH + 1),
      }),
    ).toContain('body');
  });

  it('should accept a body exactly at the length limit', async () => {
    expect(
      await validatePayload({
        ...validPayload,
        body: 'a'.repeat(ANNOUNCEMENT_MAX_LENGTH),
      }),
    ).toHaveLength(0);
  });

  it('should reject a missing siteId', async () => {
    const payload: Record<string, unknown> = { ...validPayload };
    delete payload.siteId;
    expect(await failingProperties(payload)).toContain('siteId');
  });

  it('should reject a malformed siteId', async () => {
    expect(
      await failingProperties({ ...validPayload, siteId: 'not-a-uuid' }),
    ).toContain('siteId');
  });
});
