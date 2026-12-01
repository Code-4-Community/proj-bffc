import { AccessTokenPayload } from '../aws/cognito/cognito.types';
import { COGNITO_GROUPS } from '../aws/cognito/cognito.types';
import { UserType } from '../entities/user.entity';

export const STEWARD_SUB = '3f2a9c1e-8b4d-4e2a-9f1c-2d7e5b6a8c90';
export const OTHER_STEWARD_SUB = '7c1e4b2a-9d3f-4a6e-8b5c-1f2e3d4c5b6a';
export const ADMIN_SUB = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

/**
 * A realistic Cognito access token payload. `username` is a UUID and there is no
 * email claim, matching real tokens from this pool.
 */
export const makeCaller = (
  overrides: Partial<AccessTokenPayload> = {},
): AccessTokenPayload => {
  const sub = overrides.sub ?? STEWARD_SUB;
  return {
    sub,
    username: sub,
    'cognito:groups': [COGNITO_GROUPS[UserType.STEWARD]],
    iss: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_test',
    token_use: 'access',
    client_id: 'test-client',
    exp: Math.floor(Date.now() / 1000) + 3600,
    iat: Math.floor(Date.now() / 1000),
    ...overrides,
  };
};

export const makeAdminCaller = (overrides: Partial<AccessTokenPayload> = {}) =>
  makeCaller({
    sub: ADMIN_SUB,
    'cognito:groups': [COGNITO_GROUPS[UserType.ADMIN]],
    ...overrides,
  });
