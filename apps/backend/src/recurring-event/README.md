# Recurring Events

Stewards and admins define a regular activity (a weekly workday, a monthly volunteer session) once with a recurrence rule, instead of entering each occurrence by hand. Rows live in `recurring_events`.

## `GET /api/recurringEvent/:site_id`

**Auth:** `@Public()`: anyone can call this without a Bearer token.

**Path param:** `site_id`, the site UUID. Not a UUID → `400`. No matching site → `404`.

**Query params** (optional):

| Param   | Meaning                                  |
| ------- | ---------------------------------------- |
| `order` | `asc` (default) or `desc`, by date, time |
| `page`  | 1-indexed page, default `1`              |
| `limit` | Items per page, default `10`, max `50`   |

**Response:** `{ data, total, page, limit }`. Each item has `id`, `site` (`{ id, name }`), `name`, `date` (`YYYY-MM-DD`), `time` (`HH:MM:SS`), `description` and `place`. A known site with no events returns an empty `data` array, not `404`.

## `POST /api/recurringEvent`

**Auth:** Bearer token for a steward or admin (Cognito groups `stewards` / `admins`).

- No token or an invalid token → `401` (global `CognitoJWTGuard`).
- Caller in neither group → `403` (`@Roles(ADMIN, STEWARD)` + `RolesGuard`).
- A steward may only create events for a site they steward → otherwise `403`. Ownership is checked by comparing the site steward's `users.cognito_sub` to the token's `sub`, so a steward whose row has no `cognito_sub` yet is refused (see `yarn backfill:cognito-sub`). Admins may use any site.
- All checks are skipped when `AUTH_DISABLED=true`.

**Body** (`CreateRecurringEventDto`):

| Field         | Notes                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------ |
| `site_id`     | UUID of an existing site                                                                   |
| `name`        | Event title                                                                                |
| `description` | Longer copy                                                                                |
| `place`       | Where the event happens                                                                    |
| `startDate`   | First occurrence, `YYYY-MM-DD`                                                             |
| `startTime`   | `HH:MM` or `HH:MM:SS`                                                                      |
| `endTime`     | `HH:MM` or `HH:MM:SS`, must be after `startTime`                                           |
| `frequency`   | `daily`, `weekly`, `biweekly` or `monthly`                                                 |
| `endDate`     | Last date the series can occur, `YYYY-MM-DD`; not in the past, and on or after `startDate` |
| `flyerS3Key`  | Optional                                                                                   |

"In the past" is judged against today's date in Boston (`America/New_York`), whatever time zone the server runs in.

**Responses:**

- `201`: the created event (`RecurringEventDetailDto`). Same shape as a `GET` item, plus `endTime`, `frequency`, `endDate` and `flyerS3Key` when set. It then appears in `GET /api/recurringEvent/:site_id`.
- `400`: missing or invalid field; `message` names the problem (e.g. `endTime must be after startTime`, `endDate must not be in the past`, `frequency must be one of: daily, weekly, biweekly, monthly`).
- `401` / `403`: see Auth.
- `404`: `site_id` matches no site. This is checked before ownership, so an unknown site is `404` for everyone.

Swagger: tag **Recurring Events**. Enable with `SWAGGER_ENABLED=true` and open `/api`.

## Not supported yet

The recurrence rule is limited to the current `recurring_events` columns, `frequency` and `endDate`. Interval (e.g. every 3 weeks), days of week and an occurrence count need new columns and a migration first. `biweekly` covers the most common interval case for now.
