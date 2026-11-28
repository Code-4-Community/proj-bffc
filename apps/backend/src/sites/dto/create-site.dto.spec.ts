import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateSiteDto } from './create-site.dto';
import { SiteType } from '../../entities/site.entity';

describe('CreateSiteDto', () => {
  const validPayload = {
    name: 'Egleston Community Orchard',
    type: SiteType.EMERGING_COALITION,
    history: 'Founded in 2012...',
    accessibility: 'Wheelchair accessible',
    address: {
      street: '196 Washington St',
      city: 'Boston',
      state: 'MA',
      zip: '02130',
      latitude: 42.3092,
      longitude: -71.1097,
    },
  };

  const validateBody = (body: object) =>
    validate(plainToInstance(CreateSiteDto, body), { whitelist: true });

  it('should accept a valid payload', async () => {
    const errors = await validateBody(validPayload);
    expect(errors).toHaveLength(0);
  });

  it('should accept every supported site type', async () => {
    for (const type of Object.values(SiteType)) {
      const errors = await validateBody({ ...validPayload, type });
      expect(errors).toHaveLength(0);
    }
  });

  it('should reject an unknown site type', async () => {
    const errors = await validateBody({ ...validPayload, type: 'not_a_type' });
    expect(errors.map((e) => e.property)).toContain('type');
  });

  it('should reject a missing name', async () => {
    const { name, ...noName } = validPayload;
    const errors = await validateBody(noName);
    expect(errors.map((e) => e.property)).toContain('name');
  });

  it('should reject an out-of-range latitude', async () => {
    const errors = await validateBody({
      ...validPayload,
      address: { ...validPayload.address, latitude: 95 },
    });
    const addressError = errors.find((e) => e.property === 'address');
    expect(addressError?.children?.map((c) => c.property)).toContain(
      'latitude',
    );
  });

  it('should reject an out-of-range longitude', async () => {
    const errors = await validateBody({
      ...validPayload,
      address: { ...validPayload.address, longitude: -200 },
    });
    const addressError = errors.find((e) => e.property === 'address');
    expect(addressError?.children?.map((c) => c.property)).toContain(
      'longitude',
    );
  });

  it('should reject a missing address field', async () => {
    const { street, ...noStreet } = validPayload.address;
    const errors = await validateBody({ ...validPayload, address: noStreet });
    const addressError = errors.find((e) => e.property === 'address');
    expect(addressError?.children?.map((c) => c.property)).toContain('street');
  });

  it('should reject a missing address', async () => {
    const { address, ...noAddress } = validPayload;
    const errors = await validateBody(noAddress);
    expect(errors.map((e) => e.property)).toContain('address');
  });
});
