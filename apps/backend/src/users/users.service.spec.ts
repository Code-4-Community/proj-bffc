import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { User } from '../entities/user.entity';
import { EmailsService } from '../aws/ses/email.service';
import { makeCaller, STEWARD_SUB as SUB } from '../testing/token.fixtures';

describe('UsersService.resolveCaller', () => {
  let service: UsersService;
  const repo = { findOneBy: jest.fn() };
  const originalAuthDisabled = process.env.AUTH_DISABLED;

  beforeEach(async () => {
    jest.clearAllMocks();
    delete process.env.AUTH_DISABLED;

    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: getRepositoryToken(User), useValue: repo },
        { provide: EmailsService, useValue: {} },
      ],
    }).compile();

    service = module.get(UsersService);
  });

  afterAll(() => {
    if (originalAuthDisabled === undefined) delete process.env.AUTH_DISABLED;
    else process.env.AUTH_DISABLED = originalAuthDisabled;
  });

  it('returns the user whose cognitoSub matches the token sub', async () => {
    const user = { id: 'user-1', cognitoSub: SUB } as User;
    repo.findOneBy.mockResolvedValue(user);

    await expect(service.resolveCaller(makeCaller())).resolves.toBe(user);
    expect(repo.findOneBy).toHaveBeenCalledWith({ cognitoSub: SUB });
  });

  it('returns null when no user has the sub', async () => {
    repo.findOneBy.mockResolvedValue(null);
    await expect(service.resolveCaller(makeCaller())).resolves.toBeNull();
  });

  it('returns null without querying when auth is disabled', async () => {
    process.env.AUTH_DISABLED = 'true';
    await expect(service.resolveCaller(makeCaller())).resolves.toBeNull();
    expect(repo.findOneBy).not.toHaveBeenCalled();
  });

  it('returns null when there is no caller', async () => {
    await expect(service.resolveCaller(null)).resolves.toBeNull();
    expect(repo.findOneBy).not.toHaveBeenCalled();
  });
});
