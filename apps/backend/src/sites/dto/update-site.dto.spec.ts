import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';

import { SiteType } from '../../entities/site.entity';
import { UpdateSiteDto } from './update-site.dto';

/** Flattens nested errors into paths like "address.zip". */
function collect(errors: ValidationError[], prefix = ''): ValidationError[] {
  return errors.flatMap((e) => {
    const path = prefix ? `${prefix}.${e.property}` : e.property;
    const self = e.constraints ? [{ ...e, property: path }] : [];
    return [...self, ...collect(e.children ?? [], path)];
  });
}

const errorsFor = async (payload: object) =>
  collect(
    await validate(plainToInstance(UpdateSiteDto, payload), {
      whitelist: true,
    }),
  );

const failingPaths = async (payload: object) =>
  (await errorsFor(payload)).map((e) => e.property);

const messagesFor = async (payload: object) =>
  (await errorsFor(payload)).flatMap((e) => Object.values(e.constraints ?? {}));

describe('UpdateSiteDto', () => {
  it('accepts a site-only update', async () => {
    expect(
      await failingPaths({
        name: 'New name',
        type: SiteType.EMERGING_COALITION,
      }),
    ).toEqual([]);
  });

  it('accepts an address-only update', async () => {
    expect(await failingPaths({ address: { zip: '02119' } })).toEqual([]);
  });

  it('accepts site and address fields together', async () => {
    expect(
      await failingPaths({
        name: 'New name',
        address: {
          street: '1 Main St',
          city: 'Boston',
          state: 'MA',
          zip: '02130-1234',
          latitude: 42.31,
          longitude: -71.11,
        },
      }),
    ).toEqual([]);
  });

  it('passes an empty object (the service rejects it)', async () => {
    expect(await failingPaths({})).toEqual([]);
  });

  it('uppercases the state code', async () => {
    const dto = plainToInstance(UpdateSiteDto, { address: { state: 'ma' } });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.address?.state).toBe('MA');
  });

  it.each([
    ['an empty name', { name: '' }, 'name'],
    ['a whitespace-only history', { history: '   ' }, 'history'],
    ['a null name', { name: null }, 'name'],
    ['a numeric hoursOpen', { hoursOpen: 9 }, 'hoursOpen'],
    ['an unknown type', { type: 'farm' }, 'type'],
    ['a non-object address', { address: 'Boston' }, 'address'],
    ['a null address', { address: null }, 'address'],
    ['an empty street', { address: { street: '' } }, 'address.street'],
    ['a malformed zip', { address: { zip: '2130' } }, 'address.zip'],
    ['a malformed state', { address: { state: 'Mass' } }, 'address.state'],
  ])('rejects %s', async (_label, payload, path) => {
    expect(await failingPaths(payload)).toContain(path);
  });

  describe('coordinates', () => {
    it.each([
      [
        'latitude above 90',
        { latitude: 91, longitude: -71 },
        'address.latitude',
      ],
      [
        'latitude below -90',
        { latitude: -91, longitude: -71 },
        'address.latitude',
      ],
      [
        'longitude above 180',
        { latitude: 42, longitude: 181 },
        'address.longitude',
      ],
      [
        'longitude below -180',
        { latitude: 42, longitude: -181 },
        'address.longitude',
      ],
      [
        'a string latitude',
        { latitude: '42.3', longitude: -71 },
        'address.latitude',
      ],
      ['latitude without longitude', { latitude: 42.3 }, 'address.longitude'],
      ['longitude without latitude', { longitude: -71.1 }, 'address.latitude'],
    ])('rejects %s', async (_label, address, path) => {
      expect(await failingPaths({ address })).toContain(path);
    });

    it('gives a clear message for an out-of-range latitude', async () => {
      expect(
        await messagesFor({ address: { latitude: 91, longitude: -71 } }),
      ).toContain('address.latitude must be between -90 and 90');
    });

    it('gives a clear message when one coordinate is missing', async () => {
      expect(await messagesFor({ address: { latitude: 42.3 } })).toContain(
        'latitude and longitude must be provided together, as numbers',
      );
    });
  });
});
