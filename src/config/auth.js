import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { createAuthMiddleware, APIError } from 'better-auth/api';
import { client, db } from './db.js';

const locked = (defaultValue) => ({ type: 'string', defaultValue, input: false });

export const auth = betterAuth({
  database: mongodbAdapter(db, { client }),
  trustedOrigins: [process.env.CLIENT_URL],
  emailAndPassword: { enabled: true, minPasswordLength: 6 },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    },
  },
  user: {
    modelName: 'users',
    additionalFields: {
      role: locked('buyer'),
      status: locked('active'),
      phone: { type: 'string', required: false },
      bio: { type: 'string', required: false },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const password =
        ctx.path === '/sign-up/email' ? ctx.body?.password :
        ctx.path === '/change-password' ? ctx.body?.newPassword : null;
      if (password !== null && !/^(?=.*[a-z])(?=.*[A-Z]).{6,}$/.test(password ?? '')) {
        throw new APIError('BAD_REQUEST', {
          message: 'Password needs 6+ characters with uppercase and lowercase letters',
        });
      }
    }),
  },
});
