import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { isAuthDisabled } from '../aws/cognito/cognito.config';
import { AccessTokenPayload } from '../aws/cognito/cognito.types';

import { User, UserType } from '../entities/user.entity';
import { EmailsService } from '../aws/ses/email.service';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private repo: Repository<User>,
    private emailsService: EmailsService,
  ) {}

  async create(
    name: string,
    email: string,
    type: UserType,
    cognitoSub?: string,
  ) {
    const user = this.repo.create({
      name,
      email,
      type,
      cognitoSub: cognitoSub ?? null,
    });
    return this.repo.save(user);
  }

  findOne(id: string) {
    if (!id) {
      return null;
    }
    return this.repo.findOneBy({ id });
  }

  find(email: string) {
    return this.repo.find({ where: { email } });
  }

  findByCognitoSub(sub: string): Promise<User | null> {
    return this.repo.findOneBy({ cognitoSub: sub });
  }

  /**
   * Resolves the database user for an authenticated request, using the token's `sub`.
   * Returns null when auth is disabled, there is no caller, or no user has this sub.
   */
  async resolveCaller(
    caller: AccessTokenPayload | null | undefined,
  ): Promise<User | null> {
    if (isAuthDisabled() || !caller?.sub) return null;
    return this.findByCognitoSub(caller.sub);
  }

  async update(id: string, attrs: Partial<User>) {
    const user = await this.findOne(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    Object.assign(user, attrs);
    return this.repo.save(user);
  }

  async remove(id: string) {
    const user = await this.findOne(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return this.repo.remove(user);
  }
}
