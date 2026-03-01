## Packages
framer-motion | Essential for the smooth, playful, bouncy animations required for the pack opening experience and card reveals.
canvas-confetti | For a delightful, polished "wow" moment when opening a pack with rare cards.
@types/canvas-confetti | Type definitions for canvas-confetti.

## Notes
- Tailwind Config - Please ensure the `fontFamily` supports `display: ['var(--font-display)']` and `body: ['var(--font-body)']` if needed, though we will use standard CSS variables for the font families.
- Discord Auth uses an anchor tag redirect `<a href="/api/auth/discord">` for login.
- Logout uses a POST to `/api/auth/logout`.
- The API uses `credentials: 'include'` for all requests.
