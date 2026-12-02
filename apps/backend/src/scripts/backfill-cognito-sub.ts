import {
  CognitoIdentityProviderClient,
  ListUsersCommand,
  UserType,
} from '@aws-sdk/client-cognito-identity-provider';
import AppDataSource from '../data-source';
import { User } from '../entities/user.entity';

const DRY_RUN = process.argv.includes('--dry-run');

const USER_POOL_ID = process.env.COGNITO_USER_POOL_ID;
const REGION = process.env.COGNITO_REGION;

async function listAllCognitoUsers(
  client: CognitoIdentityProviderClient,
  poolId: string,
): Promise<UserType[]> {
  const users: UserType[] = [];
  let paginationToken: string | undefined;
  do {
    const res = await client.send(
      new ListUsersCommand({
        UserPoolId: poolId,
        PaginationToken: paginationToken,
      }),
    );
    users.push(...(res.Users ?? []));
    paginationToken = res.PaginationToken;
  } while (paginationToken);
  return users;
}

function getAttribute(user: UserType, name: string): string | undefined {
  return user.Attributes?.find((a) => a.Name === name)?.Value;
}

async function main() {
  if (!USER_POOL_ID) throw new Error('Cognito user pool ID env var is not set');
  if (!REGION) throw new Error('AWS region env var is not set');

  // 1. Build a map of lowercase email -> sub from Cognito
  const client = new CognitoIdentityProviderClient({ region: REGION });
  const cognitoUsers = await listAllCognitoUsers(client, USER_POOL_ID);

  const subByEmail = new Map<string, string>();
  for (const cognitoUser of cognitoUsers) {
    const email = getAttribute(cognitoUser, 'email')?.toLowerCase();
    const sub = getAttribute(cognitoUser, 'sub');
    if (!email || !sub) continue;
    if (subByEmail.has(email)) {
      console.warn(`Duplicate email in Cognito, using the last one: ${email}`);
    }
    subByEmail.set(email, sub);
  }

  // 2. Match each DB user by email and set cognitoSub
  await AppDataSource.initialize();
  const repo = AppDataSource.getRepository(User);
  const dbUsers = await repo.find();

  const unmatched: string[] = [];
  const matchedEmails = new Set<string>();
  let updated = 0;
  let alreadySet = 0;

  for (const user of dbUsers) {
    const email = user.email.toLowerCase();

    if (user.cognitoSub) {
      alreadySet++;
      matchedEmails.add(email);
      continue;
    }

    const sub = subByEmail.get(email);
    if (!sub) {
      unmatched.push(`${user.id} <${user.email}>`);
      continue;
    }

    if (!DRY_RUN) await repo.update(user.id, { cognitoSub: sub });
    matchedEmails.add(email);
    updated++;
  }

  // 3. Report
  const cognitoOnly = [...subByEmail.keys()].filter(
    (e) => !matchedEmails.has(e),
  );

  console.log(
    `${
      DRY_RUN ? '[dry run] ' : ''
    }Updated ${updated}, already set ${alreadySet}, ` +
      `unmatched ${unmatched.length}, total DB users ${dbUsers.length}`,
  );
  if (unmatched.length) {
    console.warn(
      `DB users with no matching Cognito account:\n  ${unmatched.join('\n  ')}`,
    );
  }
  if (cognitoOnly.length) {
    console.warn(
      `Cognito accounts with no matching DB user:\n  ${cognitoOnly.join(
        '\n  ',
      )}`,
    );
  }

  await AppDataSource.destroy();
}

main().catch(async (err) => {
  console.error(err);
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  process.exit(1);
});
