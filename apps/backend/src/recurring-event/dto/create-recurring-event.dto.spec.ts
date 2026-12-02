import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { RecurrenceFrequency } from '../../entities/recurring-event.entity';
import { CreateRecurringEventDto } from './create-recurring-event.dto';

// Dates relative to today so the suite does not expire as time passes
function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const valid = {
  site_id: '11111111-1111-4111-8111-111111111111',
  name: 'Saturday Workday',
  description: 'Weeding, mulching and watering',
  place: 'Main Garden Area',
  startDate: isoDaysFromToday(3),
  startTime: '09:00:00',
  endTime: '12:00:00',
  frequency: RecurrenceFrequency.WEEKLY,
  endDate: isoDaysFromToday(180),
};

async function messages(body: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(plainToInstance(CreateRecurringEventDto, body));
  return errors.flatMap((e) => Object.values(e.constraints ?? {}));
}

describe('CreateRecurringEventDto', () => {
  it('accepts a valid payload, with or without flyerS3Key', async () => {
    expect(await messages(valid)).toEqual([]);
    expect(await messages({ ...valid, flyerS3Key: 'flyers/a.png' })).toEqual(
      [],
    );
    expect(
      await messages({ ...valid, startTime: '09:00', endTime: '11:30' }),
    ).toEqual([]);
  });

  it.each(Object.values(RecurrenceFrequency))(
    'accepts the %s frequency',
    async (frequency) => {
      expect(await messages({ ...valid, frequency })).toEqual([]);
    },
  );

  it('rejects an unknown frequency', async () => {
    expect(await messages({ ...valid, frequency: 'yearly' })).toContain(
      'frequency must be one of: daily, weekly, biweekly, monthly',
    );
  });

  it('names every missing required field', async () => {
    const result = (await messages({})).join(' | ');
    for (const field of [
      'site_id',
      'name',
      'description',
      'place',
      'startDate',
      'startTime',
      'endTime',
      'frequency',
      'endDate',
    ]) {
      expect(result).toContain(field);
    }
    expect(result).not.toContain('flyerS3Key');
  });

  it('rejects end time before or equal to start time', async () => {
    expect(await messages({ ...valid, endTime: '08:00:00' })).toContain(
      'endTime must be after startTime',
    );
    expect(await messages({ ...valid, endTime: '09:00' })).toContain(
      'endTime must be after startTime',
    );
  });

  it('rejects a recurrence end date in the past', async () => {
    expect(
      await messages({
        ...valid,
        startDate: isoDaysFromToday(-30),
        endDate: isoDaysFromToday(-1),
      }),
    ).toContain('endDate must not be in the past');
  });

  it('accepts a recurrence end date of today', async () => {
    expect(
      await messages({
        ...valid,
        startDate: isoDaysFromToday(-7),
        endDate: isoDaysFromToday(0),
      }),
    ).toEqual([]);
  });

  it('rejects an end date before the start date', async () => {
    expect(
      await messages({
        ...valid,
        startDate: isoDaysFromToday(30),
        endDate: isoDaysFromToday(10),
      }),
    ).toContain('endDate must be on or after startDate');
  });

  it('reports malformed dates and times once each, by format', async () => {
    const result = await messages({
      ...valid,
      startDate: '12/05/2026',
      startTime: '9am',
      endTime: '25:00',
      endDate: 'soon',
    });
    expect(result).toEqual(
      expect.arrayContaining([
        'startDate must be in YYYY-MM-DD format',
        'startTime must be in HH:MM or HH:MM:SS format',
        'endTime must be in HH:MM or HH:MM:SS format',
        'endDate must be in YYYY-MM-DD format',
      ]),
    );
    expect(result).toHaveLength(4);
  });

  it('rejects a non-UUID site_id and blank strings', async () => {
    const result = await messages({
      ...valid,
      site_id: 'not-a-uuid',
      name: '',
      place: '',
    });
    expect(result).toEqual(
      expect.arrayContaining([
        'site_id must be a UUID',
        'name should not be empty',
        'place should not be empty',
      ]),
    );
  });
});
