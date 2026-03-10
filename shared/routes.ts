import { z } from 'zod';
import { users, cards } from './schema';

export const errorSchemas = {
  validation: z.object({
    message: z.string(),
    field: z.string().optional(),
  }),
  unauthorized: z.object({
    message: z.string(),
  }),
  internal: z.object({
    message: z.string(),
  }),
};

const cardSchema = z.custom<typeof cards.$inferSelect>();

export const api = {
  auth: {
    me: {
      method: 'GET' as const,
      path: '/api/auth/me' as const,
      responses: {
        200: z.custom<typeof users.$inferSelect | null>(),
      },
    },
    logout: {
      method: 'POST' as const,
      path: '/api/auth/logout' as const,
      responses: {
        200: z.object({ message: z.string() }),
      }
    }
  },
  packs: {
    open: {
      method: 'POST' as const,
      path: '/api/open-pack' as const,
      responses: {
        200: z.object({
          success: z.boolean(),
          cards: z.array(cardSchema),
          message: z.string().optional()
        }),
        400: errorSchemas.validation,
        401: errorSchemas.unauthorized,
      },
    },
    status: {
      method: 'GET' as const,
      path: '/api/packs/status' as const,
      responses: {
        200: z.object({
          openedToday: z.number(),
          remaining: z.number()
        }),
        401: errorSchemas.unauthorized,
      }
    },
    reset: {
      method: 'POST' as const,
      path: '/api/packs/reset' as const,
      responses: {
        200: z.object({ success: z.boolean() }),
        401: errorSchemas.unauthorized,
      }
    }
  },
  collection: {
    list: {
      method: 'GET' as const,
      path: '/api/collection' as const,
      responses: {
        200: z.object({
          cards: z.array(z.object({
            card: cardSchema,
            quantity: z.number(),
            firstObtainedAt: z.any()
          })),
          stats: z.object({
            totalOwned: z.number(),
            uniqueOwned: z.number(),
            packsOpenedToday: z.number(),
            remainingPacksToday: z.number(),
          })
        }),
        401: errorSchemas.unauthorized,
      }
    }
  }
};

export function buildUrl(path: string, params?: Record<string, string | number>): string {
  let url = path;
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (url.includes(`:${key}`)) {
        url = url.replace(`:${key}`, String(value));
      }
    });
  }
  return url;
}
